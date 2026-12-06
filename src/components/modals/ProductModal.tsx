import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Product, ProductCategory } from '../../types/erp';
import { compressImageFile, getProductFallbackImage } from '../../utils/format';

interface ProductModalProps {
  isOpen: boolean;
  editingProduct: Product | null;
  onClose: () => void;
  onSave: (data: Omit<Product, 'id' | 'bom'>, editingId?: string) => void;
}

const CATEGORIES: ProductCategory[] = ['Roti', 'Pastry', 'Kue', 'Minuman'];

export const ProductModal: React.FC<ProductModalProps> = ({
  isOpen,
  editingProduct,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('Roti');
  const [stock, setStock] = useState('10');
  const [cost, setCost] = useState('0');
  const [price, setPrice] = useState('0');
  const [imageUrl, setImageUrl] = useState('');

  useEffect(() => {
    if (isOpen) {
      if (editingProduct) {
        setName(editingProduct.name);
        setCategory(editingProduct.category);
        setStock(String(editingProduct.stock));
        setCost(String(editingProduct.cost));
        setPrice(String(editingProduct.price));
        setImageUrl(editingProduct.image || '');
      } else {
        setName('');
        setCategory('Roti');
        setStock('10');
        setCost('0');
        setPrice('0');
        setImageUrl('');
      }
    }
  }, [isOpen, editingProduct]);

  if (!isOpen) return null;

  const fallbackImg = getProductFallbackImage(name || 'Produk', category);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    compressImageFile(file, 360, (dataUrl) => {
      setImageUrl(dataUrl);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;
    onSave(
      {
        image: imageUrl.trim() || getProductFallbackImage(trimmedName, category),
        name: trimmedName,
        category,
        stock: Math.max(0, Number(stock) || 0),
        cost: Math.max(0, Number(cost) || 0),
        price: Math.max(0, Number(price) || 0),
      },
      editingProduct?.id
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto border border-stone-200">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h3 id="product-modal-title" className="font-bold text-stone-900 text-base">
            {editingProduct ? 'Edit Produk' : 'Tambah Produk Baru'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal produk"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="flex items-center gap-3.5 p-3 rounded-xl bg-stone-50 border border-stone-200">
            <img
              src={imageUrl || fallbackImg}
              onError={(e) => {
                e.currentTarget.src = fallbackImg;
              }}
              referrerPolicy="no-referrer"
              alt={`Preview ${name || 'Produk'}`}
              className="w-16 h-16 rounded-xl object-cover border border-stone-200 bg-white shrink-0"
            />
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="prod-image-file" className="block text-[11px] font-semibold text-stone-600">
                  Foto Produk (Upload / URL)
                </label>
                <button
                  type="button"
                  onClick={() => setImageUrl('')}
                  className="text-[10px] font-semibold text-rose-600 hover:underline"
                >
                  Reset
                </button>
              </div>
              <input
                id="prod-image-file"
                type="file"
                accept="image/*"
                onChange={handleUpload}
                className="block w-full text-[11px] text-stone-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-bakery-100 file:text-bakery-800 cursor-pointer"
              />
              <input
                type="text"
                aria-label="URL foto produk"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Atau tempel URL foto..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-[11px]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prod-name" className="block text-xs font-semibold text-stone-600 mb-1">
              Nama Produk
            </label>
            <input
              id="prod-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-category" className="block text-xs font-semibold text-stone-600 mb-1">
                Kategori
              </label>
              <select
                id="prod-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="prod-stock" className="block text-xs font-semibold text-stone-600 mb-1">
                Stok Etalase
              </label>
              <input
                id="prod-stock"
                type="number"
                min="0"
                required
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-cost" className="block text-xs font-semibold text-stone-600 mb-1">
                HPP / Modal (Rp)
              </label>
              <input
                id="prod-cost"
                type="number"
                min="0"
                required
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="prod-price" className="block text-xs font-semibold text-stone-600 mb-1">
                Harga Jual (Rp)
              </label>
              <input
                id="prod-price"
                type="number"
                min="0"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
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
              Simpan Produk
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
