# Panduan Lengkap Code Signing Certificate Gratis — Arwan Diskless

> Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## Kesimpulan Singkat: Apakah Ada Code Signing Certificate Gratis?

**Jawaban jujur:**
- **Untuk distribusi publik (closed-source / dijual) tanpa peringatan Windows SmartScreen sama sekali:** **TIDAK ADA yang gratis.** Semua Certificate Authority (CA) publik yang diakui Windows mewajibkan verifikasi identitas hukum berbayar.
- **Untuk proyek Open Source publik:** **BISA 100% GRATIS** lewat **SignPath Foundation**.
- **Untuk pemakaian internal warnet / diskless (500 PC client Anda sendiri):** **BISA 100% GRATIS** dengan membuat **Root CA + Code Signing Certificate sendiri (Self-Signed)** lalu memasang file `.cer` ke **Golden Image Windows 11**.

---

## Perbandingan Opsi Code Signing (Update 2026)

| Opsi | Biaya | Open Source / Closed | Dipercaya Windows SmartScreen Publik? | Catatan Penting (Indonesia) |
|---|---|---|---|---|
| **Self-Signed + Internal Root CA** *(disertakan di folder ini)* | **Gratis (Rp 0)** | Bisa **Closed-Source** | **Tidak** di PC asing, **YA** di semua PC client/warnet setelah import Root CA | Cocok langsung untuk sistem diskless (masukkan `.cer` ke Golden Image). |
| **SignPath Foundation** | **Gratis (Rp 0)** | **WAJIB Open-Source** publik | **YA** (Public Trust via Cloud HSM) | Nama publisher tampil sebagai `"SignPath Foundation"`, wajib repo publik (GitHub) aktif & bersih. |
| **Microsoft Defender Submission** (review false-positive) | **Gratis (Rp 0)** | Bisa **Closed-Source** | Mengurangi flag Defender / SmartScreen per versi file | Submit `.exe` ke `microsoft.com/en-us/wdsi/filesubmission` setiap rilis baru (1–2 hari). |
| **Azure Artifact Signing** *(dulu Trusted Signing)* | ~$9.99/bulan | Bisa **Closed-Source** | **YA** (Public Trust) | **Per 2026 Indonesia BELUM didukung** untuk verifikasi identitas *Public Trust* (hanya US, CA, EU, UK, SG, JP, AU, dll.). |
| **Certum Open Source Code Signing** | Berbayar murah (diskon OSS) | **WAJIB Open-Source** | **YA** | Butuh bukti kontribusi open-source + SimplySign / hardware token. |
| **Commercial OV / EV (DigiCert, Sectigo, GlobalSign)** | ~$200–$400+/tahun | Bisa **Closed-Source** | **YA** (langsung dipercaya global) | Wajib jika Arwan Diskless dijual/didistribusikan ke publik umum tanpa instal Root CA manual. |

---

## Cara Menggunakan Versi Gratis yang Sudah Dibuatkan di Folder Ini

### 1. Skenario Warnet / Internal Diskless (Closed-Source, Gratis 100%)
1. **Jalankan di PC Build (PowerShell Administrator):**
   ```powershell
   .\signing\create-self-signed-cert.ps1 -PublisherName "Arwan Sihombing" -ProductLabel "Arwan Diskless" -Password "GantiPasswordKuat123!"
   ```
   Output di `signing\certs\`:
   - `ArwanDiskless-RootCA.cer` — sertifikat publik (AMAN disebar ke semua PC client & dimasukkan ke Golden Image)
   - `ArwanDiskless-CodeSign.pfx` — kunci privat untuk menandatangani `.exe` (**JANGAN disebar ke client / git**)
2. **Build, sign, & kemas installer `ArwanDiskless-Setup.exe`:**
   ```powershell
   .\build-windows.ps1 -TargetProfile win10-11-x64 -CertPath ".\signing\certs\ArwanDiskless-CodeSign.pfx" -CertPassword "GantiPasswordKuat123!" -BuildInstaller
   ```
3. **Pasang Root CA ke PC Client / Master Golden Image (sekali saja):**
   ```powershell
   .\signing\install-root-ca-client.ps1 -RootCertPath ".\signing\certs\ArwanDiskless-RootCA.cer"
   ```
   Setelah ini, semua binary yang ditandatangani (`arwandiskless-server.exe`, `arwandiskless-agent.exe`, `arwandiskless-imagemaker.exe`, dan `ArwanDiskless-Setup.exe`) akan berstatus **Trusted / Verified Publisher** di seluruh PC warnet Anda.

> **Penting tentang Anti-Cheat (Vanguard / FACEIT / EAC) & Driver Kernel:**
> Self-Signed Certificate **HANYA** berlaku untuk aplikasi user-mode (`.exe`, `.dll`, installer). Driver kernel (`.sys`) di Windows 11 dengan Secure Boot & HVCI **tetap wajib** WHQL-signed dari Microsoft, dan iPXE boot shim (`snponly-shim.efi`) tetap harus menggunakan build yang sudah ditandatangani Microsoft UEFI CA.

### 2. Skenario Open-Source Publik Gratis (SignPath Foundation)
Jika Anda bersedia membuka source code Arwan Diskless di GitHub publik:
1. Daftar di `https://signpath.org` (pilih program *Open Source*).
2. Pastikan repo GitHub publik punya README, lisensi open-source (MIT/Apache-2.0), dan build otomatis lewat GitHub Actions (`github-actions-signpath.yml`).
3. Setelah disetujui, GitHub Actions mengirim artifact `.exe` ke SignPath Cloud HSM untuk ditandatangani gratis dengan sertifikat *Public Trust*.

### 3. Mengurangi Deteksi False-Positive Tanpa Sertifikat Berbayar
- Jangan melakukan *packing/obfuscation* (UPX, dll.) pada binary Rust.
- Gunakan installer resmi standar (`installer\arwan-diskless.iss` → `ArwanDiskless-Setup.exe`).
- Pastikan metadata `CompanyName = "Arwan Sihombing"` dan `ProductName = "Arwan Diskless"` tertanam via `build.rs` (`winres`).
- Scan file rilis di VirusTotal dan ajukan review gratis ke Microsoft Defender Security Intelligence (`https://www.microsoft.com/en-us/wdsi/filesubmission`) bila ada flag.
