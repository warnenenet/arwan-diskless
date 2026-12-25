# Arwan Diskless — Arsitektur Produksi v1.0.2 (Native GUI + Named Pipe IPC)

> Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## Prinsip Utama v1.0.2
- **Tanpa browser, tanpa localhost, tanpa HTML manual**: seluruh GUI ditulis **100% pure Rust (`eframe`/`egui`)** dan dikompilasi menjadi binary `.exe` tunggal dengan static CRT (`+crt-static`) sehingga berjalan di Windows 7/8/10/11 tanpa bergantung pada WebView2 maupun VC++ Redistributable.
- **IPC Named Pipe Windows**: GUI server (`arwandiskless-server.exe`) berkomunikasi langsung ke service `ArwanDisklessServer` lewat `\\.\pipe\arwandiskless-server` (protokol JSON line-delimited). Endpoint HTTP opsional tetap tersedia khusus untuk otomasi/scripting eksternal, tetapi tidak dipakai oleh GUI.
- **Zero injection / hooking / obfuscation**: aman untuk Riot Vanguard (TPM 2.0, Secure Boot, VBS, HVCI, IOMMU).

## 17 Crate Workspace
- `arwandiskless-core` — model domain, branding, konfigurasi TOML, rotasi log.
- `arwandiskless-dhcp` — ProxyDHCP / Dedicated DHCP (port 67) & SANBOOT RFC 4173.
- `arwandiskless-tftp` — TFTP port 69 (`blksize` 1428–1468, `windowsize` 8–16).
- `arwandiskless-ipxe` — script iPXE IPv4-only + Microsoft UEFI CA signed shim.
- `arwandiskless-iscsi` — target iSCSI RFC 7143, `REPORT LUNS`, Queue Depth 32–64.
- `arwandiskless-cache` — Unified RAM + optional Tier-2 SSD cache dengan guardrail 75% (`GuardrailEvaluation::is_ok()`).
- `arwandiskless-writeback` — dual-layer RAM + async SSD flush, reset on reboot, GameSave bypass.
- `arwandiskless-driver` — Driver PnP Manager (Network/Graphics/System), MS Update Catalog query, WHQL/HVCI approval.
- `arwandiskless-image` — versioned VHDX OS image store & snapshot history.
- `arwandiskless-mount` — Server-side VHDX Mount (`M:`) + Restore Point Merge & Rollback.
- `arwandiskless-redirect` — 3-lapis GameSave (`S:\Shared`, `S:\Persist\<MAC>`, `S:\SaveSlots`), NTFS Junction, `.reg` sync.
- `arwandiskless-anticheat` — telemetri read-only TPM 2.0 / Secure Boot / VBS / HVCI / IOMMU.
- `arwandiskless-api` — **Named Pipe IPC server/client** (`\\.\pipe\arwandiskless-server`) + optional Axum REST API.
- `arwandiskless-service` — `arwandiskless-server.exe` (**dual-mode**: `--service` & native desktop GUI + tray icon).
- `arwandiskless-agent` — `arwandiskless-agent.exe` (background Windows Service client).
- `arwandiskless-client-gui` — `arwandiskless-client.exe` (native desktop GUI status agent & Anti-Cheat Readiness).
- `arwandiskless-imagemaker` — `arwandiskless-imagemaker.exe` (native desktop GUI capture/upload + safe delayed self-uninstall).

## 4 Binary Produksi
| Binary | Peran | Mode |
|---|---|---|
| `arwandiskless-server.exe` | Server | `--service` → service + Named Pipe; tanpa argumen → native GUI + tray icon |
| `arwandiskless-client.exe` | Client GUI | Cek status Agent, IP server, MAC, HWID, Anti-Cheat Readiness, buka log |
| `arwandiskless-agent.exe` | Client Agent | `--service` → background service |
| `arwandiskless-imagemaker.exe` | Image Maker | Native GUI capture + upload + safe self-uninstall |
