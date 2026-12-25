import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Terminal } from 'lucide-react';
import type { RustWorkspaceFile } from '../types';

export function RustSourceView() {
  const [files, setFiles] = useState<RustWorkspaceFile[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('crates/arwandiskless-redirect/src/lib.rs');
  const [content, setContent] = useState<string>('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingFile, setLoadingFile] = useState(false);
  const [copied, setCopied] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | RustWorkspaceFile['category']>('all');

  useEffect(() => {
    let active = true;
    fetch('/api/workspace/files')
      .then((r) => r.json())
      .then((data: { files: RustWorkspaceFile[] }) => {
        if (!active) return;
        setFiles(data.files ?? []);
        if (data.files?.length && !data.files.some((f) => f.path === selectedPath)) {
          setSelectedPath(data.files[0].path);
        }
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedPath) return;
    let active = true;
    setLoadingFile(true);
    fetch(`/api/workspace/file?path=${encodeURIComponent(selectedPath)}`)
      .then((r) => r.json())
      .then((data: { content?: string }) => {
        if (!active) return;
        setContent(data.content ?? '');
      })
      .finally(() => {
        if (active) setLoadingFile(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPath]);

  const filteredFiles = useMemo(() => {
    if (categoryFilter === 'all') return files;
    return files.filter((f) => f.category === categoryFilter);
  }, [files, categoryFilter]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadSingle = () => {
    const filename = selectedPath.split('/').pop() ?? 'file.rs';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Arwan Diskless — Source Fullstack Rust Native</h1>
        <p className="mt-1 text-sm text-slate-600">
          Workspace Cargo lengkap 16 crate (termasuk <span className="font-mono text-xs text-slate-800">arwandiskless-anticheat</span>, <span className="font-mono text-xs text-slate-800">arwandiskless-mount</span>, <span className="font-mono text-xs text-slate-800">arwandiskless-redirect</span>, <span className="font-mono text-xs text-slate-800">arwandiskless-agent</span>) &amp; 11 dokumen produksi dengan copyright <span className="font-medium text-slate-800">Arwan Sihombing</span>.
        </p>
      </div>

      {/* Build Cross-Version Windows Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Terminal className="h-4 w-4 text-[#C2410C]" />
          <span>Build Native .exe &amp; ArwanDiskless-Setup.exe di Windows</span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-xs font-semibold text-slate-900">Win 10 / 11 + Inno Setup Installer</div>
            <code className="mt-1.5 block overflow-x-auto font-mono text-[11px] text-[#9A3412]">
              .\build-windows.ps1 -TargetProfile win10-11-x64 -BuildInstaller
            </code>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-xs font-semibold text-slate-900">Windows 7 / 8 / 8.1 Legacy (64-bit)</div>
            <code className="mt-1.5 block overflow-x-auto font-mono text-[11px] text-[#9A3412]">
              .\build-windows.ps1 -TargetProfile win7-8-x64
            </code>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-xs font-semibold text-slate-900">Pasang Windows Service (Admin)</div>
            <code className="mt-1.5 block overflow-x-auto font-mono text-[11px] text-[#9A3412]">
              .\scripts\install-service.ps1
            </code>
          </div>
        </div>
      </section>

      {/* Code Signing Gratis Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-slate-900">Code Signing Certificate Gratis — Apa yang Bisa &amp; Tidak Bisa</div>
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('signing');
              setSelectedPath('signing/README_CODE_SIGNING.md');
            }}
            className="text-xs font-medium text-[#C2410C] hover:underline whitespace-nowrap"
          >
            Buka panduan &amp; script →
          </button>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="font-semibold text-emerald-800">Internal Warnet / Diskless (Gratis)</div>
            <p className="mt-1 leading-relaxed text-slate-600">
              Self-Signed Root CA + PFX (<span className="font-mono">signing/create-self-signed-cert.ps1</span>). Impor <span className="font-mono">.cer</span> ke Golden Image agar 500 PC client percaya tanpa warning.
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="font-semibold text-emerald-800">Open-Source Publik (Gratis)</div>
            <p className="mt-1 leading-relaxed text-slate-600">
              SignPath Foundation (Cloud HSM, Public Trust). Wajib repo GitHub publik; template CI sudah tersedia di <span className="font-mono">signing/github-actions-signpath.yml</span>.
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="font-semibold text-rose-800">Closed-Source Publik (Tidak Gratis)</div>
            <p className="mt-1 leading-relaxed text-slate-600">
              Tidak ada CA publik gratis untuk app komersial tertutup. Azure Artifact Signing belum mendukung Indonesia; opsi global: DigiCert / Sectigo / GlobalSign OV/EV.
            </p>
          </div>
        </div>
      </section>

      {/* File Tree + Code Viewer */}
      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
        <aside className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-4">
          <div className="border-b border-slate-100 p-3">
            <div className="flex flex-nowrap items-center justify-between gap-0.5 rounded-lg bg-slate-100 p-1">
              {([
                ['all', 'Semua'],
                ['crate', 'Crate'],
                ['installer', 'Setup'],
                ['signing', 'Signing'],
                ['script', 'Script'],
                ['config', 'Config'],
                ['docs', 'Docs'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCategoryFilter(key)}
                  className={`shrink-0 rounded-md px-1.5 py-1 text-[10.5px] font-medium whitespace-nowrap ${
                    categoryFilter === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[540px] flex-1 overflow-y-auto p-2">
            {loadingList ? (
              <div className="p-4 text-xs text-slate-500">Memuat daftar file Cargo workspace...</div>
            ) : (
              filteredFiles.map((f) => {
                const active = f.path === selectedPath;
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setSelectedPath(f.path)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                      active ? 'bg-[#FFF7ED] text-[#9A3412]' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <FileCode2 className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#C2410C]' : 'text-slate-400'}`} />
                      <span className="truncate font-mono text-[11px]">{f.path}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400">
                      {Math.max(1, Math.round(f.size / 1024))}KB
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-[#0F172A] lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
            <span className="truncate font-mono text-xs font-medium text-slate-100">{selectedPath}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Disalin' : 'Salin'}
              </button>
              <button
                type="button"
                onClick={handleDownloadSingle}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-3 w-3" />
                Unduh file
              </button>
            </div>
          </div>

          <pre className="max-h-[540px] flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200">
            {loadingFile ? 'Memuat isi file...' : content}
          </pre>
        </section>
      </div>
    </div>
  );
}
