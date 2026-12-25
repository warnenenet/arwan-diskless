import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMsCatalogUrl,
  buildPersistUsage,
  calculateCacheAllocation,
  calculateScaleCachePreset,
  canApproveDriver,
  computeClusterDistribution,
  evaluateAntiCheatReadiness,
  evaluateCacheGuardrail,
  filterClients,
  generateConfigToml,
  generateIpxeBootScript,
  isPathIgnored,
  matchDriverForNic,
  validateDriverPackageInput,
  validateLunMapping,
  validateMountRequest,
} from './rustboot-logic';
import type { ClientRecord, DriverPackage, LunMapping, ServerConfig } from '../types';

const sampleDrivers: DriverPackage[] = [
  {
    id: 'drv-1',
    vendor_id: '10EC',
    device_id: '8168',
    name: 'Realtek PCIe GbE',
    class: 'Net',
    applicable_stage: 'Both',
    hvci_compatible: true,
    version: '1125.19',
    inf_path: 'D:\\drivers\\rt640x64.inf',
    sys_path: 'D:\\drivers\\rt640x64.sys',
    cat_path: 'D:\\drivers\\rt640x64.cat',
  },
  {
    id: 'drv-2',
    vendor_id: '8086',
    device_id: '15F3',
    name: 'Intel I225-V Legacy',
    class: 'Net',
    applicable_stage: 'WinPE',
    hvci_compatible: false,
    version: '1.0.2',
    inf_path: 'D:\\drivers\\e2f.inf',
    sys_path: 'D:\\drivers\\e2f.sys',
    cat_path: 'D:\\drivers\\e2f.cat',
  },
];

test('validateDriverPackageInput rejects invalid hex and non-inf paths', () => {
  const bad = validateDriverPackageInput({
    vendor_id: 'ZZ',
    device_id: '12',
    name: 'a',
    class: 'Net',
    applicable_stage: 'WinPE',
    hvci_compatible: true,
    version: '',
    inf_path: 'D:\\drivers\\file.sys',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.vendor_id);
  assert.ok(bad.errors.device_id);
  assert.ok(bad.errors.inf_path);

  const ok = validateDriverPackageInput({
    vendor_id: '10EC',
    device_id: '8125',
    name: 'Realtek 2.5GbE',
    class: 'Net',
    applicable_stage: 'Both',
    hvci_compatible: true,
    version: '1125.20',
    inf_path: 'D:\\drivers\\rt25cx21x64.inf',
  });
  assert.equal(ok.valid, true);
});

test('matchDriverForNic enforces HVCI compatibility filter', () => {
  assert.equal(matchDriverForNic('10ec', '8168', sampleDrivers, true)?.id, 'drv-1');
  assert.equal(matchDriverForNic('8086', '15F3', sampleDrivers, true), null);
  assert.equal(matchDriverForNic('8086', '15F3', sampleDrivers, false)?.id, 'drv-2');
});

test('calculateCacheAllocation follows CCBoot RAM tiers', () => {
  const tier32 = calculateCacheAllocation(32, 512);
  assert.equal(tier32.imageCacheMb, 2048);
  assert.equal(tier32.gameCacheMb, 20480);

  const tier128 = calculateCacheAllocation(128, 512);
  assert.equal(tier128.imageCacheMb, 4096);
  assert.equal(tier128.gameCacheMb, 81920);
  assert.ok(tier128.estimatedClientsPerServer > 50);
});

test('computeClusterDistribution splits 500 clients cleanly across 3 servers', () => {
  const dist = computeClusterDistribution(500, ['192.168.1.10', '192.168.1.11', '192.168.1.12']);
  assert.equal(dist.length, 3);
  assert.equal(dist[0].clients + dist[1].clients + dist[2].clients, 500);
  assert.equal(dist[0].overloaded, false);
});

test('validateLunMapping rejects LUN 0, duplicate drive letters, and non-persistent GameSave', () => {
  const gd: LunMapping[] = [
    { lun: 1, physical_disk: '\\\\.\\PhysicalDrive1', drive_letter: 'E:', label: 'Game-1', mode: 'shared_writeback' },
  ];
  const badSave: LunMapping = {
    lun: 10,
    physical_disk: '\\\\.\\PhysicalDrive3',
    drive_letter: 'E:',
    label: 'GameSave',
    mode: 'shared_writeback',
  };
  const res = validateLunMapping(gd, badSave);
  assert.equal(res.valid, false);
  assert.ok(res.errors.gamesave);
  assert.ok(res.errors.drive_10);
});

test('generateIpxeBootScript and generateConfigToml output expected directives', () => {
  const cfg: ServerConfig = {
    server: { name: 'ArwanDiskless-01', listen_ip: '192.168.1.10', admin_api_port: 8080 },
    dhcp: {
      mode: 'proxy',
      port: 67,
      subnet_mask: '255.255.255.0',
      router: '192.168.1.1',
      pool_start: '192.168.1.50',
      pool_end: '192.168.1.250',
    },
    iscsi: { port: 3260, queue_depth: 64, target_iqn_prefix: 'iqn.arwandiskless:' },
    cache: {
      image_cache_mb: 2048,
      game_cache_mb: 20480,
      writeback_ram_mb_per_client: 512,
      writeback_ssd_path: 'D:\\writeback',
    },
    writeback: { reset_on_reboot: true, super_user_persist: true },
    boot: {
      ipxe_file: 'sb/snponly-shim.efi',
      tftp_port: 69,
      tftp_root: 'D:\\boot',
      tftp_block_size: 1468,
      tftp_window_size: 16,
      ipv4_only: true,
    },
    driver: { driver_db_path: 'D:\\drivers', winpe_inject: true, hvci_filter: true },
    image: { golden_path: 'D:\\images\\golden.vhdx', max_versions: 3, snapshot_before_update: true },
    load_balancer: {
      enabled: true,
      vip: '192.168.1.100',
      backend_servers: ['192.168.1.10', '192.168.1.11', '192.168.1.12'],
    },
  };
  const script = generateIpxeBootScript(cfg, 'AA:BB:CC:11:22:33', 'D:\\drivers\\rt640x64.inf');
  assert.ok(script.includes('IPv4-only'));
  assert.ok(script.includes('Arwan Diskless'));
  assert.ok(script.includes('sanboot iscsi:192.168.1.10::3260:0:iqn.arwandiskless:aabbcc112233'));

  const toml = generateConfigToml(
    cfg,
    [{ lun: 1, physical_disk: '\\\\.\\PhysicalDrive1', drive_letter: 'D:', label: 'GameDisk-1', mode: 'shared_writeback' }],
    { lun: 10, physical_disk: '\\\\.\\PhysicalDrive3', drive_letter: 'S:', label: 'GameSave', mode: 'persistent' },
  );
  assert.ok(toml.includes('product_name = "Arwan Diskless"'));
  assert.ok(toml.includes('company_name = "Arwan Sihombing"'));
  assert.ok(toml.includes('mode = "persistent"'));
  assert.ok(toml.includes('queue_depth = 64'));
});

test('filterClients filters by mode and HWID search', () => {
  const sampleClients: ClientRecord[] = [
    {
      id: 'pc-01',
      hostname: 'ARENA-01',
      mac: '00:1A:2B:3C:4D:01',
      ip: '192.168.1.101',
      status: 'online',
      super_user: false,
      golden_version: 'v003',
      last_boot_seconds: 38.4,
      server_node: '192.168.1.10',
      writeback_ram_mb: 120,
      writeback_ssd_mb: 420,
      gamesave_path: 'S:\\SaveGames\\pc-01\\',
      gamesave_size_mb: 340,
      tpm_maintenance_ok: true,
      matched_nic_driver: 'Realtek PCIe GbE',
      hardware: {
        cpu: 'Ryzen 7 7800X3D',
        gpu: 'RTX 4070 Super',
        nic_name: 'Realtek 8168',
        nic_vendor_id: '10EC',
        nic_device_id: '8168',
        motherboard: 'B650',
        ram_gb: 32,
        uefi_secure_boot: true,
        tpm_2_0: true,
        hvci_enabled: true,
      },
      last_seen: new Date().toISOString(),
    },
    {
      id: 'pc-02',
      hostname: 'VIP-09',
      mac: '00:1A:2B:3C:4D:02',
      ip: '192.168.1.102',
      status: 'online',
      super_user: true,
      golden_version: 'v003',
      last_boot_seconds: 44.1,
      server_node: '192.168.1.11',
      writeback_ram_mb: 480,
      writeback_ssd_mb: 1850,
      gamesave_path: 'S:\\SaveGames\\pc-02\\',
      gamesave_size_mb: 890,
      tpm_maintenance_ok: true,
      matched_nic_driver: null,
      hardware: {
        cpu: 'Intel i7-14700K',
        gpu: 'RTX 4080',
        nic_name: 'Realtek 2.5GbE',
        nic_vendor_id: '10EC',
        nic_device_id: '8125',
        motherboard: 'Z790',
        ram_gb: 32,
        uefi_secure_boot: true,
        tpm_2_0: true,
        hvci_enabled: true,
      },
      last_seen: new Date().toISOString(),
    },
  ];
  assert.equal(filterClients(sampleClients, '', 'super_user').length, 1);
  assert.equal(filterClients(sampleClients, '', 'unmatched_nic')[0].id, 'pc-02');
  assert.equal(filterClients(sampleClients, '10ec:8125', 'all')[0].id, 'pc-02');
});

test('isPathIgnored and buildPersistUsage handle 3-layer GameSave paths', () => {
  const ignore = ['%TEMP%', 'C:\\ArwanImageMaker'];
  assert.equal(isPathIgnored('%temp%\\cache', ignore), true);
  assert.equal(isPathIgnored('C:\\arwanimagemaker\\bin', ignore), true);
  assert.equal(isPathIgnored('C:\\ProgramData\\Steam', ignore), false);

  const usage = buildPersistUsage(
    [
      {
        id: 'pc-01',
        hostname: 'ARENA-01',
        mac: '04:42:1A:8C:10:01',
        ip: '192.168.1.51',
        status: 'online',
        super_user: false,
        golden_version: 'v003',
        last_boot_seconds: 34.2,
        server_node: '192.168.1.10',
        writeback_ram_mb: 100,
        writeback_ssd_mb: 200,
        gamesave_path: 'S:\\Persist\\04421A8C1001\\',
        gamesave_size_mb: 512,
        tpm_maintenance_ok: true,
        matched_nic_driver: null,
        hardware: {
          cpu: 'CPU',
          gpu: 'GPU',
          nic_name: 'NIC',
          nic_vendor_id: '10EC',
          nic_device_id: '8168',
          motherboard: 'MB',
          ram_gb: 32,
          uefi_secure_boot: true,
          tpm_2_0: true,
          hvci_enabled: true,
        },
        last_seen: new Date().toISOString(),
      },
    ],
    {
      enabled: true,
      shared_root: 'S:\\Shared',
      persist_root: 'S:\\Persist',
      saveslots_root: 'S:\\SaveSlots',
      shared_paths: ['C:\\ProgramData\\Steam', '%TEMP%\\skip'],
      per_client_paths: ['%LOCALAPPDATA%\\VALORANT'],
      ignore_paths: ignore,
      registry_keys: ['HKLM\\SOFTWARE\\Valve\\Steam'],
      auto_detect_markers: ['steam_appid.txt'],
      imagemaker_exclude: ['C:\\ArwanImageMaker\\', 'D:\\', 'S:\\'],
    },
    20,
  );
  assert.equal(usage[0].persist_path, 'S:\\Persist\\04421A8C1001\\');
  assert.equal(usage[0].junction_count, 2);
  assert.equal(usage[0].quota_mb, 20480);
});

test('evaluateAntiCheatReadiness detects ready, warning, and blocked clients', () => {
  const baseClient: ClientRecord = {
    id: 'pc-r',
    hostname: 'ARENA-01',
    mac: '04:42:1A:8C:10:01',
    ip: '192.168.1.51',
    status: 'online',
    super_user: false,
    golden_version: 'v003',
    last_boot_seconds: 34,
    server_node: '192.168.1.10',
    writeback_ram_mb: 100,
    writeback_ssd_mb: 200,
    gamesave_path: 'S:\\Persist\\04421A8C1001\\',
    gamesave_size_mb: 100,
    tpm_maintenance_ok: true,
    matched_nic_driver: 'Realtek',
    hardware: {
      cpu: 'CPU',
      gpu: 'GPU',
      nic_name: 'NIC',
      nic_vendor_id: '10EC',
      nic_device_id: '8168',
      motherboard: 'MB',
      ram_gb: 32,
      uefi_secure_boot: true,
      tpm_2_0: true,
      hvci_enabled: true,
      vbs_enabled: true,
      iommu_enabled: true,
      boot_type: 'UEFI',
      non_hvci_drivers: [],
      game_install_drive: 'D:',
    },
    last_seen: new Date().toISOString(),
  };
  assert.equal(evaluateAntiCheatReadiness(baseClient).verdict, 'ready');
  const warnClient = { ...baseClient, hardware: { ...baseClient.hardware, game_install_drive: 'C:', iommu_enabled: false } };
  assert.equal(evaluateAntiCheatReadiness(warnClient).verdict, 'warning');
  const blockedClient = { ...baseClient, tpm_maintenance_ok: false, hardware: { ...baseClient.hardware, non_hvci_drivers: ['old.sys'] } };
  assert.equal(evaluateAntiCheatReadiness(blockedClient).verdict, 'blocked');
});

test('cache guardrail caps RAM at 75% and scale presets stay within limit', () => {
  const over = evaluateCacheGuardrail(64, 4096, 48000, 8192, 75);
  assert.equal(over.withinLimit, false);

  for (const clients of [5, 20, 50, 100, 200, 500]) {
    const preset = calculateScaleCachePreset(clients, 128, 512);
    const guard = evaluateCacheGuardrail(128, preset.imageCacheMb, preset.gameCacheMb, preset.writebackPoolMb, 75);
    assert.equal(guard.withinLimit, true, `Preset for ${clients} clients exceeded 75% guardrail`);
  }
});

test('MS Update Catalog URL, WHQL/HVCI approval gate, and mount RW safety lock', () => {
  const url = buildMsCatalogUrl('PCI\\VEN_10EC&DEV_8125');
  assert.ok(url.startsWith('https://www.catalog.update.microsoft.com/Search.aspx?q='));
  assert.equal(canApproveDriver({ whql_signed: false, hvci_compatible: true }).allowed, false);
  assert.equal(canApproveDriver({ whql_signed: true, hvci_compatible: false }).allowed, false);
  assert.equal(canApproveDriver({ whql_signed: true, hvci_compatible: true }).allowed, true);

  assert.equal(validateMountRequest('read_write', 4, true).allowed, false);
  assert.equal(validateMountRequest('read_only', 4, true).allowed, true);
  assert.equal(validateMountRequest('differencing_rw', 4, true).allowed, true);
});
