// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Arwan Diskless server binary entrypoint (`arwandiskless-server.exe`).
//! Dual-mode executable (zero browser, zero localhost required for users):
//! - `--service`: Windows Service (`ArwanDisklessServer`) exposing Named Pipe IPC
//!   `\\.\pipe\arwandiskless-server` plus optional Axum HTTP API for external scripting.
//! - no arguments: Launches native pure-Rust desktop GUI (`eframe`/`egui`) with tray icon.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod gui;
mod tray;

use arwandiskless_api::{build_router, run_named_pipe_server, ApiState, PIPE_NAME};
use arwandiskless_cache::LockFreeCache;
use arwandiskless_core::{append_rotating_log, AppConfig, APP_NAME, APP_VERSION, COPYRIGHT_NOTICE};
use arwandiskless_writeback::WritebackEngine;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::{watch, RwLock};
use tracing::info;

const SERVICE_NAME: &str = "ArwanDisklessServer";
const DEFAULT_LOG_PATH: &str = r"C:\ProgramData\ArwanDiskless\logs\server.log";
const DEFAULT_CONFIG_PATH: &str = r"C:\ProgramData\ArwanDiskless\config.toml";

fn log_event(msg: &str) {
    info!("{}", msg);
    let _ = append_rotating_log(DEFAULT_LOG_PATH, msg);
}

async fn run_server(mut shutdown_rx: watch::Receiver<bool>) -> anyhow::Result<()> {
    let cfg = AppConfig::load_from_file(DEFAULT_CONFIG_PATH)
        .or_else(|_| AppConfig::load_from_file("config.toml"))
        .unwrap_or_else(|_| {
            log_event("config.toml not found, using built-in Arwan Diskless defaults");
            AppConfig::default()
        });

    log_event(&format!("{} v{} starting -- {}", APP_NAME, APP_VERSION, COPYRIGHT_NOTICE));
    let addr: SocketAddr = format!("0.0.0.0:{}", cfg.server.api_port).parse()?;

    let cache = Arc::new(LockFreeCache::new(
        (cfg.cache.os_ram_cache_gb as u64) * 1024,
        (cfg.cache.game_ram_cache_gb as u64) * 1024,
        cfg.cache.block_size_kb as usize,
    ));
    let writeback = Arc::new(WritebackEngine::new(cfg.writeback.ram_buffer_mb_per_client as u64));

    let state = ApiState {
        config: Arc::new(RwLock::new(cfg)),
        clients: Arc::new(RwLock::new(Vec::new())),
        cache,
        writeback,
        started_at: Instant::now(),
        load_balancer_enabled: false,
    };

    // Start Windows Named Pipe IPC server for the native desktop GUI
    let pipe_state = state.clone();
    let pipe_shutdown = shutdown_rx.clone();
    let pipe_handle = tokio::spawn(async move {
        log_event(&format!("Named Pipe IPC listening on {PIPE_NAME}"));
        if let Err(e) = run_named_pipe_server(pipe_state, pipe_shutdown).await {
            log_event(&format!("Named Pipe IPC server error: {e}"));
        }
    });

    // Optional Axum HTTP API retained strictly for external scripting / integration
    let app = build_router(state);
    let listener = tokio::net::TcpListener::bind(addr).await?;
    log_event(&format!("Optional scripting API listening on http://{addr}"));

    axum::serve(listener, app)
        .with_graceful_shutdown(async move {
            let _ = shutdown_rx.changed().await;
            log_event("Shutdown signal received, stopping Arwan Diskless server cleanly.");
        })
        .await?;

    let _ = pipe_handle.await;
    Ok(())
}

#[cfg(windows)]
mod win_svc {
    use super::*;
    use std::ffi::OsString;
    use std::time::Duration;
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
                log_event(&format!("Failed to register service handler: {e}"));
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
            if let Err(e) = rt.block_on(run_server(shutdown_rx)) {
                log_event(&format!("Server service exited with error: {e}"));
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
    let args: Vec<String> = std::env::args().collect();
    let service_mode = args.iter().any(|a| a == "--service");
    let headless_mode = args.iter().any(|a| a == "--headless");

    if service_mode {
        tracing_subscriber::fmt()
            .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
            .init();

        #[cfg(windows)]
        return win_svc::start_dispatcher();

        #[cfg(not(windows))]
        {
            let (_tx, rx) = watch::channel(false);
            let rt = tokio::runtime::Runtime::new()?;
            return rt.block_on(run_server(rx));
        }
    }

    if headless_mode {
        tracing_subscriber::fmt()
            .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
            .init();
        let (_tx, rx) = watch::channel(false);
        let rt = tokio::runtime::Runtime::new()?;
        return rt.block_on(run_server(rx));
    }

    // Default (double-click from Desktop / Start Menu): launch pure-Rust native GUI
    gui::run_server_gui()
}
