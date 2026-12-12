fn main() {
    build_info();
    // On Windows the dialog plugin needs Common Controls v6, which comes from
    // the application manifest. tauri-build embeds its manifest only in the
    // app executable, so `cargo test` executables fail to start with
    // STATUS_ENTRYPOINT_NOT_FOUND. Hand the same manifest to the MSVC linker
    // instead: link args apply to every executable of the crate, tests included.
    let msvc = std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc");
    if !msvc {
        tauri_build::build();
        return;
    }
    let manifest = std::path::Path::new(&std::env::var("CARGO_MANIFEST_DIR").unwrap()).join("windows-app-manifest.xml");
    println!("cargo:rerun-if-changed={}", manifest.display());
    println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
    println!("cargo:rustc-link-arg=/MANIFESTINPUT:{}", manifest.display());
    let windows = tauri_build::WindowsAttributes::new_without_app_manifest();
    tauri_build::try_build(tauri_build::Attributes::new().windows_attributes(windows)).expect("tauri-build failed");
}

/// Versions shown in the About dialog: rsg4ometry's from Cargo.lock and the
/// git commit the app is built from (when built from a git checkout).
fn build_info() {
    let dir = std::path::PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let lock = dir.join("Cargo.lock");
    println!("cargo:rerun-if-changed={}", lock.display());
    let lock = std::fs::read_to_string(lock).unwrap_or_default();
    let mut rsg = String::from("unknown");
    if let Some(block) = lock.split("[[package]]").find(|b| b.contains("name = \"rsg4ometry\"")) {
        let field = |k: &str| {
            block.lines().find_map(|l| {
                l.strip_prefix(k).map(|v| v.trim_matches(|c| c == ' ' || c == '=' || c == '"').to_string())
            })
        };
        rsg = field("version").unwrap_or(rsg);
        // git dependency: "git+https://...?tag=v0.1.0#<commit>"
        if let Some(src) = field("source").filter(|s| s.starts_with("git+")) {
            if let Some(commit) = src.rsplit('#').next() {
                rsg = format!("{rsg} ({})", &commit[..commit.len().min(7)]);
            }
        }
    }
    println!("cargo:rustc-env=GDML_VIEWER_RSG4OMETRY_VERSION={rsg}");

    let git_dir = dir.join("../.git");
    if git_dir.exists() {
        for f in ["HEAD", "logs/HEAD"] {
            if git_dir.join(f).exists() {
                println!("cargo:rerun-if-changed={}", git_dir.join(f).display());
            }
        }
    }
    let commit = std::process::Command::new("git")
        .args(["rev-parse", "--short=8", "HEAD"])
        .current_dir(&dir)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();
    println!("cargo:rustc-env=GDML_VIEWER_GIT_COMMIT={commit}");
}
