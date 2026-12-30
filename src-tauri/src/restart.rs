// Launch the new bundle through Launch Services. Only the calling webview can
// authorize quitting the old instance, after the new editor has initialized.
use crate::app_update::RunningBuild;
use std::{
    path::{Path, PathBuf},
    process::Command,
    time::Duration,
};
use tauri::{AppHandle, Manager, State};

const FLAG: &str = "--lumina-restart=";

fn request() -> Option<(String, Option<String>)> {
    let mut args = std::env::args_os().skip(1);
    let id = args.next()?.to_str()?.strip_prefix(FLAG)?.to_string();
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let document = args.next().and_then(|arg| arg.into_string().ok());
    Some((id, document))
}

#[tauri::command]
pub fn restart_document() -> Option<String> {
    request()?.1
}

fn socket(id: &str) -> PathBuf {
    PathBuf::from(format!("/tmp/lumina-restart-{id}.sock"))
}

#[tauri::command]
pub fn editor_ready(document: Option<String>) {
    #[cfg(target_os = "macos")]
    if let Some((id, expected)) = request() {
        if expected.is_none() || expected == document {
            if let Ok(client) = std::os::unix::net::UnixDatagram::unbound() {
                let _ = client.send_to(b"ready", socket(&id));
            }
        }
    }
}

#[cfg(target_os = "macos")]
fn launch(bundle: &Path, document: Option<&str>) -> Result<(), String> {
    use std::os::unix::net::UnixDatagram;
    let executable = bundle.join("Contents/MacOS/lumina");
    if !executable.is_file() {
        return Err("The installed Lumina app is missing or incomplete.".into());
    }
    // open_file_path returns the canonical path. Compare like with like even
    // when the original window was opened through /var or a symlink.
    let document = document
        .map(std::fs::canonicalize)
        .transpose()
        .map_err(|e| format!("Could not locate the open file: {e}"))?;
    if let Some(path) = &document {
        crate::security::validate_read_path(path)?;
    }
    let id = format!(
        "{}{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    );
    let path = socket(&id);
    let listener = UnixDatagram::bind(&path).map_err(|e| e.to_string())?;
    let result = (|| {
        let output = Command::new("/usr/bin/open")
            .arg("-n")
            .arg(bundle)
            .arg("--args")
            .arg(format!("{FLAG}{id}"))
            .args(document)
            .output()
            .map_err(|e| e.to_string())?;
        if !output.status.success() {
            return Err(format!(
                "macOS could not open Lumina. {}",
                String::from_utf8_lossy(&output.stderr)
            ));
        }
        listener
            .set_read_timeout(Some(Duration::from_secs(25)))
            .map_err(|e| e.to_string())?;
        let mut response = [0; 16];
        if matches!(listener.recv(&mut response), Ok(5)) && &response[..5] == b"ready" {
            Ok(())
        } else {
            Err("The new editor did not confirm startup. This window will stay open.".into())
        }
    })();
    let _ = std::fs::remove_file(path);
    result
}

#[tauri::command(async)]
pub fn launch_replacement(
    app: AppHandle,
    build: State<'_, RunningBuild>,
    document: Option<String>,
) -> Result<(), String> {
    if app.webview_windows().len() != 1 {
        return Err("Close other Lumina windows and tabs first.".into());
    }
    #[cfg(target_os = "macos")]
    {
        let bundle = build
            .bundle()
            .ok_or("Restart is only available in a packaged app.")?;
        return launch(bundle, document.as_deref());
    }
    #[cfg(not(target_os = "macos"))]
    Err("Use the system restart command.".into())
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;
    #[test]
    fn missing_bundle_keeps_current_instance_alive() {
        assert!(launch(Path::new("/does-not-exist.app"), None).is_err());
    }

    #[test]
    #[ignore = "launches an isolated macOS test bundle"]
    fn packaged_handoff() {
        let bundle = std::env::var("LUMINA_TEST_BUNDLE").unwrap();
        let doc = std::env::var("LUMINA_TEST_DOCUMENT").unwrap();
        launch(Path::new(&bundle), Some(&doc)).unwrap();
    }
}
