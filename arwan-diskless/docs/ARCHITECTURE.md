# Arwan Diskless — Arsitektur Produksi (5 → 500 Client)

> Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## 16 Crate Workspace
- `arwandiskless-core` — model domain, branding, konfigurasi TOML.
- `arwandiskless-dhcp` — ProxyDHCP / Dedicated DHCP (port 67) & SANBOOT RFC 4173.
- `arwandiskless-tftp` — TFTP port 69 (`blksize` 1428–1468, `windowsize` 8–16).
- `arwandiskless-ipxe` — script iPXE IPv4-only + Microsoft UEFI CA signed shim.
- `arwandiskless-iscsi` — target iSCSI RFC 7143, `REPORT LUNS`, Queue Depth 32–64.
- `arwandiskless-cache` — Unified RAM + optional Tier-2 SSD cache dengan guardrail 70–75% & watchdog.
- `arwandiskless-writeback` — dual-layer RAM + async SSD flush, reset on reboot, GameSave bypass.
- `arwandiskless-driver` — Driver PnP Manager (Network/Graphics/System), MS Update Catalog query, WHQL/HVCI approval.
- `arwandiskless-image` — versioned VHDX OS image store & snapshot history.
- `arwandiskless-mount` — Server-side VHDX Mount (`M:`) + Restore Point Merge & Rollback.
- `arwandiskless-redirect` — 3-lapis GameSave (`S:\Shared`, `S:\Persist\<MAC>`, `S:\SaveSlots`), NTFS Junction, `.reg` sync.
- `arwandiskless-anticheat` — telemetri read-only TPM 2.0 / Secure Boot / VBS / HVCI / IOMMU (tanpa hooking/injeksi).
- `arwandiskless-api` — REST API Axum.
- `arwandiskless-service` — `arwandiskless-server.exe`.
- `arwandiskless-agent` — `arwandiskless-agent.exe`.
- `arwandiskless-imagemaker` — `arwandiskless-imagemaker.exe` + self-uninstall.

## Pemisahan Peran Disk
| Peran | Huruf Client | Backend | Kebijakan |
|---|---|---|---|
| Image Disk | `C:` | 1 SSD khusus (LUN 0) | `golden.vhdx` Windows 11 |
| Game Disk 1..N | `D:`, `E:`, ... | SSD fisik terpisah (LUN 1..N) | Shared read + session writeback |
| Write-Back Disk | — | SSD/NVMe khusus | Buffer delta per client, reset on reboot |
| GameSave Disk | `S:` | SSD terpisah | 3-lapis persisten (bypass writeback) |
| SSD Cache (opsional) | — | 1 SSD fisik kosong | Tier-2 global untuk semua GameDisk |
| Backup Disk (opsional) | `U:` | SSD/HDD | Backup & arsip golden image |
