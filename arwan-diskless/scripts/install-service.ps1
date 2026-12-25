# Copyright (c) 2025 Arwan Sihombing. All rights reserved.

param(
    [string]$BinaryPath = "C:\Program Files\ArwanDiskless\Server\arwandiskless-server.exe",
    [string]$ConfigPath = "C:\ProgramData\ArwanDiskless\config.toml",
    [string]$ServiceName = "ArwanDisklessServer"
)

$ErrorActionPreference = "Stop"

if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Error "Script harus dijalankan sebagai Administrator!"
}

$LogDir = "C:\ProgramData\ArwanDiskless\logs"
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$BinArg = "`"$BinaryPath`" --service"
if (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue) {
    Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue
    sc.exe delete $ServiceName | Out-Null
    Start-Sleep -Seconds 1
}

sc.exe create $ServiceName binPath= $BinArg start= auto DisplayName= "Arwan Diskless Server" obj= LocalSystem
sc.exe description $ServiceName "Arwan Diskless Production Server Service (DHCP, TFTP, iPXE HTTP, multi-LUN iSCSI, Cache, API, Anti-Cheat Telemetry)."
sc.exe config $ServiceName depend= Tcpip/Dhcp/LanmanWorkstation
sc.exe failure $ServiceName reset= 86400 actions= restart/5000/restart/5000/restart/5000

# Conditional inbound & outbound firewall rules
New-NetFirewallRule -DisplayName "ArwanDiskless DHCP In" -Direction Inbound -Protocol UDP -LocalPort 67,4011 -Action Allow -ErrorAction SilentlyContinue | Out-Null
New-NetFirewallRule -DisplayName "ArwanDiskless DHCP Out" -Direction Outbound -Protocol UDP -LocalPort 67,4011 -Action Allow -ErrorAction SilentlyContinue | Out-Null
New-NetFirewallRule -DisplayName "ArwanDiskless TFTP In" -Direction Inbound -Protocol UDP -LocalPort 69 -Action Allow -ErrorAction SilentlyContinue | Out-Null
New-NetFirewallRule -DisplayName "ArwanDiskless TFTP Out" -Direction Outbound -Protocol UDP -LocalPort 69 -Action Allow -ErrorAction SilentlyContinue | Out-Null
New-NetFirewallRule -DisplayName "ArwanDiskless iSCSI In" -Direction Inbound -Protocol TCP -LocalPort 3260 -Action Allow -ErrorAction SilentlyContinue | Out-Null
New-NetFirewallRule -DisplayName "ArwanDiskless iSCSI Out" -Direction Outbound -Protocol TCP -LocalPort 3260 -Action Allow -ErrorAction SilentlyContinue | Out-Null
New-NetFirewallRule -DisplayName "ArwanDiskless API Dashboard In" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -ErrorAction SilentlyContinue | Out-Null
New-NetFirewallRule -DisplayName "ArwanDiskless API Dashboard Out" -Direction Outbound -Protocol TCP -LocalPort 8080 -Action Allow -ErrorAction SilentlyContinue | Out-Null

Start-Service -Name $ServiceName
Write-Host "[OK] Service '$ServiceName' terpasang (auto-start, recovery 3x/5s, depend Tcpip/Dhcp/LanmanWorkstation)." -ForegroundColor Green
