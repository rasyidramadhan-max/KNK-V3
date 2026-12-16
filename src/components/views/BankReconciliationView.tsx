import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ClipboardPaste,
  FileSpreadsheet,
  History,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CashflowEntry, PreOrder, Sale } from '../../types/erp';
import type { CashflowMutationPayload, GopayComparePeriod } from '../../utils/erpLogic';
import { formatDate, formatRupiah } from '../../utils/format';
import {
  buildMdrExpenseCashflowPayload,
  buildMerchantInflowCashflowPayload,
  inferMerchantColumnMapping,
  mapMerchantRows,
  type MerchantColumnMapping,
  type MerchantStatementRow,
  parseDelimitedTable,
  reconcileMerchantAndGoPay,
  SAMPLE_GOPAY_MERCHANT_CSV,
  toLocalYMD,
} from '../../utils/reconciliationLogic';

interface BankReconciliationViewProps {
  cashflow: CashflowEntry[];
  sales: Sale[];
  preorders: PreOrder[];
  isMobileMode: boolean;
  onRecordCashflowBatch: (payloads: CashflowMutationPayload[], successMessage: string) => void;
  onOpenNewCashflow: () => void;
  onEditCashflow: (entry: CashflowEntry) => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info', duration?: number) => void;
}

interface ReconHistorySnapshot {
  id: string;
  savedAt: string;
  periodLabel: string;
  merchantNetTotal: number;
  merchantMdrTotal: number;
  expenseTotal: number;
  reconciledNetBalance: number;
  actualWalletInput: number | null;
  difference: number | null;
}

const RECON_STORAGE_KEY = 'kin_krust_bank_recon_v1';

const PERIOD_OPTIONS: Array<{ id: GopayComparePeriod; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'today', label: 'Hari Ini' },
  { id: '7d', label: '7 Hari' },
  { id: 'month', label: 'Bulan Ini' },
  { id: 'custom', label: 'Custom' },
];

function formatShortYmd(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return formatDate(ymd);
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export const BankReconciliationView: React.FC<BankReconciliationViewProps> = ({
  cashflow,
  sales,
  preorders,
  isMobileMode,
  onRecordCashflowBatch,
  onOpenNewCashflow,
  onEditCashflow,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [merchantRows, setMerchantRows] = useState<MerchantStatementRow[]>(() => {
    try {
      const raw = localStorage.getItem(RECON_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { merchantRows?: MerchantStatementRow[] };
        return Array.isArray(parsed.merchantRows) ? parsed.merchantRows : [];
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [period, setPeriod] = useState<GopayComparePeriod>(() => {
    try {
      const raw = localStorage.getItem(RECON_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { period?: GopayComparePeriod };
        if (
          parsed.period === 'all' ||
          parsed.period === 'today' ||
          parsed.period === '7d' ||
          parsed.period === 'month' ||
          parsed.period === 'custom'
        ) {
          return parsed.period;
        }
      }
    } catch {
      // ignore storage errors
    }
    return 'all';
  });

  const [customStart, setCustomStart] = useState<string>(() => toLocalYMD(new Date()));
  const [customEnd, setCustomEnd] = useState<string>(() => toLocalYMD(new Date()));

  const [actualWalletStr, setActualWalletStr] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(RECON_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { actualWalletStr?: string };
        return typeof parsed.actualWalletStr === 'string' ? parsed.actualWalletStr : '';
      }
    } catch {
      // ignore storage errors
    }
    return '';
  });

  const [history, setHistory] = useState<ReconHistorySnapshot[]>(() => {
    try {
      const raw = localStorage.getItem(RECON_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { history?: ReconHistorySnapshot[] };
        return Array.isArray(parsed.history) ? parsed.history.slice(0, 15) : [];
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [showImportPanel, setShowImportPanel] = useState(false);
  const [rawImportText, setRawImportText] = useState('');
  const [pendingHeaders, setPendingHeaders] = useState<string[]>([]);
  const [pendingRawRows, setPendingRawRows] = useState<string[][]>([]);
  const [columnMapping, setColumnMapping] = useState<MerchantColumnMapping>({
    dateCol: -1,
    refCol: -1,
    noteCol: -1,
    grossCol: -1,
    mdrCol: -1,
    netCol: -1,
    statusCol: -1,
  });

  const [showManualAdd, setShowManualAdd] = useState(false);
  const [manualDate, setManualDate] = useState(() => toLocalYMD(new Date()));
  const [manualRef, setManualRef] = useState('');
  const [manualNote, setManualNote] = useState('');
  const [manualGross, setManualGross] = useState('');
  const [manualMdr, setManualMdr] = useState('');

  const [merchantFilter, setMerchantFilter] = useState<'all' | 'unrecorded' | 'matched'>('all');
  const [lastPulledExpensesAt, setLastPulledExpensesAt] = useState<string>(() =>
    new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  );
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(
        RECON_STORAGE_KEY,
        JSON.stringify({
          merchantRows,
          period,
          actualWalletStr,
          history: history.slice(0, 15),
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [merchantRows, period, actualWalletStr, history]);

  const parsedActualWallet = useMemo(() => {
    const clean = actualWalletStr.trim();
    if (!clean) return null;
    const val = Number(clean);
    return Number.isFinite(val) && val >= 0 ? val : null;
  }, [actualWalletStr]);

  const recon = useMemo(
    () =>
      reconcileMerchantAndGoPay({
        merchantRows,
        sales,
        preorders,
        cashflow,
        period,
        customStart,
        customEnd,
        actualWalletInput: parsedActualWallet,
      }),
    [merchantRows, sales, preorders, cashflow, period, customStart, customEnd, parsedActualWallet]
  );

  const periodLabel = useMemo(() => {
    if (period === 'custom') return `${customStart || '...'} s/d ${customEnd || '...'}`;
    return PERIOD_OPTIONS.find((p) => p.id === period)?.label || 'Semua';
  }, [period, customStart, customEnd]);

  const handleParsePreview = (text: string) => {
    setRawImportText(text);
    if (!text.trim()) {
      setPendingHeaders([]);
      setPendingRawRows([]);
      return;
    }
    const parsed = parseDelimitedTable(text);
    setPendingHeaders(parsed.headers);
    setPendingRawRows(parsed.rows);
    if (parsed.headers.length > 0) {
      setColumnMapping(inferMerchantColumnMapping(parsed.headers));
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setShowImportPanel(true);
      handleParsePreview(content);
      onNotify(`File "${file.name}" terbaca. Periksa pemetaan kolom lalu klik Tarik Data.`, 'info');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCommitImport = () => {
    if (pendingRawRows.length === 0) {
      onNotify('Belum ada baris data GoPay Merchant untuk ditarik.', 'error');
      return;
    }
    if (columnMapping.grossCol < 0 && columnMapping.netCol < 0) {
      onNotify('Pilih minimal kolom Nominal Gross atau Nominal Net Cair terlebih dahulu.', 'error');
      return;
    }
    const mapped = mapMerchantRows({
      rows: pendingRawRows,
      mapping: columnMapping,
      fallbackDate: toLocalYMD(new Date()),
    });
    if (mapped.length === 0) {
      onNotify('Tidak ada nominal transaksi valid yang bisa ditarik dari kolom terpilih.', 'error');
      return;
    }
    setMerchantRows((prev) => {
      const existingKeys = new Set(prev.map((r) => `${r.date}|${r.refId}|${r.grossAmount}`));
      const fresh = mapped.filter(
        (r) => !existingKeys.has(`${r.date}|${r.refId}|${r.grossAmount}`)
      );
      return [...fresh, ...prev];
    });
    setShowImportPanel(false);
    setRawImportText('');
    setPendingHeaders([]);
    setPendingRawRows([]);
    onNotify(`${mapped.length} transaksi GoPay Merchant berhasil ditarik!`, 'success');
  };

  const handleLoadSampleData = () => {
    setShowImportPanel(true);
    handleParsePreview(SAMPLE_GOPAY_MERCHANT_CSV);
  };

  const handleAddManualRow = (e: React.FormEvent) => {
    e.preventDefault();
    const gross = Math.round(Number(manualGross) || 0);
    const mdr = Math.max(0, Math.round(Number(manualMdr) || 0));
    if (gross <= 0) {
      onNotify('Nominal transaksi GoPay Merchant harus lebih dari 0.', 'error');
      return;
    }
    const cleanDate = manualDate || toLocalYMD(new Date());
    const cleanRef =
      manualRef.trim() || `GPM-${cleanDate.replace(/-/g, '')}-${Date.now().toString().slice(-3)}`;
    const newRow: MerchantStatementRow = {
      id: `MR-MAN-${Date.now()}`,
      date: cleanDate,
      refId: cleanRef,
      note: manualNote.trim() || 'Settlement GoPay Merchant Manual',
      status: 'Berhasil',
      grossAmount: gross,
      mdrAmount: mdr,
      netAmount: Math.max(0, gross - mdr),
      isSuccess: true,
      source: 'manual',
    };
    setMerchantRows((prev) => [newRow, ...prev]);
    setManualRef('');
    setManualNote('');
    setManualGross('');
    setManualMdr('');
    setShowManualAdd(false);
    onNotify(`Pemasukan GoPay Merchant #${cleanRef} ditambahkan.`, 'success');
  };

  const handleDeleteMerchantRow = (id: string) => {
    setMerchantRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleClearMerchantRows = () => {
    setMerchantRows([]);
    onNotify('Daftar tarikan GoPay Merchant dikosongkan.', 'info');
  };

  const handleRecordSingleMerchantToCashflow = (row: MerchantStatementRow) => {
    const payload = buildMerchantInflowCashflowPayload(row, 'net');
    onRecordCashflowBatch(
      [payload],
      `Pemasukan GoPay Merchant #${row.refId} (${formatRupiah(payload.amount)}) dicatat ke Arus Kas!`
    );
  };

  const handleRecordAllUnrecorded = () => {
    const targets = recon.merchantItems
      .filter((item) => !item.alreadyRecordedInCashflow && item.status !== 'skipped_status')
      .map((item) => buildMerchantInflowCashflowPayload(item.row, 'net'));
    if (targets.length === 0) return;
    onRecordCashflowBatch(
      targets,
      `${targets.length} pemasukan GoPay Merchant (${formatRupiah(
        recon.unrecordedMerchantTotal
      )}) berhasil dicatat ke Arus Kas!`
    );
  };

  const handleRecordMdrExpense = () => {
    if (recon.unrecordedMdrGap <= 0) return;
    const payload = buildMdrExpenseCashflowPayload({
      amount: recon.unrecordedMdrGap,
      periodLabel,
    });
    onRecordCashflowBatch(
      [payload],
      `Biaya MDR GoPay (${formatRupiah(payload.amount)}) dicatat sebagai pengeluaran di Arus Kas!`
    );
  };

  const handlePullExpensesRefresh = () => {
    setLastPulledExpensesAt(
      new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
    onNotify(
      `Ditarik ulang: ${recon.expenses.count} pengeluaran GoPay (${formatRupiah(
        recon.expenses.total
      )}) pada periode ${periodLabel}.`,
      'info'
    );
  };

  const handleSaveSnapshot = () => {
    const snap: ReconHistorySnapshot = {
      id: `REC-${Date.now()}`,
      savedAt: new Date().toISOString(),
      periodLabel,
      merchantNetTotal: recon.merchantNetTotal,
      merchantMdrTotal: recon.merchantMdrTotal,
      expenseTotal: recon.expenses.total,
      reconciledNetBalance: recon.reconciledNetBalance,
      actualWalletInput: recon.actualWalletInput,
      difference: recon.actualWalletDiff,
    };
    setHistory((prev) => [snap, ...prev].slice(0, 15));
    setShowHistory(true);
    onNotify('Hasil rekonsiliasi bank disimpan ke riwayat.', 'success');
  };

  const visibleMerchantItems = useMemo(() => {
    return recon.merchantItems.filter((item) => {
      if (merchantFilter === 'unrecorded') {
        return !item.alreadyRecordedInCashflow && item.status !== 'skipped_status';
      }
      if (merchantFilter === 'matched') {
        return item.alreadyRecordedInCashflow;
      }
      return true;
    });
  }, [recon.merchantItems, merchantFilter]);

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.tsv,.txt"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* Top Filter & Wallet Comparison Bar */}
      <div className="bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-stone-600 mr-1">Periode Rekonsiliasi:</span>
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap ${
                  period === opt.id
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveSnapshot}
              className="px-3 py-1.5 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Simpan Rekonsiliasi</span>
            </button>
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <History className="w-3.5 h-3.5" />
              <span>Riwayat ({history.length})</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-stone-100">
          {period === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <div>
                <label htmlFor="recon-start" className="block text-[11px] font-medium text-stone-500">
                  Dari Tanggal
                </label>
                <input
                  id="recon-start"
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="recon-end" className="block text-[11px] font-medium text-stone-500">
                  Sampai Tanggal
                </label>
                <input
                  id="recon-end"
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs tabular-nums"
                />
              </div>
            </div>
          )}

          <div className="flex-1 min-w-[220px] max-w-sm">
            <label
              htmlFor="recon-actual-wallet"
              className="block text-[11px] font-semibold text-stone-600 mb-1"
            >
              Saldo Riil Dompet GoPay Sekarang (Opsional untuk Cek Selisih)
            </label>
            <input
              id="recon-actual-wallet"
              type="number"
              min="0"
              value={actualWalletStr}
              onChange={(e) => setActualWalletStr(e.target.value)}
              placeholder="Contoh: 5866596"
              className="w-full px-3 py-1.5 rounded-xl border border-stone-200 text-xs font-semibold tabular-nums"
            />
          </div>
        </div>
      </div>

      {/* 4 Summary Cards */}
      <div
        className={`grid gap-3 ${
          isMobileMode ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 xl:grid-cols-4'
        }`}
      >
        <div className="bg-emerald-50 rounded-2xl border border-emerald-200 p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-emerald-800">
            <span className="text-xs font-semibold">Pemasukan GoPay Merchant (Net)</span>
            <ArrowDownLeft className="w-4 h-4 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-emerald-950 mt-1 tabular-nums">
            {formatRupiah(recon.merchantNetTotal)}
          </p>
          <p className="text-[11px] text-emerald-800/90 mt-1 tabular-nums">
            Gross {formatRupiah(recon.merchantGrossTotal)} · MDR {formatRupiah(recon.merchantMdrTotal)} ·{' '}
            {recon.merchantActiveCount} trx
          </p>
        </div>

        <div className="bg-rose-50 rounded-2xl border border-rose-200 p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-rose-800">
            <span className="text-xs font-semibold">Pengeluaran GoPay (Daftar Keluar)</span>
            <ArrowUpRight className="w-4 h-4 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-rose-950 mt-1 tabular-nums">
            {formatRupiah(recon.expenses.total)}
          </p>
          <p className="text-[11px] text-rose-800/90 mt-1 tabular-nums">
            {recon.expenses.count} transaksi keluar · MDR tercatat{' '}
            {formatRupiah(recon.expenses.recordedMdrTotal)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-4">
          <p className="text-xs font-semibold text-stone-600">Saldo Bersih Rekonsiliasi</p>
          <p className="text-lg sm:text-xl font-extrabold text-stone-900 mt-1 tabular-nums">
            {formatRupiah(recon.reconciledNetBalance)}
          </p>
          <p className="text-[11px] text-stone-500 mt-1 tabular-nums">
            Net Merchant − Pengeluaran GoPay · Arus Kas periode: {formatRupiah(recon.cashflowPeriodNet)}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-3.5 sm:p-4 ${
            recon.actualWalletDiff !== null
              ? recon.actualWalletDiff === 0
                ? 'bg-emerald-50 border-emerald-200'
                : 'bg-amber-50 border-amber-200'
              : recon.unrecordedMerchantCount > 0 || recon.unrecordedMdrGap > 0
              ? 'bg-amber-50 border-amber-200'
              : 'bg-white border-stone-200'
          }`}
        >
          <p className="text-xs font-semibold text-stone-700">
            {recon.actualWalletDiff !== null
              ? 'Selisih vs Saldo Riil GoPay'
              : 'Tindak Lanjut ke Arus Kas'}
          </p>
          {recon.actualWalletDiff !== null ? (
            <>
              <p className="text-lg sm:text-xl font-extrabold text-stone-900 mt-1 tabular-nums">
                {recon.actualWalletDiff === 0
                  ? 'Cocok (Rp 0)'
                  : `${recon.actualWalletDiff > 0 ? '+' : ''}${formatRupiah(recon.actualWalletDiff)}`}
              </p>
              <p className="text-[11px] text-stone-600 mt-1 tabular-nums">
                Saldo riil {formatRupiah(recon.actualWalletInput || 0)} vs hasil rekonsiliasi
              </p>
            </>
          ) : (
            <>
              <p className="text-lg sm:text-xl font-extrabold text-stone-900 mt-1 tabular-nums">
                {recon.unrecordedMerchantCount} belum dicatat
              </p>
              <p className="text-[11px] text-stone-600 mt-1 tabular-nums">
                Nilai {formatRupiah(recon.unrecordedMerchantTotal)} · Selisih MDR{' '}
                {formatRupiah(recon.unrecordedMdrGap)}
              </p>
            </>
          )}
        </div>
      </div>

      {/* Saved Snapshot History (Collapsible) */}
      {showHistory && (
        <div className="bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs sm:text-sm font-bold text-stone-900">
              Riwayat Rekonsiliasi Tersimpan
            </h3>
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              className="text-xs font-semibold text-stone-500 hover:text-stone-800"
            >
              Tutup
            </button>
          </div>
          {history.length === 0 ? (
            <p className="text-xs text-stone-500">
              Belum ada riwayat tersimpan. Klik &ldquo;Simpan Rekonsiliasi&rdquo; di atas untuk mencatat posisi saldo.
            </p>
          ) : (
            <>
              <div className={`${isMobileMode ? 'space-y-2' : 'sm:hidden space-y-2'}`}>
                {history.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-xs space-y-1 tabular-nums"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-stone-800">{h.periodLabel}</span>
                      <span className="text-[11px] text-stone-500">{formatDate(h.savedAt)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-emerald-700 font-semibold">
                        Masuk {formatRupiah(h.merchantNetTotal)}
                      </span>
                      <span className="text-rose-700 font-semibold">
                        Keluar {formatRupiah(h.expenseTotal)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-stone-200/70">
                      <span className="font-bold text-stone-900">
                        Saldo: {formatRupiah(h.reconciledNetBalance)}
                      </span>
                      <span className="text-[11px] font-semibold text-stone-600">
                        Selisih:{' '}
                        {h.difference === null
                          ? '—'
                          : h.difference === 0
                          ? 'Cocok (Rp 0)'
                          : `${h.difference > 0 ? '+' : ''}${formatRupiah(h.difference)}`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {!isMobileMode && (
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-stone-200 text-stone-500">
                        <th className="py-2 pr-3 font-semibold">Waktu Simpan</th>
                        <th className="py-2 pr-3 font-semibold">Periode</th>
                        <th className="py-2 pr-3 font-semibold text-right">Net Merchant</th>
                        <th className="py-2 pr-3 font-semibold text-right">Pengeluaran GoPay</th>
                        <th className="py-2 pr-3 font-semibold text-right">Saldo Bersih</th>
                        <th className="py-2 font-semibold text-right">Selisih Dompet</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 tabular-nums">
                      {history.map((h) => (
                        <tr key={h.id}>
                          <td className="py-2 pr-3 text-stone-600">{formatDate(h.savedAt)}</td>
                          <td className="py-2 pr-3 font-medium text-stone-800">{h.periodLabel}</td>
                          <td className="py-2 pr-3 text-right text-emerald-700 font-semibold">
                            {formatRupiah(h.merchantNetTotal)}
                          </td>
                          <td className="py-2 pr-3 text-right text-rose-700 font-semibold">
                            {formatRupiah(h.expenseTotal)}
                          </td>
                          <td className="py-2 pr-3 text-right font-bold text-stone-900">
                            {formatRupiah(h.reconciledNetBalance)}
                          </td>
                          <td className="py-2 text-right font-semibold text-stone-700">
                            {h.difference === null
                              ? '—'
                              : h.difference === 0
                              ? 'Cocok (Rp 0)'
                              : `${h.difference > 0 ? '+' : ''}${formatRupiah(h.difference)}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Dual Pull Workspace: Left = Pemasukan GoPay Merchant, Right = Pengeluaran Daftar GoPay */}
      <div
        className={`grid gap-4 items-start ${
          isMobileMode ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
        }`}
      >
        {/* LEFT PANEL (7 cols): Pemasukan dari Data GoPay Merchant */}
        <section
          aria-label="Pemasukan dari Data GoPay Merchant"
          className={`${
            isMobileMode ? '' : 'lg:col-span-7'
          } bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-4 space-y-3`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                1. Tarik Pemasukan · Data GoPay Merchant
              </h3>
              <p className="text-[11px] text-stone-500">
                Upload CSV / paste laporan settlement GoPay Merchant atau tambah baris manual
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setShowImportPanel((v) => !v)}
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  showImportPanel
                    ? 'bg-bakery-50 border-bakery-300 text-bakery-900'
                    : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Paste Tabel</span>
              </button>
              <button
                type="button"
                onClick={() => setShowManualAdd((v) => !v)}
                className="px-2.5 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Baris</span>
              </button>
              {merchantRows.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearMerchantRows}
                  className="px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold whitespace-nowrap"
                >
                  Kosongkan
                </button>
              )}
            </div>
          </div>

          {/* Paste / CSV Column Mapping Panel */}
          {showImportPanel && (
            <div className="rounded-xl bg-stone-50 border border-stone-200 p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="merchant-paste-input"
                  className="text-xs font-bold text-stone-800"
                >
                  Tempel Data CSV / Tabel Excel GoPay Merchant
                </label>
                <button
                  type="button"
                  onClick={handleLoadSampleData}
                  className="text-[11px] font-semibold text-bakery-700 hover:text-bakery-900 underline"
                >
                  Muat Contoh Format GoPay Merchant
                </button>
              </div>
              <textarea
                id="merchant-paste-input"
                rows={4}
                value={rawImportText}
                onChange={(e) => handleParsePreview(e.target.value)}
                placeholder="Tanggal,ID Transaksi,Keterangan,Gross Amount,MDR,Net Settlement,Status..."
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs font-mono"
              />

              {pendingHeaders.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-semibold text-stone-600">
                    Terdeteksi {pendingRawRows.length} baris · Pemetaan Kolom Otomatis (bisa diubah):
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    {(
                      [
                        { key: 'dateCol', label: 'Tanggal' },
                        { key: 'grossCol', label: 'Nominal Gross' },
                        { key: 'mdrCol', label: 'Biaya MDR' },
                        { key: 'netCol', label: 'Nominal Net Cair' },
                        { key: 'refCol', label: 'ID Transaksi / Ref' },
                        { key: 'noteCol', label: 'Keterangan' },
                        { key: 'statusCol', label: 'Status' },
                      ] as Array<{ key: keyof MerchantColumnMapping; label: string }>
                    ).map((field) => (
                      <div key={field.key}>
                        <label
                          htmlFor={`map-${field.key}`}
                          className="block text-[10px] font-semibold text-stone-500 mb-0.5"
                        >
                          {field.label}
                        </label>
                        <select
                          id={`map-${field.key}`}
                          value={columnMapping[field.key]}
                          onChange={(e) =>
                            setColumnMapping((prev) => ({
                              ...prev,
                              [field.key]: Number(e.target.value),
                            }))
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-stone-200 bg-white text-xs"
                        >
                          <option value={-1}>— Tidak Dipakai —</option>
                          {pendingHeaders.map((h, idx) => (
                            <option key={`${h}-${idx}`} value={idx}>
                              {h || `Kolom ${idx + 1}`}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowImportPanel(false)}
                      className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-600"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleCommitImport}
                      className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      Tarik {pendingRawRows.length} Data Pemasukan
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Quick Manual Add Row Form */}
          {showManualAdd && (
            <form
              onSubmit={handleAddManualRow}
              className="rounded-xl bg-stone-50 border border-stone-200 p-3 space-y-2.5"
            >
              <p className="text-xs font-bold text-stone-800">Tambah Pemasukan GoPay Merchant Manual</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                <div>
                  <label htmlFor="man-date" className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                    Tanggal
                  </label>
                  <input
                    id="man-date"
                    type="date"
                    required
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="man-ref" className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                    ID / Referensi
                  </label>
                  <input
                    id="man-ref"
                    type="text"
                    value={manualRef}
                    onChange={(e) => setManualRef(e.target.value)}
                    placeholder="GPM-001"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor="man-note" className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                    Keterangan
                  </label>
                  <input
                    id="man-note"
                    type="text"
                    value={manualNote}
                    onChange={(e) => setManualNote(e.target.value)}
                    placeholder="Settlement QRIS"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="man-gross" className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                    Nominal Gross (Rp)
                  </label>
                  <input
                    id="man-gross"
                    type="number"
                    min="1"
                    required
                    value={manualGross}
                    onChange={(e) => setManualGross(e.target.value)}
                    placeholder="150000"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="man-mdr" className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                    Potongan MDR (Rp)
                  </label>
                  <input
                    id="man-mdr"
                    type="number"
                    min="0"
                    value={manualMdr}
                    onChange={(e) => setManualMdr(e.target.value)}
                    placeholder="1050"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs tabular-nums"
                  />
                </div>
                <div className="flex items-end gap-1.5">
                  <button
                    type="submit"
                    className="w-full px-3 py-1.5 rounded-lg bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold"
                  >
                    Simpan Baris
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Action Banner for Unrecorded Merchant Inflows or MDR Gap */}
          {(recon.unrecordedMerchantCount > 0 || recon.unrecordedMdrGap > 0) && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Ditemukan mutasi GoPay Merchant yang belum sinkron ke Arus Kas</p>
                  <p className="text-[11px] text-amber-900 tabular-nums">
                    {recon.unrecordedMerchantCount} pemasukan ({formatRupiah(recon.unrecordedMerchantTotal)})
                    {recon.unrecordedMdrGap > 0
                      ? ` · Selisih potongan MDR ${formatRupiah(recon.unrecordedMdrGap)}`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {recon.unrecordedMerchantCount > 0 && (
                  <button
                    type="button"
                    onClick={handleRecordAllUnrecorded}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold whitespace-nowrap"
                  >
                    Catat Semua Pemasukan ({recon.unrecordedMerchantCount})
                  </button>
                )}
                {recon.unrecordedMdrGap > 0 && (
                  <button
                    type="button"
                    onClick={handleRecordMdrExpense}
                    className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-semibold whitespace-nowrap"
                  >
                    Catat Biaya MDR ({formatRupiah(recon.unrecordedMdrGap)})
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Filter tabs for merchant items */}
          {recon.merchantItems.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `Semua (${recon.merchantItems.length})` },
                    { id: 'unrecorded', label: `Belum Tercatat (${recon.unrecordedMerchantCount})` },
                    { id: 'matched', label: `Cocok (${recon.matchedCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMerchantFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap ${
                      merchantFilter === tab.id
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Merchant Items Table or Empty State */}
          {recon.merchantItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-6 text-center space-y-2.5">
              <FileSpreadsheet className="w-8 h-8 text-stone-400 mx-auto" />
              <div className="space-y-1">
                <p className="text-xs sm:text-sm font-bold text-stone-800">
                  Belum ada data pemasukan GoPay Merchant pada periode {periodLabel}
                </p>
                <p className="text-[11px] text-stone-500 max-w-md mx-auto">
                  Export laporan transaksi / settlement dari aplikasi atau portal GoPay Merchant (CSV/Excel),
                  lalu tarik lewat tombol <strong>Upload CSV</strong> atau <strong>Paste Tabel</strong>.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold"
                >
                  Upload File CSV GoPay Merchant
                </button>
                <button
                  type="button"
                  onClick={handleLoadSampleData}
                  className="px-3.5 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-100 text-stone-700 text-xs font-semibold"
                >
                  Coba Contoh Data
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500">
                    <th className="py-2 pr-2 font-semibold whitespace-nowrap">Tanggal</th>
                    <th className="py-2 pr-2 font-semibold">Transaksi Merchant</th>
                    <th className="py-2 pr-2 font-semibold text-right whitespace-nowrap">Gross / MDR</th>
                    <th className="py-2 pr-2 font-semibold text-right whitespace-nowrap">Net Cair</th>
                    <th className="py-2 font-semibold text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 tabular-nums">
                  {visibleMerchantItems.map(({ row, status, matchedLabel, alreadyRecordedInCashflow }) => (
                    <tr key={row.id} className="hover:bg-stone-50/80">
                      <td className="py-2.5 pr-2 whitespace-nowrap text-stone-600 align-top">
                        {formatShortYmd(row.date)}
                      </td>
                      <td className="py-2.5 pr-2 align-top min-w-[160px]">
                        <p className="font-semibold text-stone-900">
                          {row.refId} · {row.note}
                        </p>
                        <p className="text-[11px] mt-0.5">
                          {status === 'matched_cashflow' && (
                            <span className="text-emerald-700 font-semibold">
                              Cocok di Arus Kas ({matchedLabel})
                            </span>
                          )}
                          {status === 'matched_order_only' && (
                            <span className="text-amber-700 font-semibold">
                              Ada di POS/PO ({matchedLabel}) · Belum masuk Arus Kas
                            </span>
                          )}
                          {status === 'unmatched' && (
                            <span className="text-rose-700 font-semibold">
                              Belum tercatat di Arus Kas / POS / PO
                            </span>
                          )}
                          {status === 'skipped_status' && (
                            <span className="text-stone-400">
                              Status {row.status} (tidak dihitung ke total masuk)
                            </span>
                          )}
                        </p>
                      </td>
                      <td className="py-2.5 pr-2 text-right whitespace-nowrap align-top">
                        <p className="text-stone-800">{formatRupiah(row.grossAmount)}</p>
                        {row.mdrAmount > 0 && (
                          <p className="text-[10px] text-rose-600">−MDR {formatRupiah(row.mdrAmount)}</p>
                        )}
                      </td>
                      <td className="py-2.5 pr-2 text-right font-bold text-emerald-700 whitespace-nowrap align-top">
                        {formatRupiah(row.netAmount)}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap align-top">
                        <div className="inline-flex items-center gap-1">
                          {!alreadyRecordedInCashflow && status !== 'skipped_status' && (
                            <button
                              type="button"
                              onClick={() => handleRecordSingleMerchantToCashflow(row)}
                              className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold"
                            >
                              Catat
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteMerchantRow(row.id)}
                            aria-label={`Hapus baris ${row.refId}`}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* RIGHT PANEL (5 cols): Tarik Pengeluaran dari Daftar Pengeluaran GoPay */}
        <section
          aria-label="Pengeluaran dari Daftar Pengeluaran GoPay"
          className={`${
            isMobileMode ? '' : 'lg:col-span-5'
          } bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-4 space-y-3`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                2. Tarik Pengeluaran · Daftar Pengeluaran GoPay
              </h3>
              <p className="text-[11px] text-stone-500">
                Ditarik otomatis dari mutasi Uang Keluar GoPay ({lastPulledExpensesAt})
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePullExpensesRefresh}
                className="px-2.5 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Tarik Ulang</span>
              </button>
              <button
                type="button"
                onClick={onOpenNewCashflow}
                className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Pengeluaran</span>
              </button>
            </div>
          </div>

          {/* Category Summary Breakdown */}
          {recon.expenses.byCategory.length > 0 && (
            <div className="rounded-xl bg-stone-50 border border-stone-200/80 p-3 space-y-1.5">
              <p className="text-[11px] font-bold text-stone-700">Ringkasan per Kategori Pengeluaran GoPay</p>
              <div className="divide-y divide-stone-200/70 text-xs tabular-nums">
                {recon.expenses.byCategory.map((cat) => (
                  <div key={cat.category} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="text-stone-700 font-medium truncate">
                      {cat.category} · {cat.count}x
                    </span>
                    <span className="font-bold text-rose-700 whitespace-nowrap">
                      {formatRupiah(cat.total)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {recon.expenses.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-6 text-center space-y-2">
              <p className="text-xs font-bold text-stone-800">
                Belum ada pengeluaran GoPay pada periode {periodLabel}
              </p>
              <p className="text-[11px] text-stone-500">
                Belanja bahan baku, operasional, aset, atau biaya MDR dari daftar pengeluaran GoPay akan otomatis muncul di sini.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-white">
                  <tr className="border-b border-stone-200 text-stone-500">
                    <th className="py-2 pr-2 font-semibold">Tanggal</th>
                    <th className="py-2 pr-2 font-semibold">Kategori &amp; Keterangan</th>
                    <th className="py-2 pr-2 font-semibold text-right">Nominal</th>
                    <th className="py-2 text-right font-semibold">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 tabular-nums">
                  {recon.expenses.items.map((exp) => (
                    <tr key={exp.id} className="hover:bg-stone-50/80">
                      <td className="py-2 pr-2 whitespace-nowrap text-stone-600 align-top">
                        {formatDate(exp.date)}
                      </td>
                      <td className="py-2 pr-2 align-top">
                        <p className="font-semibold text-stone-900">{exp.category}</p>
                        {exp.note && (
                          <p className="text-[11px] text-stone-500 line-clamp-2">{exp.note}</p>
                        )}
                      </td>
                      <td className="py-2 pr-2 text-right font-bold text-rose-700 whitespace-nowrap align-top">
                        -{formatRupiah(exp.amount)}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap align-top">
                        <button
                          type="button"
                          onClick={() => onEditCashflow(exp)}
                          aria-label={`Edit pengeluaran ${exp.category}`}
                          className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* System Inflows Not Matched to Imported GoPay Merchant Statement */}
      {recon.unmatchedSystemInflows.length > 0 && (
        <div className="bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-stone-900">
                Pemasukan Arus Kas Belum Cocok dengan Data GoPay Merchant ({recon.unmatchedSystemInflows.length})
              </h3>
              <p className="text-[11px] text-stone-500">
                Bisa berupa setoran modal, transfer non-QRIS, atau transaksi yang belum diimpor dari GoPay Merchant
              </p>
            </div>
            <p className="text-xs font-bold text-stone-800 tabular-nums">
              Total:{' '}
              {formatRupiah(recon.unmatchedSystemInflows.reduce((sum, item) => sum + item.amount, 0))}
            </p>
          </div>
          <div className="overflow-x-auto max-h-60 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500">
                  <th className="py-2 pr-3 font-semibold">Tanggal</th>
                  <th className="py-2 pr-3 font-semibold">Kategori</th>
                  <th className="py-2 pr-3 font-semibold">Keterangan</th>
                  <th className="py-2 font-semibold text-right">Nominal Masuk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 tabular-nums">
                {recon.unmatchedSystemInflows.slice(0, 30).map((item) => (
                  <tr key={item.id}>
                    <td className="py-2 pr-3 text-stone-600 whitespace-nowrap">
                      {formatDate(item.date)}
                    </td>
                    <td className="py-2 pr-3 font-semibold text-stone-800 whitespace-nowrap">
                      {item.category}
                    </td>
                    <td className="py-2 pr-3 text-stone-600">{item.note || '—'}</td>
                    <td className="py-2 text-right font-bold text-emerald-700 whitespace-nowrap">
                      +{formatRupiah(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
