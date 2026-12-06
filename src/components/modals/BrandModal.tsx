import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { BrandConfig } from '../../types/erp';
import { SEED_IMAGES } from '../../data/seedImages';
import { compressImageFile, getBrandFallbackLogo } from '../../utils/format';

interface BrandModalProps {
  isOpen: boolean;
  brand: BrandConfig;
  onClose: () => void;
  onSave: (brand: BrandConfig) => void;
}

export const BrandModal: React.FC<BrandModalProps> = ({ isOpen, brand, onClose, onSave }) => {
  const [name, setName] = useState(brand.name);
  const [subtitle, setSubtitle] = useState(brand.subtitle);
  const [address, setAddress] = useState(brand.address);
  const [logo, setLogo] = useState(brand.logo);

  useEffect(() => {
    if (isOpen) {
      setName(brand.name || '');
      setSubtitle(brand.subtitle || '');
      setAddress(brand.address || '');
      setLogo(brand.logo || SEED_IMAGES.brandLogo);
    }
  }, [isOpen, brand]);

  if (!isOpen) return null;

  const fallbackLogo = getBrandFallbackLogo();

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    compressImageFile(file, 220, (dataUrl) => {
      setLogo(dataUrl);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      name: name.trim() || 'Kin & Krust App',
      subtitle: subtitle.trim() || 'ERP Bakery, PO & POS',
      address: address.trim() || '-',
      logo: logo.trim() || SEED_IMAGES.brandLogo,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="brand-modal-title"
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 border border-stone-200">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h3 id="brand-modal-title" className="font-bold text-stone-900 text-base">
            Profil Toko & Logo Bakery
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal profil toko"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="flex items-center gap-3.5 p-3 rounded-xl bg-stone-50 border border-stone-200">
            <img
              src={logo || fallbackLogo}
              onError={(e) => {
                e.currentTarget.src = fallbackLogo;
              }}
              referrerPolicy="no-referrer"
              alt="Preview logo toko"
              className="w-16 h-16 rounded-xl object-cover border border-stone-200 bg-white shrink-0"
            />
            <div className="flex-1 min-w-0 space-y-1.5">
              <label htmlFor="brand-logo-file" className="block text-[11px] font-semibold text-stone-600">
                Upload Foto Logo / URL
              </label>
              <input
                id="brand-logo-file"
                type="file"
                accept="image/*"
                onChange={handleUpload}
                className="block w-full text-[11px] text-stone-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-bakery-100 file:text-bakery-800 cursor-pointer"
              />
              <input
                type="text"
                aria-label="URL logo toko"
                value={logo}
                onChange={(e) => setLogo(e.target.value)}
                placeholder="Atau tempel URL logo..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-[11px]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="brand-name-input" className="block text-xs font-semibold text-stone-600 mb-1">
              Nama Toko / Bakery
            </label>
            <input
              id="brand-name-input"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Misal: Melati Artisan Bakery"
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-sm"
            />
          </div>

          <div>
            <label htmlFor="brand-sub-input" className="block text-xs font-semibold text-stone-600 mb-1">
              Subjudul / Tagline
            </label>
            <input
              id="brand-sub-input"
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Misal: ERP Bakery, PO & POS"
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-xs"
            />
          </div>

          <div>
            <label htmlFor="brand-address-input" className="block text-xs font-semibold text-stone-600 mb-1">
              Alamat di Struk Belanja
            </label>
            <input
              id="brand-address-input"
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-xs"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-stone-100">
            <button
              type="button"
              onClick={() => setLogo(SEED_IMAGES.brandLogo)}
              className="text-xs font-semibold text-rose-600 hover:underline"
            >
              Reset Logo
            </button>
            <div className="flex gap-2">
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
                Simpan Profil
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
