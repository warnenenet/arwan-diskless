// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Separated Driver PnP Manager (Network WinPE / Graphics / System),
//! Microsoft Update Catalog INF scraping helper, WHQL/HVCI verification, and Admin Approval.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DriverCategory {
    Network,
    Graphics,
    System,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalStatus {
    PendingApproval,
    Approved,
    Rejected,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriverPackage {
    pub id: String,
    pub category: DriverCategory,
    pub name: String,
    pub vendor: String,
    pub version: String,
    pub inf_path: String,
    pub hwid_patterns: Vec<String>,
    pub whql_signed: bool,
    pub hvci_compatible: bool,
    pub winpe_ready: bool,
    pub source: String,
    pub approval_status: ApprovalStatus,
}

/// Builds an official Microsoft Update Catalog query URL for a PnP Hardware ID.
pub fn build_ms_catalog_search_url(hwid: &str) -> String {
    let encoded = hwid
        .trim()
        .replace('\\', "%5C")
        .replace('&', "%26")
        .replace(' ', "+");
    format!(
        "https://www.catalog.update.microsoft.com/Search.aspx?q={}",
        encoded
    )
}

/// Approves a driver package only if mandatory WHQL and HVCI gates pass.
pub fn try_approve_driver(
    pkg: &mut DriverPackage,
    require_whql: bool,
    require_hvci: bool,
) -> Result<(), &'static str> {
    if require_whql && !pkg.whql_signed {
        return Err("Driver belum memiliki tanda tangan WHQL resmi");
    }
    if require_hvci && !pkg.hvci_compatible {
        return Err("Driver tidak kompatibel dengan HVCI / Memory Integrity");
    }
    pkg.approval_status = ApprovalStatus::Approved;
    Ok(())
}

pub fn match_approved_drivers<'a>(
    packages: &'a [DriverPackage],
    hwids: &[String],
    category: DriverCategory,
) -> Vec<&'a DriverPackage> {
    packages
        .iter()
        .filter(|pkg| {
            pkg.category == category
                && pkg.approval_status == ApprovalStatus::Approved
                && pkg.whql_signed
                && pkg.hvci_compatible
                && pkg.hwid_patterns.iter().any(|pattern| {
                    let p = pattern.to_ascii_uppercase();
                    hwids.iter().any(|h| h.to_ascii_uppercase().contains(&p))
                })
        })
        .collect()
}

pub fn generate_winpe_drvload_script(packages: &[&DriverPackage]) -> String {
    let mut lines = vec![
        "@echo off".to_string(),
        "rem Copyright (c) 2025 Arwan Sihombing. All rights reserved.".to_string(),
        "echo Arwan Diskless - Injecting WHQL/HVCI approved WinPE NIC drivers...".to_string(),
    ];
    for pkg in packages {
        if pkg.winpe_ready && pkg.approval_status == ApprovalStatus::Approved {
            lines.push(format!("drvload \"{}\"", pkg.inf_path));
        }
    }
    lines.join("\r\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_official_ms_update_catalog_url() {
        let url = build_ms_catalog_search_url(r"PCI\VEN_10EC&DEV_8125");
        assert!(url.starts_with("https://www.catalog.update.microsoft.com/Search.aspx?q="));
        assert!(url.contains("VEN_10EC%26DEV_8125"));
    }

    #[test]
    fn enforces_whql_and_hvci_before_approval() {
        let mut bad = DriverPackage {
            id: "old".into(),
            category: DriverCategory::Network,
            name: "Unsigned NIC".into(),
            vendor: "Test".into(),
            version: "1.0".into(),
            inf_path: r"D:\drivers\old.inf".into(),
            hwid_patterns: vec!["VEN_10EC&DEV_8125".into()],
            whql_signed: false,
            hvci_compatible: false,
            winpe_ready: true,
            source: "ms_update_catalog".into(),
            approval_status: ApprovalStatus::PendingApproval,
        };
        assert!(try_approve_driver(&mut bad, true, true).is_err());

        bad.whql_signed = true;
        bad.hvci_compatible = true;
        assert!(try_approve_driver(&mut bad, true, true).is_ok());
        assert_eq!(bad.approval_status, ApprovalStatus::Approved);
    }
}
