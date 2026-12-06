import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Ingredient } from '../../types/erp';

interface IngredientModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Omit<Ingredient, 'id'>) => void;
}

export const IngredientModal: React.FC<IngredientModalProps> = ({
  isOpen,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [stock, setStock] = useState('0');
  const [minStock, setMinStock] = useState('2');
  const [costPerUnit, setCostPerUnit] = useState('0');

  useEffect(() => {
    if (isOpen) {
      setName('');
      setUnit('');
      setStock('0');
      setMinStock('2');
      setCostPerUnit('0');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      name: name.trim(),
      unit: unit.trim(),
      stock: Math.max(0, Number(stock) || 0),
      minStock: Math.max(0, Number(minStock) || 0),
      costPerUnit: Math.max(0, Number(costPerUnit) || 0),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ingredient-modal-title"
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 border border-stone-200">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h3 id="ingredient-modal-title" className="font-bold text-stone-900 text-base">
            Tambah Bahan Baku
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal bahan baku"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="ing-name" className="block text-xs font-semibold text-stone-600 mb-1">
              Nama Bahan
            </label>
            <input
              id="ing-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Misal: Tepung Protein Tinggi"
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-xs"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="ing-unit" className="block text-xs font-semibold text-stone-600 mb-1">
                Satuan
              </label>
              <input
                id="ing-unit"
                type="text"
                required
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="kg / gr / L"
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ing-stock" className="block text-xs font-semibold text-stone-600 mb-1">
                Stok Awal
              </label>
              <input
                id="ing-stock"
                type="number"
                step="any"
                min="0"
                required
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="ing-min" className="block text-xs font-semibold text-stone-600 mb-1">
                Stok Min.
              </label>
              <input
                id="ing-min"
                type="number"
                step="any"
                min="0"
                required
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ing-cost" className="block text-xs font-semibold text-stone-600 mb-1">
              Harga Satuan Referensi (Rp)
            </label>
            <input
              id="ing-cost"
              type="number"
              min="0"
              required
              value={costPerUnit}
              onChange={(e) => setCostPerUnit(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
            />
          </div>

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
              className="px-5 py-2 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold"
            >
              Simpan Bahan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
