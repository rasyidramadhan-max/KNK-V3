import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Layers,
  PackagePlus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CustomerRecord,
  OrderLineItem,
  PaymentMethod,
  PreOrder,
  Product,
  Sale,
} from '../../types/erp';
import { deriveCustomerSummaries } from '../../utils/crmLogic';
import {
  calculatePOTotals,
  extractProductionGroupNames,
  formatKloterFromDate,
  groupOrderItemsByPack,
  normalizeProductionGroup,
  parseDateFromKloter,
  safeText,
  sanitizeOrderItems,
} from '../../utils/erpLogic';
import { formatRupiah, getProductFallbackImage } from '../../utils/format';
import { CustomerAutocomplete } from '../common/CustomerAutocomplete';

export interface PreOrderFormPayload {
  poId?: string;
  customer: string;
  phone: string;
  dueDate: string;
  note: string;
  productionGroup: string;
  items: OrderLineItem[];
  discount: number;
  shippingFee: number;
  dp: number;
  dpMethod: PaymentMethod;
}

interface PreOrderModalProps {
  isOpen: boolean;
  editingPO: PreOrder | null;
  products: Product[];
  customers?: CustomerRecord[];
  sales?: Sale[];
  preorders?: PreOrder[];
  isMobileMode?: boolean;
  onClose: () => void;
  onSave: (payload: PreOrderFormPayload) => void;
  onNotify: (msg: string, type: 'error' | 'info' | 'success') => void;
}

const DEFAULT_CATEGORIES = ['Semua', 'Roti', 'Pastry', 'Kue', 'Minuman'];

function normalizePackName(val?: string): string {
  return (val || '').replace(/\s+/g, ' ').trim();
}

function getLineKey(productId: string, packGroup?: string): string {
  return `${productId}::${normalizePackName(packGroup).toLowerCase()}`;
}

export const PreOrderModal: React.FC<PreOrderModalProps> = ({
  isOpen,
  editingPO,
  products,
  customers = [],
  sales = [],
  preorders = [],
  isMobileMode = false,
  onClose,
  onSave,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Semua');
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');
  const [productionGroup, setProductionGroup] = useState('');
  const [items, setItems] = useState<OrderLineItem[]>([]);
  const [splitPackEnabled, setSplitPackEnabled] = useState(false);
  const [packNames, setPackNames] = useState<string[]>(['Paket 1', 'Paket 2']);
  const [activePackIdx, setActivePackIdx] = useState(0);
  const [editingPackIdx, setEditingPackIdx] = useState<number | null>(null);
  const [editingPackName, setEditingPackName] = useState('');
  const [discount, setDiscount] = useState('0');
  const [shippingFee, setShippingFee] = useState('0');
  const [dp, setDp] = useState('0');
  const [dpMethod, setDpMethod] = useState<PaymentMethod>('QRIS');
  const [editingPriceKey, setEditingPriceKey] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setSearch('');
    setCategory('Semua');
    setEditingPriceKey(null);
    setEditingPriceValue('');
    setEditingPackIdx(null);
    setEditingPackName('');
    if (editingPO) {
      const inferredOngkir =
        editingPO.shippingFee !== undefined
          ? Number(editingPO.shippingFee) || 0
          : Math.max(
              0,
              (Number(editingPO.total) || 0) -
                Math.max(0, (Number(editingPO.subtotal) || 0) - (Number(editingPO.discount) || 0))
            );
      const tomorrowStr = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const rawDue = safeText(editingPO.dueDate, '');
      const validDue = /^\d{4}-\d{2}-\d{2}/.test(rawDue) ? rawDue.slice(0, 10) : tomorrowStr;

      const sanitizedItems = sanitizeOrderItems(editingPO.items);
      const existingPacks = Array.from(
        new Set(
          sanitizedItems
            .map((it) => normalizePackName(it.packGroup))
            .filter(Boolean)
        )
      );
      const hasSplit = existingPacks.length > 0;

      setCustomer(safeText(editingPO.customer, ''));
      setPhone(safeText(editingPO.phone, ''));
      setDueDate(validDue);
      setNote(safeText(editingPO.note, ''));
      setProductionGroup(normalizeProductionGroup(editingPO.productionGroup));
      setItems(sanitizedItems);
      setSplitPackEnabled(hasSplit);
      if (hasSplit) {
        const hasUnnamed = sanitizedItems.some((it) => !normalizePackName(it.packGroup));
        const seeded = hasUnnamed && !existingPacks.includes('Utama')
          ? ['Utama', ...existingPacks]
          : existingPacks;
        setPackNames(seeded.length >= 2 ? seeded : [seeded[0], 'Paket 2']);
      } else {
        setPackNames(['Paket 1', 'Paket 2']);
      }
      setActivePackIdx(0);
      setDiscount(String(Number(editingPO.discount) || 0));
      setShippingFee(String(inferredOngkir));
      setDp(String(Number(editingPO.paidAmount) || 0));
      setDpMethod('QRIS');
    } else {
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      setCustomer('');
      setPhone('');
      setDueDate(tomorrow);
      setNote('');
      setProductionGroup('');
      setItems([]);
      setSplitPackEnabled(false);
      setPackNames(['Paket 1', 'Paket 2']);
      setActivePackIdx(0);
      setDiscount('0');
      setShippingFee('0');
      setDp('0');
      setDpMethod('QRIS');
    }
  }, [isOpen, editingPO]);

  const safeProducts = useMemo(
    () => (Array.isArray(products) ? products.filter((p): p is Product => Boolean(p && typeof p === 'object')) : []),
    [products]
  );

  const categories = useMemo(() => {
    const extra = Array.from(
      new Set(safeProducts.map((p) => safeText(p.category, '')).filter(Boolean))
    );
    const merged = [...DEFAULT_CATEGORIES];
    for (const c of extra) {
      if (!merged.includes(c)) merged.push(c);
    }
    return merged;
  }, [safeProducts]);

  const filteredProducts = useMemo(
    () =>
      safeProducts.filter(
        (p) =>
          (category === 'Semua' || safeText(p.category, '') === category) &&
          safeText(p.name, '').toLowerCase().includes(search.toLowerCase())
      ),
    [safeProducts, category, search]
  );

  const customerSummaries = useMemo(
    () => deriveCustomerSummaries(customers, sales, preorders),
    [customers, sales, preorders]
  );

  const todayYmd = new Date().toISOString().slice(0, 10);
  const existingGroupCodes = useMemo(
    () => extractProductionGroupNames(preorders).slice(0, 4),
    [preorders]
  );
  const kloterDateValue = useMemo(
    () => parseDateFromKloter(productionGroup),
    [productionGroup]
  );
  const dueDateKloterCode = formatKloterFromDate(dueDate);
  const todayKloterCode = formatKloterFromDate(todayYmd);

  const safeActivePackIdx = Math.min(activePackIdx, Math.max(0, packNames.length - 1));
  const activePackName = splitPackEnabled
    ? normalizePackName(packNames[safeActivePackIdx]) || `Paket ${safeActivePackIdx + 1}`
    : '';

  const packStats = useMemo(() => {
    const map = new Map<string, { pcs: number; subtotal: number }>();
    for (const it of items) {
      const key = normalizePackName(it.packGroup).toLowerCase() || '__default__';
      const prev = map.get(key) || { pcs: 0, subtotal: 0 };
      map.set(key, {
        pcs: prev.pcs + (Number(it.qty) || 0),
        subtotal: prev.subtotal + (Number(it.price) || 0) * (Number(it.qty) || 0),
      });
    }
    return map;
  }, [items]);

  if (!isOpen) return null;

  const totals = calculatePOTotals(
    items,
    Number(discount) || 0,
    Number(dp) || 0,
    Number(shippingFee) || 0
  );
  const totalCartItems = items.reduce((sum, it) => sum + Number(it.qty), 0);
  const isEditing = Boolean(editingPO);
  const oldPaid = editingPO ? Math.max(0, Number(editingPO.paidAmount) || 0) : 0;
  const paidDelta = isEditing ? totals.dp - oldPaid : 0;

  const handleEnableSplitPackaging = () => {
    const custLabel = normalizePackName(customer);
    const firstPack = custLabel || 'Paket 1';
    const secondPack = custLabel ? `Teman ${custLabel}` : 'Paket 2';
    setSplitPackEnabled(true);
    setPackNames([firstPack, secondPack]);
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        packGroup: normalizePackName(it.packGroup) || firstPack,
      }))
    );
    // If customer already put items into Paket 1, jump straight to Paket 2 for convenience
    setActivePackIdx(items.length > 0 ? 1 : 0);
  };

  const handleMergePackaging = () => {
    setSplitPackEnabled(false);
    setEditingPackIdx(null);
    setItems((prev) => {
      const merged: OrderLineItem[] = [];
      for (const it of prev) {
        const existing = merged.find((m) => m.id === it.id);
        if (existing) {
          existing.qty += Number(it.qty) || 0;
        } else {
          merged.push({ id: it.id, name: it.name, price: Number(it.price) || 0, qty: Number(it.qty) || 0 });
        }
      }
      return merged;
    });
  };

  const handleAddPackTab = () => {
    const base = `Paket ${packNames.length + 1}`;
    let candidate = base;
    let suffix = packNames.length + 1;
    while (packNames.some((n) => n.toLowerCase() === candidate.toLowerCase())) {
      suffix += 1;
      candidate = `Paket ${suffix}`;
    }
    const nextIdx = packNames.length;
    setPackNames((prev) => [...prev, candidate]);
    setActivePackIdx(nextIdx);
  };

  const startRenamePack = (idx: number) => {
    setEditingPackIdx(idx);
    setEditingPackName(packNames[idx] || `Paket ${idx + 1}`);
  };

  const commitRenamePack = (idx: number) => {
    const oldName = normalizePackName(packNames[idx]);
    const nextName = normalizePackName(editingPackName);
    setEditingPackIdx(null);
    if (!nextName || nextName.toLowerCase() === oldName.toLowerCase()) {
      if (nextName && nextName !== oldName) {
        setPackNames((prev) => prev.map((n, i) => (i === idx ? nextName : n)));
        setItems((prev) =>
          prev.map((it) =>
            normalizePackName(it.packGroup).toLowerCase() === oldName.toLowerCase()
              ? { ...it, packGroup: nextName }
              : it
          )
        );
      }
      return;
    }
    const duplicate = packNames.some(
      (n, i) => i !== idx && n.toLowerCase() === nextName.toLowerCase()
    );
    if (duplicate) {
      onNotify(`Nama packaging "${nextName}" sudah dipakai.`, 'error');
      return;
    }
    setPackNames((prev) => prev.map((n, i) => (i === idx ? nextName : n)));
    setItems((prev) =>
      prev.map((it) =>
        normalizePackName(it.packGroup).toLowerCase() === oldName.toLowerCase()
          ? { ...it, packGroup: nextName }
          : it
      )
    );
  };

  const handleRemovePackTab = (idx: number) => {
    if (packNames.length <= 2) {
      const removedName = normalizePackName(packNames[idx]).toLowerCase();
      setItems((prev) =>
        prev.filter((it) => normalizePackName(it.packGroup).toLowerCase() !== removedName)
      );
      handleMergePackaging();
      return;
    }
    const removedName = normalizePackName(packNames[idx]).toLowerCase();
    setPackNames((prev) => prev.filter((_, i) => i !== idx));
    setItems((prev) =>
      prev.filter((it) => normalizePackName(it.packGroup).toLowerCase() !== removedName)
    );
    setActivePackIdx((prev) => (prev >= idx ? Math.max(0, prev - 1) : prev));
  };

  const handleAddProduct = (prod: Product) => {
    const targetPack = splitPackEnabled ? activePackName : '';
    const targetKey = getLineKey(prod.id, targetPack);
    setItems((prev) => {
      const existing = prev.find((x) => getLineKey(x.id, x.packGroup) === targetKey);
      if (existing) {
        return prev.map((x) =>
          getLineKey(x.id, x.packGroup) === targetKey ? { ...x, qty: x.qty + 1 } : x
        );
      }
      return [
        ...prev,
        {
          id: prod.id,
          name: prod.name,
          price: Number(prod.price),
          qty: 1,
          ...(targetPack ? { packGroup: targetPack } : {}),
        },
      ];
    });
  };

  const handleDeltaQty = (lineKey: string, delta: number) => {
    setItems((prev) =>
      prev.flatMap((it) => {
        if (getLineKey(it.id, it.packGroup) !== lineKey) return [it];
        const nextQty = Number(it.qty) + delta;
        if (nextQty <= 0) return [];
        return [{ ...it, qty: nextQty }];
      })
    );
  };

  const handleSetQty = (lineKey: string, rawVal: string) => {
    const parsed = Math.floor(Number(rawVal));
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setItems((prev) =>
      prev.map((it) => (getLineKey(it.id, it.packGroup) === lineKey ? { ...it, qty: parsed } : it))
    );
  };

  const handleSetItemPrice = (lineKey: string, nextPrice: number) => {
    if (!Number.isFinite(nextPrice) || nextPrice < 0) return;
    const cleanPrice = Math.round(nextPrice);
    setItems((prev) =>
      prev.map((it) =>
        getLineKey(it.id, it.packGroup) === lineKey ? { ...it, price: cleanPrice } : it
      )
    );
  };

  const handleRemoveLine = (lineKey: string) => {
    setItems((prev) => prev.filter((x) => getLineKey(x.id, x.packGroup) !== lineKey));
  };

  const startEditingPrice = (it: OrderLineItem) => {
    setEditingPriceKey(getLineKey(it.id, it.packGroup));
    setEditingPriceValue(String(it.price));
  };

  const commitEditingPrice = (lineKey: string) => {
    const parsed = Number(editingPriceValue);
    if (Number.isFinite(parsed) && parsed >= 0) {
      handleSetItemPrice(lineKey, parsed);
    }
    setEditingPriceKey(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      onNotify('Tambahkan minimal 1 item PO!', 'error');
      return;
    }
    if (!customer.trim()) {
      onNotify('Nama pelanggan wajib diisi!', 'error');
      return;
    }
    const distinctPacks = new Set(
      items.map((it) => normalizePackName(it.packGroup)).filter(Boolean)
    );
    const cleanedItems: OrderLineItem[] =
      splitPackEnabled && distinctPacks.size > 1
        ? items.map((it) => ({
            ...it,
            packGroup: normalizePackName(it.packGroup) || packNames[0] || 'Paket 1',
          }))
        : splitPackEnabled && distinctPacks.size === 1
          ? items
          : items.map(({ packGroup: _unused, ...rest }) => rest);

    onSave({
      poId: editingPO?.id,
      customer: customer.trim(),
      phone: phone.trim(),
      dueDate,
      note: note.trim(),
      productionGroup: normalizeProductionGroup(productionGroup),
      items: cleanedItems,
      discount: totals.discount,
      shippingFee: totals.shippingFee,
      dp: totals.dp,
      dpMethod,
    });
  };

  const renderCartLine = (it: OrderLineItem) => {
    const lineKey = getLineKey(it.id, it.packGroup);
    const masterProd = safeProducts.find((p) => p.id === it.id);
    const isTempPrice = masterProd !== undefined && Number(it.price) !== Number(masterProd.price);
    const isEditingThisPrice = editingPriceKey === lineKey;

    return (
      <div key={lineKey} className="bg-stone-50 p-2 rounded-xl border border-stone-100 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="font-bold text-stone-900 text-xs truncate">{it.name}</p>
            {!isEditingThisPrice && (
              <div className="flex items-center gap-1.5 flex-wrap tabular-nums text-[11px]">
                <span className={isTempPrice ? 'text-amber-700 font-semibold' : 'text-stone-500'}>
                  {formatRupiah(it.price)}
                </span>
                <span className="text-stone-400">·</span>
                <strong className="text-stone-700">
                  {formatRupiah(Number(it.price) * Number(it.qty))}
                </strong>
                <button
                  type="button"
                  onClick={() => startEditingPrice(it)}
                  aria-label={`Edit harga sementara PO ${it.name}`}
                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-bakery-700 hover:underline"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  <span>Ubah</span>
                </button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleDeltaQty(lineKey, -1)}
              aria-label={`Kurangi jumlah PO ${it.name}`}
              className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-xs hover:bg-stone-100"
            >
              -
            </button>
            <input
              type="number"
              min="1"
              aria-label={`Jumlah PO ${it.name}`}
              value={it.qty}
              onChange={(e) => handleSetQty(lineKey, e.target.value)}
              className="w-11 h-7 rounded-lg bg-white border border-stone-200 text-center font-bold text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={() => handleDeltaQty(lineKey, 1)}
              aria-label={`Tambah jumlah PO ${it.name}`}
              className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-xs hover:bg-stone-100"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => handleRemoveLine(lineKey)}
              aria-label={`Hapus ${it.name}`}
              className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {isEditingThisPrice && (
          <div className="flex items-center gap-1.5 pt-0.5">
            <input
              type="number"
              min="0"
              aria-label={`Harga sementara PO ${it.name}`}
              value={editingPriceValue}
              onChange={(e) => setEditingPriceValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitEditingPrice(lineKey);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditingPriceKey(null);
                }
              }}
              className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-bakery-400 bg-white text-xs font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
            />
            <button
              type="button"
              onClick={() => commitEditingPrice(lineKey)}
              aria-label={`Simpan harga sementara PO ${it.name}`}
              className="px-2 py-1 rounded-lg bg-bakery-600 hover:bg-bakery-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
            >
              <Check className="w-3 h-3" />
              <span>OK</span>
            </button>
            <button
              type="button"
              onClick={() => setEditingPriceKey(null)}
              aria-label={`Batal edit harga PO ${it.name}`}
              className="p-1 rounded-lg bg-white border border-stone-200 text-stone-500 hover:text-stone-800"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {isTempPrice && !isEditingThisPrice && masterProd && (
          <div className="flex items-center justify-between gap-2 text-[10px] text-amber-800 bg-amber-50/80 px-2 py-1 rounded-lg tabular-nums">
            <span>Harga sementara (normal {formatRupiah(masterProd.price)})</span>
            <button
              type="button"
              onClick={() => handleSetItemPrice(lineKey, Number(masterProd.price))}
              className="inline-flex items-center gap-0.5 font-bold text-amber-900 hover:underline shrink-0"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Reset</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const cartPackSections = groupOrderItemsByPack(items);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="po-modal-title"
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
    >
      <div
        className={`bg-stone-100 rounded-2xl w-full ${
          isMobileMode ? 'max-w-[430px]' : 'max-w-6xl'
        } h-[94vh] sm:h-[90vh] flex flex-col shadow-2xl border border-stone-200 overflow-hidden`}
      >
        {/* Header Bar */}
        <div className="bg-white px-4 py-3 border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {isEditing && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                  <Pencil className="w-3 h-3" />
                  Edit PO
                </span>
              )}
              <h3 id="po-modal-title" className="font-bold text-stone-900 text-sm sm:text-base truncate">
                {isEditing ? `Edit Pre-Order ${editingPO?.id}` : 'Buat Pre-Order (PO) Baru'}
              </h3>
            </div>
            <p className="text-[11px] text-stone-500 truncate">
              Pilih menu di kiri — bisa pisah packaging dalam 1 bayar via &quot;+ Pisah Packaging&quot;
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal Pre-Order"
            className="p-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Kasir-Style Split Workspace */}
        <form
          onSubmit={handleSubmit}
          className={`flex-1 min-h-0 p-3 sm:p-5 relative ${
            isMobileMode
              ? 'overflow-y-auto'
              : 'overflow-y-auto lg:overflow-hidden lg:flex lg:flex-col'
          }`}
        >
          <div
            className={`grid gap-4 sm:gap-5 ${
              isMobileMode
                ? 'grid-cols-1'
                : 'grid-cols-1 lg:grid-cols-12 lg:flex-1 lg:min-h-0'
            }`}
          >
            {/* Left: Kasir-Style Product Catalog */}
            <div
              className={`${
                isMobileMode
                  ? ''
                  : 'lg:col-span-7 xl:col-span-8 lg:h-full lg:overflow-y-auto lg:pr-1'
              } space-y-3 sm:space-y-4`}
            >
              {splitPackEnabled && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-amber-950 font-semibold">
                    Mode Pisah Packaging aktif · Klik menu untuk masuk ke:{' '}
                    <strong className="text-bakery-700">{activePackName}</strong>
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {packNames.map((name, idx) => (
                      <button
                        key={`catalog-pack-${idx}`}
                        type="button"
                        onClick={() => setActivePackIdx(idx)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold transition ${
                          idx === safeActivePackIdx
                            ? 'bg-bakery-600 text-white'
                            : 'bg-white border border-amber-200 text-amber-900 hover:bg-amber-100'
                        }`}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Cari produk Pre-Order"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari roti, pastry, kue untuk PO..."
                    className="w-full pl-9 pr-4 py-2 sm:py-2.5 rounded-xl border border-stone-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-bakery-500"
                  />
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`px-3 py-1.5 sm:py-2 rounded-xl text-xs font-semibold shrink-0 transition ${
                        category === cat
                          ? 'bg-bakery-600 text-white'
                          : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div
                className={`grid gap-2.5 sm:gap-3.5 ${
                  isMobileMode ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4'
                }`}
              >
                {filteredProducts.length === 0 ? (
                  <div className="col-span-full py-10 text-center text-xs text-stone-400 bg-white rounded-2xl border border-stone-200">
                    Produk tidak ditemukan.
                  </div>
                ) : (
                  filteredProducts.map((p) => {
                    const fallback = getProductFallbackImage(p.name, p.category);
                    const totalProdQty = items
                      .filter((c) => c.id === p.id)
                      .reduce((s, c) => s + Number(c.qty), 0);
                    const activePackQty = splitPackEnabled
                      ? items.find(
                          (c) => getLineKey(c.id, c.packGroup) === getLineKey(p.id, activePackName)
                        )?.qty || 0
                      : totalProdQty;
                    const readyStock = Number(p.stock) || 0;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleAddProduct(p)}
                        className={`text-left bg-white rounded-2xl overflow-hidden border ${
                          totalProdQty > 0
                            ? 'border-bakery-500 ring-1 ring-bakery-400'
                            : 'border-stone-200/80'
                        } hover:border-bakery-400 transition flex flex-col active:scale-[0.98]`}
                      >
                        <div className="relative w-full h-24 sm:h-28 bg-stone-100 overflow-hidden">
                          <img
                            src={p.image || fallback}
                            onError={(e) => {
                              e.currentTarget.src = fallback;
                            }}
                            referrerPolicy="no-referrer"
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                          <span
                            className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                              readyStock <= 0
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-white/95 text-stone-800'
                            }`}
                          >
                            {readyStock <= 0 ? 'Made by Order' : `Stok: ${readyStock}`}
                          </span>
                          {totalProdQty > 0 && (
                            <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-bakery-600 text-white text-[10px] font-bold tabular-nums">
                              {splitPackEnabled
                                ? activePackQty > 0
                                  ? `${activePackQty}x (${activePackName})`
                                  : `Total ${totalProdQty}x`
                                : `${totalProdQty}x di PO`}
                            </span>
                          )}
                        </div>
                        <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between">
                          <div>
                            <p className="font-bold text-stone-900 text-xs leading-snug line-clamp-2 min-h-[2rem]">
                              {p.name}
                            </p>
                            <p className="text-[10px] text-stone-400 mt-0.5">{p.category}</p>
                          </div>
                          <p className="font-extrabold text-bakery-700 text-xs sm:text-sm mt-1.5 tabular-nums">
                            {formatRupiah(p.price)}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Cart & Pre-Order Form Panel */}
            <div
              id="po-cart-panel"
              className={
                isMobileMode
                  ? ''
                  : 'lg:col-span-5 xl:col-span-4 lg:h-full lg:overflow-y-auto lg:pr-1'
              }
            >
              <div className="bg-white rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
                  <h4 className="font-bold text-stone-900 text-sm">
                    {isEditing ? `Item PO (${totalCartItems} pcs)` : `Keranjang PO (${totalCartItems} pcs)`}
                  </h4>
                  <div className="flex items-center gap-2 shrink-0">
                    {!splitPackEnabled ? (
                      <button
                        type="button"
                        onClick={handleEnableSplitPackaging}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[11px] font-bold text-amber-900 transition"
                      >
                        <PackagePlus className="w-3.5 h-3.5 text-bakery-600" />
                        <span>+ Pisah Packaging</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleMergePackaging}
                        className="text-[11px] font-semibold text-stone-500 hover:text-stone-800 hover:underline"
                      >
                        Gabung 1 Paket
                      </button>
                    )}
                    {items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setItems([])}
                        className="text-xs font-semibold text-rose-600 hover:underline"
                      >
                        Kosongkan
                      </button>
                    )}
                  </div>
                </div>

                {/* Split Packaging Tabs */}
                {splitPackEnabled && (
                  <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-2 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-950">
                        <Layers className="w-3.5 h-3.5 text-bakery-600" />
                        <span>Pilih Packaging Aktif (1 Pembayaran):</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleAddPackTab}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-[10px] font-bold text-amber-900"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Tambah Paket</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {packNames.map((name, idx) => {
                        const isActive = idx === safeActivePackIdx;
                        const stat = packStats.get(name.toLowerCase()) || { pcs: 0, subtotal: 0 };
                        const isRenaming = editingPackIdx === idx;
                        if (isRenaming) {
                          return (
                            <div
                              key={`pack-edit-${idx}`}
                              className="flex items-center gap-1 bg-white border border-bakery-400 rounded-lg px-1.5 py-0.5"
                            >
                              <input
                                type="text"
                                aria-label={`Nama packaging ${idx + 1}`}
                                value={editingPackName}
                                onChange={(e) => setEditingPackName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitRenamePack(idx);
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setEditingPackIdx(null);
                                  }
                                }}
                                autoFocus
                                className="w-24 text-[11px] font-bold text-stone-900 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => commitRenamePack(idx)}
                                aria-label="Simpan nama packaging"
                                className="text-emerald-700 hover:text-emerald-900 p-0.5"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        }
                        return (
                          <div
                            key={`pack-tab-${idx}-${name}`}
                            className={`inline-flex items-center rounded-lg border text-[11px] transition ${
                              isActive
                                ? 'bg-bakery-600 border-bakery-600 text-white'
                                : 'bg-white border-stone-200 text-stone-700 hover:border-bakery-300'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setActivePackIdx(idx)}
                              className="px-2 py-1 font-bold inline-flex items-center gap-1 tabular-nums"
                            >
                              <span>{name}</span>
                              <span className={isActive ? 'text-bakery-100' : 'text-stone-400'}>
                                ({stat.pcs})
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => startRenamePack(idx)}
                              aria-label={`Ubah nama ${name}`}
                              title="Ubah nama packaging"
                              className={`p-1 ${
                                isActive
                                  ? 'text-bakery-100 hover:text-white'
                                  : 'text-stone-400 hover:text-stone-700'
                              }`}
                            >
                              <Pencil className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemovePackTab(idx)}
                              aria-label={`Hapus packaging ${name}`}
                              title="Hapus packaging ini"
                              className={`pr-1.5 py-1 ${
                                isActive
                                  ? 'text-bakery-100 hover:text-white'
                                  : 'text-stone-400 hover:text-rose-600'
                              }`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Selected Items */}
                <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                  {items.length === 0 ? (
                    <p className="py-5 text-center text-xs text-stone-400 bg-stone-50 rounded-xl border border-dashed border-stone-200">
                      {splitPackEnabled
                        ? `Klik foto produk di kiri untuk menambah ke "${activePackName}"`
                        : 'Klik foto produk untuk menambah item Pre-Order'}
                    </p>
                  ) : !splitPackEnabled ? (
                    items.map((it) => renderCartLine(it))
                  ) : (
                    cartPackSections.map((sec, sIdx) => {
                      const matchingTabIdx = packNames.findIndex(
                        (n) => n.toLowerCase() === sec.packName.toLowerCase()
                      );
                      return (
                        <div
                          key={`cart-sec-${sIdx}-${sec.packName}`}
                          className="rounded-xl border border-stone-200/80 p-2 space-y-1.5 bg-white"
                        >
                          <div className="flex items-center justify-between gap-2 px-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (matchingTabIdx >= 0) setActivePackIdx(matchingTabIdx);
                              }}
                              className="text-[11px] font-extrabold text-amber-900 hover:text-bakery-700 truncate"
                            >
                              Packaging: {sec.packName || activePackName}
                            </button>
                            <span className="text-[11px] font-bold text-stone-600 tabular-nums shrink-0">
                              {sec.totalPcs} pcs · {formatRupiah(sec.subtotal)}
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {sec.items.map((it) => renderCartLine(it))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Customer & Schedule */}
                <div className="space-y-2.5 pt-2.5 border-t border-stone-100 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="po-customer" className="block text-stone-500 font-semibold mb-1">
                        Nama Pelanggan *
                      </label>
                      <CustomerAutocomplete
                        id="po-customer"
                        required
                        value={customer}
                        onChange={setCustomer}
                        onSelectCustomer={(picked) => {
                          setCustomer(picked.name);
                          if (picked.phone) setPhone(picked.phone);
                        }}
                        summaries={customerSummaries}
                        placeholder="Nama pemesan..."
                      />
                    </div>
                    <div>
                      <label htmlFor="po-phone" className="block text-stone-500 font-semibold mb-1">
                        No. HP / WA
                      </label>
                      <input
                        id="po-phone"
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0812..."
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="po-due-date" className="block text-stone-500 font-semibold mb-1">
                        Tanggal Ambil / Kirim *
                      </label>
                      <input
                        id="po-due-date"
                        type="date"
                        required
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="po-note" className="block text-stone-500 font-semibold mb-1">
                        Catatan Pesanan
                      </label>
                      <input
                        id="po-note"
                        type="text"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Box pita / ucapan..."
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label
                        htmlFor="po-production-group-date"
                        className="block text-stone-500 font-semibold"
                      >
                        Kloter Produksi — Pilih Tanggal (Opsional)
                      </label>
                      {productionGroup && (
                        <button
                          type="button"
                          onClick={() => setProductionGroup('')}
                          className="text-[11px] font-semibold text-stone-500 hover:text-stone-800"
                        >
                          Hapus kloter
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id="po-production-group-date"
                        type="date"
                        value={kloterDateValue}
                        onChange={(e) =>
                          setProductionGroup(formatKloterFromDate(e.target.value))
                        }
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
                      />
                      <span
                        className={`px-2.5 py-2 rounded-xl border text-xs font-bold tabular-nums shrink-0 ${
                          productionGroup
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-stone-50 border-stone-200 text-stone-400'
                        }`}
                      >
                        {productionGroup || 'KLO-......'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {dueDateKloterCode && (
                        <button
                          type="button"
                          onClick={() => setProductionGroup(dueDateKloterCode)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap tabular-nums ${
                            productionGroup === dueDateKloterCode
                              ? 'bg-bakery-600 border-bakery-600 text-white'
                              : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-bakery-50'
                          }`}
                        >
                          Tgl Ambil ({dueDateKloterCode})
                        </button>
                      )}
                      {todayKloterCode && todayKloterCode !== dueDateKloterCode && (
                        <button
                          type="button"
                          onClick={() => setProductionGroup(todayKloterCode)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap tabular-nums ${
                            productionGroup === todayKloterCode
                              ? 'bg-bakery-600 border-bakery-600 text-white'
                              : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-bakery-50'
                          }`}
                        >
                          Hari Ini ({todayKloterCode})
                        </button>
                      )}
                      {existingGroupCodes
                        .filter((g) => g !== dueDateKloterCode && g !== todayKloterCode)
                        .map((g) => {
                          const active =
                            productionGroup.trim().toLowerCase() === g.toLowerCase();
                          return (
                            <button
                              key={g}
                              type="button"
                              onClick={() => setProductionGroup(g)}
                              className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap tabular-nums ${
                                active
                                  ? 'bg-bakery-600 border-bakery-600 text-white'
                                  : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-bakery-50'
                              }`}
                            >
                              {g}
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="po-discount" className="block text-stone-500 font-semibold mb-1">
                        Diskon (Rp)
                      </label>
                      <input
                        id="po-discount"
                        type="number"
                        min="0"
                        value={discount}
                        onChange={(e) => setDiscount(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="po-shipping" className="block text-stone-500 font-semibold mb-1">
                        Ongkir (Rp)
                      </label>
                      <input
                        id="po-shipping"
                        type="number"
                        min="0"
                        value={shippingFee}
                        onChange={(e) => setShippingFee(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="po-dp" className="block text-stone-500 font-semibold mb-1">
                        {isEditing ? 'Total Terbayar (Rp)' : 'DP Awal (Rp)'}
                      </label>
                      <input
                        id="po-dp"
                        type="number"
                        min="0"
                        value={dp}
                        onChange={(e) => setDp(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="po-dp-method" className="block text-stone-500 font-semibold mb-1">
                        {isEditing ? 'Metode Penyesuaian' : 'Metode DP'}
                      </label>
                      <select
                        id="po-dp-method"
                        value={dpMethod}
                        onChange={(e) => setDpMethod(e.target.value as PaymentMethod)}
                        className="w-full px-2.5 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-bakery-500"
                      >
                        <option value="QRIS">QRIS (Saldo GoPay)</option>
                      </select>
                    </div>
                  </div>

                  {isEditing && paidDelta !== 0 && (
                    <p
                      className={`text-[11px] font-semibold px-2.5 py-1.5 rounded-lg tabular-nums ${
                        paidDelta > 0
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      Selisih bayar {paidDelta > 0 ? `+${formatRupiah(paidDelta)}` : formatRupiah(paidDelta)}{' '}
                      otomatis tercatat di Arus Kas.
                    </p>
                  )}
                </div>

                {/* Totals Box */}
                <div className="bg-stone-50 rounded-xl p-3 space-y-1 text-xs tabular-nums border border-stone-100">
                  <div className="flex justify-between text-stone-500">
                    <span>Subtotal</span>
                    <span>{formatRupiah(totals.subtotal)}</span>
                  </div>
                  {totals.discount > 0 && (
                    <div className="flex justify-between text-rose-600">
                      <span>Diskon</span>
                      <span>-{formatRupiah(totals.discount)}</span>
                    </div>
                  )}
                  {totals.shippingFee > 0 && (
                    <div className="flex justify-between text-stone-700">
                      <span>Ongkir</span>
                      <span>{formatRupiah(totals.shippingFee)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-extrabold text-stone-900 text-sm pt-1 border-t border-stone-200">
                    <span>Total PO</span>
                    <span>{formatRupiah(totals.total)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>{isEditing ? 'Terbayar' : 'DP'}</span>
                    <span>{formatRupiah(totals.dp)}</span>
                  </div>
                  <div
                    className={`flex justify-between font-bold ${
                      totals.remaining > 0 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    <span>Sisa Tagihan</span>
                    <span>{totals.remaining > 0 ? formatRupiah(totals.remaining) : 'LUNAS'}</span>
                  </div>
                </div>

                {/* Submit / Cancel */}
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-600"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 px-4 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white font-bold text-xs sm:text-sm shadow-sm transition"
                  >
                    {isEditing ? 'Simpan Perubahan PO' : 'Simpan Pre-Order'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {totalCartItems > 0 && (
            <div
              className={`${
                isMobileMode ? 'flex' : 'flex lg:hidden'
              } sticky bottom-2 inset-x-0 z-20 mt-3`}
            >
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById('po-cart-panel')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="w-full py-2.5 px-3.5 rounded-2xl bg-stone-900 border border-stone-700/70 text-white shadow-xl flex items-center justify-between gap-3 text-xs font-bold"
              >
                <span className="flex items-center gap-2 tabular-nums">
                  <ShoppingBag className="w-4 h-4 text-bakery-400" />
                  <span>
                    {totalCartItems} item · {formatRupiah(totals.total)}
                  </span>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-bakery-600 text-white text-[11px]">
                  Ke Keranjang PO &darr;
                </span>
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
