// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! Path redirection (NTFS Junctions), 3-layer GameSave layout, registry export/import,
//! first-boot seeding, and hybrid game auto-detection for Arwan Diskless.

use arwandiskless_core::{normalize_mac, GameSaveConfig, PathRedirectConfig, RegistryPathsConfig};
use serde::{Deserialize, Serialize};
use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum RedirectError {
    #[error("Invalid MAC address for persist path: {0}")]
    InvalidMac(String),
    #[error("Redirect I/O failed: {0}")]
    Io(#[from] std::io::Error),
    #[error("Command failed: {0}")]
    CommandFailed(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RedirectScope {
    Shared,
    PerClient,
    SaveSlot,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JunctionPlan {
    pub scope: RedirectScope,
    pub source_path: String,
    pub target_path: String,
    pub needs_seed: bool,
    pub command_preview: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameDetectionResult {
    pub folder: String,
    pub detected_as_game: bool,
    pub matched_marker: Option<String>,
}

/// Checks whether a candidate path matches any configured ignore entry (case-insensitive prefix).
pub fn is_ignored(path: &str, ignore_list: &[String]) -> bool {
    let candidate = path.trim().to_ascii_lowercase().replace('/', "\\");
    ignore_list.iter().any(|rule| {
        let r = rule.trim().to_ascii_lowercase().replace('/', "\\");
        !r.is_empty() && candidate.starts_with(&r)
    })
}

/// Builds a stable filesystem-safe folder name from a client path.
pub fn slugify_redirect_path(path: &str) -> String {
    let stripped = path
        .replace('%', "")
        .replace(':', "")
        .replace(['\\', '/'], "_")
        .replace(' ', "_");
    stripped.trim_matches('_').to_string()
}

/// Computes the 3-layer GameSave target path on `S:`.
pub fn resolve_gamesave_target(
    cfg: &GameSaveConfig,
    scope: RedirectScope,
    source_path: &str,
    mac: &str,
    slot_id: Option<&str>,
) -> Result<String, RedirectError> {
    let leaf = slugify_redirect_path(source_path);
    match scope {
        RedirectScope::Shared => Ok(format!(r"{}\{}", cfg.shared_path.trim_end_matches('\\'), leaf)),
        RedirectScope::PerClient => {
            let mac_clean = normalize_mac(mac)
                .map_err(|_| RedirectError::InvalidMac(mac.to_string()))?
                .replace(':', "");
            Ok(format!(
                r"{}\{}\{}",
                cfg.persist_path.trim_end_matches('\\'),
                mac_clean,
                leaf
            ))
        }
        RedirectScope::SaveSlot => {
            let slot = slot_id.unwrap_or("default");
            Ok(format!(
                r"{}\{}\{}",
                cfg.saveslots_path.trim_end_matches('\\'),
                slot,
                leaf
            ))
        }
    }
}

/// Plans all NTFS Junction operations for a client boot session.
pub fn plan_junctions(
    gamesave: &GameSaveConfig,
    rules: &PathRedirectConfig,
    mac: &str,
    existing_targets: &[String],
) -> Result<Vec<JunctionPlan>, RedirectError> {
    if !rules.enabled || !gamesave.enabled {
        return Ok(Vec::new());
    }

    let mut plans = Vec::new();

    for source in &rules.shared_paths {
        if is_ignored(source, &rules.ignore_paths) {
            continue;
        }
        let target = resolve_gamesave_target(gamesave, RedirectScope::Shared, source, mac, None)?;
        let needs_seed = !existing_targets.iter().any(|t| t.eq_ignore_ascii_case(&target));
        plans.push(JunctionPlan {
            scope: RedirectScope::Shared,
            source_path: source.clone(),
            command_preview: format!("mklink /J \"{}\" \"{}\"", source, target),
            target_path: target,
            needs_seed,
        });
    }

    for source in &rules.per_client_paths {
        if is_ignored(source, &rules.ignore_paths) {
            continue;
        }
        let target = resolve_gamesave_target(gamesave, RedirectScope::PerClient, source, mac, None)?;
        let needs_seed = !existing_targets.iter().any(|t| t.eq_ignore_ascii_case(&target));
        plans.push(JunctionPlan {
            scope: RedirectScope::PerClient,
            source_path: source.clone(),
            command_preview: format!("mklink /J \"{}\" \"{}\"", source, target),
            target_path: target,
            needs_seed,
        });
    }

    Ok(plans)
}

/// Applies an NTFS Junction plan on Windows (`mklink /J`).
#[cfg(windows)]
pub fn apply_junction(plan: &JunctionPlan) -> Result<(), RedirectError> {
    use std::process::Command;

    if let Some(parent) = Path::new(&plan.source_path).parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::create_dir_all(&plan.target_path)?;

    let status = Command::new("cmd")
        .args(["/C", "mklink", "/J", &plan.source_path, &plan.target_path])
        .status()?;
    if !status.success() {
        return Err(RedirectError::CommandFailed(plan.command_preview.clone()));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn apply_junction(plan: &JunctionPlan) -> Result<(), RedirectError> {
    tracing::info!(
        source = %plan.source_path,
        target = %plan.target_path,
        "Simulated NTFS junction creation on non-Windows host"
    );
    Ok(())
}

/// Plans `reg export` / `reg import` commands for predefined game launcher registry keys.
pub fn plan_registry_sync(cfg: &RegistryPathsConfig, mac: &str, super_user_mode: bool) -> Result<Vec<String>, RedirectError> {
    if !cfg.enabled {
        return Ok(Vec::new());
    }
    let mac_clean = normalize_mac(mac)
        .map_err(|_| RedirectError::InvalidMac(mac.to_string()))?
        .replace(':', "");
    let base = format!(r"{}\{}", cfg.export_dir.trim_end_matches('\\'), mac_clean);

    Ok(cfg
        .predefined_keys
        .iter()
        .map(|key| {
            let file_name = format!("{}.reg", slugify_redirect_path(key));
            let reg_path = format!(r"{}\{}", base, file_name);
            if super_user_mode {
                format!("reg export \"{}\" \"{}\" /y", key, reg_path)
            } else {
                format!("reg import \"{}\"", reg_path)
            }
        })
        .collect())
}

/// Placeholder hook for Windows `RegNotifyChangeKeyValue` monitoring during Super User mode.
pub fn start_registry_change_monitor(keys: &[String]) -> usize {
    tracing::info!(count = keys.len(), "Registered registry watch keys for Super User capture");
    keys.len()
}

/// Hybrid game auto-detection based on marker files (`steam_appid.txt`, `steam_api.dll`, `.item`).
pub fn detect_game_folder(folder: &str, file_names: &[String], markers: &[String]) -> GameDetectionResult {
    let matched = markers.iter().find(|marker| {
        let m = marker.to_ascii_lowercase();
        file_names.iter().any(|name| {
            let n = name.to_ascii_lowercase();
            if m.starts_with('.') {
                n.ends_with(&m)
            } else {
                n == m
            }
        })
    });
    GameDetectionResult {
        folder: folder.to_string(),
        detected_as_game: matched.is_some(),
        matched_marker: matched.cloned(),
    }
}

/// Checks if a target directory still requires first-boot seeding.
pub fn needs_first_boot_seed<P: AsRef<Path>>(target: P) -> bool {
    !target.as_ref().exists()
}

#[cfg(test)]
mod tests {
    use super::*;
    use arwandiskless_core::AppConfig;

    #[test]
    fn plans_shared_and_per_client_junctions_with_ignore_filter() {
        let cfg = AppConfig::default();
        let mut rules = cfg.path_redirect.clone();
        rules.per_client_paths.push(r"%TEMP%\Scratch".into());

        let plans = plan_junctions(&cfg.gamesave, &rules, "aa:bb:cc:11:22:33", &[]).unwrap();
        assert!(plans.iter().any(|p| p.target_path.starts_with(r"S:\Shared\")));
        assert!(plans.iter().any(|p| p.target_path.starts_with(r"S:\Persist\AABBCC112233\")));
        assert!(!plans.iter().any(|p| p.source_path.contains("%TEMP%")));
    }

    #[test]
    fn builds_registry_export_and_import_plans() {
        let cfg = AppConfig::default();
        let exports = plan_registry_sync(&cfg.registry_paths, "AA-BB-CC-00-00-01", true).unwrap();
        assert!(exports[0].starts_with("reg export "));
        let imports = plan_registry_sync(&cfg.registry_paths, "AA-BB-CC-00-00-01", false).unwrap();
        assert!(imports[0].starts_with("reg import "));
    }

    #[test]
    fn detects_games_by_marker_or_extension() {
        let markers = vec!["steam_appid.txt".into(), "steam_api.dll".into(), ".item".into()];
        let steam = detect_game_folder(r"D:\Games\CS2", &["cs2.exe".into(), "steam_appid.txt".into()], &markers);
        assert!(steam.detected_as_game);
        assert_eq!(steam.matched_marker.as_deref(), Some("steam_appid.txt"));

        let epic = detect_game_folder(r"D:\Games\Fortnite", &["abc123.item".into()], &markers);
        assert!(epic.detected_as_game);
        assert_eq!(epic.matched_marker.as_deref(), Some(".item"));

        let non_game = detect_game_folder(r"D:\Tools\Notepad", &["notepad.exe".into()], &markers);
        assert!(!non_game.detected_as_game);
    }
}
