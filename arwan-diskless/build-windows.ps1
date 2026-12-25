# Copyright (c) 2025 Arwan Sihombing. All rights reserved.
# Production fail-fast Windows build pipeline (v1.0.2 - Native Desktop GUI):
#   version-sync check -> VS 2022/18 vcvars64.bat -> cargo build --release (4 binaries) ->
#   copy to bin\ -> signtool (all 4) -> iscc.exe installer\arwan-diskless.iss ->
#   signtool Setup.exe -> dist\ArwanDiskless-v<ver>-<profile>.zip.
#
# Encoding requirement: Keep this file UTF-8 with BOM and pure ASCII inside strings/regex
# so Windows PowerShell 5.1 parses it cleanly on every system locale.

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

Write-Host "=== Arwan Diskless v1.0.2 -- Native GUI Build & Installer Pipeline ===" -ForegroundColor Cyan
Write-Host "Copyright (c) 2025 Arwan Sihombing. All rights reserved.`n" -ForegroundColor DarkGray

function Assert-Tool {
    param(
        [string]$Name,
        [string[]]$FallbackPaths = @(),
        [string]$InstallHint = ""
    )
    $cmd = Get-Command $Name -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    foreach ($p in $FallbackPaths) {
        if (Test-Path $p) { return $p }
    }
    $hint = if ($InstallHint) { " Install hint: $InstallHint" } else { "" }
    throw "Required tool '$Name' not found. Build aborted (fail-fast).$hint"
}

function Import-VisualStudioEnvironment {
    # Detects Visual Studio Build Tools / Community (including VS 18 Community) via vswhere.exe
    # and imports vcvars64.bat environment variables so rustc finds link.exe, INCLUDE, and LIB.
    $vswhereCandidates = @()
    if (${env:ProgramFiles(x86)}) {
        $vswhereCandidates += Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"
    }
    if ($env:ProgramFiles) {
        $vswhereCandidates += Join-Path $env:ProgramFiles "Microsoft Visual Studio\Installer\vswhere.exe"
    }

    $vswhere = $vswhereCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $vswhere) {
        Write-Warning "vswhere.exe not found. Continuing with default rustc linker lookup."
        return
    }

    $vsPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null | Select-Object -First 1
    if (-not $vsPath) {
        $vsPath = & $vswhere -latest -products * -property installationPath 2>$null | Select-Object -First 1
    }
    if (-not $vsPath) {
        Write-Warning "Visual Studio installation with C++ tools not detected via vswhere.exe. Continuing with default rustc lookup."
        return
    }

    $vcvars = Join-Path $vsPath "VC\Auxiliary\Build\vcvars64.bat"
    if (-not (Test-Path $vcvars)) {
        Write-Warning "vcvars64.bat not found at '$vcvars'. Continuing with default rustc lookup."
        return
    }

    Write-Host "[i] Importing MSVC environment from: $vcvars" -ForegroundColor Gray
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $envLines = cmd.exe /d /s /c "call `"$vcvars`" >nul 2>&1 && set"
        $exitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevEap
    }

    if ($exitCode -ne 0 -or -not $envLines) {
        Write-Warning "Failed to load vcvars64.bat (exit $exitCode). Continuing with default rustc lookup."
        return
    }

    foreach ($line in $envLines) {
        $sep = $line.IndexOf("=")
        if ($sep -gt 0) {
            $key = $line.Substring(0, $sep)
            $val = $line.Substring($sep + 1)
            [System.Environment]::SetEnvironmentVariable($key, $val, "Process")
        }
    }
}

# 1. Fail-fast prerequisite checks
$CargoExe = Assert-Tool -Name "cargo.exe" -FallbackPaths @(
    (Join-Path $env:USERPROFILE ".cargo\bin\cargo.exe")
) -InstallHint "Install Rust via https://rustup.rs and reopen PowerShell."

$IsccExe = $null
$SignToolExe = $null

if ($BuildInstaller) {
    $IsccExe = Assert-Tool -Name "iscc.exe" -FallbackPaths @(
        "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
        "C:\Program Files\Inno Setup 6\ISCC.exe"
    ) -InstallHint "Install Inno Setup 6 (https://jrsoftware.org/isinfo.php) or add ISCC.exe to PATH."
}

$ResolvedCertPath = if ([System.IO.Path]::IsPathRooted($CertPath)) {
    $CertPath
} else {
    Join-Path $PSScriptRoot $CertPath
}
if (-not (Test-Path $ResolvedCertPath) -and $CertPath -eq "signing\ArwanDiskless-CodeSign.pfx") {
    $AltCertPath = Join-Path $PSScriptRoot "signing\certs\ArwanDiskless-CodeSign.pfx"
    if (Test-Path $AltCertPath) {
        $ResolvedCertPath = $AltCertPath
    }
}

if ($RequireSigning -or -not [string]::IsNullOrWhiteSpace($CertPassword)) {
    $SignToolCandidates = @()
    $kitsRoot = "C:\Program Files (x86)\Windows Kits\10\bin"
    if (Test-Path $kitsRoot) {
        $SignToolCandidates = Get-ChildItem -Path $kitsRoot -Directory -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending |
            ForEach-Object { Join-Path $_.FullName "x64\signtool.exe" } |
            Where-Object { Test-Path $_ }
    }
    $SignToolExe = Assert-Tool -Name "signtool.exe" -FallbackPaths $SignToolCandidates -InstallHint "Install Windows 10/11 SDK (Signing Tools for Desktop Apps)."
    if (-not (Test-Path $ResolvedCertPath)) {
        throw "Code signing certificate not found at '$ResolvedCertPath' (expected signing\ArwanDiskless-CodeSign.pfx or signing\certs\ArwanDiskless-CodeSign.pfx). Run signing\create-self-signed-cert.ps1 first or pass -CertPath."
    }
    if ([string]::IsNullOrWhiteSpace($CertPassword)) {
        throw "CertPassword is required when signing is enabled (-RequireSigning)."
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

# 3. Load Visual Studio C++ linker environment (supports VS 2022 & VS 18 Community)
Import-VisualStudioEnvironment

$DistDir = Join-Path $PSScriptRoot "dist"
$BinStageDir = Join-Path $PSScriptRoot "bin"
New-Item -ItemType Directory -Force -Path $DistDir | Out-Null
New-Item -ItemType Directory -Force -Path $BinStageDir | Out-Null

# All 4 native binaries (server dual-mode, agent service, client GUI, image maker GUI)
$Packages = @("arwandiskless-service", "arwandiskless-agent", "arwandiskless-client-gui", "arwandiskless-imagemaker")
$BinNames = @("arwandiskless-server.exe", "arwandiskless-agent.exe", "arwandiskless-client.exe", "arwandiskless-imagemaker.exe")

function Invoke-SignFiles {
    param([string[]]$Files)
    if (-not $SignToolExe) {
        Write-Warning "Skipping Authenticode signing (no -CertPassword / -RequireSigning supplied)."
        return
    }
    foreach ($f in $Files) {
        Write-Host "[+] Signing $f" -ForegroundColor Magenta
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            & $SignToolExe sign /a /fd SHA256 /f $ResolvedCertPath /p $CertPassword /tr $TimestampUrl /td SHA256 $f
            $signExit = $LASTEXITCODE
        } finally {
            $ErrorActionPreference = $prevEap
        }
        if ($signExit -ne 0) {
            throw "signtool.exe failed for $f (exit $signExit)."
        }
    }
}

function Invoke-CargoBuild {
    param([string[]]$CargoArgs, [string]$Triple)
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $output = @()
    try {
        $output = & $CargoExe @CargoArgs 2>&1
        $buildExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevEap
    }

    if ($buildExit -ne 0) {
        Write-Host "`n[ERROR] cargo build failed for $Triple (exit $buildExit). Last 30 lines:" -ForegroundColor Red
        $tail = $output | Select-Object -Last 30
        foreach ($line in $tail) {
            Write-Host "  $line" -ForegroundColor DarkRed
        }
        throw "cargo build failed for $Triple (exit $buildExit)."
    }
}

function Build-Target {
    param([string]$Triple, [bool]$UseNightlyBuildStd)
    Write-Host "[+] Building 4 release binaries for target: $Triple (+crt-static)" -ForegroundColor Yellow
    $PkgArgs = @()
    foreach ($p in $Packages) { $PkgArgs += "-p"; $PkgArgs += $p }

    if ($UseNightlyBuildStd) {
        $cargoArgs = @("+nightly", "build", "--release", "-Z", "build-std=std,panic_abort", "--target", $Triple) + $PkgArgs
        Invoke-CargoBuild -CargoArgs $cargoArgs -Triple $Triple
    } else {
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            & rustup target add $Triple 2>&1 | Out-Null
        } finally {
            $ErrorActionPreference = $prevEap
        }
        $cargoArgs = @("build", "--release", "--target", $Triple) + $PkgArgs
        Invoke-CargoBuild -CargoArgs $cargoArgs -Triple $Triple
    }

    $TargetOut = Join-Path $DistDir $Triple
    New-Item -ItemType Directory -Force -Path $TargetOut | Out-Null
    $StagedBins = @()

    foreach ($bin in $BinNames) {
        $src = Join-Path $PSScriptRoot "target\$Triple\release\$bin"
        if (-not (Test-Path $src)) {
            throw "Expected binary missing: $src"
        }
        $dstTarget = Join-Path $TargetOut $bin
        $dstBin = Join-Path $BinStageDir $bin
        Copy-Item $src $dstTarget -Force
        Copy-Item $src $dstBin -Force
        $StagedBins += $dstBin
    }

    Copy-Item (Join-Path $PSScriptRoot "config.toml") $TargetOut -Force
    Copy-Item (Join-Path $PSScriptRoot "config\agent.toml") $TargetOut -Force

    Invoke-SignFiles -Files $StagedBins
    foreach ($bin in $BinNames) {
        Copy-Item (Join-Path $BinStageDir $bin) (Join-Path $TargetOut $bin) -Force
    }
    Write-Host "    [OK] All 4 binaries staged in $BinStageDir and $TargetOut" -ForegroundColor Green
    return $TargetOut
}

$LastOut = ""
switch ($TargetProfile) {
    "win10-11-x64" { $LastOut = Build-Target -Triple "x86_64-pc-windows-msvc" -UseNightlyBuildStd $false }
    "win10-11-x86" { $LastOut = Build-Target -Triple "i686-pc-windows-msvc" -UseNightlyBuildStd $false }
    "win7-8-x64"   { $LastOut = Build-Target -Triple "x86_64-win7-windows-msvc" -UseNightlyBuildStd $true }
    "win7-8-x86"   { $LastOut = Build-Target -Triple "i686-win7-windows-msvc" -UseNightlyBuildStd $true }
    "all" {
        $LastOut = Build-Target -Triple "x86_64-pc-windows-msvc" -UseNightlyBuildStd $false
        Build-Target -Triple "i686-pc-windows-msvc" -UseNightlyBuildStd $false | Out-Null
    }
}

if ($BuildInstaller) {
    Write-Host "`n[+] Compiling ArwanDiskless-Setup.exe via Inno Setup..." -ForegroundColor Cyan
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $IsccExe "/DBinDir=$BinStageDir" (Join-Path $PSScriptRoot "installer\arwan-diskless.iss")
        $isccExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevEap
    }
    if ($isccExit -ne 0) {
        throw "iscc.exe failed (exit $isccExit)."
    }

    $SetupExe = Join-Path $DistDir "ArwanDiskless-Setup.exe"
    if (-not (Test-Path $SetupExe)) {
        throw "Expected installer missing: $SetupExe"
    }
    Invoke-SignFiles -Files @($SetupExe)

    $ArchiveItems = @(
        $SetupExe,
        $BinStageDir,
        (Join-Path $PSScriptRoot "config.toml"),
        (Join-Path $PSScriptRoot "config\agent.toml"),
        (Join-Path $PSScriptRoot "docs"),
        (Join-Path $PSScriptRoot "installer"),
        (Join-Path $PSScriptRoot "assets"),
        (Join-Path $PSScriptRoot "signing\install-root-ca-client.ps1")
    )
    $CertsDir = Join-Path $PSScriptRoot "signing\certs"
    if (Test-Path $CertsDir) {
        $ArchiveItems += $CertsDir
    }
    if (Test-Path $ResolvedCertPath) {
        $ArchiveItems += $ResolvedCertPath
    }

    $ZipOut = Join-Path $DistDir "ArwanDiskless-v$VerCargo-$TargetProfile.zip"
    if (Test-Path $ZipOut) { Remove-Item $ZipOut -Force }
    Compress-Archive -Path ($ArchiveItems | Select-Object -Unique) -DestinationPath $ZipOut -Force
    Write-Host "[OK] Release archive created: $ZipOut" -ForegroundColor Green
}

if ($RunVirusTotalNotice) {
    Write-Host "`n[i] Optional: Upload ArwanDiskless-Setup.exe to https://www.virustotal.com to verify 0 false-positives." -ForegroundColor DarkGray
}
Write-Host "`n[OK] Clean build v$VerCargo complete (4 native GUI/service binaries, no injection, no obfuscation)." -ForegroundColor Green
