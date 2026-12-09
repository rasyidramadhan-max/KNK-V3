import React, { useMemo, useState } from 'react';
import { AlertTriangle, Copy, Eye, EyeOff, Flame, MessageCircle } from 'lucide-react';
import type { AppState, TabId, UserRole } from '../../types/erp';
import { computeActualMarginReport } from '../../utils/analyticsLogic';
import { canAccessTab } from '../../utils/authLogic';
import {
  buildCookingScheduleWhatsAppMessage,
  buildWhatsAppTextShareUrl,
  computeDashboardMetrics,
  summarizeCookingSchedule,
} from '../../utils/erpLogic';
import { formatRupiah } from '../../utils/format';

interface DashboardViewProps {
  state: AppState;
  userRole: UserRole;
  isMobileMode: boolean;
  onNavigate: (tab: TabId) => void;
  onOpenBrandModal: () => void;
  onProducePOs?: (poIds: string[]) => void;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  userRole,
  isMobileMode,
  onNavigate,
  onOpenBrandModal,
  onProducePOs,
  onNotify,
}) => {
  const [showScheduleText, setShowScheduleText] = useState(false);
  const metrics = computeDashboardMetrics(state);
  const cookingSchedule = useMemo(
    () => summarizeCookingSchedule(state.preorders, state.productions),
    [state.preorders, state.productions]
  );
  const fullScheduleWaText = useMemo(
    () =>
      buildCookingScheduleWhatsAppMessage({
        schedule: cookingSchedule,
        brandName: state.brand.name,
      }),
    [cookingSchedule, state.brand.name]
  );
  const fullScheduleWaUrl = useMemo(
    () => buildWhatsAppTextShareUrl(fullScheduleWaText),
    [fullScheduleWaText]
  );

  const handleCopyScheduleText = (text: string, label: string) => {
    if (!navigator.clipboard?.writeText) {
      onNotify?.('Clipboard tidak tersedia di browser ini.', 'error');
      return;
    }
    void navigator.clipboard
      .writeText(text)
      .then(() => onNotify?.(`Teks WA ${label} disalin ke clipboard!`, 'success'))
      .catch(() => onNotify?.('Gagal menyalin teks ke clipboard.', 'error'));
  };

  const recentCashflow = state.cashflow.slice(0, 6);
  const canEditBrand = userRole === 'admin';
  const canCashflow = canAccessTab(userRole, 'cashflow');
  const canAnalytics = canAccessTab(userRole, 'analytics');
  const canProducts = canAccessTab(userRole, 'products');
  const canIngredients = canAccessTab(userRole, 'ingredients');
  const canAssets = canAccessTab(userRole, 'assets');
  const canPreOrder = canAccessTab(userRole, 'preorder');
  const canProduction = canAccessTab(userRole, 'production');
  const marginReport = useMemo(
    () => computeActualMarginReport(state.products, state.ingredients),
    [state.products, state.ingredients]
  );
  const erodedHealthyCount = useMemo(
    () => marginReport.alertItems.filter((i) => i.status === 'healthy').length,
    [marginReport.alertItems]
  );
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
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Uang Masuk (QRIS)</p>
          <p className="text-base sm:text-2xl font-extrabold text-emerald-700 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(metrics.cashIn)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-stone-400 mt-0.5 truncate">
            POS, DP &amp; Pelunasan PO via QRIS
          </p>
        </div>

        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-stone-200/80">
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Uang Keluar (GoPay)</p>
          <p className="text-base sm:text-2xl font-extrabold text-rose-600 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(metrics.cashOut)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-stone-400 mt-0.5 truncate">
            Nota Bahan, Aset &amp; Biaya dari GoPay
          </p>
        </div>

        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-stone-200/80">
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Saldo Kas GoPay</p>
          <p className="text-base sm:text-2xl font-extrabold text-stone-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(metrics.netCash)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-stone-400 mt-0.5 truncate">
            1 kas aktif (QRIS − Pengeluaran)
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

      {/* Alert Margin Produk Otomatis */}
      {marginReport.alertItems.length > 0 && (
        <section
          aria-label="Alert Margin Produk"
          className="bg-rose-50/90 rounded-2xl border border-rose-200 p-3.5 sm:p-4 space-y-2.5 tabular-nums"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-extrabold text-rose-950">
                  Alert Margin Aktual: {marginReport.alertItems.length} Produk Perlu Tinjauan Harga
                </h3>
                <p className="text-[11px] text-rose-800">
                  HPP BOM terkini mendekati atau melebihi harga jual (Rugi{' '}
                  {marginReport.summary.lossCount} · Kritis {marginReport.summary.criticalCount} ·
                  Menipis {marginReport.summary.thinCount}
                  {erodedHealthyCount > 0 ? ` · Tergerus ${erodedHealthyCount}` : ''})
                </p>
              </div>
            </div>
            {(canAnalytics || canProducts) && (
              <button
                type="button"
                onClick={() => onNavigate(canAnalytics ? 'analytics' : 'products')}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold whitespace-nowrap transition"
              >
                {canAnalytics ? 'Buka Analitik & Margin' : 'Tinjau Produk'}
              </button>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {marginReport.alertItems.slice(0, 3).map((item) => {
              const isErodedHealthy = item.status === 'healthy';
              const statusText = isErodedHealthy ? 'Tergerus' : item.statusLabel;
              const statusColorClass =
                isErodedHealthy || item.status === 'thin' ? 'text-amber-700' : 'text-rose-700';
              return (
                <div
                  key={item.productId}
                  className="bg-white/90 rounded-xl border border-rose-200/80 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-stone-900 truncate">{item.name}</p>
                    <p className="text-[10px] text-stone-500 truncate">
                      HPP BOM {formatRupiah(item.actualBomCost)} / Jual{' '}
                      {formatRupiah(item.sellingPrice)}
                    </p>
                  </div>
                  <span className={`text-[11px] font-extrabold shrink-0 ${statusColorClass}`}>
                    {statusText} ({item.actualMarginPct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Jadwal Masak & Daftar PO per Kloter */}
      <section
        aria-label="Jadwal Masak dan Daftar Pre-Order"
        className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3 border-b border-stone-100 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
              Jadwal Masak & Daftar PO
            </h3>
            <p className="text-[11px] text-stone-500 tabular-nums">
              {cookingSchedule.totalPOs > 0
                ? `${cookingSchedule.totalGroups} kloter jadwal · ${cookingSchedule.totalPOs} PO aktif · Sisa ${cookingSchedule.totalRemainPcs} dari ${cookingSchedule.totalPcs} pcs perlu dimasak`
                : 'Belum ada jadwal masak PO aktif saat ini'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 max-w-full">
            {cookingSchedule.groups.length > 0 && (
              <>
                <a
                  href={fullScheduleWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Share semua jadwal masak via WhatsApp"
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Share WA</span>
                </a>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyScheduleText(fullScheduleWaText, 'jadwal masak & daftar PO')
                  }
                  aria-label="Salin teks semua jadwal masak"
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Teks</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowScheduleText((prev) => !prev)}
                  aria-expanded={showScheduleText}
                  className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition"
                >
                  {showScheduleText ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                  <span>{showScheduleText ? 'Tutup Teks' : 'Preview Teks'}</span>
                </button>
              </>
            )}
            {canPreOrder && (
              <button
                type="button"
                onClick={() => onNavigate('preorder')}
                className="px-2 py-1.5 text-xs font-semibold text-bakery-700 hover:underline whitespace-nowrap"
              >
                Kelola PO
              </button>
            )}
            {canProduction && (
              <button
                type="button"
                onClick={() => onNavigate('production')}
                className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-[11px] font-semibold text-stone-700 transition whitespace-nowrap"
              >
                Buka Produksi
              </button>
            )}
          </div>
        </div>

        {showScheduleText && cookingSchedule.groups.length > 0 && (
          <div className="px-4 sm:px-5 py-3 bg-emerald-50/50 border-b border-emerald-200/70 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-emerald-900">
                Pratinjau Format Teks WhatsApp (Siap Kirim / Salin)
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    handleCopyScheduleText(fullScheduleWaText, 'jadwal masak & daftar PO')
                  }
                  className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 hover:bg-emerald-50 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  <span>Salin</span>
                </button>
                <a
                  href={fullScheduleWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <MessageCircle className="w-3 h-3" />
                  <span>Buka WhatsApp</span>
                </a>
              </div>
            </div>
            <pre className="p-3 rounded-xl bg-white border border-stone-200 text-[11px] leading-relaxed text-stone-800 whitespace-pre-wrap font-sans max-h-64 overflow-y-auto tabular-nums">
              {fullScheduleWaText}
            </pre>
          </div>
        )}

        {cookingSchedule.groups.length === 0 ? (
          <div className="p-5 text-center space-y-2">
            <p className="text-xs text-stone-500">
              Semua Pre-Order sudah selesai dimasak atau belum ada PO aktif yang dijadwalkan.
            </p>
            {canPreOrder && (
              <button
                type="button"
                onClick={() => onNavigate('preorder')}
                className="px-3.5 py-2 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold transition"
              >
                Lihat Daftar Pre-Order
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {cookingSchedule.groups.map((group) => {
              const groupWaText = buildCookingScheduleWhatsAppMessage({
                schedule: cookingSchedule,
                brandName: state.brand.name,
                targetGroupKey: group.groupKey,
              });
              const groupWaUrl = buildWhatsAppTextShareUrl(groupWaText);
              return (
              <div key={group.groupKey} className="p-4 sm:p-5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm font-extrabold text-stone-900 tabular-nums">
                      <span>{group.label}</span>
                      {group.scheduleDateLabel && (
                        <>
                          <span aria-hidden="true" className="text-stone-400 font-normal">
                            ·
                          </span>
                          <span className="font-semibold text-bakery-700">
                            {group.scheduleDateLabel}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true" className="text-stone-400 font-normal">
                        ·
                      </span>
                      <span className="text-xs font-semibold text-stone-600">
                        {group.poCount} PO
                      </span>
                      <span aria-hidden="true" className="text-stone-400 font-normal">
                        ·
                      </span>
                      <span
                        className={`text-xs font-bold ${
                          group.remainPcs > 0 ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {group.remainPcs > 0
                          ? `Sisa masak ${group.remainPcs}/${group.totalPcs} pcs`
                          : `Semua ${group.totalPcs} pcs selesai dimasak`}
                      </span>
                    </div>
                    {group.productTotals.length > 0 && (
                      <p className="text-[11px] text-stone-600 mt-1 tabular-nums">
                        <span className="font-semibold text-stone-700">Rekap masak: </span>
                        {group.productTotals
                          .map((item) =>
                            item.remainQty === item.totalQty
                              ? `${item.name} (${item.totalQty} pcs)`
                              : `${item.name} (sisa ${item.remainQty}/${item.totalQty} pcs)`
                          )
                          .join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                    <a
                      href={groupWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Share WA ${group.label}`}
                      className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Share WA</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopyScheduleText(groupWaText, group.label)}
                      aria-label={`Salin teks ${group.label}`}
                      className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin</span>
                    </button>
                    {canProduction && (
                      <button
                        type="button"
                        onClick={() =>
                          onProducePOs ? onProducePOs(group.poIds) : onNavigate('production')
                        }
                        className="px-3 py-1.5 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                      >
                        <Flame className="w-3.5 h-3.5" />
                        <span>Masak Kloter ({group.poCount})</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Daftar PO dan Pelanggan dalam Kloter */}
                <div className="rounded-xl bg-stone-50/80 border border-stone-200/70 divide-y divide-stone-200/60">
                  {group.pos.map((po) => (
                    <div
                      key={po.id}
                      className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs tabular-nums"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-bold text-stone-900">{po.id}</span>
                          <span className="font-semibold text-stone-800">{po.customer}</span>
                          <span aria-hidden="true" className="text-stone-400">
                            ·
                          </span>
                          <span className="text-[11px] text-stone-500">
                            Ambil: {po.dueDate}
                          </span>
                          <span aria-hidden="true" className="text-stone-400">
                            ·
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${
                              po.status === 'Diproses' ? 'text-amber-700' : 'text-stone-600'
                            }`}
                          >
                            {po.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-500 mt-0.5 truncate">
                          {po.itemsSummary
                            .map((it) => `${it.name} ×${it.orderedQty}`)
                            .join(', ')}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-bold whitespace-nowrap shrink-0 ${
                          po.remainPcs > 0 ? 'text-amber-800' : 'text-emerald-700'
                        }`}
                      >
                        {po.remainPcs > 0
                          ? `Progres ${po.producedPcs}/${po.totalPcs} pcs`
                          : `Siap (${po.totalPcs} pcs)`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              );
            })}
          </div>
        )}
      </section>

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
