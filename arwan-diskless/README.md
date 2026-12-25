# Arwan Diskless — Full Diskless Gaming System (v1.0.1)

Copyright (c) 2025 Arwan Sihombing. All rights reserved.

Sistem **full diskless gaming** native Rust untuk Windows (7/8/10/11 & Server 2016–2025) yang melayani hingga **500 client** Windows 11 (UEFI + Secure Boot + TPM 2.0 + HVCI) melalui PXE + iPXE HTTP + multi-LUN iSCSI, dengan:

1. **`arwandiskless-server.exe`** — Windows Service server (DHCP, TFTP, iPXE, iSCSI, Cache Tier-1/Tier-2, Writeback, Driver Layer, Golden Image, Mount/Restore Point, Anti-Cheat Readiness, Path Redirection, Axum Admin API & `/api/health`)
2. **`arwandiskless-agent.exe`** — Agent client (telemetri read-only Anti-Cheat Readiness, HWID, LUN mapping `D:/E:/S:`, NTFS Junction, seeding, registry `.reg` export/import & monitoring, TPM 2.0 maintenance)
3. **`arwandiskless-imagemaker.exe`** — Tool capture & upload master image dengan **delayed self-uninstall** aman (`C:\ArwanImageMaker\` saja, tidak menyentuh Agent, konfigurasi, log, atau Root CA)
4. **`ArwanDiskless-Setup.exe`** — Installer **Inno Setup 6** dengan pilihan **Server Side** atau **Client Side (Agent + Image Maker)** menggunakan `sc.exe` di `[Code]`

> **Catatan Encoding v1.0.1**: Seluruh 7 skrip `.ps1` dikirim dalam format **UTF-8 dengan BOM (`EF BB BF`)** dan string pure ASCII agar bebas error parse di Windows PowerShell 5.1.

## Build Native `.exe` & Installer di Windows

```powershell
# Build semua binary (static CRT +crt-static, otomatis deteksi VS 2022 / VS 18 Community):
.\build-windows.ps1 -TargetProfile win10-11-x64

# Build + sign + compile Inno Setup installer -> dist\ArwanDiskless-v1.0.1-win10-11-x64.zip:
.\build-windows.ps1 -TargetProfile win10-11-x64 -BuildInstaller -RequireSigning -CertPath ".\signing\certs\ArwanDiskless-CodeSign.pfx" -CertPassword "PasswordKuat!" -RunVirusTotalNotice

# Build tanpa signing (uji internal):
.\build-windows.ps1 -TargetProfile win10-11-x64 -BuildInstaller

# Target legacy Windows 7 / 8 / 8.1 (butuh nightly + rust-src):
.\build-windows.ps1 -TargetProfile win7-8-x64
```

## Struktur Workspace (16 Crate, 11 Dokumen)

```text
arwan-diskless/
├── Cargo.toml                      # Workspace v1.0.1 (16 crate)
├── .cargo/config.toml              # Static CRT lintas versi Windows
├── config.toml                     # Konfigurasi server (v1.0.1)
├── config/agent.toml               # Konfigurasi agent client (v1.0.1)
├── build-windows.ps1               # Build fail-fast + VS 18 + Sign + Inno Setup (UTF-8 BOM)
├── installer/
│   └── arwan-diskless.iss          # Inno Setup 6 Server/Client installer (v1.0.1)
├── signing/                        # Self-signed Root CA + SignPath OSS + panduan
├── scripts/                        # Windows Service & TPM 2.0 scripts (UTF-8 BOM)
├── docs/                           # 11 dokumen panduan produksi
│   ├── ANTICHEAT_READINESS.md
│   ├── ARCHITECTURE.md
│   ├── BUILD_PIPELINE.md
│   ├── CACHE_GUIDE.md
│   ├── DRIVER_PNP_GUIDE.md
│   ├── HEALTH_CHECK.md
│   ├── IMAGE_MOUNT_RESTORE_POINT.md
│   ├── INSTALLER_GUIDE.md
│   ├── NETWORK_TUNING.md
│   ├── PRODUCTION_CHECKLIST.md
│   └── TROUBLESHOOTING.md
└── crates/
    ├── arwandiskless-core/
    ├── arwandiskless-cache/        # Guardrail 75% (GuardrailEvaluation::is_ok) + Tier-2 SSD
    ├── arwandiskless-writeback/
    ├── arwandiskless-iscsi/
    ├── arwandiskless-dhcp/
    ├── arwandiskless-tftp/
    ├── arwandiskless-ipxe/
    ├── arwandiskless-driver/       # WHQL/HVCI approval & MS Update Catalog
    ├── arwandiskless-image/
    ├── arwandiskless-redirect/     # NTFS Junction 3-layer + Registry + Auto-Detect game
    ├── arwandiskless-anticheat/    # Read-only TPM/Secure Boot/VBS/HVCI/IOMMU telemetry
    ├── arwandiskless-mount/        # Mount Image M: & Restore Point Merge dengan lock
    ├── arwandiskless-api/          # Axum REST API & /api/health
    ├── arwandiskless-service/      # arwandiskless-server.exe
    ├── arwandiskless-agent/        # arwandiskless-agent.exe
    └── arwandiskless-imagemaker/   # arwandiskless-imagemaker.exe (self-uninstall aman)
```

## Menjalankan Unit Test & Verifikasi di Windows

```powershell
cargo check --release --workspace
cargo test --workspace
```
