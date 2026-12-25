import React, { useMemo, useState } from 'react';
import { Plus, RotateCcw, Search, ShieldCheck, X } from 'lucide-react';
import type { ClientRecord, LunMapping } from '../types';
import { filterClients, formatMb, type ClientFilterMode } from '../lib/rustboot-logic';
import { Modal } from './Modal';

interface ClientsViewProps {
  clients: ClientRecord[];
  gamedisk: LunMapping[];
  gamesave: LunMapping;
  onToggleSuperUser: (id: string, enabled: boolean) => Promise<void>;
  onCommit: (id: string, notes: string) => Promise<void>;
  onDiscard: (id: string) => Promise<void>;
  onReboot: (id: string) => Promise<{ writeback_reset: boolean }>;
  onAddClient: (payload: {
    hostname: string;
    mac: string;
    ip: string;
    nic_vendor_id: string;
    nic_device_id: string;
    cpu: string;
    gpu: string;
    motherboard: string;
    ram_gb: number;
  }) => Promise<void>;
}

const FILTER_TABS: Array<{ id: ClientFilterMode; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'online', label: 'Online' },
  { id: 'super_user', label: 'Super User' },
  { id: 'unmatched_nic', label: 'NIC Belum Cocok' },
];

function statusLabel(status: ClientRecord['status']): string {
  switch (status) {
    case 'online':
      return 'Online';
    case 'booting':
      return 'Booting';
    case 'super_user_pending':
      return 'Super User';
    default:
      return 'Offline';
  }
}

export function ClientsView({
  clients,
  gamedisk,
  gamesave,
  onToggleSuperUser,
  onCommit,
  onDiscard,
  onReboot,
  onAddClient,
}: ClientsViewProps) {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<ClientFilterMode>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [commitTarget, setCommitTarget] = useState<ClientRecord | null>(null);
  const [commitNotes, setCommitNotes] = useState('');
  const [discardTarget, setDiscardTarget] = useState<ClientRecord | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [newHostname, setNewHostname] = useState('');
  const [newMac, setNewMac] = useState('');
  const [newIp, setNewIp] = useState('');
  const [newVendor, setNewVendor] = useState('10EC');
  const [newDevice, setNewDevice] = useState('8168');
  const [newCpu, setNewCpu] = useState('AMD Ryzen 5 7600X');
  const [newGpu, setNewGpu] = useState('NVIDIA GeForce RTX 4060');
  const [newMb, setNewMb] = useState('ASUS TUF B650M');
  const [newRam, setNewRam] = useState(32);

  const filtered = useMemo(() => filterClients(clients, query, filterMode), [clients, query, filterMode]);
  const selected = useMemo(() => clients.find((c) => c.id === selectedId) ?? null, [clients, selectedId]);

  const handleToggleSuper = async (client: ClientRecord) => {
    setBusyId(client.id);
    try {
      await onToggleSuperUser(client.id, !client.super_user);
      setNotice(
        !client.super_user
          ? `Mode Super User diaktifkan untuk ${client.hostname}. Writeback tidak akan di-reset saat reboot.`
          : `Mode Super User dimatikan untuk ${client.hostname}.`,
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReboot = async (client: ClientRecord) => {
    setBusyId(client.id);
    try {
      const res = await onReboot(client.id);
      setNotice(
        res.writeback_reset
          ? `${client.hostname} reboot selesai: writeback OS/GameDisk di-reset, GameSave (${client.gamesave_path}) tetap utuh.`
          : `${client.hostname} reboot selesai: writeback dipertahankan karena Super User aktif.`,
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCommitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commitTarget) return;
    setBusyId(commitTarget.id);
    try {
      await onCommit(commitTarget.id, commitNotes.trim());
      setNotice(`Perubahan Super User ${commitTarget.hostname} berhasil di-commit ke Golden Image baru.`);
      setCommitTarget(null);
      setCommitNotes('');
    } finally {
      setBusyId(null);
    }
  };

  const handleDiscardConfirm = async () => {
    if (!discardTarget) return;
    setBusyId(discardTarget.id);
    try {
      await onDiscard(discardTarget.id);
      setNotice(`Writeback Super User ${discardTarget.hostname} dibuang. Golden image tetap versi sebelumnya.`);
      setDiscardTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      await onAddClient({
        hostname: newHostname,
        mac: newMac,
        ip: newIp,
        nic_vendor_id: newVendor,
        nic_device_id: newDevice,
        cpu: newCpu,
        gpu: newGpu,
        motherboard: newMb,
        ram_gb: newRam,
      });
      setAddOpen(false);
      setNewHostname('');
      setNewMac('');
      setNewIp('');
      setNotice('Client baru berhasil didaftarkan ke Boot Orchestrator.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menambah client.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Client Diskless</h1>
          <p className="mt-1 text-sm text-slate-600">
            Pantau hardware yang dilaporkan Arwan Diskless Agent, atur Super User mode, Save/Discard master image, dan simulasi reboot writeback.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setAddOpen(true);
          }}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#9A3412] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C] focus-visible:ring-offset-2 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Tambah Client
        </button>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Tutup pemberitahuan"
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search & Filter Controls */}
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div className="relative w-full lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari hostname, MAC, IP, GPU, atau VEN:DEV..."
            aria-label="Cari client"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filterMode === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Table + Optional Hardware Detail Panel */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <div className={`${selected ? 'xl:col-span-7' : 'xl:col-span-12'} overflow-hidden rounded-xl border border-slate-200 bg-white`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="px-4 py-3 font-medium">Client</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">NIC HWID</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Boot</th>
                  {!selected && <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Writeback</th>}
                  {!selected && <th className="px-4 py-3 font-medium whitespace-nowrap">Image</th>}
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={selected ? 5 : 7} className="px-4 py-10 text-center text-sm text-slate-500">
                      Tidak ada client yang cocok dengan filter pencarian.
                    </td>
                  </tr>
                ) : (
                  filtered.map((client) => {
                    const isSelected = selectedId === client.id;
                    return (
                      <tr
                        key={client.id}
                        className={`transition-colors hover:bg-slate-50 ${isSelected ? 'bg-[#FFF7ED]/70' : ''}`}
                      >
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setSelectedId(isSelected ? null : client.id)}
                            className="text-left focus-visible:outline-none focus-visible:underline"
                          >
                            <div className="font-semibold text-slate-900 whitespace-nowrap">{client.hostname}</div>
                            <div className="font-mono text-[11px] text-slate-500 whitespace-nowrap">
                              {client.ip}
                              {!selected && ` · ${client.mac}`}
                            </div>
                          </button>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              client.super_user
                                ? 'text-amber-800'
                                : client.status === 'online'
                                  ? 'text-emerald-700'
                                  : client.status === 'booting'
                                    ? 'text-sky-700'
                                    : 'text-slate-500'
                            }`}
                          >
                            {statusLabel(client.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-mono tabular-nums text-slate-800">
                            {client.hardware.nic_vendor_id}:{client.hardware.nic_device_id}
                          </div>
                          <div className={client.matched_nic_driver ? 'text-[11px] text-slate-500' : 'text-[11px] font-medium text-rose-700'}>
                            {client.matched_nic_driver ? 'Driver cocok' : 'Belum dikenali'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {client.last_boot_seconds.toFixed(1)}s
                        </td>
                        {!selected && (
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatMb(client.writeback_ram_mb + client.writeback_ssd_mb)}
                          </td>
                        )}
                        {!selected && (
                          <td className="px-4 py-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {client.golden_version}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === client.id}
                              onClick={() => setSelectedId(isSelected ? null : client.id)}
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                                isSelected
                                  ? 'border-[#C2410C]/40 bg-[#FFF7ED] text-[#9A3412]'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {isSelected ? 'Tutup' : 'Hardware'}
                            </button>
                            {!selected && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === client.id}
                                  onClick={() => handleToggleSuper(client)}
                                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                    client.super_user
                                      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                  }`}
                                >
                                  {client.super_user ? 'Super: ON' : 'Super User'}
                                </button>
                                {client.super_user && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busyId === client.id}
                                      onClick={() => {
                                        setCommitTarget(client);
                                        setCommitNotes(`Update golden dari Super User ${client.hostname}`);
                                      }}
                                      className="rounded-md bg-[#C2410C] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#9A3412] whitespace-nowrap"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyId === client.id}
                                      onClick={() => setDiscardTarget(client)}
                                      className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-800 hover:bg-rose-100 whitespace-nowrap"
                                    >
                                      Discard
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  disabled={busyId === client.id}
                                  onClick={() => handleReboot(client)}
                                  aria-label={`Reboot ${client.hostname}`}
                                  title="Simulasi reboot client"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Client Hardware Detail Drawer / Side Panel */}
        {selected && (
          <aside className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">{selected.hostname}</h2>
                <div className="mt-0.5 font-mono text-xs text-slate-500">
                  {selected.ip} · {selected.mac}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Tutup panel hardware"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-slate-100 pb-4">
              <button
                type="button"
                disabled={busyId === selected.id}
                onClick={() => handleToggleSuper(selected)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  selected.super_user
                    ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {selected.super_user ? 'Super User: ON' : 'Aktifkan Super User'}
              </button>
              {selected.super_user && (
                <>
                  <button
                    type="button"
                    disabled={busyId === selected.id}
                    onClick={() => {
                      setCommitTarget(selected);
                      setCommitNotes(`Update golden dari Super User ${selected.hostname}`);
                    }}
                    className="rounded-lg bg-[#C2410C] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#9A3412] whitespace-nowrap"
                  >
                    Save ke Golden
                  </button>
                  <button
                    type="button"
                    disabled={busyId === selected.id}
                    onClick={() => setDiscardTarget(selected)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 whitespace-nowrap"
                  >
                    Discard
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={busyId === selected.id}
                onClick={() => handleReboot(selected)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Simulasi Reboot
              </button>
            </div>

            <dl className="mt-4 divide-y divide-slate-100 text-xs">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">CPU</dt>
                <dd className="text-right font-medium text-slate-900">{selected.hardware.cpu}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">GPU</dt>
                <dd className="text-right font-medium text-slate-900">{selected.hardware.gpu}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">Motherboard</dt>
                <dd className="text-right font-medium text-slate-900">{selected.hardware.motherboard}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">RAM</dt>
                <dd className="font-mono font-medium tabular-nums text-slate-900">{selected.hardware.ram_gb} GB</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">NIC &amp; HWID</dt>
                <dd className="text-right">
                  <div className="font-medium text-slate-900">{selected.hardware.nic_name}</div>
                  <div className="font-mono text-slate-500">
                    {selected.hardware.nic_vendor_id}:{selected.hardware.nic_device_id}
                  </div>
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">Driver WinPE</dt>
                <dd className={`text-right font-medium ${selected.matched_nic_driver ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {selected.matched_nic_driver ?? 'Tidak ada driver cocok'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">Server Node</dt>
                <dd className="font-mono tabular-nums text-slate-900">{selected.server_node}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">Writeback RAM / SSD</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {selected.writeback_ram_mb} MB / {selected.writeback_ssd_mb} MB
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">GameDisk Mapped</dt>
                <dd className="font-mono text-slate-900">
                  {gamedisk.map((d) => d.drive_letter).join(', ')}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">GameSave Persisten</dt>
                <dd className="text-right">
                  <div className="font-mono text-[11px] text-slate-900">{selected.gamesave_path}</div>
                  <div className="font-mono text-[11px] tabular-nums text-slate-500">
                    {formatMb(selected.gamesave_size_mb)} ({gamesave.drive_letter})
                  </div>
                </dd>
              </div>
            </dl>

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <ShieldCheck className="h-4 w-4 text-emerald-700" />
                <span>Keamanan Boot Windows 11</span>
              </div>
              <div className="mt-2 space-y-1 text-slate-600">
                <div>UEFI Secure Boot: <span className="font-medium text-slate-900">{selected.hardware.uefi_secure_boot ? 'Aktif' : 'Nonaktif'}</span></div>
                <div>TPM 2.0 &amp; Maintenance: <span className="font-medium text-slate-900">{selected.tpm_maintenance_ok ? 'Siap (Vanguard/FACEIT)' : 'Perlu task maintenance'}</span></div>
                <div>HVCI (Memory Integrity): <span className="font-medium text-slate-900">{selected.hardware.hvci_enabled ? 'Aktif' : 'Nonaktif'}</span></div>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Commit Super User Modal */}
      <Modal
        open={Boolean(commitTarget)}
        title={`Commit Super User — ${commitTarget?.hostname ?? ''}`}
        description="Writeback client ini akan disimpan menjadi versi Golden Image VHDX baru. Snapshot pemulihan dibuat otomatis."
        onClose={() => setCommitTarget(null)}
      >
        <form onSubmit={handleCommitSubmit} className="space-y-4">
          <div>
            <label htmlFor="commit-notes" className="block text-xs font-medium text-slate-700">
              Catatan Versi Golden Image
            </label>
            <textarea
              id="commit-notes"
              rows={3}
              required
              value={commitNotes}
              onChange={(e) => setCommitNotes(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 p-3 text-sm text-slate-900 focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCommitTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busyId === commitTarget?.id}
              className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-medium text-white hover:bg-[#9A3412]"
            >
              Save ke Golden Image
            </button>
          </div>
        </form>
      </Modal>

      {/* Discard Super User Modal */}
      <Modal
        open={Boolean(discardTarget)}
        title={`Buang Writeback — ${discardTarget?.hostname ?? ''}`}
        description="Semua perubahan Super User pada client ini akan dihapus permanen. Golden image tetap berada di versi lama."
        onClose={() => setDiscardTarget(null)}
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setDiscardTarget(null)}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busyId === discardTarget?.id}
            onClick={handleDiscardConfirm}
            className="rounded-lg bg-rose-700 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800"
          >
            Discard Writeback
          </button>
        </div>
      </Modal>

      {/* Add Client Modal */}
      <Modal
        open={addOpen}
        title="Registrasi Client Diskless Baru"
        description="Data ini mensimulasikan laporan awal iPXE & Arwan Diskless Agent untuk pencocokan driver NIC WinPE."
        onClose={() => setAddOpen(false)}
      >
        <form onSubmit={handleAddSubmit} className="space-y-3.5">
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="c-host" className="block text-xs font-medium text-slate-700">Hostname</label>
              <input id="c-host" required value={newHostname} onChange={(e) => setNewHostname(e.target.value)} placeholder="ARENA-09" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="c-ip" className="block text-xs font-medium text-slate-700">Alamat IPv4</label>
              <input id="c-ip" required value={newIp} onChange={(e) => setNewIp(e.target.value)} placeholder="192.168.1.140" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="c-mac" className="block text-xs font-medium text-slate-700">MAC Address</label>
              <input id="c-mac" required value={newMac} onChange={(e) => setNewMac(e.target.value)} placeholder="04:42:1A:8C:10:99" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm" />
            </div>
            <div>
              <label htmlFor="c-vid" className="block text-xs font-medium text-slate-700">NIC Vendor ID (Hex)</label>
              <input id="c-vid" required value={newVendor} onChange={(e) => setNewVendor(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm" />
            </div>
            <div>
              <label htmlFor="c-did" className="block text-xs font-medium text-slate-700">NIC Device ID (Hex)</label>
              <input id="c-did" required value={newDevice} onChange={(e) => setNewDevice(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm" />
            </div>
            <div>
              <label htmlFor="c-cpu" className="block text-xs font-medium text-slate-700">CPU</label>
              <input id="c-cpu" value={newCpu} onChange={(e) => setNewCpu(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="c-gpu" className="block text-xs font-medium text-slate-700">GPU</label>
              <input id="c-gpu" value={newGpu} onChange={(e) => setNewGpu(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="c-mb" className="block text-xs font-medium text-slate-700">Motherboard</label>
              <input id="c-mb" value={newMb} onChange={(e) => setNewMb(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="c-ram" className="block text-xs font-medium text-slate-700">RAM (GB)</label>
              <input id="c-ram" type="number" min={8} max={256} value={newRam} onChange={(e) => setNewRam(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setAddOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Batal
            </button>
            <button type="submit" className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-medium text-white hover:bg-[#9A3412]">
              Daftarkan Client
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
