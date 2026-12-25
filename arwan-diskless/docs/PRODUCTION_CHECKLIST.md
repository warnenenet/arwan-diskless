# Arwan Diskless — Production Checklist

Copyright (c) 2025 Arwan Sihombing. All rights reserved.

Checklist wajib sebelum rollout 5 → 500 client Windows 11:

- [ ] **Installer Server Side**: Service `ArwanDisklessServer` terbuat, `start= auto`, recovery 3×5 detik (`reset= 86400`), dependency `Tcpip/Dhcp/LanmanWorkstation`, firewall inbound/outbound aktif (UDP 67/4011/69, TCP 3260/8080), dashboard dapat diakses, `GET /api/health` mengembalikan `status: "ok"`.
- [ ] **Installer Client Side**: Service `ArwanDisklessAgent` terbuat, `start= auto`, dependency `Tcpip/Dhcp`, Image Maker ada di `C:\ArwanImageMaker\`, tidak ada service server terpasang.
- [ ] **Reboot Server**: Setelah restart server, `ArwanDisklessServer` otomatis kembali berjalan dan `/api/health` kembali `ok`.
- [ ] **Simulasi Crash Service**: Hentikan paksa proses `arwandiskless-server.exe` / `arwandiskless-agent.exe`; verifikasi Windows SCM menghidupkannya kembali dalam ~5 detik.
- [ ] **Image Maker Self-Uninstall**: Upload golden image sukses → konfirmasi hapus `C:\ArwanImageMaker\` → pastikan `C:\Program Files\ArwanDiskless\Agent\`, `agent.toml`, `logs\`, service `ArwanDisklessAgent`, dan Root CA tetap utuh.
- [ ] **Agent Read-Only Telemetry**: Melaporkan TPM 2.0, Secure Boot, VBS, HVCI, IOMMU, dan Boot Type (UEFI) tanpa DLL injection, `WriteProcessMemory`, `CreateRemoteThread`, kernel hooking, maupun obfuscation.
- [ ] **Mount Image `M:` & Restore Point**: Dapat me-mount `golden.vhdx` / restore point (Read-Only atau Differencing RW `.avhdx`), memblokir RW saat client aktif, edit file (mis. hapus `prohook.dll`), dismount/commit/rollback, dan merge rantai.
- [ ] **Unified Cache Guardrail**: Alokasi RAM cache tidak pernah melebihi 75% RAM fisik; watchdog `GlobalMemoryStatusEx` memicu trim jika sisa RAM bebas < 10–15%.
- [ ] **Driver PnP Approval**: Pencarian resmi Microsoft Update Catalog (`catalog.update.microsoft.com`), verifikasi `WHQL` + `HVCI`, dan approval wajib admin sebelum dipakai boot WinPE.
- [ ] **Network Tuning**: MTU 9000 (Jumbo Frames) aktif di NIC server & switch, rate limit per client sesuai kapasitas uplink, iSCSI MPIO dan prioritas QoS `iscsi` aktif.
- [ ] **Versi & Signing**: `Cargo.toml`, `config.toml`, `config/agent.toml`, dan `installer/arwan-diskless.iss` memiliki versi identik (`1.0.0`); seluruh binary bertanda tangan `Arwan Sihombing`.
