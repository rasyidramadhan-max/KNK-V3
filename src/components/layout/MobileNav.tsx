import React, { useState } from 'react';
import {
  BarChart3,
  Building2,
  CalendarDays,
  Cloud,
  Contact,
  CreditCard,
  Database,
  Flame,
  Landmark,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  ShoppingCart,
  Store,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { CloudSyncStatus, TabId, UserAccountPublic } from '../../types/erp';
import { USER_ROLE_LABELS, canAccessTab } from '../../utils/authLogic';

interface MobileBottomNavProps {
  activeTab: TabId;
  currentUser: UserAccountPublic;
  unpaidCount: number;
  marginAlertCount?: number;
  onSelectTab: (tab: TabId) => void;
  onOpenBrandModal: () => void;
  onLogout: () => void;
  isCloudConnected: boolean;
  syncStatus: CloudSyncStatus;
  isMobileMode: boolean;
}

const BOTTOM_TABS: Array<{
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Beranda', icon: LayoutGrid },
  { id: 'pos', label: 'Kasir', icon: ShoppingCart },
  { id: 'preorder', label: 'PO', icon: CalendarDays },
  { id: 'production', label: 'Produksi', icon: Flame },
];

const MORE_MENU_TABS: Array<{
  id: TabId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'settlement', label: 'Pelunasan PO', subtitle: 'Tagihan & cicilan', icon: CreditCard },
  { id: 'customers', label: 'Pelanggan (CRM)', subtitle: 'Riwayat & tagih WA', icon: Contact },
  { id: 'products', label: 'Katalog Produk', subtitle: 'Harga, stok & foto', icon: Package },
  { id: 'ingredients', label: 'Bahan & Nota', subtitle: 'Stok dapur & belanja', icon: ReceiptText },
  { id: 'cashflow', label: 'Arus Kas', subtitle: 'Masuk, keluar & CSV', icon: Wallet },
  { id: 'reconciliation', label: 'Rekonsiliasi Bank', subtitle: 'GoPay Merchant & keluar', icon: Landmark },
  { id: 'analytics', label: 'Analitik & Margin', subtitle: 'Tren omzet, terlaris & HPP', icon: BarChart3 },
  { id: 'assets', label: 'Aset & Alat', subtitle: 'Inventaris peralatan', icon: Building2 },
  { id: 'accounts', label: 'Akun & Akses', subtitle: 'Profil, sandi & staf', icon: Users },
  { id: 'appscript', label: 'Google Sheets', subtitle: 'Database cloud GSheet', icon: Cloud },
  { id: 'backup', label: 'Backup & Data', subtitle: 'Simpan & pulihkan JSON', icon: Database },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  currentUser,
  unpaidCount,
  marginAlertCount = 0,
  onSelectTab,
  onOpenBrandModal,
  onLogout,
  isCloudConnected,
  syncStatus,
  isMobileMode,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = currentUser.role === 'admin';
  const visibleBottomTabs = BOTTOM_TABS.filter((t) => canAccessTab(currentUser.role, t.id));
  const visibleMoreTabs = MORE_MENU_TABS.filter((t) => canAccessTab(currentUser.role, t.id));
  const isMoreActive = visibleMoreTabs.some((t) => t.id === activeTab);

  const storageStatusText =
    syncStatus === 'syncing'
      ? 'Menyinkronkan ke Google Sheets...'
      : syncStatus === 'error'
      ? 'Gagal sinkron Google Sheets (data tersimpan lokal)'
      : isCloudConnected
      ? 'Terhubung Google Sheets + Cache Lokal'
      : 'Lokal Browser (Hubungkan GSheet di menu)';

  return (
    <>
      {menuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu lainnya"
          className="fixed inset-0 z-40 bg-stone-950/50 backdrop-blur-[2px] flex items-end justify-center"
          onClick={() => setMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[430px] bg-white rounded-t-3xl border-t border-stone-200 p-4 pb-6 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-stone-100">
              <div>
                <h3 className="font-bold text-stone-900 text-sm">Semua Menu ERP</h3>
                <p className="text-[11px] text-stone-500">{storageStatusText}</p>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Tutup menu"
                className="p-1.5 rounded-xl bg-stone-100 text-stone-600 hover:bg-stone-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl bg-stone-50 border border-stone-200/80">
              <div className="min-w-0">
                <p className="text-xs font-bold text-stone-900 truncate">{currentUser.fullName}</p>
                <p className="text-[11px] text-stone-500 truncate">
                  @{currentUser.username} · {USER_ROLE_LABELS[currentUser.role]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onLogout();
                }}
                className="px-3 py-1.5 rounded-xl bg-white border border-stone-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-xs font-semibold text-stone-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Keluar</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {visibleMoreTabs.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMenuOpen(false);
                    }}
                    className={`relative text-left p-3 rounded-2xl border transition flex items-start gap-2.5 ${
                      active
                        ? 'bg-bakery-50 border-bakery-300 text-bakery-900'
                        : 'bg-stone-50 border-stone-200/80 text-stone-800 hover:bg-stone-100'
                    }`}
                  >
                    <div
                      className={`p-2 rounded-xl shrink-0 ${
                        active ? 'bg-bakery-600 text-white' : 'bg-white text-stone-700 border border-stone-200'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{item.label}</p>
                      <p className="text-[10px] text-stone-500 truncate">{item.subtitle}</p>
                    </div>
                    {item.id === 'settlement' && unpaidCount > 0 && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold tabular-nums">
                        {unpaidCount}
                      </span>
                    )}
                    {item.id === 'analytics' && marginAlertCount > 0 && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-amber-500 text-stone-950 text-[10px] font-bold tabular-nums">
                        {marginAlertCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenBrandModal();
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold flex items-center justify-center gap-2"
              >
                <Store className="w-3.5 h-3.5" />
                <span>Ubah Nama, Alamat & Logo Toko</span>
              </button>
            )}
          </div>
        </div>
      )}

      <nav
        aria-label="Navigasi seluler"
        className={`${
          isMobileMode ? 'flex max-w-[430px] mx-auto' : 'flex lg:hidden'
        } fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-stone-200 px-1.5 py-1.5 items-center justify-around shadow-lg`}
      >
        {visibleBottomTabs.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onSelectTab(item.id);
              }}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-xl text-[10px] font-semibold transition ${
                active ? 'text-bakery-700 bg-bakery-50' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          className={`relative flex flex-col items-center justify-center py-1 px-2.5 rounded-xl text-[10px] font-semibold transition ${
            menuOpen || isMoreActive
              ? 'text-bakery-700 bg-bakery-50'
              : 'text-stone-500 hover:text-stone-800'
          }`}
        >
          <Menu className="w-4 h-4 mb-0.5" />
          <span>Menu</span>
          {unpaidCount > 0 && canAccessTab(currentUser.role, 'settlement') && (
            <span className="absolute top-0.5 right-1 px-1 rounded bg-rose-600 text-white text-[9px] font-bold leading-tight tabular-nums">
              {unpaidCount}
            </span>
          )}
        </button>
      </nav>
    </>
  );
};
