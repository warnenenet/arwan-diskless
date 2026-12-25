# Arwan Diskless — Troubleshooting Produksi (v1.0.2)

> Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## 1. Masalah Runtime, GUI & Named Pipe
| Gejala | Penyebab Umum | Solusi |
|---|---|---|
| GUI `Arwan Diskless Server` tampil `IPC: Pipe Offline` | Service `ArwanDisklessServer` belum berjalan | Klik tombol **Start** di bar atas GUI (atau jalankan `sc start ArwanDisklessServer` sebagai Administrator). |
| Shortcut Desktop tidak terlihat | Instalasi dijalankan mode Client (mencari shortcut Server) atau sebaliknya | Pastikan mode instalasi saat wizard (`Server Side` membuat `Arwan Diskless Server`; `Client Side` membuat `Arwan Image Maker` + `Arwan Diskless Client`). |
| Client gagal boot setelah iPXE | Driver NIC WinPE belum cocok / belum `Approved` | Verifikasi WHQL/HVCI dan klik **Approve** di tab **Drivers → Network**. |
| Riot Vanguard error TPM / Secure Boot | BIOS fTPM mati, CSM aktif, atau driver non-HVCI | Buka `Arwan Diskless Client` atau tab **Anti-Cheat Readiness** di Server GUI untuk cek status TPM 2.0, Secure Boot, VBS, HVCI, dan IOMMU. |
| RAM server mendekati penuh / lambat | Total cache >75% RAM fisik | Sesuaikan di tab **Cache** hingga bar tetap hijau (<=75%). |

## 2. Build Errors (Windows PowerShell & Rust)
| Error | Penyebab Umum | Solusi |
|---|---|---|
| `The ampersand (&) character is not allowed` / `Missing type name after '['` | File `.ps1` disimpan UTF-8 tanpa BOM | Di v1.0.2 semua 7 file `.ps1` sudah UTF-8 BOM (`EF BB BF`) + pure ASCII. Jika disunting manual, simpan ulang sebagai **UTF-8 with BOM**. |
| `linker 'link.exe' not found` / VS 18 Community tidak terdeteksi | `vcvars64.bat` belum dimuat | Pastikan workload **Desktop development with C++** terpasang. `build-windows.ps1` otomatis mengimpor `vcvars64.bat` via `vswhere.exe`. |
| `no method named 'is_ok' found for struct GuardrailEvaluation` | Source lama v1.0.0 | Sudah diperbaiki sejak v1.0.1 (`GuardrailEvaluation::is_ok(&self)`). |
| `Required tool 'iscc.exe' not found` | Inno Setup 6 belum terpasang | Pasang Inno Setup 6 di `C:\Program Files (x86)\Inno Setup 6\`. |
| `Required tool 'signtool.exe' not found` | Windows 10/11 SDK belum terpasang | Pasang **Windows SDK (Signing Tools for Desktop Apps)**. |
| `Code signing certificate not found` | File `.pfx` belum dibuat | Jalankan `.\signing\create-self-signed-cert.ps1` atau pass `-CertPath`. |
