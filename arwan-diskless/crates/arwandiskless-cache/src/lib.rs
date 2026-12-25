// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Unified lock-free L1 RAM + optional global Tier-2 SSD cache with hard RAM guardrails
//! (max 70–75% of physical RAM) and Memory Pressure Watchdog (`GlobalMemoryStatusEx`).

use bytes::Bytes;
use dashmap::DashMap;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU64, Ordering};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CacheTier {
    OsImage,
    GameDisk,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CacheMode {
    RamOnly,
    SsdOnly,
    Tiered,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GuardrailEvaluation {
    pub physical_ram_mb: u64,
    pub requested_total_mb: u64,
    pub max_allowed_mb: u64,
    pub utilization_percent: f64,
    pub within_limit: bool,
}

impl GuardrailEvaluation {
    /// Returns true when requested cache RAM stays within the configured guardrail limit.
    pub fn is_ok(&self) -> bool {
        self.within_limit
    }
}

/// Validates that Image + Global Game + Write-Back RAM never exceeds `max_ram_percent` (capped 75%).
pub fn validate_ram_guardrail(
    physical_ram_mb: u64,
    image_cache_mb: u64,
    game_cache_mb: u64,
    writeback_pool_mb: u64,
    max_ram_percent: u8,
) -> GuardrailEvaluation {
    let clamped_pct = max_ram_percent.clamp(50, 75) as u64;
    let max_allowed_mb = (physical_ram_mb * clamped_pct) / 100;
    let requested_total_mb = image_cache_mb + game_cache_mb + writeback_pool_mb;
    let utilization_percent = if physical_ram_mb == 0 {
        0.0
    } else {
        ((requested_total_mb as f64) / (physical_ram_mb as f64)) * 100.0
    };
    GuardrailEvaluation {
        physical_ram_mb,
        requested_total_mb,
        max_allowed_mb,
        utilization_percent: (utilization_percent * 10.0).round() / 10.0,
        within_limit: requested_total_mb <= max_allowed_mb,
    }
}

/// Memory Pressure Watchdog: returns how many MB to trim if free OS RAM drops below threshold.
pub fn compute_pressure_trim_mb(
    total_physical_mb: u64,
    free_physical_mb: u64,
    low_memory_threshold_percent: u8,
    current_cache_mb: u64,
) -> u64 {
    if total_physical_mb == 0 {
        return 0;
    }
    let threshold_mb = (total_physical_mb * (low_memory_threshold_percent.clamp(5, 30) as u64)) / 100;
    if free_physical_mb >= threshold_mb {
        return 0;
    }
    let deficit = threshold_mb - free_physical_mb;
    deficit.min(current_cache_mb)
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct BlockKey {
    pub tier: CacheTier,
    pub target_id: String,
    pub lba_block: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CacheStats {
    pub mode: CacheMode,
    pub hits: u64,
    pub misses: u64,
    pub evictions: u64,
    pub hit_rate_percent: f64,
    pub os_cached_bytes: u64,
    pub game_cached_bytes: u64,
    pub ssd_l2_enabled: bool,
    pub block_size_bytes: usize,
}

pub struct LockFreeCache {
    blocks: DashMap<BlockKey, Bytes>,
    mode: CacheMode,
    ssd_l2_enabled: bool,
    block_size_bytes: usize,
    os_max_bytes: u64,
    game_max_bytes: u64,
    os_used_bytes: AtomicU64,
    game_used_bytes: AtomicU64,
    hits: AtomicU64,
    misses: AtomicU64,
    evictions: AtomicU64,
}

impl LockFreeCache {
    pub fn new(os_max_mb: u64, game_max_mb: u64, block_size_kb: usize) -> Self {
        Self::with_mode(os_max_mb, game_max_mb, block_size_kb, CacheMode::Tiered, true)
    }

    pub fn with_mode(
        os_max_mb: u64,
        game_max_mb: u64,
        block_size_kb: usize,
        mode: CacheMode,
        ssd_l2_enabled: bool,
    ) -> Self {
        Self {
            blocks: DashMap::new(),
            mode,
            ssd_l2_enabled,
            block_size_bytes: block_size_kb.max(4) * 1024,
            os_max_bytes: os_max_mb * 1024 * 1024,
            game_max_bytes: game_max_mb * 1024 * 1024,
            os_used_bytes: AtomicU64::new(0),
            game_used_bytes: AtomicU64::new(0),
            hits: AtomicU64::new(0),
            misses: AtomicU64::new(0),
            evictions: AtomicU64::new(0),
        }
    }

    pub fn get(&self, key: &BlockKey) -> Option<Bytes> {
        match self.blocks.get(key) {
            Some(entry) => {
                self.hits.fetch_add(1, Ordering::Relaxed);
                Some(entry.value().clone())
            }
            None => {
                self.misses.fetch_add(1, Ordering::Relaxed);
                None
            }
        }
    }

    pub fn put(&self, key: BlockKey, data: Bytes) {
        let len = data.len() as u64;
        let (counter, limit) = match key.tier {
            CacheTier::OsImage => (&self.os_used_bytes, self.os_max_bytes),
            CacheTier::GameDisk => (&self.game_used_bytes, self.game_max_bytes),
        };

        if counter.load(Ordering::Relaxed) + len > limit {
            self.evict_one_for_tier(key.tier);
        }

        if let Some(prev) = self.blocks.insert(key, data) {
            counter.fetch_sub(prev.len() as u64, Ordering::Relaxed);
        }
        counter.fetch_add(len, Ordering::Relaxed);
    }

    /// Dynamically trims cached blocks under OS memory pressure.
    pub fn trim_bytes(&self, target_bytes: u64) -> u64 {
        let mut freed = 0u64;
        while freed < target_bytes {
            let victim = self
                .blocks
                .iter()
                .find(|e| e.key().tier == CacheTier::GameDisk)
                .or_else(|| self.blocks.iter().next())
                .map(|e| e.key().clone());
            let Some(key) = victim else {
                break;
            };
            if let Some((_, removed)) = self.blocks.remove(&key) {
                let sz = removed.len() as u64;
                let counter = match key.tier {
                    CacheTier::OsImage => &self.os_used_bytes,
                    CacheTier::GameDisk => &self.game_used_bytes,
                };
                counter.fetch_sub(sz, Ordering::Relaxed);
                self.evictions.fetch_add(1, Ordering::Relaxed);
                freed += sz;
            }
        }
        freed
    }

    fn evict_one_for_tier(&self, tier: CacheTier) {
        let victim = self
            .blocks
            .iter()
            .find(|entry| entry.key().tier == tier)
            .map(|entry| entry.key().clone());
        if let Some(key) = victim {
            if let Some((_, removed)) = self.blocks.remove(&key) {
                let counter = match tier {
                    CacheTier::OsImage => &self.os_used_bytes,
                    CacheTier::GameDisk => &self.game_used_bytes,
                };
                counter.fetch_sub(removed.len() as u64, Ordering::Relaxed);
                self.evictions.fetch_add(1, Ordering::Relaxed);
            }
        }
    }

    pub fn stats(&self) -> CacheStats {
        let hits = self.hits.load(Ordering::Relaxed);
        let misses = self.misses.load(Ordering::Relaxed);
        let total = hits + misses;
        let hit_rate_percent = if total == 0 {
            0.0
        } else {
            (hits as f64 / total as f64) * 100.0
        };
        CacheStats {
            mode: self.mode,
            hits,
            misses,
            evictions: self.evictions.load(Ordering::Relaxed),
            hit_rate_percent,
            os_cached_bytes: self.os_used_bytes.load(Ordering::Relaxed),
            game_cached_bytes: self.game_used_bytes.load(Ordering::Relaxed),
            ssd_l2_enabled: self.ssd_l2_enabled,
            block_size_bytes: self.block_size_bytes,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enforces_75_percent_ram_guardrail() {
        let ok = validate_ram_guardrail(65_536, 2_048, 36_864, 8_192, 75);
        assert!(ok.within_limit);
        assert!(ok.is_ok());
        let over = validate_ram_guardrail(65_536, 4_096, 49_152, 8_192, 75);
        assert!(!over.within_limit);
        assert!(!over.is_ok());
    }

    #[test]
    fn watchdog_trims_only_below_threshold() {
        assert_eq!(compute_pressure_trim_mb(65_536, 12_000, 10, 30_000), 0);
        let trim = compute_pressure_trim_mb(65_536, 4_000, 10, 30_000);
        assert!(trim > 2_500);
    }
}
