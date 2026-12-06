import React, { useState } from 'react';
import { CheckCircle2, Flame, Pencil, Printer } from 'lucide-react';
import type { POStatus, PreOrder, ProductionBatch } from '../../types/erp';
import {
  getPOProductionProgress,
  safeText,
  sanitizeOrderItems,
} from '../../utils/erpLogic';
import { formatRupiah } from '../../utils/format';

interface PreOrderViewProps {
  preorders: PreOrder[];
  productions: ProductionBatch[];
  isMobileMode: boolean;
  onOpenNewPO: () => void;
  onEditPO: (po: PreOrder) => void;
  onUpdateStatus: (poId: string, status: POStatus) => void;
  onPrintPO: (po: PreOrder) => void;
  onBatchPrintPOs: (pos: PreOrder[]) => void;
  onOpenPayPO: (po: PreOrder) => void;
  onProducePO: (poId: string) => void;
}

const STATUS_OPTIONS: POStatus[] = [
  'Menunggu',
  'Diproses',
  'Siap Diambil',
  'Selesai',
  'Dibatalkan',
];

export const PreOrderView: React.FC<PreOrderViewProps> = ({
  preorders,
  productions,
  isMobileMode,
  onOpenNewPO,
  onEditPO,
  onUpdateStatus,
  onPrintPO,
  onBatchPrintPOs,
  onOpenPayPO,
  onProducePO,
}) => {
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const safePreorders = Array.isArray(preorders)
    ? preorders.filter((p): p is PreOrder => Boolean(p && typeof p === 'object'))
    : [];
  const safeProductions = Array.isArray(productions)
    ? productions.filter((b): b is ProductionBatch => Boolean(b && typeof b === 'object'))
    : [];

  const normalizedEntries = safePreorders.map((po, idx) => ({
    po,
    poId: safeText(po.id, `PO-${idx + 1}`) || `PO-${idx + 1}`,
  }));

  const searchLower = search.toLowerCase();
  const filteredEntries = normalizedEntries.filter(({ po }) => {
    const status = safeText(po.status, 'Menunggu') || 'Menunggu';
    const customer = safeText(po.customer, 'Pelanggan');
    const id = safeText(po.id, '');
    return (
      (statusFilter === 'all' || status === statusFilter) &&
      (customer.toLowerCase().includes(searchLower) ||
        id.toLowerCase().includes(searchLower))
    );
  });

  const filteredIds = filteredEntries.map((entry) => entry.poId);
  const selectedIdSet = new Set(selectedIds);
  const selectedPOs = normalizedEntries
    .filter((entry) => selectedIdSet.has(entry.poId))
    .map((entry) => entry.po);
  const selectedTotal = selectedPOs.reduce((sum, po) => sum + (Number(po.total) || 0), 0);
  const allFilteredSelected =
    filteredIds.length > 0 && filteredIds.every((id) => selectedIdSet.has(id));

  const toggleSelectPO = (poId: string) => {
    setSelectedIds((prev) =>
      prev.includes(poId) ? prev.filter((id) => id !== poId) : [...prev, poId]
    );
  };

  const handleToggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredIds);
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  return (
    <div className="space-y-3.5 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white p-3.5 sm:p-4 rounded-2xl border border-stone-200/80">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            aria-label="Filter status Pre-Order"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-medium shrink-0"
          >
            <option value="all">Semua</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            type="text"
            aria-label="Cari Pre-Order"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari pelanggan / ID PO..."
            className="flex-1 min-w-0 sm:w-56 px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs"
          />
        </div>
        <button
          type="button"
          onClick={onOpenNewPO}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 sm:py-2.5 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold transition whitespace-nowrap shrink-0"
        >
          + Buat Pre-Order Baru
        </button>
      </div>

      {filteredEntries.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white px-3.5 py-2.5 sm:px-4 rounded-2xl border border-stone-200/80">
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            <button
              type="button"
              onClick={handleToggleSelectAllFiltered}
              className="px-2.5 py-1.5 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-xs font-semibold text-stone-700 transition whitespace-nowrap shrink-0"
            >
              {allFilteredSelected
                ? 'Batalkan Semua'
                : `Pilih Semua (${filteredEntries.length})`}
            </button>
            <span className="text-xs text-stone-600 tabular-nums">
              {selectedPOs.length > 0 ? (
                <>
                  <strong className="text-stone-900">{selectedPOs.length} faktur dipilih</strong>
                  {' · Total '}
                  <strong className="text-stone-900">{formatRupiah(selectedTotal)}</strong>
                </>
              ) : (
                'Centang beberapa faktur untuk cetak barengan'
              )}
            </span>
          </div>

          {selectedPOs.length > 0 && (
            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-stone-600 hover:bg-stone-100 transition whitespace-nowrap shrink-0"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => onBatchPrintPOs(selectedPOs)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold transition whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>Cetak Terpilih ({selectedPOs.length})</span>
              </button>
            </div>
          )}
        </div>
      )}

      <div className={`grid gap-3 sm:gap-4 ${isMobileMode ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
        {filteredEntries.length === 0 ? (
          <div className="col-span-full py-10 text-center text-xs text-stone-400 bg-white rounded-2xl border border-stone-200">
            Tidak ada data Pre-Order.
          </div>
        ) : (
          filteredEntries.map(({ po, poId }, poIdx) => {
            const poCustomer = safeText(po.customer, 'Pelanggan') || 'Pelanggan';
            const poPhone = safeText(po.phone, '');
            const poDueDate = safeText(po.dueDate, '-') || '-';
            const poNote = safeText(po.note, '');
            const poStatus = safeText(po.status, 'Menunggu') || 'Menunggu';
            const poItems = sanitizeOrderItems(po.items);

            const remain = Math.max(0, (Number(po.total) || 0) - (Number(po.paidAmount) || 0));
            const isPaid = remain === 0;
            const isDone = poStatus === 'Selesai';
            const isCancelled = poStatus === 'Dibatalkan';
            const stockDeducted = Boolean(po.stockDeducted ?? isDone);
            const { producedByProduct } = getPOProductionProgress(po, safeProductions, safePreorders);
            const totalOrderedPcs = poItems.reduce((s, it) => s + Number(it.qty), 0);
            const totalProducedPcs = poItems.reduce(
              (s, it) => s + Math.min(Number(it.qty), producedByProduct[it.id] || 0),
              0
            );
            const hasKnownStatus = STATUS_OPTIONS.includes(poStatus as POStatus);
            const isSelected = selectedIdSet.has(poId);

            return (
              <div
                key={`${poId}-${poIdx}`}
                className={`bg-white rounded-2xl border p-3.5 sm:p-4 space-y-2.5 sm:space-y-3 transition ${
                  isSelected
                    ? 'border-bakery-500 ring-2 ring-bakery-500/15'
                    : 'border-stone-200/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectPO(poId)}
                          aria-label={`Pilih faktur ${poId}`}
                          className="w-4 h-4 rounded border-stone-300 text-bakery-600 focus:ring-bakery-500 cursor-pointer"
                        />
                        <span className="font-extrabold text-stone-900 text-sm">{poId}</span>
                      </label>
                      <span
                        className={`text-[11px] font-bold tabular-nums ${
                          isPaid ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        · {isPaid ? 'LUNAS' : `Sisa ${formatRupiah(remain)}`}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-stone-700 mt-0.5 truncate">
                      {poCustomer}
                      {poPhone ? ` · ${poPhone}` : ''}
                    </p>
                    <div className="flex items-center gap-2 flex-wrap mt-0.5">
                      <span className="text-[11px] text-bakery-700 font-semibold">
                        Ambil: {poDueDate}
                      </span>
                      {stockDeducted ? (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                          Stok Terpotong ✓
                        </span>
                      ) : (
                        !isCancelled && (
                          <span className="text-[10px] font-semibold text-stone-500 bg-stone-100 px-1.5 py-0.5 rounded-md tabular-nums">
                            Produksi: {totalProducedPcs}/{totalOrderedPcs} pcs
                          </span>
                        )
                      )}
                    </div>
                  </div>
                  <select
                    aria-label={`Ubah status ${poId}`}
                    value={poStatus}
                    onChange={(e) => onUpdateStatus(poId, e.target.value as POStatus)}
                    className="px-2.5 py-1.5 rounded-xl border border-stone-200 bg-stone-50 text-[11px] font-bold shrink-0"
                  >
                    {!hasKnownStatus && <option value={poStatus}>{poStatus}</option>}
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="bg-stone-50 rounded-xl p-2.5 space-y-1 text-xs tabular-nums">
                  {poItems.length === 0 ? (
                    <p className="text-[11px] text-stone-400">Belum ada rincian item.</p>
                  ) : (
                    poItems.map((it, idx) => (
                      <div key={`${it.id || 'item'}-${idx}`} className="flex justify-between">
                        <span>
                          {it.name} x{it.qty}
                        </span>
                        <span className="font-semibold">{formatRupiah(it.price * it.qty)}</span>
                      </div>
                    ))
                  )}
                  {Number(po.discount) > 0 && (
                    <div className="flex justify-between text-rose-600 pt-1 border-t border-stone-200/70">
                      <span>Diskon</span>
                      <span>-{formatRupiah(po.discount)}</span>
                    </div>
                  )}
                  {Number(po.shippingFee || 0) > 0 && (
                    <div className="flex justify-between text-stone-600 pt-1 border-t border-stone-200/70">
                      <span>Ongkir</span>
                      <span className="font-semibold">{formatRupiah(po.shippingFee || 0)}</span>
                    </div>
                  )}
                  {poNote && (
                    <p className="text-[11px] text-amber-800 pt-1 border-t border-stone-200">
                      Catatan: {poNote}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs font-extrabold text-stone-900 tabular-nums">
                    Total: {formatRupiah(po.total)}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onEditPO(po)}
                      aria-label={`Edit Pre-Order ${poId}`}
                      className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-semibold text-stone-700 inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    {(poStatus === 'Menunggu' || poStatus === 'Diproses') && (
                      <button
                        type="button"
                        onClick={() => onProducePO(poId)}
                        className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-semibold text-amber-900 inline-flex items-center gap-1"
                      >
                        <Flame className="w-3.5 h-3.5 text-bakery-600" />
                        <span>Produksi</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onPrintPO(po)}
                      className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-semibold text-stone-700 inline-flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Faktur</span>
                    </button>
                    {!isPaid && !isCancelled && (
                      <button
                        type="button"
                        onClick={() => onOpenPayPO(po)}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        Bayar
                      </button>
                    )}
                    {!isDone && !isCancelled && (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(poId, 'Selesai')}
                        title="Tandai PO Selesai & Potong Stok Produk"
                        className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Selesai</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

