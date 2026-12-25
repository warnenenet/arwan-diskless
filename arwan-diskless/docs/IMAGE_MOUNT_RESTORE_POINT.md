# Arwan Diskless — Server-Side Mount Image & Restore Point Merge

> Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## Mount Image `C:` dari Server
Gunakan fitur **Mount Image** untuk me-mount `golden.vhdx` atau Restore Point terpilih ke huruf drive di server (misal `M:`):
- Cocok untuk perbaikan cepat tanpa boot client Super User (misal menghapus `prohook.dll` dari billing lama yang menghalangi Roblox atau mengedit file sistem).
- **Mode Mount**:
  - `Read-Only` — aman kapan saja walau client sedang aktif.
  - `Read-Write` — otomatis **diblokir** bila ada client aktif memakai image tersebut (safety lock).
  - `Differencing RW (.avhdx)` — alternatif aman agar image aktif tidak korup.

## Restore Point Management
- Tabel menampilkan `ID`, `Creation Time`, `State (Base / Available / Current)`, dan `Comment` (`Default`, `billing`, `patch game`, `ROBX`).
- Aksi tersedia: **Apply to Client**, **Modify Comment**, **Merge Restore Points** (gabungkan rantai differencing VHDX menjadi satu image utuh via `MergeVirtualDisk`), **Rollback**, dan **Delete**.
