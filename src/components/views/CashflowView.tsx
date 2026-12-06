import React, { useState } from 'react';
import { Download } from 'lucide-react';
import type { CashflowEntry } from '../../types/erp';
import { computeProfitLossMetrics, isDividendCategory } from '../../utils/erpLogic';
import { formatDate, formatRupiah } from '../../utils/format';

interface CashflowViewProps {
  cashflow: CashflowEntry[];
  isMobileMode: boolean;
  onOpenNewCashflow: () => void;
  onExportCSV: () => void;
}

export const CashflowView: React.FC<CashflowViewProps> = ({
  cashflow,
  isMobileMode,
  onOpenNewCashflow,
  onExportCSV,
}) => {
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');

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
          <p className="text-[11px] sm:text-xs font-semibold text-emerald-800">Total Uang Masuk</p>
          <p className="text-base sm:text-xl font-extrabold text-emerald-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(totalIn)}
          </p>
        </div>
        <div className="bg-rose-50 rounded-2xl p-3 sm:p-4 border border-rose-200">
          <p className="text-[11px] sm:text-xs font-semibold text-rose-800">Total Uang Keluar</p>
          <p className="text-base sm:text-xl font-extrabold text-rose-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(totalOut)}
          </p>
        </div>
        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-stone-200 col-span-2 lg:col-span-1">
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Saldo Kas Bersih</p>
          <p className="text-base sm:text-xl font-extrabold text-stone-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(totalIn - totalOut)}
          </p>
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
        <div className="grid grid-cols-2 sm:flex gap-2">
          <button
            type="button"
            onClick={onExportCSV}
            className="px-3 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 inline-flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewCashflow}
            className="px-3 py-2 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold"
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
                className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 tabular-nums"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="font-bold text-xs text-stone-900 truncate">{c.category}</p>
                    {isDiv && (
                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-semibold text-indigo-800">
                        Non-Laba Rugi
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-stone-500 truncate">{c.note}</p>
                  <p className="text-[10px] text-stone-400">{formatDate(c.date)}</p>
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
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-xs text-stone-400">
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
