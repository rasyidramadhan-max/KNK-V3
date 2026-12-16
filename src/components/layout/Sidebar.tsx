import React from 'react';
import {
  BarChart3,
  Building2,
  CalendarDays,
  Cloud,
  CloudDownload,
  CloudUpload,
  Contact,
  CreditCard,
  Database,
  Flame,
  Landmark,
  LayoutGrid,
  LogOut,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  ReceiptText,
  ShoppingCart,
  Users,
  Wallet,
} from 'lucide-react';
import type { BrandConfig, CloudSyncStatus, TabId, UserAccountPublic } from '../../types/erp';
import { USER_ROLE_LABELS, canAccessTab } from '../../utils/authLogic';
import { getBrandFallbackLogo } from '../../utils/format';

interface SidebarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  brand: BrandConfig;
  currentUser: UserAccountPublic;
  unpaidCount: number;
  marginAlertCount?: number;
  onOpenBrandModal: () => void;
  onExportBackup: () => void;
  onLogout: () => void;
  isCloudConnected: boolean;
  syncStatus: CloudSyncStatus;
  onPullCloud: () => void;
  onPushCloud: () => void;
  isMobileMode: boolean;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'pos', label: 'Kasir (POS)', icon: ShoppingCart },
  { id: 'preorder', label: 'Pre-Order (PO)', icon: CalendarDays },
  { id: 'settlement', label: 'Pelunasan PO', icon: CreditCard },
  { id: 'customers', label: 'Pelanggan (CRM)', icon: Contact },
  { id: 'production', label: 'Produksi & BOM', icon: Flame },
  { id: 'products', label: 'Katalog Produk', icon: Package },
  { id: 'ingredients', label: 'Bahan Baku & Nota', icon: ReceiptText },
  { id: 'cashflow', label: 'Arus Kas', icon: Wallet },
  { id: 'reconciliation', label: 'Rekonsiliasi Bank', icon: Landmark },
  { id: 'analytics', label: 'Analitik & Margin', icon: BarChart3 },
  { id: 'assets', label: 'Aset & Inventaris', icon: Building2 },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  brand,
  currentUser,
  unpaidCount,
  marginAlertCount = 0,
  onOpenBrandModal,
  onExportBackup,
  onLogout,
  isCloudConnected,
  syncStatus,
  onPullCloud,
  onPushCloud,
  isMobileMode,
  isCollapsed,
  onToggleCollapse,
}) => {
  if (isMobileMode) return null;

  const fallbackLogo = getBrandFallbackLogo();
  const isAdmin = currentUser.role === 'admin';
  const visibleNavItems = NAV_ITEMS.filter((item) => canAccessTab(currentUser.role, item.id));

  return (
    <aside
      aria-label="Navigasi utama"
      data-collapsed={isCollapsed}
      className={`hidden lg:flex lg:flex-col fixed inset-y-0 left-0 bg-stone-900 text-stone-200 border-r border-stone-800 z-30 transition-[width] duration-200 ${
        isCollapsed ? 'w-[76px]' : 'w-64'
      }`}
    >
      {/* Brand Header */}
      <div
        className={`border-b border-stone-800 ${
          isCollapsed
            ? 'px-2 py-3 flex flex-col items-center gap-2'
            : 'flex items-center justify-between gap-1.5 px-3.5 py-3.5'
        }`}
      >
        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-2.5 min-w-0 flex-1'}`}>
          <img
            src={brand.logo || fallbackLogo}
            onError={(e) => {
              e.currentTarget.src = fallbackLogo;
            }}
            referrerPolicy="no-referrer"
            alt={`Logo ${brand.name}`}
            title={brand.name}
            className="w-9 h-9 rounded-xl object-cover border border-stone-700 shrink-0 bg-bakery-500"
          />
          {!isCollapsed && (
            <div className="min-w-0">
              <h1 className="font-bold text-[13px] text-white leading-snug line-clamp-2">
                {brand.name}
              </h1>
              <p className="text-[11px] text-stone-400 truncate">
                {brand.subtitle || 'ERP Bakery, PO & POS'}
              </p>
            </div>
          )}
        </div>

        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-0.5 shrink-0'}`}>
          {!isCollapsed && isAdmin && (
            <button
              type="button"
              onClick={onOpenBrandModal}
              aria-label="Edit Profil Toko dan Logo"
              title="Ganti Logo & Nama Toko"
              className="p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bakery-500"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Perluas sidebar' : 'Minimize sidebar'}
            aria-expanded={!isCollapsed}
            title={isCollapsed ? 'Perluas sidebar' : 'Minimize sidebar'}
            className="p-2 rounded-xl text-stone-300 hover:text-white hover:bg-stone-800 transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bakery-500"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className={`flex-1 ${isCollapsed ? 'px-2 py-3' : 'px-3 py-4'} space-y-1 overflow-y-auto`}>
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const badgeCount =
            item.id === 'settlement'
              ? unpaidCount
              : item.id === 'analytics'
              ? marginAlertCount
              : 0;
          const badgeTone = item.id === 'analytics' ? 'bg-amber-500 text-stone-950' : 'bg-rose-600 text-white';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-label={item.label}
              title={isCollapsed ? item.label : undefined}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center ${
                isCollapsed
                  ? 'justify-center px-2 py-2.5 relative'
                  : badgeCount > 0
                  ? 'justify-between px-3.5 py-2.5'
                  : 'gap-3 px-3.5 py-2.5'
              } rounded-xl text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bakery-500 ${
                isActive
                  ? 'bg-bakery-600 text-white shadow-sm'
                  : 'text-stone-300 hover:bg-stone-800 hover:text-white'
              }`}
            >
              {isCollapsed ? (
                <>
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  {badgeCount > 0 && (
                    <span
                      className={`absolute top-1 right-1.5 min-w-[16px] h-4 px-1 rounded-md text-[10px] font-bold flex items-center justify-center tabular-nums ${badgeTone}`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </>
              ) : (
                <>
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {badgeCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${badgeTone}`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}

        <div className="pt-3 mt-3 border-t border-stone-800 space-y-1">
          <button
            type="button"
            onClick={() => onSelectTab('accounts')}
            aria-label="Akun & Akses"
            title={isCollapsed ? 'Akun & Akses' : undefined}
            aria-current={activeTab === 'accounts' ? 'page' : undefined}
            className={`w-full flex items-center ${
              isCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3.5 py-2.5'
            } rounded-xl text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bakery-500 ${
              activeTab === 'accounts'
                ? 'bg-bakery-600 text-white shadow-sm'
                : 'text-stone-300 hover:bg-stone-800 hover:text-white'
            }`}
          >
            <Users className={isCollapsed ? 'w-[18px] h-[18px] shrink-0' : 'w-4 h-4 shrink-0'} />
            {!isCollapsed && <span className="truncate">Akun &amp; Akses</span>}
          </button>

          {canAccessTab(currentUser.role, 'appscript') && (
            <button
              type="button"
              onClick={() => onSelectTab('appscript')}
              aria-label="Google Sheets"
              title={isCollapsed ? 'Google Sheets' : undefined}
              aria-current={activeTab === 'appscript' ? 'page' : undefined}
              className={`w-full flex items-center ${
                isCollapsed ? 'justify-center px-2 py-2.5 relative' : 'justify-between px-3.5 py-2.5'
              } rounded-xl text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bakery-500 ${
                activeTab === 'appscript'
                  ? 'bg-bakery-600 text-white shadow-sm'
                  : 'text-stone-300 hover:bg-stone-800 hover:text-white'
              }`}
            >
              {isCollapsed ? (
                <>
                  <Cloud className="w-[18px] h-[18px] shrink-0" />
                  <span
                    className={`absolute top-1.5 right-2 w-2 h-2 rounded-full ${
                      syncStatus === 'syncing'
                        ? 'bg-amber-400 animate-pulse'
                        : syncStatus === 'error'
                        ? 'bg-rose-400'
                        : isCloudConnected
                        ? 'bg-emerald-400'
                        : 'bg-stone-600'
                    }`}
                  />
                </>
              ) : (
                <>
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
                </>
              )}
            </button>
          )}

          {canAccessTab(currentUser.role, 'backup') && (
            <button
              type="button"
              onClick={() => onSelectTab('backup')}
              aria-label="Backup & Data"
              title={isCollapsed ? 'Backup & Data' : undefined}
              aria-current={activeTab === 'backup' ? 'page' : undefined}
              className={`w-full flex items-center ${
                isCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3.5 py-2.5'
              } rounded-xl text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bakery-500 ${
                activeTab === 'backup'
                  ? 'bg-bakery-600 text-white shadow-sm'
                  : 'text-stone-300 hover:bg-stone-800 hover:text-white'
              }`}
            >
              <Database className={isCollapsed ? 'w-[18px] h-[18px] shrink-0' : 'w-4 h-4 shrink-0'} />
              {!isCollapsed && <span className="truncate">Backup &amp; Data</span>}
            </button>
          )}
        </div>
      </nav>

      {/* Active User & Database Footer */}
      {isCollapsed ? (
        <div className="p-2 border-t border-stone-800 bg-stone-950/50 flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectTab('accounts')}
            aria-label={`${currentUser.fullName} (${USER_ROLE_LABELS[currentUser.role]})`}
            title={`${currentUser.fullName} — ${USER_ROLE_LABELS[currentUser.role]}`}
            className="w-9 h-9 rounded-xl bg-bakery-600/20 border border-bakery-500/30 text-bakery-300 font-bold text-xs flex items-center justify-center hover:bg-bakery-600/30 transition"
          >
            {currentUser.fullName.slice(0, 1).toUpperCase()}
          </button>

          {isCloudConnected ? (
            <button
              type="button"
              disabled={syncStatus === 'syncing'}
              onClick={onPushCloud}
              aria-label="Kirim ke Google Sheets"
              title="Kirim ke Google Sheets"
              className="w-full py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white transition flex items-center justify-center"
            >
              <CloudUpload className="w-4 h-4" />
            </button>
          ) : isAdmin ? (
            <button
              type="button"
              onClick={onExportBackup}
              aria-label="Export Backup JSON"
              title="Export Backup JSON"
              className="w-full py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 transition flex items-center justify-center"
            >
              <Database className="w-4 h-4" />
            </button>
          ) : null}

          <button
            type="button"
            onClick={onLogout}
            aria-label="Keluar dari akun"
            title="Keluar dari akun"
            className="w-full py-2 rounded-xl bg-stone-800 hover:bg-rose-950 hover:text-rose-200 text-stone-300 transition flex items-center justify-center"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="p-3.5 border-t border-stone-800 bg-stone-950/50 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-800/80">
            <button
              type="button"
              onClick={() => onSelectTab('accounts')}
              className="flex items-center gap-2 min-w-0 text-left group"
            >
              <span className="w-8 h-8 rounded-xl bg-bakery-600/20 border border-bakery-500/30 text-bakery-300 font-bold text-xs flex items-center justify-center shrink-0">
                {currentUser.fullName.slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-bold text-white truncate group-hover:text-bakery-300 transition">
                  {currentUser.fullName}
                </span>
                <span className="block text-[10px] text-stone-400 truncate">
                  {USER_ROLE_LABELS[currentUser.role]}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Keluar dari akun"
              title="Keluar dari akun"
              className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-rose-950 hover:text-rose-200 text-stone-300 text-[11px] font-semibold inline-flex items-center gap-1 transition whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Keluar</span>
            </button>
          </div>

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
          ) : isAdmin ? (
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
          ) : null}
        </div>
      )}
    </aside>
  );
};

