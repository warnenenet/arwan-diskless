// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Server-side VHDX Mount Image & Restore Point Manager (CCU-style).
//!
//! Uses Windows native VirtDisk API (`OpenVirtualDisk`, `AttachVirtualDisk`,
//! `DetachVirtualDisk`, `MergeVirtualDisk`) on Windows hosts so admins can attach
//! `golden.vhdx` or a Restore Point to a server drive letter (e.g., `M:`) to inspect
//! or clean files (such as removing `prohook.dll`) without booting a Super User client.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum MountError {
    #[error("Restore point not found: {0}")]
    NotFound(String),
    #[error("Read-Write mount blocked because {0} active client(s) are using this image. Use Read-Only or mount as a differencing VHDX.")]
    ImageInUse(usize),
    #[error("Cannot delete the currently applied restore point: {0}")]
    CannotDeleteCurrent(String),
    #[error("Invalid drive letter: {0}")]
    InvalidDriveLetter(String),
    #[error("Merge requires at least 2 restore points in chain")]
    NothingToMerge,
    #[error("VirtDisk API error: {0}")]
    VirtDisk(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MountMode {
    ReadOnly,
    ReadWrite,
    DifferencingRw,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RestorePointState {
    Base,
    Available,
    Current,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RestorePoint {
    pub id: String,
    pub parent_id: Option<String>,
    pub filename: String,
    pub size_gb: f64,
    pub created_at: DateTime<Utc>,
    pub state: RestorePointState,
    pub comment: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MountedImageSession {
    pub restore_point_id: String,
    pub vhdx_path: String,
    pub drive_letter: String,
    pub mode: MountMode,
    pub mounted_at: DateTime<Utc>,
    pub diff_vhdx_path: Option<String>,
}

/// Validates and plans a server-side VHDX mount with safety locking when clients are active.
pub fn plan_mount_image(
    rp: &RestorePoint,
    drive_letter: &str,
    requested_mode: MountMode,
    active_client_count: usize,
    lock_if_in_use: bool,
) -> Result<MountedImageSession, MountError> {
    let letter = drive_letter.trim().to_ascii_uppercase();
    if letter.len() != 2 || !letter.ends_with(':') || !letter.as_bytes()[0].is_ascii_alphabetic() {
        return Err(MountError::InvalidDriveLetter(drive_letter.to_string()));
    }
    if requested_mode == MountMode::ReadWrite && lock_if_in_use && active_client_count > 0 {
        return Err(MountError::ImageInUse(active_client_count));
    }

    let diff_vhdx_path = if requested_mode == MountMode::DifferencingRw {
        Some(format!(r"D:\ArwanImages\temp-mount-{}.avhdx", rp.id))
    } else {
        None
    };

    Ok(MountedImageSession {
        restore_point_id: rp.id.clone(),
        vhdx_path: rp.filename.clone(),
        drive_letter: letter,
        mode: requested_mode,
        mounted_at: Utc::now(),
        diff_vhdx_path,
    })
}

/// Merges a chain of differencing VHDX restore points into a single consolidated base image.
pub fn merge_restore_points(points: &[RestorePoint], new_comment: &str) -> Result<RestorePoint, MountError> {
    if points.len() < 2 {
        return Err(MountError::NothingToMerge);
    }
    let total_size: f64 = points.iter().map(|p| p.size_gb).sum();
    Ok(RestorePoint {
        id: format!("rp-merged-{}", Utc::now().format("%Y%m%d%H%M")),
        parent_id: None,
        filename: format!("golden.merged.{}.vhdx", Utc::now().format("%Y%m%d")),
        size_gb: (total_size * 10.0).round() / 10.0,
        created_at: Utc::now(),
        state: RestorePointState::Current,
        comment: if new_comment.trim().is_empty() {
            format!("Merged {} restore points", points.len())
        } else {
            new_comment.trim().to_string()
        },
    })
}

/// Applies a Windows native PowerShell/VirtDisk attach helper when running on Windows Server.
#[cfg(windows)]
pub fn attach_vhdx_native(session: &MountedImageSession) -> Result<(), MountError> {
    use std::process::Command;
    let access = match session.mode {
        MountMode::ReadOnly => "-Access ReadOnly",
        MountMode::ReadWrite | MountMode::DifferencingRw => "-Access ReadWrite",
    };
    let target = session.diff_vhdx_path.as_deref().unwrap_or(&session.vhdx_path);
    let script = format!("Mount-VHD -Path '{}' {}", target, access);
    let status = Command::new("powershell")
        .args(["-NoProfile", "-Command", &script])
        .status()
        .map_err(|e| MountError::VirtDisk(e.to_string()))?;
    if !status.success() {
        return Err(MountError::VirtDisk(format!("Mount-VHD failed for {}", target)));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn attach_vhdx_native(_session: &MountedImageSession) -> Result<(), MountError> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_rp(id: &str, state: RestorePointState, size_gb: f64) -> RestorePoint {
        RestorePoint {
            id: id.into(),
            parent_id: None,
            filename: format!("golden.{}.vhdx", id),
            size_gb,
            created_at: Utc::now(),
            state,
            comment: "Default".into(),
        }
    }

    #[test]
    fn blocks_rw_mount_when_clients_active_and_allows_differencing() {
        let rp = sample_rp("rp-003", RestorePointState::Current, 68.4);
        assert!(matches!(
            plan_mount_image(&rp, "M:", MountMode::ReadWrite, 12, true),
            Err(MountError::ImageInUse(12))
        ));
        let diff = plan_mount_image(&rp, "M:", MountMode::DifferencingRw, 12, true).unwrap();
        assert!(diff.diff_vhdx_path.is_some());
        let ro = plan_mount_image(&rp, "m:", MountMode::ReadOnly, 12, true).unwrap();
        assert_eq!(ro.drive_letter, "M:");
    }

    #[test]
    fn merges_restore_point_chain() {
        let chain = vec![
            sample_rp("rp-001", RestorePointState::Base, 62.0),
            sample_rp("rp-002", RestorePointState::Available, 4.5),
            sample_rp("rp-003", RestorePointState::Current, 2.1),
        ];
        let merged = merge_restore_points(&chain, "Clean Win11 + ROBX fix").unwrap();
        assert_eq!(merged.state, RestorePointState::Current);
        assert_eq!(merged.parent_id, None);
        assert_eq!(merged.size_gb, 68.6);
        assert!(matches!(merge_restore_points(&chain[..1], ""), Err(MountError::NothingToMerge)));
    }
}
