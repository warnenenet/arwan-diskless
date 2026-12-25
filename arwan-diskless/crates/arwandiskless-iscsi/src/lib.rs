// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! RFC 7143 iSCSI target helpers, multi-LUN REPORT LUNS encoder, and Windows raw disk discovery.

use arwandiskless_core::{LunMapping, PhysicalDiskInfo};
use thiserror::Error;

pub const ISCSI_BHS_LEN: usize = 48;
pub const DEFAULT_ISCSI_PORT: u16 = 3260;
pub const DEFAULT_QUEUE_DEPTH: u16 = 64;

#[derive(Debug, Error)]
pub enum IscsiError {
    #[error("Short BHS packet: expected 48 bytes, got {0}")]
    ShortBhs(usize),
    #[error("Physical disk enumeration error: {0}")]
    DiskEnum(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BhsHeader {
    pub opcode: u8,
    pub immediate: bool,
    pub final_bit: bool,
    pub total_ahs_length: u8,
    pub data_segment_length: u32,
    pub lun: u64,
    pub initiator_task_tag: u32,
}

impl BhsHeader {
    pub fn parse(buf: &[u8]) -> Result<Self, IscsiError> {
        if buf.len() < ISCSI_BHS_LEN {
            return Err(IscsiError::ShortBhs(buf.len()));
        }
        let b0 = buf[0];
        let b1 = buf[1];
        let data_segment_length = ((buf[5] as u32) << 16) | ((buf[6] as u32) << 8) | (buf[7] as u32);
        let lun = u64::from_be_bytes(buf[8..16].try_into().expect("8 bytes"));
        let initiator_task_tag = u32::from_be_bytes(buf[16..20].try_into().expect("4 bytes"));

        Ok(Self {
            opcode: b0 & 0x3F,
            immediate: (b0 & 0x40) != 0,
            final_bit: (b1 & 0x80) != 0,
            total_ahs_length: buf[4],
            data_segment_length,
            lun,
            initiator_task_tag,
        })
    }
}

/// Encodes a SCSI REPORT LUNS payload (8-byte header + 8 bytes per LUN).
pub fn encode_report_luns(luns: &[LunMapping]) -> Vec<u8> {
    let list_len = (luns.len() * 8) as u32;
    let mut out = Vec::with_capacity(8 + list_len as usize);
    out.extend_from_slice(&list_len.to_be_bytes());
    out.extend_from_slice(&[0u8; 4]);
    for lun in luns {
        let mut entry = [0u8; 8];
        entry[1] = lun.lun;
        out.extend_from_slice(&entry);
    }
    out
}

/// Default multi-LUN layout for Arwan Diskless (`C:` OS, `D:` GameDisk-1, `S:` GameSave).
pub fn default_client_luns(os_image_path: &str, gamedisk_path: &str, gamesave_path: &str) -> Vec<LunMapping> {
    vec![
        LunMapping {
            lun: 0,
            drive_letter: "C:".to_string(),
            label: "Windows OS".to_string(),
            read_only: false,
            source_path: os_image_path.to_string(),
        },
        LunMapping {
            lun: 1,
            drive_letter: "D:".to_string(),
            label: "GameDisk-1".to_string(),
            read_only: true,
            source_path: gamedisk_path.to_string(),
        },
        LunMapping {
            lun: 2,
            drive_letter: "S:".to_string(),
            label: "GameSave".to_string(),
            read_only: false,
            source_path: gamesave_path.to_string(),
        },
    ]
}

/// Lists physical disks available on the host for `GameDisk` raw block passthrough.
#[cfg(windows)]
pub fn enumerate_physical_disks() -> Vec<PhysicalDiskInfo> {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::Storage::FileSystem::{
        CreateFileW, FILE_GENERIC_READ, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    };

    let mut found = Vec::new();
    for idx in 0..16u32 {
        let path = format!(r"\\.\PhysicalDrive{}", idx);
        let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            if let Ok(handle) = CreateFileW(
                PCWSTR(wide.as_ptr()),
                FILE_GENERIC_READ.0,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                None,
                OPEN_EXISTING,
                Default::default(),
                None,
            ) {
                let _ = CloseHandle(handle);
                found.push(PhysicalDiskInfo {
                    index: idx,
                    device_path: path,
                    model: format!("PhysicalDrive{}", idx),
                    size_gb: 0,
                    bus_type: "NVMe/SATA".to_string(),
                    has_os_partition: idx == 0,
                    assigned_label: if idx == 1 {
                        Some("GameDisk-1".to_string())
                    } else {
                        None
                    },
                });
            }
        }
    }
    found
}

#[cfg(not(windows))]
pub fn enumerate_physical_disks() -> Vec<PhysicalDiskInfo> {
    vec![PhysicalDiskInfo {
        index: 1,
        device_path: r"\\.\PhysicalDrive1".to_string(),
        model: "Simulated NVMe GameDisk".to_string(),
        size_gb: 2048,
        bus_type: "NVMe".to_string(),
        has_os_partition: false,
        assigned_label: Some("GameDisk-1".to_string()),
    }]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_iscsi_bhs_and_encodes_report_luns() {
        let mut raw = [0u8; 48];
        raw[0] = 0x41; // immediate + opcode 0x01 (SCSI Command)
        raw[1] = 0x80; // final bit
        raw[5] = 0x00;
        raw[6] = 0x01;
        raw[7] = 0x00; // 256 bytes
        raw[19] = 0x2A; // ITT = 42
        let hdr = BhsHeader::parse(&raw).unwrap();
        assert_eq!(hdr.opcode, 0x01);
        assert!(hdr.immediate);
        assert!(hdr.final_bit);
        assert_eq!(hdr.data_segment_length, 256);
        assert_eq!(hdr.initiator_task_tag, 42);

        let luns = default_client_luns("os.vhdx", r"\\.\PhysicalDrive1", r"G:\ArwanGameSave");
        let payload = encode_report_luns(&luns);
        assert_eq!(payload.len(), 8 + 3 * 8);
        assert_eq!(payload[9], 0);
        assert_eq!(payload[17], 1);
        assert_eq!(payload[25], 2);
    }
}
