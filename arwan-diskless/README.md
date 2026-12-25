# Arwan Diskless — Full Diskless Gaming System (v1.0.2, Native Desktop GUI)

Copyright (c) 2025 Arwan Sihombing. All rights reserved.

Sistem **full diskless gaming** native Rust (**17 crate, 4 binary `.exe`, tanpa browser, tanpa localhost, tanpa HTML manual**) untuk Windows 7/8/10/11 & Server 2016–2025:

1. **`arwandiskless-server.exe`** — Dual-mode: `--service` (Windows Service + Named Pipe `\\.\pipe\arwandiskless-server`) & tanpa argumen (**native desktop GUI `eframe/egui` + system tray icon**)
2. **`arwandiskless-client.exe`** — Native desktop GUI status client (status Agent, IP server, MAC, HWID, Anti-Cheat Readiness lokal, buka folder log, jalankan Image Maker)
3. **`arwandiskless-agent.exe`** — Background Windows Service client (`--service`)
4. **`arwandiskless-imagemaker.exe`** — Native desktop GUI capture/upload + **delayed self-uninstall** aman (`C:\ArwanImageMaker\` saja)
5. **`ArwanDiskless-Setup.exe`** — Installer **Inno Setup 6** dengan shortcut **Desktop + Start Menu** ber-icon `assets\arwandiskless.ico` dan opsi auto-launch GUI

> **Catatan v1.0.2**: Semua 7 skrip `.ps1` tetap berformat **UTF-8 dengan BOM (`EF BB BF`)** dan pure ASCII agar bebas error parse di Windows PowerShell 5.1.

## Build Native `.exe` & Installer di Windows

```powershell
# Build + sign semua 4 binary + compile installer -> dist\ArwanDiskless-v1.0.2-win10-11-x64.zip:
.\build-windows.ps1 -TargetProfile win10-11-x64 -BuildInstaller -RequireSigning -CertPath ".\signing\certs\ArwanDiskless-CodeSign.pfx" -CertPassword "PasswordKuat!" -RunVirusTotalNotice

# Build tanpa signing (uji internal):
.\build-windows.ps1 -TargetProfile win10-11-x64 -BuildInstaller
```

## Struktur Workspace (17 Crate, 11 Dokumen)
- `assets/arwandiskless.ico` — Icon aplikasi multi-ukuran (16/32/48/256 px)
- `crates/arwandiskless-core`, `cache`, `writeback`, `iscsi`, `dhcp`, `tftp`, `ipxe`, `driver`, `image`, `redirect`, `anticheat`, `mount`
- `crates/arwandiskless-api` — Named Pipe IPC (`\\.\pipe\arwandiskless-server`) + optional Axum REST API
- `crates/arwandiskless-service` — `arwandiskless-server.exe` (service + native GUI + tray)
- `crates/arwandiskless-client-gui` — `arwandiskless-client.exe` (native GUI)
- `crates/arwandiskless-agent` — `arwandiskless-agent.exe` (service)
- `crates/arwandiskless-imagemaker` — `arwandiskless-imagemaker.exe` (native GUI + self-uninstall)
- `docs/` — 11 dokumen panduan produksi
- `installer/arwan-diskless.iss` — Inno Setup 6 Server/Client installer (`v1.0.2`)
- `signing/`, `scripts/`, `build-windows.ps1`

## Unit Test di Windows
```powershell
cargo check --release --workspace
cargo test --workspace
```
