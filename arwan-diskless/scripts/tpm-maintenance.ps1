# Copyright (c) 2025 Arwan Sihombing. All rights reserved.
# Jalankan saat first boot Windows 11 diskless untuk anti-cheat (Vanguard/FACEIT)
try {
    $task = Get-ScheduledTask -TaskPath "\Microsoft\Windows\TPM\" -TaskName "Tpm-Maintenance" -ErrorAction Stop
    Start-ScheduledTask -InputObject $task
    Write-Output "TPM-Maintenance berhasil dijalankan."
} catch {
    Write-Warning "TPM-Maintenance task gagal atau tidak tersedia: $_"
    exit 1
}
