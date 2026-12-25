# Arwan Diskless — Installer Guide (`ArwanDiskless-Setup.exe`, v1.0.2)

Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## 1. Perbaikan v1.0.2 — Native Desktop GUI & Shortcut Jelas
- Tidak ada lagi shortcut browser atau URL `http://localhost:8080`.
- Seluruh shortcut Desktop dan Start Menu langsung membuka aplikasi `.exe` native GUI dengan icon `assets\arwandiskless.ico`.
- Komunikasi GUI ke service menggunakan **Windows Named Pipe** (`\\.\pipe\arwandiskless-server`), bukan HTTP localhost.
- Section `[Services]` tetap dihapus sepenuhnya; pembuatan/konfigurasi service memakai `sc.exe` di `[Code]`.

## 2. Mode Instalasi Terpisah (Server Side vs Client Side)
| Aspek | Server Side | Client Side |
| :--- | :--- | :--- |
| Binary | `C:\Program Files\ArwanDiskless\Server\arwandiskless-server.exe` (dual-mode: `--service` & GUI) | `C:\Program Files\ArwanDiskless\Agent\arwandiskless-agent.exe`, `arwandiskless-client.exe`, & `C:\ArwanImageMaker\arwandiskless-imagemaker.exe` |
| Desktop Shortcut | `Arwan Diskless Server` | `Arwan Image Maker` & `Arwan Diskless Client` |
| Start Menu (`Arwan Diskless`) | `Arwan Diskless Server`, `Arwan Diskless Dashboard`, `Arwan Diskless Uninstall` | `Arwan Image Maker`, `Arwan Diskless Client`, `Arwan Diskless Uninstall` |
| Auto-Launch (opsional) | Centang `Launch Arwan Diskless Server` di akhir install | Centang `Launch Arwan Image Maker` di akhir install |
| Konfigurasi | `C:\ProgramData\ArwanDiskless\config.toml` | `C:\ProgramData\ArwanDiskless\agent.toml` |
| Windows Service | `ArwanDisklessServer` (`--service`, `start= auto`, recovery 3×5s, `Tcpip/Dhcp/LanmanWorkstation`) | `ArwanDisklessAgent` (`--service`, `start= auto`, recovery 3×5s, `Tcpip/Dhcp`) |
| Root CA | Otomatis impor `ArwanDiskless-RootCA.cer` jika tersedia | Otomatis impor `ArwanDiskless-RootCA.cer` jika tersedia |

## 3. Uninstall Aman
Saat uninstall:
- Menghentikan dan menghapus service `ArwanDisklessServer` / `ArwanDisklessAgent` serta rule firewall.
- Menghapus `C:\Program Files\ArwanDiskless\`, `C:\ArwanImageMaker\`, dan seluruh shortcut Desktop/Start Menu.
- Menanyakan ke pengguna apakah konfigurasi & log di `C:\ProgramData\ArwanDiskless\` ikut dihapus.
- **Root CA tidak pernah dihapus** agar binary lain tetap dipercaya.

## 4. Delayed Self-Uninstall Image Maker
Image Maker dipasang terpisah di `C:\ArwanImageMaker\`. Setelah upload VHDX sukses (melalui GUI maupun `--self-uninstall --yes`):
1. Menghapus shortcut Desktop/Start Menu Image Maker, registry uninstall key, dan `imagemaker.toml`.
2. Menjadwalkan `cmd /C "timeout /t 3 /nobreak >nul & rmdir /s /q \"C:\ArwanImageMaker\""`.
3. **Tidak menyentuh** `Agent\`, `arwandiskless-client.exe`, `agent.toml`, `logs\`, service `ArwanDisklessAgent`, maupun Root CA.
