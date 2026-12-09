import React, { useEffect, useMemo, useState } from 'react';
import { Check, Pencil, RotateCcw, Search, ShoppingBag, Trash2, X } from 'lucide-react';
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
  normalizePOPayments,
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
  const [discount, setDiscount] = useState('0');
  const [shippingFee, setShippingFee] = useState('0');
  const [dp, setDp] = useState('0');
  const [dpMethod, setDpMethod] = useState<PaymentMethod>('Transfer');
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setSearch('');
    setCategory('Semua');
    setEditingPriceId(null);
    setEditingPriceValue('');
    if (editingPO) {
      const inferredOngkir =
        editingPO.shippingFee !== undefined
          ? Number(editingPO.shippingFee) || 0
          : Math.max(
              0,
              (Number(editingPO.total) || 0) -
                Math.max(0, (Number(editingPO.subtotal) || 0) - (Number(editingPO.discount) || 0))
            );
      const paymentHistory = normalizePOPayments(editingPO.payments);
      const lastPaymentMethod = paymentHistory[paymentHistory.length - 1]?.method;
      const initialMethod: PaymentMethod =
        lastPaymentMethod === 'Tunai' || lastPaymentMethod === 'QRIS' || lastPaymentMethod === 'Transfer'
          ? lastPaymentMethod
          : 'Transfer';

      const tomorrowStr = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const rawDue = safeText(editingPO.dueDate, '');
      const validDue = /^\d{4}-\d{2}-\d{2}/.test(rawDue) ? rawDue.slice(0, 10) : tomorrowStr;

      setCustomer(safeText(editingPO.customer, ''));
      setPhone(safeText(editingPO.phone, ''));
      setDueDate(validDue);
      setNote(safeText(editingPO.note, ''));
      setProductionGroup(normalizeProductionGroup(editingPO.productionGroup));
      setItems(sanitizeOrderItems(editingPO.items));
      setDiscount(String(Number(editingPO.discount) || 0));
      setShippingFee(String(inferredOngkir));
      setDp(String(Number(editingPO.paidAmount) || 0));
      setDpMethod(initialMethod);
    } else {
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      setCustomer('');
      setPhone('');
      setDueDate(tomorrow);
      setNote('');
      setProductionGroup('');
      setItems([]);
      setDiscount('0');
      setShippingFee('0');
      setDp('0');
      setDpMethod('Transfer');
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

  const handleAddProduct = (prod: Product) => {
    setItems((prev) => {
      const existing = prev.find((x) => x.id === prod.id);
      if (existing) {
        return prev.map((x) => (x.id === prod.id ? { ...x, qty: x.qty + 1 } : x));
      }
      return [...prev, { id: prod.id, name: prod.name, price: Number(prod.price), qty: 1 }];
    });
  };

  const handleDeltaQty = (productId: string, delta: number) => {
    setItems((prev) =>
      prev.flatMap((it) => {
        if (it.id !== productId) return [it];
        const nextQty = Number(it.qty) + delta;
        if (nextQty <= 0) return [];
        return [{ ...it, qty: nextQty }];
      })
    );
  };

  const handleSetQty = (productId: string, rawVal: string) => {
    const parsed = Math.floor(Number(rawVal));
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setItems((prev) => prev.map((it) => (it.id === productId ? { ...it, qty: parsed } : it)));
  };

  const handleSetItemPrice = (productId: string, nextPrice: number) => {
    if (!Number.isFinite(nextPrice) || nextPrice < 0) return;
    const cleanPrice = Math.round(nextPrice);
    setItems((prev) => prev.map((it) => (it.id === productId ? { ...it, price: cleanPrice } : it)));
  };

  const startEditingPrice = (it: OrderLineItem) => {
    setEditingPriceId(it.id);
    setEditingPriceValue(String(it.price));
  };

  const commitEditingPrice = (productId: string) => {
    const parsed = Number(editingPriceValue);
    if (Number.isFinite(parsed) && parsed >= 0) {
      handleSetItemPrice(productId, parsed);
    }
    setEditingPriceId(null);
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
    onSave({
      poId: editingPO?.id,
      customer: customer.trim(),
      phone: phone.trim(),
      dueDate,
      note: note.trim(),
      productionGroup: normalizeProductionGroup(productionGroup),
      items,
      discount: totals.discount,
      shippingFee: totals.shippingFee,
      dp: totals.dp,
      dpMethod,
    });
  };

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
              Pilih menu seperti Kasir di kiri, lalu lengkapi jadwal, ongkir &amp; DP di kanan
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
          className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 relative"
        >
          <div
            className={`grid gap-4 sm:gap-5 ${
              isMobileMode ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
            }`}
          >
            {/* Left: Kasir-Style Product Catalog */}
            <div
              className={`${
                isMobileMode ? '' : 'lg:col-span-7 xl:col-span-8'
              } space-y-3 sm:space-y-4`}
            >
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
                    const inCartQty = items.find((c) => c.id === p.id)?.qty || 0;
                    const readyStock = Number(p.stock) || 0;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleAddProduct(p)}
                        className={`text-left bg-white rounded-2xl overflow-hidden border ${
                          inCartQty > 0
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
                          {inCartQty > 0 && (
                            <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-bakery-600 text-white text-[10px] font-bold tabular-nums">
                              {inCartQty}x di PO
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
            <div id="po-cart-panel" className={isMobileMode ? '' : 'lg:col-span-5 xl:col-span-4'}>
              <div className="bg-white rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 space-y-3.5 sticky top-0">
                <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
                  <h4 className="font-bold text-stone-900 text-sm">
                    {isEditing ? `Item PO (${totalCartItems} pcs)` : 'Keranjang Pre-Order'}
                  </h4>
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

                {/* Selected Items */}
                <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                  {items.length === 0 ? (
                    <p className="py-5 text-center text-xs text-stone-400 bg-stone-50 rounded-xl border border-dashed border-stone-200">
                      Klik foto produk untuk menambah item Pre-Order
                    </p>
                  ) : (
                    items.map((it) => {
                      const masterProd = safeProducts.find((p) => p.id === it.id);
                      const isTempPrice =
                        masterProd !== undefined && Number(it.price) !== Number(masterProd.price);
                      const isEditingThisPrice = editingPriceId === it.id;

                      return (
                        <div
                          key={it.id}
                          className="bg-stone-50 p-2 rounded-xl border border-stone-100 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="font-bold text-stone-900 text-xs truncate">{it.name}</p>
                              {!isEditingThisPrice && (
                                <div className="flex items-center gap-1.5 flex-wrap tabular-nums text-[11px]">
                                  <span
                                    className={
                                      isTempPrice ? 'text-amber-700 font-semibold' : 'text-stone-500'
                                    }
                                  >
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
                                onClick={() => handleDeltaQty(it.id, -1)}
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
                                onChange={(e) => handleSetQty(it.id, e.target.value)}
                                className="w-11 h-7 rounded-lg bg-white border border-stone-200 text-center font-bold text-xs tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => handleDeltaQty(it.id, 1)}
                                aria-label={`Tambah jumlah PO ${it.name}`}
                                className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-xs hover:bg-stone-100"
                              >
                                +
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setItems((prev) => prev.filter((x) => x.id !== it.id))
                                }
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
                                    commitEditingPrice(it.id);
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setEditingPriceId(null);
                                  }
                                }}
                                className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-bakery-400 bg-white text-xs font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
                              />
                              <button
                                type="button"
                                onClick={() => commitEditingPrice(it.id)}
                                aria-label={`Simpan harga sementara PO ${it.name}`}
                                className="px-2 py-1 rounded-lg bg-bakery-600 hover:bg-bakery-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <Check className="w-3 h-3" />
                                <span>OK</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPriceId(null)}
                                aria-label={`Batal edit harga PO ${it.name}`}
                                className="p-1 rounded-lg bg-white border border-stone-200 text-stone-500 hover:text-stone-800"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          {isTempPrice && !isEditingThisPrice && masterProd && (
                            <div className="flex items-center justify-between gap-2 text-[10px] text-amber-800 bg-amber-50/80 px-2 py-1 rounded-lg tabular-nums">
                              <span>
                                Harga sementara (normal {formatRupiah(masterProd.price)})
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleSetItemPrice(it.id, Number(masterProd.price))
                                }
                                className="inline-flex items-center gap-0.5 font-bold text-amber-900 hover:underline shrink-0"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                <span>Reset</span>
                              </button>
                            </div>
                          )}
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
                        className="w-full px-2.5 py-2 rounded-xl border border-stone-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
                      >
                        <option value="Transfer">Transfer</option>
                        <option value="QRIS">QRIS</option>
                        <option value="Tunai">Tunai</option>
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
