// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Arwan Diskless Image Maker (`arwandiskless-imagemaker.exe`):
//! Captures the Windows OS partition into a VHDX image while excluding
//! `C:\ArwanImageMaker\`, `D:\` (GameDisk), and `S:\` (GameSave), then performs
//! a safe delayed self-uninstall of ONLY `C:\ArwanImageMaker\` without ever
//! touching the Agent, `agent.toml`, logs, `ArwanDisklessAgent`, or Root CA.

use arwandiskless_core::{AppConfig, APP_NAME, APP_VERSION, COPYRIGHT_NOTICE};
use serde::Serialize;
use std::io::{self, Write};
use tracing::info;

const DEFAULT_INSTALL_DIR: &str = r"C:\ArwanImageMaker";

const PROTECTED_PATHS: &[&str] = &[
    r"c:\program files\arwandiskless\agent",
    r"c:\programdata\arwandiskless",
    r"agent.toml",
    r"logs",
];

#[derive(Debug, Serialize)]
struct CapturePlan {
    product: &'static str,
    version: &'static str,
    image_name: String,
    source_volume: String,
    server_upload_url: String,
    excluded_paths: Vec<String>,
    self_uninstall_after_upload: bool,
}

fn should_exclude(path: &str, exclusions: &[String]) -> bool {
    let norm = path.trim().to_ascii_lowercase().replace('/', "\\");
    exclusions.iter().any(|ex| {
        let e = ex.trim().to_ascii_lowercase().replace('/', "\\");
        !e.is_empty() && norm.starts_with(&e)
    })
}

/// Ensures self-uninstall can NEVER delete Agent binaries, configs, logs, or Root CA.
fn is_safe_uninstall_target(dir: &str) -> bool {
    let norm = dir.trim().trim_end_matches(['\\', '/']).to_ascii_lowercase().replace('/', "\\");
    if norm != r"c:\arwanimagemaker" {
        return false;
    }
    !PROTECTED_PATHS.iter().any(|p| norm.contains(p))
}

fn build_self_uninstall_args(install_dir: &str) -> String {
    format!(
        "timeout /t 3 /nobreak >nul & rmdir /s /q \"{dir}\"",
        dir = install_dir
    )
}

fn confirm_prompt(question: &str, skip_prompt: bool) -> bool {
    if skip_prompt {
        return true;
    }
    print!("{question} [y/N]: ");
    let _ = io::stdout().flush();
    let mut answer = String::new();
    if io::stdin().read_line(&mut answer).is_ok() {
        matches!(answer.trim().to_ascii_lowercase().as_str(), "y" | "yes")
    } else {
        false
    }
}

#[cfg(windows)]
fn remove_imagemaker_artifacts_sync(install_dir: &str) {
    use std::process::Command;
    // Remove Image Maker uninstall key (never touches ArwanDisklessAgent)
    let _ = Command::new("reg")
        .args([
            "delete",
            r"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\ArwanDisklessImageMaker",
            "/f",
        ])
        .status();

    // Remove Image Maker Start Menu shortcut & local config file synchronously
    let _ = std::fs::remove_file(
        r"C:\ProgramData\Microsoft\Windows\Start Menu\Programs\Arwan Diskless\Arwan Image Maker.lnk",
    );
    let _ = std::fs::remove_file(format!(r"{install_dir}\imagemaker.toml"));
}

#[cfg(windows)]
fn execute_self_uninstall(install_dir: &str) -> anyhow::Result<()> {
    use std::process::Command;
    if !is_safe_uninstall_target(install_dir) {
        anyhow::bail!("Refusing unsafe self-uninstall target: {install_dir}");
    }
    remove_imagemaker_artifacts_sync(install_dir);

    let delayed_cmd = build_self_uninstall_args(install_dir);
    Command::new("cmd")
        .args(["/C", &delayed_cmd])
        .spawn()?;
    Ok(())
}

#[cfg(not(windows))]
fn execute_self_uninstall(install_dir: &str) -> anyhow::Result<()> {
    if !is_safe_uninstall_target(install_dir) {
        anyhow::bail!("Refusing unsafe self-uninstall target: {install_dir}");
    }
    info!(
        command = %format!("cmd /C {}", build_self_uninstall_args(install_dir)),
        "Simulated delayed self-uninstall on non-Windows host (Agent untouched)"
    );
    Ok(())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();

    let args: Vec<String> = std::env::args().collect();
    let auto_yes = args.iter().any(|a| a == "--yes" || a == "--no-prompt");
    let cfg = AppConfig::load_from_file("config.toml").unwrap_or_default();

    info!("{} Image Maker v{} starting — {}", APP_NAME, APP_VERSION, COPYRIGHT_NOTICE);

    if args.iter().any(|a| a == "--self-uninstall") {
        if !confirm_prompt(
            "Hapus C:\\ArwanImageMaker setelah keluar? (Agent & Root CA tetap aman)",
            auto_yes,
        ) {
            info!("Self-uninstall dibatalkan oleh pengguna.");
            return Ok(());
        }
        info!("Executing safe delayed self-uninstall from {}", DEFAULT_INSTALL_DIR);
        execute_self_uninstall(DEFAULT_INSTALL_DIR)?;
        if confirm_prompt("Restart komputer sekarang untuk menyelesaikan pembersihan?", false) {
            info!("Pengguna memilih restart manual setelah upload.");
        }
        return Ok(());
    }

    let plan = CapturePlan {
        product: APP_NAME,
        version: APP_VERSION,
        image_name: "win11-golden-24h2.vhdx".to_string(),
        source_volume: r"C:\".to_string(),
        server_upload_url: format!("http://{}:{}/api/images/upload", cfg.server.bind_ip, cfg.server.api_port),
        excluded_paths: cfg.image.imagemaker_exclude.clone(),
        self_uninstall_after_upload: true,
    };

    assert!(should_exclude(r"C:\ArwanImageMaker\tool.exe", &plan.excluded_paths));
    assert!(should_exclude(r"D:\Games\Valorant", &plan.excluded_paths));
    assert!(should_exclude(r"S:\Persist\AABBCC", &plan.excluded_paths));

    info!("Capture plan ready: {}", serde_json::to_string_pretty(&plan)?);
    info!("Delayed self-uninstall command: cmd /C {}", build_self_uninstall_args(DEFAULT_INSTALL_DIR));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn excludes_imagemaker_gamedisk_and_gamesave() {
        let excludes = AppConfig::default().image.imagemaker_exclude;
        assert!(should_exclude(r"C:\ArwanImageMaker\arwandiskless-imagemaker.exe", &excludes));
        assert!(should_exclude(r"D:\SteamLibrary\steamapps", &excludes));
        assert!(should_exclude(r"S:\Shared\Steam", &excludes));
        assert!(!should_exclude(r"C:\Windows\System32\ntoskrnl.exe", &excludes));
    }

    #[test]
    fn self_uninstall_protects_agent_and_uses_safe_delay() {
        assert!(is_safe_uninstall_target(r"C:\ArwanImageMaker"));
        assert!(!is_safe_uninstall_target(r"C:\Program Files\ArwanDiskless\Agent"));
        assert!(!is_safe_uninstall_target(r"C:\ProgramData\ArwanDiskless"));
        assert!(!is_safe_uninstall_target(r"C:\"));

        let cmd = build_self_uninstall_args(DEFAULT_INSTALL_DIR);
        assert!(cmd.contains("timeout /t 3 /nobreak >nul"));
        assert!(cmd.contains(r#"rmdir /s /q "C:\ArwanImageMaker""#));
    }
}
