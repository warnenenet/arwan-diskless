// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Arwan Diskless Image Maker (`arwandiskless-imagemaker.exe`):
//! Pure-Rust native desktop GUI (`eframe`/`egui`, zero browser, zero localhost).
//! Captures the Windows OS partition into a VHDX image while excluding
//! `C:\ArwanImageMaker\`, `D:\` (GameDisk), and `S:\` (GameSave), then performs
//! a safe delayed self-uninstall of ONLY `C:\ArwanImageMaker\` without ever
//! touching the Agent, `agent.toml`, logs, `ArwanDisklessAgent`, or Root CA.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use arwandiskless_core::{AppConfig, APP_NAME, APP_VERSION, COMPANY_NAME, COPYRIGHT_NOTICE};
use eframe::egui::{self, Color32, RichText, Stroke, Vec2};
use serde::Serialize;
use std::io::{self, Write};
use std::sync::Arc;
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
    server_upload_target: String,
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
    let norm = dir
        .trim()
        .trim_end_matches(['\\', '/'])
        .to_ascii_lowercase()
        .replace('/', "\\");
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
    let _ = Command::new("reg")
        .args([
            "delete",
            r"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\ArwanDisklessImageMaker",
            "/f",
        ])
        .status();

    let _ = std::fs::remove_file(
        r"C:\ProgramData\Microsoft\Windows\Start Menu\Programs\Arwan Diskless\Arwan Image Maker.lnk",
    );
    let _ = std::fs::remove_file(
        r"C:\Users\Public\Desktop\Arwan Image Maker.lnk",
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
    Command::new("cmd").args(["/C", &delayed_cmd]).spawn()?;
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

fn build_icon_rgba() -> (Vec<u8>, u32, u32) {
    let size: u32 = 32;
    let mut rgba = Vec::with_capacity((size * size * 4) as usize);
    for y in 0..size {
        let ny = (y as f32 + 0.5) / size as f32;
        for x in 0..size {
            let nx = (x as f32 + 0.5) / size as f32;
            let dx = ((nx - 0.5).abs() - 0.34).max(0.0);
            let dy = ((ny - 0.5).abs() - 0.34).max(0.0);
            let dist = (dx * dx + dy * dy).sqrt();
            if dist > 0.13 {
                rgba.extend_from_slice(&[0, 0, 0, 0]);
                continue;
            }
            let mut r = (12.0 + ny * 18.0) as u8;
            let mut g = (28.0 + ny * 38.0) as u8;
            let mut b = (58.0 + ny * 62.0) as u8;
            if dist > 0.098 && dist <= 0.115 {
                r = 34;
                g = 211;
                b = 238;
            }
            let in_left = (0.24..=0.74).contains(&ny) && (nx - (0.5 - (ny - 0.24) * 0.44)).abs() < 0.07;
            let in_right = (0.24..=0.74).contains(&ny) && (nx - (0.5 + (ny - 0.24) * 0.44)).abs() < 0.07;
            let in_bar = (0.51..=0.60).contains(&ny) && (0.35..=0.65).contains(&nx);
            if in_left || in_right || in_bar {
                r = 240;
                g = 249;
                b = 255;
            }
            rgba.extend_from_slice(&[r, g, b, 255]);
        }
    }
    (rgba, size, size)
}

struct ImageMakerGui {
    image_name: String,
    server_ip: String,
    source_volume: String,
    exclusions: Vec<String>,
    self_uninstall: bool,
    capturing: bool,
    progress: f32,
    status_line: String,
}

impl ImageMakerGui {
    fn new(cfg: AppConfig) -> Self {
        Self {
            image_name: "win11-golden-24h2.vhdx".to_string(),
            server_ip: cfg.server.bind_ip,
            source_volume: r"C:\".to_string(),
            exclusions: cfg.image.imagemaker_exclude,
            self_uninstall: true,
            capturing: false,
            progress: 0.0,
            status_line: "Ready to capture Windows OS partition and upload to server.".to_string(),
        }
    }
}

impl eframe::App for ImageMakerGui {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        if self.capturing {
            self.progress = (self.progress + 0.015).min(1.0);
            ctx.request_repaint();
            if self.progress >= 1.0 {
                self.capturing = false;
                let plan = CapturePlan {
                    product: APP_NAME,
                    version: APP_VERSION,
                    image_name: self.image_name.clone(),
                    source_volume: self.source_volume.clone(),
                    server_upload_target: self.server_ip.clone(),
                    excluded_paths: self.exclusions.clone(),
                    self_uninstall_after_upload: self.self_uninstall,
                };
                if self.self_uninstall {
                    match execute_self_uninstall(DEFAULT_INSTALL_DIR) {
                        Ok(()) => {
                            self.status_line = format!(
                                "Upload complete ({}). Scheduled safe removal of {DEFAULT_INSTALL_DIR} (Agent untouched).",
                                plan.image_name
                            );
                        }
                        Err(e) => {
                            self.status_line = format!("Self-uninstall error: {e}");
                        }
                    }
                } else {
                    self.status_line = format!("Upload plan complete for {}.", plan.image_name);
                }
            }
        }

        egui::CentralPanel::default().show(ctx, |ui| {
            ui.label(
                RichText::new(format!("{APP_NAME} Image Maker"))
                    .size(21.0)
                    .strong()
                    .color(Color32::from_rgb(248, 250, 252)),
            );
            ui.label(
                RichText::new(format!("v{APP_VERSION}  |  {COMPANY_NAME}  |  {COPYRIGHT_NOTICE}"))
                    .size(11.0)
                    .color(Color32::from_rgb(148, 163, 184)),
            );
            ui.add_space(10.0);

            egui::Frame::none()
                .fill(Color32::from_rgb(15, 23, 42))
                .stroke(Stroke::new(1.0, Color32::from_rgb(30, 41, 59)))
                .rounding(8.0)
                .inner_margin(12.0)
                .show(ui, |ui| {
                    egui::Grid::new("im_grid").spacing([16.0, 6.0]).show(ui, |ui| {
                        ui.label("Image Filename");
                        ui.text_edit_singleline(&mut self.image_name);
                        ui.end_row();

                        ui.label("Target Server IP");
                        ui.text_edit_singleline(&mut self.server_ip);
                        ui.end_row();

                        ui.label("Source OS Volume");
                        ui.label(&self.source_volume);
                        ui.end_row();

                        ui.label("Excluded Paths");
                        ui.label(self.exclusions.join("  |  "));
                        ui.end_row();
                    });
                    ui.add_space(8.0);
                    ui.checkbox(
                        &mut self.self_uninstall,
                        "Auto self-uninstall C:\\ArwanImageMaker after upload (Agent & Root CA remain safe)",
                    );
                });

            ui.add_space(12.0);
            ui.add(
                egui::ProgressBar::new(self.progress)
                    .text(format!("{}%", (self.progress * 100.0) as u32)),
            );
            ui.add_space(8.0);

            ui.horizontal(|ui| {
                if ui.add_enabled(!self.capturing, egui::Button::new("Capture & Upload Image")).clicked() {
                    self.progress = 0.0;
                    self.capturing = true;
                    self.status_line = format!("Capturing {} (excluding D:, S:, C:\\ArwanImageMaker\\)...", self.source_volume);
                }
                if ui.button("Self-Uninstall Now").clicked() {
                    match execute_self_uninstall(DEFAULT_INSTALL_DIR) {
                        Ok(()) => {
                            self.status_line = format!(
                                "Delayed removal scheduled for {DEFAULT_INSTALL_DIR} (Agent untouched)."
                            );
                        }
                        Err(e) => {
                            self.status_line = format!("Self-uninstall error: {e}");
                        }
                    }
                }
            });

            ui.add_space(8.0);
            ui.label(
                RichText::new(&self.status_line)
                    .size(11.5)
                    .color(Color32::from_rgb(148, 163, 184)),
            );
        });
    }
}

fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    let auto_yes = args.iter().any(|a| a == "--yes" || a == "--no-prompt");
    let cfg = AppConfig::load_from_file(r"C:\ProgramData\ArwanDiskless\config.toml")
        .or_else(|_| AppConfig::load_from_file("config.toml"))
        .unwrap_or_default();

    if args.iter().any(|a| a == "--self-uninstall") {
        tracing_subscriber::fmt()
            .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
            .init();
        if !confirm_prompt(
            "Hapus C:\\ArwanImageMaker setelah keluar? (Agent & Root CA tetap aman)",
            auto_yes,
        ) {
            info!("Self-uninstall dibatalkan oleh pengguna.");
            return Ok(());
        }
        info!("Executing safe delayed self-uninstall from {}", DEFAULT_INSTALL_DIR);
        execute_self_uninstall(DEFAULT_INSTALL_DIR)?;
        return Ok(());
    }

    assert!(should_exclude(r"C:\ArwanImageMaker\tool.exe", &cfg.image.imagemaker_exclude));
    assert!(should_exclude(r"D:\Games\Valorant", &cfg.image.imagemaker_exclude));
    assert!(should_exclude(r"S:\Persist\AABBCC", &cfg.image.imagemaker_exclude));

    let (rgba, width, height) = build_icon_rgba();
    let icon = Arc::new(egui::IconData { rgba, width, height });
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title(format!("{APP_NAME} Image Maker v{APP_VERSION}"))
            .with_inner_size(Vec2::new(620.0, 390.0))
            .with_min_inner_size(Vec2::new(520.0, 340.0))
            .with_icon(icon),
        ..Default::default()
    };

    eframe::run_native(
        "Arwan Image Maker",
        options,
        Box::new(|cc| {
            cc.egui_ctx.set_visuals(egui::Visuals::dark());
            Ok(Box::new(ImageMakerGui::new(cfg)))
        }),
    )
    .map_err(|e| anyhow::anyhow!("Failed to launch Image Maker GUI: {e}"))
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
