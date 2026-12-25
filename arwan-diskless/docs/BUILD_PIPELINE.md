# Arwan Diskless — Build Pipeline & Version Sync

Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## 1. Aturan Sinkronisasi Versi (Wajib)
Setiap kali merilis pembaruan kode atau perbaikan, samakan versi di 4 berkas berikut:
1. `Cargo.toml` → `[workspace.package].version`
2. `config.toml` → `[branding].version`
3. `config/agent.toml` → `[branding].version`
4. `installer/arwan-diskless.iss` → `#define MyAppVersion`

`build-windows.ps1` akan **menghentikan build (fail-fast)** apabila salah satu versi berbeda atau bila ditemukan section `[Services]` yang tidak valid di `.iss`.

## 2. Urutan Pipeline (`build-windows.ps1`)
Script berjalan dengan `$ErrorActionPreference = "Stop"` dan memvalidasi keberadaan `cargo.exe`, `iscc.exe`, `signtool.exe`, dan `signing\ArwanDiskless-CodeSign.pfx`:

1. Validasi tool & sinkronisasi versi.
2. `cargo build --release` untuk `arwandiskless-server`, `arwandiskless-agent`, dan `arwandiskless-imagemaker` (`+crt-static`, tanpa obfuscation/packing).
3. Salin ketiga binary ke folder `bin\` dan `dist\<target>\`.
4. `signtool.exe sign` (SHA-256 + RFC3161 timestamp) pada ketiga binary.
5. `iscc.exe /DBinDir=bin installer\arwan-diskless.iss` → menghasilkan `dist\ArwanDiskless-Setup.exe`.
6. `signtool.exe sign` pada `dist\ArwanDiskless-Setup.exe`.
7. Packaging arsip rilis `dist\ArwanDiskless-<version>-Release.zip`.
8. Opsional: verifikasi VirusTotal sebelum distribusi produksi.

## 3. Perintah Build Produksi
```powershell
# Build Windows 10/11 64-bit + Inno Setup + Code Signing
.\build-windows.ps1 -TargetProfile win10-11-x64 -BuildInstaller -RequireSigning -CertPassword "<password>" -RunVirusTotalNotice

# Build tanpa signing (hanya uji internal)
.\build-windows.ps1 -TargetProfile win10-11-x64 -BuildInstaller
```

## 4. Resource Version Info Binary
Seluruh binary Windows membawa metadata melalui `build.rs` (`winres`):
- `CompanyName`: `Arwan Sihombing`
- `ProductName`: `Arwan Diskless`
- `LegalCopyright`: `Copyright (c) 2025 Arwan Sihombing. All rights reserved.`
- `FileDescription`: `Arwan Diskless Server Service` / `Client Agent` / `Image Maker`
