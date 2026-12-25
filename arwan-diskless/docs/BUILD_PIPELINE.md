# Arwan Diskless — Build Pipeline & Version Sync (v1.0.2)

Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## 1. Aturan Sinkronisasi Versi (Wajib)
Setiap kali merilis pembaruan, samakan versi di 4 berkas berikut:
1. `Cargo.toml` → `[workspace.package].version` (`1.0.2`)
2. `config.toml` → `[branding].version` (`1.0.2`)
3. `config/agent.toml` → `[branding].version` (`1.0.2`)
4. `installer/arwan-diskless.iss` → `#define MyAppVersion` (`1.0.2`)

## 2. Encoding PowerShell (UTF-8 BOM + ASCII)
Seluruh 7 skrip `.ps1` disimpan sebagai **UTF-8 dengan BOM (`EF BB BF`)** dan menggunakan string/regex **pure ASCII** agar Windows PowerShell 5.1 selalu mem-parse tanpa error.

## 3. Deteksi Visual Studio & Linker (Termasuk VS 18 Community)
`build-windows.ps1` otomatis mencari `vswhere.exe` dan mengimpor environment dari `VC\Auxiliary\Build\vcvars64.bat` (`PATH`, `INCLUDE`, `LIB`, `LIBPATH`) sebelum `cargo build`.

## 4. Urutan Pipeline (`build-windows.ps1`)
1. Validasi tool (`cargo.exe`, `iscc.exe`, `signtool.exe`, `.pfx`) & sinkronisasi versi (`1.0.2`).
2. Import environment MSVC / VS 18 Community (`vcvars64.bat`).
3. `cargo build --release` untuk **4 binary**:
   - `arwandiskless-server.exe` (dual-mode service + native GUI `eframe/egui`)
   - `arwandiskless-agent.exe` (background service)
   - `arwandiskless-client.exe` (native client GUI `eframe/egui`)
   - `arwandiskless-imagemaker.exe` (native image maker GUI `eframe/egui`)
4. Salin keempat binary ke `bin\` dan `dist\<target>\`.
5. Sign keempat binary (`signtool sign /a /fd SHA256 ...`).
6. Compile `installer\arwan-diskless.iss` → `dist\ArwanDiskless-Setup.exe` (lengkap dengan `assets\arwandiskless.ico` & shortcut Desktop/Start Menu).
7. Sign `dist\ArwanDiskless-Setup.exe`.
8. Packaging `dist\ArwanDiskless-v1.0.2-win10-11-x64.zip` (binary, installer, config, certs, `install-root-ca-client.ps1`, `docs\`, `installer\`, `assets\`).

## 5. Perintah Build
```powershell
# Build + Sign + Inno Setup Installer (Windows 10/11 64-bit)
.\build-windows.ps1 -TargetProfile win10-11-x64 -BuildInstaller -RequireSigning -CertPassword "<password>" -RunVirusTotalNotice

# Build tanpa signing (uji internal)
.\build-windows.ps1 -TargetProfile win10-11-x64 -BuildInstaller
```
