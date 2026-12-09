import React, { useMemo, useState } from 'react';
import { Check, MessageCircle, Pencil, Printer, RotateCcw, Search, ShoppingBag, X } from 'lucide-react';
import type { BrandConfig, CustomerRecord, OrderLineItem, PaymentMethod, PreOrder, Product, Sale } from '../../types/erp';
import {
  buildSaleWhatsAppMessage,
  buildWhatsAppUrl,
  deriveCustomerSummaries,
  resolveCustomerPhone,
} from '../../utils/crmLogic';
import { calculateCartTotals } from '../../utils/erpLogic';
import { formatDate, formatRupiah, getProductFallbackImage } from '../../utils/format';
import { CustomerAutocomplete } from '../common/CustomerAutocomplete';

interface POSViewProps {
  products: Product[];
  sales: Sale[];
  preorders: PreOrder[];
  customers: CustomerRecord[];
  brand: BrandConfig;
  cart: OrderLineItem[];
  isMobileMode: boolean;
  onAddToCart: (productId: string) => void;
  onUpdateCartQty: (productId: string, delta: number) => void;
  onUpdateCartPrice: (productId: string, nextPrice: number) => void;
  onClearCart: () => void;
  onPrintSale: (sale: Sale) => void;
  onCheckout: (params: {
    customer: string;
    customerPhone?: string;
    payment: PaymentMethod;
    discount: number;
    shippingFee: number;
    cashReceived: number;
  }) => boolean;
}

const CATEGORIES = ['Semua', 'Roti', 'Pastry', 'Kue', 'Minuman'];

export const POSView: React.FC<POSViewProps> = ({
  products,
  sales,
  preorders,
  customers,
  brand,
  cart,
  isMobileMode,
  onAddToCart,
  onUpdateCartQty,
  onUpdateCartPrice,
  onClearCart,
  onPrintSale,
  onCheckout,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Semua');
  const [customer, setCustomer] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discount, setDiscount] = useState('0');
  const [shippingFee, setShippingFee] = useState('0');
  const [payment, setPayment] = useState<PaymentMethod>('QRIS');
  const [cashReceived, setCashReceived] = useState('');
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState('');

  const customerSummaries = useMemo(
    () => deriveCustomerSummaries(customers, sales, preorders),
    [customers, sales, preorders]
  );

  const startEditingPrice = (item: OrderLineItem) => {
    setEditingPriceId(item.id);
    setEditingPriceValue(String(item.price));
  };

  const commitEditingPrice = (productId: string) => {
    const parsed = Number(editingPriceValue);
    if (Number.isFinite(parsed) && parsed >= 0) {
      onUpdateCartPrice(productId, parsed);
    }
    setEditingPriceId(null);
  };

  const filteredProducts = products.filter(
    (p) =>
      (category === 'Semua' || p.category === category) &&
      p.name.toLowerCase().includes(search.toLowerCase())
  );

  const totals = calculateCartTotals(
    cart,
    Number(discount) || 0,
    Number(cashReceived) || 0,
    Number(shippingFee) || 0
  );

  const handleCheckout = () => {
    const success = onCheckout({
      customer,
      customerPhone,
      payment,
      discount: totals.discount,
      shippingFee: totals.shippingFee,
      cashReceived: Number(cashReceived) || 0,
    });
    if (success) {
      setCustomer('');
      setCustomerPhone('');
      setDiscount('0');
      setShippingFee('0');
      setCashReceived('');
      setEditingPriceId(null);
    }
  };

  const totalCartItems = cart.reduce((sum, c) => sum + Number(c.qty), 0);

  return (
    <div className={`grid gap-4 sm:gap-5 ${isMobileMode ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'}`}>
      {/* Left: Product Catalog */}
      <div className={`${isMobileMode ? '' : 'lg:col-span-7 xl:col-span-8'} space-y-3 sm:space-y-4`}>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Cari produk kasir"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari roti, pastry, kue..."
              className="w-full pl-9 pr-4 py-2 sm:py-2.5 rounded-xl border border-stone-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-bakery-500"
            />
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {CATEGORIES.map((cat) => (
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
              const out = Number(p.stock) <= 0;
              const fallback = getProductFallbackImage(p.name, p.category);
              const inCartQty = cart.find((c) => c.id === p.id)?.qty || 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={out}
                  onClick={() => onAddToCart(p.id)}
                  className={`text-left bg-white rounded-2xl overflow-hidden border ${
                    inCartQty > 0 ? 'border-bakery-500 ring-1 ring-bakery-400' : 'border-stone-200/80'
                  } hover:border-bakery-400 transition flex flex-col ${
                    out ? 'opacity-50 cursor-not-allowed' : 'active:scale-[0.98]'
                  }`}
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
                        out ? 'bg-rose-600 text-white' : 'bg-white/95 text-stone-800'
                      }`}
                    >
                      {out ? 'Habis' : `Stok: ${p.stock}`}
                    </span>
                    {inCartQty > 0 && (
                      <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-bakery-600 text-white text-[10px] font-bold tabular-nums">
                        {inCartQty}x di keranjang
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

      {/* Right: Cart & Checkout */}
      <div id="pos-cart-panel" className={isMobileMode ? '' : 'lg:col-span-5 xl:col-span-4'}>
        <div className="bg-white rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 space-y-3.5 sm:space-y-4 sticky top-20">
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <h3 className="font-bold text-stone-900 text-sm">Keranjang Kasir</h3>
            <button
              type="button"
              onClick={onClearCart}
              className="text-xs font-semibold text-rose-600 hover:underline"
            >
              Kosongkan
            </button>
          </div>

          <div className="space-y-2.5 max-h-64 overflow-y-auto">
            {cart.length === 0 ? (
              <p className="py-6 text-center text-xs text-stone-400">
                Klik foto produk untuk menambah pesanan
              </p>
            ) : (
              cart.map((c) => {
                const masterProd = products.find((p) => p.id === c.id);
                const isTempPrice =
                  masterProd !== undefined && Number(c.price) !== Number(masterProd.price);
                const isEditingThisPrice = editingPriceId === c.id;
                return (
                  <div
                    key={c.id}
                    className="bg-stone-50 p-2.5 rounded-xl space-y-1.5 border border-stone-100"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-stone-900 text-xs truncate">{c.name}</p>
                        {!isEditingThisPrice && (
                          <div className="flex items-center gap-1.5 flex-wrap tabular-nums">
                            <span
                              className={`text-[11px] font-semibold ${
                                isTempPrice ? 'text-amber-700' : 'text-stone-500'
                              }`}
                            >
                              {formatRupiah(c.price)}
                            </span>
                            <button
                              type="button"
                              onClick={() => startEditingPrice(c)}
                              aria-label={`Edit harga sementara ${c.name}`}
                              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-bakery-700 hover:underline"
                            >
                              <Pencil className="w-2.5 h-2.5" />
                              <span>Ubah harga</span>
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateCartQty(c.id, -1)}
                          aria-label={`Kurangi jumlah ${c.name}`}
                          className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-xs"
                        >
                          -
                        </button>
                        <span className="w-6 text-center font-bold text-xs tabular-nums">
                          {c.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateCartQty(c.id, 1)}
                          aria-label={`Tambah jumlah ${c.name}`}
                          className="w-7 h-7 rounded-lg bg-white border border-stone-200 font-bold text-xs"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {isEditingThisPrice && (
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="number"
                          min="0"
                          aria-label={`Harga sementara ${c.name}`}
                          value={editingPriceValue}
                          onChange={(e) => setEditingPriceValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitEditingPrice(c.id);
                            } else if (e.key === 'Escape') {
                              setEditingPriceId(null);
                            }
                          }}
                          className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-bakery-400 bg-white text-xs font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
                        />
                        <button
                          type="button"
                          onClick={() => commitEditingPrice(c.id)}
                          aria-label={`Simpan harga sementara ${c.name}`}
                          className="px-2 py-1 rounded-lg bg-bakery-600 hover:bg-bakery-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          <span>OK</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPriceId(null)}
                          aria-label={`Batal edit harga ${c.name}`}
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
                          onClick={() => onUpdateCartPrice(c.id, Number(masterProd.price))}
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

          <div className="space-y-2.5 pt-3 border-t border-stone-100 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label htmlFor="pos-customer" className="block text-stone-500 font-semibold mb-1">
                  Nama Pelanggan
                </label>
                <CustomerAutocomplete
                  id="pos-customer"
                  value={customer}
                  onChange={setCustomer}
                  onSelectCustomer={(picked) => {
                    setCustomer(picked.name);
                    if (picked.phone) setCustomerPhone(picked.phone);
                  }}
                  summaries={customerSummaries}
                  placeholder="Pelanggan Umum / ketik nama..."
                />
              </div>
              <div>
                <label
                  htmlFor="pos-customer-phone"
                  className="block text-stone-500 font-semibold mb-1"
                >
                  No. WhatsApp (Opsional)
                </label>
                <input
                  id="pos-customer-phone"
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="0812..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="pos-discount" className="block text-stone-500 font-semibold mb-1">
                  Diskon (Rp)
                </label>
                <input
                  id="pos-discount"
                  type="number"
                  min="0"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
                />
              </div>
              <div>
                <label htmlFor="pos-shipping" className="block text-stone-500 font-semibold mb-1">
                  Ongkir (Rp)
                </label>
                <input
                  id="pos-shipping"
                  type="number"
                  min="0"
                  value={shippingFee}
                  onChange={(e) => setShippingFee(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pos-payment" className="block text-stone-500 font-semibold mb-1">
                Metode Bayar
              </label>
              <select
                id="pos-payment"
                value={payment}
                onChange={(e) => setPayment(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs font-semibold bg-stone-50 text-stone-800 focus:outline-none focus:ring-2 focus:ring-bakery-500"
              >
                <option value="QRIS">QRIS — Masuk Saldo GoPay</option>
              </select>
              <p className="text-[10px] text-stone-500 mt-1">
                Semua transaksi dicatat via QRIS ke 1 kas Saldo GoPay.
              </p>
            </div>

            {payment === 'Tunai' && (
              <div>
                <label
                  htmlFor="pos-cash-received"
                  className="block text-stone-500 font-semibold mb-1"
                >
                  Uang Diterima (Rp)
                </label>
                <input
                  id="pos-cash-received"
                  type="number"
                  min="0"
                  value={cashReceived}
                  onChange={(e) => setCashReceived(e.target.value)}
                  placeholder="Masukkan nominal tunai..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
                />
                <p className="text-[11px] font-semibold text-emerald-700 mt-1 tabular-nums">
                  Kembalian: {formatRupiah(totals.change)}
                </p>
              </div>
            )}
          </div>

          <div className="bg-stone-50 rounded-xl p-3 space-y-1 text-xs tabular-nums">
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
              <span>Total Bayar</span>
              <span>{formatRupiah(totals.total)}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCheckout}
            className="w-full py-3 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white font-bold text-sm shadow-sm transition"
          >
            Bayar & Cetak Faktur
          </button>

          {sales.length > 0 && (
            <div className="pt-3 border-t border-stone-100 space-y-2">
              <p className="text-[11px] font-bold text-stone-500">Faktur Terakhir (Cetak Ulang)</p>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {sales.slice(0, 4).map((s) => {
                  const phone = resolveCustomerPhone(customers, s.customerPhone, s.customer);
                  const waUrl = phone
                    ? buildWhatsAppUrl(phone, buildSaleWhatsAppMessage(s, brand))
                    : '';
                  return (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 bg-stone-50 rounded-xl px-2.5 py-1.5 text-[11px] tabular-nums"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-stone-800 truncate">
                          {s.id} · {s.customer}
                        </p>
                        <p className="text-[10px] text-stone-500">
                          {formatRupiah(s.total)} · {formatDate(s.date)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Kirim struk ${s.id} ke WhatsApp`}
                            className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WA</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onPrintSale(s)}
                          aria-label={`Cetak faktur ${s.id}`}
                          className="px-2 py-1 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 font-semibold inline-flex items-center gap-1"
                        >
                          <Printer className="w-3 h-3" />
                          <span>Cetak</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {totalCartItems > 0 && (
        <div
          className={`${
            isMobileMode ? 'flex max-w-[410px] mx-auto' : 'flex lg:hidden'
          } fixed bottom-[58px] inset-x-2.5 z-20`}
        >
          <button
            type="button"
            onClick={() =>
              document
                .getElementById('pos-cart-panel')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
            className="w-full py-2.5 px-3.5 rounded-2xl bg-stone-900 border border-stone-700/70 text-white shadow-2xl flex items-center justify-between gap-3 text-xs font-bold"
          >
            <span className="flex items-center gap-2 tabular-nums">
              <ShoppingBag className="w-4 h-4 text-bakery-400" />
              <span>
                {totalCartItems} item · {formatRupiah(totals.total)}
              </span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-bakery-600 text-white text-[11px]">
              Ke Keranjang &darr;
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
