import React from 'react';
import {
  Cpu,
  FolderSync,
  HardDrive,
  LayoutDashboard,
  Layers,
  Monitor,
  Network,
  FileCode2,
  ShieldCheck,
  X,
} from 'lucide-react';

export type NavTab =
  | 'overview'
  | 'clients'
  | 'anticheat'
  | 'images'
  | 'drivers'
  | 'storage'
  | 'redirect'
  | 'boot'
  | 'source';

interface SidebarProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  pendingSuperCount: number;
  unmatchedNicCount: number;
  blockedAntiCheatCount: number;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'clients', label: 'Client Diskless', icon: Monitor },
  { id: 'anticheat', label: 'Anti-Cheat Ready', icon: ShieldCheck },
  { id: 'images', label: 'Golden Image', icon: Layers },
  { id: 'drivers', label: 'Driver Layer', icon: Cpu },
  { id: 'storage', label: 'Storage & Cache', icon: HardDrive },
  { id: 'redirect', label: 'Redirect & Registry', icon: FolderSync },
  { id: 'boot', label: 'Boot & Config', icon: Network },
  { id: 'source', label: 'Source Rust', icon: FileCode2 },
];

export function Sidebar({
  activeTab,
  onSelect,
  mobileOpen,
  onCloseMobile,
  pendingSuperCount,
  unmatchedNicCount,
  blockedAntiCheatCount,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white">
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
        <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Arwan Diskless
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Tutup navigasi"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 md:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 p-3" aria-label="Navigasi utama">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const alertCount =
            item.id === 'clients'
              ? pendingSuperCount
              : item.id === 'drivers'
                ? unmatchedNicCount
                : item.id === 'anticheat'
                  ? blockedAntiCheatCount
                  : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              aria-current={active ? 'page' : undefined}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C] ${
                active
                  ? 'bg-[#FFF7ED] text-[#9A3412]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 whitespace-nowrap truncate">
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#C2410C]' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </span>
              {alertCount > 0 && (
                <span className="font-mono text-xs font-semibold tabular-nums text-[#C2410C]">
                  {alertCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 px-5 py-4 text-xs text-slate-500">
        <div className="font-medium text-slate-700">Arwan Sihombing</div>
        <div className="mt-1 leading-relaxed">
          Copyright (c) 2025 Arwan Sihombing. All rights reserved.
        </div>
        <div className="mt-1.5 text-[11px] text-slate-400">
          Win 7–11 · Server 2016–2025 · Static CRT
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-60 shrink-0 md:block">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div className="w-64 max-w-[82vw]">{navContent}</div>
          <button
            type="button"
            aria-label="Tutup menu samping"
            className="flex-1 bg-slate-900/35"
            onClick={onCloseMobile}
          />
        </div>
      )}
    </>
  );
}
