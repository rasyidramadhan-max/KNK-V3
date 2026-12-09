import React, { useEffect, useState } from 'react';
import { Info, X } from 'lucide-react';
import type { CashflowType } from '../../types/erp';
import { isDividendCategory } from '../../utils/erpLogic';

interface CashflowModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (payload: {
    type: CashflowType;
    category: string;
    amount: number;
    note: string;
  }) => void;
}

const PRESET_CATEGORIES: Record<CashflowType, string[]> = {
  masuk: ['Dividen', 'Setoran Modal', 'Penjualan Lainnya', 'Pemasukan Lainnya'],
  keluar: ['Dividen', 'Belanja Bahan Baku', 'Biaya MDR GoPay', 'Listrik & Air', 'Gas & Kemasan', 'Gaji Karyawan', 'Operasional Lainnya'],
};

export const CashflowModal: React.FC<CashflowModalProps> = ({ isOpen, onClose, onSave }) => {
  const [type, setType] = useState<CashflowType>('keluar');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (isOpen) {
      setType('keluar');
      setCategory('');
      setAmount('');
      setNote('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isDividend = isDividendCategory(category);
  const presets = PRESET_CATEGORIES[type];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (num <= 0) return;
    onSave({
      type,
      category: category.trim(),
      amount: num,
      note: note.trim(),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cf-modal-title"
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 border border-stone-200">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h3 id="cf-modal-title" className="font-bold text-stone-900 text-base">
            Catat Arus Kas Manual
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal arus kas"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cf-type" className="block text-xs font-semibold text-stone-600 mb-1">
                Jenis
              </label>
              <select
                id="cf-type"
                value={type}
                onChange={(e) => setType(e.target.value as CashflowType)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs"
              >
                <option value="keluar">Uang Keluar (Saldo GoPay)</option>
                <option value="masuk">Uang Masuk (Saldo GoPay)</option>
              </select>
            </div>
            <div>
              <label htmlFor="cf-category" className="block text-xs font-semibold text-stone-600 mb-1">
                Kategori
              </label>
              <input
                id="cf-category"
                type="text"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Dividen / Listrik / Modal"
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
              />
            </div>
          </div>

          <div>
            <p className="text-[11px] font-semibold text-stone-500 mb-1.5">
              Pilih Cepat Kategori ({type === 'masuk' ? 'Uang Masuk' : 'Uang Keluar'}):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((preset) => {
                const active = category.trim().toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCategory(preset)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                      active
                        ? 'bg-bakery-600 text-white border-bakery-600'
                        : preset === 'Dividen'
                        ? 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {isDividend && (
            <div className="flex items-start gap-2 rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-2 text-[11px] text-indigo-900">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600" />
              <span>
                Transaksi <strong>Dividen</strong> dicatat ke Arus Kas &amp; Saldo Kas, tetapi{' '}
                <strong>tidak mengurangi Laporan Laba Rugi</strong>.
              </span>
            </div>
          )}

          <div>
            <label htmlFor="cf-amount" className="block text-xs font-semibold text-stone-600 mb-1">
              Nominal (Rp)
            </label>
            <input
              id="cf-amount"
              type="number"
              min="1"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-sm font-bold tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="cf-note" className="block text-xs font-semibold text-stone-600 mb-1">
              Keterangan
            </label>
            <input
              id="cf-note"
              type="text"
              required
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={isDividend ? 'Pembagian / setoran dividen...' : 'Rincian transaksi...'}
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-xs"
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
              Simpan Mutasi
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
