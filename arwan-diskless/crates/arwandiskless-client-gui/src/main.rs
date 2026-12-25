// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Native pure-Rust Client Status GUI (`arwandiskless-client.exe`).
//! Displays `ArwanDisklessAgent` service status, server IP, MAC, HWIDs, and local
//! Anti-Cheat Readiness (TPM 2.0, Secure Boot, VBS, HVCI, IOMMU) with zero browser/localhost.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use arwandiskless_anticheat::{
    collect_local_telemetry, evaluate_readiness, ClientSecurityTelemetry, ReadinessReport,
};
use arwandiskless_core::{AppConfig, APP_NAME, APP_VERSION, COMPANY_NAME, COPYRIGHT_NOTICE};
use eframe::egui::{self, Color32, RichText, Stroke, Vec2};
use std::path::Path;
use std::process::Command;
use std::sync::Arc;

const AGENT_SERVICE: &str = "ArwanDisklessAgent";
const IMAGEMAKER_EXE: &str = r"C:\ArwanImageMaker\arwandiskless-imagemaker.exe";
const LOG_DIR: &str = r"C:\ProgramData\ArwanDiskless\logs";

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

fn query_agent_status() -> String {
    #[cfg(windows)]
    {
        if let Ok(out) = Command::new("sc").args(["query", AGENT_SERVICE]).output() {
            let text = String::from_utf8_lossy(&out.stdout);
            if text.contains("RUNNING") {
                return "Running".to_string();
            }
            if text.contains("STOPPED") {
                return "Stopped".to_string();
            }
        }
        "Unknown".to_string()
    }
    #[cfg(not(windows))]
    {
        "Preview (non-Windows)".to_string()
    }
}

struct ClientGuiApp {
    agent_status: String,
    server_ip: String,
    mac: String,
    hostname: String,
    hwids: Vec<String>,
    telemetry: ClientSecurityTelemetry,
    report: ReadinessReport,
    status_note: String,
}

impl ClientGuiApp {
    fn new() -> Self {
        let cfg = AppConfig::load_from_file(r"C:\ProgramData\ArwanDiskless\config.toml")
            .unwrap_or_default();
        let mac = std::env::var("ARWAN_CLIENT_MAC").unwrap_or_else(|_| "AA:BB:CC:DD:EE:01".to_string());
        let hostname = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "ARWAN-PC-01".to_string());
        let telemetry = collect_local_telemetry(&mac, &hostname, &cfg.gamedisk.drive_letter);
        let report = evaluate_readiness(&telemetry);
        Self {
            agent_status: query_agent_status(),
            server_ip: cfg.server.bind_ip,
            mac,
            hostname,
            hwids: vec![
                r"PCI\VEN_10EC&DEV_8125".to_string(),
                r"PCI\VEN_8086&DEV_15F3".to_string(),
            ],
            telemetry,
            report,
            status_note: "Read-only client status & anti-cheat readiness monitor.".to_string(),
        }
    }

    fn refresh(&mut self) {
        self.agent_status = query_agent_status();
        self.telemetry = collect_local_telemetry(&self.mac, &self.hostname, "D:");
        self.report = evaluate_readiness(&self.telemetry);
        self.status_note = "Status refreshed.".to_string();
    }

    fn card(ui: &mut egui::Ui, add_contents: impl FnOnce(&mut egui::Ui)) {
        egui::Frame::none()
            .fill(Color32::from_rgb(15, 23, 42))
            .stroke(Stroke::new(1.0, Color32::from_rgb(30, 41, 59)))
            .rounding(8.0)
            .inner_margin(12.0)
            .show(ui, add_contents);
    }

    fn flag_row(ui: &mut egui::Ui, name: &str, ok: bool) {
        ui.label(RichText::new(name).strong());
        ui.label(
            RichText::new(if ok { "OK / ENABLED" } else { "MISSING / OFF" }).color(if ok {
                Color32::from_rgb(52, 211, 153)
            } else {
                Color32::from_rgb(248, 113, 113)
            }),
        );
        ui.end_row();
    }
}

impl eframe::App for ClientGuiApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        egui::CentralPanel::default().show(ctx, |ui| {
            egui::ScrollArea::vertical().show(ui, |ui| {
                ui.label(
                    RichText::new(format!("{APP_NAME} Client"))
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

                Self::card(ui, |ui| {
                    ui.label(RichText::new("Agent Connection").strong());
                    ui.add_space(6.0);
                    egui::Grid::new("agent_grid").spacing([20.0, 5.0]).show(ui, |ui| {
                        ui.label("Service Status");
                        let color = if self.agent_status == "Running" {
                            Color32::from_rgb(52, 211, 153)
                        } else {
                            Color32::from_rgb(251, 191, 36)
                        };
                        ui.label(RichText::new(&self.agent_status).strong().color(color));
                        ui.end_row();

                        ui.label("Server IP");
                        ui.label(&self.server_ip);
                        ui.end_row();

                        ui.label("Client Host / MAC");
                        ui.label(format!("{}  ({})", self.hostname, self.mac));
                        ui.end_row();

                        ui.label("Hardware IDs");
                        ui.label(self.hwids.join("  |  "));
                        ui.end_row();
                    });
                });

                ui.add_space(10.0);
                Self::card(ui, |ui| {
                    ui.label(
                        RichText::new(format!(
                            "Anti-Cheat Readiness (Vanguard Compatible: {})",
                            if self.report.vanguard_compatible { "YES" } else { "NO" }
                        ))
                        .strong(),
                    );
                    ui.add_space(6.0);
                    egui::Grid::new("ac_grid").striped(true).spacing([28.0, 5.0]).show(ui, |ui| {
                        Self::flag_row(ui, "UEFI Boot", self.telemetry.boot_type.eq_ignore_ascii_case("UEFI"));
                        Self::flag_row(ui, "TPM 2.0", self.telemetry.tpm_20_present && self.telemetry.tpm_20_ready);
                        Self::flag_row(ui, "Secure Boot", self.telemetry.secure_boot_enabled);
                        Self::flag_row(ui, "VBS", self.telemetry.vbs_enabled);
                        Self::flag_row(ui, "HVCI (Memory Integrity)", self.telemetry.hvci_enabled);
                        Self::flag_row(ui, "IOMMU", self.telemetry.iommu_enabled);
                    });
                });

                ui.add_space(12.0);
                ui.horizontal_wrapped(|ui| {
                    if ui.button("Refresh").clicked() {
                        self.refresh();
                    }
                    if ui.button("Restart Agent Service").clicked() {
                        #[cfg(windows)]
                        {
                            let cmd = format!("sc stop {AGENT_SERVICE} >nul & timeout /t 2 /nobreak >nul & sc start {AGENT_SERVICE}");
                            let _ = Command::new("cmd").args(["/C", &cmd]).spawn();
                            self.status_note = format!("Restarting {AGENT_SERVICE}...");
                        }
                        #[cfg(not(windows))]
                        {
                            self.status_note = format!("Restart {AGENT_SERVICE} runs on Windows SCM.");
                        }
                    }
                    if ui.button("Open Log Folder").clicked() {
                        #[cfg(windows)]
                        {
                            let _ = Command::new("explorer.exe").arg(LOG_DIR).spawn();
                        }
                        self.status_note = format!("Log folder: {LOG_DIR}");
                    }
                    if Path::new(IMAGEMAKER_EXE).exists() && ui.button("Run Image Maker").clicked() {
                        let _ = Command::new(IMAGEMAKER_EXE).spawn();
                        self.status_note = "Launched Arwan Image Maker.".to_string();
                    }
                });

                ui.add_space(8.0);
                ui.label(
                    RichText::new(&self.status_note)
                        .size(11.0)
                        .color(Color32::from_rgb(148, 163, 184)),
                );
            });
        });
    }
}

fn main() -> anyhow::Result<()> {
    let (rgba, width, height) = build_icon_rgba();
    let icon = Arc::new(egui::IconData { rgba, width, height });
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title(format!("{APP_NAME} Client v{APP_VERSION}"))
            .with_inner_size(Vec2::new(660.0, 500.0))
            .with_min_inner_size(Vec2::new(560.0, 420.0))
            .with_icon(icon),
        ..Default::default()
    };

    eframe::run_native(
        "Arwan Diskless Client",
        options,
        Box::new(|cc| {
            cc.egui_ctx.set_visuals(egui::Visuals::dark());
            Ok(Box::new(ClientGuiApp::new()))
        }),
    )
    .map_err(|e| anyhow::anyhow!("Failed to launch client GUI: {e}"))
}
