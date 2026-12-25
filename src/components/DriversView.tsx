import React, { useMemo, useState } from 'react';
import { Check, ExternalLink, Plus, Search, Trash2, X } from 'lucide-react';
import type { ClientRecord, DriverClass, DriverPackage, DriverStage } from '../types';
import { validateDriverPackageInput } from '../lib/rustboot-logic';
import { Modal } from './Modal';

interface DriversViewProps {
  drivers: DriverPackage[];
  clients: ClientRecord[];
  hvciFilter: boolean;
  onToggleHvciFilter: (enabled: boolean) => Promise<void>;
  onUploadDriver: (payload: {
    vendor_id: string;
    device_id: string;
    name: string;
    class: DriverClass;
    applicable_stage: DriverStage;
    hvci_compatible: boolean;
    version: string;
    inf_path: string;
  }) => Promise<void>;
  onApproveDriver: (id: string) => Promise<void>;
  onRejectDriver: (id: string) => Promise<void>;
  onDeleteDriver: (id: string) => Promise<void>;
}

type CategoryTab = 'all' | 'network' | 'graphics' | 'system';

export function DriversView({
  drivers,
  clients,
  hvciFilter,
  onToggleHvciFilter,
  onUploadDriver,
  onApproveDriver,
  onRejectDriver,
  onDeleteDriver,
}: DriversViewProps) {
  const [categoryTab, setCategoryTab] = useState<CategoryTab>('all');
  const [catalogHwid, setCatalogHwid] = useState('PCI\\VEN_10EC&DEV_8125');
  const [catalogResult, setCatalogResult] = useState<{
    hwid: string;
    search_url: string;
    note: string;
  } | null>(null);
  const [catalogBusy, setCatalogBusy] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [vendorId, setVendorId] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [name, setName] = useState('');
  const [drvClass, setDrvClass] = useState<DriverClass>('Net');
  const [stage, setStage] = useState<DriverStage>('Both');
  const [hvci, setHvci] = useState(true);
  const [version, setVersion] = useState('');
  const [infPath, setInfPath] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const unmatchedClients = clients.filter((c) => c.matched_nic_driver === null);
  const pendingCount = drivers.filter((d) => d.approval_status === 'pending_approval').length;

  const filteredDrivers = useMemo(() => {
    if (categoryTab === 'all') return drivers;
    if (categoryTab === 'network') return drivers.filter((d) => d.class === 'Net');
    if (categoryTab === 'graphics') return drivers.filter((d) => d.class === 'Display');
    return drivers.filter((d) => d.class === 'System' || d.class === 'Hid');
  }, [drivers, categoryTab]);

  const handleCatalogSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = catalogHwid.trim();
    if (!trimmed) return;
    setCatalogBusy(true);
    setServerError(null);
    try {
      const res = await fetch(`/api/drivers/catalog-search?hwid=${encodeURIComponent(trimmed)}`);
      if (!res.ok) throw new Error('Gagal membuat tautan Microsoft Update Catalog.');
      const data = (await res.json()) as { hwid: string; search_url: string; note: string };
      setCatalogResult(data);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Gagal mencari HWID.');
    } finally {
      setCatalogBusy(false);
    }
  };

  const openPrefilled = (vid?: string, did?: string, nicName?: string) => {
    setFieldErrors({});
    setServerError(null);
    setVendorId(vid ?? '');
    setDeviceId(did ?? '');
    setName(nicName ?? '');
    setDrvClass('Net');
    setStage('Both');
    setHvci(true);
    setVersion(vid === '10EC' && did === '8125' ? '1125.20.0801' : '');
    setInfPath(vid === '10EC' && did === '8125' ? 'D:\\drivers\\rt25cx21x64.inf' : '');
    setUploadOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const payload = {
      vendor_id: vendorId.trim().toUpperCase(),
      device_id: deviceId.trim().toUpperCase(),
      name: name.trim(),
      class: drvClass,
      applicable_stage: stage,
      hvci_compatible: hvci,
      version: version.trim(),
      inf_path: infPath.trim(),
    };
    const check = validateDriverPackageInput(payload);
    if (!check.valid) {
      setFieldErrors(check.errors);
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      await onUploadDriver(payload);
      setUploadOpen(false);
      setNotice(`Paket driver ${payload.name} (${payload.vendor_id}:${payload.device_id}) ditambahkan dan pencocokan client diperbarui.`);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Gagal menambah driver.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Driver PnP Manager</h1>
          <p className="mt-1 text-sm text-slate-600">
            Pisahkan <span className="font-medium text-slate-800">Network PnP (WinPE)</span>, <span className="font-medium text-slate-800">Graphics PnP</span>, dan <span className="font-medium text-slate-800">System/HID</span>. Semua driver dari Microsoft Update Catalog wajib <span className="font-medium text-slate-800">Approve</span> admin.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-4 sm:flex-nowrap">
          <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 whitespace-nowrap">
            <input
              type="checkbox"
              checked={hvciFilter}
              onChange={(e) => onToggleHvciFilter(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 accent-[#C2410C]"
            />
            <span>Filter HVCI wajib aktif</span>
          </label>
          <button
            type="button"
            onClick={() => openPrefilled()}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#9A3412] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Upload Driver
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}
      {serverError && !uploadOpen && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {serverError}
        </div>
      )}

      {/* Microsoft Update Catalog HWID lookup */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Pencarian Microsoft Update Catalog (WHQL Legal)</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Cari paket <span className="font-mono">.cab</span> resmi berdasarkan Hardware ID untuk meminimalkan risiko driver tidak bertanda tangan.
            </p>
          </div>
          <form onSubmit={handleCatalogSearch} className="flex flex-1 max-w-lg items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={catalogHwid}
                onChange={(e) => setCatalogHwid(e.target.value)}
                placeholder="PCI\VEN_10EC&DEV_8125"
                className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 font-mono text-xs text-slate-900"
              />
            </div>
            <button
              type="submit"
              disabled={catalogBusy}
              className="shrink-0 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
            >
              Cari HWID
            </button>
          </form>
        </div>

        {catalogResult && (
          <div className="mt-3 flex flex-col justify-between gap-2 rounded-lg bg-slate-50 px-4 py-3 text-xs sm:flex-row sm:items-center">
            <div className="min-w-0 text-slate-700">
              <span className="font-mono font-semibold text-slate-900">{catalogResult.hwid}</span>
              <span aria-hidden="true"> — </span>
              <span>{catalogResult.note}</span>
            </div>
            <a
              href={catalogResult.search_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 font-medium text-[#C2410C] hover:underline whitespace-nowrap"
            >
              <span>Buka Microsoft Catalog</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}
      </section>

      {unmatchedClients.length > 0 && (
        <section className="rounded-xl border border-rose-200 bg-rose-50/70 p-5">
          <div className="text-sm font-semibold text-rose-900">
            NIC Belum Dikenali / Menunggu Approval ({unmatchedClients.length} client)
          </div>
          <div className="mt-3 divide-y divide-rose-200/70">
            {unmatchedClients.map((client) => (
              <div key={client.id} className="flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center">
                <div className="text-xs text-rose-900">
                  <span className="font-semibold">{client.hostname}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono">{client.hardware.nic_vendor_id}:{client.hardware.nic_device_id}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{client.hardware.nic_name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCatalogHwid(`PCI\\VEN_${client.hardware.nic_vendor_id}&DEV_${client.hardware.nic_device_id}`);
                    }}
                    className="shrink-0 rounded-md border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-900 hover:bg-rose-100 whitespace-nowrap"
                  >
                    Salin HWID
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openPrefilled(
                        client.hardware.nic_vendor_id,
                        client.hardware.nic_device_id,
                        client.hardware.nic_name,
                      )
                    }
                    className="shrink-0 rounded-md bg-rose-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-900 whitespace-nowrap"
                  >
                    Upload Manual
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Separated PnP Category Tabs + Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-6 py-4 sm:flex-row sm:items-center">
          <div className="flex flex-nowrap items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1">
            {([
              ['all', `Semua (${drivers.length})`],
              ['network', 'Network PnP (WinPE)'],
              ['graphics', 'Graphics PnP'],
              ['system', 'System / Chipset / HID'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCategoryTab(key)}
                className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  categoryTab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {pendingCount > 0 && (
            <span className="text-xs font-medium text-amber-700 whitespace-nowrap">
              {pendingCount} paket menunggu approval admin
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="px-5 py-3 font-medium">HWID</th>
                <th className="px-4 py-3 font-medium">Nama Paket</th>
                <th className="px-4 py-3 font-medium">Stage</th>
                <th className="px-4 py-3 font-medium">Kepatuhan</th>
                <th className="px-4 py-3 font-medium">Status Approval</th>
                <th className="px-5 py-3 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDrivers.map((drv) => {
                const status = drv.approval_status ?? 'approved';
                return (
                  <tr key={drv.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3.5 font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {drv.vendor_id}:{drv.device_id}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-900">{drv.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {drv.class} · v{drv.version} · {drv.inf_path}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">{drv.applicable_stage}</td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-medium">
                        <span className={drv.whql_signed !== false ? 'text-emerald-700' : 'text-rose-700'}>
                          {drv.whql_signed !== false ? 'WHQL' : 'Unsigned'}
                        </span>
                        <span className={drv.hvci_compatible ? 'text-emerald-700' : 'text-amber-700'}>
                          {drv.hvci_compatible ? 'HVCI' : 'Non-HVCI'}
                        </span>
                        {drv.winpe_ready && <span className="text-slate-700">WinPE Ready</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {status === 'approved' && (
                        <span className="font-semibold text-emerald-700">Approved</span>
                      )}
                      {status === 'pending_approval' && (
                        <span className="font-semibold text-amber-700">Pending Approval</span>
                      )}
                      {status === 'rejected' && (
                        <span className="font-semibold text-rose-700">Rejected</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {status !== 'approved' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setServerError(null);
                              try {
                                await onApproveDriver(drv.id);
                                setNotice(`Driver ${drv.name} disetujui dan siap digunakan saat boot.`);
                              } catch (err) {
                                setServerError(err instanceof Error ? err.message : 'Gagal approve driver.');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-800"
                          >
                            <Check className="h-3 w-3" />
                            Approve
                          </button>
                        )}
                        {status === 'pending_approval' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setServerError(null);
                              try {
                                await onRejectDriver(drv.id);
                                setNotice(`Driver ${drv.name} ditolak.`);
                              } catch (err) {
                                setServerError(err instanceof Error ? err.message : 'Gagal menolak driver.');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <X className="h-3 w-3" />
                            Reject
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteDriver(drv.id)}
                          aria-label={`Hapus driver ${drv.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={uploadOpen}
        title="Upload Paket Driver"
        description="Masukkan metadata paket driver (.inf / .sys / .cat) untuk pencocokan otomatis WinPE dan Windows."
        onClose={() => setUploadOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {serverError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {serverError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="d-vid" className="block text-xs font-medium text-slate-700">Vendor ID (4-Hex)</label>
              <input id="d-vid" value={vendorId} onChange={(e) => setVendorId(e.target.value)} placeholder="10EC" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm" />
              {fieldErrors.vendor_id && <p className="mt-1 text-xs text-rose-700">{fieldErrors.vendor_id}</p>}
            </div>
            <div>
              <label htmlFor="d-did" className="block text-xs font-medium text-slate-700">Device ID (4-Hex)</label>
              <input id="d-did" value={deviceId} onChange={(e) => setDeviceId(e.target.value)} placeholder="8125" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm" />
              {fieldErrors.device_id && <p className="mt-1 text-xs text-rose-700">{fieldErrors.device_id}</p>}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="d-name" className="block text-xs font-medium text-slate-700">Nama Paket Driver</label>
              <input id="d-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Realtek Gaming 2.5GbE Family Controller" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              {fieldErrors.name && <p className="mt-1 text-xs text-rose-700">{fieldErrors.name}</p>}
            </div>
            <div>
              <label htmlFor="d-class" className="block text-xs font-medium text-slate-700">Kelas</label>
              <select id="d-class" value={drvClass} onChange={(e) => setDrvClass(e.target.value as DriverClass)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                <option value="Net">Net (LAN)</option>
                <option value="Display">Display (GPU)</option>
                <option value="System">System (Chipset)</option>
                <option value="Hid">HID</option>
              </select>
            </div>
            <div>
              <label htmlFor="d-stage" className="block text-xs font-medium text-slate-700">Stage Injeksi</label>
              <select id="d-stage" value={stage} onChange={(e) => setStage(e.target.value as DriverStage)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                <option value="Both">Both (WinPE + Windows)</option>
                <option value="WinPE">WinPE saja</option>
                <option value="Windows">Windows saja</option>
              </select>
            </div>
            <div>
              <label htmlFor="d-ver" className="block text-xs font-medium text-slate-700">Versi Driver</label>
              <input id="d-ver" value={version} onChange={(e) => setVersion(e.target.value)} placeholder="1125.20.0801" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm" />
              {fieldErrors.version && <p className="mt-1 text-xs text-rose-700">{fieldErrors.version}</p>}
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input type="checkbox" checked={hvci} onChange={(e) => setHvci(e.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-[#C2410C]" />
                <span>HVCI Compatible (WHQL)</span>
              </label>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="d-inf" className="block text-xs font-medium text-slate-700">Path File INF di Server</label>
              <input id="d-inf" value={infPath} onChange={(e) => setInfPath(e.target.value)} placeholder="D:\drivers\rt25cx21x64.inf" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm" />
              {fieldErrors.inf_path && <p className="mt-1 text-xs text-rose-700">{fieldErrors.inf_path}</p>}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setUploadOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Batal
            </button>
            <button type="submit" disabled={busy} className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-medium text-white hover:bg-[#9A3412]">
              Simpan Driver
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
