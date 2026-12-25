# Arwan Diskless — Network Tuning & Anti-Flooding (5 → 500 Client)

> Copyright (c) 2025 Arwan Sihombing. All rights reserved.

## Mencegah Flooding Jaringan
1. **Jumbo Frames (`MTU 9000`)**: aktifkan di NIC server, switch core/access, dan NIC client agar overhead paket iSCSI turun drastis.
2. **QoS / Traffic Shaping**: prioritaskan traffic TCP port `3260` (iSCSI) di switch managed.
3. **Per-Client Rate Limit**: atur batas Mbps per client saat terjadi boot serentak atau download patch.
4. **iSCSI MPIO / Multipath**: gunakan minimal `2×10GbE` LACP/MPIO per server untuk 150–200 client.
5. **TFTP & iPXE**: `blksize 1468`, `windowsize 16`, mode `IPv4-only` untuk memangkas timeout IPv6 ~6 detik.

## Skalabilitas Multi-Server (500 Client)
Gunakan minimal **3 server** (128 GB DDR5, 2×10GbE, NVMe Write-Back) di belakang Load Balancer (LVS/IPVS atau Windows NLB) agar setiap server menangani ~150–170 client.
