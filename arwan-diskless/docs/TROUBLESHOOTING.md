# Arwan Diskless — Troubleshooting Produksi

> Copyright (c) 2025 Arwan Sihombing. All rights reserved.

| Gejala | Penyebab Umum | Solusi |
|---|---|---|
| Client gagal boot setelah iPXE | Driver NIC WinPE belum cocok / belum `Approved` | Cek tab **Driver PnP → Network**, cari HWID di Microsoft Update Catalog, verifikasi WHQL/HVCI, klik **Approve**. |
| Riot Vanguard error TPM / Secure Boot | BIOS fTPM mati, CSM aktif, atau driver non-HVCI | Cek halaman **Anti-Cheat Readiness**, jalankan checklist BIOS, pastikan `Tpm-Maintenance` aktif. |
| Roblox tertutup / error hook billing | Sisa `prohook.dll` di image `C:` | Buka **Golden Image → Mount Image (`M:`)**, hapus file penyebab, lalu **Dismount & Commit**. |
| RAM server mendekati penuh / lambat | Total cache >75% RAM fisik | Gunakan **Auto-Calculate** di Cache Manager dan pastikan **Memory Pressure Watchdog** aktif (`10–15%`). |
| Game tidak terbaca di client | Huruf drive GameDisk berubah | Pastikan konsistensi mapping (`D:` server = `D:` client) di **Disk Type / Setup Wizard**. |
