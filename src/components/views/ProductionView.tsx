import React, { useEffect, useMemo, useState } from 'react';
import { Layers } from 'lucide-react';
import type { Ingredient, MaterialUsed, PreOrder, Product, ProductionBatch } from '../../types/erp';
import {
  aggregateMultiplePOItems,
  calculateBOMCost,
  extractProductionGroupNames,
  getPOProductionProgress,
  normalizeProductionGroup,
  previewProductionMaterials,
  safeParseArray,
  safeText,
  sanitizeOrderItems,
  summarizePOProductionGroups,
} from '../../utils/erpLogic';
import { formatDate, formatRupiah, getProductFallbackImage } from '../../utils/format';

interface ProductionViewProps {
  products: Product[];
  ingredients: Ingredient[];
  preorders: PreOrder[];
  productions: ProductionBatch[];
  preselectedPoIds?: string[];
  onClearPreselectedPos?: () => void;
  isMobileMode: boolean;
  onExecuteProduction: (params: {
    productId: string;
    qty: number;
    poIds: string[];
    note: string;
    autoUpdatePOStatus: boolean;
  }) => boolean;
  onRollbackProduction: (batchId: string) => void;
  onMarkPOReady: (poId: string) => void;
  onAssignGroup: (poIds: string[], groupName: string) => void;
  onOpenBOMModal: (product: Product) => void;
  onNotify: (msg: string, type: 'error' | 'info' | 'success') => void;
}

export const ProductionView: React.FC<ProductionViewProps> = ({
  products,
  ingredients,
  preorders,
  productions,
  preselectedPoIds,
  onClearPreselectedPos,
  isMobileMode,
  onExecuteProduction,
  onRollbackProduction,
  onMarkPOReady,
  onAssignGroup,
  onOpenBOMModal,
  onNotify,
}) => {
  const safeProducts = useMemo(
    () => (Array.isArray(products) ? products.filter((p): p is Product => Boolean(p && typeof p === 'object')) : []),
    [products]
  );
  const safeIngredients = useMemo(
    () => (Array.isArray(ingredients) ? ingredients.filter((i): i is Ingredient => Boolean(i && typeof i === 'object')) : []),
    [ingredients]
  );
  const safePreorders = useMemo(
    () => (Array.isArray(preorders) ? preorders.filter((p): p is PreOrder => Boolean(p && typeof p === 'object')) : []),
    [preorders]
  );
  const safeProductions = useMemo(
    () => (Array.isArray(productions) ? productions.filter((b): b is ProductionBatch => Boolean(b && typeof b === 'object')) : []),
    [productions]
  );

  const [selectedPoIds, setSelectedPoIds] = useState<string[]>([]);
  const [selectedProductId, setSelectedProductId] = useState(safeProducts[0]?.id || '');
  const [qty, setQty] = useState('10');
  const [note, setNote] = useState('');
  const [autoUpdatePOStatus, setAutoUpdatePOStatus] = useState(true);
  const [quickGroupInput, setQuickGroupInput] = useState('');

  const activePOs = useMemo(
    () => safePreorders.filter((p) => ['Menunggu', 'Diproses'].includes(safeText(p.status, ''))),
    [safePreorders]
  );

  const groupSummary = useMemo(
    () => summarizePOProductionGroups(activePOs, safeProductions, safePreorders),
    [activePOs, safeProductions, safePreorders]
  );

  const groupPresets = useMemo(() => {
    const existing = extractProductionGroupNames(safePreorders);
    const merged = [...existing];
    for (const preset of ['Kloter Pagi', 'Kloter Siang', 'Kloter Sore']) {
      if (!merged.some((g) => g.toLowerCase() === preset.toLowerCase())) {
        merged.push(preset);
      }
    }
    return merged;
  }, [safePreorders]);

  useEffect(() => {
    if (Array.isArray(preselectedPoIds) && preselectedPoIds.length > 0) {
      const validIds = preselectedPoIds.filter((id) => activePOs.some((po) => po.id === id));
      if (validIds.length > 0) {
        setSelectedPoIds(validIds);
      }
      onClearPreselectedPos?.();
    }
  }, [preselectedPoIds, activePOs, onClearPreselectedPos]);

  useEffect(() => {
    if (!safeProducts.some((p) => p.id === selectedProductId) && safeProducts[0]) {
      setSelectedProductId(safeProducts[0].id);
    }
  }, [safeProducts, selectedProductId]);

  useEffect(() => {
    setSelectedPoIds((prev) => {
      const valid = prev.filter((id) => activePOs.some((po) => po.id === id));
      return valid.length === prev.length ? prev : valid;
    });
  }, [activePOs]);

  const selectedPOs = useMemo(
    () => activePOs.filter((po) => selectedPoIds.includes(po.id)),
    [activePOs, selectedPoIds]
  );

  const multiSummary = useMemo(
    () => aggregateMultiplePOItems(selectedPOs, safeProductions, safeProducts, safePreorders),
    [selectedPOs, safeProductions, safeProducts, safePreorders]
  );

  const selectedProduct = safeProducts.find((p) => p.id === selectedProductId);
  const numericQty = Math.max(1, Number(qty) || 1);
  const preview = previewProductionMaterials(selectedProduct, numericQty, safeIngredients);

  // Attribute batch to the selected POs that ordered the current product (or all selected POs if manual)
  const linkedPOIdsForBatch = useMemo(() => {
    if (selectedPOs.length === 0) return [];
    const matching = selectedPOs
      .filter((po) => sanitizeOrderItems(po.items).some((it) => it.id === selectedProductId))
      .map((po) => po.id);
    return matching.length > 0 ? matching : selectedPoIds;
  }, [selectedPOs, selectedPoIds, selectedProductId]);

  const togglePoSelection = (poId: string) => {
    setSelectedPoIds((prev) =>
      prev.includes(poId) ? prev.filter((id) => id !== poId) : [...prev, poId]
    );
  };

  const handlePickAggregatedItem = (
    productId: string,
    targetQty: number,
    poIdsForItem: string[]
  ) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) {
      onNotify('Produk pada PO tidak ditemukan di katalog.', 'error');
      return;
    }
    const safeQty = Math.max(1, targetQty);
    setSelectedProductId(productId);
    setQty(String(safeQty));
    setNote(`Produksi ${poIdsForItem.join(', ')}`);
    onNotify(`Form diisi: ${safeQty} pcs ${prod.name} (${poIdsForItem.join(', ')}).`, 'info');
    document.getElementById('prod-run-form-fields')?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  };

  const handlePickSinglePOItem = (po: PreOrder, productId: string, itemQty: number) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) {
      onNotify('Produk pada PO tidak ditemukan di katalog.', 'error');
      return;
    }
    setSelectedPoIds((prev) => (prev.includes(po.id) ? prev : [...prev, po.id]));
    setSelectedProductId(productId);
    setQty(String(itemQty));
    setNote(`Produksi PO ${po.id} (${po.customer})`);
    onNotify(`Form diisi: ${itemQty} pcs ${prod.name} untuk ${po.id}.`, 'info');
    document.getElementById('prod-run-form-fields')?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  };

  const handleMarkReadyPOs = (poIds: string[]) => {
    poIds.forEach((id) => onMarkPOReady(id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ok = onExecuteProduction({
      productId: selectedProductId,
      qty: numericQty,
      poIds: linkedPOIdsForBatch,
      note,
      autoUpdatePOStatus,
    });
    if (ok) {
      setNote('');
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className={`grid gap-4 sm:gap-5 ${isMobileMode ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'}`}>
        {/* Left: Multi-PO Selector + Recap + Batch Execution Form */}
        <div
          className={`${
            isMobileMode ? '' : 'lg:col-span-7'
          } bg-white rounded-2xl border border-stone-200/80 p-4 sm:p-5 space-y-4`}
        >
          <div>
            <h3 className="font-bold text-stone-900 text-sm sm:text-base">
              Jalankan Batch Produksi (BOM)
            </h3>
            <p className="text-[11px] sm:text-xs text-stone-500">
              Pilih satu atau beberapa PO untuk melihat total pcs roti yang harus dibuat, atau buat
              stok etalase.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Multi-PO Picker */}
            <div className="p-3 sm:p-3.5 rounded-xl bg-bakery-50/80 border border-bakery-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-bakery-900">
                    Pilih Pre-Order (PO) — Bisa Multi-Pilih
                  </p>
                  <p className="text-[11px] text-bakery-700">
                    {selectedPoIds.length > 0
                      ? `${selectedPoIds.length} PO dipilih · Rekap kebutuhan di bawah`
                      : 'Belum ada PO dipilih (mode stok etalase)'}
                  </p>
                </div>
                {activePOs.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedPoIds(activePOs.map((po) => po.id))}
                      className="px-2.5 py-1 rounded-lg bg-white border border-bakery-200 text-bakery-800 hover:bg-bakery-100 text-[11px] font-semibold"
                    >
                      Pilih Semua ({activePOs.length})
                    </button>
                    {selectedPoIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedPoIds([])}
                        className="px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-stone-600 hover:bg-stone-100 text-[11px] font-semibold"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                )}
              </div>

              {groupSummary.groups.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-bakery-900 flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-bakery-600" />
                    <span>Pilih Cepat per Kloter Produksi:</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {groupSummary.groups.map((grp) => {
                      const isGroupSelected =
                        grp.poIds.length > 0 &&
                        grp.poIds.length === selectedPoIds.length &&
                        grp.poIds.every((id) => selectedPoIds.includes(id));
                      return (
                        <button
                          key={grp.groupName}
                          type="button"
                          onClick={() =>
                            setSelectedPoIds(isGroupSelected ? [] : grp.poIds)
                          }
                          className={`px-2.5 py-1.5 rounded-xl border text-left transition tabular-nums ${
                            isGroupSelected
                              ? 'bg-bakery-600 border-bakery-600 text-white'
                              : 'bg-white border-bakery-200 hover:border-bakery-400 text-stone-800'
                          }`}
                        >
                          <span className="text-xs font-bold block leading-tight">
                            {grp.groupName}
                          </span>
                          <span
                            className={`text-[10px] font-semibold ${
                              isGroupSelected ? 'text-bakery-100' : 'text-stone-500'
                            }`}
                          >
                            {grp.poCount} PO · {grp.remainPcs > 0 ? `Sisa ${grp.remainPcs} pcs` : 'Siap semua'}
                          </span>
                        </button>
                      );
                    })}
                    {groupSummary.ungroupedPOs.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedPoIds(groupSummary.ungroupedPOs.map((po) => po.id))
                        }
                        className="px-2.5 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-left transition tabular-nums"
                      >
                        <span className="text-xs font-semibold text-stone-700 block leading-tight">
                          Belum Dikelompokkan
                        </span>
                        <span className="text-[10px] text-stone-500">
                          {groupSummary.ungroupedPOs.length} PO
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {activePOs.length === 0 ? (
                <p className="bg-white rounded-xl border border-bakery-200/70 px-3 py-2.5 text-[11px] text-stone-500">
                  Tidak ada Pre-Order aktif. Anda tetap bisa menjalankan produksi untuk stok etalase.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {activePOs.map((po) => {
                    const poItems = sanitizeOrderItems(po.items);
                    const checked = selectedPoIds.includes(po.id);
                    const groupName = normalizeProductionGroup(po.productionGroup);
                    const { producedByProduct, allDone } = getPOProductionProgress(
                      po,
                      safeProductions,
                      safePreorders
                    );
                    const totalPcs = poItems.reduce((s, it) => s + Number(it.qty), 0);
                    const remainPcs = poItems.reduce(
                      (s, it) => s + Math.max(0, Number(it.qty) - (producedByProduct[it.id] || 0)),
                      0
                    );
                    return (
                      <label
                        key={po.id}
                        className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                          checked
                            ? 'bg-white border-bakery-500 ring-1 ring-bakery-400/50 shadow-xs'
                            : 'bg-white/80 border-bakery-200/70 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePoSelection(po.id)}
                            aria-label={`Pilih ${po.id} ${safeText(po.customer, 'Pelanggan')}`}
                            className="w-4 h-4 rounded text-bakery-600 focus:ring-bakery-500 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-stone-900 truncate">
                              {po.id} · {safeText(po.customer, 'Pelanggan')}
                              {groupName && (
                                <span className="text-bakery-700"> · {groupName}</span>
                              )}
                            </p>
                            <p className="text-[11px] text-stone-500 truncate">
                              Ambil: {safeText(po.dueDate, '-')} · {safeText(po.status, 'Menunggu')} ·{' '}
                              {poItems.length} jenis ({totalPcs} pcs)
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 tabular-nums ${
                            allDone
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {allDone ? 'Siap' : `Sisa ${remainPcs} pcs`}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              {selectedPOs.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <input
                    type="text"
                    list="prod-quick-group-options"
                    aria-label="Kelompokkan PO terpilih ke kloter"
                    value={quickGroupInput}
                    onChange={(e) => setQuickGroupInput(e.target.value)}
                    placeholder="Simpan pilihan ini ke kloter (misal: Kloter Sore)..."
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border border-bakery-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
                  />
                  <datalist id="prod-quick-group-options">
                    {groupPresets.map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                  <button
                    type="button"
                    onClick={() => {
                      const clean = normalizeProductionGroup(quickGroupInput);
                      if (!clean) {
                        onNotify('Isi nama kloter terlebih dahulu.', 'error');
                        return;
                      }
                      onAssignGroup(selectedPoIds, clean);
                      setQuickGroupInput('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-bakery-300 hover:bg-bakery-100 text-bakery-900 text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    Simpan Kloter ({selectedPOs.length})
                  </button>
                </div>
              )}

              {/* Aggregated Bread Needs Across Selected POs */}
              {selectedPOs.length > 0 && (
                <div className="bg-white rounded-xl border border-bakery-300 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2">
                    <div>
                      <p className="text-xs font-bold text-stone-900">
                        Rekap Kebutuhan Roti ({selectedPOs.length} PO Terpilih)
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Klik tombol &quot;Buat&quot; untuk mengisi jumlah produksi gabungan ke form
                      </p>
                    </div>
                  </div>

                  {/* Summary Strip */}
                  <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                    <div className="bg-stone-50 rounded-lg py-1.5 px-2 border border-stone-200/70">
                      <p className="text-[10px] text-stone-500 font-semibold">Total Order</p>
                      <p className="text-xs sm:text-sm font-extrabold text-stone-900">
                        {multiSummary.totalOrderedPcs} pcs
                      </p>
                    </div>
                    <div className="bg-emerald-50/70 rounded-lg py-1.5 px-2 border border-emerald-200/70">
                      <p className="text-[10px] text-emerald-700 font-semibold">Sudah Jadi</p>
                      <p className="text-xs sm:text-sm font-extrabold text-emerald-700">
                        {multiSummary.totalProducedPcs} pcs
                      </p>
                    </div>
                    <div className="bg-bakery-50 rounded-lg py-1.5 px-2 border border-bakery-300">
                      <p className="text-[10px] text-bakery-800 font-semibold">Butuh Bikin</p>
                      <p className="text-xs sm:text-sm font-extrabold text-bakery-700">
                        {multiSummary.totalRemainPcs} pcs
                      </p>
                    </div>
                  </div>

                  {/* Aggregated Product Lines */}
                  <div className="space-y-1.5">
                    {multiSummary.items.map((item) => {
                      const prodObj = products.find((p) => p.id === item.productId);
                      const fallback = getProductFallbackImage(item.name, prodObj?.category);
                      const needToBake = item.remainQty > 0;
                      const poIdsForItem = item.poBreakdown.map((b) => b.poId);
                      return (
                        <div
                          key={item.productId}
                          className="flex items-center justify-between gap-2 bg-stone-50 rounded-xl px-2.5 py-2 border border-stone-200/70"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <img
                              src={prodObj?.image || fallback}
                              onError={(e) => {
                                e.currentTarget.src = fallback;
                              }}
                              referrerPolicy="no-referrer"
                              alt={item.name}
                              className="w-9 h-9 rounded-lg object-cover border border-stone-200 shrink-0 mt-0.5"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-stone-900 truncate">
                                {item.name}
                              </p>
                              <p className="text-[11px] tabular-nums text-stone-600 flex flex-wrap items-center gap-x-1">
                                <span className="whitespace-nowrap">
                                  Order: <strong>{item.totalOrdered}</strong>
                                </span>
                                <span className="text-stone-300">&middot;</span>
                                <span className="whitespace-nowrap">
                                  Jadi: <strong>{item.totalProduced}</strong>
                                </span>
                                <span className="text-stone-300">&middot;</span>
                                <span
                                  className={`font-bold whitespace-nowrap ${
                                    needToBake ? 'text-bakery-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {needToBake ? `Butuh ${item.remainQty} pcs` : 'Selesai'}
                                </span>
                              </p>
                              <p className="text-[10px] text-stone-500 truncate">
                                Stok etalase: {item.currentStock} pcs ·{' '}
                                {item.poBreakdown
                                  .map((b) => `${b.poId} (${b.orderedQty})`)
                                  .join(', ')}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              handlePickAggregatedItem(
                                item.productId,
                                needToBake ? item.remainQty : item.totalOrdered,
                                poIdsForItem
                              )
                            }
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 tabular-nums transition ${
                              needToBake
                                ? 'bg-bakery-600 hover:bg-bakery-700 text-white'
                                : 'bg-stone-200 hover:bg-stone-300 text-stone-700'
                            }`}
                          >
                            {needToBake ? `Buat ${item.remainQty}` : 'Buat Lagi'}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {multiSummary.readyPOIds.length > 0 && (
                    <div className="pt-1 flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                      <span className="text-[11px] font-semibold text-emerald-800">
                        {multiSummary.readyPOIds.join(', ')} sudah selesai dibuat semua.
                      </span>
                      <button
                        type="button"
                        onClick={() => handleMarkReadyPOs(multiSummary.readyPOIds)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shrink-0"
                      >
                        Tandai Siap Diambil
                      </button>
                    </div>
                  )}
                </div>
              )}

              {selectedPOs.length > 0 && (
                <label className="flex items-center gap-2 text-[11px] font-semibold text-bakery-900 cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={autoUpdatePOStatus}
                    onChange={(e) => setAutoUpdatePOStatus(e.target.checked)}
                    className="rounded text-bakery-600 focus:ring-bakery-500"
                  />
                  Otomatis ubah status PO terpilih menjadi &quot;Diproses&quot; setelah produksi
                  dijalankan
                </label>
              )}
            </div>

            <div id="prod-run-form-fields" className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8">
                <label
                  htmlFor="prod-run-product"
                  className="block text-xs font-semibold text-stone-600 mb-1"
                >
                  Produk yang Diproduksi
                </label>
                <select
                  id="prod-run-product"
                  required
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-bakery-500"
                >
                  {products.length === 0 ? (
                    <option value="">-- Belum ada produk --</option>
                  ) : (
                    products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Stok: {p.stock} pcs)
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label
                  htmlFor="prod-run-qty"
                  className="block text-xs font-semibold text-stone-600 mb-1"
                >
                  Jumlah (Pcs)
                </label>
                <input
                  id="prod-run-qty"
                  type="number"
                  min="1"
                  required
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-xs font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="prod-run-note"
                className="block text-xs font-semibold text-stone-600 mb-1"
              >
                Catatan Batch
              </label>
              <input
                id="prod-run-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Misal: Shift Pagi / Gabungan PO-202601 & PO-202602"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
              />
            </div>

            <div className="bg-stone-50 rounded-xl border border-stone-200 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-800">Kebutuhan Bahan Baku (BOM)</span>
                <span className="text-xs font-bold text-bakery-700 tabular-nums">
                  Est. HPP: {formatRupiah(preview.estimatedCost)}
                </span>
              </div>
              <div className="space-y-1.5 text-xs">
                {preview.items.length === 0 ? (
                  <p className="text-amber-700 font-medium">
                    Produk ini belum memiliki resep BOM. Atur resep terlebih dahulu agar stok bahan
                    otomatis terpotong.
                  </p>
                ) : (
                  preview.items.map((mat) => (
                    <div
                      key={mat.ingredientId}
                      className="flex items-center justify-between py-1 border-b border-stone-200/60 last:border-0 tabular-nums"
                    >
                      <span className="font-medium text-stone-700">{mat.name}</span>
                      <span
                        className={`font-bold ${
                          mat.sufficient ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        Butuh {mat.need} {mat.unit} (Stok: {mat.stock})
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] text-stone-500">
                Target batch:{' '}
                <strong className="text-stone-800">
                  {linkedPOIdsForBatch.length > 0
                    ? `Ditautkan ke ${linkedPOIdsForBatch.join(', ')}`
                    : 'Stok Etalase (Tanpa PO)'}
                </strong>
              </p>
              <button
                type="submit"
                disabled={!preview.enough || !selectedProduct}
                className={`w-full py-3 rounded-xl font-bold text-sm transition ${
                  preview.enough && selectedProduct
                    ? 'bg-bakery-600 hover:bg-bakery-700 text-white shadow-sm'
                    : 'bg-stone-300 text-stone-500 cursor-not-allowed'
                }`}
              >
                Eksekusi Produksi (Potong Bahan & Tambah Stok)
              </button>
            </div>
          </form>
        </div>

        {/* Right: Active POs & BOM Overview */}
        <div className={`${isMobileMode ? '' : 'lg:col-span-5'} space-y-4 sm:space-y-5`}>
          <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-stone-900 text-sm">List Pre-Order (PO) Aktif</h3>
                <p className="text-[11px] text-stone-500">
                  Centang beberapa PO untuk digabung ke rekap produksi
                </p>
              </div>
              <span className="text-xs font-bold text-bakery-800 tabular-nums">
                {activePOs.length} PO
              </span>
            </div>
            <div className="divide-y divide-stone-100 max-h-72 overflow-y-auto">
              {activePOs.length === 0 ? (
                <p className="p-5 text-center text-xs text-stone-400">
                  Tidak ada Pre-Order aktif yang menunggu produksi.
                </p>
              ) : (
                activePOs.map((po) => {
                  const poItems = sanitizeOrderItems(po.items);
                  const isPicked = selectedPoIds.includes(po.id);
                  const groupName = normalizeProductionGroup(po.productionGroup);
                  const { producedByProduct } = getPOProductionProgress(
                    po,
                    safeProductions,
                    safePreorders
                  );
                  return (
                    <div
                      key={po.id}
                      className={`p-3.5 space-y-2 transition ${
                        isPicked ? 'bg-bakery-50/40' : 'hover:bg-stone-50/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-stone-900 truncate">
                            {po.id} — {safeText(po.customer, 'Pelanggan')}
                          </p>
                          <p className="text-[11px] text-bakery-700 font-medium truncate">
                            Ambil: {safeText(po.dueDate, '-')} ·{' '}
                            <span className="text-stone-500">{safeText(po.status, 'Menunggu')}</span>
                            {groupName && (
                              <span className="text-amber-800 font-bold"> · {groupName}</span>
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => togglePoSelection(po.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition ${
                            isPicked
                              ? 'bg-bakery-600 text-white'
                              : 'bg-stone-100 hover:bg-bakery-100 text-stone-700'
                          }`}
                        >
                          {isPicked ? '✓ Dipilih' : '+ Pilih'}
                        </button>
                      </div>
                      <div className="space-y-1">
                        {poItems.map((it, itIdx) => {
                          const prodObj = safeProducts.find((p) => p.id === it.id);
                          const fallback = getProductFallbackImage(it.name, prodObj?.category);
                          const doneQty = producedByProduct[it.id] || 0;
                          const remain = Math.max(0, Number(it.qty) - doneQty);
                          return (
                            <div
                              key={`${it.id || 'item'}-${itIdx}`}
                              className="flex items-center justify-between gap-2 text-[11px] bg-stone-50 rounded-lg px-2.5 py-1.5 border border-stone-100"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <img
                                  src={prodObj?.image || fallback}
                                  onError={(e) => {
                                    e.currentTarget.src = fallback;
                                  }}
                                  referrerPolicy="no-referrer"
                                  alt={it.name}
                                  className="w-7 h-7 rounded-md object-cover border border-stone-200 shrink-0"
                                />
                                <span className="text-stone-700 truncate tabular-nums">
                                  {it.name} <strong>({it.qty}x)</strong>
                                  {doneQty > 0 && (
                                    <span className="text-emerald-700 font-semibold">
                                      {' '}
                                      · {doneQty} jadi
                                    </span>
                                  )}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handlePickSinglePOItem(po, it.id, remain > 0 ? remain : it.qty)
                                }
                                className="text-bakery-700 hover:text-bakery-900 font-bold shrink-0"
                              >
                                Buat &rarr;
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-stone-100">
              <h3 className="font-bold text-stone-900 text-sm">Daftar Resep (BOM)</h3>
              <p className="text-[11px] text-stone-500">Atur takaran bahan baku per 1 pcs produk</p>
            </div>
            <div className="divide-y divide-stone-100 max-h-64 overflow-y-auto">
              {products.map((p) => {
                const bom = p.bom || [];
                const bomHpp = calculateBOMCost(bom, ingredients);
                const fallback = getProductFallbackImage(p.name, p.category);
                return (
                  <div
                    key={p.id}
                    className="px-4 py-3 flex items-center justify-between gap-2.5 hover:bg-stone-50"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={p.image || fallback}
                        onError={(e) => {
                          e.currentTarget.src = fallback;
                        }}
                        referrerPolicy="no-referrer"
                        alt={p.name}
                        className="w-9 h-9 rounded-lg object-cover border border-stone-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-stone-900 truncate">{p.name}</p>
                        <p className="text-[11px] text-stone-500 tabular-nums">
                          {bom.length > 0
                            ? `${bom.length} bahan · HPP: ${formatRupiah(bomHpp)}`
                            : 'Belum ada resep'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenBOMModal(p)}
                      className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-bakery-100 text-stone-700 text-[11px] font-semibold shrink-0"
                    >
                      Atur
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Riwayat Produksi */}
      <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-stone-100">
          <h3 className="font-bold text-stone-900 text-xs sm:text-sm">Riwayat Batch Produksi</h3>
        </div>

        {/* Mobile Cards */}
        <div className={`${isMobileMode ? 'divide-y divide-stone-100' : 'divide-y divide-stone-100 md:hidden'}`}>
          {safeProductions.length === 0 ? (
            <p className="py-6 text-center text-xs text-stone-400">
              Belum ada riwayat batch produksi.
            </p>
          ) : (
            safeProductions.map((b, bIdx) => {
              const mats = safeParseArray<MaterialUsed>(b.materialsUsed).filter(
                (m): m is MaterialUsed => Boolean(m && typeof m === 'object')
              );
              const poRef = safeText(b.poId, '');
              return (
                <div key={`${b.id || 'bch'}-${bIdx}`} className="p-3.5 space-y-1.5 tabular-nums">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-xs text-stone-900 truncate">
                        {safeText(b.productName, 'Produk')}
                        {poRef ? ` · ${poRef}` : ''}
                      </p>
                      <p className="text-[10px] text-stone-400">
                        {safeText(b.id, '-')} · {formatDate(b.date)}
                      </p>
                    </div>
                    <span className="font-bold text-xs text-emerald-700 shrink-0">
                      +{Number(b.qty) || 0} pcs
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-600 leading-snug">
                    {mats
                      .map((m) => `${safeText(m.name, 'Bahan')} (${Number(m.qty) || 0} ${safeText(m.unit, '')})`)
                      .join(', ') || '-'}
                  </p>
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <span className="font-bold text-stone-900">HPP: {formatRupiah(b.totalCost)}</span>
                    <button
                      type="button"
                      onClick={() => onRollbackProduction(b.id)}
                      className="text-[11px] font-semibold text-rose-600 hover:underline"
                    >
                      Batalkan
                    </button>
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
                <th className="py-3 px-4 font-semibold">Batch & Waktu</th>
                <th className="py-3 px-4 font-semibold">Produk & Ref. PO</th>
                <th className="py-3 px-4 font-semibold text-center">Hasil</th>
                <th className="py-3 px-4 font-semibold">Bahan Terpakai</th>
                <th className="py-3 px-4 font-semibold text-right">Total HPP</th>
                <th className="py-3 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {safeProductions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-stone-400">
                    Belum ada riwayat batch produksi.
                  </td>
                </tr>
              ) : (
                safeProductions.map((b, bIdx) => {
                  const mats = safeParseArray<MaterialUsed>(b.materialsUsed).filter(
                    (m): m is MaterialUsed => Boolean(m && typeof m === 'object')
                  );
                  const poRef = safeText(b.poId, '');
                  return (
                    <tr key={`${b.id || 'bch'}-${bIdx}`} className="hover:bg-stone-50">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-bold text-xs text-stone-900">{safeText(b.id, '-')}</p>
                        <p className="text-[11px] text-stone-400">{formatDate(b.date)}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-xs text-stone-900">
                          {safeText(b.productName, 'Produk')}
                          {poRef ? ` · ${poRef}` : ''}
                        </p>
                        <p className="text-[11px] text-stone-500">{safeText(b.note, '-') || '-'}</p>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="font-bold text-xs text-emerald-700">+{Number(b.qty) || 0} pcs</span>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-stone-600">
                        {mats
                          .map((m) => `${safeText(m.name, 'Bahan')} (${Number(m.qty) || 0} ${safeText(m.unit, '')})`)
                          .join(', ') || '-'}
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-bold text-stone-900 whitespace-nowrap">
                        {formatRupiah(b.totalCost)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onRollbackProduction(b.id)}
                          className="text-xs font-semibold text-rose-600 hover:underline"
                        >
                          Batalkan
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
    </div>
  );
};
