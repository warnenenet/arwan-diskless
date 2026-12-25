// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Proxy DHCP and Dedicated DHCP helpers with RFC 4173 SANBOOT root-path formatting.

use arwandiskless_core::{DhcpConfig, DhcpMode, DEFAULT_IQN_PREFIX};
use serde::{Deserialize, Serialize};
use thiserror::Error;

pub const DHCP_SERVER_PORT: u16 = 67;
pub const PXE_CLIENT_PORT: u16 = 4011;

#[derive(Debug, Error)]
pub enum DhcpError {
    #[error("Invalid MAC for SANBOOT root path: {0}")]
    InvalidMac(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BootOffer {
    pub mode: DhcpMode,
    pub next_server_ip: String,
    pub boot_filename: String,
    pub iscsi_root_path: String,
    pub use_ipxe_chainload: bool,
}

/// Formats an RFC 4173 iSCSI root path: `iscsi:<server>::<port>:<lun>:<iqn>`.
pub fn format_sanboot_root_path(server_ip: &str, port: u16, lun: u8, mac: &str) -> Result<String, DhcpError> {
    let normalized = arwandiskless_core::normalize_mac(mac)
        .map_err(|_| DhcpError::InvalidMac(mac.to_string()))?;
    let iqn = format!("{}{}", DEFAULT_IQN_PREFIX, normalized.replace(':', ""));
    Ok(format!("iscsi:{}::{}:{}:{}", server_ip, port, lun, iqn))
}

pub fn build_boot_offer(cfg: &DhcpConfig, is_uefi: bool, user_class: Option<&str>, mac: &str) -> Result<BootOffer, DhcpError> {
    let is_ipxe = user_class.map(|c| c.eq_ignore_ascii_case("iPXE")).unwrap_or(false);
    let boot_filename = if is_ipxe {
        format!("http://{}:8080/boot/{}.ipxe", cfg.interface_ip, mac.replace(':', "-"))
    } else if is_uefi {
        "snponly.efi".to_string()
    } else {
        "undionly.kpxe".to_string()
    };

    Ok(BootOffer {
        mode: cfg.mode,
        next_server_ip: cfg.interface_ip.clone(),
        boot_filename,
        iscsi_root_path: format_sanboot_root_path(&cfg.interface_ip, 3260, 0, mac)?,
        use_ipxe_chainload: !is_ipxe,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_arwandiskless_sanboot_offer() {
        let cfg = arwandiskless_core::AppConfig::default().dhcp;
        let offer = build_boot_offer(&cfg, true, None, "AA:BB:CC:DD:EE:FF").unwrap();
        assert_eq!(offer.boot_filename, "snponly.efi");
        assert!(offer.iscsi_root_path.contains("iqn.arwandiskless:AABBCCDDEEFF"));
    }
}
