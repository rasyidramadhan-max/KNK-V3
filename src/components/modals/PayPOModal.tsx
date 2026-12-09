import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { PaymentMethod, PreOrder } from '../../types/erp';
import { formatRupiah } from '../../utils/format';

interface PayPOModalProps {
  po: PreOrder | null;
  onClose: () => void;
  onSubmit: (poId: string, amount: number, method: PaymentMethod) => void;
}

export const PayPOModal: React.FC<PayPOModalProps> = ({ po, onClose, onSubmit }) => {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('QRIS');

  const remaining = po ? Math.max(0, Number(po.total) - Number(po.paidAmount)) : 0;

  useEffect(() => {
    if (po) {
      setAmount(String(remaining));
      setMethod('QRIS');
    }
  }, [po, remaining]);

  if (!po) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (num <= 0) return;
    onSubmit(po.id, num, method);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pay-po-modal-title"
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 border border-stone-200">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h3 id="pay-po-modal-title" className="font-bold text-stone-900 text-base">
            Pelunasan / Cicilan PO
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal pelunasan PO"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="p-3 bg-stone-50 rounded-xl text-xs space-y-1">
            <p className="font-bold text-stone-900">
              {String(po.id || '-')} — {typeof po.customer === 'string' ? po.customer : 'Pelanggan'}
            </p>
            <p className="text-rose-700 font-semibold tabular-nums">
              Sisa Tagihan: {formatRupiah(remaining)}
            </p>
          </div>

          <div>
            <label htmlFor="pay-po-amount" className="block text-xs font-semibold text-stone-600 mb-1">
              Nominal Bayar (Rp)
            </label>
            <input
              id="pay-po-amount"
              type="number"
              min="1"
              max={Math.max(1, remaining)}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-sm font-bold tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="pay-po-method" className="block text-xs font-semibold text-stone-600 mb-1">
              Metode Pembayaran
            </label>
            <select
              id="pay-po-method"
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-semibold text-stone-800"
            >
              <option value="QRIS">QRIS — Masuk Saldo GoPay</option>
            </select>
            <p className="text-[10px] text-stone-500 mt-1">
              Semua pelunasan &amp; cicilan PO masuk ke 1 kas Saldo GoPay via QRIS.
            </p>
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
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              Simpan Pembayaran
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
