// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Versioned VHDX OS image store, restore points, and rollback manager.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum ImageError {
    #[error("Restore point not found: {0}")]
    SnapshotNotFound(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImageSnapshot {
    pub id: String,
    pub label: String,
    pub path: String,
    pub created_at: DateTime<Utc>,
    pub size_gb: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OsImage {
    pub id: String,
    pub name: String,
    pub os_version: String,
    pub base_vhdx_path: String,
    pub active_snapshot_id: String,
    pub snapshots: Vec<ImageSnapshot>,
}

impl OsImage {
    pub fn create_snapshot(&mut self, label: &str, path: &str, size_gb: f64) -> ImageSnapshot {
        let snap = ImageSnapshot {
            id: Uuid::new_v4().to_string(),
            label: label.to_string(),
            path: path.to_string(),
            created_at: Utc::now(),
            size_gb,
        };
        self.active_snapshot_id = snap.id.clone();
        self.snapshots.push(snap.clone());
        snap
    }

    pub fn rollback_to(&mut self, snapshot_id: &str) -> Result<&ImageSnapshot, ImageError> {
        let exists = self.snapshots.iter().any(|s| s.id == snapshot_id);
        if !exists {
            return Err(ImageError::SnapshotNotFound(snapshot_id.to_string()));
        }
        self.active_snapshot_id = snapshot_id.to_string();
        Ok(self.snapshots.iter().find(|s| s.id == snapshot_id).unwrap())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_and_rolls_back_snapshots() {
        let mut img = OsImage {
            id: "win11-24h2".into(),
            name: "Windows 11 24H2 Gaming".into(),
            os_version: "Windows 11 Pro 24H2".into(),
            base_vhdx_path: r"D:\ArwanImages\win11-base.vhdx".into(),
            active_snapshot_id: "base".into(),
            snapshots: vec![ImageSnapshot {
                id: "base".into(),
                label: "Base Clean".into(),
                path: r"D:\ArwanImages\win11-base.vhdx".into(),
                created_at: Utc::now(),
                size_gb: 38.4,
            }],
        };
        let s2 = img.create_snapshot("Patch Valorant", r"D:\ArwanImages\win11-v2.avhdx", 2.1);
        assert_eq!(img.active_snapshot_id, s2.id);
        img.rollback_to("base").unwrap();
        assert_eq!(img.active_snapshot_id, "base");
        assert!(img.rollback_to("missing").is_err());
    }
}
