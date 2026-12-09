import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { Ingredient, Product, PurchaseItem } from '../../types/erp';
import { simulatePurchaseNotaMarginImpact } from '../../utils/analyticsLogic';
import { formatRupiah } from '../../utils/format';

interface PurchaseNotaModalProps {
  isOpen: boolean;
  preselectIngredientId: string | null;
  ingredients: Ingredient[];
  products: Product[];
  onClose: () => void;
  onSave: (payload: {
    notaNo: string;
    date: string;
    supplier: string;
    extraFee: number;
    items: PurchaseItem[];
    updatePrice: boolean;
    recordCashflow: boolean;
  }) => void;
  onNotify: (msg: string, type: 'error' | 'info' | 'success') => void;
}

export const PurchaseNotaModal: React.FC<PurchaseNotaModalProps> = ({
  isOpen,
  preselectIngredientId,
  ingredients,
  products,
  onClose,
  onSave,
  onNotify,
}) => {
  const [notaNo, setNotaNo] = useState('');
  const [date, setDate] = useState('');
  const [supplier, setSupplier] = useState('');
  const [selectedIngId, setSelectedIngId] = useState('');
  const [itemQty, setItemQty] = useState('');
  const [itemActualTotal, setItemActualTotal] = useState('');
  const [items, setItems] = useState<PurchaseItem[]>([]);
  const [extraFee, setExtraFee] = useState('0');
  const [updatePrice, setUpdatePrice] = useState(true);
  const [recordCashflow, setRecordCashflow] = useState(true);

  useEffect(() => {
    if (isOpen) {
      setNotaNo('NOTA-' + Date.now().toString().slice(-5));
      setDate(new Date().toISOString().slice(0, 10));
      setSupplier('');
      setSelectedIngId(preselectIngredientId || ingredients[0]?.id || '');
      setItemQty('');
      setItemActualTotal('');
      setItems([]);
      setExtraFee('0');
      setUpdatePrice(true);
      setRecordCashflow(true);
    }
  }, [isOpen, preselectIngredientId, ingredients]);

  const marginSimulation = useMemo(
    () =>
      simulatePurchaseNotaMarginImpact({
        products,
        ingredients,
        notaItems: items,
        updatePrice,
      }),
    [products, ingredients, items, updatePrice]
  );

  if (!isOpen) return null;

  const handleAddItem = () => {
    const qty = Number(itemQty);
    const actualTotal = Number(itemActualTotal);
    const ing = ingredients.find((i) => i.id === selectedIngId);
    if (!ing || qty <= 0 || Number.isNaN(actualTotal) || actualTotal < 0 || itemActualTotal === '') {
      onNotify('Isi qty dan harga total aktual sesuai nota!', 'error');
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        ingredientId: ing.id,
        name: ing.name,
        unit: ing.unit,
        qty,
        actualTotal,
        unitCost: Math.round(actualTotal / qty),
      },
    ]);
    setItemQty('');
    setItemActualTotal('');
  };

  const grandTotal =
    items.reduce((sum, it) => sum + it.actualTotal, 0) + Math.max(0, Number(extraFee) || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      onNotify('Tambahkan minimal 1 item pada nota!', 'error');
      return;
    }
    onSave({
      notaNo: notaNo.trim(),
      date,
      supplier: supplier.trim(),
      extraFee: Math.max(0, Number(extraFee) || 0),
      items,
      updatePrice,
      recordCashflow,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="nota-modal-title"
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto border border-stone-200">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <div>
            <h3 id="nota-modal-title" className="font-bold text-stone-900 text-base">
              Input Pembelian Berdasarkan Nota
            </h3>
            <p className="text-[11px] text-stone-500">
              Masukkan harga total aktual sesuai nota belanja supplier
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal nota pembelian"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="nota-no" className="block text-xs font-semibold text-stone-600 mb-1">
                No. Nota
              </label>
              <input
                id="nota-no"
                type="text"
                required
                value={notaNo}
                onChange={(e) => setNotaNo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
              />
            </div>
            <div>
              <label htmlFor="nota-date" className="block text-xs font-semibold text-stone-600 mb-1">
                Tanggal
              </label>
              <input
                id="nota-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
              />
            </div>
            <div>
              <label htmlFor="nota-supplier" className="block text-xs font-semibold text-stone-600 mb-1">
                Supplier
              </label>
              <input
                id="nota-supplier"
                type="text"
                required
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="TBK Sinar Jaya"
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
              />
            </div>
          </div>

          <div className="p-3 bg-stone-50 rounded-xl border border-stone-200 space-y-2">
            <p className="text-[11px] font-bold text-stone-700">Tambah Item dari Nota</p>
            <div className="grid grid-cols-12 gap-2">
              <select
                aria-label="Pilih bahan baku"
                value={selectedIngId}
                onChange={(e) => setSelectedIngId(e.target.value)}
                className="col-span-5 px-2.5 py-2 rounded-xl border border-stone-200 bg-white text-xs"
              >
                {ingredients.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.unit})
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="any"
                min="0.01"
                aria-label="Qty pembelian"
                value={itemQty}
                onChange={(e) => setItemQty(e.target.value)}
                placeholder="Qty"
                className="col-span-2 px-2 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
              />
              <input
                type="number"
                min="0"
                aria-label="Harga total aktual nota"
                value={itemActualTotal}
                onChange={(e) => setItemActualTotal(e.target.value)}
                placeholder="Total Rp"
                className="col-span-3 px-2 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
              />
              <button
                type="button"
                onClick={handleAddItem}
                aria-label="Tambah item ke nota"
                className="col-span-2 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold"
              >
                +
              </button>
            </div>

            <div className="divide-y divide-stone-200 text-xs">
              {items.length === 0 ? (
                <p className="py-2 text-center text-stone-400">Tambahkan item belanja dari nota</p>
              ) : (
                items.map((it, idx) => (
                  <div key={`${it.ingredientId}-${idx}`} className="py-1.5 flex items-center justify-between">
                    <span>
                      {it.name}{' '}
                      <strong>
                        {it.qty} {it.unit}
                      </strong>{' '}
                      <span className="text-stone-400 tabular-nums">
                        ({formatRupiah(it.unitCost)}/{it.unit})
                      </span>
                    </span>
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="font-bold">{formatRupiah(it.actualTotal)}</span>
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label={`Hapus ${it.name} dari nota`}
                        className="text-rose-600 font-bold"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-center">
            <div>
              <label htmlFor="nota-extra-fee" className="block text-xs font-semibold text-stone-600 mb-1">
                Ongkir / Biaya Lain (Rp)
              </label>
              <input
                id="nota-extra-fee"
                type="number"
                min="0"
                value={extraFee}
                onChange={(e) => setExtraFee(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
              />
            </div>
            <div className="bg-emerald-50 p-2.5 rounded-xl border border-emerald-200 text-right">
              <p className="text-[10px] font-semibold text-emerald-700">TOTAL AKTUAL NOTA</p>
              <p className="text-base font-extrabold text-emerald-900 tabular-nums">
                {formatRupiah(grandTotal)}
              </p>
            </div>
          </div>

          <div className="space-y-1.5 text-xs text-stone-600">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={updatePrice}
                onChange={(e) => setUpdatePrice(e.target.checked)}
                className="rounded text-bakery-600"
              />
              Update harga satuan bahan baku sesuai harga aktual nota
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={recordCashflow}
                onChange={(e) => setRecordCashflow(e.target.checked)}
                className="rounded text-bakery-600"
              />
              Catat otomatis sebagai Uang Keluar dari Saldo GoPay (Arus Kas)
            </label>
          </div>

          {marginSimulation.impactedProducts.length > 0 && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50/90 p-3 space-y-2 tabular-nums"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-rose-900">
                    Alert Margin Otomatis: {marginSimulation.impactedProducts.length} Produk
                    Terdampak Kenaikan Harga Bahan
                  </p>
                  <p className="text-[11px] text-rose-700 leading-snug">
                    {marginSimulation.priceIncreasedIngredients
                      .map(
                        (ing) =>
                          `${ing.name}: ${formatRupiah(ing.oldUnitCost)} → ${formatRupiah(ing.newUnitCost)}/${ing.unit} (+${ing.deltaPct}%)`
                      )
                      .join(' · ')}
                  </p>
                </div>
              </div>
              <div className="divide-y divide-rose-200/70 bg-white/80 rounded-lg border border-rose-200/70">
                {marginSimulation.impactedProducts.map((impact) => {
                  const isAmberTone = impact.newStatus === 'healthy' || impact.newStatus === 'thin';
                  const displayLabel =
                    impact.newStatus === 'healthy' ? 'Tergerus' : impact.statusLabel;
                  return (
                    <div
                      key={impact.productId}
                      className="px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-stone-900 truncate">{impact.name}</p>
                        <p className="text-stone-600">
                          HPP BOM: {formatRupiah(impact.oldBomCost)} →{' '}
                          <strong className={isAmberTone ? 'text-amber-700' : 'text-rose-700'}>
                            {formatRupiah(impact.newBomCost)}
                          </strong>{' '}
                          (Jual {formatRupiah(impact.sellingPrice)})
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`font-extrabold ${isAmberTone ? 'text-amber-700' : 'text-rose-700'}`}>
                          {displayLabel} ({impact.newMarginPct}%)
                        </p>
                        <p className={`text-[10px] ${isAmberTone ? 'text-amber-600' : 'text-rose-600'}`}>
                          Turun {impact.marginDropPctPoints}%
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-600"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              Simpan Nota & Tambah Stok
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
