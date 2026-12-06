import React from 'react';
import {
  Building2,
  CalendarDays,
  Cloud,
  CloudDownload,
  CloudUpload,
  CreditCard,
  Database,
  Flame,
  LayoutGrid,
  Package,
  Pencil,
  ReceiptText,
  ShoppingCart,
  Wallet,
} from 'lucide-react';
import type { BrandConfig, CloudSyncStatus, TabId } from '../../types/erp';
import { getBrandFallbackLogo } from '../../utils/format';

interface SidebarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  brand: BrandConfig;
  unpaidCount: number;
  onOpenBrandModal: () => void;
  onExportBackup: () => void;
  isCloudConnected: boolean;
  syncStatus: CloudSyncStatus;
  onPullCloud: () => void;
  onPushCloud: () => void;
  isMobileMode: boolean;
}

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'pos', label: 'Kasir (POS)', icon: ShoppingCart },
  { id: 'preorder', label: 'Pre-Order (PO)', icon: CalendarDays },
  { id: 'settlement', label: 'Pelunasan PO', icon: CreditCard },
  { id: 'production', label: 'Produksi & BOM', icon: Flame },
  { id: 'products', label: 'Katalog Produk', icon: Package },
  { id: 'ingredients', label: 'Bahan Baku & Nota', icon: ReceiptText },
  { id: 'cashflow', label: 'Arus Kas', icon: Wallet },
  { id: 'assets', label: 'Aset & Inventaris', icon: Building2 },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  brand,
  unpaidCount,
  onOpenBrandModal,
  onExportBackup,
  isCloudConnected,
  syncStatus,
  onPullCloud,
  onPushCloud,
  isMobileMode,
}) => {
  if (isMobileMode) return null;

  const fallbackLogo = getBrandFallbackLogo();

  return (
    <aside
      aria-label="Navigasi utama"
      className="hidden lg:flex lg:flex-col w-64 fixed inset-y-0 left-0 bg-stone-900 text-stone-200 border-r border-stone-800 z-30"
    >
      {/* Brand Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-stone-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={brand.logo || fallbackLogo}
            onError={(e) => {
              e.currentTarget.src = fallbackLogo;
            }}
            referrerPolicy="no-referrer"
            alt={`Logo ${brand.name}`}
            className="w-9 h-9 rounded-xl object-cover border border-stone-700 shrink-0 bg-bakery-500"
          />
          <div className="min-w-0">
            <h1 className="font-bold text-[13px] text-white leading-snug line-clamp-2">
              {brand.name}
            </h1>
            <p className="text-[11px] text-stone-400 truncate">
              {brand.subtitle || 'ERP Bakery, PO & POS'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenBrandModal}
          aria-label="Edit Profil Toko dan Logo"
          title="Ganti Logo & Nama Toko"
          className="p-2 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bakery-500"
        >
          <Pencil className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center ${
                item.id === 'settlement' ? 'justify-between' : 'gap-3'
              } px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-bakery-600 text-white shadow-sm'
                  : 'text-stone-300 hover:bg-stone-800 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'settlement' && unpaidCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md text-[11px] font-bold bg-rose-600 text-white tabular-nums">
                  {unpaidCount}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-3 mt-3 border-t border-stone-800 space-y-1">
          <button
            type="button"
            onClick={() => onSelectTab('appscript')}
            aria-current={activeTab === 'appscript' ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'appscript'
                ? 'bg-bakery-600 text-white shadow-sm'
                : 'text-stone-300 hover:bg-stone-800 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Cloud className="w-4 h-4 shrink-0" />
              <span className="truncate">Google Sheets</span>
            </span>
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                syncStatus === 'syncing'
                  ? 'bg-amber-400 animate-pulse'
                  : syncStatus === 'error'
                  ? 'bg-rose-400'
                  : isCloudConnected
                  ? 'bg-emerald-400'
                  : 'bg-stone-600'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('backup')}
            aria-current={activeTab === 'backup' ? 'page' : undefined}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'backup'
                ? 'bg-bakery-600 text-white shadow-sm'
                : 'text-stone-300 hover:bg-stone-800 hover:text-white'
            }`}
          >
            <Database className="w-4 h-4 shrink-0" />
            <span className="truncate">Backup &amp; Data</span>
          </button>
        </div>
      </nav>

      {/* Google Sheets & Local Storage Footer */}
      <div className="p-4 border-t border-stone-800 bg-stone-950/50 space-y-2.5">
        <div className="flex items-center justify-between text-xs gap-2">
          <span className="text-stone-400">Database</span>
          {syncStatus === 'syncing' ? (
            <span className="font-semibold text-amber-400 truncate">Menyinkronkan...</span>
          ) : syncStatus === 'error' ? (
            <span className="font-semibold text-rose-400 truncate">Gagal Sinkron</span>
          ) : isCloudConnected ? (
            <span className="font-semibold text-emerald-400 truncate">GSheet Aktif</span>
          ) : (
            <span className="font-semibold text-stone-400 truncate">Lokal (Offline)</span>
          )}
        </div>

        {isCloudConnected ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={syncStatus === 'syncing'}
              onClick={onPullCloud}
              className="py-2 px-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-50 text-xs font-semibold text-stone-200 transition flex items-center justify-center gap-1.5"
            >
              <CloudDownload className="w-3.5 h-3.5" />
              <span>Tarik</span>
            </button>
            <button
              type="button"
              disabled={syncStatus === 'syncing'}
              onClick={onPushCloud}
              className="py-2 px-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-xs font-semibold text-white transition flex items-center justify-center gap-1.5"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>Kirim</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onSelectTab('appscript')}
              className="py-2 px-2.5 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-xs font-semibold text-white transition flex items-center justify-center gap-1.5"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Konek GSheet</span>
            </button>
            <button
              type="button"
              onClick={onExportBackup}
              className="py-2 px-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-200 transition flex items-center justify-center gap-1.5"
            >
              <Database className="w-3.5 h-3.5" />
              <span>JSON</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
