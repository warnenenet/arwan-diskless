# Copyright (c) 2025 Arwan Sihombing. All rights reserved.

param(
    [string]$ServiceName = "ArwanDisklessServer",
    [switch]$IncludeAgent
)
$ErrorActionPreference = "Stop"

foreach ($svc in @($ServiceName, $(if ($IncludeAgent) { "ArwanDisklessAgent" }))) {
    if (-not $svc) { continue }
    if (Get-Service -Name $svc -ErrorAction SilentlyContinue) {
        Stop-Service -Name $svc -Force -ErrorAction SilentlyContinue
        sc.exe delete $svc
        Write-Host "[OK] Service '$svc' berhasil dihentikan dan dihapus." -ForegroundColor Yellow
    } else {
        Write-Host "Service '$svc' tidak ditemukan." -ForegroundColor DarkGray
    }
}
