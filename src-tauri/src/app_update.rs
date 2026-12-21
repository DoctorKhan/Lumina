//! Background updates (macOS): download a release's prebuilt app and unpack it
//! ahead of time, so installing is only a swap and a restart.
//!
//! Nothing outside the cache directory changes until the user installs. A
//! release's tag exists several minutes before its download does, so a missing
//! download means `Pending`, not failure: the frontend asks again shortly.

use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::{Mutex, PoisonError},
};
use tauri::{AppHandle, Manager, State};

const APP_NAME: &str = "Lumina.app";
const BUNDLE_ID: &str = "com.doctorkhan.lumina";
const INSTALLED_APP: &str = "/Applications/Lumina.app";
const RELEASES: &str = "https://github.com/DoctorKhan/Lumina/releases/download";

/// Held while preparing or installing: every window checks for updates, and
/// they must not write the same files at once.
#[derive(Default)]
pub struct UpdateLock(Mutex<()>);

#[derive(serde::Serialize, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Stage {
    /// Downloaded and checked.
    Ready,
    /// The release exists, but its download hasn't been uploaded yet.
    Pending,
    /// This copy of Lumina can't update itself.
    Manual,
}

/// `vX.Y.Z` only: the tag becomes part of a URL and a path.
fn version_of(tag: &str) -> Result<&str, String> {
    let version = tag.strip_prefix('v').unwrap_or_default();
    let parts: Vec<&str> = version.split('.').collect();
    let numeric = |part: &&str| !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_digit());
    if parts.len() == 3 && parts.iter().all(numeric) {
        Ok(version)
    } else {
        Err(format!("Not a release tag: {tag}"))
    }
}

fn run(program: &str, args: &[&str]) -> Result<String, String> {
    let output = Command::new(program)
        .args(args)
        .output()
        .map_err(|error| format!("{program}: {error}"))?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        Err(format!("{program}: {}", stderr.trim()))
    }
}

fn text(path: &Path) -> Result<&str, String> {
    path.to_str().ok_or_else(|| "Path is not UTF-8".to_string())
}

/// Checks that `app` is a complete Lumina bundle of exactly this version.
fn verify_app(app: &Path, version: &str) -> Result<(), String> {
    let plist = app.join("Contents/Info.plist");
    let read = |key: &str| {
        run(
            "/usr/bin/plutil",
            &["-extract", key, "raw", "-o", "-", text(&plist)?],
        )
    };
    let (id, found) = (read("CFBundleIdentifier")?, read("CFBundleShortVersionString")?);
    if id != BUNDLE_ID || found != version {
        return Err(format!("Expected Lumina {version}, found {id} {found}"));
    }
    if !app.join("Contents/MacOS").join(read("CFBundleExecutable")?).is_file() {
        return Err("The app bundle is incomplete".to_string());
    }
    Ok(())
}

fn unpack(dmg: &Path, mount: &Path, app: &Path) -> Result<(), String> {
    fs::create_dir_all(mount).map_err(|error| error.to_string())?;
    run(
        "/usr/bin/hdiutil",
        &["attach", "-nobrowse", "-readonly", "-quiet", "-mountpoint", text(mount)?, text(dmg)?],
    )?;
    let copied = text(&mount.join(APP_NAME))
        .and_then(|source| run("/usr/bin/ditto", &[source, text(app)?]));
    let _ = run("/usr/bin/hdiutil", &["detach", "-quiet", text(mount)?]);
    copied.map(|_| ())
}

/// Whether GitHub has the file. It redirects to files that exist, so the
/// redirect is the answer and isn't followed.
fn is_uploaded(url: &str) -> Result<bool, String> {
    let status = run(
        "/usr/bin/curl",
        &[
            "-sSI", "--proto", "=https", "--connect-timeout", "30", "--max-time", "60",
            "-o", "/dev/null", "-w", "%{http_code}", url,
        ],
    )?;
    match status.as_str() {
        "200" | "302" => Ok(true),
        "404" => Ok(false),
        other => Err(format!("GitHub returned {other} for the download")),
    }
}

/// Downloads and unpacks `tag` into `updates`, unless it is already there.
fn prepare(updates: &Path, tag: &str) -> Result<Stage, String> {
    let version = version_of(tag)?;
    let ready = updates.join(tag);
    if verify_app(&ready.join(APP_NAME), version).is_ok() {
        return Ok(Stage::Ready);
    }
    let url = format!("{RELEASES}/{tag}/Lumina_{version}_universal.dmg");
    // Asked before clearing anything: an older update that is ready stays ready.
    if !is_uploaded(&url)? {
        return Ok(Stage::Pending);
    }
    // Only the latest update is worth keeping; this also clears partial ones.
    if updates.exists() {
        fs::remove_dir_all(updates).map_err(|error| error.to_string())?;
    }
    let work = updates.join("partial");
    fs::create_dir_all(&work).map_err(|error| error.to_string())?;

    let dmg = work.join("Lumina.dmg");
    run(
        "/usr/bin/curl",
        &[
            "-fsSL", "--proto", "=https", "--connect-timeout", "30", "--max-time", "900",
            "--retry", "2", "-o", text(&dmg)?, &url,
        ],
    )?;
    let app = work.join(APP_NAME);
    unpack(&dmg, &work.join("mount"), &app)?;
    verify_app(&app, version)?;
    let _ = fs::remove_file(&dmg);
    // Renamed into place last, so `ready` never holds a half-copied app.
    fs::rename(&work, &ready).map_err(|error| error.to_string())?;
    Ok(Stage::Ready)
}

/// Replaces `installed` with `staged`, putting the old app back on failure.
fn swap(staged: &Path, installed: &Path) -> Result<(), String> {
    let incoming = installed.with_file_name(".Lumina-incoming.app");
    let previous = installed.with_file_name(".Lumina-previous.app");
    for leftover in [&incoming, &previous] {
        if leftover.exists() {
            fs::remove_dir_all(leftover).map_err(|error| error.to_string())?;
        }
    }
    // Copy first: the slow, fallible part happens while the old app is intact.
    if let Err(error) = run("/usr/bin/ditto", &[text(staged)?, text(&incoming)?]) {
        let _ = fs::remove_dir_all(&incoming);
        return Err(error);
    }
    fs::rename(installed, &previous).map_err(|error| error.to_string())?;
    if let Err(error) = fs::rename(&incoming, installed) {
        let _ = fs::rename(&previous, installed);
        return Err(error.to_string());
    }
    let _ = fs::remove_dir_all(&previous);
    Ok(())
}

fn updates_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let cache = app.path().app_cache_dir().map_err(|error| error.to_string())?;
    Ok(cache.join("updates"))
}

/// Only the installed copy updates itself; development builds don't.
fn is_installed_app() -> bool {
    cfg!(target_os = "macos")
        && std::env::current_exe().is_ok_and(|exe| exe.starts_with(INSTALLED_APP))
}

/// Gets `tag` ready to install, as far as that is possible right now.
#[tauri::command(async)]
pub fn prepare_update(
    app: AppHandle,
    lock: State<'_, UpdateLock>,
    tag: String,
) -> Result<Stage, String> {
    if !is_installed_app() {
        return Ok(Stage::Manual);
    }
    let _guard = lock.0.lock().unwrap_or_else(PoisonError::into_inner);
    prepare(&updates_dir(&app)?, &tag)
}

/// Puts the prepared update in /Applications. The caller then relaunches.
#[tauri::command(async)]
pub fn install_prepared_update(
    app: AppHandle,
    lock: State<'_, UpdateLock>,
    tag: String,
) -> Result<(), String> {
    if !is_installed_app() {
        return Err("This copy of Lumina isn't installed in /Applications".to_string());
    }
    let _guard = lock.0.lock().unwrap_or_else(PoisonError::into_inner);
    let staged = updates_dir(&app)?.join(&tag).join(APP_NAME);
    verify_app(&staged, version_of(&tag)?)?;
    swap(&staged, Path::new(INSTALLED_APP))
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lumina-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn only_release_tags_are_accepted() {
        assert_eq!(version_of("v0.6.2"), Ok("0.6.2"));
        for tag in ["0.6.2", "v0.6", "v0.6.2-beta", "v../../x", "v1.2.3/..", "v1..3", ""] {
            assert!(version_of(tag).is_err(), "{tag}");
        }
    }

    #[test]
    fn swap_replaces_the_app_and_leaves_nothing_behind() {
        let dir = scratch("swap");
        let (staged, installed) = (dir.join("staged/Lumina.app"), dir.join("apps/Lumina.app"));
        for (app, body) in [(&staged, "new"), (&installed, "old")] {
            fs::create_dir_all(app).unwrap();
            fs::write(app.join("marker"), body).unwrap();
        }
        swap(&staged, &installed).unwrap();
        assert_eq!(fs::read_to_string(installed.join("marker")).unwrap(), "new");
        assert_eq!(fs::read_dir(dir.join("apps")).unwrap().count(), 1);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_failed_swap_keeps_the_old_app() {
        let dir = scratch("failed-swap");
        let installed = dir.join("Lumina.app");
        fs::create_dir_all(&installed).unwrap();
        fs::write(installed.join("marker"), "old").unwrap();
        assert!(swap(&dir.join("missing.app"), &installed).is_err());
        assert_eq!(fs::read_to_string(installed.join("marker")).unwrap(), "old");
        fs::remove_dir_all(&dir).unwrap();
    }

    /// Downloads a real release: `cargo test --lib -- --ignored real_release`.
    #[test]
    #[ignore = "needs the network"]
    fn a_real_release_prepares_and_is_reused() {
        let updates = scratch("real").join("updates");
        assert_eq!(prepare(&updates, "v0.6.1"), Ok(Stage::Ready));
        verify_app(&updates.join("v0.6.1").join(APP_NAME), "0.6.1").unwrap();
        let started = std::time::Instant::now();
        prepare(&updates, "v0.6.1").unwrap();
        assert!(started.elapsed().as_secs() < 2, "a ready update is not downloaded again");
        // A release without a download yet leaves the prepared one alone.
        assert_eq!(prepare(&updates, "v0.0.0"), Ok(Stage::Pending));
        verify_app(&updates.join("v0.6.1").join(APP_NAME), "0.6.1").unwrap();
        fs::remove_dir_all(updates.parent().unwrap()).unwrap();
    }
}
