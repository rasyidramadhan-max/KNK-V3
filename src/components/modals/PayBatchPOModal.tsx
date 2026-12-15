import React, { useEffect, useMemo, useState } from 'react';
import { Wallet, X } from 'lucide-react';
import type { PaymentMethod, PreOrder } from '../../types/erp';
import { safeText } from '../../utils/erpLogic';
import { formatRupiah } from '../../utils/format';

interface PayBatchPOModalProps {
  pos: PreOrder[];
  onClose: () => void;
  onSubmit: (poIds: string[], amount: number, method: PaymentMethod) => void;
}

export const PayBatchPOModal: React.FC<PayBatchPOModalProps> = ({
  pos,
  onClose,
  onSubmit,
}) => {
  const unpaidPOs = useMemo(
    () =>
      (Array.isArray(pos) ? pos : [])
        .filter((po) => po && po.status !== 'Dibatalkan')
        .map((po) => {
          const remaining = Math.max(0, (Number(po.total) || 0) - (Number(po.paidAmount) || 0));
          return { po, remaining };
        })
        .filter((entry) => entry.remaining > 0),
    [pos]
  );

  const totalRemaining = useMemo(
    () => unpaidPOs.reduce((sum, entry) => sum + entry.remaining, 0),
    [unpaidPOs]
  );

  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('QRIS');

  useEffect(() => {
    if (unpaidPOs.length > 0) {
      setAmount(String(totalRemaining));
      setMethod('QRIS');
    }
  }, [unpaidPOs.length, totalRemaining]);

  if (unpaidPOs.length === 0) return null;

  const numericAmount = Math.max(0, Number(amount) || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (numericAmount <= 0) return;
    onSubmit(
      unpaidPOs.map((entry) => entry.po.id),
      Math.min(numericAmount, totalRemaining),
      method
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pay-batch-po-modal-title"
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 border border-stone-200 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Wallet className="w-4 h-4 text-emerald-600 shrink-0" />
            <h3 id="pay-batch-po-modal-title" className="font-bold text-stone-900 text-base truncate">
              Bayar Gabungan ({unpaidPOs.length} PO)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal bayar gabungan"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 overflow-y-auto pr-0.5 flex-1">
          <div className="bg-stone-50 rounded-xl border border-stone-200/80 p-3 space-y-2 text-xs tabular-nums">
            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-0.5">
              {unpaidPOs.map(({ po, remaining }) => (
                <div
                  key={po.id}
                  className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-stone-100"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-stone-900 truncate">
                      {safeText(po.id, '-')} — {safeText(po.customer, 'Pelanggan')}
                    </p>
                    <p className="text-[10px] text-stone-500">
                      Ambil: {safeText(po.dueDate, '-')}
                    </p>
                  </div>
                  <span className="font-bold text-rose-700 shrink-0">
                    {formatRupiah(remaining)}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-stone-200 font-extrabold text-sm">
              <span className="text-stone-800">Total Sisa Gabungan</span>
              <span className="text-rose-700">{formatRupiah(totalRemaining)}</span>
            </div>
          </div>

          <div>
            <label
              htmlFor="pay-batch-po-amount"
              className="block text-xs font-semibold text-stone-600 mb-1"
            >
              Nominal Pembayaran Gabungan (Rp)
            </label>
            <input
              id="pay-batch-po-amount"
              type="number"
              min="1"
              max={Math.max(1, totalRemaining)}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-sm font-bold tabular-nums"
            />
            <p className="text-[10px] text-stone-500 mt-1 tabular-nums">
              Dialokasikan berurutan ke {unpaidPOs.length} PO terpilih dan dicatat sebagai 1 transaksi masuk GoPay.
            </p>
          </div>

          <div>
            <label
              htmlFor="pay-batch-po-method"
              className="block text-xs font-semibold text-stone-600 mb-1"
            >
              Metode Pembayaran
            </label>
            <select
              id="pay-batch-po-method"
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-semibold text-stone-800"
            >
              <option value="QRIS">QRIS — Masuk Saldo GoPay</option>
            </select>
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
              Lunasi Gabungan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
