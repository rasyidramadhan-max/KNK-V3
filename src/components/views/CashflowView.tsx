import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Image as ImageIcon,
  Pencil,
  Scale,
  Trash2,
} from 'lucide-react';
import type { CashflowEntry, PreOrder, Sale } from '../../types/erp';
import {
  analyzeCashflowVsGopaySystem,
  computeGopayComparison,
  computeProfitLossMetrics,
  type GopayComparePeriod,
  isDividendCategory,
} from '../../utils/erpLogic';
import { formatDate, formatRupiah } from '../../utils/format';

interface CashflowViewProps {
  cashflow: CashflowEntry[];
  sales?: Sale[];
  preorders?: PreOrder[];
  isMobileMode: boolean;
  onOpenNewCashflow: () => void;
  onOpenScanInvoice: () => void;
  onViewInvoicePhoto: (entry: CashflowEntry) => void;
  onEditCashflow: (entry: CashflowEntry) => void;
  onDeleteCashflow: (entry: CashflowEntry) => void;
  onExportCSV: () => void;
}

interface GopayCheckLog {
  id: string;
  checkedAt: string;
  periodLabel: string;
  systemTotal: number;
  gopayInput: number;
  difference: number;
}

const GOPAY_COMPARE_STORAGE_KEY = 'kin_krust_gopay_compare_v1';

const PERIOD_OPTIONS: Array<{ id: GopayComparePeriod; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'today', label: 'Hari Ini' },
  { id: '7d', label: '7 Hari' },
  { id: 'month', label: 'Bulan Ini' },
  { id: 'custom', label: 'Custom' },
];

export const CashflowView: React.FC<CashflowViewProps> = ({
  cashflow,
  sales = [],
  preorders = [],
  isMobileMode,
  onOpenNewCashflow,
  onOpenScanInvoice,
  onViewInvoicePhoto,
  onEditCashflow,
  onDeleteCashflow,
  onExportCSV,
}) => {
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [gopayAmountStr, setGopayAmountStr] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(GOPAY_COMPARE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { gopayAmountStr?: string };
        return typeof parsed.gopayAmountStr === 'string' ? parsed.gopayAmountStr : '';
      }
    } catch {
      // ignore storage errors
    }
    return '';
  });
  const [gopayPeriod, setGopayPeriod] = useState<GopayComparePeriod>(() => {
    try {
      const raw = localStorage.getItem(GOPAY_COMPARE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { gopayPeriod?: GopayComparePeriod };
        if (
          parsed.gopayPeriod === 'all' ||
          parsed.gopayPeriod === 'today' ||
          parsed.gopayPeriod === '7d' ||
          parsed.gopayPeriod === 'month' ||
          parsed.gopayPeriod === 'custom'
        ) {
          return parsed.gopayPeriod;
        }
      }
    } catch {
      // ignore storage errors
    }
    return 'all';
  });
  const [customStart, setCustomStart] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [customEnd, setCustomEnd] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [gopayHistory, setGopayHistory] = useState<GopayCheckLog[]>(() => {
    try {
      const raw = localStorage.getItem(GOPAY_COMPARE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { history?: GopayCheckLog[] };
        return Array.isArray(parsed.history) ? parsed.history.slice(0, 10) : [];
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [showGopayTx, setShowGopayTx] = useState(false);
  const [showGopayHistory, setShowGopayHistory] = useState(false);
  const [showReconciliationDetail, setShowReconciliationDetail] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(
        GOPAY_COMPARE_STORAGE_KEY,
        JSON.stringify({
          gopayAmountStr,
          gopayPeriod,
          history: gopayHistory.slice(0, 10),
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [gopayAmountStr, gopayPeriod, gopayHistory]);

  const parsedGopayInput = useMemo(() => {
    const trimmed = gopayAmountStr.trim();
    if (!trimmed) return null;
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
  }, [gopayAmountStr]);

  const gopayComparison = useMemo(
    () =>
      computeGopayComparison({
        sales,
        preorders,
        cashflow,
        gopayInput: parsedGopayInput,
        period: gopayPeriod,
        customStart,
        customEnd,
      }),
    [sales, preorders, cashflow, parsedGopayInput, gopayPeriod, customStart, customEnd]
  );

  const reconciliation = useMemo(
    () =>
      analyzeCashflowVsGopaySystem({
        sales,
        preorders,
        cashflow,
      }),
    [sales, preorders, cashflow]
  );

  const periodLabel = useMemo(() => {
    if (gopayPeriod === 'custom') {
      return `${customStart || '...'} s/d ${customEnd || '...'}`;
    }
    return PERIOD_OPTIONS.find((p) => p.id === gopayPeriod)?.label || 'Semua';
  }, [gopayPeriod, customStart, customEnd]);

  const handleSaveGopayCheck = () => {
    if (gopayComparison.gopayInput === null || gopayComparison.difference === null) return;
    const entry: GopayCheckLog = {
      id: `GP-${Date.now()}`,
      checkedAt: new Date().toISOString(),
      periodLabel,
      systemTotal: gopayComparison.systemTotal,
      gopayInput: gopayComparison.gopayInput,
      difference: gopayComparison.difference,
    };
    setGopayHistory((prev) => [entry, ...prev].slice(0, 10));
    setShowGopayHistory(true);
  };

  const totalIn = cashflow
    .filter((c) => c.type === 'masuk')
    .reduce((sum, c) => sum + Number(c.amount), 0);
  const totalOut = cashflow
    .filter((c) => c.type === 'keluar')
    .reduce((sum, c) => sum + Number(c.amount), 0);
  const profitLoss = computeProfitLossMetrics(cashflow);

  const filtered = cashflow.filter((c) => {
    const matchesType =
      typeFilter === 'all' ||
      (typeFilter === 'dividen' ? isDividendCategory(c.category) : c.type === typeFilter);
    const matchesSearch =
      c.note.toLowerCase().includes(search.toLowerCase()) ||
      c.category.toLowerCase().includes(search.toLowerCase());
    return matchesType && matchesSearch;
  });

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* Arus Kas Summary */}
      <div
        className={`grid gap-2.5 sm:gap-3.5 ${
          isMobileMode ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-3'
        }`}
      >
        <div className="bg-emerald-50 rounded-2xl p-3 sm:p-4 border border-emerald-200">
          <p className="text-[11px] sm:text-xs font-semibold text-emerald-800">
            Total Uang Masuk (QRIS)
          </p>
          <p className="text-base sm:text-xl font-extrabold text-emerald-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(totalIn)}
          </p>
        </div>
        <div className="bg-rose-50 rounded-2xl p-3 sm:p-4 border border-rose-200">
          <p className="text-[11px] sm:text-xs font-semibold text-rose-800">
            Total Uang Keluar (GoPay)
          </p>
          <p className="text-base sm:text-xl font-extrabold text-rose-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(totalOut)}
          </p>
        </div>
        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-stone-200 col-span-2 lg:col-span-1">
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Saldo Kas GoPay</p>
          <p className="text-base sm:text-xl font-extrabold text-stone-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(totalIn - totalOut)}
          </p>
          <p className="text-[10px] text-stone-400 mt-0.5">Dari total masuk − keluar di Arus Kas</p>
        </div>
      </div>

      {/* Laporan Laba Rugi (Tidak dikurangi Dividen) */}
      <div className="bg-white rounded-2xl border border-stone-200/90 p-3.5 sm:p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-stone-900">
              Laporan Laba Rugi Operasional
            </h3>
            <p className="text-[11px] text-stone-500">
              Dividen di Arus Kas dipisahkan agar tidak mengurangi laporan laba rugi usaha
            </p>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 tabular-nums">
            Dividen (Non-Laba Rugi): {formatRupiah(profitLoss.totalDividend)}
          </span>
        </div>

        <div
          className={`grid gap-2.5 ${
            isMobileMode ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-4'
          } tabular-nums`}
        >
          <div className="rounded-xl bg-stone-50 border border-stone-200/80 p-2.5 sm:p-3">
            <p className="text-[11px] text-stone-500 font-medium">Pendapatan Usaha</p>
            <p className="text-sm sm:text-base font-extrabold text-emerald-700 mt-0.5">
              {formatRupiah(profitLoss.operatingIncome)}
            </p>
          </div>
          <div className="rounded-xl bg-stone-50 border border-stone-200/80 p-2.5 sm:p-3">
            <p className="text-[11px] text-stone-500 font-medium">Beban &amp; Belanja</p>
            <p className="text-sm sm:text-base font-extrabold text-rose-600 mt-0.5">
              {formatRupiah(profitLoss.operatingExpense)}
            </p>
          </div>
          <div
            className={`rounded-xl border p-2.5 sm:p-3 ${
              profitLoss.netProfit >= 0
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-rose-50/70 border-rose-200'
            }`}
          >
            <p className="text-[11px] font-semibold text-stone-600">Laba / Rugi Bersih</p>
            <p
              className={`text-sm sm:text-base font-extrabold mt-0.5 ${
                profitLoss.netProfit >= 0 ? 'text-emerald-800' : 'text-rose-700'
              }`}
            >
              {formatRupiah(profitLoss.netProfit)}
            </p>
          </div>
          <div className="rounded-xl bg-indigo-50/60 border border-indigo-200 p-2.5 sm:p-3">
            <p className="text-[11px] font-semibold text-indigo-800">Rincian Dividen Kas</p>
            <p className="text-[11px] sm:text-xs font-bold text-indigo-950 mt-0.5">
              Masuk {formatRupiah(profitLoss.dividendIn)} · Keluar {formatRupiah(profitLoss.dividendOut)}
            </p>
          </div>
        </div>
      </div>

      {/* Bandingkan Data GoPay */}
      <section
        aria-label="Bandingkan Data GoPay"
        className="bg-white rounded-2xl border border-stone-200/90 p-3.5 sm:p-4 space-y-3.5"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0 mt-0.5">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-stone-900">
                Bandingkan dengan Data GoPay
              </h3>
              <p className="text-[11px] text-stone-500">
                1 kas aktif di GoPay: semua pemasukan POS &amp; PO via QRIS dan seluruh pengeluaran
                dipotong langsung dari Saldo GoPay.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex flex-wrap rounded-xl bg-stone-100 p-0.5 text-[11px] font-semibold">
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGopayPeriod(opt.id)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    gopayPeriod === opt.id
                      ? 'bg-white text-stone-900 shadow-sm font-bold'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {gopayPeriod === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 bg-stone-50 border border-stone-200/80 rounded-xl p-2.5 text-xs">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-600">
              <span>Dari</span>
              <input
                type="date"
                aria-label="Tanggal mulai perbandingan GoPay"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2 py-1 rounded-lg border border-stone-200 bg-white text-xs text-stone-800"
              />
            </label>
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-600">
              <span>Sampai</span>
              <input
                type="date"
                aria-label="Tanggal akhir perbandingan GoPay"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2 py-1 rounded-lg border border-stone-200 bg-white text-xs text-stone-800"
              />
            </label>
          </div>
        )}

        <div
          className={`grid gap-2.5 sm:gap-3.5 ${
            isMobileMode ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'
          } tabular-nums`}
        >
          {/* Data Sistem */}
          <div className="rounded-xl bg-stone-50 border border-stone-200/80 p-3 space-y-1.5">
            <p className="text-[11px] font-semibold text-stone-500">
              {gopayPeriod === 'all'
                ? 'Saldo GoPay Sistem (Semua)'
                : `Mutasi Bersih GoPay (${periodLabel})`}
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-stone-900">
              {formatRupiah(gopayComparison.systemTotal)}
            </p>
            <div className="text-[11px] text-stone-500 space-y-0.5 pt-1 border-t border-stone-200/70">
              <div className="flex items-center justify-between gap-2">
                <span>Kasir POS · QRIS ({gopayComparison.posCount}x)</span>
                <span className="font-semibold text-emerald-700">
                  +{formatRupiah(gopayComparison.posTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Pre-Order · QRIS ({gopayComparison.poCount}x)</span>
                <span className="font-semibold text-emerald-700">
                  +{formatRupiah(gopayComparison.poTotal)}
                </span>
              </div>
              {gopayComparison.otherInCount > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span>Pemasukan Lain ({gopayComparison.otherInCount}x)</span>
                  <span className="font-semibold text-emerald-700">
                    +{formatRupiah(gopayComparison.otherInTotal)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span>Pengeluaran Saldo GoPay ({gopayComparison.expenseCount}x)</span>
                <span className="font-semibold text-rose-600">
                  -{formatRupiah(gopayComparison.expenseTotal)}
                </span>
              </div>
            </div>
          </div>

          {/* Input Nominal GoPay */}
          <div className="rounded-xl bg-white border border-sky-200 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="gopay-nominal-input"
                className="text-[11px] font-semibold text-sky-900"
              >
                Nominal Akun GoPay (Rp)
              </label>
              {gopayAmountStr && (
                <button
                  type="button"
                  onClick={() => setGopayAmountStr('')}
                  className="text-[11px] font-semibold text-stone-500 hover:text-stone-800"
                >
                  Reset
                </button>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-stone-400">
                Rp
              </span>
              <input
                id="gopay-nominal-input"
                type="number"
                min="0"
                step="1"
                value={gopayAmountStr}
                onChange={(e) => setGopayAmountStr(e.target.value)}
                placeholder="Contoh: 520000"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 text-sm font-extrabold text-stone-900 focus:outline-none focus:border-sky-500"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-stone-500">
                {gopayComparison.gopayInput !== null
                  ? `Terbaca: ${formatRupiah(gopayComparison.gopayInput)}`
                  : 'Masukkan angka tanpa titik/koma'}
              </span>
              {gopayComparison.gopayInput !== null && (
                <button
                  type="button"
                  onClick={handleSaveGopayCheck}
                  className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold whitespace-nowrap transition"
                >
                  Simpan Cek
                </button>
              )}
            </div>
          </div>

          {/* Selisih by Rupiah */}
          <div
            className={`rounded-xl border p-3 flex flex-col justify-between ${
              gopayComparison.status === 'matched'
                ? 'bg-emerald-50 border-emerald-200'
                : gopayComparison.status === 'gopay_higher'
                ? 'bg-sky-50 border-sky-200'
                : gopayComparison.status === 'gopay_lower'
                ? 'bg-rose-50 border-rose-200'
                : 'bg-stone-50 border-stone-200/80'
            }`}
          >
            <div>
              <p
                className={`text-[11px] font-semibold ${
                  gopayComparison.status === 'matched'
                    ? 'text-emerald-800'
                    : gopayComparison.status === 'gopay_higher'
                    ? 'text-sky-900'
                    : gopayComparison.status === 'gopay_lower'
                    ? 'text-rose-800'
                    : 'text-stone-500'
                }`}
              >
                Selisih (GoPay − Sistem)
              </p>
              <p
                data-testid="gopay-difference-value"
                className={`text-lg sm:text-xl font-extrabold mt-1 ${
                  gopayComparison.status === 'matched'
                    ? 'text-emerald-800'
                    : gopayComparison.status === 'gopay_higher'
                    ? 'text-sky-900'
                    : gopayComparison.status === 'gopay_lower'
                    ? 'text-rose-700'
                    : 'text-stone-400'
                }`}
              >
                {gopayComparison.status === 'empty'
                  ? '—'
                  : gopayComparison.status === 'matched'
                  ? 'Rp 0'
                  : `${gopayComparison.difference! > 0 ? '+' : '-'}${formatRupiah(
                      gopayComparison.absDifference || 0
                    )}`}
              </p>
            </div>
            <p
              className={`text-[11px] font-semibold mt-2 ${
                gopayComparison.status === 'matched'
                  ? 'text-emerald-700'
                  : gopayComparison.status === 'gopay_higher'
                  ? 'text-sky-800'
                  : gopayComparison.status === 'gopay_lower'
                  ? 'text-rose-700'
                  : 'text-stone-400'
              }`}
            >
              {gopayComparison.status === 'empty' && 'Isi nominal akun GoPay untuk cek selisih'}
              {gopayComparison.status === 'matched' &&
                'Cocok / Klop dengan catatan sistem'}
              {gopayComparison.status === 'gopay_higher' &&
                `Lebih di GoPay ${formatRupiah(gopayComparison.absDifference || 0)}`}
              {gopayComparison.status === 'gopay_lower' &&
                `Kurang di GoPay ${formatRupiah(gopayComparison.absDifference || 0)} (cek MDR / belum cair)`}
            </p>
          </div>
        </div>

        {gopayPeriod === 'all' && reconciliation.difference !== 0 && (
          <div
            data-testid="cashflow-system-reconciliation"
            className="rounded-xl bg-amber-50/90 border border-amber-200 p-3 space-y-2 text-xs tabular-nums"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <p className="font-bold text-amber-950">
                    Saldo Kas GoPay ({formatRupiah(reconciliation.cashflowNet)}) ≠ Saldo GoPay Sistem
                    ({formatRupiah(reconciliation.systemTotal)}) · Selisih{' '}
                    {reconciliation.difference > 0 ? '+' : '-'}
                    {formatRupiah(Math.abs(reconciliation.difference))}
                  </p>
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    <strong>Saldo Kas GoPay</strong> menghitung semua entri di tabel{' '}
                    <strong>Arus Kas</strong>, sedangkan <strong>Saldo GoPay Sistem (Semua)</strong>{' '}
                    menghitung ulang dari tab <strong>Kasir POS + Pre-Order aktif</strong> ditambah{' '}
                    <strong>Pemasukan Lain</strong> (entri Arus Kas yang tidak dikenali sebagai POS/PO).
                  </p>
                  <ul className="list-disc pl-4 text-[11px] text-amber-900 space-y-0.5">
                    {reconciliation.suspectedDuplicateManualCount > 0 && (
                      <li>
                        <strong>
                          {reconciliation.suspectedDuplicateManualCount} mutasi Pemasukan Lain
                        </strong>{' '}
                        ({formatRupiah(reconciliation.suspectedDuplicateManualTotal)}) merujuk transaksi
                        POS/PO — berpotensi terhitung ganda di Saldo GoPay Sistem.
                      </li>
                    )}
                    {reconciliation.missingInCashflowCount > 0 && (
                      <li>
                        <strong>
                          {reconciliation.missingInCashflowCount} transaksi POS/PO aktif
                        </strong>{' '}
                        ({formatRupiah(reconciliation.missingInCashflowTotal)}) belum tercatat atau
                        pernah dihapus dari tabel Arus Kas.
                      </li>
                    )}
                    {reconciliation.amountMismatchCount > 0 && (
                      <li>
                        <strong>
                          {reconciliation.amountMismatchCount} mutasi POS/PO di Arus Kas
                        </strong>{' '}
                        nominalnya berbeda dari data POS/PO (selisih{' '}
                        {formatRupiah(Math.abs(reconciliation.amountMismatchTotal))}).
                      </li>
                    )}
                    {reconciliation.cancelledPOWithCashflowCount > 0 && (
                      <li>
                        <strong>
                          {reconciliation.cancelledPOWithCashflowCount} PO berstatus Dibatalkan
                        </strong>{' '}
                        masih memiliki mutasi pembayaran di Arus Kas (
                        {formatRupiah(reconciliation.cancelledPOWithCashflowTotal)}).
                      </li>
                    )}
                    {reconciliation.suspectedDuplicateManualCount === 0 &&
                      reconciliation.missingInCashflowCount === 0 &&
                      reconciliation.amountMismatchCount === 0 &&
                      reconciliation.cancelledPOWithCashflowCount === 0 && (
                        <li>
                          Total POS + Pre-Order aktif (
                          {formatRupiah(reconciliation.posAndPoSystemTotal)}) berbeda dengan total
                          mutasi POS/PO di Arus Kas (
                          {formatRupiah(reconciliation.cashflowAutoNetTotal)}).
                        </li>
                      )}
                  </ul>
                </div>
              </div>

              {(reconciliation.missingOrders.length > 0 ||
                reconciliation.suspectedDuplicateItems.length > 0 ||
                reconciliation.amountMismatchItems.length > 0 ||
                reconciliation.cancelledPOItems.length > 0) && (
                <button
                  type="button"
                  onClick={() => setShowReconciliationDetail((v) => !v)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100/60 text-[11px] font-semibold text-amber-900 inline-flex items-center gap-1 shrink-0"
                >
                  <span>
                    {showReconciliationDetail ? 'Tutup Rincian Selisih' : 'Lihat Rincian Selisih'}
                  </span>
                  {showReconciliationDetail ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>

            {showReconciliationDetail && (
              <div className="rounded-lg bg-white/95 border border-amber-200 divide-y divide-amber-100 max-h-52 overflow-y-auto">
                {[
                  ...reconciliation.suspectedDuplicateItems,
                  ...reconciliation.missingOrders,
                  ...reconciliation.amountMismatchItems,
                  ...reconciliation.cancelledPOItems,
                ].map((item) => (
                  <div
                    key={item.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-stone-800 truncate">{item.label}</p>
                      <p className="text-[10px] text-stone-500">{item.detail}</p>
                    </div>
                    <span className="font-extrabold text-amber-900 whitespace-nowrap shrink-0">
                      {formatRupiah(Math.abs(item.amount))}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGopayTx((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-100 text-[11px] font-semibold text-stone-700 inline-flex items-center gap-1"
            >
              <span>
                Rincian Mutasi Saldo GoPay ({gopayComparison.transactions.length})
              </span>
              {showGopayTx ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {gopayHistory.length > 0 && (
              <button
                type="button"
                onClick={() => setShowGopayHistory((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-100 text-[11px] font-semibold text-stone-700 inline-flex items-center gap-1"
              >
                <span>Riwayat Cek Selisih ({gopayHistory.length})</span>
                {showGopayHistory ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
        </div>

        {showGopayTx && (
          <div className="rounded-xl border border-stone-200/80 divide-y divide-stone-100 max-h-60 overflow-y-auto tabular-nums">
            {gopayComparison.transactions.length === 0 ? (
              <p className="py-5 text-center text-xs text-stone-400">
                Belum ada mutasi Saldo GoPay pada periode ini.
              </p>
            ) : (
              gopayComparison.transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-stone-800 truncate">{tx.label}</p>
                    <p className="text-[10px] text-stone-400">
                      {formatDate(tx.date)} · {tx.source}
                    </p>
                  </div>
                  <span
                    className={`font-extrabold whitespace-nowrap shrink-0 ${
                      tx.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {tx.amount >= 0 ? '+' : '-'}
                    {formatRupiah(Math.abs(tx.amount))}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {showGopayHistory && gopayHistory.length > 0 && (
          <div className="rounded-xl border border-stone-200/80 divide-y divide-stone-100 tabular-nums">
            {gopayHistory.map((h) => (
              <div
                key={h.id}
                className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-stone-800 truncate">
                    Periode {h.periodLabel} · GoPay {formatRupiah(h.gopayInput)} vs Sistem{' '}
                    {formatRupiah(h.systemTotal)}
                  </p>
                  <p className="text-[10px] text-stone-400">{formatDate(h.checkedAt)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`font-extrabold whitespace-nowrap ${
                      h.difference === 0
                        ? 'text-emerald-700'
                        : h.difference > 0
                        ? 'text-sky-700'
                        : 'text-rose-600'
                    }`}
                  >
                    {h.difference === 0
                      ? 'Klop (Rp 0)'
                      : `${h.difference > 0 ? '+' : '-'}${formatRupiah(Math.abs(h.difference))}`}
                  </span>
                  <button
                    type="button"
                    aria-label="Hapus riwayat cek GoPay"
                    onClick={() =>
                      setGopayHistory((prev) => prev.filter((item) => item.id !== h.id))
                    }
                    className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Filters & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white p-3.5 sm:p-4 rounded-2xl border border-stone-200/80">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            aria-label="Filter jenis mutasi kas"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-medium shrink-0"
          >
            <option value="all">Semua</option>
            <option value="masuk">Masuk</option>
            <option value="keluar">Keluar</option>
            <option value="dividen">Dividen</option>
          </select>
          <input
            type="text"
            aria-label="Cari mutasi kas"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari keterangan..."
            className="flex-1 min-w-0 sm:w-56 px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs"
          />
        </div>
        <div className="grid grid-cols-3 sm:flex gap-2">
          <button
            type="button"
            onClick={onOpenScanInvoice}
            className="px-2.5 sm:px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5 shrink-0" />
            <span>Foto Faktur</span>
          </button>
          <button
            type="button"
            onClick={onExportCSV}
            className="px-2.5 sm:px-3 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewCashflow}
            className="px-2.5 sm:px-3 py-2 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            + Catat Kas
          </button>
        </div>
      </div>

      {/* Mobile Compact Cards */}
      <div
        className={`${
          isMobileMode ? 'block' : 'block md:hidden'
        } bg-white rounded-2xl border border-stone-200/80 divide-y divide-stone-100 overflow-hidden`}
      >
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-xs text-stone-400">Tidak ada mutasi kas.</p>
        ) : (
          filtered.map((c) => {
            const isDiv = isDividendCategory(c.category);
            return (
              <div
                key={c.id}
                className="px-3.5 py-2.5 space-y-1.5 tabular-nums"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-bold text-xs text-stone-900 truncate">{c.category}</p>
                      {isDiv && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-semibold text-indigo-800">
                          Non-Laba Rugi
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-stone-500 break-words">{c.note || '-'}</p>
                  </div>
                  <span
                    className={`text-xs font-extrabold whitespace-nowrap shrink-0 ${
                      c.type === 'masuk' ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {c.type === 'masuk' ? '+' : '-'}
                    {formatRupiah(c.amount)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <p className="text-[10px] text-stone-400">{formatDate(c.date)}</p>
                  <div className="inline-flex items-center gap-1.5">
                    {c.receiptPhotoId && (
                      <button
                        type="button"
                        onClick={() => onViewInvoicePhoto(c)}
                        aria-label={`Lihat foto bukti ${c.category} - ${c.note || c.id}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-[11px] font-bold text-amber-800"
                      >
                        <ImageIcon className="w-3 h-3" />
                        <span>Foto</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditCashflow(c)}
                      aria-label={`Edit mutasi ${c.category} - ${c.note || c.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 bg-stone-50 hover:bg-bakery-50 hover:border-bakery-300 text-[11px] font-semibold text-stone-700"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCashflow(c)}
                      aria-label={`Hapus mutasi ${c.category} - ${c.note || c.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50/60 hover:bg-rose-100 text-[11px] font-semibold text-rose-700"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div
        className={`${
          isMobileMode ? 'hidden' : 'hidden md:block'
        } bg-white rounded-2xl border border-stone-200/80 overflow-hidden`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 text-[11px] text-stone-500 border-b border-stone-200">
                <th className="py-3 px-5 font-semibold">Tanggal</th>
                <th className="py-3 px-4 font-semibold">Kategori &amp; Keterangan</th>
                <th className="py-3 px-4 font-semibold text-center">Jenis</th>
                <th className="py-3 px-5 font-semibold text-right">Nominal</th>
                <th className="py-3 px-4 font-semibold text-right w-28">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-stone-400">
                    Tidak ada mutasi kas.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const isDiv = isDividendCategory(c.category);
                  return (
                    <tr key={c.id} className="hover:bg-stone-50">
                      <td className="py-3 px-5 text-[11px] text-stone-500 whitespace-nowrap">
                        {formatDate(c.date)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-bold text-xs text-stone-900">{c.category}</p>
                          {isDiv && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-semibold text-indigo-800">
                              Non-Laba Rugi
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-stone-500">{c.note}</p>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`text-[11px] font-bold uppercase ${
                            c.type === 'masuk' ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {c.type}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-5 text-right text-xs font-extrabold whitespace-nowrap ${
                          c.type === 'masuk' ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {c.type === 'masuk' ? '+' : '-'}
                        {formatRupiah(c.amount)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          {c.receiptPhotoId && (
                            <button
                              type="button"
                              onClick={() => onViewInvoicePhoto(c)}
                              aria-label={`Lihat foto bukti ${c.category} - ${c.note || c.id}`}
                              title="Lihat foto faktur"
                              className="px-2 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold inline-flex items-center gap-1 transition"
                            >
                              <ImageIcon className="w-3 h-3" />
                              <span>Foto</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEditCashflow(c)}
                            aria-label={`Edit mutasi ${c.category} - ${c.note || c.id}`}
                            title="Edit mutasi kas"
                            className="px-2 py-1 rounded-lg border border-stone-200 bg-white hover:bg-bakery-50 hover:border-bakery-300 text-stone-700 hover:text-bakery-800 text-[11px] font-semibold inline-flex items-center gap-1 transition"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCashflow(c)}
                            aria-label={`Hapus mutasi ${c.category} - ${c.note || c.id}`}
                            title="Hapus mutasi kas"
                            className="p-1.5 rounded-lg border border-transparent text-stone-400 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
