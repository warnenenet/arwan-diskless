# Arwan Diskless — Unified Cache Manager Guide (RAM + SSD)

> Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## Arsitektur 3 Pool
1. **Image Cache** (`golden.vhdx`): cukup 1–4 GB RAM.
2. **Game Cache (Global All-in-One)**: satu pool gabungan untuk seluruh GameDisk (`D:`, `E:`, ...).
3. **Write-Back RAM Buffer**: per client (default 512 MB), flush asinkron ke SSD writeback.

## Guardrail Keamanan RAM (Wajib)
- **Hard Limit**: Total `Image Cache + Game Cache + Write-Back RAM Pool` **tidak boleh melebihi 70–75% RAM fisik server**.
- **Memory Pressure Watchdog** (`GlobalMemoryStatusEx`): bila RAM bebas OS turun di bawah **10–15%**, cache di-trim otomatis agar Windows, target iSCSI, dan network buffer tidak OOM.

## Tier-2 SSD Cache Global (Opsional)
- Gunakan 1 SSD fisik kosong khusus cache (bukan ImageDisk / GameDisk / Write-Back).
- Format NTFS dengan **allocation unit 32K atau 64K**.
- Sangat efektif untuk game ukuran besar (misal Bodycam) pada server dengan RAM terbatas.
