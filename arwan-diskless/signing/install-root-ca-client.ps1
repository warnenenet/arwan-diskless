# Copyright (c) 2025 Arwan Sihombing. All rights reserved.
# Memasang Public Root CA Arwan Diskless ke Windows client / Master Golden Image
# agar binary self-signed dipercaya 100% tanpa peringatan "Unknown publisher" di seluruh PC warnet / LAN.

param(
    [Parameter(Mandatory = $true)]
    [string]$RootCertPath
)

$ErrorActionPreference = "Stop"

if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Error "Script harus dijalankan sebagai Administrator!"
}

if (-not (Test-Path $RootCertPath)) {
    Write-Error "File Root CA (.cer) tidak ditemukan: $RootCertPath"
}

Write-Host "[+] Memasang Arwan Diskless Root CA ke LocalMachine\Root dan TrustedPublisher..." -ForegroundColor Cyan
Import-Certificate -FilePath $RootCertPath -CertStoreLocation "Cert:\LocalMachine\Root" | Out-Null
Import-Certificate -FilePath $RootCertPath -CertStoreLocation "Cert:\LocalMachine\TrustedPublisher" | Out-Null
Write-Host "[OK] Selesai! Semua .exe Arwan Diskless yang ditandatangani dengan CA ini kini dipercaya di PC ini." -ForegroundColor Green
