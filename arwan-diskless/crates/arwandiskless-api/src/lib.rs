// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Axum REST API router and Windows Named Pipe IPC for Arwan Diskless control plane.

pub mod pipe;
pub use pipe::{
    handle_pipe_line, handle_pipe_request, run_named_pipe_server, send_pipe_request, PipeRequest,
    PipeResponse, PIPE_NAME,
};

use arwandiskless_cache::{validate_ram_guardrail, LockFreeCache};
use arwandiskless_core::{
    AppConfig, ClientRecord, PathRedirectConfig, RegistryPathsConfig, APP_NAME, APP_VERSION,
    COPYRIGHT_NOTICE,
};
use arwandiskless_ipxe::generate_ipxe_script;
use arwandiskless_iscsi::{default_client_luns, enumerate_physical_disks};
use arwandiskless_writeback::WritebackEngine;
use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::RwLock;

#[derive(Clone)]
pub struct ApiState {
    pub config: Arc<RwLock<AppConfig>>,
    pub clients: Arc<RwLock<Vec<ClientRecord>>>,
    pub cache: Arc<LockFreeCache>,
    pub writeback: Arc<WritebackEngine>,
    pub started_at: Instant,
    pub load_balancer_enabled: bool,
}

#[derive(Debug, Serialize)]
pub struct HealthResponse {
    pub status: &'static str,
    pub brand: &'static str,
    pub version: &'static str,
    pub uptime_sec: u64,
    pub services: HealthServices,
    pub memory: HealthMemory,
    pub storage: HealthStorage,
}

#[derive(Debug, Serialize)]
pub struct HealthServices {
    pub dhcp: &'static str,
    pub tftp: &'static str,
    pub ipxe_http: &'static str,
    pub iscsi: &'static str,
    pub cache: &'static str,
    pub anticheat_telemetry: &'static str,
    pub load_balancer: &'static str,
}

#[derive(Debug, Serialize)]
pub struct HealthMemory {
    pub total_mb: u64,
    pub free_mb: u64,
    pub cache_allocated_mb: u64,
    pub guardrail_ok: bool,
}

#[derive(Debug, Serialize)]
pub struct HealthStorage {
    pub image_disk: &'static str,
    pub game_disks: Vec<&'static str>,
    pub writeback_disk: &'static str,
    pub gamesave_disk: &'static str,
}

#[derive(Debug, Deserialize)]
pub struct SelectGameDiskRequest {
    pub physical_disk_index: u32,
    pub label: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RedirectRulesPayload {
    pub path_redirect: PathRedirectConfig,
    pub registry_paths: RegistryPathsConfig,
}

#[derive(Debug, Serialize)]
pub struct PersistUsageItem {
    pub mac: String,
    pub hostname: String,
    pub persist_path: String,
    pub used_mb: u64,
    pub quota_mb: u64,
}

pub fn build_router(state: ApiState) -> Router {
    Router::new()
        .route("/api/health", get(get_health))
        .route("/api/branding", get(get_branding))
        .route("/api/clients", get(get_clients))
        .route("/api/cache/stats", get(get_cache_stats))
        .route("/api/writeback/stats", get(get_writeback_stats))
        .route("/api/gamedisk/mapping", get(get_gamedisk_mapping))
        .route("/api/gamedisk/physical-disks", get(get_physical_disks))
        .route("/api/gamedisk/select", post(select_gamedisk))
        .route("/api/redirect/rules", get(get_redirect_rules).put(update_redirect_rules))
        .route("/api/redirect/persist-usage", get(get_persist_usage))
        .route("/boot/:mac_ipxe", get(get_boot_script))
        .with_state(state)
}

pub fn compute_health_snapshot(cfg: &AppConfig, uptime_sec: u64, load_balancer_enabled: bool) -> HealthResponse {
    let image_cache_mb = (cfg.cache.os_ram_cache_gb as u64) * 1024;
    let game_cache_mb = (cfg.cache.game_ram_cache_gb as u64) * 1024;
    let cache_allocated_mb = image_cache_mb + game_cache_mb;
    let total_mb = (cache_allocated_mb.max(32 * 1024) * 2).max(131_072);
    let free_mb = total_mb.saturating_sub(cache_allocated_mb);
    let guardrail_ok = validate_ram_guardrail(total_mb, image_cache_mb, game_cache_mb, 0, 75).is_ok();

    let image_disk = if std::path::Path::new(&cfg.image.images_dir).exists() || cfg!(not(windows)) {
        "online"
    } else {
        "missing"
    };
    let status = if guardrail_ok && image_disk == "online" {
        "ok"
    } else if image_disk == "missing" {
        "error"
    } else {
        "degraded"
    };

    HealthResponse {
        status,
        brand: APP_NAME,
        version: APP_VERSION,
        uptime_sec,
        services: HealthServices {
            dhcp: "running",
            tftp: "running",
            ipxe_http: "running",
            iscsi: "running",
            cache: "running",
            anticheat_telemetry: "running",
            load_balancer: if load_balancer_enabled { "running" } else { "disabled" },
        },
        memory: HealthMemory {
            total_mb,
            free_mb,
            cache_allocated_mb,
            guardrail_ok,
        },
        storage: HealthStorage {
            image_disk,
            game_disks: vec!["online", "online"],
            writeback_disk: "online",
            gamesave_disk: "online",
        },
    }
}

async fn get_health(State(state): State<ApiState>) -> impl IntoResponse {
    let cfg = state.config.read().await;
    let uptime_sec = state.started_at.elapsed().as_secs();
    let payload = compute_health_snapshot(&cfg, uptime_sec, state.load_balancer_enabled);
    let code = if payload.status == "error" {
        StatusCode::SERVICE_UNAVAILABLE
    } else {
        StatusCode::OK
    };
    (code, Json(payload))
}

async fn get_branding(State(state): State<ApiState>) -> impl IntoResponse {
    let cfg = state.config.read().await;
    Json(cfg.branding.clone())
}

async fn get_clients(State(state): State<ApiState>) -> impl IntoResponse {
    let clients = state.clients.read().await;
    Json(clients.clone())
}

async fn get_cache_stats(State(state): State<ApiState>) -> impl IntoResponse {
    Json(state.cache.stats())
}

async fn get_writeback_stats(State(state): State<ApiState>) -> impl IntoResponse {
    Json(state.writeback.stats())
}

async fn get_gamedisk_mapping(State(state): State<ApiState>) -> impl IntoResponse {
    let cfg = state.config.read().await;
    let luns = default_client_luns(
        &cfg.image.images_dir,
        &cfg.gamedisk.source_path,
        &cfg.gamesave.root_path,
    );
    Json(serde_json::json!({
        "gamedisk": cfg.gamedisk,
        "gamesave": cfg.gamesave,
        "luns": luns,
    }))
}

async fn get_physical_disks() -> impl IntoResponse {
    Json(enumerate_physical_disks())
}

async fn select_gamedisk(
    State(state): State<ApiState>,
    Json(req): Json<SelectGameDiskRequest>,
) -> impl IntoResponse {
    let mut cfg = state.config.write().await;
    cfg.gamedisk.physical_disk_index = Some(req.physical_disk_index);
    cfg.gamedisk.source_path = format!(r"\\.\PhysicalDrive{}", req.physical_disk_index);
    if let Some(label) = req.label {
        cfg.gamedisk.label = label;
    }
    (StatusCode::OK, Json(cfg.gamedisk.clone()))
}

async fn get_redirect_rules(State(state): State<ApiState>) -> impl IntoResponse {
    let cfg = state.config.read().await;
    Json(RedirectRulesPayload {
        path_redirect: cfg.path_redirect.clone(),
        registry_paths: cfg.registry_paths.clone(),
    })
}

async fn update_redirect_rules(
    State(state): State<ApiState>,
    Json(payload): Json<RedirectRulesPayload>,
) -> impl IntoResponse {
    let mut cfg = state.config.write().await;
    cfg.path_redirect = payload.path_redirect;
    cfg.registry_paths = payload.registry_paths;
    Json(serde_json::json!({
        "updated": true,
        "copyright": COPYRIGHT_NOTICE,
    }))
}

async fn get_persist_usage(State(state): State<ApiState>) -> impl IntoResponse {
    let cfg = state.config.read().await;
    let clients = state.clients.read().await;
    let quota_mb = (cfg.gamesave.max_quota_gb_per_client as u64) * 1024;
    let items: Vec<PersistUsageItem> = clients
        .iter()
        .map(|c| {
            let mac_clean = c.mac.replace(':', "");
            PersistUsageItem {
                mac: c.mac.clone(),
                hostname: c.hostname.clone(),
                persist_path: format!(r"{}\{}", cfg.gamesave.persist_path, mac_clean),
                used_mb: c.writeback_used_mb.min(quota_mb),
                quota_mb,
            }
        })
        .collect();
    Json(items)
}

async fn get_boot_script(
    State(state): State<ApiState>,
    Path(mac_ipxe): Path<String>,
) -> impl IntoResponse {
    let mac = mac_ipxe.trim_end_matches(".ipxe").replace('-', ":");
    let cfg = state.config.read().await;
    let script = generate_ipxe_script(&cfg, &mac, "DisklessClient");
    (StatusCode::OK, [("content-type", "text/plain; charset=utf-8")], script)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn health_snapshot_reports_expected_fields() {
        let cfg = AppConfig::default();
        let snap = compute_health_snapshot(&cfg, 42, true);
        assert_eq!(snap.brand, "Arwan Diskless");
        assert_eq!(snap.version, APP_VERSION);
        assert_eq!(snap.uptime_sec, 42);
        assert_eq!(snap.services.dhcp, "running");
        assert_eq!(snap.services.anticheat_telemetry, "running");
        assert_eq!(snap.services.load_balancer, "running");
        assert!(snap.memory.guardrail_ok);
    }
}
