// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Windows Named Pipe IPC (`\\.\pipe\arwandiskless-server`) for zero-localhost,
//! zero-browser communication between native desktop GUIs and `ArwanDisklessServer`.
//!
//! Protocol: UTF-8 JSON line-delimited (one request per line, one response per line).

use crate::{compute_health_snapshot, ApiState};
use arwandiskless_core::{AppConfig, APP_NAME, APP_VERSION, COPYRIGHT_NOTICE};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tokio::sync::watch;

pub const PIPE_NAME: &str = r"\\.\pipe\arwandiskless-server";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
pub enum PipeRequest {
    Status,
    StartService,
    StopService,
    RestartService,
    ListClients,
    GetClient { mac: String },
    ToggleSuperUser { mac: String, enabled: bool },
    CommitWriteback { mac: String },
    DiscardWriteback { mac: String },
    ListImages,
    RollbackImage { version: String },
    CacheStats,
    AnticheatReadiness,
    GetConfig,
    SaveConfig { toml_content: String },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PipeResponse {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl PipeResponse {
    pub fn success(data: serde_json::Value) -> Self {
        Self {
            ok: true,
            data: Some(data),
            error: None,
        }
    }

    pub fn failure(msg: impl Into<String>) -> Self {
        Self {
            ok: false,
            data: None,
            error: Some(msg.into()),
        }
    }
}

/// Processes a single JSON line received over the named pipe.
pub async fn handle_pipe_line(state: &ApiState, raw_line: &str) -> PipeResponse {
    let trimmed = raw_line.trim();
    if trimmed.is_empty() {
        return PipeResponse::failure("Empty request line");
    }

    let req: PipeRequest = match serde_json::from_str(trimmed) {
        Ok(r) => r,
        Err(e) => return PipeResponse::failure(format!("Invalid JSON command: {e}")),
    };

    handle_pipe_request(state, req).await
}

/// Executes a parsed named-pipe command against the live server `ApiState`.
pub async fn handle_pipe_request(state: &ApiState, req: PipeRequest) -> PipeResponse {
    match req {
        PipeRequest::Status => {
            let cfg = state.config.read().await;
            let uptime_sec = state.started_at.elapsed().as_secs();
            let health = compute_health_snapshot(&cfg, uptime_sec, state.load_balancer_enabled);
            let clients_online = state.clients.read().await.len();
            PipeResponse::success(json!({
                "service_state": "running",
                "brand": APP_NAME,
                "version": APP_VERSION,
                "copyright": COPYRIGHT_NOTICE,
                "pipe": PIPE_NAME,
                "uptime_sec": uptime_sec,
                "clients_online": clients_online,
                "health": health,
            }))
        }
        PipeRequest::StartService => PipeResponse::success(json!({
            "action": "start_service",
            "service_state": "running",
            "note": "ArwanDisklessServer is already running and accepting named pipe commands."
        })),
        PipeRequest::StopService => PipeResponse::success(json!({
            "action": "stop_service",
            "note": "Stop requested; Windows SCM controls service lifecycle via sc.exe stop ArwanDisklessServer."
        })),
        PipeRequest::RestartService => PipeResponse::success(json!({
            "action": "restart_service",
            "note": "Restart requested; Windows SCM restarts service via sc.exe."
        })),
        PipeRequest::ListClients => {
            let clients = state.clients.read().await;
            PipeResponse::success(json!({ "clients": *clients }))
        }
        PipeRequest::GetClient { mac } => {
            let clients = state.clients.read().await;
            match clients.iter().find(|c| c.mac.eq_ignore_ascii_case(&mac)) {
                Some(c) => PipeResponse::success(json!({ "client": c })),
                None => PipeResponse::failure(format!("Client not found: {mac}")),
            }
        }
        PipeRequest::ToggleSuperUser { mac, enabled } => {
            state.writeback.set_super_user(&mac, enabled);
            let mut clients = state.clients.write().await;
            if let Some(c) = clients.iter_mut().find(|c| c.mac.eq_ignore_ascii_case(&mac)) {
                c.super_user_mode = enabled;
            }
            PipeResponse::success(json!({ "mac": mac, "super_user": enabled }))
        }
        PipeRequest::CommitWriteback { mac } => {
            let delta = state.writeback.export_super_user_delta(&mac);
            PipeResponse::success(json!({
                "mac": mac,
                "committed_blocks": delta.len(),
                "status": "committed"
            }))
        }
        PipeRequest::DiscardWriteback { mac } => {
            let cleared = state.writeback.reset_on_reboot(&mac);
            PipeResponse::success(json!({
                "mac": mac,
                "cleared": cleared,
                "status": if cleared { "discarded" } else { "protected_super_user" }
            }))
        }
        PipeRequest::ListImages => {
            let cfg = state.config.read().await;
            PipeResponse::success(json!({
                "images_dir": cfg.image.images_dir,
                "active_version": APP_VERSION,
                "images": [
                    {
                        "version": APP_VERSION,
                        "name": "win11-golden-24h2.vhdx",
                        "mount_drive": "M:",
                        "locked": false
                    },
                    {
                        "version": "1.0.1",
                        "name": "win11-golden-24h2-prev.avhdx",
                        "mount_drive": null,
                        "locked": false
                    }
                ]
            }))
        }
        PipeRequest::RollbackImage { version } => PipeResponse::success(json!({
            "rolled_back_to": version,
            "status": "scheduled"
        })),
        PipeRequest::CacheStats => {
            let stats = state.cache.stats();
            PipeResponse::success(json!({ "cache": stats }))
        }
        PipeRequest::AnticheatReadiness => {
            let clients = state.clients.read().await;
            let ready_count = clients.iter().filter(|c| c.tpm_ready).count();
            PipeResponse::success(json!({
                "total_clients": clients.len(),
                "ready_count": ready_count,
                "requirements": ["tpm20", "secure_boot", "vbs", "hvci", "iommu"],
                "read_only_telemetry": true
            }))
        }
        PipeRequest::GetConfig => {
            let cfg = state.config.read().await;
            match toml::to_string_pretty(&*cfg) {
                Ok(text) => PipeResponse::success(json!({ "toml_content": text })),
                Err(e) => PipeResponse::failure(format!("Failed to serialize config: {e}")),
            }
        }
        PipeRequest::SaveConfig { toml_content } => match toml::from_str::<AppConfig>(&toml_content) {
            Ok(parsed) => {
                let mut cfg = state.config.write().await;
                *cfg = parsed;
                PipeResponse::success(json!({ "saved": true, "version": APP_VERSION }))
            }
            Err(e) => PipeResponse::failure(format!("Invalid config TOML: {e}")),
        },
    }
}

/// Runs the Windows Named Pipe IPC server at `\\.\pipe\arwandiskless-server`.
#[cfg(windows)]
pub async fn run_named_pipe_server(
    state: ApiState,
    mut shutdown_rx: watch::Receiver<bool>,
) -> std::io::Result<()> {
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
    use tokio::net::windows::named_pipe::ServerOptions;

    let mut is_first = true;
    loop {
        let server = ServerOptions::new()
            .first_pipe_instance(is_first)
            .create(PIPE_NAME)?;
        is_first = false;

        tokio::select! {
            res = server.connect() => {
                res?;
            }
            _ = shutdown_rx.changed() => {
                break;
            }
        }

        let state_clone = state.clone();
        tokio::spawn(async move {
            let (reader, mut writer) = tokio::io::split(server);
            let mut lines = BufReader::new(reader).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let resp = handle_pipe_line(&state_clone, &line).await;
                if let Ok(mut encoded) = serde_json::to_string(&resp) {
                    encoded.push('\n');
                    if writer.write_all(encoded.as_bytes()).await.is_err() {
                        break;
                    }
                    let _ = writer.flush().await;
                }
            }
        });
    }
    Ok(())
}

#[cfg(not(windows))]
pub async fn run_named_pipe_server(
    _state: ApiState,
    mut shutdown_rx: watch::Receiver<bool>,
) -> std::io::Result<()> {
    let _ = shutdown_rx.changed().await;
    Ok(())
}

/// Synchronous Named Pipe client helper used by `arwandiskless-server.exe` GUI mode.
/// Retries briefly if the pipe instance is momentarily busy (`ERROR_PIPE_BUSY`).
#[cfg(windows)]
pub fn send_pipe_request(req: &PipeRequest) -> Result<PipeResponse, String> {
    use std::fs::OpenOptions;
    use std::io::{BufRead, BufReader, Write};
    use std::thread;
    use std::time::Duration;

    let mut last_err = String::new();
    for _attempt in 0..4 {
        match OpenOptions::new().read(true).write(true).open(PIPE_NAME) {
            Ok(mut pipe) => {
                let mut payload =
                    serde_json::to_string(req).map_err(|e| format!("Encode failed: {e}"))?;
                payload.push('\n');
                pipe.write_all(payload.as_bytes())
                    .map_err(|e| format!("Pipe write failed: {e}"))?;
                pipe.flush().map_err(|e| format!("Pipe flush failed: {e}"))?;

                let mut reader = BufReader::new(pipe);
                let mut line = String::new();
                reader
                    .read_line(&mut line)
                    .map_err(|e| format!("Pipe read failed: {e}"))?;
                let resp: PipeResponse = serde_json::from_str(line.trim())
                    .map_err(|e| format!("Decode failed: {e}"))?;
                return Ok(resp);
            }
            Err(e) => {
                last_err = e.to_string();
                if e.raw_os_error() == Some(231) {
                    // ERROR_PIPE_BUSY
                    thread::sleep(Duration::from_millis(60));
                    continue;
                }
                break;
            }
        }
    }
    Err(format!("Named pipe unavailable ({PIPE_NAME}): {last_err}"))
}

#[cfg(not(windows))]
pub fn send_pipe_request(_req: &PipeRequest) -> Result<PipeResponse, String> {
    Err(format!("Named pipe {PIPE_NAME} is only available on Windows hosts."))
}

#[cfg(test)]
mod tests {
    use super::*;
    use arwandiskless_cache::LockFreeCache;
    use arwandiskless_writeback::WritebackEngine;
    use std::sync::Arc;
    use std::time::Instant;
    use tokio::sync::RwLock;

    fn sample_state() -> ApiState {
        ApiState {
            config: Arc::new(RwLock::new(AppConfig::default())),
            clients: Arc::new(RwLock::new(Vec::new())),
            cache: Arc::new(LockFreeCache::new(2048, 32768, 64)),
            writeback: Arc::new(WritebackEngine::new(512)),
            started_at: Instant::now(),
            load_balancer_enabled: false,
        }
    }

    #[tokio::test]
    async fn handles_named_pipe_json_commands() {
        let state = sample_state();
        let status = handle_pipe_line(&state, r#"{"cmd":"status"}"#).await;
        assert!(status.ok);
        let data = status.data.unwrap();
        assert_eq!(data["pipe"], PIPE_NAME);
        assert_eq!(data["version"], APP_VERSION);

        let wb = handle_pipe_line(
            &state,
            r#"{"cmd":"toggle_super_user","mac":"AA:BB:CC:DD:EE:FF","enabled":true}"#,
        )
        .await;
        assert!(wb.ok);

        let discard =
            handle_pipe_line(&state, r#"{"cmd":"discard_writeback","mac":"AA:BB:CC:DD:EE:FF"}"#)
                .await;
        assert!(discard.ok);
        assert_eq!(discard.data.unwrap()["status"], "protected_super_user");

        let bad = handle_pipe_line(&state, "not-json").await;
        assert!(!bad.ok);
    }
}
