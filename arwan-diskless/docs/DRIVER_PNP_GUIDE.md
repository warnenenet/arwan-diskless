# Arwan Diskless — Driver PnP Manager & WHQL/HVCI Approval

> Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## Pemisahan Kategori Driver
1. **Network PnP (WinPE Stage)** — wajib cocok sebelum iSCSI connect (`drvload`).
2. **Graphics PnP (Windows Stage)** — GPU NVIDIA / AMD / Intel.
3. **System / Chipset / HID PnP (Windows Stage)**.

## Sumber Resmi: Microsoft Update Catalog
- Pencarian berdasarkan Hardware ID (`PCI\VEN_xxxx&DEV_xxxx&SUBSYS_...`) mengarah ke `https://www.catalog.update.microsoft.com`.
- Setelah `.cab` diunduh dan diekstrak (`.inf`, `.sys`, `.cat`), verifikasi tanda tangan via `WinVerifyTrust` dan kompatibilitas HVCI.
- **Admin Approval wajib**: driver baru berstatus `Pending Approval` sampai admin menekan **Approve** (hanya aktif jika `WHQL Signed` & `HVCI Compatible` terpenuhi).
