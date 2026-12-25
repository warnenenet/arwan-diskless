// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! IPv4-only iPXE boot script generator for Arwan Diskless SANBOOT clients.

use arwandiskless_core::{AppConfig, COPYRIGHT_NOTICE};

pub fn generate_ipxe_script(cfg: &AppConfig, mac: &str, hostname: &str) -> String {
    let iqn = cfg
        .client_iqn(mac)
        .unwrap_or_else(|_| format!("{}UNKNOWN", cfg.iscsi.target_iqn_prefix));
    let server_ip = &cfg.server.bind_ip;
    let iscsi_port = cfg.iscsi.port;

    format!(
        "#!ipxe\n\
         # {copyright}\n\
         # Arwan Diskless Boot Script for {hostname} ({mac})\n\
         set keep-san 1\n\
         set initiator-iqn {iqn}:initiator\n\
         echo Arwan Diskless - Connecting {hostname} ({mac}) via IPv4 iSCSI...\n\
         dhcp || goto retry\n\
         sanboot --drive 0x80 iscsi:{server_ip}::{iscsi_port}:0:{iqn} || goto failed\n\
         \n\
         :retry\n\
         echo DHCP failed, retrying in 3 seconds...\n\
         sleep 3\n\
         dhcp || goto failed\n\
         sanboot --drive 0x80 iscsi:{server_ip}::{iscsi_port}:0:{iqn}\n\
         \n\
         :failed\n\
         echo Arwan Diskless boot failed for {mac}. Rebooting in 5 seconds...\n\
         sleep 5\n\
         reboot\n",
        copyright = COPYRIGHT_NOTICE,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_ipv4_sanboot_script_with_branding() {
        let cfg = AppConfig::default();
        let script = generate_ipxe_script(&cfg, "AA:BB:CC:DD:EE:01", "PC-01");
        assert!(script.starts_with("#!ipxe"));
        assert!(script.contains("Arwan Diskless"));
        assert!(script.contains("Copyright (c) 2025 Arwan Sihombing"));
        assert!(script.contains("iqn.arwandiskless:AABBCCDDEE01"));
        assert!(script.contains("set keep-san 1"));
    }
}
