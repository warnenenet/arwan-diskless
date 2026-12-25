# Copyright (c) 2025 Arwan Sihombing. All rights reserved.
# Membuat Internal Root CA + Code Signing Certificate GRATIS (Self-Signed RSA 4096 / SHA-256)
# Cocok untuk internal LAN/Warnet diskless (masukkan RootCA.cer ke Golden Image Windows 11).

param(
    [string]$PublisherName = "Arwan Sihombing",
    [string]$ProductLabel = "Arwan Diskless",
    [Parameter(Mandatory = $true)]
    [string]$Password,
    [int]$ValidYears = 5,
    [string]$OutDir = ""
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($OutDir)) {
    $OutDir = Join-Path $PSScriptRoot "certs"
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$SecurePwd = ConvertTo-SecureString -String $Password -Force -AsPlainText
$NotAfter = (Get-Date).AddYears($ValidYears)

Write-Host "=== Membuat Free Internal Root CA & Code Signing Certificate ===" -ForegroundColor Cyan

# 1. Buat Internal Root CA
$RootSubject = "CN=$ProductLabel Root CA, O=$PublisherName"
$RootCert = New-SelfSignedCertificate `
    -Type Custom `
    -Subject $RootSubject `
    -KeyUsage CertSign, CRLSign, DigitalSignature `
    -KeyExportPolicy Exportable `
    -KeyAlgorithm RSA `
    -KeyLength 4096 `
    -HashAlgorithm SHA256 `
    -TextExtension @("2.5.29.19={critical}{text}CA=true&pathlength=0") `
    -NotAfter $NotAfter `
    -CertStoreLocation "Cert:\CurrentUser\My"

$RootCerPath = Join-Path $OutDir "ArwanDiskless-RootCA.cer"
Export-Certificate -Cert $RootCert -FilePath $RootCerPath -Force | Out-Null
Write-Host "[OK] Public Root CA: $RootCerPath" -ForegroundColor Green

# 2. Buat Code Signing Certificate yang ditandatangani oleh Root CA di atas
$CodeSubject = "CN=$PublisherName, O=$ProductLabel"
$CodeCert = New-SelfSignedCertificate `
    -Type CodeSigningCert `
    -Subject $CodeSubject `
    -Signer $RootCert `
    -KeyUsage DigitalSignature `
    -KeyExportPolicy Exportable `
    -KeyAlgorithm RSA `
    -KeyLength 4096 `
    -HashAlgorithm SHA256 `
    -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3") `
    -NotAfter $NotAfter `
    -CertStoreLocation "Cert:\CurrentUser\My"

$CodePfxPath = Join-Path $OutDir "ArwanDiskless-CodeSign.pfx"
$CodeCerPath = Join-Path $OutDir "ArwanDiskless-CodeSign.cer"
Export-PfxCertificate -Cert $CodeCert -FilePath $CodePfxPath -Password $SecurePwd -Force | Out-Null
Export-Certificate -Cert $CodeCert -FilePath $CodeCerPath -Force | Out-Null

# Bersihkan private key dari store user agar aman jika tidak diperlukan di store
Remove-Item -Path $RootCert.PSPath -Force -ErrorAction SilentlyContinue
Remove-Item -Path $CodeCert.PSPath -Force -ErrorAction SilentlyContinue

Write-Host "[OK] Private Signing PFX : $CodePfxPath (RAHASIA - jangan di-commit ke git!)" -ForegroundColor Yellow
Write-Host "[OK] Public Signing CER  : $CodeCerPath" -ForegroundColor Green
Write-Host "`nLangkah berikutnya:" -ForegroundColor Cyan
Write-Host "1) Sign .exe   : .\signing\sign-binaries.ps1 -CertPath `"$CodePfxPath`" -CertPassword `"<password>`" -Files @(`"dist\x86_64-pc-windows-msvc\arwandiskless-server.exe`", `"dist\x86_64-pc-windows-msvc\arwandiskless-agent.exe`", `"dist\x86_64-pc-windows-msvc\arwandiskless-imagemaker.exe`")"
Write-Host "2) Trust client: .\signing\install-root-ca-client.ps1 -RootCertPath `"$RootCerPath`""
