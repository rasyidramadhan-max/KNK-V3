import React, { useMemo } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { Ingredient, Product } from '../../types/erp';
import { computeActualMarginReport } from '../../utils/analyticsLogic';
import { formatRupiah, getProductFallbackImage } from '../../utils/format';

interface ProductsViewProps {
  products: Product[];
  ingredients?: Ingredient[];
  isMobileMode?: boolean;
  onOpenProductModal: (product?: Product) => void;
  onOpenBOMModal: (product: Product) => void;
  onAdjustProductStock: (productId: string, delta: number) => void;
  onDeleteProduct: (product: Product) => void;
  onSyncProductCostsFromBOM?: (productIds?: string[]) => void;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  products,
  ingredients = [],
  isMobileMode = false,
  onOpenProductModal,
  onOpenBOMModal,
  onAdjustProductStock,
  onDeleteProduct,
  onSyncProductCostsFromBOM,
}) => {
  const marginReport = useMemo(
    () => computeActualMarginReport(products, ingredients),
    [products, ingredients]
  );
  const marginMap = useMemo(
    () => new Map(marginReport.items.map((item) => [item.productId, item])),
    [marginReport]
  );
  const outdatedIds = useMemo(
    () => marginReport.items.filter((i) => i.isCostOutdated).map((i) => i.productId),
    [marginReport]
  );
  return (
    <div className="space-y-3.5 sm:space-y-5">
      <div className="flex items-center justify-between gap-3 bg-white p-3.5 sm:p-4 rounded-2xl border border-stone-200/80">
        <div className="min-w-0">
          <h3 className="font-bold text-stone-900 text-xs sm:text-sm">Daftar Produk Bakery</h3>
          <p className="text-[11px] text-stone-500 truncate">
            Foto produk, HPP, harga jual, stok manual (+/-), dan resep BOM
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenProductModal()}
          className="px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold transition shrink-0"
        >
          + Produk
        </button>
      </div>

      {ingredients.length > 0 && (marginReport.summary.alertCount > 0 || outdatedIds.length > 0) && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2.5 tabular-nums">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="min-w-0 text-xs">
              <p className="font-bold text-amber-950">
                {marginReport.summary.alertCount > 0
                  ? `${marginReport.summary.alertCount} produk mengalami penipisan/kerugian margin aktual.`
                  : `${outdatedIds.length} produk memiliki HPP katalog yang berbeda dari HPP BOM terbaru.`}
              </p>
              {outdatedIds.length > 0 && (
                <p className="text-[11px] text-amber-800">
                  {outdatedIds.length} produk perlu sinkronisasi HPP BOM agar margin katalog akurat.
                </p>
              )}
            </div>
          </div>
          {outdatedIds.length > 0 && onSyncProductCostsFromBOM && (
            <button
              type="button"
              onClick={() => onSyncProductCostsFromBOM(outdatedIds)}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sinkron HPP BOM ({outdatedIds.length})</span>
            </button>
          )}
        </div>
      )}

      {/* Mobile Compact Cards */}
      <div className={`${isMobileMode ? 'space-y-2.5' : 'space-y-2.5 md:hidden'}`}>
        {products.length === 0 ? (
          <div className="py-8 text-center text-xs text-stone-400 bg-white rounded-2xl border border-stone-200">
            Belum ada produk di katalog.
          </div>
        ) : (
          products.map((p) => {
            const analysis = marginMap.get(p.id);
            const effectiveCost =
              ingredients.length > 0 && analysis ? analysis.actualBomCost : Number(p.cost);
            const margin = Number(p.price) - effectiveCost;
            const marginPct = analysis?.actualMarginPct;
            const fallback = getProductFallbackImage(p.name, p.category);
            return (
              <div
                key={p.id}
                className="bg-white rounded-2xl border border-stone-200/80 p-3 space-y-2.5 tabular-nums"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={p.image || fallback}
                    onError={(e) => {
                      e.currentTarget.src = fallback;
                    }}
                    referrerPolicy="no-referrer"
                    alt={p.name}
                    className="w-12 h-12 rounded-xl object-cover border border-stone-200 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-stone-900 text-xs leading-snug truncate">
                        {p.name}
                      </p>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          p.stock > 5 ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        Stok {p.stock}
                      </span>
                    </div>
                    <p className="text-[10px] text-stone-500">
                      {p.category} · {(p.bom || []).length} bahan BOM
                      {analysis && analysis.status !== 'healthy'
                        ? ` · ${analysis.statusLabel} (${marginPct}%)`
                        : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[11px]">
                      <span className="font-extrabold text-bakery-700">
                        {formatRupiah(p.price)}
                      </span>
                      <span className="text-stone-400">
                        {analysis?.hasBom && ingredients.length > 0 ? 'BOM ' : 'HPP '}
                        {formatRupiah(effectiveCost)}
                      </span>
                      <span
                        className={`font-semibold ${
                          margin <= 0
                            ? 'text-rose-600'
                            : analysis?.status === 'thin'
                            ? 'text-amber-700'
                            : analysis?.status === 'critical'
                            ? 'text-rose-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {margin >= 0 ? `+${formatRupiah(margin)}` : formatRupiah(margin)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={p.stock <= 0}
                      onClick={() => onAdjustProductStock(p.id, -1)}
                      aria-label={`Kurangi stok ${p.name}`}
                      className="w-7 h-7 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-100 disabled:opacity-40 font-bold text-xs text-stone-700"
                    >
                      -
                    </button>
                    <span className="px-1.5 text-[11px] font-bold text-stone-700">
                      {p.stock}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAdjustProductStock(p.id, 1)}
                      aria-label={`Tambah stok ${p.name}`}
                      className="w-7 h-7 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-100 font-bold text-xs text-stone-700"
                    >
                      +
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenBOMModal(p)}
                      className="px-2.5 py-1 rounded-lg bg-bakery-50 text-bakery-800 text-[11px] font-semibold"
                    >
                      Resep BOM
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenProductModal(p)}
                      className="px-2.5 py-1 rounded-lg bg-stone-100 text-stone-700 text-[11px] font-semibold"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProduct(p)}
                      aria-label={`Hapus produk ${p.name}`}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 text-[11px] font-semibold"
                    >
                      Hapus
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
                <th className="py-3 px-5 font-semibold">Produk</th>
                <th className="py-3 px-4 font-semibold">Kategori</th>
                <th className="py-3 px-4 font-semibold text-right">HPP</th>
                <th className="py-3 px-4 font-semibold text-right">Harga Jual</th>
                <th className="py-3 px-4 font-semibold text-center">Stok</th>
                <th className="py-3 px-5 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {products.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-stone-400">
                    Belum ada produk di katalog.
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const analysis = marginMap.get(p.id);
                  const effectiveCost =
                    ingredients.length > 0 && analysis ? analysis.actualBomCost : Number(p.cost);
                  const margin = Number(p.price) - effectiveCost;
                  const marginPct =
                    analysis && ingredients.length > 0
                      ? analysis.actualMarginPct
                      : Number(p.price) > 0
                      ? Math.round((margin / Number(p.price)) * 1000) / 10
                      : 0;
                  const fallback = getProductFallbackImage(p.name, p.category);
                  return (
                    <tr key={p.id} className="hover:bg-stone-50">
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-3">
                          <img
                            src={p.image || fallback}
                            onError={(e) => {
                              e.currentTarget.src = fallback;
                            }}
                            referrerPolicy="no-referrer"
                            alt={p.name}
                            className="w-11 h-11 rounded-xl object-cover border border-stone-200 shrink-0"
                          />
                          <div>
                            <p className="font-bold text-stone-900 text-xs sm:text-sm">{p.name}</p>
                            <p
                              className={`text-[11px] ${
                                analysis && ingredients.length > 0 && analysis.status !== 'healthy'
                                  ? analysis.status === 'thin'
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-rose-600 font-semibold'
                                  : 'text-stone-400'
                              }`}
                            >
                              Laba: {formatRupiah(margin)} ({marginPct}%) · {(p.bom || []).length}{' '}
                              bahan BOM
                              {analysis && ingredients.length > 0 && analysis.status !== 'healthy'
                                ? ` · ${analysis.statusLabel}`
                                : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-stone-600">{p.category}</td>
                      <td className="py-3 px-4 text-right text-xs text-stone-600">
                        <p className="font-semibold text-stone-800">{formatRupiah(p.cost)}</p>
                        {analysis && ingredients.length > 0 && analysis.isCostOutdated && (
                          <p
                            className={`text-[10px] font-semibold ${
                              analysis.costDeltaRp > 0 ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            BOM: {formatRupiah(analysis.actualBomCost)}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-bold text-stone-900">
                        {formatRupiah(p.price)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={p.stock <= 0}
                            onClick={() => onAdjustProductStock(p.id, -1)}
                            aria-label={`Kurangi stok ${p.name}`}
                            className="w-6 h-6 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 disabled:opacity-40 font-bold text-xs text-stone-700"
                          >
                            -
                          </button>
                          <span
                            className={`min-w-[2rem] text-center text-xs font-bold ${
                              p.stock > 5 ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {p.stock}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAdjustProductStock(p.id, 1)}
                            aria-label={`Tambah stok ${p.name}`}
                            className="w-6 h-6 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 font-bold text-xs text-stone-700"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap space-x-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenBOMModal(p)}
                          className="text-xs font-semibold text-bakery-700 hover:underline"
                        >
                          Resep
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenProductModal(p)}
                          className="text-xs font-semibold text-stone-600 hover:text-stone-900"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProduct(p)}
                          aria-label={`Hapus produk ${p.name}`}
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
          </table>
        </div>
      </div>
    </div>
  );
};
