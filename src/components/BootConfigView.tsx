import React, { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { ClientRecord, LunMapping, NetworkPerformanceConfig, ServerConfig } from '../types';
import { generateConfigToml, generateIpxeBootScript } from '../lib/rustboot-logic';

interface BootConfigViewProps {
  config: ServerConfig;
  networkPerformance: NetworkPerformanceConfig;
  clients: ClientRecord[];
  gamedisk: LunMapping[];
  gamesave: LunMapping;
  onSaveConfig: (next: ServerConfig) => Promise<void>;
  onSaveNetworkPerformance: (next: NetworkPerformanceConfig) => Promise<void>;
}

export function BootConfigView({
  config,
  networkPerformance,
  clients,
  gamedisk,
  gamesave,
  onSaveConfig,
  onSaveNetworkPerformance,
}: BootConfigViewProps) {
  const [draft, setDraft] = useState<ServerConfig>(config);
  const [netDraft, setNetDraft] = useState<NetworkPerformanceConfig>(networkPerformance);
  const [backendsText, setBackendsText] = useState(config.load_balancer.backend_servers.join(', '));
  const [previewClientId, setPreviewClientId] = useState(clients[0]?.id ?? '');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedToml, setCopiedToml] = useState(false);

  const previewClient = clients.find((c) => c.id === previewClientId) ?? clients[0];
  const ipxeScript = useMemo(() => {
    const mac = previewClient?.mac ?? '04:42:1A:8C:10:01';
    const inf = previewClient?.matched_nic_driver ? 'D:\\drivers\\rt640x64.inf' : null;
    return generateIpxeBootScript(draft, mac, inf);
  }, [draft, previewClient]);

  const tomlOutput = useMemo(
    () => generateConfigToml(draft, gamedisk, gamesave),
    [draft, gamedisk, gamesave],
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const backends = backendsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (backends.length === 0) {
      setError('Minimal satu backend server IP wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      await onSaveConfig({
        ...draft,
        load_balancer: { ...draft.load_balancer, backend_servers: backends },
      });
      setNotice('Konfigurasi boot services & load balancer tersimpan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyToml = async () => {
    await navigator.clipboard.writeText(tomlOutput);
    setCopiedToml(true);
    setTimeout(() => setCopiedToml(false), 1800);
  };

  const handleDownloadToml = () => {
    const blob = new Blob([tomlOutput], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'config.toml';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Boot Services &amp; config.toml</h1>
        <p className="mt-1 text-sm text-slate-600">
          Konfigurasi DHCP/ProxyDHCP, TFTP block/window size, iPXE HTTP signed shim (IPv4-only), dan Load Balancer multi-server untuk 500 client.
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

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <form onSubmit={handleSave} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 xl:col-span-6">
          <h2 className="border-b border-slate-100 pb-3 text-base font-semibold text-slate-900">
            Parameter Jaringan &amp; Boot
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cfg-name" className="block text-xs font-medium text-slate-700">Nama Server</label>
              <input id="cfg-name" value={draft.server.name} onChange={(e) => setDraft({ ...draft, server: { ...draft.server, name: e.target.value } })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="cfg-ip" className="block text-xs font-medium text-slate-700">Listen IP</label>
              <input id="cfg-ip" value={draft.server.listen_ip} onChange={(e) => setDraft({ ...draft, server: { ...draft.server, listen_ip: e.target.value } })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm" />
            </div>
            <div>
              <label htmlFor="cfg-dhcp" className="block text-xs font-medium text-slate-700">Mode DHCP (Port 67)</label>
              <select
                id="cfg-dhcp"
                value={draft.dhcp.mode}
                onChange={(e) => setDraft({ ...draft, dhcp: { ...draft.dhcp, mode: e.target.value as 'proxy' | 'dedicated' } })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="proxy">ProxyDHCP (DHCP utama sudah ada)</option>
                <option value="dedicated">Dedicated DHCP Server</option>
              </select>
            </div>
            <div>
              <label htmlFor="cfg-qd" className="block text-xs font-medium text-slate-700">iSCSI Queue Depth</label>
              <select
                id="cfg-qd"
                value={draft.iscsi.queue_depth}
                onChange={(e) => setDraft({ ...draft, iscsi: { ...draft.iscsi, queue_depth: Number(e.target.value) } })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm"
              >
                <option value={32}>32</option>
                <option value={64}>64</option>
              </select>
            </div>
            <div>
              <label htmlFor="cfg-blk" className="block text-xs font-medium text-slate-700">TFTP Block Size (1428–1468)</label>
              <input
                id="cfg-blk"
                type="number"
                min={1428}
                max={1468}
                value={draft.boot.tftp_block_size}
                onChange={(e) => setDraft({ ...draft, boot: { ...draft.boot, tftp_block_size: Number(e.target.value) } })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="cfg-win" className="block text-xs font-medium text-slate-700">TFTP Window Size (8–16)</label>
              <input
                id="cfg-win"
                type="number"
                min={1}
                max={64}
                value={draft.boot.tftp_window_size}
                onChange={(e) => setDraft({ ...draft, boot: { ...draft.boot, tftp_window_size: Number(e.target.value) } })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="cfg-shim" className="block text-xs font-medium text-slate-700">File iPXE Signed (Microsoft UEFI CA)</label>
              <input id="cfg-shim" value={draft.boot.ipxe_file} onChange={(e) => setDraft({ ...draft, boot: { ...draft.boot, ipxe_file: e.target.value } })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm" />
            </div>
            <div className="sm:col-span-2 flex flex-wrap gap-5 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.boot.ipv4_only}
                  onChange={(e) => setDraft({ ...draft, boot: { ...draft.boot, ipv4_only: e.target.checked } })}
                  className="h-4 w-4 rounded border-slate-300 accent-[#C2410C]"
                />
                <span>iPXE IPv4-only (hemat ~6 detik)</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.load_balancer.enabled}
                  onChange={(e) => setDraft({ ...draft, load_balancer: { ...draft.load_balancer, enabled: e.target.checked } })}
                  className="h-4 w-4 rounded border-slate-300 accent-[#C2410C]"
                />
                <span>Load Balancer (LVS/IPVS / NLB)</span>
              </label>
            </div>
            <div>
              <label htmlFor="cfg-vip" className="block text-xs font-medium text-slate-700">Load Balancer VIP</label>
              <input id="cfg-vip" value={draft.load_balancer.vip} onChange={(e) => setDraft({ ...draft, load_balancer: { ...draft.load_balancer, vip: e.target.value } })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm" />
            </div>
            <div>
              <label htmlFor="cfg-backends" className="block text-xs font-medium text-slate-700">Backend Servers (CSV)</label>
              <input id="cfg-backends" value={backendsText} onChange={(e) => setBackendsText(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs" />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-medium text-white hover:bg-[#9A3412]"
            >
              Simpan Konfigurasi
            </button>
          </div>
        </form>

        {/* Live iPXE Script & TOML Preview */}
        <div className="space-y-5 xl:col-span-6">
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-[#0F172A]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
              <span className="text-xs font-semibold text-slate-200">Preview iPXE HTTP Boot Script</span>
              <select
                aria-label="Pilih client untuk preview iPXE"
                value={previewClientId}
                onChange={(e) => setPreviewClientId(e.target.value)}
                className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 font-mono text-[11px] text-slate-200"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.hostname} ({c.mac})
                  </option>
                ))}
              </select>
            </div>
            <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-200">
              {ipxeScript}
            </pre>
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-[#0F172A]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
              <span className="font-mono text-xs font-semibold text-slate-200">config.toml</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyToml}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                >
                  {copiedToml ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedToml ? 'Disalin' : 'Salin'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadToml}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                >
                  <Download className="h-3 w-3" />
                  Unduh
                </button>
              </div>
            </div>
            <pre className="max-h-72 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-300">
              {tomlOutput}
            </pre>
          </section>
        </div>
      </div>

      {/* Network Performance & Anti-Flooding */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          setNotice(null);
          setSaving(true);
          try {
            await onSaveNetworkPerformance(netDraft);
            setNotice('Pengaturan performa jaringan (MTU / Rate Limit / MPIO / QoS) berhasil disimpan.');
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal menyimpan performa jaringan.');
          } finally {
            setSaving(false);
          }
        }}
        className="rounded-xl border border-slate-200 bg-white p-6"
      >
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-900">Performa Jaringan &amp; Anti-Flooding (5 → 500 Client)</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Optimasi throughput iSCSI untuk switch 10GbE/25GbE agar boot massal tidak membuat lonjakan trafik.
          </p>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="net-mtu" className="block text-xs font-medium text-slate-700">MTU Size (Byte)</label>
            <select
              id="net-mtu"
              value={netDraft.mtu}
              onChange={(e) => {
                const mtu = Number(e.target.value);
                setNetDraft({ ...netDraft, mtu, jumbo_frames: mtu >= 9000 });
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm"
            >
              <option value={1500}>1500 (Standard)</option>
              <option value={4088}>4088 (Intermediate)</option>
              <option value={9000}>9000 (Jumbo Frames)</option>
            </select>
          </div>
          <div>
            <label htmlFor="net-limit" className="block text-xs font-medium text-slate-700">Rate Limit / Client (Mbps)</label>
            <input
              id="net-limit"
              type="number"
              min={0}
              step={100}
              value={netDraft.per_client_rate_limit_mbps}
              onChange={(e) =>
                setNetDraft({ ...netDraft, per_client_rate_limit_mbps: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
            />
            <span className="mt-1 block text-[11px] text-slate-400">0 = tanpa batas</span>
          </div>
          <div>
            <label htmlFor="net-qos" className="block text-xs font-medium text-slate-700">Prioritas QoS</label>
            <select
              id="net-qos"
              value={netDraft.qos_priority}
              onChange={(e) =>
                setNetDraft({
                  ...netDraft,
                  qos_priority: e.target.value === 'balanced' ? 'balanced' : 'iscsi',
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="iscsi">Prioritaskan iSCSI (LUN 0/1/10)</option>
              <option value="balanced">Seimbang (Balanced)</option>
            </select>
          </div>
          <div className="flex flex-col justify-center gap-2.5 pt-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={netDraft.jumbo_frames}
                onChange={(e) =>
                  setNetDraft({
                    ...netDraft,
                    jumbo_frames: e.target.checked,
                    mtu: e.target.checked ? 9000 : 1500,
                  })
                }
                className="h-4 w-4 rounded border-slate-300 accent-[#C2410C]"
              />
              <span>Jumbo Frames (MTU 9000)</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={netDraft.iscsi_mpio}
                onChange={(e) => setNetDraft({ ...netDraft, iscsi_mpio: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 accent-[#C2410C]"
              />
              <span>iSCSI MPIO (Multi-Path)</span>
            </label>
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
          >
            Simpan Performa Jaringan
          </button>
        </div>
      </form>
    </div>
  );
}
