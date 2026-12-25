# Arwan Diskless — Anti-Cheat Readiness & Windows 11 Security

> Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## Prinsip Bersih & Legal
- Agent **murni read-only telemetry**: hanya membaca status TPM 2.0, Secure Boot, VBS, HVCI, IOMMU, boot type, driver non-HVCI, dan lokasi instalasi game.
- **Tidak ada** DLL injection, `WriteProcessMemory`, `CreateRemoteThread`, kernel hooking, maupun obfuscation/packing.
- Semua binary ditandatangani dengan Root CA internal (`signing/`) dan dipasang ke Golden Image `LocalMachine\Root` + `TrustedPublisher`.

## Checklist BIOS/UEFI Client
1. **CSM / Legacy Boot**: Disabled (Pure UEFI).
2. **TPM 2.0 (fTPM / PTT)**: Enabled (physical TPM wajib untuk Riot Vanguard).
3. **Secure Boot**: Enabled + Microsoft 3rd-party UEFI CA.
4. **IOMMU (Intel VT-d / AMD-Vi)**: Enabled.
5. **Fast Boot / Network Stack**: Enabled (IPv4 PXE On, IPv6 PXE Off).

## TPM Maintenance
Jalankan `scripts\tpm-maintenance.ps1` di Golden Image agar scheduled task `Tpm-Maintenance` aktif dan status `Get-Tpm` selalu `TpmReady: True`.
