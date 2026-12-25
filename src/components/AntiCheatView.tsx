import React, { useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import type { ClientRecord } from '../types';
import { evaluateAntiCheatReadiness, type ReadinessVerdict } from '../lib/rustboot-logic';

interface AntiCheatViewProps {
  clients: ClientRecord[];
}

const BIOS_CHECKLIST = [
  {
    item: 'Boot Mode UEFI (CSM Disabled)',
    detail: 'Nonaktifkan Compatibility Support Module agar Windows 11 & iPXE Secure Boot berjalan murni UEFI.',
  },
  {
    item: 'TPM 2.0 (AMD fTPM / Intel PTT)',
    detail: 'Aktifkan Firmware TPM 2.0. Agent menjalankan Tpm-Maintenance hanya untuk pembacaan status kesehatan.',
  },
  {
    item: 'Secure Boot (Standard Mode)',
    detail: 'Pastikan Secure Boot Enabled dengan Microsoft UEFI CA agar snponly-shim.efi & Vanguard valid.',
  },
  {
    item: 'IOMMU (Intel VT-d / AMD-Vi)',
    detail: 'Aktifkan virtualisasi & IOMMU di BIOS untuk kompatibilitas VBS dan Memory Integrity (HVCI).',
  },
  {
    item: 'Memory Integrity (HVCI) & VBS',
    detail: 'Aktifkan Core Isolation di Golden Image; pastikan tidak ada driver .sys lawas non-HVCI.',
  },
  {
    item: 'Lokasi Install Game di Drive D:',
    detail: 'Hindari pemasangan game anti-cheat di drive OS (C:) agar writeback reset tidak memicu konflik cache.',
  },
];

function BoolCell({ ok, label }: { ok: boolean; label?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${ok ? 'text-emerald-700' : 'text-rose-700'}`}>
      {ok ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <XCircle className="h-3.5 w-3.5 shrink-0" />}
      <span>{label ?? (ok ? 'ON' : 'OFF')}</span>
    </span>
  );
}

export function AntiCheatView({ clients }: AntiCheatViewProps) {
  const [filter, setFilter] = useState<'all' | ReadinessVerdict>('all');

  const evaluated = useMemo(
    () =>
      clients.map((client) => ({
        client,
        report: evaluateAntiCheatReadiness(client),
      })),
    [clients],
  );

  const counts = useMemo(() => {
    let ready = 0;
    let warning = 0;
    let blocked = 0;
    for (const item of evaluated) {
      if (item.report.verdict === 'ready') ready += 1;
      else if (item.report.verdict === 'warning') warning += 1;
      else blocked += 1;
    }
    return { ready, warning, blocked, total: evaluated.length };
  }, [evaluated]);

  const rows = useMemo(() => {
    if (filter === 'all') return evaluated;
    return evaluated.filter((item) => item.report.verdict === filter);
  }, [evaluated, filter]);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Anti-Cheat Readiness Monitor</h1>
        <p className="mt-1 text-sm text-slate-600">
          Telemetri read-only untuk memeriksa kesiapan TPM 2.0, Secure Boot, VBS, HVCI, dan IOMMU di setiap PC client (Vanguard / FACEIT / EAC).
        </p>
      </div>

      {/* Zero-tampering guarantee banner */}
      <section className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-5 py-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
        <div className="text-xs leading-relaxed text-emerald-950">
          <div className="font-semibold">Mode Diagnostik Bersih — Tanpa Bypass &amp; Tanpa Hooking</div>
          <p className="mt-0.5 text-emerald-900/90">
            Agent <span className="font-mono">arwandiskless-anticheat</span> hanya membaca status keamanan Windows &amp; UEFI. Tidak ada DLL injection, tidak ada <span className="font-mono">WriteProcessMemory</span> / <span className="font-mono">CreateRemoteThread</span>, tidak ada kernel hooking, dan binary tidak di-obfuscate agar aman dari deteksi antivirus maupun anti-cheat.
          </p>
        </div>
      </section>

      {/* Summary KPI tiles */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Siap (Ready)</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700">{counts.ready}</div>
          <div className="mt-1 text-[11px] text-slate-500">Semua syarat aktif</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Peringatan (Warning)</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-600">{counts.warning}</div>
          <div className="mt-1 text-[11px] text-slate-500">IOMMU / VBS / drive game</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Terblokir (Blocked)</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-rose-700">{counts.blocked}</div>
          <div className="mt-1 text-[11px] text-slate-500">TPM / HVCI / driver non-HVCI</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Total Client Terpantau</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">{counts.total}</div>
          <div className="mt-1 text-[11px] text-slate-500">Telemetri heartbeat</div>
        </div>
      </section>

      {/* Per-client readiness matrix */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-6 py-4 sm:flex-row sm:items-center">
          <h2 className="text-base font-semibold text-slate-900">Matriks Kesiapan Client</h2>
          <div className="flex flex-nowrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {([
              ['all', `Semua (${counts.total})`],
              ['ready', `Ready (${counts.ready})`],
              ['warning', `Warning (${counts.warning})`],
              ['blocked', `Blocked (${counts.blocked})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  filter === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="px-5 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Boot</th>
                <th className="px-4 py-3 font-medium">TPM 2.0</th>
                <th className="px-4 py-3 font-medium">Secure Boot</th>
                <th className="px-4 py-3 font-medium">VBS</th>
                <th className="px-4 py-3 font-medium">HVCI</th>
                <th className="px-4 py-3 font-medium">IOMMU</th>
                <th className="px-4 py-3 font-medium">Drive</th>
                <th className="px-5 py-3 font-medium">Temuan &amp; Driver non-HVCI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-8 text-center text-slate-500">
                    Tidak ada client dengan status {filter}.
                  </td>
                </tr>
              ) : (
                rows.map(({ client, report }) => {
                  const hw = client.hardware;
                  const bootType = hw.boot_type ?? 'UEFI';
                  const gameDrive = (hw.game_install_drive ?? 'D:').toUpperCase();
                  const issues = [...report.missing, ...report.warnings];
                  return (
                    <tr key={client.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-slate-900 whitespace-nowrap">{client.hostname}</div>
                        <div className="font-mono text-[11px] text-slate-500">{client.ip}</div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {report.verdict === 'ready' && (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                          </span>
                        )}
                        {report.verdict === 'warning' && (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <AlertTriangle className="h-3.5 w-3.5" /> Warning
                          </span>
                        )}
                        {report.verdict === 'blocked' && (
                          <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                            <ShieldAlert className="h-3.5 w-3.5" /> Blocked
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono">
                        <span className={bootType === 'UEFI' ? 'text-slate-800' : 'font-semibold text-rose-700'}>
                          {bootType}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <BoolCell
                          ok={hw.tpm_2_0 && client.tpm_maintenance_ok}
                          label={!hw.tpm_2_0 ? 'OFF' : !client.tpm_maintenance_ok ? 'ERR' : 'OK'}
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <BoolCell ok={hw.uefi_secure_boot} />
                      </td>
                      <td className="px-4 py-3.5">
                        <BoolCell ok={hw.vbs_enabled !== false} />
                      </td>
                      <td className="px-4 py-3.5">
                        <BoolCell ok={hw.hvci_enabled} />
                      </td>
                      <td className="px-4 py-3.5">
                        <BoolCell ok={hw.iommu_enabled !== false} />
                      </td>
                      <td className="px-4 py-3.5 font-mono">
                        <span className={gameDrive.startsWith('C:') ? 'font-semibold text-amber-700' : 'text-slate-800'}>
                          {gameDrive}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {issues.length === 0 ? (
                          <span className="text-emerald-700">Siap Valorant / Vanguard</span>
                        ) : (
                          <ul className="space-y-0.5">
                            {report.missing.map((m) => (
                              <li key={m} className="text-rose-700">{m}</li>
                            ))}
                            {report.warnings.map((w) => (
                              <li key={w} className="text-amber-700">{w}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* BIOS/UEFI Setup Checklist */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-semibold text-slate-900">Checklist Setup BIOS / UEFI Client</h2>
        <p className="mt-1 text-xs text-slate-500">
          Gunakan daftar ini saat menyiapkan 5 PC uji coba pertama sebelum rollout ke 500 unit.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {BIOS_CHECKLIST.map((entry, idx) => (
            <div key={entry.item} className="flex gap-3 rounded-lg bg-slate-50 p-3.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white font-mono text-xs font-semibold text-[#C2410C] shadow-xs">
                {idx + 1}
              </span>
              <div className="text-xs">
                <div className="font-semibold text-slate-900">{entry.item}</div>
                <p className="mt-0.5 leading-relaxed text-slate-600">{entry.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
