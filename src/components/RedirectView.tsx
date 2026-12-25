import React, { useMemo, useState } from 'react';
import { FolderSync, Plus, Trash2 } from 'lucide-react';
import type { ClientRecord, RedirectConfig } from '../types';
import { buildPersistUsage, formatMb } from '../lib/rustboot-logic';

interface RedirectViewProps {
  config: RedirectConfig;
  clients: ClientRecord[];
  onSaveRedirect: (next: RedirectConfig) => Promise<void>;
}

export function RedirectView({ config, clients, onSaveRedirect }: RedirectViewProps) {
  const [draft, setDraft] = useState<RedirectConfig>(config);
  const [newShared, setNewShared] = useState('');
  const [newPerClient, setNewPerClient] = useState('');
  const [newIgnore, setNewIgnore] = useState('');
  const [newRegistry, setNewRegistry] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const persistUsage = useMemo(
    () => buildPersistUsage(clients, draft, 20),
    [clients, draft],
  );

  const addItem = (
    key: 'shared_paths' | 'per_client_paths' | 'ignore_paths' | 'registry_keys',
    value: string,
    clear: () => void,
  ) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (draft[key].some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      clear();
      return;
    }
    setDraft((prev) => ({ ...prev, [key]: [...prev[key], trimmed] }));
    clear();
  };

  const removeItem = (
    key: 'shared_paths' | 'per_client_paths' | 'ignore_paths' | 'registry_keys',
    idx: number,
  ) => {
    setDraft((prev) => ({ ...prev, [key]: prev[key].filter((_, i) => i !== idx) }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await onSaveRedirect(draft);
      setNotice('Aturan Path Redirection, NTFS Junction, dan Registry tersimpan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan aturan redirect.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Path Redirect &amp; Registry</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Aturan crate <span className="font-mono text-xs text-slate-800">arwandiskless-redirect</span> untuk tata letak 3-lapis GameSave (<span className="font-mono text-xs">S:\Shared</span>, <span className="font-mono text-xs">S:\Persist\&lt;MAC&gt;</span>, <span className="font-mono text-xs">S:\SaveSlots</span>), NTFS Junction, ignore list, dan sinkronisasi registry.
          </p>
        </div>
        <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 accent-[#C2410C]"
          />
          <span>Aktifkan Redirection</span>
        </label>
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

      {/* 3-Layer GameSave Summary */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <FolderSync className="h-4 w-4 text-[#C2410C]" />
            <span>Shared Launcher Layer</span>
          </div>
          <div className="mt-2 font-mono text-sm font-semibold text-slate-900">{draft.shared_root}</div>
          <p className="mt-1 text-xs text-slate-500">
            {draft.shared_paths.length} junction bersama (Steam, Riot, Epic, Battle.net).
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <FolderSync className="h-4 w-4 text-emerald-700" />
            <span>Per-Client Persist Layer</span>
          </div>
          <div className="mt-2 font-mono text-sm font-semibold text-slate-900">{draft.persist_root}\&lt;MAC&gt;\</div>
          <p className="mt-1 text-xs text-slate-500">
            {draft.per_client_paths.length} junction privat per PC client.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <FolderSync className="h-4 w-4 text-slate-700" />
            <span>SaveSlots &amp; Auto-Detect</span>
          </div>
          <div className="mt-2 font-mono text-sm font-semibold text-slate-900">{draft.saveslots_root}</div>
          <p className="mt-1 text-xs text-slate-500">
            Marker: {draft.auto_detect_markers.join(', ')}
          </p>
        </div>
      </div>

      {/* Rules Editor */}
      <form onSubmit={handleSave} className="space-y-6 rounded-xl border border-slate-200 bg-white p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Shared Paths */}
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Path Redirect — Shared (S:\Shared)</h2>
            <p className="mt-0.5 text-xs text-slate-500">Folder yang dipakai bersama oleh seluruh client lewat NTFS Junction.</p>
            <div className="mt-3 space-y-2">
              {draft.shared_paths.map((item, idx) => (
                <div key={`${item}-${idx}`} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                  <span className="truncate font-mono text-xs text-slate-800">{item}</span>
                  <button
                    type="button"
                    onClick={() => removeItem('shared_paths', idx)}
                    aria-label={`Hapus ${item}`}
                    className="text-slate-400 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <input
                  value={newShared}
                  onChange={(e) => setNewShared(e.target.value)}
                  placeholder="C:\ProgramData\Ubisoft"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => addItem('shared_paths', newShared, () => setNewShared(''))}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah
                </button>
              </div>
            </div>
          </div>

          {/* Per-Client Paths */}
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Path Redirect — Per-Client (S:\Persist\&lt;MAC&gt;)</h2>
            <p className="mt-0.5 text-xs text-slate-500">Save game, konfigurasi lokal, atau profil browser per client.</p>
            <div className="mt-3 space-y-2">
              {draft.per_client_paths.map((item, idx) => (
                <div key={`${item}-${idx}`} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                  <span className="truncate font-mono text-xs text-slate-800">{item}</span>
                  <button
                    type="button"
                    onClick={() => removeItem('per_client_paths', idx)}
                    aria-label={`Hapus ${item}`}
                    className="text-slate-400 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <input
                  value={newPerClient}
                  onChange={(e) => setNewPerClient(e.target.value)}
                  placeholder="%LOCALAPPDATA%\CS2"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => addItem('per_client_paths', newPerClient, () => setNewPerClient(''))}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah
                </button>
              </div>
            </div>
          </div>

          {/* Ignore Paths */}
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Ignore List (Tidak Di-redirect)</h2>
            <p className="mt-0.5 text-xs text-slate-500">Folder sementara &amp; installer Image Maker agar tidak memenuhi GameSave.</p>
            <div className="mt-3 space-y-2">
              {draft.ignore_paths.map((item, idx) => (
                <div key={`${item}-${idx}`} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                  <span className="truncate font-mono text-xs text-slate-700">{item}</span>
                  <button
                    type="button"
                    onClick={() => removeItem('ignore_paths', idx)}
                    aria-label={`Hapus ${item}`}
                    className="text-slate-400 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <input
                  value={newIgnore}
                  onChange={(e) => setNewIgnore(e.target.value)}
                  placeholder="C:\Windows\SoftwareDistribution"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => addItem('ignore_paths', newIgnore, () => setNewIgnore(''))}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah
                </button>
              </div>
            </div>
          </div>

          {/* Registry Paths */}
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Registry Key Sync (.reg Export/Import)</h2>
            <p className="mt-0.5 text-xs text-slate-500">Dipantau lewat hook <span className="font-mono">RegNotifyChangeKeyValue</span> saat Super User mode.</p>
            <div className="mt-3 space-y-2">
              {draft.registry_keys.map((item, idx) => (
                <div key={`${item}-${idx}`} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                  <span className="truncate font-mono text-xs text-slate-800">{item}</span>
                  <button
                    type="button"
                    onClick={() => removeItem('registry_keys', idx)}
                    aria-label={`Hapus ${item}`}
                    className="text-slate-400 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <input
                  value={newRegistry}
                  onChange={(e) => setNewRegistry(e.target.value)}
                  placeholder="HKLM\SOFTWARE\EpicGames"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => addItem('registry_keys', newRegistry, () => setNewRegistry(''))}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="text-xs text-slate-500">
            Eksklusi capture <span className="font-mono">arwandiskless-imagemaker.exe</span>:{' '}
            <span className="font-mono text-slate-700">{draft.imagemaker_exclude.join(', ')}</span>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-medium text-white hover:bg-[#9A3412]"
          >
            Simpan Aturan Redirect
          </button>
        </div>
      </form>

      {/* Per-Client Persist Space Usage Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">Pemakaian Ruang S:\Persist\&lt;MAC&gt;\</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="px-6 py-3 font-medium">Client</th>
                <th className="px-6 py-3 font-medium">Path Persist</th>
                <th className="px-6 py-3 font-medium text-right">Junction Aktif</th>
                <th className="px-6 py-3 font-medium text-right">Terpakai</th>
                <th className="px-6 py-3 font-medium text-right">Kuota</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {persistUsage.map((row) => (
                <tr key={row.client_id} className="hover:bg-slate-50">
                  <td className="px-6 py-3 font-medium text-slate-900">{row.hostname}</td>
                  <td className="px-6 py-3 font-mono text-slate-600">{row.persist_path}</td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                    {row.junction_count}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-emerald-700">
                    {formatMb(row.used_mb)}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-500">
                    {formatMb(row.quota_mb)}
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
