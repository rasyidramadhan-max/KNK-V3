import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { BOMItem, Ingredient, Product } from '../../types/erp';
import { calculateBOMCost } from '../../utils/erpLogic';
import { formatRupiah } from '../../utils/format';

interface BOMModalProps {
  product: Product | null;
  ingredients: Ingredient[];
  onClose: () => void;
  onSave: (productId: string, bom: BOMItem[], updateCost: boolean) => void;
  onNotify: (msg: string, type: 'error' | 'info' | 'success') => void;
}

export const BOMModal: React.FC<BOMModalProps> = ({
  product,
  ingredients,
  onClose,
  onSave,
  onNotify,
}) => {
  const [tempBOM, setTempBOM] = useState<BOMItem[]>([]);
  const [selectedIngId, setSelectedIngId] = useState('');
  const [qtyInput, setQtyInput] = useState('');
  const [updateHPP, setUpdateHPP] = useState(true);

  useEffect(() => {
    if (product) {
      setTempBOM(product.bom ? product.bom.map((b) => ({ ...b })) : []);
      setSelectedIngId(ingredients[0]?.id || '');
      setQtyInput('');
      setUpdateHPP(true);
    }
  }, [product, ingredients]);

  if (!product) return null;

  const handleAddItem = () => {
    const qty = Number(qtyInput);
    if (!selectedIngId || qty <= 0 || Number.isNaN(qty)) {
      onNotify('Masukkan takaran bahan yang valid.', 'error');
      return;
    }
    setTempBOM((prev) => {
      const existing = prev.find((x) => x.ingredientId === selectedIngId);
      if (existing) {
        return prev.map((x) => (x.ingredientId === selectedIngId ? { ...x, qty } : x));
      }
      return [...prev, { ingredientId: selectedIngId, qty }];
    });
    setQtyInput('');
  };

  const handleRemove = (index: number) => {
    setTempBOM((prev) => prev.filter((_, idx) => idx !== index));
  };

  const estimatedHpp = calculateBOMCost(tempBOM, ingredients);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bom-modal-title"
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto border border-stone-200">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <div>
            <h3 id="bom-modal-title" className="font-bold text-stone-900 text-base">
              Resep (BOM) per 1 Pcs
            </h3>
            <p className="text-xs text-bakery-700 font-semibold">{product.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup editor resep"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-12 gap-2">
          <select
            aria-label="Pilih bahan baku"
            value={selectedIngId}
            onChange={(e) => setSelectedIngId(e.target.value)}
            className="col-span-6 px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs"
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
            min="0.001"
            aria-label="Takaran bahan per pcs"
            value={qtyInput}
            onChange={(e) => setQtyInput(e.target.value)}
            placeholder="Takaran"
            className="col-span-3 px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
          />
          <button
            type="button"
            onClick={handleAddItem}
            className="col-span-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold"
          >
            + Tambah
          </button>
        </div>

        <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl max-h-52 overflow-y-auto">
          {tempBOM.length === 0 ? (
            <p className="p-4 text-center text-xs text-stone-400">Belum ada bahan pada resep.</p>
          ) : (
            tempBOM.map((item, idx) => {
              const ing = ingredients.find((i) => i.id === item.ingredientId);
              if (!ing) return null;
              return (
                <div
                  key={`${item.ingredientId}-${idx}`}
                  className="px-3.5 py-2 flex items-center justify-between text-xs"
                >
                  <span>
                    <strong>{ing.name}</strong> — {item.qty} {ing.unit}
                  </span>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="text-stone-500">
                      {formatRupiah(Number(ing.costPerUnit) * Number(item.qty))}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemove(idx)}
                      aria-label={`Hapus ${ing.name} dari resep`}
                      className="text-rose-600 font-bold px-1"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between bg-bakery-50 p-3 rounded-xl text-xs">
          <span className="font-semibold text-bakery-900">Estimasi HPP Bahan (BOM):</span>
          <span className="font-extrabold text-bakery-800 text-sm tabular-nums">
            {formatRupiah(estimatedHpp)}
          </span>
        </div>

        <label className="flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
          <input
            type="checkbox"
            checked={updateHPP}
            onChange={(e) => setUpdateHPP(e.target.checked)}
            className="rounded text-bakery-600"
          />
          Perbarui HPP Produk secara otomatis sesuai total BOM
        </label>

        <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-600"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => onSave(product.id, tempBOM, updateHPP)}
            className="px-5 py-2 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold"
          >
            Simpan Resep
          </button>
        </div>
      </div>
    </div>
  );
};
