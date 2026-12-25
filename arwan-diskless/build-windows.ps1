# Copyright (c) 2025 Arwan Sihombing. All rights reserved.
# Production fail-fast Windows build pipeline:
#   version-sync check -> cargo build --release -> copy to bin\ -> signtool ->
#   iscc.exe installer\arwan-diskless.iss -> signtool Setup.exe -> release zip.

param(
    [ValidateSet("win10-11-x64", "win10-11-x86", "win7-8-x64", "win7-8-x86", "all")]
    [string]$TargetProfile = "win10-11-x64",
    [string]$CertPath = "signing\ArwanDiskless-CodeSign.pfx",
    [string]$CertPassword = "",
    [string]$TimestampUrl = "http://timestamp.digicert.com",
    [switch]$BuildInstaller,
    [switch]$RequireSigning,
    [switch]$RunVirusTotalNotice
)

$ErrorActionPreference = "Stop"

Write-Host "=== Arwan Diskless — Production Build & Installer Pipeline ===" -ForegroundColor Cyan
Write-Host "Copyright (c) 2025 Arwan Sihombing. All rights reserved.`n" -ForegroundColor DarkGray

function Assert-Tool([string]$Name, [string[]]$FallbackPaths = @()) {
    $cmd = Get-Command $Name -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    foreach ($p in $FallbackPaths) {
        if (Test-Path $p) { return $p }
    }
    throw "Required tool '$Name' not found. Build aborted (fail-fast)."
}

# 1. Fail-fast prerequisite checks
$CargoExe = Assert-Tool "cargo.exe"
$IsccExe = $null
$SignToolExe = $null

if ($BuildInstaller) {
    $IsccExe = Assert-Tool "iscc.exe" @(
        "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
        "C:\Program Files\Inno Setup 6\ISCC.exe"
    )
}

$ResolvedCertPath = if ([System.IO.Path]::IsPathRooted($CertPath)) {
    $CertPath
} else {
    Join-Path $PSScriptRoot $CertPath
}

if ($RequireSigning -or -not [string]::IsNullOrWhiteSpace($CertPassword)) {
    $SignToolExe = Assert-Tool "signtool.exe" @(
        "C:\Program Files (x86)\Windows Kits\10\bin\10.0.22621.0\x64\signtool.exe",
        "C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64\signtool.exe"
    )
    if (-not (Test-Path $ResolvedCertPath)) {
        throw "Code signing certificate not found at '$ResolvedCertPath'. Build aborted (fail-fast)."
    }
    if ([string]::IsNullOrWhiteSpace($CertPassword)) {
        throw "CertPassword is required when signing is enabled."
    }
}

# 2. Enforce strict version synchronization across Cargo.toml, config.toml, agent.toml, and .iss
$CargoToml = Get-Content (Join-Path $PSScriptRoot "Cargo.toml") -Raw
$ServerToml = Get-Content (Join-Path $PSScriptRoot "config.toml") -Raw
$AgentToml = Get-Content (Join-Path $PSScriptRoot "config\agent.toml") -Raw
$IssFile = Get-Content (Join-Path $PSScriptRoot "installer\arwan-diskless.iss") -Raw

$VerCargo = ([regex]::Match($CargoToml, '(?ms)\[workspace\.package\].*?^version\s*=\s*"([^"]+)"')).Groups[1].Value
$VerServer = ([regex]::Match($ServerToml, '(?ms)\[branding\].*?^version\s*=\s*"([^"]+)"')).Groups[1].Value
$VerAgent = ([regex]::Match($AgentToml, '(?ms)\[branding\].*?^version\s*=\s*"([^"]+)"')).Groups[1].Value
$VerIss = ([regex]::Match($IssFile, '#define\s+MyAppVersion\s+"([^"]+)"')).Groups[1].Value

Write-Host "[i] Version sync check: Cargo=$VerCargo | config.toml=$VerServer | agent.toml=$VerAgent | .iss=$VerIss" -ForegroundColor Gray
if (-not ($VerCargo -and $VerCargo -eq $VerServer -and $VerCargo -eq $VerAgent -and $VerCargo -eq $VerIss)) {
    throw "Version mismatch detected! Sync Cargo.toml, config.toml, config/agent.toml, and installer/arwan-diskless.iss before building."
}
if ($IssFile -match '(?m)^\[Services\]') {
    throw "Invalid [Services] section detected in installer/arwan-diskless.iss! Use sc.exe inside [Code]."
}

$DistDir = Join-Path $PSScriptRoot "dist"
$BinStageDir = Join-Path $PSScriptRoot "bin"
New-Item -ItemType Directory -Force -Path $DistDir | Out-Null
New-Item -ItemType Directory -Force -Path $BinStageDir | Out-Null

$Packages = @("arwandiskless-service", "arwandiskless-agent", "arwandiskless-imagemaker")
$BinNames = @("arwandiskless-server.exe", "arwandiskless-agent.exe", "arwandiskless-imagemaker.exe")

function Invoke-SignFiles([string[]]$Files) {
    if (-not $SignToolExe) {
        Write-Warning "Skipping Authenticode signing (no -CertPassword/-RequireSigning supplied)."
        return
    }
    foreach ($f in $Files) {
        Write-Host "[+] Signing $f" -ForegroundColor Magenta
        & $SignToolExe sign /f $ResolvedCertPath /p $CertPassword /fd SHA256 /tr $TimestampUrl /td SHA256 $f
        if ($LASTEXITCODE -ne 0) { throw "signtool.exe failed for $f (exit $LASTEXITCODE)." }
    }
}

function Build-Target([string]$Triple, [bool]$UseNightlyBuildStd) {
    Write-Host "[+] Building release binaries for target: $Triple (+crt-static)" -ForegroundColor Yellow
    $PkgArgs = @()
    foreach ($p in $Packages) { $PkgArgs += "-p"; $PkgArgs += $p }

    if ($UseNightlyBuildStd) {
        & $CargoExe +nightly build --release -Z build-std=std,panic_abort --target $Triple @PkgArgs
    } else {
        rustup target add $Triple | Out-Null
        & $CargoExe build --release --target $Triple @PkgArgs
    }
    if ($LASTEXITCODE -ne 0) { throw "cargo build failed for $Triple (exit $LASTEXITCODE)." }

    $TargetOut = Join-Path $DistDir $Triple
    New-Item -ItemType Directory -Force -Path $TargetOut | Out-Null
    $StagedBins = @()

    foreach ($bin in $BinNames) {
        $src = Join-Path $PSScriptRoot "target\$Triple\release\$bin"
        if (-not (Test-Path $src)) { throw "Expected binary missing: $src" }
        $dstTarget = Join-Path $TargetOut $bin
        $dstBin = Join-Path $BinStageDir $bin
        Copy-Item $src $dstTarget -Force
        Copy-Item $src $dstBin -Force
        $StagedBins += $dstBin
    }

    Copy-Item (Join-Path $PSScriptRoot "config.toml") $TargetOut -Force
    Copy-Item (Join-Path $PSScriptRoot "config\agent.toml") $TargetOut -Force

    Invoke-SignFiles $StagedBins
    # Copy signed binaries back into target output dir
    foreach ($bin in $BinNames) {
        Copy-Item (Join-Path $BinStageDir $bin) (Join-Path $TargetOut $bin) -Force
    }
    Write-Host "    [OK] Staged & ready in $BinStageDir and $TargetOut" -ForegroundColor Green
    return $TargetOut
}

$LastOut = ""
switch ($TargetProfile) {
    "win10-11-x64" { $LastOut = Build-Target "x86_64-pc-windows-msvc" $false }
    "win10-11-x86" { $LastOut = Build-Target "i686-pc-windows-msvc" $false }
    "win7-8-x64"   { $LastOut = Build-Target "x86_64-win7-windows-msvc" $true }
    "win7-8-x86"   { $LastOut = Build-Target "i686-win7-windows-msvc" $true }
    "all" {
        $LastOut = Build-Target "x86_64-pc-windows-msvc" $false
        Build-Target "i686-pc-windows-msvc" $false | Out-Null
    }
}

if ($BuildInstaller) {
    Write-Host "`n[+] Compiling ArwanDiskless-Setup.exe via Inno Setup..." -ForegroundColor Cyan
    & $IsccExe "/DBinDir=$BinStageDir" (Join-Path $PSScriptRoot "installer\arwan-diskless.iss")
    if ($LASTEXITCODE -ne 0) { throw "iscc.exe failed (exit $LASTEXITCODE)." }

    $SetupExe = Join-Path $DistDir "ArwanDiskless-Setup.exe"
    if (-not (Test-Path $SetupExe)) { throw "Expected installer missing: $SetupExe" }
    Invoke-SignFiles @($SetupExe)

    $ZipOut = Join-Path $DistDir "ArwanDiskless-$VerCargo-Release.zip"
    if (Test-Path $ZipOut) { Remove-Item $ZipOut -Force }
    Compress-Archive -Path @($SetupExe, (Join-Path $PSScriptRoot "config.toml"), (Join-Path $PSScriptRoot "config\agent.toml"), (Join-Path $PSScriptRoot "docs")) -DestinationPath $ZipOut -Force
    Write-Host "[OK] Release archive created: $ZipOut" -ForegroundColor Green
}

if ($RunVirusTotalNotice) {
    Write-Host "`n[i] Opsional: Upload ArwanDiskless-Setup.exe ke https://www.virustotal.com untuk verifikasi 0 false-positive." -ForegroundColor DarkGray
}
Write-Host "`n[OK] Clean build complete (no injection, no obfuscation, no packing)." -ForegroundColor Green
