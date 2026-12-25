import React, { useCallback, useEffect, useState } from 'react';
import { Download, Menu } from 'lucide-react';
import type {
  DriverClass,
  DriverStage,
  LunMapping,
  MountMode,
  NetworkPerformanceConfig,
  RedirectConfig,
  ServerConfig,
  ServerStateSnapshot,
  SsdCacheConfig,
} from './types';
import { evaluateAntiCheatReadiness } from './lib/rustboot-logic';
import { Sidebar, type NavTab } from './components/Sidebar';
import { OverviewView } from './components/OverviewView';
import { ClientsView } from './components/ClientsView';
import { AntiCheatView } from './components/AntiCheatView';
import { ImagesView } from './components/ImagesView';
import { DriversView } from './components/DriversView';
import { StorageCacheView } from './components/StorageCacheView';
import { RedirectView } from './components/RedirectView';
import { BootConfigView } from './components/BootConfigView';
import { RustSourceView } from './components/RustSourceView';

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Ringkasan',
  clients: 'Client Diskless',
  anticheat: 'Anti-Cheat Ready',
  images: 'Golden Image',
  drivers: 'Driver Layer',
  storage: 'Storage & Cache',
  redirect: 'Redirect & Registry',
  boot: 'Boot & Config',
  source: 'Source Rust',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [state, setState] = useState<ServerStateSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as ServerStateSnapshot;
      setState(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat state server.');
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleToggleSuperUser = async (id: string, enabled: boolean) => {
    const res = await fetch(`/api/clients/${encodeURIComponent(id)}/super-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) throw new Error('Gagal mengubah status Super User.');
    await loadState();
  };

  const handleCommit = async (id: string, notes: string) => {
    const res = await fetch(`/api/clients/${encodeURIComponent(id)}/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes }),
    });
    if (!res.ok) throw new Error('Gagal commit writeback ke golden image.');
    await loadState();
  };

  const handleDiscard = async (id: string) => {
    const res = await fetch(`/api/clients/${encodeURIComponent(id)}/discard`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Gagal membuang writeback.');
    await loadState();
  };

  const handleReboot = async (id: string): Promise<{ writeback_reset: boolean }> => {
    const res = await fetch(`/api/clients/${encodeURIComponent(id)}/reboot`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Gagal mensimulasikan reboot.');
    const data = (await res.json()) as { writeback_reset: boolean };
    await loadState();
    return data;
  };

  const handleAddClient = async (payload: {
    hostname: string;
    mac: string;
    ip: string;
    nic_vendor_id: string;
    nic_device_id: string;
    cpu: string;
    gpu: string;
    motherboard: string;
    ram_gb: number;
  }) => {
    const res = await fetch('/api/clients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hostname: payload.hostname,
        mac: payload.mac,
        ip: payload.ip,
        hardware: {
          cpu: payload.cpu,
          gpu: payload.gpu,
          motherboard: payload.motherboard,
          ram_gb: payload.ram_gb,
          nic_vendor_id: payload.nic_vendor_id,
          nic_device_id: payload.nic_device_id,
          nic_name: `NIC ${payload.nic_vendor_id.toUpperCase()}:${payload.nic_device_id.toUpperCase()}`,
        },
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal menambah client.');
    }
    await loadState();
  };

  const handleRollback = async (version: string) => {
    const res = await fetch('/api/images/rollback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version }),
    });
    if (!res.ok) throw new Error('Gagal melakukan rollback.');
    await loadState();
  };

  const handleMountImage = async (restorePointId: string, driveLetter: string, mode: MountMode) => {
    const res = await fetch('/api/images/mount', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restore_point_id: restorePointId, drive_letter: driveLetter, mode }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal mount image.');
    }
    await loadState();
  };

  const handleDismountImage = async (commit: boolean, comment: string) => {
    const res = await fetch('/api/images/dismount', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commit, comment }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal dismount image.');
    }
    await loadState();
  };

  const handleApplyRestorePoint = async (id: string) => {
    const res = await fetch(`/api/images/restore-points/${encodeURIComponent(id)}/apply`, {
      method: 'POST',
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal apply restore point.');
    }
    await loadState();
  };

  const handleUpdateRestorePointComment = async (id: string, comment: string) => {
    const res = await fetch(`/api/images/restore-points/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ comment }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal memperbarui komentar.');
    }
    await loadState();
  };

  const handleDeleteRestorePoint = async (id: string) => {
    const res = await fetch(`/api/images/restore-points/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal menghapus restore point.');
    }
    await loadState();
  };

  const handleMergeRestorePoints = async (comment: string) => {
    const res = await fetch('/api/images/restore-points/merge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ comment }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal merge restore point.');
    }
    await loadState();
  };

  const handleUploadDriver = async (payload: {
    vendor_id: string;
    device_id: string;
    name: string;
    class: DriverClass;
    applicable_stage: DriverStage;
    hvci_compatible: boolean;
    version: string;
    inf_path: string;
  }) => {
    const res = await fetch('/api/drivers/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal mengunggah paket driver.');
    }
    await loadState();
  };

  const handleApproveDriver = async (id: string) => {
    const res = await fetch(`/api/drivers/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal approve driver.');
    }
    await loadState();
  };

  const handleRejectDriver = async (id: string) => {
    const res = await fetch(`/api/drivers/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal menolak driver.');
    }
    await loadState();
  };

  const handleDeleteDriver = async (id: string) => {
    const res = await fetch(`/api/drivers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Gagal menghapus driver.');
    await loadState();
  };

  const handleToggleHvciFilter = async (enabled: boolean) => {
    if (!state) return;
    await handleSaveConfig({
      ...state.config,
      driver: { ...state.config.driver, hvci_filter: enabled },
    });
  };

  const handleSaveMapping = async (gamedisk: LunMapping[], gamesave: LunMapping) => {
    const res = await fetch('/api/gamedisk/mapping', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gamedisk, gamesave }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal menyimpan mapping LUN.');
    }
    await loadState();
  };

  const handleSaveConfig = async (next: ServerConfig) => {
    const res = await fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal menyimpan konfigurasi.');
    }
    await loadState();
  };

  const handleSaveSsdCache = async (
    payload: SsdCacheConfig & { image_cache_mb: number; game_cache_mb: number; wb_pool_mb: number },
  ) => {
    const res = await fetch('/api/cache/ssd', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal menyimpan SSD Cache & Guardrail.');
    }
    await loadState();
  };

  const handleSaveNetworkPerformance = async (next: NetworkPerformanceConfig) => {
    const res = await fetch('/api/network/performance', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal menyimpan performa jaringan.');
    }
    await loadState();
  };

  const handleSaveRedirect = async (next: RedirectConfig) => {
    const res = await fetch('/api/redirect/rules', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal menyimpan aturan redirect.');
    }
    await loadState();
  };

  const handleSelectPhysicalDisk = async (index: number, label: string) => {
    const res = await fetch('/api/gamedisk/select', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ physical_disk_index: index, label }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? 'Gagal memilih physical disk.');
    }
    await loadState();
  };

  const handleApplyCachePreset = async (
    imageCacheMb: number,
    gameCacheMb: number,
    wbPerClientMb: number,
  ) => {
    if (!state) return;
    await handleSaveConfig({
      ...state.config,
      cache: {
        ...state.config.cache,
        image_cache_mb: imageCacheMb,
        game_cache_mb: gameCacheMb,
        writeback_ram_mb_per_client: wbPerClientMb,
      },
    });
  };

  const pendingSuperCount = state ? state.clients.filter((c) => c.super_user).length : 0;
  const unmatchedNicCount = state ? state.clients.filter((c) => c.matched_nic_driver === null).length : 0;
  const blockedAntiCheatCount = state
    ? state.clients.filter((c) => evaluateAntiCheatReadiness(c).verdict === 'blocked').length
    : 0;

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <Sidebar
        activeTab={activeTab}
        onSelect={setActiveTab}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        pendingSuperCount={pendingSuperCount}
        unmatchedNicCount={unmatchedNicCount}
        blockedAntiCheatCount={blockedAntiCheatCount}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean single-row top header bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka navigasi"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 truncate text-sm">
              <span className="hidden text-slate-500 sm:inline">Arwan Diskless</span>
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 whitespace-nowrap">{TAB_TITLES[activeTab]}</span>
            </div>
          </div>

          <a
            href="/api/workspace/download"
            download="arwan-diskless.zip"
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#C2410C] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#9A3412] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh arwan-diskless.zip</span>
          </a>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 p-4 sm:p-8">
          {error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
              <div className="font-semibold">Tidak dapat terhubung ke API Arwan Diskless</div>
              <p className="mt-1">{error}</p>
              <button
                type="button"
                onClick={loadState}
                className="mt-3 rounded-lg bg-rose-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-900"
              >
                Coba Lagi
              </button>
            </div>
          ) : !state ? (
            <div className="space-y-4">
              <div className="h-10 w-72 animate-pulse rounded-lg bg-slate-200" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
                ))}
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && <OverviewView state={state} onNavigate={setActiveTab} />}
              {activeTab === 'clients' && (
                <ClientsView
                  clients={state.clients}
                  gamedisk={state.gamedisk}
                  gamesave={state.gamesave}
                  onToggleSuperUser={handleToggleSuperUser}
                  onCommit={handleCommit}
                  onDiscard={handleDiscard}
                  onReboot={handleReboot}
                  onAddClient={handleAddClient}
                />
              )}
              {activeTab === 'anticheat' && <AntiCheatView clients={state.clients} />}
              {activeTab === 'images' && (
                <ImagesView
                  images={state.images}
                  clients={state.clients}
                  restorePoints={state.restore_points}
                  mountedImage={state.mounted_image}
                  maxVersions={state.config.image.max_versions}
                  snapshotBeforeUpdate={state.config.image.snapshot_before_update}
                  onRollback={handleRollback}
                  onCommit={handleCommit}
                  onDiscard={handleDiscard}
                  onMountImage={handleMountImage}
                  onDismountImage={handleDismountImage}
                  onApplyRestorePoint={handleApplyRestorePoint}
                  onUpdateRestorePointComment={handleUpdateRestorePointComment}
                  onDeleteRestorePoint={handleDeleteRestorePoint}
                  onMergeRestorePoints={handleMergeRestorePoints}
                />
              )}
              {activeTab === 'drivers' && (
                <DriversView
                  drivers={state.drivers}
                  clients={state.clients}
                  hvciFilter={state.config.driver.hvci_filter}
                  onToggleHvciFilter={handleToggleHvciFilter}
                  onUploadDriver={handleUploadDriver}
                  onApproveDriver={handleApproveDriver}
                  onRejectDriver={handleRejectDriver}
                  onDeleteDriver={handleDeleteDriver}
                />
              )}
              {activeTab === 'storage' && (
                <StorageCacheView
                  config={state.config}
                  cacheStats={state.cache_stats}
                  clients={state.clients}
                  gamedisk={state.gamedisk}
                  gamesave={state.gamesave}
                  physicalDisks={state.physical_disks}
                  serverDisks={state.server_disks}
                  ssdCache={state.ssd_cache}
                  onSaveMapping={handleSaveMapping}
                  onSelectPhysicalDisk={handleSelectPhysicalDisk}
                  onApplyCachePreset={handleApplyCachePreset}
                  onSaveSsdCache={handleSaveSsdCache}
                />
              )}
              {activeTab === 'redirect' && (
                <RedirectView
                  config={state.redirect_config}
                  clients={state.clients}
                  onSaveRedirect={handleSaveRedirect}
                />
              )}
              {activeTab === 'boot' && (
                <BootConfigView
                  config={state.config}
                  networkPerformance={state.network_performance}
                  clients={state.clients}
                  gamedisk={state.gamedisk}
                  gamesave={state.gamesave}
                  onSaveConfig={handleSaveConfig}
                  onSaveNetworkPerformance={handleSaveNetworkPerformance}
                />
              )}
              {activeTab === 'source' && <RustSourceView />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
