import React, { useState } from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import type {
  CacheMode,
  CacheStats,
  ClientRecord,
  DiskRole,
  LunMapping,
  PhysicalDiskInfo,
  ServerConfig,
  ServerDiskEntry,
  SsdCacheConfig,
} from '../types';
import {
  calculateScaleCachePreset,
  evaluateCacheGuardrail,
  formatMb,
  validateLunMapping,
} from '../lib/rustboot-logic';

interface StorageCacheViewProps {
  config: ServerConfig;
  cacheStats: CacheStats;
  clients: ClientRecord[];
  gamedisk: LunMapping[];
  gamesave: LunMapping;
  physicalDisks: PhysicalDiskInfo[];
  serverDisks: ServerDiskEntry[];
  ssdCache: SsdCacheConfig;
  onSaveMapping: (gamedisk: LunMapping[], gamesave: LunMapping) => Promise<void>;
  onSelectPhysicalDisk: (index: number, label: string) => Promise<void>;
  onApplyCachePreset: (imageCacheMb: number, gameCacheMb: number, wbPerClientMb: number) => Promise<void>;
  onSaveSsdCache: (payload: SsdCacheConfig & { image_cache_mb: number; game_cache_mb: number; wb_pool_mb: number }) => Promise<void>;
}

const RAM_PRESETS = [32, 64, 128, 256];
const SCALE_PRESETS = [5, 20, 50, 100, 200, 500];

const DISK_ROLE_LABELS: Record<DiskRole, string> = {
  image_disk: 'Image Disk',
  game_disk: 'Game Disk',
  writeback_disk: 'Write-Back Disk',
  gamesave_disk: 'GameSave Disk',
  ssd_cache: 'SSD Cache (Global)',
  backup_disk: 'Backup Disk',
  local_disk: 'Local Disk',
};

export function StorageCacheView({
  config,
  cacheStats,
  clients,
  gamedisk,
  gamesave,
  physicalDisks,
  serverDisks,
  ssdCache,
  onSaveMapping,
  onSelectPhysicalDisk,
  onApplyCachePreset,
  onSaveSsdCache,
}: StorageCacheViewProps) {
  const [cacheUiMode, setCacheUiMode] = useState<'easy' | 'advanced'>('easy');
  const [targetScale, setTargetScale] = useState(50);
  const [ramGb, setRamGb] = useState(ssdCache.server_physical_ram_gb || 128);
  const [wbPerClient, setWbPerClient] = useState(config.cache.writeback_ram_mb_per_client);
  const [imgCacheMb, setImgCacheMb] = useState(config.cache.image_cache_mb);
  const [gameCacheMb, setGameCacheMb] = useState(config.cache.game_cache_mb);
  const [wbPoolMb, setWbPoolMb] = useState(16384);
  const [ssdDraft, setSsdDraft] = useState<SsdCacheConfig>(ssdCache);

  const [draftDisks, setDraftDisks] = useState<LunMapping[]>(gamedisk);
  const [draftSave, setDraftSave] = useState<LunMapping>(gamesave);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const applyScalePreset = (clientsCount: number, nextRamGb = ramGb) => {
    setTargetScale(clientsCount);
    const preset = calculateScaleCachePreset(clientsCount, nextRamGb, wbPerClient);
    setImgCacheMb(preset.imageCacheMb);
    setGameCacheMb(preset.gameCacheMb);
    setWbPoolMb(preset.writebackPoolMb);
  };

  const guard = evaluateCacheGuardrail(
    ramGb,
    imgCacheMb,
    gameCacheMb,
    wbPoolMb,
    ssdDraft.max_ram_percent,
  );
  const imgW = Math.round((imgCacheMb / guard.physicalRamMb) * 100);
  const gameW = Math.round((gameCacheMb / guard.physicalRamMb) * 100);
  const wbW = Math.round((wbPoolMb / guard.physicalRamMb) * 100);
  const osW = Math.max(0, 100 - imgW - gameW - wbW);

  const updateDisk = (idx: number, patch: Partial<LunMapping>) => {
    setDraftDisks((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  };

  const addDisk = () => {
    const maxLun = draftDisks.reduce((m, d) => Math.max(m, d.lun), 0);
    const nextLetterCode = 71 + draftDisks.length;
    const nextLetter = `${String.fromCharCode(Math.min(89, nextLetterCode))}:`;
    setDraftDisks((prev) => [
      ...prev,
      {
        lun: maxLun + 1,
        physical_disk: `\\\\.\\PhysicalDrive${maxLun + 2}`,
        drive_letter: nextLetter,
        label: `GameDisk-${maxLun + 1}`,
        mode: 'shared_writeback',
      },
    ]);
  };

  const handleSaveLun = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const check = validateLunMapping(draftDisks, draftSave);
    if (!check.valid) {
      setError(Object.values(check.errors)[0] ?? 'Mapping LUN tidak valid.');
      return;
    }
    setSaving(true);
    try {
      await onSaveMapping(draftDisks, draftSave);
      setNotice('Mapping GameDisk & GameSave LUN berhasil disimpan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan mapping LUN.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveUnifiedCache = async () => {
    setError(null);
    setNotice(null);
    if (!guard.withinLimit) {
      setError(
        `Guardrail RAM terlampaui (${guard.utilizationPercent}% > ${ssdDraft.max_ram_percent}%). Kurangi ukuran cache agar Windows & iSCSI aman.`,
      );
      return;
    }
    setSaving(true);
    try {
      await onApplyCachePreset(imgCacheMb, gameCacheMb, wbPerClient);
      await onSaveSsdCache({
        ...ssdDraft,
        server_physical_ram_gb: ramGb,
        image_cache_mb: imgCacheMb,
        game_cache_mb: gameCacheMb,
        wb_pool_mb: wbPoolMb,
      });
      setNotice(`Unified Cache Manager disimpan (mode ${ssdDraft.mode}, alokasi RAM ${guard.utilizationPercent}%).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi cache.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Storage, Disk Type &amp; Unified Cache</h1>
        <p className="mt-1 text-sm text-slate-600">
          Alokasi hybrid RAM + SSD Cache global dengan guardrail aman maksimal <span className="font-mono text-xs text-slate-800">{ssdDraft.max_ram_percent}%</span> RAM fisik dan watchdog otomatis (<span className="font-mono text-xs text-slate-800">GlobalMemoryStatusEx</span>).
        </p>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Unified Cache Manager (Easy / Advanced + SSD Tier-2 + 75% Guardrail) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Unified Cache Manager (RAM + SSD)</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Cache aktif: Image <span className="font-mono">{formatMb(cacheStats.image_cache_mb)}</span> · Game Global <span className="font-mono">{formatMb(cacheStats.game_cache_mb)}</span> · Watchdog trim di bawah <span className="font-mono">{ssdDraft.low_memory_threshold_percent}%</span> RAM bebas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {([
                ['easy', 'Easy (Wizard)'],
                ['advanced', 'Advanced'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCacheUiMode(key)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    cacheUiMode === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Scale & Physical RAM Presets */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <div className="text-xs font-medium text-slate-700">Target Jumlah Client</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {SCALE_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => applyScalePreset(n, ramGb)}
                  className={`rounded-md px-2.5 py-1.5 font-mono text-xs font-medium tabular-nums whitespace-nowrap ${
                    targetScale === n
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {n} PC
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-700">RAM Fisik Server</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {RAM_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setRamGb(preset);
                    applyScalePreset(targetScale, preset);
                  }}
                  className={`rounded-md px-2.5 py-1.5 font-mono text-xs font-medium tabular-nums whitespace-nowrap ${
                    ramGb === preset
                      ? 'bg-[#C2410C] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {preset} GB
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Stacked proportional RAM bar with 75% marker */}
        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700">
              Total Alokasi RAM Cache:{' '}
              <span className={`font-mono font-semibold tabular-nums ${guard.withinLimit ? 'text-slate-900' : 'text-rose-700'}`}>
                {formatMb(guard.requestedTotalMb)} ({guard.utilizationPercent}%)
              </span>
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              Batas aman {ssdDraft.max_ram_percent}% = {formatMb(guard.maxAllowedMb)}
            </span>
          </div>
          <div className="relative flex h-4 w-full overflow-hidden rounded-lg bg-slate-100">
            <div className="bg-[#C2410C]" style={{ width: `${Math.min(100, imgW)}%` }} />
            <div className="bg-slate-800" style={{ width: `${Math.min(100, gameW)}%` }} />
            <div className="bg-amber-600" style={{ width: `${Math.min(100, wbW)}%` }} />
            <div className="bg-slate-300" style={{ width: `${Math.min(100, osW)}%` }} />
            <div
              className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-rose-600"
              style={{ left: `${ssdDraft.max_ram_percent}%` }}
              title={`Guardrail ${ssdDraft.max_ram_percent}%`}
            />
          </div>

          {!guard.withinLimit && (
            <div className="mt-2.5 flex items-center gap-2 rounded-lg bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>
                Melebihi guardrail {ssdDraft.max_ram_percent}% RAM fisik ({formatMb(guard.requestedTotalMb)} &gt; {formatMb(guard.maxAllowedMb)}). Turunkan ukuran cache agar OS tidak OOM.
              </span>
            </div>
          )}

          <div className="mt-4 grid grid-cols-2 gap-4 text-xs lg:grid-cols-4">
            <div>
              <div className="flex items-center gap-2 text-slate-500">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#C2410C]" />
                <span>Image Read Cache</span>
              </div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {formatMb(imgCacheMb)}
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2 text-slate-500">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-800" />
                <span>Game Cache (Global)</span>
              </div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {formatMb(gameCacheMb)}
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2 text-slate-500">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-600" />
                <span>Write-Back RAM Pool</span>
              </div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {formatMb(wbPoolMb)}
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2 text-slate-500">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-300" />
                <span>Cadangan OS Server</span>
              </div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {formatMb(Math.max(0, guard.physicalRamMb - guard.requestedTotalMb))}
              </div>
            </div>
          </div>
        </div>

        {/* Advanced Manual Override */}
        {cacheUiMode === 'advanced' && (
          <div className="mt-5 grid grid-cols-1 gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-3">
            <div>
              <label htmlFor="adv-img" className="block text-xs font-medium text-slate-700">Image Cache (MB)</label>
              <input
                id="adv-img"
                type="number"
                step={256}
                min={512}
                value={imgCacheMb}
                onChange={(e) => setImgCacheMb(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label htmlFor="adv-game" className="block text-xs font-medium text-slate-700">Game Cache Global (MB)</label>
              <input
                id="adv-game"
                type="number"
                step={512}
                min={1024}
                value={gameCacheMb}
                onChange={(e) => setGameCacheMb(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label htmlFor="adv-wb" className="block text-xs font-medium text-slate-700">Write-Back Pool (MB)</label>
              <input
                id="adv-wb"
                type="number"
                step={512}
                min={1024}
                value={wbPoolMb}
                onChange={(e) => setWbPoolMb(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs"
              />
            </div>
          </div>
        )}

        {/* SSD Cache Tier-2 Global Controls */}
        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="cache-mode" className="block text-xs font-medium text-slate-700">Mode Cache</label>
            <select
              id="cache-mode"
              value={ssdDraft.mode}
              onChange={(e) => setSsdDraft({ ...ssdDraft, mode: e.target.value as CacheMode })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="tiered">Tiered (RAM + SSD)</option>
              <option value="ram_only">RAM Only</option>
              <option value="ssd_only">SSD Only</option>
            </select>
          </div>
          <div>
            <label htmlFor="ssd-disk" className="block text-xs font-medium text-slate-700">SSD Cache Global</label>
            <input
              id="ssd-disk"
              value={ssdDraft.physical_disk}
              onChange={(e) => setSsdDraft({ ...ssdDraft, physical_disk: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
          <div>
            <label htmlFor="ssd-size" className="block text-xs font-medium text-slate-700">Ukuran SSD (GB)</label>
            <input
              id="ssd-size"
              type="number"
              min={64}
              value={ssdDraft.size_gb}
              onChange={(e) => setSsdDraft({ ...ssdDraft, size_gb: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
          <div>
            <label htmlFor="ssd-cluster" className="block text-xs font-medium text-slate-700">Cluster Size</label>
            <select
              id="ssd-cluster"
              value={ssdDraft.cluster_size_kb}
              onChange={(e) => setSsdDraft({ ...ssdDraft, cluster_size_kb: Number(e.target.value) === 32 ? 32 : 64 })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
            >
              <option value={32}>32 KB</option>
              <option value={64}>64 KB</option>
            </select>
          </div>
          <div className="flex flex-col justify-end">
            <label className="mb-1.5 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={ssdDraft.enabled}
                onChange={(e) => setSsdDraft({ ...ssdDraft, enabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 accent-[#C2410C]"
              />
              <span>Aktifkan SSD Tier-2</span>
            </label>
          </div>
        </div>

        <div className="mt-5 flex flex-col justify-between gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <label htmlFor="wb-slider" className="font-medium text-slate-700">
              Buffer RAM/client:
            </label>
            <select
              id="wb-slider"
              value={wbPerClient}
              onChange={(e) => setWbPerClient(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs"
            >
              <option value={256}>256 MB</option>
              <option value={512}>512 MB</option>
              <option value={768}>768 MB</option>
              <option value={1024}>1024 MB</option>
            </select>
            <span>
              Flush ke SSD <span className="font-mono text-slate-800">{config.cache.writeback_ssd_path}</span>
            </span>
          </div>
          <button
            type="button"
            disabled={saving || !guard.withinLimit}
            onClick={handleSaveUnifiedCache}
            className="shrink-0 rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-medium text-white hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap"
          >
            Simpan Cache &amp; config.toml
          </button>
        </div>
      </section>

      {/* Disk Type Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">Tabel Tipe Disk Server</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Pisahkan Image Disk, Game Disk, Write-Back Disk, GameSave Disk, SSD Cache khusus, dan Backup Disk agar I/O stabil.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="px-5 py-3 font-medium">Server Drive</th>
                <th className="px-4 py-3 font-medium">Client Mapping</th>
                <th className="px-4 py-3 font-medium">Disk Fisik &amp; Model</th>
                <th className="px-4 py-3 font-medium">Disk Type</th>
                <th className="px-5 py-3 font-medium text-right">Kosong / Kapasitas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {serverDisks.map((disk) => (
                <tr key={disk.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-mono font-semibold text-slate-900">{disk.drive_letter}</td>
                  <td className="px-4 py-3 font-mono text-slate-700">{disk.client_drive_letter}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{disk.model}</div>
                    <div className="font-mono text-[11px] text-slate-500">{disk.physical_disk}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`font-medium ${
                        disk.role === 'ssd_cache'
                          ? 'text-[#C2410C]'
                          : disk.role === 'gamesave_disk'
                            ? 'text-emerald-700'
                            : 'text-slate-700'
                      }`}
                    >
                      {DISK_ROLE_LABELS[disk.role]}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                    {disk.free_gb} / {disk.capacity_gb} GB
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Physical Disk Selector */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="text-base font-semibold text-slate-900">Select Physical Disk — GameDisk-1 (D:)</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Pilih disk fisik server untuk raw block passthrough read-only ke seluruh client. Disk OS server otomatis dikunci.
          </p>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {physicalDisks.map((disk) => {
            const isSelected = gamedisk[0]?.physical_disk === disk.device_path;
            return (
              <div
                key={disk.index}
                className={`flex items-center justify-between gap-3 rounded-lg p-3.5 ${
                  isSelected ? 'bg-[#FFF7ED]' : 'bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">{disk.device_path}</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {disk.size_gb} GB · {disk.bus_type}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-600">{disk.model}</div>
                  {disk.assigned_label && (
                    <div className="mt-1 text-[11px] font-medium text-[#9A3412]">{disk.assigned_label}</div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={disk.has_os_partition || isSelected || saving}
                  onClick={async () => {
                    setSaving(true);
                    setError(null);
                    setNotice(null);
                    try {
                      await onSelectPhysicalDisk(disk.index, 'GameDisk-1 (Competitive)');
                      setDraftDisks((prev) =>
                        prev.map((item, i) => (i === 0 ? { ...item, physical_disk: disk.device_path } : item)),
                      );
                      setNotice(`${disk.device_path} dipilih sebagai GameDisk-1 (D:).`);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Gagal memilih disk.');
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    disk.has_os_partition
                      ? 'cursor-not-allowed bg-slate-200 text-slate-500'
                      : isSelected
                        ? 'bg-[#C2410C] text-white'
                        : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {disk.has_os_partition ? 'Disk OS' : isSelected ? 'Terpilih' : 'Pilih'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* LUN Mapping Editor */}
      <form onSubmit={handleSaveLun} className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Mapping LUN GameDisk &amp; GameSave</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              LUN 0 dicadangkan untuk OS (<span className="font-mono">golden.vhdx</span> → C:). Setiap GameSave menulis ke <span className="font-mono">{draftSave.drive_letter}\SaveGames\&lt;client_id&gt;\</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={addDisk}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah GameDisk
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {draftDisks.map((disk, idx) => (
            <div key={`${disk.lun}-${idx}`} className="grid grid-cols-1 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-12 sm:items-center">
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-500">LUN</label>
                <input
                  type="number"
                  min={1}
                  value={disk.lun}
                  onChange={(e) => updateDisk(idx, { lun: Number(e.target.value) })}
                  className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-500">Drive</label>
                <input
                  value={disk.drive_letter}
                  onChange={(e) => updateDisk(idx, { drive_letter: e.target.value.toUpperCase() })}
                  className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-500">Physical Disk</label>
                <input
                  value={disk.physical_disk}
                  onChange={(e) => updateDisk(idx, { physical_disk: e.target.value })}
                  className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] text-slate-500">Label</label>
                <input
                  value={disk.label}
                  onChange={(e) => updateDisk(idx, { label: e.target.value })}
                  className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="flex justify-end sm:col-span-1 sm:pt-4">
                <button
                  type="button"
                  onClick={() => setDraftDisks((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={`Hapus ${disk.label}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}

          {/* Persistent GameSave LUN */}
          <div className="grid grid-cols-1 gap-3 rounded-lg bg-emerald-50/70 p-3 sm:grid-cols-12 sm:items-center">
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-emerald-800">GameSave LUN</label>
              <input
                type="number"
                min={1}
                value={draftSave.lun}
                onChange={(e) => setDraftSave((prev) => ({ ...prev, lun: Number(e.target.value) }))}
                className="mt-0.5 w-full rounded border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-emerald-800">Drive</label>
              <input
                value={draftSave.drive_letter}
                onChange={(e) => setDraftSave((prev) => ({ ...prev, drive_letter: e.target.value.toUpperCase() }))}
                className="mt-0.5 w-full rounded border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] text-emerald-800">Physical Disk</label>
              <input
                value={draftSave.physical_disk}
                onChange={(e) => setDraftSave((prev) => ({ ...prev, physical_disk: e.target.value }))}
                className="mt-0.5 w-full rounded border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div className="sm:col-span-5">
              <label className="block text-[11px] text-emerald-800">Mode Penyimpanan</label>
              <div className="mt-1.5 text-xs font-medium text-emerald-900">
                Persisten (bypass writeback reset, folder terpisah per client)
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            Simpan Mapping LUN
          </button>
        </div>
      </form>

      {/* Writeback Buffer per Client Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">Statistik Writeback per Client</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="px-6 py-3 font-medium">Client</th>
                <th className="px-6 py-3 font-medium">Kebijakan</th>
                <th className="px-6 py-3 font-medium text-right">Buffer RAM</th>
                <th className="px-6 py-3 font-medium text-right">Flush SSD</th>
                <th className="px-6 py-3 font-medium text-right">GameSave ({gamesave.drive_letter})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {clients.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-6 py-3 font-medium text-slate-900">{c.hostname}</td>
                  <td className="px-6 py-3 text-slate-600">
                    {c.super_user ? 'Super User (dipertahankan)' : 'Reset saat reboot'}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-800">
                    {c.writeback_ram_mb} MB
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-800">
                    {c.writeback_ssd_mb} MB
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-emerald-700">
                    {formatMb(c.gamesave_size_mb)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
