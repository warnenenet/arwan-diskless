import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createInitialSeed } from './server/seed.ts';
import { buildZipBuffer } from './server/zip.ts';
import {
  buildMsCatalogUrl,
  buildPersistUsage,
  canApproveDriver,
  evaluateAntiCheatReadiness,
  evaluateCacheGuardrail,
  generateIpxeBootScript,
  matchDriverForNic,
  validateDriverPackageInput,
  validateLunMapping,
  validateMountRequest,
} from './src/lib/rustboot-logic.ts';
import type {
  ClientRecord,
  DriverPackage,
  GoldenImageVersion,
  LunMapping,
  MountMode,
  NetworkPerformanceConfig,
  RedirectConfig,
  RestorePoint,
  RustWorkspaceFile,
  ServerConfig,
  ServerStateSnapshot,
  SsdCacheConfig,
} from './src/types.ts';

const ROOT_DIR = process.cwd();
const DATA_DIR = path.join(ROOT_DIR, 'data');
const STATE_FILE = path.join(DATA_DIR, 'arwandiskless-state.json');
const RUST_ROOT = path.join(ROOT_DIR, 'arwan-diskless');

function ensureState(): ServerStateSnapshot {
  const seed = createInitialSeed();
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const loaded = JSON.parse(raw) as Partial<ServerStateSnapshot>;
      const merged: ServerStateSnapshot = {
        ...seed,
        ...loaded,
        restore_points: loaded.restore_points ?? seed.restore_points,
        mounted_image: loaded.mounted_image ?? null,
        server_disks: loaded.server_disks ?? seed.server_disks,
        ssd_cache: loaded.ssd_cache ?? seed.ssd_cache,
        network_performance: loaded.network_performance ?? seed.network_performance,
      };
      return merged;
    }
  } catch {
    // Re-seed if state file is corrupted
  }
  saveState(seed);
  return seed;
}

function saveState(state: ServerStateSnapshot): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

function remapClientDrivers(state: ServerStateSnapshot): void {
  for (const client of state.clients) {
    const matched = matchDriverForNic(
      client.hardware.nic_vendor_id,
      client.hardware.nic_device_id,
      state.drivers,
      state.config.driver.hvci_filter,
    );
    client.matched_nic_driver = matched ? matched.name : null;
  }
}

function listRustFiles(dir: string, base = RUST_ROOT): RustWorkspaceFile[] {
  if (!fs.existsSync(dir)) return [];
  const out: RustWorkspaceFile[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'target' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listRustFiles(full, base));
    } else {
      const rel = path.relative(base, full).replace(/\\/g, '/');
      const stat = fs.statSync(full);
      let category: RustWorkspaceFile['category'] = 'crate';
      if (rel.startsWith('signing/')) category = 'signing';
      else if (rel.startsWith('installer/')) category = 'installer';
      else if (rel.startsWith('docs/') || rel.endsWith('.md')) category = 'docs';
      else if (rel === 'Cargo.toml' || rel.endsWith('.cargo/config.toml')) category = 'manifest';
      else if (rel === 'config.toml') category = 'config';
      else if (rel.endsWith('.ps1')) category = 'script';
      out.push({ path: rel, size: stat.size, category });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

function resolveRustFileSafe(relPath: string): string | null {
  const normalized = path.posix.normalize(relPath.replace(/\\/g, '/'));
  if (normalized.startsWith('/') || normalized.includes('..')) return null;
  const full = path.resolve(RUST_ROOT, normalized);
  if (!full.startsWith(path.resolve(RUST_ROOT) + path.sep)) return null;
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) return null;
  return full;
}

const state: ServerStateSnapshot = ensureState();
remapClientDrivers(state);

const SERVER_STARTED_AT = Date.now();
const app = express();
app.use(express.json({ limit: '1mb' }));

// Health-check endpoint (matches Rust Axum GET /api/health)
app.get('/api/health', (_req, res) => {
  const totalMb = Math.max(8, state.ssd_cache.server_physical_ram_gb) * 1024;
  const cacheAllocatedMb = state.config.cache.image_cache_mb + state.config.cache.game_cache_mb;
  const wbPoolMb = 16384;
  const guardrail = evaluateCacheGuardrail(
    state.ssd_cache.server_physical_ram_gb,
    state.config.cache.image_cache_mb,
    state.config.cache.game_cache_mb,
    wbPoolMb,
    state.ssd_cache.max_ram_percent,
  );
  const imageDiskOk = state.server_disks.some((d) => d.role === 'image_disk');
  const gameDisks = state.server_disks
    .filter((d) => d.role === 'game_disk')
    .map(() => 'online' as const);
  const writebackOk = state.server_disks.some((d) => d.role === 'writeback_disk');
  const gamesaveOk = state.server_disks.some((d) => d.role === 'gamesave_disk');
  const status = !imageDiskOk ? 'error' : guardrail.withinLimit ? 'ok' : 'degraded';

  res.status(status === 'error' ? 503 : 200).json({
    status,
    brand: state.branding.product_name,
    version: '1.0.2',
    uptime_sec: Math.floor((Date.now() - SERVER_STARTED_AT) / 1000),
    services: {
      dhcp: 'running',
      tftp: 'running',
      ipxe_http: 'running',
      iscsi: 'running',
      cache: 'running',
      anticheat_telemetry: 'running',
      load_balancer: state.config.load_balancer.enabled ? 'running' : 'disabled',
    },
    memory: {
      total_mb: totalMb,
      free_mb: Math.max(0, totalMb - cacheAllocatedMb),
      cache_allocated_mb: cacheAllocatedMb,
      guardrail_ok: guardrail.withinLimit,
    },
    storage: {
      image_disk: imageDiskOk ? 'online' : 'missing',
      game_disks: gameDisks,
      writeback_disk: writebackOk ? 'online' : 'missing',
      gamesave_disk: gamesaveOk ? 'online' : 'missing',
    },
  });
});

// Dynamic iPXE HTTP boot script route (matches Rust Axum /boot/:mac.ipxe)
app.get('/boot/:macIpxe', (req, res) => {
  const mac = String(req.params.macIpxe).replace(/\.ipxe$/i, '');
  const client = state.clients.find(
    (c) => c.mac.replace(/[:-]/g, '').toLowerCase() === mac.replace(/[:-]/g, '').toLowerCase(),
  );
  const driver = client
    ? matchDriverForNic(
        client.hardware.nic_vendor_id,
        client.hardware.nic_device_id,
        state.drivers,
        state.config.driver.hvci_filter,
      )
    : null;
  const script = generateIpxeBootScript(state.config, mac, driver?.inf_path ?? null);
  res.type('text/plain').send(script);
});

app.get('/api/branding', (_req, res) => {
  res.json(state.branding);
});

app.get('/api/state', (_req, res) => {
  res.json(state);
});

app.get('/api/clients', (_req, res) => {
  res.json(state.clients);
});

app.post('/api/clients', (req, res) => {
  const body = req.body as Partial<ClientRecord>;
  const hostname = String(body.hostname ?? '').trim().toUpperCase();
  const mac = String(body.mac ?? '').trim().toUpperCase();
  const ip = String(body.ip ?? '').trim();
  const nicVendor = String(body.hardware?.nic_vendor_id ?? '10EC').trim().toUpperCase();
  const nicDevice = String(body.hardware?.nic_device_id ?? '8168').trim().toUpperCase();

  if (!hostname || hostname.length < 2) {
    res.status(400).json({ error: 'Hostname wajib diisi (minimal 2 karakter).' });
    return;
  }
  if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) {
    res.status(400).json({ error: 'Format MAC harus XX:XX:XX:XX:XX:XX.' });
    return;
  }
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    res.status(400).json({ error: 'Alamat IPv4 tidak valid.' });
    return;
  }

  const id = hostname.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  if (state.clients.some((c) => c.id === id)) {
    res.status(409).json({ error: `Client ${hostname} sudah terdaftar.` });
    return;
  }

  const activeImg = state.images.find((i) => i.active)?.version ?? 'v001';
  const matched = matchDriverForNic(nicVendor, nicDevice, state.drivers, state.config.driver.hvci_filter);
  const newClient: ClientRecord = {
    id,
    hostname,
    mac,
    ip,
    status: 'online',
    super_user: false,
    golden_version: activeImg,
    last_boot_seconds: 39.5,
    server_node: state.config.load_balancer.backend_servers[0] ?? state.config.server.listen_ip,
    writeback_ram_mb: 96,
    writeback_ssd_mb: 180,
    gamesave_path: `${state.gamesave.drive_letter}\\SaveGames\\${id}\\`,
    gamesave_size_mb: 0,
    tpm_maintenance_ok: true,
    matched_nic_driver: matched ? matched.name : null,
    hardware: {
      cpu: String(body.hardware?.cpu ?? 'AMD Ryzen 5 7600X'),
      gpu: String(body.hardware?.gpu ?? 'NVIDIA GeForce RTX 4060'),
      nic_name: String(body.hardware?.nic_name ?? `NIC ${nicVendor}:${nicDevice}`),
      nic_vendor_id: nicVendor,
      nic_device_id: nicDevice,
      motherboard: String(body.hardware?.motherboard ?? 'B650M Gaming'),
      ram_gb: Number(body.hardware?.ram_gb ?? 32),
      uefi_secure_boot: true,
      tpm_2_0: true,
      hvci_enabled: true,
    },
    last_seen: new Date().toISOString(),
  };

  state.clients.unshift(newClient);
  saveState(state);
  res.status(201).json(newClient);
});

app.get('/api/clients/:id/hardware', (req, res) => {
  const client = state.clients.find((c) => c.id === req.params.id);
  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }
  res.json(client.hardware);
});

app.post('/api/clients/:id/super-user', (req, res) => {
  const client = state.clients.find((c) => c.id === req.params.id);
  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }
  const enabled = Boolean(req.body?.enabled);
  client.super_user = enabled;
  client.status = enabled ? 'super_user_pending' : 'online';
  client.last_seen = new Date().toISOString();
  saveState(state);
  res.json(client);
});

app.post('/api/clients/:id/reboot', (req, res) => {
  const client = state.clients.find((c) => c.id === req.params.id);
  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }
  const resetPerformed = state.config.writeback.reset_on_reboot && !client.super_user;
  if (resetPerformed) {
    client.writeback_ram_mb = 0;
    client.writeback_ssd_mb = 0;
    client.golden_version = state.images.find((i) => i.active)?.version ?? client.golden_version;
  }
  client.status = client.super_user ? 'super_user_pending' : 'online';
  client.last_boot_seconds = Number((33 + (client.mac.charCodeAt(15) % 21)).toFixed(1));
  client.last_seen = new Date().toISOString();
  saveState(state);
  res.json({ client, writeback_reset: resetPerformed, gamesave_preserved: true });
});

app.post('/api/clients/:id/commit', (req, res) => {
  const client = state.clients.find((c) => c.id === req.params.id);
  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }
  const maxNum = state.images.reduce((acc, img) => {
    const n = Number.parseInt(img.version.replace(/^v/i, ''), 10);
    return Number.isFinite(n) ? Math.max(acc, n) : acc;
  }, 0);
  const nextVersion = `v${String(maxNum + 1).padStart(3, '0')}`;
  const notes = String(req.body?.notes ?? '').trim() || `Committed from Super User ${client.hostname}`;
  const activeSize = state.images.find((i) => i.active)?.size_gb ?? 64.0;
  const addedGb = Math.max(0.4, Number((client.writeback_ssd_mb / 1024).toFixed(1)));

  for (const img of state.images) img.active = false;
  const created: GoldenImageVersion = {
    version: nextVersion,
    filename: `golden.${nextVersion}.vhdx`,
    size_gb: Number((activeSize + addedGb).toFixed(1)),
    active: true,
    snapshot_taken: state.config.image.snapshot_before_update,
    notes,
    created_at: new Date().toISOString(),
    committed_from: client.hostname,
  };
  state.images.unshift(created);
  while (state.images.length > Math.max(1, state.config.image.max_versions)) {
    state.images.pop();
  }

  client.super_user = false;
  client.status = 'online';
  client.golden_version = nextVersion;
  client.writeback_ram_mb = 0;
  client.writeback_ssd_mb = 0;
  client.last_seen = new Date().toISOString();

  saveState(state);
  res.json({ image: created, client, images: state.images });
});

app.post('/api/clients/:id/discard', (req, res) => {
  const client = state.clients.find((c) => c.id === req.params.id);
  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }
  client.super_user = false;
  client.status = 'online';
  client.writeback_ram_mb = 0;
  client.writeback_ssd_mb = 0;
  client.last_seen = new Date().toISOString();
  saveState(state);
  res.json({ client });
});

app.get('/api/images', (_req, res) => {
  res.json(state.images);
});

app.post('/api/images/rollback', (req, res) => {
  const version = String(req.body?.version ?? '').trim();
  const target = state.images.find((i) => i.version === version);
  if (!target) {
    res.status(404).json({ error: `Golden image ${version} tidak ditemukan.` });
    return;
  }
  for (const img of state.images) img.active = img.version === version;
  saveState(state);
  res.json({ active: target, images: state.images });
});

app.get('/api/drivers', (_req, res) => {
  res.json(state.drivers);
});

app.post('/api/drivers/upload', (req, res) => {
  const body = req.body as Partial<DriverPackage>;
  const input = {
    vendor_id: String(body.vendor_id ?? '').trim().toUpperCase(),
    device_id: String(body.device_id ?? '').trim().toUpperCase(),
    name: String(body.name ?? '').trim(),
    class: (body.class ?? 'Net') as DriverPackage['class'],
    applicable_stage: (body.applicable_stage ?? 'Both') as DriverPackage['applicable_stage'],
    hvci_compatible: Boolean(body.hvci_compatible),
    version: String(body.version ?? '').trim(),
    inf_path: String(body.inf_path ?? '').trim(),
  };

  const validation = validateDriverPackageInput(input);
  if (!validation.valid) {
    res.status(400).json({ error: 'Validasi driver gagal.', errors: validation.errors });
    return;
  }
  if (state.config.driver.hvci_filter && !input.hvci_compatible) {
    res.status(400).json({
      error: 'Driver ditolak karena HVCI filter aktif dan paket belum ditandai hvci_compatible.',
    });
    return;
  }

  const baseStem = input.inf_path.replace(/\.inf$/i, '');
  const pkg: DriverPackage = {
    id: `drv-${input.vendor_id.toLowerCase()}-${input.device_id.toLowerCase()}-${Date.now()}`,
    ...input,
    sys_path: String(body.sys_path ?? `${baseStem}.sys`),
    cat_path: String(body.cat_path ?? `${baseStem}.cat`),
  };

  state.drivers.unshift(pkg);
  remapClientDrivers(state);
  saveState(state);
  res.status(201).json({ driver: pkg, clients: state.clients });
});

app.delete('/api/drivers/:id', (req, res) => {
  const idx = state.drivers.findIndex((d) => d.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Driver tidak ditemukan.' });
    return;
  }
  state.drivers.splice(idx, 1);
  remapClientDrivers(state);
  saveState(state);
  res.json({ drivers: state.drivers, clients: state.clients });
});

app.get('/api/anticheat/readiness', (_req, res) => {
  res.json({ reports: state.clients.map((c) => evaluateAntiCheatReadiness(c)) });
});

app.get('/api/drivers/catalog-search', (req, res) => {
  const hwid = String(req.query.hwid ?? '').trim();
  if (!hwid) {
    res.status(400).json({ error: 'Parameter hwid wajib diisi.' });
    return;
  }
  res.json({
    hwid,
    source: 'ms_update_catalog',
    search_url: buildMsCatalogUrl(hwid),
    note: 'Verifikasi .cab/.inf/.sys/.cat via WinVerifyTrust dan HVCI check wajib sebelum Approve.',
  });
});

app.post('/api/drivers/:id/approve', (req, res) => {
  const pkg = state.drivers.find((d) => d.id === req.params.id);
  if (!pkg) {
    res.status(404).json({ error: 'Driver tidak ditemukan.' });
    return;
  }
  const check = canApproveDriver(pkg);
  if (!check.allowed) {
    res.status(400).json({ error: check.reason });
    return;
  }
  pkg.approval_status = 'approved';
  remapClientDrivers(state);
  saveState(state);
  res.json({ driver: pkg, clients: state.clients });
});

app.post('/api/drivers/:id/reject', (req, res) => {
  const pkg = state.drivers.find((d) => d.id === req.params.id);
  if (!pkg) {
    res.status(404).json({ error: 'Driver tidak ditemukan.' });
    return;
  }
  pkg.approval_status = 'rejected';
  saveState(state);
  res.json({ driver: pkg });
});

app.get('/api/images/restore-points', (_req, res) => {
  res.json({ restore_points: state.restore_points, mounted_image: state.mounted_image });
});

app.post('/api/images/mount', (req, res) => {
  const rpId = String(req.body?.restore_point_id ?? '');
  const driveLetter = String(req.body?.drive_letter ?? 'M:').trim().toUpperCase();
  const mode = (req.body?.mode ?? 'read_only') as MountMode;
  const rp = state.restore_points.find((r) => r.id === rpId);
  if (!rp) {
    res.status(404).json({ error: `Restore point ${rpId} tidak ditemukan.` });
    return;
  }
  if (!/^[A-Z]:$/.test(driveLetter)) {
    res.status(400).json({ error: 'Huruf drive mount tidak valid (contoh: M:).' });
    return;
  }
  const activeCount = state.clients.filter((c) => c.status !== 'offline').length;
  const check = validateMountRequest(mode, activeCount, true);
  if (!check.allowed) {
    res.status(409).json({ error: check.warning });
    return;
  }
  state.mounted_image = {
    restore_point_id: rp.id,
    vhdx_path: rp.filename,
    drive_letter: driveLetter,
    mode,
    mounted_at: new Date().toISOString(),
    diff_vhdx_path: mode === 'differencing_rw' ? `D:\\ArwanImages\\temp-mount-${rp.id}.avhdx` : null,
  };
  saveState(state);
  res.json({ mounted_image: state.mounted_image });
});

app.post('/api/images/dismount', (req, res) => {
  if (!state.mounted_image) {
    res.status(400).json({ error: 'Tidak ada image yang sedang di-mount.' });
    return;
  }
  const commit = Boolean(req.body?.commit);
  const comment = String(req.body?.comment ?? '').trim();
  const prev = state.mounted_image;
  state.mounted_image = null;

  if (commit && (prev.mode === 'read_write' || prev.mode === 'differencing_rw')) {
    const nextNum = state.restore_points.length + 1;
    const newId = `rp-${String(nextNum).padStart(3, '0')}`;
    for (const r of state.restore_points) {
      if (r.state === 'current') r.state = 'available';
    }
    const created: RestorePoint = {
      id: newId,
      parent_id: prev.restore_point_id,
      filename: `golden.${newId.replace('-', '')}.avhdx`,
      size_gb: 0.6,
      created_at: new Date().toISOString(),
      state: 'current',
      comment: comment || `Edited via server mount (${prev.drive_letter})`,
    };
    state.restore_points.unshift(created);
  }

  saveState(state);
  res.json({ mounted_image: null, restore_points: state.restore_points });
});

app.post('/api/images/restore-points/:id/apply', (req, res) => {
  const rp = state.restore_points.find((r) => r.id === req.params.id);
  if (!rp) {
    res.status(404).json({ error: 'Restore point tidak ditemukan.' });
    return;
  }
  for (const r of state.restore_points) {
    if (r.id === rp.id) r.state = 'current';
    else if (r.state === 'current') r.state = 'available';
  }
  saveState(state);
  res.json({ restore_points: state.restore_points });
});

app.put('/api/images/restore-points/:id', (req, res) => {
  const rp = state.restore_points.find((r) => r.id === req.params.id);
  if (!rp) {
    res.status(404).json({ error: 'Restore point tidak ditemukan.' });
    return;
  }
  rp.comment = String(req.body?.comment ?? rp.comment).trim() || rp.comment;
  saveState(state);
  res.json({ restore_points: state.restore_points });
});

app.delete('/api/images/restore-points/:id', (req, res) => {
  const idx = state.restore_points.findIndex((r) => r.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Restore point tidak ditemukan.' });
    return;
  }
  if (state.restore_points[idx].state === 'current') {
    res.status(400).json({ error: 'Restore point aktif (Current) tidak boleh dihapus.' });
    return;
  }
  state.restore_points.splice(idx, 1);
  saveState(state);
  res.json({ restore_points: state.restore_points });
});

app.post('/api/images/restore-points/merge', (req, res) => {
  if (state.restore_points.length < 2) {
    res.status(400).json({ error: 'Minimal butuh 2 restore point untuk proses Merge.' });
    return;
  }
  const comment = String(req.body?.comment ?? '').trim() || `Merged ${state.restore_points.length} restore points`;
  const totalGb = Number(state.restore_points.reduce((acc, r) => acc + r.size_gb, 0).toFixed(1));
  const merged: RestorePoint = {
    id: 'rp-merged-001',
    parent_id: null,
    filename: `golden.merged.${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.vhdx`,
    size_gb: totalGb,
    created_at: new Date().toISOString(),
    state: 'current',
    comment,
  };
  state.restore_points = [merged];
  saveState(state);
  res.json({ restore_points: state.restore_points });
});

app.put('/api/cache/ssd', (req, res) => {
  const body = req.body as Partial<SsdCacheConfig & { image_cache_mb?: number; game_cache_mb?: number; wb_pool_mb?: number }>;
  const ramGb = Number(body.server_physical_ram_gb ?? state.ssd_cache.server_physical_ram_gb);
  const maxPct = Math.min(75, Math.max(50, Number(body.max_ram_percent ?? state.ssd_cache.max_ram_percent)));
  const imgMb = Number(body.image_cache_mb ?? state.config.cache.image_cache_mb);
  const gameMb = Number(body.game_cache_mb ?? state.config.cache.game_cache_mb);
  const wbPoolMb = Number(body.wb_pool_mb ?? 16384);
  const guard = evaluateCacheGuardrail(ramGb, imgMb, gameMb, wbPoolMb, maxPct);
  if (!guard.withinLimit) {
    res.status(400).json({
      error: `Guardrail RAM terlampaui: ${(guard.requestedTotalMb / 1024).toFixed(1)} GB > ${(guard.maxAllowedMb / 1024).toFixed(1)} GB (maks ${maxPct}% dari ${ramGb} GB).`,
    });
    return;
  }
  state.ssd_cache = {
    ...state.ssd_cache,
    enabled: typeof body.enabled === 'boolean' ? body.enabled : state.ssd_cache.enabled,
    mode: body.mode ?? state.ssd_cache.mode,
    physical_disk: body.physical_disk ?? state.ssd_cache.physical_disk,
    size_gb: Number(body.size_gb ?? state.ssd_cache.size_gb),
    cluster_size_kb: body.cluster_size_kb === 32 ? 32 : 64,
    max_ram_percent: maxPct,
    low_memory_threshold_percent: Math.min(25, Math.max(5, Number(body.low_memory_threshold_percent ?? state.ssd_cache.low_memory_threshold_percent))),
    server_physical_ram_gb: ramGb,
  };
  saveState(state);
  res.json({ ssd_cache: state.ssd_cache, guardrail: guard });
});

app.put('/api/network/performance', (req, res) => {
  const body = req.body as Partial<NetworkPerformanceConfig>;
  state.network_performance = {
    jumbo_frames: typeof body.jumbo_frames === 'boolean' ? body.jumbo_frames : state.network_performance.jumbo_frames,
    mtu: Math.min(9000, Math.max(1500, Number(body.mtu ?? state.network_performance.mtu))),
    per_client_rate_limit_mbps: Math.max(0, Number(body.per_client_rate_limit_mbps ?? state.network_performance.per_client_rate_limit_mbps)),
    iscsi_mpio: typeof body.iscsi_mpio === 'boolean' ? body.iscsi_mpio : state.network_performance.iscsi_mpio,
    qos_priority: body.qos_priority === 'balanced' ? 'balanced' : 'iscsi',
  };
  saveState(state);
  res.json({ network_performance: state.network_performance });
});

app.get('/api/cache/stats', (_req, res) => {
  res.json(state.cache_stats);
});

app.get('/api/writeback/stats', (_req, res) => {
  const list = state.clients.map((c) => ({
    client_id: c.id,
    hostname: c.hostname,
    ram_used_mb: c.writeback_ram_mb,
    ssd_flushed_mb: c.writeback_ssd_mb,
    super_user: c.super_user,
    dirty_blocks: Math.round((c.writeback_ram_mb + c.writeback_ssd_mb) * 16),
  }));
  res.json(list);
});

app.get('/api/gamedisk/mapping', (_req, res) => {
  res.json({ gamedisk: state.gamedisk, gamesave: state.gamesave });
});

app.put('/api/gamedisk/mapping', (req, res) => {
  const gamedisk = Array.isArray(req.body?.gamedisk) ? (req.body.gamedisk as LunMapping[]) : [];
  const gamesave = req.body?.gamesave as LunMapping | undefined;
  if (!gamesave) {
    res.status(400).json({ error: 'GameSave LUN wajib disertakan.' });
    return;
  }
  const validation = validateLunMapping(gamedisk, gamesave);
  if (!validation.valid) {
    res.status(400).json({ error: 'Konfigurasi LUN tidak valid.', errors: validation.errors });
    return;
  }
  state.gamedisk = gamedisk.map((l) => ({ ...l, drive_letter: l.drive_letter.toUpperCase() }));
  state.gamesave = { ...gamesave, drive_letter: gamesave.drive_letter.toUpperCase() };
  for (const c of state.clients) {
    c.gamesave_path = `${state.gamesave.drive_letter}\\SaveGames\\${c.id}\\`;
  }
  saveState(state);
  res.json({ gamedisk: state.gamedisk, gamesave: state.gamesave, clients: state.clients });
});

app.get('/api/gamedisk/physical-disks', (_req, res) => {
  res.json({ disks: state.physical_disks });
});

app.post('/api/gamedisk/select', (req, res) => {
  const index = Number(req.body?.physical_disk_index);
  const label = String(req.body?.label ?? '').trim();
  const target = state.physical_disks.find((d) => d.index === index);
  if (!target) {
    res.status(404).json({ error: `PhysicalDrive${index} tidak ditemukan.` });
    return;
  }
  if (target.has_os_partition) {
    res.status(400).json({ error: 'Tidak dapat memilih disk yang berisi partisi OS server.' });
    return;
  }
  for (const d of state.physical_disks) {
    if (d.assigned_label?.startsWith('GameDisk-1')) d.assigned_label = null;
  }
  const assigned = label || 'GameDisk-1 (Competitive)';
  target.assigned_label = assigned;
  if (state.gamedisk.length > 0) {
    state.gamedisk[0].physical_disk = target.device_path;
    state.gamedisk[0].label = assigned;
  }
  saveState(state);
  res.json({ disks: state.physical_disks, gamedisk: state.gamedisk });
});

app.get('/api/redirect/rules', (_req, res) => {
  res.json(state.redirect_config);
});

app.put('/api/redirect/rules', (req, res) => {
  const body = req.body as Partial<RedirectConfig>;
  const cleanList = (arr: unknown, fallback: string[]) =>
    Array.isArray(arr)
      ? arr.map((item) => String(item).trim()).filter(Boolean)
      : fallback;

  state.redirect_config = {
    enabled: typeof body.enabled === 'boolean' ? body.enabled : state.redirect_config.enabled,
    shared_root: String(body.shared_root ?? state.redirect_config.shared_root).trim() || 'S:\\Shared',
    persist_root: String(body.persist_root ?? state.redirect_config.persist_root).trim() || 'S:\\Persist',
    saveslots_root: String(body.saveslots_root ?? state.redirect_config.saveslots_root).trim() || 'S:\\SaveSlots',
    shared_paths: cleanList(body.shared_paths, state.redirect_config.shared_paths),
    per_client_paths: cleanList(body.per_client_paths, state.redirect_config.per_client_paths),
    ignore_paths: cleanList(body.ignore_paths, state.redirect_config.ignore_paths),
    registry_keys: cleanList(body.registry_keys, state.redirect_config.registry_keys),
    auto_detect_markers: cleanList(body.auto_detect_markers, state.redirect_config.auto_detect_markers),
    imagemaker_exclude: cleanList(body.imagemaker_exclude, state.redirect_config.imagemaker_exclude),
  };
  saveState(state);
  res.json({ redirect_config: state.redirect_config });
});

app.get('/api/redirect/persist-usage', (_req, res) => {
  res.json({ items: buildPersistUsage(state.clients, state.redirect_config, 20) });
});

app.put('/api/config', (req, res) => {
  const next = req.body as Partial<ServerConfig>;
  if (next.boot) {
    const blk = Number(next.boot.tftp_block_size);
    const win = Number(next.boot.tftp_window_size);
    if (blk < 1428 || blk > 1468) {
      res.status(400).json({ error: 'TFTP block size harus antara 1428–1468 byte.' });
      return;
    }
    if (win < 1 || win > 64) {
      res.status(400).json({ error: 'TFTP window size harus antara 1–64.' });
      return;
    }
  }
  state.config = {
    ...state.config,
    ...next,
    server: { ...state.config.server, ...next.server },
    dhcp: { ...state.config.dhcp, ...next.dhcp },
    iscsi: { ...state.config.iscsi, ...next.iscsi },
    cache: { ...state.config.cache, ...next.cache },
    writeback: { ...state.config.writeback, ...next.writeback },
    boot: { ...state.config.boot, ...next.boot },
    driver: { ...state.config.driver, ...next.driver },
    image: { ...state.config.image, ...next.image },
    load_balancer: { ...state.config.load_balancer, ...next.load_balancer },
  };
  state.cache_stats.image_cache_mb = state.config.cache.image_cache_mb;
  state.cache_stats.game_cache_mb = state.config.cache.game_cache_mb;
  if (state.cache_stats.image_used_mb > state.cache_stats.image_cache_mb) {
    state.cache_stats.image_used_mb = state.cache_stats.image_cache_mb;
  }
  if (state.cache_stats.game_used_mb > state.cache_stats.game_cache_mb) {
    state.cache_stats.game_used_mb = state.cache_stats.game_cache_mb;
  }
  remapClientDrivers(state);
  saveState(state);
  res.json({ config: state.config, cache_stats: state.cache_stats, clients: state.clients });
});

app.get('/api/workspace/files', (_req, res) => {
  res.json({ files: listRustFiles(RUST_ROOT) });
});

app.get('/api/workspace/file', (req, res) => {
  const rel = String(req.query.path ?? '');
  const full = resolveRustFileSafe(rel);
  if (!full) {
    res.status(404).json({ error: 'File Rust workspace tidak ditemukan.' });
    return;
  }
  if (rel.toLowerCase().endsWith('.ico')) {
    const stat = fs.statSync(full);
    res.json({
      path: rel,
      content: `[Binary Windows Icon: ${rel} — ${stat.size} bytes, multi-size 16/32/48/256 px PNG-in-ICO]`,
    });
    return;
  }
  const content = fs.readFileSync(full, 'utf8');
  res.json({ path: rel, content });
});

app.get('/api/workspace/download', (_req, res) => {
  const files = listRustFiles(RUST_ROOT);
  const entries = files.map((f) => ({
    name: `arwan-diskless/${f.path}`,
    content: fs.readFileSync(path.join(RUST_ROOT, f.path)),
  }));
  const zip = buildZipBuffer(entries);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="arwan-diskless.zip"');
  res.setHeader('Content-Length', String(zip.length));
  res.send(zip);
});

const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(ROOT_DIR, 'dist'));

async function startServer() {
  if (isProd) {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api|\/boot).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Arwan Diskless control plane listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
