#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "..");
process.chdir(rootDir);

const semver = /^(\d+)\.(\d+)\.(\d+)$/;
const targetArg = process.argv[2] ?? "patch";

export function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });
}

export function ensureCommand(command, help, probe = "--version") {
  try {
    run(command, [probe], { capture: true });
  } catch {
    console.error(`Missing dependency: ${command}`);
    console.error(help);
    process.exit(1);
  }
}

export function readJson(file) {
  return JSON.parse(fs.readFileSync(path.resolve(rootDir, file), "utf8"));
}

export function writeJson(file, data) {
  fs.writeFileSync(path.resolve(rootDir, file), `${JSON.stringify(data, null, 2)}\n`);
}

export function resolveReleaseVersion(current, requested) {
  const match = current.match(semver);
  if (!match) {
    throw new Error(`Invalid current version: ${current}`);
  }

  let major = Number(match[1]);
  let minor = Number(match[2]);
  let patch = Number(match[3]);

  if (requested === "patch") {
    patch += 1;
  } else if (requested === "minor") {
    minor += 1;
    patch = 0;
  } else if (requested === "major") {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (semver.test(requested)) {
    const next = requested.match(semver);
    major = Number(next[1]);
    minor = Number(next[2]);
    patch = Number(next[3]);
  } else {
    throw new Error("Release target must be patch, minor, major, or x.y.z");
  }

  return `${major}.${minor}.${patch}`;
}

export function readCargoVersion() {
  const cargoPath = path.resolve(rootDir, "src-tauri/Cargo.toml");
  const cargo = fs.readFileSync(cargoPath, "utf8");
  const match = cargo.match(/^version\s*=\s*"([^"]+)"/m);
  if (!match) {
    throw new Error("Could not read version from src-tauri/Cargo.toml");
  }
  return match[1];
}

export function readIndexBadgeVersion() {
  const indexPath = path.resolve(rootDir, "index.html");
  const indexHtml = fs.readFileSync(indexPath, "utf8");
  const match = indexHtml.match(
    /id="app-version-badge"[^>]*>v([0-9]+\.[0-9]+\.[0-9]+)</,
  );
  if (!match) {
    throw new Error("Could not read version from #app-version-badge in index.html");
  }
  return match[1];
}

export function readVersionSources() {
  return {
    packageJson: readJson("package.json").version,
    tauriConfig: readJson("src-tauri/tauri.conf.json").version,
    cargoToml: readCargoVersion(),
    indexHtml: readIndexBadgeVersion(),
  };
}

/** Every checked-in version field must match package.json (canonical). */
export function assertVersionsInSync() {
  const sources = readVersionSources();
  const canonical = sources.packageJson;
  const mismatches = Object.entries(sources)
    .filter(([, value]) => value !== canonical)
    .map(([key, value]) => `  ${key}: ${value} (expected ${canonical})`);
  if (mismatches.length) {
    throw new Error(
      `Version mismatch — run "just release patch" or sync files manually:\n${mismatches.join("\n")}`,
    );
  }
  return canonical;
}

export function updateVersions(version) {
  const packageJson = readJson("package.json");
  packageJson.version = version;
  writeJson("package.json", packageJson);

  const tauriConfig = readJson("src-tauri/tauri.conf.json");
  tauriConfig.version = version;
  writeJson("src-tauri/tauri.conf.json", tauriConfig);

  const cargoPath = path.resolve(rootDir, "src-tauri/Cargo.toml");
  const cargo = fs.readFileSync(cargoPath, "utf8");
  const updatedCargo = cargo.replace(
    /^version\s*=\s*"[0-9]+\.[0-9]+\.[0-9]+"$/m,
    `version = "${version}"`,
  );
  if (cargo === updatedCargo) {
    throw new Error("Failed to update version in src-tauri/Cargo.toml");
  }
  fs.writeFileSync(cargoPath, updatedCargo);

  const indexPath = path.resolve(rootDir, "index.html");
  const indexHtml = fs.readFileSync(indexPath, "utf8");
  const updatedIndex = indexHtml.replace(
    /(id="app-version-badge"[^>]*>)v[0-9]+\.[0-9]+\.[0-9]+(<\/(?:span|button)>)/,
    `$1v${version}$2`,
  );
  if (indexHtml === updatedIndex) {
    throw new Error("Failed to update version badge in index.html");
  }
  fs.writeFileSync(indexPath, updatedIndex);
}

const SECRET_FILE = /(^|\/)(\.env(\..+)?|\.npmrc|\.netrc|id_(rsa|ed25519|ecdsa)|credentials(\.json)?|[^/]+\.(pem|key|p12|pfx|p8|mobileprovision))$/i;

/** Paths in `git status --porcelain -z` output that look like secrets. */
export function secretPaths(porcelain) {
  return porcelain
    .split("\0")
    .filter((entry) => /^..\s/.test(entry) && !entry.slice(0, 2).includes("D"))
    .map((entry) => entry.slice(3))
    .filter((file) => SECRET_FILE.test(file));
}

/**
 * Commits all outstanding work, new files included, with a message from
 * aicommit. In a terminal aicommit shows the message and asks first; answering
 * no stops the release.
 */
function commitPendingWork() {
  // Listed explicitly: a global status.showUntrackedFiles=no hides new files.
  const pending = run("git", ["status", "--porcelain", "-z", "--untracked-files=all"], {
    capture: true,
  });
  if (!pending) return;

  const secrets = secretPaths(pending);
  if (secrets.length) {
    throw new Error(
      `These look like secrets, so nothing was committed. Ignore or remove them first:\n${secrets.join("\n")}`,
    );
  }
  ensureCommand("aicommit", "Install aicommit, or commit your changes yourself.", "--help");
  console.log("Committing outstanding changes before the release:");
  run("git", ["status", "--short", "--untracked-files=all"]);
  run("aicommit", ["-a"]);
}

/** Files the version bump edits. Other work is committed separately, before it. */
export const RELEASE_FILES = [
  "package.json",
  "src-tauri/tauri.conf.json",
  "src-tauri/Cargo.toml",
  "src-tauri/Cargo.lock",
  "index.html",
];

/** Release page text. Installers are attached by .github/workflows/release.yml. */
export function releaseNotes(tag) {
  return [
    `Release ${tag}`,
    "",
    "Downloads (attached below once the build workflow finishes, ~15 min):",
    "",
    "- **macOS** (supported): `.dmg`, universal for Apple silicon and Intel",
    "- **Windows** (experimental): `.msi` or `-setup.exe`",
    "- **Linux** (experimental): `.AppImage`, `.deb`, or `.rpm`",
    "",
    "Windows and Linux builds are new and lightly tested: each tab opens as a",
    "separate window, and in-app updates are macOS-only. Builds are unsigned, so",
    "macOS Gatekeeper and Windows SmartScreen warn on first launch.",
  ].join("\n");
}

export function releaseCommandPlan({ branch, tag, nextVersion }) {
  return [
    // Refresh only Lumina's own entry in Cargo.lock. `generate-lockfile` would
    // re-resolve and upgrade every dependency, forcing a full Rust recompile.
    ["cargo", ["update", "--workspace", "--manifest-path", "src-tauri/Cargo.toml"]],
    ["git", ["add", "--", ...RELEASE_FILES]],
    ["git", ["commit", "-m", `chore(release): v${nextVersion}`]],
    ["git", ["tag", "-a", tag, "-m", `Release ${tag}`]],
    ["git", ["push", "origin", branch]],
    ["git", ["push", "origin", tag]],
    [
      "gh",
      [
        "release",
        "create",
        tag,
        "--verify-tag",
        // The build workflow marks it latest once the macOS download is attached,
        // so "latest" never points at a release with nothing to download.
        "--latest=false",
        "--title",
        `Lumina ${tag}`,
        "--notes",
        releaseNotes(tag),
      ],
    ],
  ];
}

export function isMainModule() {
  return process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

export function checkTauriSync() {
  const cargoLock = fs.readFileSync(path.resolve(rootDir, "src-tauri/Cargo.lock"), "utf8");
  const rustMatch = cargoLock.match(/^name = "tauri"\nversion = "(\d+)\.(\d+)\.\d+"/m);
  if (!rustMatch) throw new Error("Could not find tauri version in src-tauri/Cargo.lock");
  const rustMajorMinor = `${rustMatch[1]}.${rustMatch[2]}`;

  const pnpmLock = fs.readFileSync(path.resolve(rootDir, "pnpm-lock.yaml"), "utf8");
  const npmMatch = pnpmLock.match(/'@tauri-apps\/api@(\d+)\.(\d+)\.\d+':/);
  if (!npmMatch) throw new Error("Could not find @tauri-apps/api version in pnpm-lock.yaml");
  const npmMajorMinor = `${npmMatch[1]}.${npmMatch[2]}`;

  if (rustMajorMinor !== npmMajorMinor) {
    throw new Error(
      `Tauri version mismatch: Rust crate=${rustMajorMinor}.x vs npm @tauri-apps/api=${npmMajorMinor}.x\n` +
      `Update @tauri-apps/api in package.json to "~${rustMajorMinor}.0" and run pnpm install.`,
    );
  }
}

if (isMainModule()) {
try {
  if (targetArg === "check") {
    const version = assertVersionsInSync();
    console.log(`All version sources match: ${version}`);
    process.exit(0);
  }

  const target = targetArg;
  ensureCommand("git", "Install git: https://git-scm.com/");
  ensureCommand("node", "Install Node.js: https://nodejs.org/");
  ensureCommand("cargo", "Install Rust toolchain: https://rustup.rs/");
  ensureCommand("gh", "Install GitHub CLI: https://cli.github.com/");

  checkTauriSync();

  const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"], { capture: true }).trim();
  if (branch === "HEAD") {
    throw new Error("Detached HEAD is not supported for release.");
  }

  const currentVersion = readJson("package.json").version;
  const nextVersion = resolveReleaseVersion(currentVersion, target);
  if (nextVersion === currentVersion) {
    throw new Error(`Version unchanged (${currentVersion}); nothing to release.`);
  }

  const tag = `v${nextVersion}`;
  try {
    run("git", ["rev-parse", "-q", "--verify", `refs/tags/${tag}`], { capture: true });
    throw new Error(`Tag already exists locally: ${tag}`);
  } catch (error) {
    if (error.message.startsWith("Tag already exists")) {
      throw error;
    }
  }

  try {
    run("git", ["ls-remote", "--exit-code", "--tags", "origin", `refs/tags/${tag}`], {
      capture: true,
    });
    throw new Error(`Tag already exists on origin: ${tag}`);
  } catch (error) {
    if (error.message.startsWith("Tag already exists")) {
      throw error;
    }
  }

  commitPendingWork();

  console.log(`Releasing version ${nextVersion} from ${currentVersion} on branch ${branch}`);

  updateVersions(nextVersion);
  assertVersionsInSync();
  for (const [command, args] of releaseCommandPlan({ branch, tag, nextVersion })) {
    run(command, args);
  }

  console.log(`Release version ${tag} committed, tagged, pushed, and published on GitHub.`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
}
