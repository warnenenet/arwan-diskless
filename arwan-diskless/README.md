# Arwan Diskless — Full Diskless Gaming System (Fullstack Native Rust)

Copyright (c) 2025 Arwan Sihombing. All rights reserved.

Sistem **full diskless gaming** native Rust untuk Windows (7/8/10/11 & Server 2016–2025) yang melayani hingga **500 client** Windows 11 (UEFI + Secure Boot + TPM 2.0 + HVCI) melalui PXE + iPXE HTTP + multi-LUN iSCSI, dengan:

1. **`arwandiskless-server.exe`** — Windows Service server (DHCP, TFTP, iPXE, iSCSI, Cache, Writeback, Driver Layer, Golden Image, Path Redirection, Axum Admin API)
2. **`arwandiskless-agent.exe`** — Agent client (lapor hardware, LUN mapping `D:/E:/S:`, NTFS Junction, seeding, registry `.reg` export/import & monitoring, TPM 2.0 maintenance)
3. **`arwandiskless-imagemaker.exe`** — Tool capture & upload master image dengan **self-uninstall** otomatis setelah upload sukses
4. **`ArwanDiskless-Setup.exe`** — Installer **Inno Setup** dengan pilihan **Server Side** atau **Client Side (Image Maker)**

## Build Native `.exe` & Installer di Windows

```powershell
# Build semua binary (static CRT +crt-static, tanpa VC++ Redistributable):
.\build-windows.ps1 -TargetProfile win10-11-x64

# Build sekaligus sign (cert gratis self-signed / OV/EV) + compile Inno Setup installer:
.\build-windows.ps1 -TargetProfile win10-11-x64 -CertPath ".\signing\certs\ArwanDiskless-CodeSign.pfx" -CertPassword "PasswordKuat!" -BuildInstaller

# Target legacy Windows 7 / 8 / 8.1 (butuh nightly + rust-src):
.\build-windows.ps1 -TargetProfile win7-8-x64
```

## Struktur Workspace

```text
arwan-diskless/
├── Cargo.toml
├── .cargo/config.toml              # Static CRT lintas versi Windows
├── config.toml                     # Konfigurasi branding, LUN, redirect, registry, cache, boot, LB
├── build-windows.ps1               # Build + Sign + Inno Setup installer
├── installer/
│   └── arwan-diskless.iss          # Inno Setup Server/Client installer
├── signing/                        # Self-signed Root CA gratis + SignPath OSS + panduan
├── scripts/                        # Windows Service & TPM 2.0 scripts
└── crates/
    ├── arwandiskless-core/
    ├── arwandiskless-cache/
    ├── arwandiskless-writeback/
    ├── arwandiskless-iscsi/
    ├── arwandiskless-dhcp/
    ├── arwandiskless-tftp/
    ├── arwandiskless-ipxe/
    ├── arwandiskless-driver/
    ├── arwandiskless-image/
    ├── arwandiskless-redirect/     # NTFS Junction 3-layer + Registry + Auto-Detect game
    ├── arwandiskless-api/          # Axum REST API lengkap
    ├── arwandiskless-service/      # arwandiskless-server.exe
    ├── arwandiskless-agent/        # arwandiskless-agent.exe
    └── arwandiskless-imagemaker/   # arwandiskless-imagemaker.exe (self-uninstall)
```

## Menjalankan Unit Test

```powershell
cargo test --workspace
```
