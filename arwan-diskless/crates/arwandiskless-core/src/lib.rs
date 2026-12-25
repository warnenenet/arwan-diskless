// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Core domain models, branding constants, and TOML configuration loader for Arwan Diskless.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use thiserror::Error;

pub const APP_NAME: &str = "Arwan Diskless";
pub const COMPANY_NAME: &str = "Arwan Sihombing";
pub const COPYRIGHT_NOTICE: &str = "Copyright (c) 2025 Arwan Sihombing. All rights reserved.";
pub const DEFAULT_IQN_PREFIX: &str = "iqn.arwandiskless:";
pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const LOG_MAX_BYTES: u64 = 10 * 1024 * 1024; // 10 MB per file
pub const LOG_MAX_FILES: usize = 5;

/// Rotates `log_path` when it exceeds `max_bytes`, keeping up to `max_files` backups (`.1` .. `.N`).
pub fn rotate_log_if_needed<P: AsRef<Path>>(
    log_path: P,
    max_bytes: u64,
    max_files: usize,
) -> std::io::Result<bool> {
    let path = log_path.as_ref();
    let Ok(meta) = fs::metadata(path) else {
        return Ok(false);
    };
    if meta.len() < max_bytes || max_files == 0 {
        return Ok(false);
    }
    let oldest = path.with_extension(format!("log.{}", max_files));
    if oldest.exists() {
        let _ = fs::remove_file(&oldest);
    }
    for idx in (1..max_files).rev() {
        let from = path.with_extension(format!("log.{}", idx));
        let to = path.with_extension(format!("log.{}", idx + 1));
        if from.exists() {
            let _ = fs::rename(&from, &to);
        }
    }
    let first = path.with_extension("log.1");
    fs::rename(path, first)?;
    Ok(true)
}

/// Appends a timestamped log line with automatic 10 MB / 5-file rotation.
pub fn append_rotating_log<P: AsRef<Path>>(log_path: P, line: &str) -> std::io::Result<()> {
    use std::io::Write;
    let path = log_path.as_ref();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let _ = rotate_log_if_needed(path, LOG_MAX_BYTES, LOG_MAX_FILES);
    let mut file = fs::OpenOptions::new().create(true).append(true).open(path)?;
    let ts = Utc::now().to_rfc3339();
    writeln!(file, "[{ts}] {line}")
}

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("Configuration I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Configuration parse error: {0}")]
    TomlParse(#[from] toml::de::Error),
    #[error("Invalid MAC address: {0}")]
    InvalidMac(String),
    #[error("Entity not found: {0}")]
    NotFound(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub branding: BrandingConfig,
    pub server: ServerConfig,
    pub dhcp: DhcpConfig,
    pub tftp: TftpConfig,
    pub iscsi: IscsiConfig,
    pub cache: CacheConfig,
    pub writeback: WritebackConfig,
    pub gamedisk: GameDiskConfig,
    pub gamesave: GameSaveConfig,
    pub path_redirect: PathRedirectConfig,
    pub registry_paths: RegistryPathsConfig,
    pub auto_detect: AutoDetectConfig,
    pub image: ImageConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrandingConfig {
    pub product_name: String,
    pub company_name: String,
    pub copyright: String,
    pub iqn_prefix: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ServerConfig {
    pub hostname: String,
    pub bind_ip: String,
    pub api_port: u16,
    pub data_dir: String,
    pub log_level: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DhcpConfig {
    pub mode: DhcpMode,
    pub interface_ip: String,
    pub subnet_mask: String,
    pub gateway: String,
    pub dns_servers: Vec<String>,
    pub pool_start: String,
    pub pool_end: String,
    pub lease_seconds: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DhcpMode {
    Proxy,
    Dedicated,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TftpConfig {
    pub bind_ip: String,
    pub port: u16,
    pub root_dir: String,
    pub block_size: u16,
    pub window_size: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IscsiConfig {
    pub bind_ip: String,
    pub port: u16,
    pub queue_depth: u16,
    pub max_recv_data_segment_length: u32,
    pub max_burst_length: u32,
    pub target_iqn_prefix: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CacheConfig {
    pub os_ram_cache_gb: u32,
    pub game_ram_cache_gb: u32,
    pub ssd_l2_path: String,
    pub ssd_l2_max_gb: u32,
    pub block_size_kb: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WritebackConfig {
    pub ram_buffer_mb_per_client: u32,
    pub ssd_path: String,
    pub max_ssd_gb_per_client: u32,
    pub flush_interval_ms: u64,
    pub reset_on_reboot: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameDiskConfig {
    pub enabled: bool,
    pub drive_letter: String,
    pub physical_disk_index: Option<u32>,
    pub source_path: String,
    pub label: String,
    pub read_only: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameSaveConfig {
    pub enabled: bool,
    pub drive_letter: String,
    pub root_path: String,
    pub shared_path: String,
    pub persist_path: String,
    pub saveslots_path: String,
    pub max_quota_gb_per_client: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PathRedirectConfig {
    pub enabled: bool,
    pub shared_paths: Vec<String>,
    pub per_client_paths: Vec<String>,
    pub ignore_paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RegistryPathsConfig {
    pub enabled: bool,
    pub predefined_keys: Vec<String>,
    pub export_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutoDetectConfig {
    pub enabled: bool,
    pub marker_files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImageConfig {
    pub images_dir: String,
    pub imagemaker_exclude: Vec<String>,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            branding: BrandingConfig {
                product_name: APP_NAME.to_string(),
                company_name: COMPANY_NAME.to_string(),
                copyright: COPYRIGHT_NOTICE.to_string(),
                iqn_prefix: DEFAULT_IQN_PREFIX.to_string(),
            },
            server: ServerConfig {
                hostname: "ArwanDiskless-01".to_string(),
                bind_ip: "192.168.100.1".to_string(),
                api_port: 8080,
                data_dir: r"C:\ProgramData\ArwanDiskless".to_string(),
                log_level: "info".to_string(),
            },
            dhcp: DhcpConfig {
                mode: DhcpMode::Proxy,
                interface_ip: "192.168.100.1".to_string(),
                subnet_mask: "255.255.255.0".to_string(),
                gateway: "192.168.100.1".to_string(),
                dns_servers: vec!["1.1.1.1".to_string(), "8.8.8.8".to_string()],
                pool_start: "192.168.100.10".to_string(),
                pool_end: "192.168.100.250".to_string(),
                lease_seconds: 86400,
            },
            tftp: TftpConfig {
                bind_ip: "0.0.0.0".to_string(),
                port: 69,
                root_dir: r"C:\ArwanDiskless\tftp".to_string(),
                block_size: 1468,
                window_size: 8,
            },
            iscsi: IscsiConfig {
                bind_ip: "0.0.0.0".to_string(),
                port: 3260,
                queue_depth: 64,
                max_recv_data_segment_length: 262_144,
                max_burst_length: 262_144,
                target_iqn_prefix: DEFAULT_IQN_PREFIX.to_string(),
            },
            cache: CacheConfig {
                os_ram_cache_gb: 8,
                game_ram_cache_gb: 16,
                ssd_l2_path: r"E:\ArwanCache".to_string(),
                ssd_l2_max_gb: 500,
                block_size_kb: 64,
            },
            writeback: WritebackConfig {
                ram_buffer_mb_per_client: 512,
                ssd_path: r"F:\ArwanWriteback".to_string(),
                max_ssd_gb_per_client: 40,
                flush_interval_ms: 250,
                reset_on_reboot: true,
            },
            gamedisk: GameDiskConfig {
                enabled: true,
                drive_letter: "D:".to_string(),
                physical_disk_index: Some(1),
                source_path: r"\\.\PhysicalDrive1".to_string(),
                label: "GameDisk-1".to_string(),
                read_only: true,
            },
            gamesave: GameSaveConfig {
                enabled: true,
                drive_letter: "S:".to_string(),
                root_path: r"G:\ArwanGameSave".to_string(),
                shared_path: r"S:\Shared".to_string(),
                persist_path: r"S:\Persist".to_string(),
                saveslots_path: r"S:\SaveSlots".to_string(),
                max_quota_gb_per_client: 20,
            },
            path_redirect: PathRedirectConfig {
                enabled: true,
                shared_paths: vec![
                    r"C:\ProgramData\Battle.net".to_string(),
                    r"C:\ProgramData\Epic".to_string(),
                    r"C:\ProgramData\Riot Games".to_string(),
                    r"C:\ProgramData\Steam".to_string(),
                ],
                per_client_paths: vec![
                    r"%APPDATA%\Electronic Arts".to_string(),
                    r"%LOCALAPPDATA%\VALORANT".to_string(),
                    r"%LOCALAPPDATA%\Google\Chrome\User Data".to_string(),
                ],
                ignore_paths: vec![
                    r"%TEMP%".to_string(),
                    r"C:\Windows\Temp".to_string(),
                    r"C:\ArwanImageMaker".to_string(),
                ],
            },
            registry_paths: RegistryPathsConfig {
                enabled: true,
                predefined_keys: vec![
                    r"HKLM\SOFTWARE\Valve\Steam".to_string(),
                    r"HKLM\SOFTWARE\WOW6432Node\Valve\Steam".to_string(),
                    r"HKLM\SOFTWARE\Riot Games".to_string(),
                    r"HKCU\Software\Valve\Steam".to_string(),
                ],
                export_dir: r"S:\Persist\Registry".to_string(),
            },
            auto_detect: AutoDetectConfig {
                enabled: true,
                marker_files: vec![
                    "steam_appid.txt".to_string(),
                    "steam_api.dll".to_string(),
                    "steam_api64.dll".to_string(),
                    ".item".to_string(),
                ],
            },
            image: ImageConfig {
                images_dir: r"D:\ArwanImages".to_string(),
                imagemaker_exclude: vec![
                    r"C:\ArwanImageMaker\".to_string(),
                    r"D:\".to_string(),
                    r"S:\".to_string(),
                ],
            },
        }
    }
}

impl AppConfig {
    pub fn load_from_file<P: AsRef<Path>>(path: P) -> Result<Self, CoreError> {
        let raw = fs::read_to_string(path)?;
        let cfg: Self = toml::from_str(&raw)?;
        Ok(cfg)
    }

    pub fn client_iqn(&self, mac: &str) -> Result<String, CoreError> {
        let normalized = normalize_mac(mac)?;
        Ok(format!("{}{}", self.iscsi.target_iqn_prefix, normalized.replace(':', "")))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ClientStatus {
    Online,
    Booting,
    Offline,
    SuperUser,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClientRecord {
    pub mac: String,
    pub hostname: String,
    pub ip_address: String,
    pub image_id: String,
    pub status: ClientStatus,
    pub super_user_mode: bool,
    pub gamedisk_letter: String,
    pub gamesave_letter: String,
    pub writeback_used_mb: u64,
    pub tpm_ready: bool,
    pub hardware_ids: Vec<String>,
    pub last_heartbeat: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PhysicalDiskInfo {
    pub index: u32,
    pub device_path: String,
    pub model: String,
    pub size_gb: u64,
    pub bus_type: String,
    pub has_os_partition: bool,
    pub assigned_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LunMapping {
    pub lun: u8,
    pub drive_letter: String,
    pub label: String,
    pub read_only: bool,
    pub source_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClientStateMap {
    pub clients: HashMap<String, ClientRecord>,
}

/// Validates and normalizes a MAC address to uppercase colon-separated form.
pub fn normalize_mac(input: &str) -> Result<String, CoreError> {
    let hex: String = input
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .map(|c| c.to_ascii_uppercase())
        .collect();
    if hex.len() != 12 {
        return Err(CoreError::InvalidMac(input.to_string()));
    }
    let parts: Vec<&str> = (0..6).map(|i| &hex[i * 2..i * 2 + 2]).collect();
    Ok(parts.join(":"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_mac_formats() {
        assert_eq!(normalize_mac("aa-bb-cc-dd-ee-ff").unwrap(), "AA:BB:CC:DD:EE:FF");
        assert_eq!(normalize_mac("aabb.ccdd.eeff").unwrap(), "AA:BB:CC:DD:EE:FF");
        assert!(normalize_mac("12:34:56").is_err());
    }

    #[test]
    fn generates_arwandiskless_iqn() {
        let cfg = AppConfig::default();
        assert_eq!(
            cfg.client_iqn("aa-bb-cc-11-22-33").unwrap(),
            "iqn.arwandiskless:AABBCC112233"
        );
    }

    #[test]
    fn default_config_uses_arwan_branding() {
        let cfg = AppConfig::default();
        assert_eq!(cfg.branding.product_name, "Arwan Diskless");
        assert_eq!(cfg.branding.company_name, "Arwan Sihombing");
        assert_eq!(cfg.gamedisk.drive_letter, "D:");
        assert_eq!(cfg.gamesave.drive_letter, "S:");
    }
}
