import React, { useMemo, useState } from 'react';
import { Copy, Layers, MessageCircle, Printer, Receipt, Wallet } from 'lucide-react';
import type { BrandConfig, CustomerRecord, PreOrder } from '../../types/erp';
import {
  buildPOWhatsAppMessage,
  buildWhatsAppUrl,
  resolveCustomerPhone,
} from '../../utils/crmLogic';
import {
  groupOrderItemsByPack,
  normalizePOPayments,
  normalizeProductionGroup,
  safeText,
  summarizeSettlementByKloter,
} from '../../utils/erpLogic';
import { formatDate, formatRupiah } from '../../utils/format';

interface SettlementViewProps {
  preorders: PreOrder[];
  brand: BrandConfig;
  customers?: CustomerRecord[];
  isMobileMode: boolean;
  onOpenPayPO: (po: PreOrder) => void;
  onOpenPayBatchPOs: (pos: PreOrder[]) => void;
  onPrintPO: (po: PreOrder) => void;
  onCombinedPrintPOs: (pos: PreOrder[]) => void;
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
  onOpenPayBatchPOs,
  onPrintPO,
  onCombinedPrintPOs,
  onNotify,
}) => {
  const [selectedKloterKey, setSelectedKloterKey] = useState<string>('all');
  const [showSettled, setShowSettled] = useState(false);
  const [selectedPoIds, setSelectedPoIds] = useState<string[]>([]);

  const safePreorders = useMemo(
    () =>
      Array.isArray(preorders)
        ? preorders.filter((p): p is PreOrder => Boolean(p && typeof p === 'object'))
        : [],
    [preorders]
  );

  const active = useMemo(
    () => safePreorders.filter((p) => p.status !== 'Dibatalkan'),
    [safePreorders]
  );
  const unpaid = useMemo(
    () => active.filter((p) => (Number(p.total) || 0) - (Number(p.paidAmount) || 0) > 0),
    [active]
  );
  const totalRemaining = useMemo(
    () =>
      unpaid.reduce(
        (sum, p) => sum + Math.max(0, (Number(p.total) || 0) - (Number(p.paidAmount) || 0)),
        0
      ),
    [unpaid]
  );
  const totalPaid = useMemo(
    () => active.reduce((sum, p) => sum + (Number(p.paidAmount) || 0), 0),
    [active]
  );

  const kloterGroups = useMemo(() => summarizeSettlementByKloter(safePreorders), [safePreorders]);

  const filterTabGroups = useMemo(
    () => (showSettled ? kloterGroups : kloterGroups.filter((g) => g.unpaidPOCount > 0)),
    [kloterGroups, showSettled]
  );

  const effectiveKloterKey = useMemo(() => {
    if (selectedKloterKey === 'all') return 'all';
    const exists = filterTabGroups.some((g) => g.groupKey === selectedKloterKey);
    return exists ? selectedKloterKey : 'all';
  }, [filterTabGroups, selectedKloterKey]);

  const visibleGroups = useMemo(() => {
    const base =
      effectiveKloterKey === 'all'
        ? filterTabGroups
        : filterTabGroups.filter((g) => g.groupKey === effectiveKloterKey);
    return base.filter((g) => (showSettled ? g.allPOs.length > 0 : g.unpaidPOs.length > 0));
  }, [effectiveKloterKey, filterTabGroups, showSettled]);

  const selectedGroupMeta = useMemo(
    () => kloterGroups.find((g) => g.groupKey === effectiveKloterKey) || null,
    [effectiveKloterKey, kloterGroups]
  );

  const allPayments = useMemo(() => {
    const list = safePreorders
      .flatMap((po) => {
        const cleanGroup = normalizeProductionGroup(po.productionGroup);
        const groupKey = cleanGroup ? cleanGroup.toLowerCase() : '__ungrouped__';
        const groupLabel = cleanGroup || 'Tanpa Kloter';
        return normalizePOPayments(po.payments, po.orderDate).map((pay) => ({
          ...pay,
          poId: safeText(po.id, '-'),
          customer: safeText(po.customer, 'Pelanggan'),
          groupKey,
          groupLabel,
        }));
      })
      .sort((a, b) => safeTimeMs(b.date) - safeTimeMs(a.date));

    if (effectiveKloterKey === 'all') return list;
    return list.filter((item) => item.groupKey === effectiveKloterKey);
  }, [effectiveKloterKey, safePreorders]);

  const visiblePOs = useMemo(
    () =>
      visibleGroups.flatMap((g) => (showSettled ? g.allPOs : g.unpaidPOs)),
    [visibleGroups, showSettled]
  );

  const selectedIdSet = useMemo(() => new Set(selectedPoIds), [selectedPoIds]);
  const selectedPOs = useMemo(
    () => active.filter((po) => selectedIdSet.has(po.id)),
    [active, selectedIdSet]
  );
  const selectedUnpaidPOs = useMemo(
    () =>
      selectedPOs.filter(
        (po) => (Number(po.total) || 0) - (Number(po.paidAmount) || 0) > 0
      ),
    [selectedPOs]
  );
  const selectedRemainingTotal = useMemo(
    () =>
      selectedUnpaidPOs.reduce(
        (sum, po) => sum + Math.max(0, (Number(po.total) || 0) - (Number(po.paidAmount) || 0)),
        0
      ),
    [selectedUnpaidPOs]
  );
  const visibleUnpaidIds = useMemo(
    () =>
      visiblePOs
        .filter((po) => (Number(po.total) || 0) - (Number(po.paidAmount) || 0) > 0)
        .map((po) => po.id),
    [visiblePOs]
  );
  const allVisibleUnpaidSelected =
    visibleUnpaidIds.length > 0 && visibleUnpaidIds.every((id) => selectedIdSet.has(id));

  const toggleSelectPO = (poId: string) => {
    setSelectedPoIds((prev) =>
      prev.includes(poId) ? prev.filter((id) => id !== poId) : [...prev, poId]
    );
  };

  const handleToggleSelectAllUnpaid = () => {
    if (allVisibleUnpaidSelected) {
      const visibleSet = new Set(visibleUnpaidIds);
      setSelectedPoIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedPoIds((prev) => Array.from(new Set([...prev, ...visibleUnpaidIds])));
    }
  };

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

      {/* Tagihan Pre-Order Dikelompokkan per Kloter */}
      <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-stone-100 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
                Pelunasan Pre-Order per Kloter
              </h3>
              <p className="text-[11px] text-stone-500 tabular-nums">
                {kloterGroups.filter((g) => g.unpaidPOCount > 0).length} kloter masih memiliki
                tagihan · {kloterGroups.length} total kloter aktif
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSettled((prev) => !prev)}
              className={`px-3 py-1.5 rounded-xl border text-[11px] font-semibold whitespace-nowrap shrink-0 transition ${
                showSettled
                  ? 'bg-stone-900 border-stone-900 text-white'
                  : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
              }`}
            >
              {showSettled ? 'Menampilkan Semua Status' : 'Tampilkan PO Lunas'}
            </button>
          </div>

          {/* Kloter Filter Tabs */}
          {filterTabGroups.length > 0 && (
            <div
              role="tablist"
              aria-label="Filter kloter pelunasan"
              className="flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={effectiveKloterKey === 'all'}
                onClick={() => setSelectedKloterKey('all')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition whitespace-nowrap tabular-nums ${
                  effectiveKloterKey === 'all'
                    ? 'bg-bakery-600 text-white'
                    : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                }`}
              >
                Semua Kloter ({showSettled ? active.length : unpaid.length} PO)
              </button>
              {filterTabGroups.map((g) => {
                const isActive = effectiveKloterKey === g.groupKey;
                return (
                  <button
                    key={g.groupKey}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setSelectedKloterKey(g.groupKey)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition whitespace-nowrap tabular-nums inline-flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-bakery-600 text-white'
                        : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                    }`}
                  >
                    <Layers className="w-3 h-3 opacity-80" />
                    <span>
                      {g.label}
                      {g.remainingAmount > 0
                        ? ` · ${g.unpaidPOCount} PO · Sisa ${formatRupiah(g.remainingAmount)}`
                        : ` · Lunas (${g.totalPOCount} PO)`}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Batch Combined Payment & Invoice Bar */}
          {(visibleUnpaidIds.length >= 2 || selectedPOs.length > 0) && (
            <div className="pt-2 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                {visibleUnpaidIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleSelectAllUnpaid}
                    className="px-2.5 py-1.5 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-[11px] font-semibold text-stone-700 transition whitespace-nowrap"
                  >
                    {allVisibleUnpaidSelected
                      ? 'Batalkan Pilihan'
                      : `Pilih Semua Tagihan (${visibleUnpaidIds.length})`}
                  </button>
                )}
                <span className="text-[11px] text-stone-600 tabular-nums">
                  {selectedPOs.length > 0 ? (
                    <>
                      <strong className="text-stone-900">{selectedPOs.length} PO dipilih</strong>
                      {selectedRemainingTotal > 0 && (
                        <>
                          {' · Sisa Gabungan '}
                          <strong className="text-rose-700">
                            {formatRupiah(selectedRemainingTotal)}
                          </strong>
                        </>
                      )}
                    </>
                  ) : (
                    'Centang 2+ PO untuk bayar bersamaan atau buat 1 faktur & WA gabungan'
                  )}
                </span>
              </div>

              {selectedPOs.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedPoIds([])}
                    className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-stone-600 hover:bg-stone-100"
                  >
                    Batal
                  </button>
                  {selectedPOs.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => onCombinedPrintPOs(selectedPOs)}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Faktur &amp; WA Gabungan</span>
                    </button>
                  )}
                  {selectedUnpaidPOs.length >= 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        selectedUnpaidPOs.length === 1
                          ? onOpenPayPO(selectedUnpaidPOs[0])
                          : onOpenPayBatchPOs(selectedUnpaidPOs)
                      }
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>
                        {selectedUnpaidPOs.length >= 2
                          ? `Bayar Gabungan (${selectedUnpaidPOs.length} PO)`
                          : 'Bayar Terpilih'}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {visibleGroups.length === 0 ? (
          <div className="py-8 px-4 text-center space-y-1.5">
            <p className="text-xs text-emerald-700 font-semibold">
              {selectedGroupMeta
                ? `Semua Pre-Order di kloter ${selectedGroupMeta.label} sudah lunas!`
                : 'Semua Pre-Order sudah lunas!'}
            </p>
            {kloterGroups.length > 0 && !showSettled && (
              <button
                type="button"
                onClick={() => setShowSettled(true)}
                className="text-[11px] font-semibold text-bakery-700 hover:underline"
              >
                Lihat daftar PO yang sudah lunas per kloter
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-stone-200/80">
            {visibleGroups.map((group) => {
              const rowsToShow = showSettled ? group.allPOs : group.unpaidPOs;
              return (
                <section key={group.groupKey} aria-label={`Kloter ${group.label}`}>
                  {/* Header Ringkasan Kloter */}
                  <div className="px-4 sm:px-5 py-2.5 bg-stone-50/90 border-b border-stone-200/70 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-extrabold text-stone-900 inline-flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-bakery-600" />
                        <span>{group.label}</span>
                      </span>
                      {group.scheduleDateLabel && (
                        <>
                          <span aria-hidden="true" className="text-stone-400">
                            ·
                          </span>
                          <span className="font-semibold text-bakery-700">
                            {group.scheduleDateLabel}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true" className="text-stone-400">
                        ·
                      </span>
                      <span className="text-[11px] font-semibold text-stone-600">
                        {group.paidPOCount}/{group.totalPOCount} PO lunas
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]">
                      <span className="text-stone-500">
                        Total Kloter{' '}
                        <strong className="text-stone-800">{formatRupiah(group.totalAmount)}</strong>
                      </span>
                      <span className="text-emerald-700 font-semibold">
                        Masuk {formatRupiah(group.paidAmount)}
                      </span>
                      <span
                        className={`font-extrabold ${
                          group.remainingAmount > 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {group.remainingAmount > 0
                          ? `Sisa Kloter ${formatRupiah(group.remainingAmount)}`
                          : 'Kloter Lunas'}
                      </span>
                    </div>
                  </div>

                  {/* Mobile Cards */}
                  <div
                    className={`${
                      isMobileMode ? 'divide-y divide-stone-100' : 'divide-y divide-stone-100 md:hidden'
                    }`}
                  >
                    {rowsToShow.map((po) => {
                      const rem = Math.max(0, Number(po.total) - Number(po.paidAmount));
                      const isPOFullyPaid = rem === 0;
                      const phone = resolveCustomerPhone(customers, po.phone, po.customer);
                      const waMsg = buildPOWhatsAppMessage(
                        po,
                        brand,
                        isPOFullyPaid ? 'receipt' : 'bill'
                      );
                      const waUrl = phone ? buildWhatsAppUrl(phone, waMsg) : '';
                      const isChecked = selectedIdSet.has(po.id);
                      const packSections = groupOrderItemsByPack(po.items || []);
                      const hasSplitPack = packSections.some((s) => s.hasPack);
                      return (
                        <div
                          key={po.id}
                          className={`p-3.5 space-y-2 tabular-nums ${
                            isChecked ? 'bg-amber-50/40' : ''
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectPO(po.id)}
                                aria-label={`Pilih ${po.id} untuk pembayaran gabungan`}
                                className="w-4 h-4 mt-0.5 rounded border-stone-300 text-bakery-600 focus:ring-bakery-500 shrink-0 cursor-pointer"
                              />
                              <div className="min-w-0">
                                <p className="font-bold text-xs text-stone-900">
                                  {po.id} — {po.customer}
                                </p>
                                <p className="text-[10px] text-stone-500">
                                  Ambil: {po.dueDate} · {po.status}
                                  {hasSplitPack ? ` · ${packSections.length} packaging` : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 sm:justify-end shrink-0">
                              {waUrl ? (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Tagih WhatsApp ${po.id}`}
                                  className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>{isPOFullyPaid ? 'Kirim WA' : 'Tagih WA'}</span>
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
                                        .catch(() =>
                                          onNotify?.('Gagal menyalin teks tagihan.', 'error')
                                        );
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
                              {!isPOFullyPaid && (
                                <button
                                  type="button"
                                  onClick={() => onOpenPayPO(po)}
                                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                                >
                                  Bayar
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-[11px] bg-stone-50 rounded-xl px-3 py-1.5">
                            <span className="text-stone-500">Total {formatRupiah(po.total)}</span>
                            <span className="text-emerald-700 font-semibold">
                              DP {formatRupiah(po.paidAmount)}
                            </span>
                            <span
                              className={`font-extrabold ${
                                isPOFullyPaid ? 'text-emerald-700' : 'text-rose-600'
                              }`}
                            >
                              {isPOFullyPaid ? 'LUNAS' : `Sisa ${formatRupiah(rem)}`}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table */}
                  <div className={`${isMobileMode ? 'hidden' : 'hidden md:block'} overflow-x-auto`}>
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-white text-[11px] text-stone-500 border-b border-stone-100">
                          <th className="py-2.5 px-4 font-semibold">PO & Pelanggan</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Total</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Terbayar</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Sisa Tagihan</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 tabular-nums">
                        {rowsToShow.map((po) => {
                          const rem = Math.max(0, Number(po.total) - Number(po.paidAmount));
                          const isPOFullyPaid = rem === 0;
                          const phone = resolveCustomerPhone(customers, po.phone, po.customer);
                          const waMsg = buildPOWhatsAppMessage(
                            po,
                            brand,
                            isPOFullyPaid ? 'receipt' : 'bill'
                          );
                          const waUrl = phone ? buildWhatsAppUrl(phone, waMsg) : '';
                          const isChecked = selectedIdSet.has(po.id);
                          const packSections = groupOrderItemsByPack(po.items || []);
                          const hasSplitPack = packSections.some((s) => s.hasPack);
                          return (
                            <tr
                              key={po.id}
                              className={isChecked ? 'bg-amber-50/40' : 'hover:bg-stone-50/80'}
                            >
                              <td className="py-3 px-4">
                                <label className="flex items-start gap-2.5 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => toggleSelectPO(po.id)}
                                    aria-label={`Pilih ${po.id} untuk pembayaran gabungan`}
                                    className="w-4 h-4 mt-0.5 rounded border-stone-300 text-bakery-600 focus:ring-bakery-500 shrink-0 cursor-pointer"
                                  />
                                  <div>
                                    <p className="font-bold text-xs text-stone-900">
                                      {po.id} — {po.customer}
                                    </p>
                                    <p className="text-[11px] text-stone-500">
                                      Ambil: {po.dueDate} · {po.status}
                                      {hasSplitPack ? ` · ${packSections.length} packaging` : ''}
                                    </p>
                                  </div>
                                </label>
                              </td>
                              <td className="py-3 px-4 text-right text-xs font-semibold">
                                {formatRupiah(po.total)}
                              </td>
                              <td className="py-3 px-4 text-right text-xs text-emerald-700 font-semibold">
                                {formatRupiah(po.paidAmount)}
                              </td>
                              <td
                                className={`py-3 px-4 text-right text-xs font-extrabold ${
                                  isPOFullyPaid ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {isPOFullyPaid ? 'LUNAS' : formatRupiah(rem)}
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
                                    <span>{isPOFullyPaid ? 'Kirim WA' : 'Tagih WA'}</span>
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
                                          .catch(() =>
                                            onNotify?.('Gagal menyalin teks tagihan.', 'error')
                                          );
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
                                {!isPOFullyPaid && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenPayPO(po)}
                                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                                  >
                                    Lunasi / Bayar
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* Riwayat Pembayaran PO */}
      <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-stone-100 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
            Riwayat Pembayaran & Pelunasan PO
            {selectedGroupMeta ? ` — ${selectedGroupMeta.label}` : ''}
          </h3>
          {selectedGroupMeta && (
            <button
              type="button"
              onClick={() => setSelectedKloterKey('all')}
              className="text-[11px] font-semibold text-bakery-700 hover:underline"
            >
              Tampilkan Semua Kloter
            </button>
          )}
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
                      {p.groupLabel} · {p.type} ({p.method}) · {formatDate(p.date)}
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
                <th className="py-3 px-4 font-semibold">Kloter</th>
                <th className="py-3 px-4 font-semibold">Jenis & Metode</th>
                <th className="py-3 px-4 font-semibold text-right">Nominal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {allPayments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-xs text-stone-400">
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
                      <td className="py-3 px-4 text-xs font-semibold text-amber-800 whitespace-nowrap">
                        {p.groupLabel}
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
