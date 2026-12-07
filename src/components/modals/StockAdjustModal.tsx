import React, { useEffect, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, X } from 'lucide-react';
import type { Ingredient } from '../../types/erp';

interface StockAdjustModalProps {
  isOpen: boolean;
  ingredients: Ingredient[];
  initialIngredient: Ingredient | null;
  initialType?: 'masuk' | 'keluar';
  onClose: () => void;
  onSubmit: (params: {
    ingredientId: string;
    type: 'masuk' | 'keluar';
    qty: number;
    note: string;
  }) => boolean;
}

const PRESET_NOTES_IN = ['Stok Opname Masuk', 'Koreksi Timbangan (+)', 'Retur Produksi'];
const PRESET_NOTES_OUT = [
  'Bahan Rusak / Kadaluarsa',
  'Stok Opname Selisih (-)',
  'Pemakaian Tambahan Dapur',
];

export const StockAdjustModal: React.FC<StockAdjustModalProps> = ({
  isOpen,
  ingredients,
  initialIngredient,
  initialType = 'masuk',
  onClose,
  onSubmit,
}) => {
  const [ingredientId, setIngredientId] = useState('');
  const [type, setType] = useState<'masuk' | 'keluar'>('masuk');
  const [qty, setQty] = useState('1');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setIngredientId(initialIngredient?.id || ingredients[0]?.id || '');
    setType(initialType);
    setQty('1');
    setNote('');
  }, [isOpen, initialIngredient, initialType, ingredients]);

  if (!isOpen) return null;

  const selected = ingredients.find((i) => i.id === ingredientId);
  const currentStock = Number(selected?.stock) || 0;
  const parsedQty = Number(qty);
  const validQty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 0;
  const stockAfter =
    type === 'masuk'
      ? Number((currentStock + validQty).toFixed(4))
      : Number((currentStock - validQty).toFixed(4));
  const isOverLimit = Boolean(selected && type === 'keluar' && validQty > currentStock);
  const presets = type === 'masuk' ? PRESET_NOTES_IN : PRESET_NOTES_OUT;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || validQty <= 0 || isOverLimit) return;
    const ok = onSubmit({
      ingredientId: selected.id,
      type,
      qty: validQty,
      note: note.trim(),
    });
    if (ok) {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-adjust-title"
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 border border-stone-200 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <div>
            <h3 id="stock-adjust-title" className="font-bold text-stone-900 text-base">
              Sesuaikan Stok Bahan Baku
            </h3>
            <p className="text-[11px] text-stone-500">
              Tambah atau kurangi stok secara manual dan catat riwayatnya
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal penyesuaian stok"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="adj-ingredient"
              className="block text-xs font-semibold text-stone-600 mb-1"
            >
              Pilih Bahan Baku
            </label>
            <select
              id="adj-ingredient"
              value={ingredientId}
              onChange={(e) => setIngredientId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-stone-200 bg-white text-xs font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500"
            >
              {ingredients.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} (Stok: {i.stock} {i.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setType('masuk')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                type === 'masuk'
                  ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                  : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
              }`}
            >
              <ArrowDownCircle className="w-4 h-4 shrink-0" />
              <span>Tambah Stok (+)</span>
            </button>
            <button
              type="button"
              onClick={() => setType('keluar')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                type === 'keluar'
                  ? 'bg-rose-600 border-rose-600 text-white shadow-sm'
                  : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
              }`}
            >
              <ArrowUpCircle className="w-4 h-4 shrink-0" />
              <span>Kurangi Stok (-)</span>
            </button>
          </div>

          <div>
            <label htmlFor="adj-qty" className="block text-xs font-semibold text-stone-600 mb-1">
              Jumlah {type === 'masuk' ? 'Penambahan' : 'Pengurangan'}{' '}
              {selected ? `(${selected.unit})` : ''}
            </label>
            <input
              id="adj-qty"
              type="number"
              step="any"
              min="0.001"
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
            />
          </div>

          {selected && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 tabular-nums ${
                isOverLimit
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-stone-50 border-stone-200 text-stone-700'
              }`}
            >
              <div>
                <p className="text-[11px] text-stone-500">Stok Saat Ini</p>
                <p className="font-bold text-stone-900">
                  {currentStock} {selected.unit}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-stone-500">Stok Setelah Penyesuaian</p>
                <p
                  className={`font-extrabold ${
                    isOverLimit
                      ? 'text-rose-600'
                      : type === 'masuk'
                        ? 'text-emerald-700'
                        : 'text-stone-900'
                  }`}
                >
                  {isOverLimit ? 'Melebihi stok!' : `${stockAfter} ${selected.unit}`}
                </p>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="adj-note" className="block text-xs font-semibold text-stone-600">
              Alasan / Keterangan Transaksi
            </label>
            <input
              id="adj-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                type === 'masuk'
                  ? 'Contoh: Stok opname tambahan, koreksi timbangan...'
                  : 'Contoh: Bahan rusak, kadaluarsa, pemakaian dapur...'
              }
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {presets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNote(preset)}
                  className="px-2 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-medium transition"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-stone-200 text-xs font-semibold text-stone-600"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!selected || validQty <= 0 || isOverLimit}
              className={`px-5 py-2.5 rounded-xl text-white text-xs font-bold disabled:opacity-50 transition ${
                type === 'masuk'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {type === 'masuk' ? 'Simpan Tambah Stok' : 'Simpan Kurangi Stok'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
