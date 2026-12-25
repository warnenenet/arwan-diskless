import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { ServerStateSnapshot } from '../types';
import { computeClusterDistribution, formatMb } from '../lib/rustboot-logic';
import type { NavTab } from './Sidebar';

interface HealthPayload {
  status: 'ok' | 'degraded' | 'error';
  brand: string;
  version: string;
  uptime_sec: number;
  services: Record<string, string>;
  memory: { total_mb: number; free_mb: number; cache_allocated_mb: number; guardrail_ok: boolean };
  storage: { image_disk: string; game_disks: string[]; writeback_disk: string; gamesave_disk: string };
}

interface OverviewViewProps {
  state: ServerStateSnapshot;
  onNavigate: (tab: NavTab) => void;
}

const BOOT_STEPS = [
  { step: '01', title: 'BIOS Fast Boot', detail: 'UEFI + TPM 2.0 init (~0.5s)' },
  { step: '02', title: 'DHCP / ProxyDHCP', detail: 'Port 67 · SANBOOT RFC 4173' },
  { step: '03', title: 'TFTP Optimized', detail: 'Port 69 · blksize 1468 / win 16' },
  { step: '04', title: 'iPXE Signed Shim', detail: 'IPv4-only · MS UEFI CA' },
  { step: '05', title: 'iSCSI Multi-LUN', detail: 'Port 3260 · LUN 0/1/2/10' },
  { step: '06', title: 'WinPE drvload', detail: 'Auto NIC HWID injection' },
  { step: '07', title: 'Agent Client', detail: 'Lapor HWID · Map D/E/S · TPM' },
];

export function OverviewView({ state, onNavigate }: OverviewViewProps) {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => r.json())
      .then((d: HealthPayload) => {
        if (active) setHealth(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [state.config.cache.game_cache_mb, state.config.cache.image_cache_mb, state.config.load_balancer.enabled]);

  const activeImage = state.images.find((i) => i.active);
  const onlineClients = state.clients.filter((c) => c.status !== 'offline');
  const avgBoot =
    onlineClients.length > 0
      ? (onlineClients.reduce((acc, c) => acc + c.last_boot_seconds, 0) / onlineClients.length).toFixed(1)
      : '0.0';
  const pendingSuper = state.clients.filter((c) => c.super_user);
  const unmatchedNic = state.clients.filter((c) => c.matched_nic_driver === null);
  const cluster = computeClusterDistribution(
    state.target_total_clients,
    state.config.load_balancer.backend_servers,
  );

  const imagePct = Math.min(100, Math.round((state.cache_stats.image_used_mb / Math.max(1, state.cache_stats.image_cache_mb)) * 100));
  const gamePct = Math.min(100, Math.round((state.cache_stats.game_used_mb / Math.max(1, state.cache_stats.game_cache_mb)) * 100));

  return (
    <div className="space-y-8">
      {/* Summary Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance]">
            Kontrol Server Full Diskless Gaming
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Arsitektur native Rust Windows Service untuk boot Windows 11 tanpa disk lokal dengan target 30–60 detik,
            UEFI Secure Boot, TPM 2.0, HVCI, GameDisk bersama, dan GameSave persisten.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
          <span className="font-mono tabular-nums text-slate-700">{state.config.server.name}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{state.config.server.listen_ip}</span>
          <span aria-hidden="true">·</span>
          <span>iSCSI :{state.config.iscsi.port}</span>
        </div>
      </div>

      {/* KPI Row — clean border grid, single elevation */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Client Aktif Terdaftar</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-semibold tabular-nums text-slate-900">
              {onlineClients.length}
            </span>
            <span className="text-xs text-slate-500">/ {state.clients.length} node demo</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Kapasitas klaster: {state.target_total_clients} client
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Rata-rata Waktu Boot</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-semibold tabular-nums text-slate-900">
              {avgBoot}s
            </span>
            <span className="text-xs font-medium text-emerald-700">Dalam target 30–60s</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            iPXE {state.config.boot.ipv4_only ? 'IPv4-only aktif' : 'IPv4 + IPv6'} · TFTP {state.config.boot.tftp_block_size}B
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Hit Rate RAM Cache</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-semibold tabular-nums text-slate-900">
              {state.cache_stats.hit_rate_percent.toFixed(1)}%
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {state.cache_stats.throughput_mbps} Mbps
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Image {imagePct}% · GameDisk {gamePct}% (DashMap lock-free)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Golden Image Aktif</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-semibold tabular-nums text-slate-900">
              {activeImage?.version ?? '—'}
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {activeImage?.size_gb ?? 0} GB
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Retensi {state.images.length}/{state.config.image.max_versions} versi · Rollback siap
          </div>
        </div>
      </div>

      {/* Actionable Operational Notices */}
      {(pendingSuper.length > 0 || unmatchedNic.length > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {pendingSuper.length > 0 && (
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/70 p-5 sm:flex-row sm:items-center">
              <div>
                <div className="text-sm font-semibold text-amber-900">
                  {pendingSuper.length} client dalam mode Super User
                </div>
                <p className="mt-1 text-xs text-amber-800">
                  Writeback {pendingSuper.map((c) => c.hostname).join(', ')} dipertahankan sampai admin memilih Save atau Discard ke golden image.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('clients')}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-amber-950 whitespace-nowrap"
              >
                Tinjau Client
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {unmatchedNic.length > 0 && (
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50/70 p-5 sm:flex-row sm:items-center">
              <div>
                <div className="text-sm font-semibold text-rose-900">
                  {unmatchedNic.length} NIC belum memiliki driver WinPE cocok
                </div>
                <p className="mt-1 font-mono text-xs text-rose-800">
                  {unmatchedNic
                    .map((c) => `${c.hostname} (${c.hardware.nic_vendor_id}:${c.hardware.nic_device_id})`)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('drivers')}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-rose-800 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-rose-900 whitespace-nowrap"
              >
                Kelola Driver
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Boot Pipeline Flow */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <h2 className="text-base font-semibold text-slate-900">Alur Boot Client (Target 30–60 Detik)</h2>
          <span className="text-xs text-slate-500">UEFI · Secure Boot · TPM 2.0 · HVCI</span>
        </div>
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7">
          {BOOT_STEPS.map((item) => (
            <div key={item.step} className="rounded-lg bg-slate-50 p-3.5">
              <div className="font-mono text-xs font-semibold tabular-nums text-[#C2410C]">{item.step}</div>
              <div className="mt-1.5 text-sm font-semibold text-slate-900">{item.title}</div>
              <div className="mt-1 text-xs leading-snug text-slate-500">{item.detail}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Split: 500-Client Cluster Topology + LUN & Cache Snapshot */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">Topologi Multi-Server (500 Client)</h2>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              VIP {state.config.load_balancer.vip}
            </span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            Load balancer ({state.config.load_balancer.enabled ? 'LVS/IPVS atau Windows NLB aktif' : 'Mode single server'}) membagi sesi iSCSI secara merata. Rekomendasi kapasitas ~150–200 client per server (128GB DDR5, 2×10GbE, 3×NVMe WB).
          </p>
          <div className="mt-5 space-y-4">
            {cluster.map((node) => {
              const pct = Math.min(100, Math.round((node.clients / 200) * 100));
              return (
                <div key={node.ip}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-900">
                      {node.name} <span className="font-mono text-slate-500">({node.ip})</span>
                    </span>
                    <span className={`font-mono font-medium tabular-nums ${node.overloaded ? 'text-rose-700' : 'text-slate-700'}`}>
                      {node.clients} / 200 client
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${node.overloaded ? 'bg-rose-600' : 'bg-[#C2410C]'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-auto pt-5">
            <button
              type="button"
              onClick={() => onNavigate('boot')}
              className="text-xs font-medium text-[#C2410C] hover:underline"
            >
              Atur load balancer &amp; config.toml →
            </button>
          </div>
        </section>

        <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">Skema LUN iSCSI &amp; Cache RAM</h2>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              QD {state.config.iscsi.queue_depth}
            </span>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">LUN</th>
                  <th className="py-2 pr-3 font-medium">Drive</th>
                  <th className="py-2 pr-3 font-medium">Label</th>
                  <th className="py-2 text-right font-medium">Kebijakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="h-10">
                  <td className="pr-3 font-mono tabular-nums text-slate-900">LUN 0</td>
                  <td className="pr-3 font-mono text-slate-700">C:</td>
                  <td className="pr-3 text-slate-700">{activeImage?.filename ?? 'golden.vhdx'}</td>
                  <td className="text-right text-slate-600">Reset per reboot</td>
                </tr>
                {state.gamedisk.map((l) => (
                  <tr key={l.lun} className="h-10">
                    <td className="pr-3 font-mono tabular-nums text-slate-900">LUN {l.lun}</td>
                    <td className="pr-3 font-mono text-slate-700">{l.drive_letter}</td>
                    <td className="pr-3 text-slate-700">{l.label}</td>
                    <td className="text-right text-slate-600">Shared + WB reset</td>
                  </tr>
                ))}
                <tr className="h-10">
                  <td className="pr-3 font-mono tabular-nums text-slate-900">LUN {state.gamesave.lun}</td>
                  <td className="pr-3 font-mono text-slate-700">{state.gamesave.drive_letter}</td>
                  <td className="pr-3 text-slate-700">{state.gamesave.label}</td>
                  <td className="text-right font-medium text-emerald-700">Persisten</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-xs">
            <div>
              <div className="text-slate-500">Image Read Cache</div>
              <div className="mt-1 font-mono font-semibold tabular-nums text-slate-900">
                {formatMb(state.cache_stats.image_used_mb)} / {formatMb(state.cache_stats.image_cache_mb)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">GameDisk Read Cache</div>
              <div className="mt-1 font-mono font-semibold tabular-nums text-slate-900">
                {formatMb(state.cache_stats.game_used_mb)} / {formatMb(state.cache_stats.game_cache_mb)}
              </div>
            </div>
          </div>
          <div className="mt-auto pt-4">
            <button
              type="button"
              onClick={() => onNavigate('storage')}
              className="text-xs font-medium text-[#C2410C] hover:underline"
            >
              Kelola mapping LUN &amp; ukuran cache →
            </button>
          </div>
        </section>
      </div>

      {/* Live Health Check (/api/health) */}
      {health && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              {health.status === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              )}
              <h2 className="text-base font-semibold text-slate-900">Health Check Layanan</h2>
              <span className="font-mono text-xs text-slate-500">v{health.version}</span>
            </div>
            <a
              href="/api/health"
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-xs font-medium text-[#C2410C] hover:underline whitespace-nowrap"
            >
              GET /api/health →
            </a>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 lg:grid-cols-7">
            {Object.entries(health.services).map(([name, status]) => {
              const displayLabel =
                name === 'anticheat_telemetry'
                  ? 'anticheat'
                  : name === 'load_balancer'
                    ? 'balancer'
                    : name;
              return (
                <div key={name} className="rounded-lg bg-slate-50 px-3 py-2.5">
                  <div className="font-mono text-[11px] text-slate-500 whitespace-nowrap" title={name}>
                    {displayLabel}
                  </div>
                  <div className={`mt-1 font-semibold ${status === 'running' ? 'text-emerald-700' : 'text-slate-600'}`}>
                    {status}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-slate-600">
            <span>
              Memori cache: <strong className="font-mono text-slate-900">{formatMb(health.memory.cache_allocated_mb)}</strong> / {formatMb(health.memory.total_mb)} ({health.memory.guardrail_ok ? 'guardrail aman' : 'melebihi batas'})
            </span>
            <span>
              Storage: image <strong className="text-emerald-700">{health.storage.image_disk}</strong> · game {health.storage.game_disks.length} online · writeback <strong className="text-emerald-700">{health.storage.writeback_disk}</strong> · gamesave <strong className="text-emerald-700">{health.storage.gamesave_disk}</strong>
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
