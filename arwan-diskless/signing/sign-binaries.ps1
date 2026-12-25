# Copyright (c) 2025 Arwan Sihombing. All rights reserved.
# Menandatangani file .exe / .dll menggunakan signtool.exe (mendukung PFX gratis self-signed
# maupun sertifikat OV/EV berbayar di masa depan tanpa mengubah script).

param(
    [Parameter(Mandatory = $true)]
    [string]$CertPath,
    [Parameter(Mandatory = $true)]
    [string]$CertPassword,
    [Parameter(Mandatory = $true)]
    [string[]]$Files,
    [string]$TimestampUrl = "http://timestamp.digicert.com",
    [string]$Description = "Arwan Diskless - Full Diskless Gaming System"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $CertPath)) {
    Write-Error "File sertifikat tidak ditemukan: $CertPath"
}

function Find-SignTool {
    $cmd = Get-Command signtool.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }

    $kits = Get-ChildItem "C:\Program Files (x86)\Windows Kits\10\bin" -Recurse -Filter "signtool.exe" -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -match "\\x64\\signtool\.exe$" } |
        Sort-Object FullName -Descending |
        Select-Object -First 1

    if ($kits) { return $kits.FullName }
    throw "signtool.exe tidak ditemukan. Pasang Windows 10/11 SDK atau tambahkan signtool.exe ke PATH."
}

$SignTool = Find-SignTool
Write-Host "[+] Menggunakan signtool: $SignTool" -ForegroundColor Cyan

foreach ($file in $Files) {
    if (-not (Test-Path $file)) {
        Write-Warning "Lewati (file tidak ditemukan): $file"
        continue
    }
    Write-Host "[+] Signing: $file" -ForegroundColor Yellow
    & $SignTool sign `
        /f $CertPath `
        /p $CertPassword `
        /fd SHA256 `
        /td SHA256 `
        /tr $TimestampUrl `
        /d $Description `
        $file

    if ($LASTEXITCODE -ne 0) {
        Write-Warning "Timestamp gagal, mencoba ulang tanpa timestamp (khusus offline LAN)..."
        & $SignTool sign /f $CertPath /p $CertPassword /fd SHA256 /d $Description $file
        if ($LASTEXITCODE -ne 0) {
            throw "Gagal menandatangani file: $file"
        }
    }

    & $SignTool verify /pa /all $file 2>$null
    Write-Host "    [OK] Signed: $file (Hash SHA-256 + signature tertanam)" -ForegroundColor Green
}
