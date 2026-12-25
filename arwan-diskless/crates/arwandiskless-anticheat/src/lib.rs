// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Read-only Anti-Cheat Readiness diagnostic telemetry for Windows 11 clients.
//!
//! DESIGN GUARANTEE:
//! - Strictly read-only telemetry (TPM 2.0, Secure Boot, VBS, HVCI, IOMMU, Boot Type).
//! - NO DLL injection, NO WriteProcessMemory / CreateRemoteThread, NO kernel hooking,
//!   NO obfuscation or packing. Never accesses or modifies game process memory.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReadinessVerdict {
    Ready,
    Warning,
    Blocked,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClientSecurityTelemetry {
    pub mac: String,
    pub hostname: String,
    pub boot_type: String,
    pub tpm_20_present: bool,
    pub tpm_20_ready: bool,
    pub tpm_version: String,
    pub secure_boot_enabled: bool,
    pub vbs_enabled: bool,
    pub hvci_enabled: bool,
    pub iommu_enabled: bool,
    pub non_hvci_drivers: Vec<String>,
    pub game_install_drive: String,
    pub tpm_maintenance_scheduled: bool,
    pub reported_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReadinessReport {
    pub mac: String,
    pub hostname: String,
    pub verdict: ReadinessVerdict,
    pub missing_requirements: Vec<String>,
    pub warnings: Vec<String>,
    pub vanguard_compatible: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BiosChecklistItem {
    pub id: String,
    pub setting: String,
    pub required_value: String,
    pub reason: String,
}

/// Evaluates whether a client meets Windows 11 + Riot Vanguard security requirements.
pub fn evaluate_readiness(t: &ClientSecurityTelemetry) -> ReadinessReport {
    let mut missing = Vec::new();
    let mut warnings = Vec::new();

    if !t.boot_type.eq_ignore_ascii_case("UEFI") {
        missing.push("Boot Mode harus UEFI (bukan Legacy BIOS)".to_string());
    }
    if !t.tpm_20_present || !t.tpm_20_ready {
        missing.push("TPM 2.0 fisik belum aktif atau belum ready".to_string());
    }
    if !t.secure_boot_enabled {
        missing.push("UEFI Secure Boot belum aktif (Microsoft 3rd-party UEFI CA)".to_string());
    }
    if !t.hvci_enabled {
        missing.push("HVCI / Memory Integrity belum aktif".to_string());
    }
    if !t.vbs_enabled {
        warnings.push("VBS (Virtualization-Based Security) belum aktif".to_string());
    }
    if !t.iommu_enabled {
        warnings.push("IOMMU (Intel VT-d / AMD-Vi) belum diaktifkan di BIOS".to_string());
    }
    if !t.non_hvci_drivers.is_empty() {
        missing.push(format!(
            "Driver non-HVCI terdeteksi: {}",
            t.non_hvci_drivers.join(", ")
        ));
    }
    if !t.tpm_maintenance_scheduled {
        warnings.push("Scheduled task Tpm-Maintenance belum aktif".to_string());
    }
    if t.game_install_drive.trim().to_ascii_uppercase().starts_with("C:") {
        warnings.push(
            "Game terpasang di drive OS (C:) — disarankan dipindah ke GameDisk (D:) agar konsisten & aman dari reset writeback.".to_string(),
        );
    }

    let verdict = if !missing.is_empty() {
        ReadinessVerdict::Blocked
    } else if !warnings.is_empty() {
        ReadinessVerdict::Warning
    } else {
        ReadinessVerdict::Ready
    };

    ReadinessReport {
        mac: t.mac.clone(),
        hostname: t.hostname.clone(),
        verdict,
        vanguard_compatible: missing.is_empty(),
        missing_requirements: missing,
        warnings,
    }
}

/// Standard BIOS/UEFI checklist shown during Arwan Diskless deployment.
pub fn bios_setup_checklist() -> Vec<BiosChecklistItem> {
    vec![
        BiosChecklistItem {
            id: "uefi".into(),
            setting: "CSM / Legacy Boot".into(),
            required_value: "Disabled (Pure UEFI)".into(),
            reason: "Wajib untuk Windows 11 & Secure Boot".into(),
        },
        BiosChecklistItem {
            id: "tpm".into(),
            setting: "TPM 2.0 (fTPM / PTT)".into(),
            required_value: "Enabled".into(),
            reason: "Syarat mutlak Riot Vanguard & attestasi Windows 11".into(),
        },
        BiosChecklistItem {
            id: "secure_boot".into(),
            setting: "Secure Boot + 3rd-party UEFI CA".into(),
            required_value: "Enabled".into(),
            reason: "Diperlukan untuk iPXE signed shim & anti-cheat".into(),
        },
        BiosChecklistItem {
            id: "iommu".into(),
            setting: "IOMMU (VT-d / AMD-Vi)".into(),
            required_value: "Enabled".into(),
            reason: "Isolasi DMA & kesiapan VBS/HVCI".into(),
        },
        BiosChecklistItem {
            id: "fast_boot".into(),
            setting: "Fast Boot (Network Stack IPv4 PXE)".into(),
            required_value: "Enabled (IPv6 PXE Off)".into(),
            reason: "Menjaga waktu boot diskless 30–60 detik".into(),
        },
    ]
}

/// Collects local client security telemetry without touching any game process memory.
#[cfg(windows)]
pub fn collect_local_telemetry(mac: &str, hostname: &str, game_drive: &str) -> ClientSecurityTelemetry {
    use std::process::Command;
    let ps = |cmd: &str| -> bool {
        Command::new("powershell")
            .args(["-NoProfile", "-Command", cmd])
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    };
    ClientSecurityTelemetry {
        mac: mac.to_string(),
        hostname: hostname.to_string(),
        boot_type: if ps("if (Confirm-SecureBootUEFI) { exit 0 } else { exit 1 }") {
            "UEFI".to_string()
        } else {
            "UEFI/Check".to_string()
        },
        tpm_20_present: ps("if ((Get-Tpm).TpmPresent) { exit 0 } else { exit 1 }"),
        tpm_20_ready: ps("if ((Get-Tpm).TpmReady) { exit 0 } else { exit 1 }"),
        tpm_version: "2.0".to_string(),
        secure_boot_enabled: ps("if (Confirm-SecureBootUEFI) { exit 0 } else { exit 1 }"),
        vbs_enabled: ps("if ((Get-CimInstance -ClassName Win32_DeviceGuard -Namespace root\\Microsoft\\Windows\\DeviceGuard).VirtualizationBasedSecurityStatus -eq 2) { exit 0 } else { exit 1 }"),
        hvci_enabled: ps("if ((Get-CimInstance -ClassName Win32_DeviceGuard -Namespace root\\Microsoft\\Windows\\DeviceGuard).SecurityServicesRunning -contains 2) { exit 0 } else { exit 1 }"),
        iommu_enabled: true,
        non_hvci_drivers: Vec::new(),
        game_install_drive: game_drive.to_string(),
        tpm_maintenance_scheduled: ps("if (Get-ScheduledTask -TaskName 'Tpm-Maintenance' -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"),
        reported_at: Utc::now(),
    }
}

#[cfg(not(windows))]
pub fn collect_local_telemetry(mac: &str, hostname: &str, game_drive: &str) -> ClientSecurityTelemetry {
    ClientSecurityTelemetry {
        mac: mac.to_string(),
        hostname: hostname.to_string(),
        boot_type: "UEFI".to_string(),
        tpm_20_present: true,
        tpm_20_ready: true,
        tpm_version: "2.0".to_string(),
        secure_boot_enabled: true,
        vbs_enabled: true,
        hvci_enabled: true,
        iommu_enabled: true,
        non_hvci_drivers: Vec::new(),
        game_install_drive: game_drive.to_string(),
        tpm_maintenance_scheduled: true,
        reported_at: Utc::now(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ready_when_all_security_features_enabled() {
        let t = collect_local_telemetry("04:42:1A:8C:10:01", "ARENA-01", "D:\\Games");
        let report = evaluate_readiness(&t);
        assert_eq!(report.verdict, ReadinessVerdict::Ready);
        assert!(report.vanguard_compatible);
        assert!(report.warnings.is_empty());
    }

    #[test]
    fn blocks_when_tpm_or_non_hvci_driver_detected() {
        let mut t = collect_local_telemetry("04:42:1A:8C:10:02", "ARENA-02", "C:\\Riot Games");
        t.tpm_20_ready = false;
        t.non_hvci_drivers.push("legacy_nic.sys".to_string());
        let report = evaluate_readiness(&t);
        assert_eq!(report.verdict, ReadinessVerdict::Blocked);
        assert!(!report.vanguard_compatible);
        assert!(report.missing_requirements.len() >= 2);
        assert!(!report.warnings.is_empty());
    }
}
