// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! RFC 2347/2348/7440 TFTP options negotiation (blksize 1428-1468, windowsize 8-16).

use serde::{Deserialize, Serialize};
use thiserror::Error;

pub const DEFAULT_TFTP_PORT: u16 = 69;
pub const MIN_BLKSIZE: u16 = 512;
pub const RECOMMENDED_BLKSIZE: u16 = 1468;
pub const MAX_BLKSIZE: u16 = 1468;
pub const MIN_WINDOWSIZE: u8 = 1;
pub const RECOMMENDED_WINDOWSIZE: u8 = 8;
pub const MAX_WINDOWSIZE: u8 = 16;

#[derive(Debug, Error)]
pub enum TftpError {
    #[error("Requested filename is invalid or escapes TFTP root: {0}")]
    InvalidPath(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NegotiatedOptions {
    pub block_size: u16,
    pub window_size: u8,
    pub transfer_size: Option<u64>,
}

pub fn negotiate_options(req_blksize: Option<u16>, req_windowsize: Option<u8>, file_size: u64) -> NegotiatedOptions {
    let block_size = req_blksize
        .unwrap_or(RECOMMENDED_BLKSIZE)
        .clamp(MIN_BLKSIZE, MAX_BLKSIZE);
    let window_size = req_windowsize
        .unwrap_or(RECOMMENDED_WINDOWSIZE)
        .clamp(MIN_WINDOWSIZE, MAX_WINDOWSIZE);
    NegotiatedOptions {
        block_size,
        window_size,
        transfer_size: Some(file_size),
    }
}

pub fn sanitize_tftp_filename(raw: &str) -> Result<String, TftpError> {
    let cleaned = raw.trim().trim_start_matches('/').trim_start_matches('\\');
    if cleaned.is_empty() || cleaned.contains("..") || cleaned.contains(':') {
        return Err(TftpError::InvalidPath(raw.to_string()));
    }
    Ok(cleaned.replace('\\', "/"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamps_tftp_options_and_blocks_traversal() {
        let opts = negotiate_options(Some(9000), Some(32), 2048);
        assert_eq!(opts.block_size, 1468);
        assert_eq!(opts.window_size, 16);
        assert_eq!(opts.transfer_size, Some(2048));
        assert!(sanitize_tftp_filename("../secret.bin").is_err());
        assert_eq!(sanitize_tftp_filename(r"\boot\snponly.efi").unwrap(), "boot/snponly.efi");
    }
}
