# Arwan Diskless — Troubleshooting Produksi (v1.0.1)

> Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## 1. Masalah Runtime & Client
| Gejala | Penyebab Umum | Solusi |
|---|---|---|
| Client gagal boot setelah iPXE | Driver NIC WinPE belum cocok / belum `Approved` | Cek tab **Driver PnP → Network**, cari HWID di Microsoft Update Catalog, verifikasi WHQL/HVCI, klik **Approve**. |
| Riot Vanguard error TPM / Secure Boot | BIOS fTPM mati, CSM aktif, atau driver non-HVCI | Cek halaman **Anti-Cheat Readiness**, jalankan checklist BIOS, pastikan `Tpm-Maintenance` aktif. |
| Roblox tertutup / error hook billing | Sisa `prohook.dll` di image `C:` | Buka **Golden Image → Mount Image (`M:`)**, hapus file penyebab, lalu **Dismount & Commit**. |
| RAM server mendekati penuh / lambat | Total cache >75% RAM fisik | Gunakan **Auto-Calculate** di Cache Manager dan pastikan **Memory Pressure Watchdog** aktif (`10–15%`). |
| Game tidak terbaca di client | Huruf drive GameDisk berubah | Pastikan konsistensi mapping (`D:` server = `D:` client) di **Disk Type / Setup Wizard**. |

## 2. Build Errors (Windows PowerShell & Rust)
| Error | Penyebab Umum | Solusi |
|---|---|---|
| `The ampersand (&) character is not allowed` / `Missing type name after '['` / `Unexpected token 'crt-static'` | File `.ps1` disimpan UTF-8 tanpa BOM sehingga Windows PowerShell 5.1 salah membaca karakter non-ASCII (`—`, kutip melengkung) | Di v1.0.1 semua 7 file `.ps1` sudah UTF-8 dengan BOM (`EF BB BF`) dan pure ASCII. Jika diedit ulang, simpan dengan **UTF-8 with BOM**. |
| `linker 'link.exe' not found` atau Visual Studio 18 Community tidak dikenali `rustc` | Environment `vcvars64.bat` belum dimuat ke sesi PowerShell | Pastikan workload **Desktop development with C++** terpasang. `build-windows.ps1` v1.0.1 otomatis memanggil `vswhere.exe` dan mengimpor `vcvars64.bat` sebelum `cargo build`. |
| `no method named 'is_ok' found for struct GuardrailEvaluation` | Versi lama (`v1.0.0`) memanggil `.is_ok()` pada struct hasil guardrail | Sudah diperbaiki di **v1.0.1** dengan `GuardrailEvaluation::is_ok(&self) -> bool` di `crates/arwandiskless-cache/src/lib.rs`. |
| `Required tool 'iscc.exe' not found` | Inno Setup 6 belum terpasang atau belum di `PATH` | Pasang Inno Setup 6 dari `https://jrsoftware.org/isinfo.php` di `C:\Program Files (x86)\Inno Setup 6\`. |
| `Required tool 'signtool.exe' not found` | Windows 10/11 SDK belum terpasang | Pasang **Windows SDK (Signing Tools for Desktop Apps)** agar `signtool.exe` tersedia di `Windows Kits\10\bin\...\x64\`. |
| `Code signing certificate not found` | File `ArwanDiskless-CodeSign.pfx` belum dibuat | Jalankan `.\signing\create-self-signed-cert.ps1` atau arahkan parameter `-CertPath` ke lokasi file `.pfx` Anda (`signing\ArwanDiskless-CodeSign.pfx` atau `signing\certs\ArwanDiskless-CodeSign.pfx`). |
