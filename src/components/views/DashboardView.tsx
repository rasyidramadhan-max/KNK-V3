import React from 'react';
import type { AppState, TabId, UserRole } from '../../types/erp';
import { canAccessTab } from '../../utils/authLogic';
import { computeDashboardMetrics } from '../../utils/erpLogic';
import { formatRupiah } from '../../utils/format';

interface DashboardViewProps {
  state: AppState;
  userRole: UserRole;
  isMobileMode: boolean;
  onNavigate: (tab: TabId) => void;
  onOpenBrandModal: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  userRole,
  isMobileMode,
  onNavigate,
  onOpenBrandModal,
}) => {
  const metrics = computeDashboardMetrics(state);
  const recentCashflow = state.cashflow.slice(0, 6);
  const canEditBrand = userRole === 'admin';
  const canCashflow = canAccessTab(userRole, 'cashflow');
  const canIngredients = canAccessTab(userRole, 'ingredients');
  const canAssets = canAccessTab(userRole, 'assets');
  const liveDate = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-3.5 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] sm:text-xs font-medium text-stone-500">{liveDate}</p>
        {canEditBrand && (
          <button
            type="button"
            onClick={onOpenBrandModal}
            className="text-[11px] sm:text-xs font-semibold text-bakery-700 hover:underline"
          >
            Ubah Logo & Nama Toko
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div
        className={`grid gap-2.5 sm:gap-3.5 ${
          isMobileMode ? 'grid-cols-2' : 'grid-cols-2 xl:grid-cols-4'
        }`}
      >
        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-stone-200/80">
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Uang Masuk</p>
          <p className="text-base sm:text-2xl font-extrabold text-emerald-700 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(metrics.cashIn)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-stone-400 mt-0.5 truncate">
            POS, DP & Pelunasan PO
          </p>
        </div>

        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-stone-200/80">
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Uang Keluar</p>
          <p className="text-base sm:text-2xl font-extrabold text-rose-600 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(metrics.cashOut)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-stone-400 mt-0.5 truncate">
            Nota Bahan, Aset & Biaya
          </p>
        </div>

        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-stone-200/80">
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Saldo Kas Bersih</p>
          <p className="text-base sm:text-2xl font-extrabold text-stone-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(metrics.netCash)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-stone-400 mt-0.5 truncate">
            Akumulasi kas saat ini
          </p>
        </div>

        <div className="bg-bakery-50 rounded-2xl p-3 sm:p-4 border border-bakery-200">
          <p className="text-[11px] sm:text-xs font-semibold text-bakery-800">Piutang PO Aktif</p>
          <p className="text-base sm:text-2xl font-extrabold text-bakery-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(metrics.totalReceivable)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-bakery-700 mt-0.5 tabular-nums">
            {metrics.unpaidPOCount} PO belum lunas
          </p>
        </div>
      </div>

      {/* Ringkasan Laba Rugi (Di Luar Dividen) */}
      <div className="bg-white rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold text-stone-900">
            Laporan Laba Rugi Usaha (Di Luar Dividen)
          </p>
          <p className="text-[11px] text-stone-500">
            Pendapatan {formatRupiah(metrics.profitLoss.operatingIncome)} − Beban{' '}
            {formatRupiah(metrics.profitLoss.operatingExpense)} · Dividen{' '}
            {formatRupiah(metrics.profitLoss.totalDividend)} tidak mengurangi laba
          </p>
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 tabular-nums">
          <span
            className={`text-base sm:text-lg font-extrabold ${
              metrics.profitLoss.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
            }`}
          >
            {formatRupiah(metrics.profitLoss.netProfit)}
          </span>
          {canCashflow && (
            <button
              type="button"
              onClick={() => onNavigate('cashflow')}
              className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-[11px] font-semibold text-stone-700 transition"
            >
              Detail Kas
            </button>
          )}
        </div>
      </div>

      {/* Dashboard 2 Columns */}
      <div
        className={`grid gap-3.5 sm:gap-5 ${
          isMobileMode ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
        }`}
      >
        <div
          className={`${
            isMobileMode ? '' : 'lg:col-span-7'
          } bg-white rounded-2xl border border-stone-200/80 overflow-hidden`}
        >
          <div className="px-4 sm:px-5 py-3 border-b border-stone-100 flex items-center justify-between">
            <h3 className="font-bold text-stone-900 text-xs sm:text-sm">Mutasi Kas Terbaru</h3>
            {canCashflow && (
              <button
                type="button"
                onClick={() => onNavigate('cashflow')}
                className="text-xs font-semibold text-bakery-700 hover:underline"
              >
                Lihat Semua
              </button>
            )}
          </div>
          <div className="divide-y divide-stone-100">
            {recentCashflow.length === 0 ? (
              <p className="p-5 text-center text-xs text-stone-400">Belum ada mutasi kas.</p>
            ) : (
              recentCashflow.map((c) => (
                <div
                  key={c.id}
                  className="px-4 sm:px-5 py-2.5 sm:py-3 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-stone-900 truncate">{c.category}</p>
                    <p className="text-[11px] text-stone-500 truncate">{c.note}</p>
                  </div>
                  <span
                    className={`text-xs font-extrabold whitespace-nowrap tabular-nums ${
                      c.type === 'masuk' ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {c.type === 'masuk' ? '+' : '-'}
                    {formatRupiah(c.amount)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className={`${isMobileMode ? '' : 'lg:col-span-5'} space-y-3.5 sm:space-y-5`}>
          <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-stone-100 flex items-center justify-between">
              <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
                Peringatan Bahan Menipis
              </h3>
              {canIngredients && (
                <button
                  type="button"
                  onClick={() => onNavigate('ingredients')}
                  className="text-xs font-semibold text-bakery-700 hover:underline"
                >
                  Restok Nota
                </button>
              )}
            </div>
            <div className="divide-y divide-stone-100">
              {metrics.lowStockIngredients.length === 0 ? (
                <p className="p-4 text-center text-xs text-emerald-700 font-medium">
                  Semua stok bahan baku aman!
                </p>
              ) : (
                metrics.lowStockIngredients.map((i) => (
                  <div
                    key={i.id}
                    className="px-4 sm:px-5 py-2.5 sm:py-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-stone-900 truncate">{i.name}</p>
                      <p className="text-[11px] text-rose-600 font-semibold tabular-nums">
                        Sisa: {i.stock} {i.unit} · Min: {i.minStock}
                      </p>
                    </div>
                    {canIngredients && (
                      <button
                        type="button"
                        onClick={() => onNavigate('ingredients')}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold shrink-0"
                      >
                        Beli
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] sm:text-xs font-semibold text-stone-500">
                Total Nilai Bahan Baku
              </p>
              <p className="text-base sm:text-lg font-extrabold text-stone-900 mt-0.5 tabular-nums">
                {formatRupiah(metrics.totalIngredientValue)}
              </p>
            </div>
            {canIngredients && (
              <button
                type="button"
                onClick={() => onNavigate('ingredients')}
                className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-semibold text-stone-700 transition whitespace-nowrap"
              >
                Kelola Bahan
              </button>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] sm:text-xs font-semibold text-stone-500">
                Total Nilai Aset Peralatan
              </p>
              <p className="text-base sm:text-lg font-extrabold text-stone-900 mt-0.5 tabular-nums">
                {formatRupiah(metrics.totalAssetValue)}
              </p>
            </div>
            {canAssets && (
              <button
                type="button"
                onClick={() => onNavigate('assets')}
                className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-semibold text-stone-700 transition whitespace-nowrap"
              >
                Kelola Aset
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
