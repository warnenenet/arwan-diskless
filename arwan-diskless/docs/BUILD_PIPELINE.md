# Arwan Diskless — Build Pipeline & Version Sync (v1.0.1)

Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## 1. Aturan Sinkronisasi Versi (Wajib)
Setiap kali merilis pembaruan kode atau perbaikan, samakan versi di 4 berkas berikut:
1. `Cargo.toml` → `[workspace.package].version` (`1.0.1`)
2. `config.toml` → `[branding].version` (`1.0.1`)
3. `config/agent.toml` → `[branding].version` (`1.0.1`)
4. `installer/arwan-diskless.iss` → `#define MyAppVersion` (`1.0.1`)

`build-windows.ps1` akan **menghentikan build (fail-fast)** apabila salah satu versi berbeda atau bila ditemukan section `[Services]` yang tidak valid di `.iss`.

## 2. Encoding PowerShell (UTF-8 BOM + ASCII)
Windows PowerShell 5.1 membaca file `.ps1` tanpa BOM sebagai Windows-1252, yang dapat merusak karakter non-ASCII seperti em dash (`—`), kutip melengkung, atau elipsis.

Seluruh 7 skrip `.ps1` di workspace ini sudah disimpan sebagai **UTF-8 dengan BOM (`EF BB BF`)** dan menggunakan **string/regex pure ASCII**. Jika Anda menyunting skrip di editor lain, pastikan tetap menyimpannya dalam format UTF-8 with BOM:

```powershell
# Contoh re-encode manual jika diperlukan:
$path = ".\build-windows.ps1"
$text = Get-Content $path -Raw -Encoding UTF8
[System.IO.File]::WriteAllText($path, $text, (New-Object System.Text.UTF8Encoding($true)))
```

## 3. Deteksi Visual Studio & Linker (Termasuk VS 18 Community)
`build-windows.ps1` secara otomatis mencari `vswhere.exe` di `%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe` dan mengimpor environment dari `VC\Auxiliary\Build\vcvars64.bat` (`PATH`, `INCLUDE`, `LIB`, `LIBPATH`) sebelum menjalankan `cargo build`. Jika `vswhere.exe` atau `vcvars64.bat` tidak ditemukan, script tetap melanjutkan build agar `rustc` mencari linker bawaan.

## 4. Urutan Pipeline (`build-windows.ps1`)
Script berjalan dengan `$ErrorActionPreference = "Stop"` dan memvalidasi keberadaan `cargo.exe`, `iscc.exe`, `signtool.exe`, serta `signing\ArwanDiskless-CodeSign.pfx` (atau `signing\certs\ArwanDiskless-CodeSign.pfx`):

1. Validasi tool & sinkronisasi versi (`1.0.1`).
2. Deteksi Visual Studio / `vcvars64.bat` (termasuk VS 18 Community).
3. `cargo build --release` untuk `arwandiskless-server`, `arwandiskless-agent`, dan `arwandiskless-imagemaker` (`+crt-static`, tanpa obfuscation/packing). Jika gagal, 30 baris terakhir log `cargo` langsung ditampilkan.
4. Salin ketiga binary ke folder `bin\` dan `dist\<target>\`.
5. `signtool.exe sign` (SHA-256 + RFC3161 timestamp) pada ketiga binary.
6. `iscc.exe /DBinDir=bin installer\arwan-diskless.iss` → menghasilkan `dist\ArwanDiskless-Setup.exe`.
7. `signtool.exe sign` pada `dist\ArwanDiskless-Setup.exe`.
8. Packaging arsip rilis `dist\ArwanDiskless-v1.0.1-win10-11-x64.zip`.
9. Opsional: verifikasi VirusTotal sebelum distribusi produksi.

## 5. Perintah Build Produksi
```powershell
# Build Windows 10/11 64-bit + Inno Setup + Code Signing
.\build-windows.ps1 -TargetProfile win10-11-x64 -BuildInstaller -RequireSigning -CertPassword "<password>" -RunVirusTotalNotice

# Build tanpa signing (hanya uji internal)
.\build-windows.ps1 -TargetProfile win10-11-x64 -BuildInstaller
```

## 6. Resource Version Info Binary
Seluruh binary Windows membawa metadata melalui `build.rs` (`winres`):
- `CompanyName`: `Arwan Sihombing`
- `ProductName`: `Arwan Diskless`
- `LegalCopyright`: `Copyright (c) 2025 Arwan Sihombing. All rights reserved.`
- `FileDescription`: `Arwan Diskless Server Service` / `Client Agent` / `Image Maker`
