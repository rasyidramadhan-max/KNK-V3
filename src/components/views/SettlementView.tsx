import React from 'react';
import { Copy, MessageCircle, Printer } from 'lucide-react';
import type { BrandConfig, CustomerRecord, PreOrder } from '../../types/erp';
import {
  buildPOWhatsAppMessage,
  buildWhatsAppUrl,
  resolveCustomerPhone,
} from '../../utils/crmLogic';
import { normalizePOPayments } from '../../utils/erpLogic';
import { formatDate, formatRupiah } from '../../utils/format';

interface SettlementViewProps {
  preorders: PreOrder[];
  brand: BrandConfig;
  customers?: CustomerRecord[];
  isMobileMode: boolean;
  onOpenPayPO: (po: PreOrder) => void;
  onPrintPO: (po: PreOrder) => void;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info') => void;
}

function safeTimeMs(dateStr: string): number {
  const ms = new Date(dateStr).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export const SettlementView: React.FC<SettlementViewProps> = ({
  preorders,
  brand,
  customers = [],
  isMobileMode,
  onOpenPayPO,
  onPrintPO,
  onNotify,
}) => {
  const safePreorders = Array.isArray(preorders) ? preorders.filter((p): p is PreOrder => Boolean(p && typeof p === 'object')) : [];
  const active = safePreorders.filter((p) => p.status !== 'Dibatalkan');
  const unpaid = active.filter((p) => (Number(p.total) || 0) - (Number(p.paidAmount) || 0) > 0);
  const totalRemaining = unpaid.reduce(
    (sum, p) => sum + Math.max(0, (Number(p.total) || 0) - (Number(p.paidAmount) || 0)),
    0
  );
  const totalPaid = active.reduce((sum, p) => sum + (Number(p.paidAmount) || 0), 0);

  const allPayments = safePreorders
    .flatMap((po) =>
      normalizePOPayments(po.payments, po.orderDate).map((pay) => ({
        ...pay,
        poId: String(po.id || '-'),
        customer: String(po.customer || 'Pelanggan'),
      }))
    )
    .sort((a, b) => safeTimeMs(b.date) - safeTimeMs(a.date));

  return (
    <div className="space-y-3.5 sm:space-y-5">
      <div
        className={`grid gap-2.5 sm:gap-3.5 ${
          isMobileMode ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-3'
        }`}
      >
        <div className="bg-rose-50 rounded-2xl p-3 sm:p-4 border border-rose-200">
          <p className="text-[11px] sm:text-xs font-semibold text-rose-800">Total Sisa Piutang PO</p>
          <p className="text-base sm:text-xl font-extrabold text-rose-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(totalRemaining)}
          </p>
        </div>
        <div className="bg-amber-50 rounded-2xl p-3 sm:p-4 border border-amber-200">
          <p className="text-[11px] sm:text-xs font-semibold text-amber-800">Tagihan Belum Lunas</p>
          <p className="text-base sm:text-xl font-extrabold text-amber-900 mt-0.5 sm:mt-1 tabular-nums">
            {unpaid.length} PO
          </p>
        </div>
        <div className="bg-emerald-50 rounded-2xl p-3 sm:p-4 border border-emerald-200 col-span-2 lg:col-span-1">
          <p className="text-[11px] sm:text-xs font-semibold text-emerald-800">Total Uang PO Masuk</p>
          <p className="text-base sm:text-xl font-extrabold text-emerald-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(totalPaid)}
          </p>
        </div>
      </div>

      {/* Tagihan Belum Lunas */}
      <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-stone-100">
          <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
            Tagihan Pre-Order Belum Lunas
          </h3>
        </div>

        {/* Mobile Cards */}
        <div className={`${isMobileMode ? 'divide-y divide-stone-100' : 'divide-y divide-stone-100 md:hidden'}`}>
          {unpaid.length === 0 ? (
            <p className="py-6 text-center text-xs text-emerald-700 font-semibold">
              Semua Pre-Order sudah lunas!
            </p>
          ) : (
            unpaid.map((po) => {
              const rem = Number(po.total) - Number(po.paidAmount);
              const phone = resolveCustomerPhone(customers, po.phone, po.customer);
              const waMsg = buildPOWhatsAppMessage(po, brand, 'bill');
              const waUrl = phone ? buildWhatsAppUrl(phone, waMsg) : '';
              return (
                <div key={po.id} className="p-3.5 space-y-2 tabular-nums">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-xs text-stone-900 truncate">
                        {po.id} — {po.customer}
                      </p>
                      <p className="text-[10px] text-stone-400">
                        Ambil: {po.dueDate} · {po.status}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                      {waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Tagih WhatsApp ${po.id}`}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>Tagih WA</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (navigator.clipboard?.writeText) {
                              void navigator.clipboard
                                .writeText(waMsg)
                                .then(() =>
                                  onNotify?.(
                                    `Teks tagihan ${po.id} disalin (No. WA belum terdata).`,
                                    'info'
                                  )
                                )
                                .catch(() => onNotify?.('Gagal menyalin teks tagihan.', 'error'));
                            }
                          }}
                          className="px-2 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Salin</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onPrintPO(po)}
                        aria-label={`Cetak faktur ${po.id}`}
                        className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Printer className="w-3 h-3" />
                        <span>Faktur</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPayPO(po)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                      >
                        Bayar
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] bg-stone-50 rounded-xl px-3 py-1.5">
                    <span className="text-stone-500">Total {formatRupiah(po.total)}</span>
                    <span className="text-emerald-700 font-semibold">
                      DP {formatRupiah(po.paidAmount)}
                    </span>
                    <span className="text-rose-600 font-extrabold">
                      Sisa {formatRupiah(rem)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className={`${isMobileMode ? 'hidden' : 'hidden md:block'} overflow-x-auto`}>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 text-[11px] text-stone-500 border-b border-stone-200">
                <th className="py-3 px-4 font-semibold">PO & Pelanggan</th>
                <th className="py-3 px-4 font-semibold text-right">Total</th>
                <th className="py-3 px-4 font-semibold text-right">Terbayar</th>
                <th className="py-3 px-4 font-semibold text-right">Sisa Tagihan</th>
                <th className="py-3 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {unpaid.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-emerald-700 font-semibold">
                    Semua Pre-Order sudah lunas!
                  </td>
                </tr>
              ) : (
                unpaid.map((po) => {
                  const rem = Number(po.total) - Number(po.paidAmount);
                  const phone = resolveCustomerPhone(customers, po.phone, po.customer);
                  const waMsg = buildPOWhatsAppMessage(po, brand, 'bill');
                  const waUrl = phone ? buildWhatsAppUrl(phone, waMsg) : '';
                  return (
                    <tr key={po.id} className="hover:bg-stone-50">
                      <td className="py-3 px-4">
                        <p className="font-bold text-xs text-stone-900">
                          {po.id} — {po.customer}
                        </p>
                        <p className="text-[11px] text-stone-400">
                          Ambil: {po.dueDate} · {po.status}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-semibold">
                        {formatRupiah(po.total)}
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-emerald-700 font-semibold">
                        {formatRupiah(po.paidAmount)}
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-rose-600 font-extrabold">
                        {formatRupiah(rem)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        {waUrl ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Tagih WhatsApp ${po.id}`}
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Tagih WA</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (navigator.clipboard?.writeText) {
                                void navigator.clipboard
                                  .writeText(waMsg)
                                  .then(() =>
                                    onNotify?.(
                                      `Teks tagihan ${po.id} disalin (No. WA belum terdata).`,
                                      'info'
                                    )
                                  )
                                  .catch(() => onNotify?.('Gagal menyalin teks tagihan.', 'error'));
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin WA</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onPrintPO(po)}
                          className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Faktur</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPayPO(po)}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                        >
                          Lunasi / Bayar
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Riwayat Pembayaran PO */}
      <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-stone-100">
          <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
            Riwayat Pembayaran & Pelunasan PO
          </h3>
        </div>

        {/* Mobile Cards */}
        <div className={`${isMobileMode ? 'divide-y divide-stone-100' : 'divide-y divide-stone-100 md:hidden'}`}>
          {allPayments.length === 0 ? (
            <p className="py-6 text-center text-xs text-stone-400">
              Belum ada riwayat pembayaran PO.
            </p>
          ) : (
            allPayments.map((p, idx) => {
              const isNegative = Number(p.amount) < 0;
              return (
                <div
                  key={`${p.poId}-${p.date}-${idx}`}
                  className="px-4 py-2.5 flex items-center justify-between gap-2.5 tabular-nums"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-stone-900 truncate">
                      {p.poId} — {p.customer}
                    </p>
                    <p className="text-[10px] text-stone-500">
                      {p.type} ({p.method}) · {formatDate(p.date)}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-extrabold shrink-0 ${
                      isNegative ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {isNegative
                      ? `-${formatRupiah(Math.abs(Number(p.amount)))}`
                      : `+${formatRupiah(p.amount)}`}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className={`${isMobileMode ? 'hidden' : 'hidden md:block'} overflow-x-auto`}>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 text-[11px] text-stone-500 border-b border-stone-200">
                <th className="py-3 px-4 font-semibold">Waktu</th>
                <th className="py-3 px-4 font-semibold">ID PO & Pelanggan</th>
                <th className="py-3 px-4 font-semibold">Jenis & Metode</th>
                <th className="py-3 px-4 font-semibold text-right">Nominal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {allPayments.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-xs text-stone-400">
                    Belum ada riwayat pembayaran PO.
                  </td>
                </tr>
              ) : (
                allPayments.map((p, idx) => {
                  const isNegative = Number(p.amount) < 0;
                  return (
                    <tr key={`${p.poId}-${p.date}-${idx}`} className="hover:bg-stone-50">
                      <td className="py-3 px-4 text-[11px] text-stone-500 whitespace-nowrap">
                        {formatDate(p.date)}
                      </td>
                      <td className="py-3 px-4 text-xs font-bold text-stone-900">
                        {p.poId} — {p.customer}
                      </td>
                      <td className="py-3 px-4 text-xs text-stone-600">
                        {p.type} ({p.method})
                      </td>
                      <td
                        className={`py-3 px-4 text-right text-xs font-extrabold ${
                          isNegative ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {isNegative
                          ? `-${formatRupiah(Math.abs(Number(p.amount)))}`
                          : `+${formatRupiah(p.amount)}`}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
