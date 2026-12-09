import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Layers,
  MessageCircle,
  Pencil,
  Printer,
  X,
} from 'lucide-react';
import type { BrandConfig, CustomerRecord, POStatus, PreOrder, ProductionBatch } from '../../types/erp';
import {
  buildPOWhatsAppMessage,
  buildWhatsAppUrl,
  resolveCustomerPhone,
} from '../../utils/crmLogic';
import {
  extractProductionGroupNames,
  getPOProductionProgress,
  normalizeProductionGroup,
  safeText,
  sanitizeOrderItems,
} from '../../utils/erpLogic';
import { formatRupiah } from '../../utils/format';

interface PreOrderViewProps {
  preorders: PreOrder[];
  productions: ProductionBatch[];
  brand: BrandConfig;
  customers?: CustomerRecord[];
  isMobileMode: boolean;
  onOpenNewPO: () => void;
  onEditPO: (po: PreOrder) => void;
  onUpdateStatus: (poId: string, status: POStatus) => void;
  onAssignGroup: (poIds: string[], groupName: string) => void;
  onPrintPO: (po: PreOrder) => void;
  onBatchPrintPOs: (pos: PreOrder[]) => void;
  onOpenPayPO: (po: PreOrder) => void;
  onProducePO: (poId: string) => void;
  onProducePOs: (poIds: string[]) => void;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info') => void;
}

const STATUS_OPTIONS: POStatus[] = [
  'Menunggu',
  'Diproses',
  'Siap Diambil',
  'Selesai',
  'Dibatalkan',
];

const UNGROUPED_FILTER = '__ungrouped__';

export const PreOrderView: React.FC<PreOrderViewProps> = ({
  preorders,
  productions,
  brand,
  customers = [],
  isMobileMode,
  onOpenNewPO,
  onEditPO,
  onUpdateStatus,
  onAssignGroup,
  onPrintPO,
  onBatchPrintPOs,
  onOpenPayPO,
  onProducePO,
  onProducePOs,
  onNotify,
}) => {
  const [statusFilter, setStatusFilter] = useState('all');
  const [groupFilter, setGroupFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchGroupInput, setBatchGroupInput] = useState('');
  const [editingGroupPoId, setEditingGroupPoId] = useState<string | null>(null);
  const [inlineGroupInput, setInlineGroupInput] = useState('');

  const safePreorders = useMemo(
    () =>
      Array.isArray(preorders)
        ? preorders.filter((p): p is PreOrder => Boolean(p && typeof p === 'object'))
        : [],
    [preorders]
  );
  const safeProductions = useMemo(
    () =>
      Array.isArray(productions)
        ? productions.filter((b): b is ProductionBatch => Boolean(b && typeof b === 'object'))
        : [],
    [productions]
  );

  const availableGroups = useMemo(
    () => extractProductionGroupNames(safePreorders),
    [safePreorders]
  );

  const groupPresets = useMemo(() => {
    const merged = [...availableGroups];
    for (const preset of ['Kloter Pagi', 'Kloter Siang', 'Kloter Sore']) {
      if (!merged.some((g) => g.toLowerCase() === preset.toLowerCase())) {
        merged.push(preset);
      }
    }
    return merged;
  }, [availableGroups]);

  const normalizedEntries = safePreorders.map((po, idx) => ({
    po,
    poId: safeText(po.id, `PO-${idx + 1}`) || `PO-${idx + 1}`,
    groupName: normalizeProductionGroup(po.productionGroup),
  }));

  const searchLower = search.toLowerCase();
  const filteredEntries = normalizedEntries.filter(({ po, groupName }) => {
    const status = safeText(po.status, 'Menunggu') || 'Menunggu';
    const customer = safeText(po.customer, 'Pelanggan');
    const id = safeText(po.id, '');
    const matchesStatus = statusFilter === 'all' || status === statusFilter;
    const matchesGroup =
      groupFilter === 'all'
        ? true
        : groupFilter === UNGROUPED_FILTER
          ? !groupName
          : groupName.toLowerCase() === groupFilter.toLowerCase();
    const matchesSearch =
      customer.toLowerCase().includes(searchLower) ||
      id.toLowerCase().includes(searchLower) ||
      groupName.toLowerCase().includes(searchLower);
    return matchesStatus && matchesGroup && matchesSearch;
  });

  const filteredIds = filteredEntries.map((entry) => entry.poId);
  const selectedIdSet = new Set(selectedIds);
  const selectedPOs = normalizedEntries
    .filter((entry) => selectedIdSet.has(entry.poId))
    .map((entry) => entry.po);
  const selectedActivePoIds = selectedPOs
    .filter((po) => ['Menunggu', 'Diproses'].includes(safeText(po.status, 'Menunggu')))
    .map((po) => safeText(po.id, ''))
    .filter(Boolean);
  const selectedTotal = selectedPOs.reduce((sum, po) => sum + (Number(po.total) || 0), 0);
  const allFilteredSelected =
    filteredIds.length > 0 && filteredIds.every((id) => selectedIdSet.has(id));

  const selectedGroupFilterActivePOIds = useMemo(() => {
    if (groupFilter === 'all' || groupFilter === UNGROUPED_FILTER) return [];
    return normalizedEntries
      .filter(
        ({ po, groupName }) =>
          groupName.toLowerCase() === groupFilter.toLowerCase() &&
          ['Menunggu', 'Diproses'].includes(safeText(po.status, 'Menunggu'))
      )
      .map((entry) => entry.poId);
  }, [groupFilter, normalizedEntries]);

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

  const handleApplyBatchGroup = (targetGroup?: string) => {
    const clean = normalizeProductionGroup(targetGroup ?? batchGroupInput);
    if (!clean) {
      onNotify?.('Isi nama kloter / grup produksi terlebih dahulu.', 'error');
      return;
    }
    onAssignGroup(
      selectedPOs.map((po) => safeText(po.id, '')).filter(Boolean),
      clean
    );
    setBatchGroupInput('');
  };

  const startInlineGroupEdit = (poId: string, currentGroup: string) => {
    setEditingGroupPoId(poId);
    setInlineGroupInput(currentGroup);
  };

  const commitInlineGroupEdit = (poId: string, overrideValue?: string) => {
    const nextGroup = normalizeProductionGroup(overrideValue ?? inlineGroupInput);
    onAssignGroup([poId], nextGroup);
    setEditingGroupPoId(null);
    setInlineGroupInput('');
  };

  return (
    <div className="space-y-3.5 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white p-3.5 sm:p-4 rounded-2xl border border-stone-200/80">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            aria-label="Filter status Pre-Order"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-medium shrink-0"
          >
            <option value="all">Semua Status</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter kloter produksi Pre-Order"
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-medium shrink-0"
          >
            <option value="all">Semua Kloter</option>
            <option value={UNGROUPED_FILTER}>Belum Dikelompokkan</option>
            {availableGroups.map((g) => (
              <option key={g} value={g}>
                Kloter: {g}
              </option>
            ))}
          </select>
          <input
            type="text"
            aria-label="Cari Pre-Order"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari pelanggan / ID PO / kloter..."
            className="flex-1 min-w-[140px] sm:w-52 px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs"
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {selectedGroupFilterActivePOIds.length > 0 && (
            <button
              type="button"
              onClick={() => onProducePOs(selectedGroupFilterActivePOIds)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold transition whitespace-nowrap shrink-0"
            >
              <Flame className="w-3.5 h-3.5 text-bakery-600 shrink-0" />
              <span>Produksi Kloter ({selectedGroupFilterActivePOIds.length} PO)</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenNewPO}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 sm:py-2.5 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold transition whitespace-nowrap shrink-0"
          >
            + Buat Pre-Order Baru
          </button>
        </div>
      </div>

      {filteredEntries.length > 0 && (
        <div className="bg-white px-3.5 py-2.5 sm:px-4 rounded-2xl border border-stone-200/80 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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
                  'Centang beberapa PO untuk kelompokkan kloter produksi atau cetak barengan'
                )}
              </span>
            </div>

            {selectedPOs.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-stone-600 hover:bg-stone-100 transition whitespace-nowrap shrink-0"
                >
                  Batal
                </button>
                {selectedActivePoIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onProducePOs(selectedActivePoIds)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-bold transition whitespace-nowrap shrink-0"
                  >
                    <Flame className="w-3.5 h-3.5 shrink-0" />
                    <span>Produksi Bareng ({selectedActivePoIds.length})</span>
                  </button>
                )}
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

          {selectedPOs.length > 0 && (
            <div className="pt-2 border-t border-stone-100 flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-stone-700 shrink-0">
                  <Layers className="w-3.5 h-3.5 text-bakery-600" />
                  Kelompokkan ke Kloter:
                </span>
                <input
                  type="text"
                  list="po-batch-group-options"
                  aria-label="Nama kloter produksi gabungan"
                  value={batchGroupInput}
                  onChange={(e) => setBatchGroupInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyBatchGroup();
                    }
                  }}
                  placeholder="Nama kloter (misal: Batch Pagi)..."
                  className="w-48 sm:w-52 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-stone-50 text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
                />
                <datalist id="po-batch-group-options">
                  {groupPresets.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
                <button
                  type="button"
                  onClick={() => handleApplyBatchGroup()}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition whitespace-nowrap shrink-0"
                >
                  Terapkan Kloter
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAssignGroup(
                      selectedPOs.map((po) => safeText(po.id, '')).filter(Boolean),
                      ''
                    )
                  }
                  className="px-2 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 text-[11px] font-semibold whitespace-nowrap shrink-0"
                >
                  Lepas Kloter
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {groupPresets.slice(0, 4).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleApplyBatchGroup(preset)}
                    className="px-2 py-1 rounded-lg border border-stone-200 bg-stone-50 hover:bg-bakery-50 text-[11px] font-semibold text-stone-700 whitespace-nowrap"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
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
          filteredEntries.map(({ po, poId, groupName }, poIdx) => {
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
            const isEditingGroup = editingGroupPoId === poId;

            const resolvedPhone = resolveCustomerPhone(customers, poPhone, poCustomer);
            const waMessage = buildPOWhatsAppMessage(po, brand, 'bill');
            const waUrl = resolvedPhone ? buildWhatsAppUrl(resolvedPhone, waMessage) : '';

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
                    <div className="flex items-center gap-2 flex-wrap mt-0.5 text-[11px] tabular-nums">
                      <span className="text-bakery-700 font-semibold">Ambil: {poDueDate}</span>
                      <span className="text-stone-300">&middot;</span>
                      {stockDeducted ? (
                        <span className="font-bold text-emerald-700">Stok Terpotong ✓</span>
                      ) : (
                        !isCancelled && (
                          <span className="font-semibold text-stone-600">
                            Produksi {totalProducedPcs}/{totalOrderedPcs} pcs
                          </span>
                        )
                      )}
                      {groupName && !isEditingGroup && (
                        <>
                          <span className="text-stone-300">&middot;</span>
                          <button
                            type="button"
                            onClick={() => startInlineGroupEdit(poId, groupName)}
                            title="Ubah kloter produksi"
                            className="inline-flex items-center gap-1 font-bold text-amber-800 hover:underline"
                          >
                            <Layers className="w-3 h-3 text-bakery-600" />
                            <span>{groupName}</span>
                          </button>
                        </>
                      )}
                      {!groupName && !isEditingGroup && !isCancelled && !isDone && (
                        <>
                          <span className="text-stone-300">&middot;</span>
                          <button
                            type="button"
                            onClick={() => startInlineGroupEdit(poId, '')}
                            className="font-semibold text-stone-500 hover:text-bakery-700 hover:underline"
                          >
                            + Atur Kloter
                          </button>
                        </>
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

                {isEditingGroup && (
                  <div className="flex flex-wrap items-center gap-1.5 bg-amber-50/70 border border-amber-200 rounded-xl p-2">
                    <input
                      type="text"
                      list={`po-inline-groups-${poId}`}
                      aria-label={`Kloter produksi untuk ${poId}`}
                      value={inlineGroupInput}
                      onChange={(e) => setInlineGroupInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitInlineGroupEdit(poId);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setEditingGroupPoId(null);
                        }
                      }}
                      placeholder="Misal: Kloter Pagi / Batch A"
                      className="flex-1 min-w-[140px] px-2.5 py-1 rounded-lg border border-amber-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
                    />
                    <datalist id={`po-inline-groups-${poId}`}>
                      {groupPresets.map((g) => (
                        <option key={g} value={g} />
                      ))}
                    </datalist>
                    <button
                      type="button"
                      onClick={() => commitInlineGroupEdit(poId)}
                      aria-label={`Simpan kloter ${poId}`}
                      className="px-2.5 py-1 rounded-lg bg-bakery-600 hover:bg-bakery-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Check className="w-3 h-3" />
                      <span>Simpan</span>
                    </button>
                    {groupName && (
                      <button
                        type="button"
                        onClick={() => commitInlineGroupEdit(poId, '')}
                        className="px-2 py-1 rounded-lg bg-white border border-stone-200 text-stone-600 hover:text-rose-600 text-[11px] font-semibold"
                      >
                        Hapus
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingGroupPoId(null)}
                      aria-label={`Batal atur kloter ${poId}`}
                      className="p-1 rounded-lg bg-white border border-stone-200 text-stone-500 hover:text-stone-800"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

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
                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Kirim tagihan WhatsApp ${poId}`}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Kirim WA</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (navigator.clipboard?.writeText) {
                            void navigator.clipboard
                              .writeText(waMessage)
                              .then(() =>
                                onNotify?.(
                                  `Teks tagihan ${poId} disalin (lengkapi No. WA di Edit/CRM untuk kirim otomatis).`,
                                  'info'
                                )
                              )
                              .catch(() => onNotify?.('Gagal menyalin teks tagihan.', 'error'));
                          }
                        }}
                        aria-label={`Salin tagihan WhatsApp ${poId}`}
                        className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin WA</span>
                      </button>
                    )}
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

