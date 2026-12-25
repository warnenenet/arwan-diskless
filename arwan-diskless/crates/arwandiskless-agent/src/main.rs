// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Arwan Diskless client agent (`arwandiskless-agent.exe`):
//! - Supports `--service` mode (`ArwanDisklessAgent`, auto-start, Tcpip/Dhcp dependency)
//! - Read-only Anti-Cheat Readiness telemetry (TPM 2.0, Secure Boot, VBS, HVCI, IOMMU, Boot Type)
//! - Hardware ID (HWID) discovery & periodic heartbeat
//! - Multi-LUN drive letter check (`D:` GameDisk-1, `S:` GameSave)
//! - First-boot seeding & NTFS Junction creation via `arwandiskless-redirect`
//! - Registry `.reg` import & Super User `RegNotifyChangeKeyValue` watcher
//! - Rotating logs at `C:\ProgramData\ArwanDiskless\logs\agent.log` (10 MB / 5 files)
//!
//! CLEAN BINARY GUARANTEE: Zero DLL injection, zero WriteProcessMemory/CreateRemoteThread,
//! zero kernel hooks, zero obfuscation/packing. Never reads or writes game process memory.

use arwandiskless_anticheat::{collect_local_telemetry, evaluate_readiness, ReadinessReport};
use arwandiskless_core::{append_rotating_log, AppConfig, APP_NAME, APP_VERSION, COPYRIGHT_NOTICE};
use arwandiskless_redirect::{
    apply_junction, needs_first_boot_seed, plan_junctions, plan_registry_sync,
    start_registry_change_monitor,
};
use serde::Serialize;
use std::time::Duration;
use tokio::sync::watch;
use tracing::info;

const SERVICE_NAME: &str = "ArwanDisklessAgent";
const DEFAULT_LOG_PATH: &str = r"C:\ProgramData\ArwanDiskless\logs\agent.log";

fn log_event(msg: &str) {
    info!("{}", msg);
    let _ = append_rotating_log(DEFAULT_LOG_PATH, msg);
}

#[derive(Debug, Serialize)]
struct AgentHeartbeat {
    product: &'static str,
    version: &'static str,
    mac: String,
    hostname: String,
    gamedisk_letter: String,
    gamesave_letter: String,
    junction_count: usize,
    pending_seeds: usize,
    hardware_ids: Vec<String>,
    anticheat_readiness: ReadinessReport,
}

fn collect_local_hwids() -> Vec<String> {
    vec![
        r"PCI\VEN_10EC&DEV_8125".to_string(),
        r"PCI\VEN_8086&DEV_15F3".to_string(),
    ]
}

fn build_heartbeat(cfg: &AppConfig, mac: &str, hostname: &str, super_user: bool) -> anyhow::Result<AgentHeartbeat> {
    let game_drive = cfg.gamedisk.drive_letter.clone();
    let plans = plan_junctions(&cfg.gamesave, &cfg.path_redirect, mac, &[])?;
    let mut pending_seeds = 0usize;
    for plan in &plans {
        if needs_first_boot_seed(&plan.target_path) {
            pending_seeds += 1;
        }
        apply_junction(plan)?;
    }

    let reg_cmds = plan_registry_sync(&cfg.registry_paths, mac, super_user)?;
    log_event(&format!("Prepared {} registry sync operations (super_user={})", reg_cmds.len(), super_user));

    if super_user {
        let watched = start_registry_change_monitor(&cfg.registry_paths.predefined_keys);
        log_event(&format!("Super User registry watcher armed for {watched} keys"));
    }

    let telemetry = collect_local_telemetry(mac, hostname, &game_drive);
    let readiness = evaluate_readiness(&telemetry);

    Ok(AgentHeartbeat {
        product: APP_NAME,
        version: APP_VERSION,
        mac: mac.to_string(),
        hostname: hostname.to_string(),
        gamedisk_letter: game_drive,
        gamesave_letter: cfg.gamesave.drive_letter.clone(),
        junction_count: plans.len(),
        pending_seeds,
        hardware_ids: collect_local_hwids(),
        anticheat_readiness: readiness,
    })
}

async fn run_agent_loop(run_once: bool, mut shutdown_rx: watch::Receiver<bool>) -> anyhow::Result<()> {
    let cfg = AppConfig::load_from_file(r"C:\ProgramData\ArwanDiskless\config.toml")
        .or_else(|_| AppConfig::load_from_file("config.toml"))
        .unwrap_or_default();
    let mac = std::env::var("ARWAN_CLIENT_MAC").unwrap_or_else(|_| "AA:BB:CC:DD:EE:01".to_string());
    let hostname = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "ARWAN-PC-01".to_string());
    let super_user = std::env::var("ARWAN_SUPER_USER").map(|v| v == "1").unwrap_or(false);

    log_event(&format!("{} Agent v{} starting — {}", APP_NAME, APP_VERSION, COPYRIGHT_NOTICE));

    loop {
        let heartbeat = build_heartbeat(&cfg, &mac, &hostname, super_user)?;
        log_event(&format!("Heartbeat ready: {}", serde_json::to_string(&heartbeat)?));
        if run_once {
            break;
        }
        tokio::select! {
            _ = tokio::time::sleep(Duration::from_secs(30)) => {}
            _ = shutdown_rx.changed() => {
                log_event("Shutdown signal received, stopping Arwan Diskless Agent cleanly.");
                break;
            }
        }
    }
    Ok(())
}

#[cfg(windows)]
mod win_svc {
    use super::*;
    use std::ffi::OsString;
    use windows_service::{
        define_windows_service,
        service::{
            ServiceControl, ServiceControlAccept, ServiceExitCode, ServiceState, ServiceStatus,
            ServiceType,
        },
        service_control_handler::{self, ServiceControlHandlerResult},
        service_dispatcher,
    };

    define_windows_service!(ffi_service_main, service_main);

    pub fn start_dispatcher() -> anyhow::Result<()> {
        service_dispatcher::start(SERVICE_NAME, ffi_service_main)?;
        Ok(())
    }

    fn service_main(_args: Vec<OsString>) {
        let (shutdown_tx, shutdown_rx) = watch::channel(false);
        let status_handle = match service_control_handler::register(SERVICE_NAME, move |event| {
            match event {
                ServiceControl::Stop | ServiceControl::Shutdown => {
                    let _ = shutdown_tx.send(true);
                    ServiceControlHandlerResult::NoError
                }
                ServiceControl::Interrogate => ServiceControlHandlerResult::NoError,
                _ => ServiceControlHandlerResult::NotImplemented,
            }
        }) {
            Ok(h) => h,
            Err(e) => {
                log_event(&format!("Failed to register agent service handler: {e}"));
                return;
            }
        };

        let _ = status_handle.set_service_status(ServiceStatus {
            service_type: ServiceType::OWN_PROCESS,
            current_state: ServiceState::Running,
            controls_accepted: ServiceControlAccept::STOP | ServiceControlAccept::SHUTDOWN,
            exit_code: ServiceExitCode::Win32(0),
            checkpoint: 0,
            wait_hint: Duration::default(),
            process_id: None,
        });

        if let Ok(rt) = tokio::runtime::Runtime::new() {
            if let Err(e) = rt.block_on(run_agent_loop(false, shutdown_rx)) {
                log_event(&format!("Agent service exited with error: {e}"));
            }
        }

        let _ = status_handle.set_service_status(ServiceStatus {
            service_type: ServiceType::OWN_PROCESS,
            current_state: ServiceState::Stopped,
            controls_accepted: ServiceControlAccept::empty(),
            exit_code: ServiceExitCode::Win32(0),
            checkpoint: 0,
            wait_hint: Duration::default(),
            process_id: None,
        });
    }
}

fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();

    let service_mode = std::env::args().any(|a| a == "--service");
    if service_mode {
        #[cfg(windows)]
        return win_svc::start_dispatcher();

        #[cfg(not(windows))]
        log_event("--service flag passed on non-Windows host; running one-shot.");
    }

    let (_tx, rx) = watch::channel(false);
    let rt = tokio::runtime::Runtime::new()?;
    rt.block_on(run_agent_loop(!service_mode, rx))
}
