import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Camera, Image as ImageIcon, ReceiptText, SlidersHorizontal } from 'lucide-react';
import type { Ingredient, IngredientMovement, PurchaseNota } from '../../types/erp';
import { computeIngredientMetrics, getIngredientStockValue } from '../../utils/erpLogic';
import { formatDate, formatRupiah, getIngredientFallbackImage } from '../../utils/format';

interface IngredientsViewProps {
  ingredients: Ingredient[];
  movements: IngredientMovement[];
  purchases: PurchaseNota[];
  isMobileMode?: boolean;
  onOpenNewIngredient: () => void;
  onEditIngredient: (ing: Ingredient) => void;
  onOpenPurchaseNota: (preselectIngId?: string) => void;
  onOpenScanInvoice: () => void;
  onViewInvoicePhoto: (nota: PurchaseNota) => void;
  onOpenStockAdjust: (ing?: Ingredient, initialType?: 'masuk' | 'keluar') => void;
  onDeleteIngredient: (ing: Ingredient) => void;
}

export const IngredientsView: React.FC<IngredientsViewProps> = ({
  ingredients,
  movements,
  purchases,
  isMobileMode = false,
  onOpenNewIngredient,
  onEditIngredient,
  onOpenPurchaseNota,
  onOpenScanInvoice,
  onViewInvoicePhoto,
  onOpenStockAdjust,
  onDeleteIngredient,
}) => {
  const [movementFilter, setMovementFilter] = useState<'all' | 'masuk' | 'keluar'>('all');
  const [ingredientFilter, setIngredientFilter] = useState<string>('all');

  const safeMovements = useMemo(
    () => (Array.isArray(movements) ? movements : []),
    [movements]
  );

  const ingredientMetrics = useMemo(() => computeIngredientMetrics(ingredients), [ingredients]);

  const inCount = useMemo(
    () => safeMovements.filter((m) => m.type === 'masuk').length,
    [safeMovements]
  );
  const outCount = useMemo(
    () => safeMovements.filter((m) => m.type === 'keluar').length,
    [safeMovements]
  );

  const filteredMovements = useMemo(
    () =>
      safeMovements.filter((m) => {
        if (movementFilter !== 'all' && m.type !== movementFilter) return false;
        if (ingredientFilter !== 'all' && m.ingredientId !== ingredientFilter) return false;
        return true;
      }),
    [safeMovements, movementFilter, ingredientFilter]
  );

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* Ingredient Valuation Summary Cards */}
      <div
        className={`grid gap-2.5 sm:gap-3.5 ${
          isMobileMode ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'
        }`}
      >
        <div
          className={`${
            isMobileMode ? 'col-span-2' : 'col-span-2 sm:col-span-1'
          } bg-white rounded-2xl p-3 sm:p-4 border border-stone-200/80`}
        >
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">
            Total Nilai Bahan Baku
          </p>
          <p className="text-base sm:text-2xl font-extrabold text-stone-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(ingredientMetrics.totalValue)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-stone-400 mt-0.5 truncate">
            Nilai stok bahan berdasarkan harga satuan
          </p>
        </div>

        <div className="bg-bakery-50 rounded-2xl p-3 sm:p-4 border border-bakery-200">
          <p className="text-[11px] sm:text-xs font-semibold text-bakery-800">Jenis Bahan Baku</p>
          <p className="text-base sm:text-2xl font-extrabold text-bakery-900 mt-0.5 sm:mt-1 tabular-nums">
            {ingredientMetrics.totalItems} Bahan
          </p>
          <p className="text-[10px] sm:text-[11px] text-bakery-700 mt-0.5 truncate">
            Aktif di inventaris dapur
          </p>
        </div>

        <div
          className={`rounded-2xl p-3 sm:p-4 border ${
            ingredientMetrics.lowStockCount > 0
              ? 'bg-amber-50 border-amber-200'
              : 'bg-emerald-50 border-emerald-200'
          }`}
        >
          <p
            className={`text-[11px] sm:text-xs font-semibold ${
              ingredientMetrics.lowStockCount > 0 ? 'text-amber-800' : 'text-emerald-800'
            }`}
          >
            Perlu Restok
          </p>
          <p
            className={`text-base sm:text-2xl font-extrabold mt-0.5 sm:mt-1 tabular-nums ${
              ingredientMetrics.lowStockCount > 0 ? 'text-amber-900' : 'text-emerald-900'
            }`}
          >
            {ingredientMetrics.lowStockCount} Bahan
          </p>
          <p
            className={`text-[10px] sm:text-[11px] mt-0.5 truncate ${
              ingredientMetrics.lowStockCount > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {ingredientMetrics.lowStockCount > 0 ? 'Di bawah batas minimum' : 'Semua stok aman'}
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white p-3.5 sm:p-4 rounded-2xl border border-stone-200/80">
        <div>
          <h3 className="font-bold text-stone-900 text-xs sm:text-sm">Stok Bahan Baku Dapur</h3>
          <p className="text-[11px] text-stone-500">
            Kelola stok bahan, penyesuaian manual (+/-), dan transaksi keluar/masuk bahan
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenScanInvoice}
            className="px-2.5 py-2 sm:px-3.5 sm:py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Camera className="w-3.5 h-3.5 shrink-0" />
            <span>Foto Faktur</span>
          </button>
          <button
            type="button"
            disabled={ingredients.length === 0}
            onClick={() => onOpenStockAdjust(ingredients[0], 'masuk')}
            className="px-2.5 py-2 sm:px-3.5 sm:py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>Stok +/-</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenPurchaseNota()}
            className="px-2.5 py-2 sm:px-3.5 sm:py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ReceiptText className="w-3.5 h-3.5 shrink-0" />
            <span>Beli Nota</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewIngredient}
            className="px-2.5 py-2 sm:px-3.5 sm:py-2.5 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold transition whitespace-nowrap shrink-0"
          >
            + Bahan Baru
          </button>
        </div>
      </div>

      {/* Mobile Compact Cards: Ingredients */}
      <div className={`${isMobileMode ? 'space-y-2' : 'space-y-2 md:hidden'}`}>
        {ingredients.length === 0 ? (
          <div className="py-8 text-center text-xs text-stone-400 bg-white rounded-2xl border border-stone-200">
            Belum ada data bahan baku.
          </div>
        ) : (
          ingredients.map((i) => {
            const low = Number(i.stock) <= Number(i.minStock);
            const fallback = getIngredientFallbackImage(i.name, i.unit);
            const itemValue = getIngredientStockValue(i);
            return (
              <div
                key={i.id}
                className="bg-white rounded-2xl border border-stone-200/80 p-3 space-y-2.5 tabular-nums"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={i.image || fallback}
                    onError={(e) => {
                      e.currentTarget.src = fallback;
                    }}
                    referrerPolicy="no-referrer"
                    alt={i.name}
                    className="w-11 h-11 rounded-xl object-cover border border-stone-200 bg-stone-50 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-xs text-stone-900 truncate">{i.name}</p>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          low ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {i.stock} {i.unit}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-[11px] text-stone-500 truncate">
                        {formatRupiah(i.costPerUnit)} / {i.unit} · Min {i.minStock}
                        {low ? ' · Menipis' : ''}
                      </p>
                      <span className="text-[11px] font-bold text-stone-800 shrink-0">
                        {formatRupiah(itemValue)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-stone-100 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onOpenStockAdjust(i, 'masuk')}
                    aria-label={`Sesuaikan stok ${i.name}`}
                    className="px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 text-[11px] font-bold whitespace-nowrap"
                  >
                    ± Stok
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPurchaseNota(i.id)}
                    aria-label={`Beli nota ${i.name}`}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold whitespace-nowrap"
                  >
                    + Nota
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditIngredient(i)}
                    aria-label={`Edit bahan ${i.name}`}
                    className="px-2.5 py-1.5 rounded-lg bg-bakery-50 hover:bg-bakery-100 text-bakery-800 text-[11px] font-semibold whitespace-nowrap"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteIngredient(i)}
                    aria-label={`Hapus bahan ${i.name}`}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-600 text-[11px] font-semibold whitespace-nowrap"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table: Ingredients */}
      <div
        className={`${
          isMobileMode ? 'hidden' : 'hidden md:block'
        } bg-white rounded-2xl border border-stone-200/80 overflow-hidden`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 text-[11px] text-stone-500 border-b border-stone-200">
                <th className="py-3 px-5 font-semibold">Bahan Baku</th>
                <th className="py-3 px-4 font-semibold text-center">Stok Saat Ini</th>
                <th className="py-3 px-4 font-semibold text-right">Harga Satuan</th>
                <th className="py-3 px-4 font-semibold text-right">Nilai Bahan</th>
                <th className="py-3 px-5 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {ingredients.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-stone-400">
                    Belum ada data bahan baku.
                  </td>
                </tr>
              ) : (
                ingredients.map((i) => {
                  const low = Number(i.stock) <= Number(i.minStock);
                  const fallback = getIngredientFallbackImage(i.name, i.unit);
                  const itemValue = getIngredientStockValue(i);
                  return (
                    <tr key={i.id} className="hover:bg-stone-50">
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-3">
                          <img
                            src={i.image || fallback}
                            onError={(e) => {
                              e.currentTarget.src = fallback;
                            }}
                            referrerPolicy="no-referrer"
                            alt={i.name}
                            className="w-11 h-11 rounded-xl object-cover border border-stone-200 bg-stone-50 shrink-0"
                          />
                          <div>
                            <p className="font-bold text-xs sm:text-sm text-stone-900">{i.name}</p>
                            <p className="text-[11px] text-stone-400">
                              Min: {i.minStock} {i.unit}
                              {low ? ' · Stok Menipis' : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`text-xs font-bold ${
                            low ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {i.stock} {i.unit}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-semibold text-stone-700 whitespace-nowrap">
                        {formatRupiah(i.costPerUnit)} / {i.unit}
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-extrabold text-stone-900 whitespace-nowrap">
                        {formatRupiah(itemValue)}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => onOpenStockAdjust(i, 'masuk')}
                          aria-label={`Sesuaikan stok ${i.name}`}
                          className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold"
                        >
                          ± Sesuaikan Stok
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPurchaseNota(i.id)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
                        >
                          + Beli Nota
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditIngredient(i)}
                          aria-label={`Edit bahan ${i.name}`}
                          className="text-xs font-semibold text-stone-600 hover:text-stone-900"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteIngredient(i)}
                          aria-label={`Hapus bahan ${i.name}`}
                          className="text-xs font-semibold text-rose-600 hover:underline"
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {ingredients.length > 0 && (
              <tfoot>
                <tr className="bg-stone-50/90 border-t border-stone-200 tabular-nums">
                  <td colSpan={3} className="py-3 px-5 text-right text-xs font-bold text-stone-600">
                    Total Nilai Bahan Baku
                  </td>
                  <td className="py-3 px-4 text-right text-sm font-extrabold text-stone-900 whitespace-nowrap">
                    {formatRupiah(ingredientMetrics.totalValue)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Transaksi Pemasukan & Pengeluaran Bahan Baku */}
      <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
              Transaksi Pemasukan &amp; Pengeluaran Bahan Baku
            </h3>
            <p className="text-[11px] text-stone-500 tabular-nums">
              {inCount} pemasukan · {outCount} pengeluaran dari pembelian, produksi &amp; penyesuaian
              manual
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-stone-100 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setMovementFilter('all')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  movementFilter === 'all'
                    ? 'bg-white text-stone-900 shadow-sm font-bold'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Semua ({safeMovements.length})
              </button>
              <button
                type="button"
                onClick={() => setMovementFilter('masuk')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  movementFilter === 'masuk'
                    ? 'bg-emerald-600 text-white shadow-sm font-bold'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Masuk ({inCount})
              </button>
              <button
                type="button"
                onClick={() => setMovementFilter('keluar')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  movementFilter === 'keluar'
                    ? 'bg-rose-600 text-white shadow-sm font-bold'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Keluar ({outCount})
              </button>
            </div>
            <select
              aria-label="Filter transaksi menurut bahan baku"
              value={ingredientFilter}
              onChange={(e) => setIngredientFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-stone-200 bg-white text-[11px] font-semibold text-stone-700"
            >
              <option value="all">Semua Bahan</option>
              {ingredients.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Mobile Ledger Cards */}
        <div
          className={`${
            isMobileMode ? 'divide-y divide-stone-100' : 'divide-y divide-stone-100 md:hidden'
          }`}
        >
          {filteredMovements.length === 0 ? (
            <p className="py-7 text-center text-xs text-stone-400">
              Belum ada transaksi keluar/masuk bahan baku pada filter ini.
            </p>
          ) : (
            filteredMovements.slice(0, 50).map((m) => {
              const isIn = m.type === 'masuk';
              return (
                <div key={m.id} className="p-3.5 space-y-1 tabular-nums">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-xs text-stone-900 truncate">
                        {m.ingredientName}
                      </p>
                      <p className="text-[10px] text-stone-400">
                        {formatDate(m.date)} · {m.source}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`text-xs font-extrabold inline-flex items-center gap-0.5 ${
                          isIn ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {isIn ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                        {isIn ? '+' : '-'}
                        {m.qty} {m.unit}
                      </span>
                      <p className="text-[10px] text-stone-500">
                        Sisa: {m.stockAfter} {m.unit}
                      </p>
                    </div>
                  </div>
                  {m.note && <p className="text-[11px] text-stone-600 leading-snug">{m.note}</p>}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Ledger Table */}
        <div className={`${isMobileMode ? 'hidden' : 'hidden md:block'} overflow-x-auto`}>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 text-[11px] text-stone-500 border-b border-stone-200">
                <th className="py-3 px-5 font-semibold">Tanggal</th>
                <th className="py-3 px-4 font-semibold">Bahan Baku</th>
                <th className="py-3 px-4 font-semibold">Jenis</th>
                <th className="py-3 px-4 font-semibold">Sumber &amp; Keterangan</th>
                <th className="py-3 px-4 font-semibold text-right">Jumlah</th>
                <th className="py-3 px-5 font-semibold text-right">Stok Akhir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-stone-400">
                    Belum ada transaksi keluar/masuk bahan baku pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredMovements.slice(0, 80).map((m) => {
                  const isIn = m.type === 'masuk';
                  return (
                    <tr key={m.id} className="hover:bg-stone-50">
                      <td className="py-2.5 px-5 text-[11px] text-stone-500 whitespace-nowrap">
                        {formatDate(m.date)}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-bold text-stone-900">
                        {m.ingredientName}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-bold inline-flex items-center gap-1 ${
                            isIn ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {isIn ? (
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                          {isIn ? 'Pemasukan' : 'Pengeluaran'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-stone-600">
                        <span className="font-semibold text-stone-800">{m.source}</span>
                        {m.note ? ` · ${m.note}` : ''}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right text-xs font-extrabold whitespace-nowrap ${
                          isIn ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {isIn ? '+' : '-'}
                        {m.qty} {m.unit}
                      </td>
                      <td className="py-2.5 px-5 text-right text-xs font-semibold text-stone-700 whitespace-nowrap">
                        {m.stockAfter} {m.unit}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Riwayat Nota Pembelian */}
      <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-stone-100">
          <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
            Riwayat Nota Pembelian Bahan Baku
          </h3>
        </div>

        {/* Mobile Nota Cards */}
        <div
          className={`${
            isMobileMode ? 'divide-y divide-stone-100' : 'divide-y divide-stone-100 md:hidden'
          }`}
        >
          {purchases.length === 0 ? (
            <p className="py-6 text-center text-xs text-stone-400">Belum ada nota pembelian.</p>
          ) : (
            purchases.map((n) => (
              <div key={n.id} className="p-3.5 space-y-1 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-stone-900">
                    {n.id} · {n.supplier}
                  </span>
                  <span className="text-xs font-extrabold text-rose-600">
                    {formatRupiah(n.total)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] text-stone-400">{n.date}</p>
                  {n.receiptPhotoId && (
                    <button
                      type="button"
                      onClick={() => onViewInvoicePhoto(n)}
                      aria-label={`Lihat foto faktur ${n.id}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[10px] font-bold"
                    >
                      <ImageIcon className="w-3 h-3" />
                      <span>Lihat Foto</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-stone-600 leading-snug">
                  {(n.items || [])
                    .map(
                      (it) =>
                        `${it.name} (${it.qty} ${it.unit} = ${formatRupiah(it.actualTotal)})`
                    )
                    .join(', ')}
                  {n.extraFee > 0 ? ` + Ongkir ${formatRupiah(n.extraFee)}` : ''}
                </p>
              </div>
            ))
          )}
        </div>

        {/* Desktop Nota Table */}
        <div className={`${isMobileMode ? 'hidden' : 'hidden md:block'} overflow-x-auto`}>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 text-[11px] text-stone-500 border-b border-stone-200">
                <th className="py-3 px-5 font-semibold">No. Nota &amp; Tanggal</th>
                <th className="py-3 px-4 font-semibold">Supplier</th>
                <th className="py-3 px-4 font-semibold">Rincian Item (Harga Aktual)</th>
                <th className="py-3 px-4 font-semibold text-center">Bukti Foto</th>
                <th className="py-3 px-5 font-semibold text-right">Total Nota</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {purchases.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-stone-400">
                    Belum ada nota pembelian.
                  </td>
                </tr>
              ) : (
                purchases.map((n) => (
                  <tr key={n.id} className="hover:bg-stone-50">
                    <td className="py-3 px-5 whitespace-nowrap">
                      <p className="font-bold text-xs text-stone-900">{n.id}</p>
                      <p className="text-[11px] text-stone-400">{n.date}</p>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-stone-700">{n.supplier}</td>
                    <td className="py-3 px-4 text-[11px] text-stone-600">
                      {(n.items || [])
                        .map(
                          (it) =>
                            `${it.name} (${it.qty} ${it.unit} = ${formatRupiah(it.actualTotal)})`
                        )
                        .join(', ')}
                      {n.extraFee > 0 ? ` + Ongkir ${formatRupiah(n.extraFee)}` : ''}
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      {n.receiptPhotoId ? (
                        <button
                          type="button"
                          onClick={() => onViewInvoicePhoto(n)}
                          aria-label={`Lihat foto faktur ${n.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[11px] font-bold transition"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>Lihat Foto</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-stone-300">—</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-right text-xs font-extrabold text-rose-600 whitespace-nowrap">
                      {formatRupiah(n.total)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
