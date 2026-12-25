import type {
  ClientRecord,
  DriverClass,
  DriverPackage,
  DriverStage,
  LunMapping,
  MountMode,
  PersistUsageItem,
  RedirectConfig,
  ServerConfig,
} from '../types';

export interface DriverUploadInput {
  vendor_id: string;
  device_id: string;
  name: string;
  class: DriverClass;
  applicable_stage: DriverStage;
  hvci_compatible: boolean;
  version: string;
  inf_path: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

const HEX4_RE = /^[0-9A-Fa-f]{4}$/;

export function validateDriverPackageInput(input: DriverUploadInput): ValidationResult {
  const errors: Record<string, string> = {};
  if (!HEX4_RE.test(input.vendor_id.trim())) {
    errors.vendor_id = 'Vendor ID harus 4 digit hex (contoh: 10EC).';
  }
  if (!HEX4_RE.test(input.device_id.trim())) {
    errors.device_id = 'Device ID harus 4 digit hex (contoh: 8168).';
  }
  if (input.name.trim().length < 3) {
    errors.name = 'Nama paket driver minimal 3 karakter.';
  }
  if (input.version.trim().length === 0) {
    errors.version = 'Versi driver wajib diisi.';
  }
  if (!input.inf_path.trim().toLowerCase().endsWith('.inf')) {
    errors.inf_path = 'Path INF harus berakhiran .inf (contoh: D:\\drivers\\rt640x64.inf).';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function matchDriverForNic(
  vendorId: string,
  deviceId: string,
  drivers: DriverPackage[],
  hvciFilter: boolean,
): DriverPackage | null {
  const v = vendorId.trim().toUpperCase();
  const d = deviceId.trim().toUpperCase();
  const match = drivers.find(
    (pkg) =>
      pkg.class === 'Net' &&
      (pkg.applicable_stage === 'WinPE' || pkg.applicable_stage === 'Both') &&
      (!hvciFilter || pkg.hvci_compatible) &&
      (!pkg.approval_status || pkg.approval_status === 'approved') &&
      pkg.vendor_id.toUpperCase() === v &&
      pkg.device_id.toUpperCase() === d,
  );
  return match ?? null;
}

export interface CacheAllocation {
  serverRamGb: number;
  imageCacheMb: number;
  gameCacheMb: number;
  writebackPoolMb: number;
  osReserveMb: number;
  estimatedClientsPerServer: number;
}

/**
 * CCBoot sizing guide from specification §4.6:
 * 32GB  -> Image 2GB, Game 20GB, WB 8GB
 * 64GB  -> Image 2GB, Game 40GB, WB 16GB
 * 128GB -> Image 4GB, Game 80GB, WB 36GB
 */
export function calculateCacheAllocation(serverRamGb: number, wbPerClientMb: number): CacheAllocation {
  const ramGb = Math.max(16, Math.round(serverRamGb));
  let imageCacheMb: number;
  let gameCacheMb: number;
  let writebackPoolMb: number;

  if (ramGb === 32) {
    imageCacheMb = 2048;
    gameCacheMb = 20480;
    writebackPoolMb = 8192;
  } else if (ramGb === 64) {
    imageCacheMb = 2048;
    gameCacheMb = 40960;
    writebackPoolMb = 16384;
  } else if (ramGb === 128) {
    imageCacheMb = 4096;
    gameCacheMb = 81920;
    writebackPoolMb = 36864;
  } else {
    const totalMb = ramGb * 1024;
    imageCacheMb = Math.min(4096, Math.max(1024, Math.round((totalMb * 0.04) / 256) * 256));
    gameCacheMb = Math.round((totalMb * 0.62) / 512) * 512;
    writebackPoolMb = Math.round((totalMb * 0.26) / 512) * 512;
  }

  const osReserveMb = Math.max(0, ramGb * 1024 - imageCacheMb - gameCacheMb - writebackPoolMb);
  const safeWb = Math.max(128, wbPerClientMb);
  const estimatedClientsPerServer = Math.min(200, Math.floor(writebackPoolMb / safeWb));

  return {
    serverRamGb: ramGb,
    imageCacheMb,
    gameCacheMb,
    writebackPoolMb,
    osReserveMb,
    estimatedClientsPerServer,
  };
}

export function generateIpxeBootScript(
  config: ServerConfig,
  mac: string,
  matchedDriverInf: string | null,
): string {
  const normalizedMac = mac.replace(/[:-]/g, '').toLowerCase();
  const iqn = `${config.iscsi.target_iqn_prefix}${normalizedMac}`;
  const lines = [
    '#!ipxe',
    '# Copyright (c) 2025 Arwan Sihombing. All rights reserved.',
    `echo Arwan Diskless UEFI Secure Boot (${config.boot.ipxe_file})`,
  ];
  if (config.boot.ipv4_only) {
    lines.push('# IPv4-only mode eliminates ~6s IPv6 autoconfig timeout');
    lines.push('set use-cached 1');
  }
  lines.push(`set initiator-iqn iqn.arwandiskless.client:${normalizedMac}`);
  lines.push('set keep-san 1');
  if (matchedDriverInf) {
    lines.push(`echo WinPE NIC drvload: ${matchedDriverInf}`);
    lines.push(`initrd http://${config.server.listen_ip}:${config.server.admin_api_port}/drivers/${matchedDriverInf.split('\\').pop()} nic_driver.inf`);
  } else {
    lines.push('# No custom WinPE NIC driver override attached');
  }
  lines.push(`echo Connecting iSCSI LUN 0 (golden.vhdx) via ${config.server.listen_ip}:${config.iscsi.port}`);
  lines.push(`sanboot iscsi:${config.server.listen_ip}::${config.iscsi.port}:0:${iqn} || goto failed`);
  lines.push(':failed');
  lines.push(`echo Boot failed for ${mac}. Retrying in 5s...`);
  lines.push('sleep 5');
  lines.push('reboot');
  return lines.join('\n');
}

export function generateConfigToml(
  config: ServerConfig,
  gamedisk: LunMapping[],
  gamesave: LunMapping,
): string {
  const gdBlocks = gamedisk
    .map(
      (l) =>
        `[[gamedisk.lun]]\nlun = ${l.lun}\nphysical_disk = '${l.physical_disk}'\ndrive_letter = "${l.drive_letter}"\nlabel = "${l.label}"\nmode = "${l.mode}"`,
    )
    .join('\n\n');

  const backends = config.load_balancer.backend_servers.map((ip) => `"${ip}"`).join(', ');

  return `# Copyright (c) 2025 Arwan Sihombing. All rights reserved.

[branding]
product_name = "Arwan Diskless"
company_name = "Arwan Sihombing"
copyright = "Copyright (c) 2025 Arwan Sihombing. All rights reserved."

[server]
name = "${config.server.name}"
listen_ip = "${config.server.listen_ip}"
admin_api_port = ${config.server.admin_api_port}

[dhcp]
mode = "${config.dhcp.mode}"
port = ${config.dhcp.port}
subnet_mask = "${config.dhcp.subnet_mask}"
router = "${config.dhcp.router}"
pool_start = "${config.dhcp.pool_start}"
pool_end = "${config.dhcp.pool_end}"

[iscsi]
port = ${config.iscsi.port}
queue_depth = ${config.iscsi.queue_depth}
target_iqn_prefix = "${config.iscsi.target_iqn_prefix}"

[gamedisk]
${gdBlocks}

[gamesave]
lun = ${gamesave.lun}
physical_disk = '${gamesave.physical_disk}'
drive_letter = "${gamesave.drive_letter}"
label = "${gamesave.label}"
mode = "${gamesave.mode}"

[cache]
image_cache_mb = ${config.cache.image_cache_mb}
game_cache_mb = ${config.cache.game_cache_mb}
writeback_ram_mb_per_client = ${config.cache.writeback_ram_mb_per_client}
writeback_ssd_path = "${config.cache.writeback_ssd_path.replace(/\\/g, '\\\\')}"

[writeback]
reset_on_reboot = ${config.writeback.reset_on_reboot}
super_user_persist = ${config.writeback.super_user_persist}

[boot]
ipxe_file = "${config.boot.ipxe_file}"
tftp_port = ${config.boot.tftp_port}
tftp_root = "${config.boot.tftp_root.replace(/\\/g, '\\\\')}"
tftp_block_size = ${config.boot.tftp_block_size}
tftp_window_size = ${config.boot.tftp_window_size}
ipv4_only = ${config.boot.ipv4_only}

[driver]
driver_db_path = "${config.driver.driver_db_path.replace(/\\/g, '\\\\')}"
winpe_inject = ${config.driver.winpe_inject}
hvci_filter = ${config.driver.hvci_filter}

[image]
golden_path = "${config.image.golden_path.replace(/\\/g, '\\\\')}"
max_versions = ${config.image.max_versions}
snapshot_before_update = ${config.image.snapshot_before_update}

[load_balancer]
enabled = ${config.load_balancer.enabled}
vip = "${config.load_balancer.vip}"
backend_servers = [${backends}]`;
}

export interface ClusterNodeAllocation {
  ip: string;
  name: string;
  clients: number;
  overloaded: boolean;
}

export function computeClusterDistribution(
  totalClients: number,
  backendServers: string[],
  maxPerServer = 200,
): ClusterNodeAllocation[] {
  const count = Math.max(1, backendServers.length);
  const safeTotal = Math.max(0, Math.floor(totalClients));
  const base = Math.floor(safeTotal / count);
  const remainder = safeTotal % count;

  return backendServers.map((ip, idx) => {
    const clients = base + (idx < remainder ? 1 : 0);
    return {
      ip,
      name: `Server ${idx + 1}`,
      clients,
      overloaded: clients > maxPerServer,
    };
  });
}

export function validateLunMapping(
  gamedisk: LunMapping[],
  gamesave: LunMapping,
): ValidationResult {
  const errors: Record<string, string> = {};
  if (gamesave.mode !== 'persistent') {
    errors.gamesave = 'GameSave LUN wajib menggunakan mode "persistent".';
  }
  const seenLuns = new Set<number>([0]); // LUN 0 reserved for golden.vhdx
  const seenLetters = new Set<string>(['C:']);

  for (const item of [...gamedisk, gamesave]) {
    if (seenLuns.has(item.lun)) {
      errors[`lun_${item.lun}`] = `LUN ${item.lun} duplikat atau memakai LUN 0 (reserved OS).`;
    }
    seenLuns.add(item.lun);

    const upper = item.drive_letter.trim().toUpperCase();
    if (!/^[D-Z]:$/.test(upper)) {
      errors[`drive_${item.lun}`] = `Huruf drive ${item.drive_letter} tidak valid (gunakan D:–Z:).`;
    } else if (seenLetters.has(upper)) {
      errors[`drive_${item.lun}`] = `Huruf drive ${upper} sudah dipakai oleh disk lain.`;
    }
    seenLetters.add(upper);
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export type ClientFilterMode = 'all' | 'online' | 'super_user' | 'unmatched_nic';

export function filterClients(
  clients: ClientRecord[],
  query: string,
  mode: ClientFilterMode,
): ClientRecord[] {
  const q = query.trim().toLowerCase();
  return clients.filter((c) => {
    if (mode === 'online' && c.status !== 'online' && c.status !== 'booting') return false;
    if (mode === 'super_user' && !c.super_user) return false;
    if (mode === 'unmatched_nic' && c.matched_nic_driver !== null) return false;

    if (!q) return true;
    const hwid = `${c.hardware.nic_vendor_id}:${c.hardware.nic_device_id}`.toLowerCase();
    return (
      c.hostname.toLowerCase().includes(q) ||
      c.mac.toLowerCase().includes(q) ||
      c.ip.toLowerCase().includes(q) ||
      c.hardware.gpu.toLowerCase().includes(q) ||
      c.hardware.cpu.toLowerCase().includes(q) ||
      hwid.includes(q)
    );
  });
}

export function formatMb(mb: number): string {
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(1)} GB`;
  }
  return `${mb} MB`;
}

export function isPathIgnored(candidatePath: string, ignorePaths: string[]): boolean {
  const norm = candidatePath.trim().toLowerCase().replace(/\//g, '\\');
  return ignorePaths.some((rule) => {
    const r = rule.trim().toLowerCase().replace(/\//g, '\\');
    return r.length > 0 && norm.startsWith(r);
  });
}

export function buildPersistUsage(
  clients: ClientRecord[],
  redirect: RedirectConfig,
  quotaGb = 20,
): PersistUsageItem[] {
  const quotaMb = Math.max(1024, Math.round(quotaGb * 1024));
  const activeJunctions =
    redirect.shared_paths.filter((p) => !isPathIgnored(p, redirect.ignore_paths)).length +
    redirect.per_client_paths.filter((p) => !isPathIgnored(p, redirect.ignore_paths)).length;
  const root = redirect.persist_root.replace(/\\+$/, '');
  return clients.map((c) => {
    const macClean = c.mac.replace(/[:-]/g, '').toUpperCase();
    return {
      client_id: c.id,
      hostname: c.hostname,
      mac: c.mac,
      persist_path: `${root}\\${macClean}\\`,
      used_mb: Math.min(quotaMb, c.gamesave_size_mb),
      quota_mb: quotaMb,
      junction_count: activeJunctions,
    };
  });
}

export type ReadinessVerdict = 'ready' | 'warning' | 'blocked';

export interface AntiCheatReadinessResult {
  client_id: string;
  hostname: string;
  verdict: ReadinessVerdict;
  vanguard_compatible: boolean;
  missing: string[];
  warnings: string[];
}

export function evaluateAntiCheatReadiness(client: ClientRecord): AntiCheatReadinessResult {
  const hw = client.hardware;
  const missing: string[] = [];
  const warnings: string[] = [];

  if ((hw.boot_type ?? 'UEFI') !== 'UEFI') {
    missing.push('Boot Mode harus UEFI (bukan Legacy BIOS)');
  }
  if (!hw.tpm_2_0 || !client.tpm_maintenance_ok) {
    missing.push('TPM 2.0 belum aktif atau Tpm-Maintenance gagal');
  }
  if (!hw.uefi_secure_boot) {
    missing.push('UEFI Secure Boot belum aktif');
  }
  if (!hw.hvci_enabled) {
    missing.push('HVCI / Memory Integrity belum aktif');
  }
  if (hw.non_hvci_drivers && hw.non_hvci_drivers.length > 0) {
    missing.push(`Driver non-HVCI: ${hw.non_hvci_drivers.join(', ')}`);
  }
  if (hw.vbs_enabled === false) {
    warnings.push('VBS belum aktif');
  }
  if (hw.iommu_enabled === false) {
    warnings.push('IOMMU (VT-d / AMD-Vi) belum diaktifkan di BIOS');
  }
  if ((hw.game_install_drive ?? 'D:').toUpperCase().startsWith('C:')) {
    warnings.push('Game terpasang di drive OS (C:) — pindahkan ke GameDisk (D:)');
  }

  const verdict: ReadinessVerdict =
    missing.length > 0 ? 'blocked' : warnings.length > 0 ? 'warning' : 'ready';

  return {
    client_id: client.id,
    hostname: client.hostname,
    verdict,
    vanguard_compatible: missing.length === 0,
    missing,
    warnings,
  };
}

export interface CacheGuardrailResult {
  physicalRamMb: number;
  requestedTotalMb: number;
  maxAllowedMb: number;
  utilizationPercent: number;
  withinLimit: boolean;
}

export function evaluateCacheGuardrail(
  physicalRamGb: number,
  imageCacheMb: number,
  gameCacheMb: number,
  writebackPoolMb: number,
  maxRamPercent = 75,
): CacheGuardrailResult {
  const clampedPct = Math.min(75, Math.max(50, Math.round(maxRamPercent)));
  const physicalRamMb = Math.max(8, Math.round(physicalRamGb)) * 1024;
  const maxAllowedMb = Math.floor((physicalRamMb * clampedPct) / 100);
  const requestedTotalMb = Math.max(0, Math.round(imageCacheMb)) + Math.max(0, Math.round(gameCacheMb)) + Math.max(0, Math.round(writebackPoolMb));
  const utilizationPercent = Number(((requestedTotalMb / physicalRamMb) * 100).toFixed(1));
  return {
    physicalRamMb,
    requestedTotalMb,
    maxAllowedMb,
    utilizationPercent,
    withinLimit: requestedTotalMb <= maxAllowedMb,
  };
}

export function calculateScaleCachePreset(
  targetClients: number,
  physicalRamGb: number,
  wbPerClientMb = 512,
): { imageCacheMb: number; gameCacheMb: number; writebackPoolMb: number; estimatedServers: number } {
  const safeRamMb = Math.floor(Math.max(16, physicalRamGb) * 1024 * 0.72); // keep inside 75% guardrail
  const perServerClients = Math.min(targetClients, 180);
  const imageCacheMb = physicalRamGb >= 128 ? 4096 : 2048;
  const idealWb = Math.min(Math.round(safeRamMb * 0.3), perServerClients * Math.max(128, wbPerClientMb));
  const writebackPoolMb = Math.max(2048, Math.floor(idealWb / 512) * 512);
  const gameCacheMb = Math.max(4096, Math.floor((safeRamMb - imageCacheMb - writebackPoolMb) / 512) * 512);
  const estimatedServers = Math.max(1, Math.ceil(targetClients / 180));
  return { imageCacheMb, gameCacheMb, writebackPoolMb, estimatedServers };
}

export function buildMsCatalogUrl(hwid: string): string {
  const cleaned = hwid.trim();
  const encoded = encodeURIComponent(cleaned);
  return `https://www.catalog.update.microsoft.com/Search.aspx?q=${encoded}`;
}

export function canApproveDriver(pkg: Pick<DriverPackage, 'whql_signed' | 'hvci_compatible'>): {
  allowed: boolean;
  reason?: string;
} {
  if (pkg.whql_signed === false) {
    return { allowed: false, reason: 'Driver belum memiliki tanda tangan WHQL resmi.' };
  }
  if (!pkg.hvci_compatible) {
    return { allowed: false, reason: 'Driver tidak kompatibel dengan HVCI / Memory Integrity.' };
  }
  return { allowed: true };
}

export function validateMountRequest(
  mode: MountMode,
  activeClientCount: number,
  lockIfInUse: boolean,
): { allowed: boolean; warning?: string } {
  if (mode === 'read_write' && lockIfInUse && activeClientCount > 0) {
    return {
      allowed: false,
      warning: `Mount Read-Write diblokir karena ${activeClientCount} client aktif memakai image ini. Gunakan Read-Only atau Differencing RW (.avhdx).`,
    };
  }
  return { allowed: true };
}
