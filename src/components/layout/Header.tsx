import React from 'react';
import { LogOut, Monitor, PanelLeftClose, PanelLeftOpen, Plus, Smartphone, User } from 'lucide-react';
import type { BrandConfig, TabId, UserAccountPublic, ViewMode } from '../../types/erp';
import { getBrandFallbackLogo } from '../../utils/format';
import { PWAInstallButton } from '../common/PWAInstallButton';

export const PAGE_META: Record<TabId, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Ringkasan arus kas, piutang PO, bahan menipis, dan nilai aset',
  },
  pos: {
    title: 'Kasir (POS)',
    subtitle: 'Penjualan langsung di etalase dengan cetak struk',
  },
  preorder: {
    title: 'Pre-Order (PO)',
    subtitle: 'Kelola pesanan terjadwal, DP, dan status pengerjaan',
  },
  settlement: {
    title: 'Pelunasan PO',
    subtitle: 'Pantau piutang PO dan catat cicilan atau pelunasan',
  },
  customers: {
    title: 'Pelanggan (CRM)',
    subtitle: 'Database pelanggan otomatis, riwayat belanja, & kirim tagihan WhatsApp 1-klik',
  },
  production: {
    title: 'Produksi & BOM',
    subtitle: 'Pilih PO yang diproduksi, potong stok bahan, tambah stok produk',
  },
  products: {
    title: 'Katalog Produk',
    subtitle: 'Kelola produk berbasis foto, HPP, harga jual, dan resep BOM',
  },
  ingredients: {
    title: 'Bahan Baku & Nota',
    subtitle: 'Stok dapur dan input pembelian berdasarkan harga aktual nota',
  },
  cashflow: {
    title: 'Arus Kas',
    subtitle: 'Pencatatan uang masuk dan keluar lengkap dengan export CSV',
  },
  reconciliation: {
    title: 'Rekonsiliasi Bank',
    subtitle: 'Tarik pemasukan dari data GoPay Merchant & pengeluaran dari daftar pengeluaran GoPay',
  },
  analytics: {
    title: 'Analitik & Margin',
    subtitle: 'Grafik tren omzet harian/bulanan, produk terlaris, dan alert margin aktual BOM',
  },
  assets: {
    title: 'Aset & Inventaris',
    subtitle: 'Daftar peralatan oven, mixer, showcase, dan kondisi aset',
  },
  accounts: {
    title: 'Akun & Akses',
    subtitle: 'Profil pengguna, ganti password, dan pengelolaan akun staf',
  },
  appscript: {
    title: 'Google Sheets (Cloud)',
    subtitle: 'Simpan & sinkronkan data ERP di Google Spreadsheet via Apps Script',
  },
  backup: {
    title: 'Backup & Data',
    subtitle: 'Unduh cadangan JSON, pulihkan data antar perangkat, dan reset demo',
  },
};

interface HeaderProps {
  activeTab: TabId;
  brand: BrandConfig;
  viewMode: ViewMode;
  currentUser: UserAccountPublic;
  canEditBrand: boolean;
  canCreatePO: boolean;
  onChangeViewMode: (mode: ViewMode) => void;
  onOpenBrandModal: () => void;
  onOpenPOModal: () => void;
  onOpenAccounts: () => void;
  onLogout: () => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  brand,
  viewMode,
  currentUser,
  canEditBrand,
  canCreatePO,
  onChangeViewMode,
  onOpenBrandModal,
  onOpenPOModal,
  onOpenAccounts,
  onLogout,
  isSidebarCollapsed = false,
  onToggleSidebar,
}) => {
  const isMobileMode = viewMode === 'mobile';
  const meta = PAGE_META[activeTab];
  const fallbackLogo = getBrandFallbackLogo();

  return (
    <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-stone-200 px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2.5">
      <div className="flex items-center gap-2 min-w-0">
        {!isMobileMode && onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={isSidebarCollapsed ? 'Perluas sidebar' : 'Minimize sidebar'}
            aria-expanded={!isSidebarCollapsed}
            title={isSidebarCollapsed ? 'Perluas sidebar' : 'Minimize sidebar'}
            className="hidden lg:inline-flex items-center justify-center w-9 h-9 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-600 hover:text-stone-900 transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bakery-500"
          >
            {isSidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
        {canEditBrand ? (
          <button
            type="button"
            onClick={onOpenBrandModal}
            aria-label="Edit Profil Toko dan Logo"
            className={`${isMobileMode ? 'flex' : 'flex lg:hidden'} shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bakery-500`}
          >
            <img
              src={brand.logo || fallbackLogo}
              onError={(e) => {
                e.currentTarget.src = fallbackLogo;
              }}
              referrerPolicy="no-referrer"
              alt={`Logo ${brand.name}`}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border border-stone-200 bg-bakery-500"
            />
          </button>
        ) : (
          <div className={`${isMobileMode ? 'flex' : 'flex lg:hidden'} shrink-0`}>
            <img
              src={brand.logo || fallbackLogo}
              onError={(e) => {
                e.currentTarget.src = fallbackLogo;
              }}
              referrerPolicy="no-referrer"
              alt={`Logo ${brand.name}`}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border border-stone-200 bg-bakery-500"
            />
          </div>
        )}
        <div className="min-w-0">
          <p
            className={`${
              isMobileMode ? 'block' : 'block lg:hidden'
            } text-[10px] font-bold text-bakery-700 truncate leading-none mb-0.5`}
          >
            {brand.name}
          </p>
          <h2 className="text-sm sm:text-xl font-bold text-stone-900 leading-tight truncate">
            {meta.title}
          </h2>
          {!isMobileMode && (
            <p className="hidden sm:block text-xs text-stone-500 truncate">{meta.subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div
          role="group"
          aria-label="Mode tampilan"
          className="hidden sm:inline-flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200"
        >
          <button
            type="button"
            onClick={() => onChangeViewMode('desktop')}
            aria-pressed={viewMode === 'desktop'}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 whitespace-nowrap ${
              viewMode === 'desktop'
                ? 'bg-stone-900 text-white shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Desktop</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('mobile')}
            aria-pressed={viewMode === 'mobile'}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 whitespace-nowrap ${
              viewMode === 'mobile'
                ? 'bg-bakery-600 text-white shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>HP</span>
          </button>
        </div>

        <PWAInstallButton />

        {!isMobileMode && (
          <button
            type="button"
            onClick={onOpenAccounts}
            aria-label="Akun saya"
            className="hidden md:inline-flex lg:hidden items-center gap-1.5 px-2.5 py-2 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-xs font-semibold text-stone-700 whitespace-nowrap shrink-0"
          >
            <User className="w-3.5 h-3.5" />
            <span>@{currentUser.username}</span>
          </button>
        )}

        {canCreatePO && (
          <button
            type="button"
            onClick={onOpenPOModal}
            className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold shadow-sm transition whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>PO</span>
          </button>
        )}

        <button
          type="button"
          onClick={onLogout}
          aria-label="Keluar dari akun"
          title="Keluar dari akun"
          className={`${
            isMobileMode ? 'inline-flex' : 'inline-flex lg:hidden'
          } items-center gap-1 p-2 sm:px-2.5 sm:py-2 rounded-xl border border-stone-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-stone-600 text-xs font-semibold transition whitespace-nowrap shrink-0`}
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Keluar</span>
        </button>
      </div>
    </header>
  );
};
