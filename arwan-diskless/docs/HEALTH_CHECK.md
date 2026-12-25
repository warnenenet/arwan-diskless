# Arwan Diskless — Health Check Endpoint (`GET /api/health`)

Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## 1. Endpoint
`GET http://<server-ip>:8080/api/health`

Endpoint ini ringan dan terbuka untuk monitoring lokal/internal (dashboard, watchdog PowerShell, uptime probe).

## 2. Contoh Respon JSON
```json
{
  "status": "ok",
  "brand": "Arwan Diskless",
  "version": "1.0.0",
  "uptime_sec": 12345,
  "services": {
    "dhcp": "running",
    "tftp": "running",
    "ipxe_http": "running",
    "iscsi": "running",
    "cache": "running",
    "anticheat_telemetry": "running",
    "load_balancer": "disabled"
  },
  "memory": {
    "total_mb": 131072,
    "free_mb": 65536,
    "cache_allocated_mb": 40960,
    "guardrail_ok": true
  },
  "storage": {
    "image_disk": "online",
    "game_disks": ["online", "online"],
    "writeback_disk": "online",
    "gamesave_disk": "online"
  }
}
```

## 3. Arti Status
- `ok`: Semua layanan inti aktif, guardrail RAM ≤ 75% terpenuhi, dan seluruh disk online.
- `degraded`: Guardrail RAM terlampaui atau salah satu layanan non-kritis sedang tidak optimal (HTTP 200 dengan peringatan di dashboard).
- `error`: Disk image utama tidak ditemukan / tidak dapat diakses (HTTP 503).

## 4. Contoh Cek Cepat dari PowerShell
```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:8080/api/health" | ConvertTo-Json -Depth 4
```
