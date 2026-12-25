# Arwan Diskless — Installer Guide (`ArwanDiskless-Setup.exe`)

Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## 1. Perbaikan `[Services]` → `sc.exe` di `[Code]`
Inno Setup 6 standar **tidak** mendukung section `[Services]`. Pada versi hardening produksi ini:
- Section `[Services]` telah dihapus sepenuhnya dari `installer/arwan-diskless.iss`.
- Pembuatan, konfigurasi dependensi, auto-start, dan recovery policy Windows Service ditangani oleh `sc.exe` melalui Pascal Script di section `[Code]`.
- `build-windows.ps1` juga menolak build jika ditemukan kembali baris `[Services]` di `.iss`.

## 2. Mode Instalasi Terpisah (Server Side vs Client Side)
| Aspek | Server Side | Client Side |
| :--- | :--- | :--- |
| Binary | `C:\Program Files\ArwanDiskless\Server\arwandiskless-server.exe` | `C:\Program Files\ArwanDiskless\Agent\arwandiskless-agent.exe` & `C:\ArwanImageMaker\arwandiskless-imagemaker.exe` |
| Konfigurasi | `C:\ProgramData\ArwanDiskless\config.toml` | `C:\ProgramData\ArwanDiskless\agent.toml` |
| Log (10 MB × 5) | `C:\ProgramData\ArwanDiskless\logs\server.log` | `C:\ProgramData\ArwanDiskless\logs\agent.log` |
| Windows Service | `ArwanDisklessServer` (`--service`, `start= auto`) | `ArwanDisklessAgent` (`--service`, `start= auto`) |
| Dependency | `Tcpip/Dhcp/LanmanWorkstation` | `Tcpip/Dhcp` |
| Recovery Policy | Restart 3× jeda 5 detik, reset 86400 detik | Restart 3× jeda 5 detik, reset 86400 detik |
| Firewall | Inbound & Outbound UDP 67/4011/69, TCP 3260/8080 | Tidak ada rule server |
| Root CA | Otomatis impor `ArwanDiskless-RootCA.cer` jika ada | Otomatis impor `ArwanDiskless-RootCA.cer` jika ada |

## 3. Uninstall Aman
Saat uninstall, `[UninstallRun]` menjalankan `sc.exe stop` & `sc.exe delete` untuk `ArwanDisklessServer` dan `ArwanDisklessAgent`, serta membersihkan seluruh rule firewall `ArwanDiskless *`.

## 4. Delayed Self-Uninstall Image Maker
Image Maker dipasang terpisah di `C:\ArwanImageMaker\`. Setelah upload VHDX sukses, opsi `--self-uninstall` akan:
1. Meminta konfirmasi pengguna (kecuali dengan flag `--yes`).
2. Menghapus shortcut, registry uninstall key Image Maker, dan `imagemaker.toml` secara sinkron.
3. Menjadwalkan `cmd /C "timeout /t 3 /nobreak >nul & rmdir /s /q \"C:\ArwanImageMaker\""`.
4. **Tidak menyentuh** folder `Agent\`, `agent.toml`, `logs\`, service `ArwanDisklessAgent`, maupun Root CA.
