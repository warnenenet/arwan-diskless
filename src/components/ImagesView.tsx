import React, { useState } from 'react';
import { Check, Edit3, GitMerge, HardDrive, History, Lock, Trash2, Unplug } from 'lucide-react';
import type {
  ClientRecord,
  GoldenImageVersion,
  MountedImageSession,
  MountMode,
  RestorePoint,
} from '../types';
import { validateMountRequest } from '../lib/rustboot-logic';
import { Modal } from './Modal';

interface ImagesViewProps {
  images: GoldenImageVersion[];
  clients: ClientRecord[];
  restorePoints: RestorePoint[];
  mountedImage: MountedImageSession | null;
  maxVersions: number;
  snapshotBeforeUpdate: boolean;
  onRollback: (version: string) => Promise<void>;
  onCommit: (clientId: string, notes: string) => Promise<void>;
  onDiscard: (clientId: string) => Promise<void>;
  onMountImage: (restorePointId: string, driveLetter: string, mode: MountMode) => Promise<void>;
  onDismountImage: (commit: boolean, comment: string) => Promise<void>;
  onApplyRestorePoint: (id: string) => Promise<void>;
  onUpdateRestorePointComment: (id: string, comment: string) => Promise<void>;
  onDeleteRestorePoint: (id: string) => Promise<void>;
  onMergeRestorePoints: (comment: string) => Promise<void>;
}

const MOUNT_MODE_LABELS: Record<MountMode, string> = {
  read_only: 'Read-Only (Aman)',
  read_write: 'Read-Write (Terkunci jika aktif)',
  differencing_rw: 'Differencing RW (.avhdx)',
};

export function ImagesView({
  images,
  clients,
  restorePoints,
  mountedImage,
  maxVersions,
  snapshotBeforeUpdate,
  onRollback,
  onCommit,
  onDiscard,
  onMountImage,
  onDismountImage,
  onApplyRestorePoint,
  onUpdateRestorePointComment,
  onDeleteRestorePoint,
  onMergeRestorePoints,
}: ImagesViewProps) {
  const [rollbackTarget, setRollbackTarget] = useState<GoldenImageVersion | null>(null);
  const [selectedRpId, setSelectedRpId] = useState<string>(restorePoints[0]?.id ?? '');
  const [mountDrive, setMountDrive] = useState('M:');
  const [mountMode, setMountMode] = useState<MountMode>('differencing_rw');
  const [dismountComment, setDismountComment] = useState('');
  const [editingRp, setEditingRp] = useState<RestorePoint | null>(null);
  const [editComment, setEditComment] = useState('');
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeComment, setMergeComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const superClients = clients.filter((c) => c.super_user);
  const activeClientCount = clients.filter((c) => c.status !== 'offline').length;
  const effectiveRpId = restorePoints.some((r) => r.id === selectedRpId)
    ? selectedRpId
    : (restorePoints[0]?.id ?? '');
  const mountSafety = validateMountRequest(mountMode, activeClientCount, true);

  const confirmRollback = async () => {
    if (!rollbackTarget) return;
    setBusy(true);
    setError(null);
    try {
      await onRollback(rollbackTarget.version);
      setNotice(`Golden image aktif dikembalikan ke ${rollbackTarget.filename}.`);
      setRollbackTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal rollback.');
    } finally {
      setBusy(false);
    }
  };

  const handleMount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveRpId) return;
    setError(null);
    setNotice(null);
    if (!mountSafety.allowed) {
      setError(mountSafety.warning ?? 'Mount diblokir demi keamanan image.');
      return;
    }
    setBusy(true);
    try {
      await onMountImage(effectiveRpId, mountDrive.toUpperCase(), mountMode);
      setNotice(`Image ${effectiveRpId} berhasil di-mount ke ${mountDrive.toUpperCase()} (${MOUNT_MODE_LABELS[mountMode]}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mount image.');
    } finally {
      setBusy(false);
    }
  };

  const handleDismount = async (commit: boolean) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await onDismountImage(commit, dismountComment.trim());
      setDismountComment('');
      setNotice(
        commit
          ? 'Image di-dismount dan perubahan disimpan sebagai Restore Point baru.'
          : 'Image di-dismount (perubahan di-rollback).',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal dismount image.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRp) return;
    setBusy(true);
    setError(null);
    try {
      await onUpdateRestorePointComment(editingRp.id, editComment.trim());
      setEditingRp(null);
      setNotice(`Komentar restore point ${editingRp.id} diperbarui.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui komentar.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmMerge = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onMergeRestorePoints(mergeComment.trim());
      setMergeOpen(false);
      setMergeComment('');
      setNotice('Seluruh rantai restore point berhasil di-merge menjadi 1 VHDX tunggal.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal melakukan merge.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Golden Image, Mount &amp; Restore Point</h1>
        <p className="mt-1 text-sm text-slate-600">
          Mount <span className="font-mono text-xs text-slate-800">golden.vhdx</span> langsung di server (<span className="font-mono text-xs text-slate-800">M:</span>) untuk maintenance bersih, kelola Restore Point, dan rollback hingga {maxVersions} versi. Snapshot otomatis:{' '}
          <span className="font-medium text-slate-900">{snapshotBeforeUpdate ? 'Aktif' : 'Nonaktif'}</span>.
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

      {/* Server-Side Mount Image (CCU-style) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <HardDrive className="h-4 w-4 text-[#C2410C]" />
              <span>Mount Image C: dari Server</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Edit isi OS (mis. hapus <span className="font-mono">prohook.dll</span> billing lama) tanpa booting client Super User.
            </p>
          </div>
          <div className="text-xs text-slate-600">
            Client aktif saat ini:{' '}
            <span className="font-mono font-semibold tabular-nums text-slate-900">{activeClientCount}</span>
          </div>
        </div>

        {mountedImage ? (
          <div className="mt-4 space-y-4 rounded-lg bg-[#FFF7ED] p-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="text-xs text-slate-800">
                <div className="font-semibold text-[#9A3412]">
                  Sedang Ter-mount: {mountedImage.vhdx_path} → {mountedImage.drive_letter}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                  Mode: {MOUNT_MODE_LABELS[mountedImage.mode]}
                  {mountedImage.diff_vhdx_path ? ` · Diff: ${mountedImage.diff_vhdx_path}` : ''}
                </div>
              </div>
              <span className="shrink-0 font-mono text-[11px] text-slate-500">
                {new Date(mountedImage.mounted_at).toLocaleTimeString('id-ID')}
              </span>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <input
                value={dismountComment}
                onChange={(e) => setDismountComment(e.target.value)}
                placeholder="Catatan perubahan (opsional saat Commit)..."
                className="flex-1 rounded-lg border border-orange-200 bg-white px-3 py-2 text-xs text-slate-900"
              />
              <div className="flex items-center gap-2">
                {mountedImage.mode !== 'read_only' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDismount(true)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#C2410C] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#9A3412] whitespace-nowrap"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Dismount &amp; Commit
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDismount(false)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  {mountedImage.mode === 'read_only' ? 'Dismount' : 'Rollback & Dismount'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleMount} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
              <div className="md:col-span-5">
                <label htmlFor="mnt-rp" className="block text-xs font-medium text-slate-700">
                  Pilih Restore Point
                </label>
                <select
                  id="mnt-rp"
                  value={effectiveRpId}
                  onChange={(e) => setSelectedRpId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  {restorePoints.map((rp) => (
                    <option key={rp.id} value={rp.id}>
                      {rp.id} · {rp.filename} ({rp.state})
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="mnt-drv" className="block text-xs font-medium text-slate-700">
                  Huruf Drive
                </label>
                <select
                  id="mnt-drv"
                  value={mountDrive}
                  onChange={(e) => setMountDrive(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                >
                  {['M:', 'N:', 'O:', 'P:', 'Q:', 'R:'].map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <label htmlFor="mnt-mode" className="block text-xs font-medium text-slate-700">
                  Mode Mount
                </label>
                <select
                  id="mnt-mode"
                  value={mountMode}
                  onChange={(e) => setMountMode(e.target.value as MountMode)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  <option value="read_only">Read-Only</option>
                  <option value="differencing_rw">Differencing RW (.avhdx)</option>
                  <option value="read_write">Read-Write (Langsung)</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={busy || !mountSafety.allowed || !effectiveRpId}
                  className="w-full rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-medium text-white hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap"
                >
                  Mount ke {mountDrive}
                </button>
              </div>
            </div>

            {!mountSafety.allowed && (
              <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span>{mountSafety.warning}</span>
              </div>
            )}
          </form>
        )}
      </section>

      {/* Restore Point Management Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Manajemen Restore Point</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Rantai VHDX/AVHDX aktif. Merge menyatukan seluruh snapshot agar boot iSCSI tetap cepat.
            </p>
          </div>
          <button
            type="button"
            disabled={busy || restorePoints.length < 2 || Boolean(mountedImage)}
            onClick={() => setMergeOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <GitMerge className="h-3.5 w-3.5 text-[#C2410C]" />
            Merge Rantai ({restorePoints.length})
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="px-5 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">Creation Time</th>
                <th className="px-4 py-3 font-medium">State</th>
                <th className="px-4 py-3 font-medium">Comment</th>
                <th className="px-4 py-3 font-medium text-right">Ukuran</th>
                <th className="px-5 py-3 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {restorePoints.map((rp) => (
                <tr key={rp.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3.5">
                    <div className="font-mono font-semibold text-slate-900 whitespace-nowrap">{rp.id}</div>
                    <div className="font-mono text-[11px] text-slate-500">{rp.filename}</div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                    {new Date(rp.created_at).toLocaleDateString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <span
                      className={`font-semibold ${
                        rp.state === 'current'
                          ? 'text-emerald-700'
                          : rp.state === 'base'
                            ? 'text-slate-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {rp.state === 'current' ? 'Current' : rp.state === 'base' ? 'Base' : 'Available'}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-slate-700">{rp.comment}</td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                    {rp.size_gb.toFixed(1)} GB
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {rp.state !== 'current' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setError(null);
                            try {
                              await onApplyRestorePoint(rp.id);
                              setNotice(`Restore point ${rp.id} dijadikan aktif (Current).`);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Gagal apply restore point.');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Apply
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Ubah komentar ${rp.id}`}
                        onClick={() => {
                          setEditingRp(rp);
                          setEditComment(rp.comment);
                        }}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {rp.state !== 'current' && (
                        <button
                          type="button"
                          aria-label={`Hapus ${rp.id}`}
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setError(null);
                            try {
                              await onDeleteRestorePoint(rp.id);
                              setNotice(`Restore point ${rp.id} dihapus.`);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Gagal menghapus restore point.');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pending Super User Commits */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-semibold text-slate-900">Sesi Super User Aktif</h2>
        {superClients.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            Tidak ada client dalam mode Super User saat ini. Aktifkan Super User dari menu Client Diskless untuk memperbarui master image.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {superClients.map((client) => (
              <div key={client.id} className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {client.hostname}{' '}
                    <span className="font-mono text-xs font-normal text-slate-500">({client.mac})</span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    Writeback tersimpan:{' '}
                    <span className="font-mono tabular-nums text-slate-800">
                      {client.writeback_ram_mb} MB RAM + {client.writeback_ssd_mb} MB SSD
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await onCommit(client.id, `Update golden dari Super User ${client.hostname}`);
                        setNotice(`Versi baru dibuat dari ${client.hostname}.`);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-lg bg-[#C2410C] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#9A3412] whitespace-nowrap"
                  >
                    Save ke Golden
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await onDiscard(client.id);
                        setNotice(`Writeback ${client.hostname} dibuang.`);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800 hover:bg-rose-100 whitespace-nowrap"
                  >
                    Discard
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Versioned VHDX Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">Riwayat Versi VHDX (LUN 0)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="px-6 py-3 font-medium">Versi</th>
                <th className="px-6 py-3 font-medium">File VHDX</th>
                <th className="px-6 py-3 font-medium">Catatan</th>
                <th className="px-6 py-3 font-medium text-right">Ukuran</th>
                <th className="px-6 py-3 font-medium">Status</th>
                <th className="px-6 py-3 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {images.map((img) => (
                <tr key={img.version} className="hover:bg-slate-50">
                  <td className="px-6 py-3.5 font-mono font-semibold tabular-nums text-slate-900">
                    {img.version}
                  </td>
                  <td className="px-6 py-3.5 font-mono text-slate-700">{img.filename}</td>
                  <td className="px-6 py-3.5 text-slate-700">
                    <div>{img.notes}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {new Date(img.created_at).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                      {img.committed_from ? ` · dari ${img.committed_from}` : ''}
                      {img.snapshot_taken ? ' · snapshot tersedia' : ''}
                    </div>
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-800">
                    {img.size_gb.toFixed(1)} GB
                  </td>
                  <td className="px-6 py-3.5">
                    {img.active ? (
                      <span className="font-semibold text-emerald-700">Aktif</span>
                    ) : (
                      <span className="text-slate-500">Siap rollback</span>
                    )}
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    {!img.active && (
                      <button
                        type="button"
                        onClick={() => setRollbackTarget(img)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                      >
                        <History className="h-3.5 w-3.5" />
                        Rollback
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={Boolean(rollbackTarget)}
        title={`Rollback ke ${rollbackTarget?.version ?? ''}`}
        description="Client yang boot berikutnya akan menggunakan image ini pada LUN 0. Writeback GameSave (S:) tidak terpengaruh."
        onClose={() => setRollbackTarget(null)}
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setRollbackTarget(null)}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={confirmRollback}
            className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-medium text-white hover:bg-[#9A3412]"
          >
            Konfirmasi Rollback
          </button>
        </div>
      </Modal>

      <Modal
        open={Boolean(editingRp)}
        title={`Ubah Komentar ${editingRp?.id ?? ''}`}
        description="Berikan label jelas agar admin mudah melacak perubahan Golden Image."
        onClose={() => setEditingRp(null)}
      >
        <form onSubmit={handleSaveComment} className="space-y-4">
          <input
            value={editComment}
            onChange={(e) => setEditComment(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingRp(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-medium text-white hover:bg-[#9A3412]"
            >
              Simpan
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={mergeOpen}
        title="Merge Seluruh Restore Point"
        description={`Aksi ini menggabungkan ${restorePoints.length} restore point menjadi satu file VHDX tunggal agar latensi baca iSCSI optimal.`}
        onClose={() => setMergeOpen(false)}
      >
        <form onSubmit={handleConfirmMerge} className="space-y-4">
          <div>
            <label htmlFor="merge-note" className="block text-xs font-medium text-slate-700">
              Catatan Merge
            </label>
            <input
              id="merge-note"
              value={mergeComment}
              onChange={(e) => setMergeComment(e.target.value)}
              placeholder="Consolidated Win11 24H2 + Vanguard clean image"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMergeOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-medium text-white hover:bg-[#9A3412]"
            >
              Jalankan Merge
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
