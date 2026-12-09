import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Asset } from '../../types/erp';

interface AssetModalProps {
  isOpen: boolean;
  editingAsset: Asset | null;
  onClose: () => void;
  onSave: (
    data: Omit<Asset, 'id'>,
    editingId?: string,
    recordCashflow?: boolean
  ) => void;
}

const ASSET_CATEGORIES = [
  'Peralatan Dapur',
  'Elektronik & Pendingin',
  'Furnitur & Etalase',
  'Kendaraan',
  'Lainnya',
];

const ASSET_CONDITIONS = ['Baik', 'Perlu Perawatan', 'Rusak'];

export const AssetModal: React.FC<AssetModalProps> = ({
  isOpen,
  editingAsset,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Peralatan Dapur');
  const [condition, setCondition] = useState('Baik');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('0');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [location, setLocation] = useState('');
  const [recordCashflow, setRecordCashflow] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (editingAsset) {
        setName(editingAsset.name);
        setCategory(editingAsset.category);
        setCondition(editingAsset.condition);
        setQty(String(editingAsset.qty));
        setPrice(String(editingAsset.price));
        setPurchaseDate(editingAsset.purchaseDate || '');
        setLocation(editingAsset.location || '');
        setRecordCashflow(false);
      } else {
        setName('');
        setCategory('Peralatan Dapur');
        setCondition('Baik');
        setQty('1');
        setPrice('');
        setPurchaseDate(new Date().toISOString().slice(0, 10));
        setLocation('');
        setRecordCashflow(false);
      }
    }
  }, [isOpen, editingAsset]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(
      {
        name: name.trim(),
        category,
        condition,
        qty: Math.max(1, Number(qty) || 1),
        price: Math.max(0, Number(price) || 0),
        purchaseDate,
        location: location.trim(),
      },
      editingAsset?.id,
      recordCashflow
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="asset-modal-title"
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 border border-stone-200">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h3 id="asset-modal-title" className="font-bold text-stone-900 text-base">
            {editingAsset ? 'Edit Data Aset' : 'Tambah Aset Baru'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal aset"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="asset-name" className="block text-xs font-semibold text-stone-600 mb-1">
              Nama Aset / Peralatan
            </label>
            <input
              id="asset-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Misal: Oven Deck 2 Loyang"
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="asset-category" className="block text-xs font-semibold text-stone-600 mb-1">
                Kategori
              </label>
              <select
                id="asset-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs"
              >
                {ASSET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="asset-condition" className="block text-xs font-semibold text-stone-600 mb-1">
                Kondisi
              </label>
              <select
                id="asset-condition"
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs"
              >
                {ASSET_CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="asset-qty" className="block text-xs font-semibold text-stone-600 mb-1">
                Jumlah (Unit)
              </label>
              <input
                id="asset-qty"
                type="number"
                min="1"
                required
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="asset-price" className="block text-xs font-semibold text-stone-600 mb-1">
                Harga per Unit (Rp)
              </label>
              <input
                id="asset-price"
                type="number"
                min="0"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="asset-date" className="block text-xs font-semibold text-stone-600 mb-1">
                Tanggal Beli
              </label>
              <input
                id="asset-date"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
              />
            </div>
            <div>
              <label htmlFor="asset-location" className="block text-xs font-semibold text-stone-600 mb-1">
                Lokasi
              </label>
              <input
                id="asset-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Dapur Utama / Kasir"
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
              />
            </div>
          </div>

          {!editingAsset && (
            <label className="flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
              <input
                type="checkbox"
                checked={recordCashflow}
                onChange={(e) => setRecordCashflow(e.target.checked)}
                className="rounded text-bakery-600"
              />
              Catat pembelian aset sebagai Uang Keluar dari Saldo GoPay (Arus Kas)
            </label>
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
              className="px-5 py-2 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold"
            >
              Simpan Aset
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
