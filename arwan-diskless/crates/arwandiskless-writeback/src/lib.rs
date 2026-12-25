// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Dual-layer RAM + async SSD writeback engine with Super User persistence and GameSave bypass.

use bytes::Bytes;
use dashmap::DashMap;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WritebackStats {
    pub active_clients: usize,
    pub total_ram_bytes: u64,
    pub total_ssd_bytes: u64,
    pub super_user_clients: usize,
    pub bypassed_gamesave_writes: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WriteRoute {
    /// Normal diskless client write routed into per-client RAM/SSD delta buffer.
    WritebackDelta,
    /// Persistent GameSave drive (`S:`) bypasses writeback and writes directly.
    DirectGameSaveBypass,
}

pub struct ClientWriteback {
    pub mac: String,
    pub ram_blocks: DashMap<u64, Bytes>,
    pub ssd_blocks: DashMap<u64, Bytes>,
    pub super_user: AtomicBool,
    pub ram_bytes: AtomicU64,
    pub ssd_bytes: AtomicU64,
}

impl ClientWriteback {
    pub fn new(mac: String) -> Self {
        Self {
            mac,
            ram_blocks: DashMap::new(),
            ssd_blocks: DashMap::new(),
            super_user: AtomicBool::new(false),
            ram_bytes: AtomicU64::new(0),
            ssd_bytes: AtomicU64::new(0),
        }
    }
}

pub struct WritebackEngine {
    clients: DashMap<String, ClientWriteback>,
    ram_limit_per_client: u64,
    bypassed_gamesave_writes: AtomicU64,
}

impl WritebackEngine {
    pub fn new(ram_limit_mb_per_client: u64) -> Self {
        Self {
            clients: DashMap::new(),
            ram_limit_per_client: ram_limit_mb_per_client * 1024 * 1024,
            bypassed_gamesave_writes: AtomicU64::new(0),
        }
    }

    pub fn route_write(&self, is_gamesave_lun: bool) -> WriteRoute {
        if is_gamesave_lun {
            self.bypassed_gamesave_writes.fetch_add(1, Ordering::Relaxed);
            WriteRoute::DirectGameSaveBypass
        } else {
            WriteRoute::WritebackDelta
        }
    }

    pub fn write_block(&self, mac: &str, lba: u64, data: Bytes, is_gamesave_lun: bool) -> WriteRoute {
        let route = self.route_write(is_gamesave_lun);
        if route == WriteRoute::DirectGameSaveBypass {
            return route;
        }

        if !self.clients.contains_key(mac) {
            self.clients
                .insert(mac.to_string(), ClientWriteback::new(mac.to_string()));
        }
        if let Some(wb) = self.clients.get(mac) {
            let len = data.len() as u64;
            if wb.ram_bytes.load(Ordering::Relaxed) + len <= self.ram_limit_per_client {
                if let Some(old) = wb.ram_blocks.insert(lba, data) {
                    wb.ram_bytes.fetch_sub(old.len() as u64, Ordering::Relaxed);
                }
                wb.ram_bytes.fetch_add(len, Ordering::Relaxed);
            } else {
                if let Some(old) = wb.ssd_blocks.insert(lba, data) {
                    wb.ssd_bytes.fetch_sub(old.len() as u64, Ordering::Relaxed);
                }
                wb.ssd_bytes.fetch_add(len, Ordering::Relaxed);
            }
        }
        route
    }

    pub fn read_block(&self, mac: &str, lba: u64) -> Option<Bytes> {
        let wb = self.clients.get(mac)?;
        wb.ram_blocks
            .get(&lba)
            .map(|b| b.value().clone())
            .or_else(|| wb.ssd_blocks.get(&lba).map(|b| b.value().clone()))
    }

    pub fn set_super_user(&self, mac: &str, enabled: bool) {
        if !self.clients.contains_key(mac) {
            self.clients
                .insert(mac.to_string(), ClientWriteback::new(mac.to_string()));
        }
        if let Some(wb) = self.clients.get(mac) {
            wb.super_user.store(enabled, Ordering::Relaxed);
        }
    }

    pub fn reset_on_reboot(&self, mac: &str) -> bool {
        if let Some(wb) = self.clients.get(mac) {
            if wb.super_user.load(Ordering::Relaxed) {
                return false;
            }
        }
        self.clients.remove(mac).is_some()
    }

    pub fn export_super_user_delta(&self, mac: &str) -> HashMap<u64, Bytes> {
        let mut out = HashMap::new();
        if let Some(wb) = self.clients.get(mac) {
            for e in wb.ssd_blocks.iter() {
                out.insert(*e.key(), e.value().clone());
            }
            for e in wb.ram_blocks.iter() {
                out.insert(*e.key(), e.value().clone());
            }
        }
        out
    }

    pub fn stats(&self) -> WritebackStats {
        let mut total_ram_bytes = 0;
        let mut total_ssd_bytes = 0;
        let mut super_user_clients = 0;
        for wb in self.clients.iter() {
            total_ram_bytes += wb.ram_bytes.load(Ordering::Relaxed);
            total_ssd_bytes += wb.ssd_bytes.load(Ordering::Relaxed);
            if wb.super_user.load(Ordering::Relaxed) {
                super_user_clients += 1;
            }
        }
        WritebackStats {
            active_clients: self.clients.len(),
            total_ram_bytes,
            total_ssd_bytes,
            super_user_clients,
            bypassed_gamesave_writes: self.bypassed_gamesave_writes.load(Ordering::Relaxed),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gamesave_bypasses_writeback_and_superuser_survives_reboot() {
        let engine = WritebackEngine::new(1);
        assert_eq!(
            engine.write_block("AA:BB:CC:00:00:01", 1, Bytes::from_static(b"save"), true),
            WriteRoute::DirectGameSaveBypass
        );
        assert_eq!(
            engine.write_block("AA:BB:CC:00:00:01", 2, Bytes::from_static(b"os"), false),
            WriteRoute::WritebackDelta
        );
        engine.set_super_user("AA:BB:CC:00:00:01", true);
        assert!(!engine.reset_on_reboot("AA:BB:CC:00:00:01"));
        assert!(engine.read_block("AA:BB:CC:00:00:01", 2).is_some());

        engine.set_super_user("AA:BB:CC:00:00:01", false);
        assert!(engine.reset_on_reboot("AA:BB:CC:00:00:01"));
    }
}
