import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  History,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { BrandConfig, CustomerRecord, PreOrder, Sale } from '../../types/erp';
import {
  buildPOWhatsAppMessage,
  buildSaleWhatsAppMessage,
  buildWhatsAppUrl,
  deriveCustomerSummaries,
  type CustomerOrderHistoryEntry,
  type CustomerSummary,
} from '../../utils/crmLogic';
import { formatDate, formatRupiah } from '../../utils/format';

interface CustomersViewProps {
  customers: CustomerRecord[];
  sales: Sale[];
  preorders: PreOrder[];
  brand: BrandConfig;
  isMobileMode: boolean;
  onSaveCustomer: (payload: { id?: string; name: string; phone: string; note: string }) => void;
  onDeleteCustomer: (customer: CustomerRecord) => void;
  onBackfillFromHistory: () => void;
  onPrintPO: (po: PreOrder) => void;
  onOpenPayPO: (po: PreOrder) => void;
  onPrintSale: (sale: Sale) => void;
  onNotify: (msg: string, type: 'success' | 'error' | 'info') => void;
}

type FilterMode = 'all' | 'unpaid' | 'has_wa';

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  sales,
  preorders,
  brand,
  isMobileMode,
  onSaveCustomer,
  onDeleteCustomer,
  onBackfillFromHistory,
  onPrintPO,
  onOpenPayPO,
  onPrintSale,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerRecord | null>(null);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formNote, setFormNote] = useState('');

  const summaries = useMemo(
    () => deriveCustomerSummaries(customers, sales, preorders),
    [customers, sales, preorders]
  );

  const stats = useMemo(() => {
    const withWa = summaries.filter((c) => Boolean(c.waNumber)).length;
    const totalSpent = summaries.reduce((s, c) => s + c.totalSpent, 0);
    const totalUnpaid = summaries.reduce((s, c) => s + c.unpaidBalance, 0);
    return {
      totalCustomers: summaries.length,
      withWa,
      totalSpent,
      totalUnpaid,
    };
  }, [summaries]);

  const filteredSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return summaries.filter((c) => {
      if (filterMode === 'unpaid' && c.unpaidBalance <= 0) return false;
      if (filterMode === 'has_wa' && !c.waNumber) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.note.toLowerCase().includes(q) ||
        (qDigits ? c.waNumber.includes(qDigits) : false)
      );
    });
  }, [summaries, search, filterMode]);

  const openAddModal = () => {
    setEditingCustomer(null);
    setFormName('');
    setFormPhone('');
    setFormNote('');
    setIsModalOpen(true);
  };

  const openEditModal = (c: CustomerSummary) => {
    setEditingCustomer({
      id: c.id,
      name: c.name,
      phone: c.phone,
      note: c.note,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    });
    setFormName(c.name);
    setFormPhone(c.phone);
    setFormNote(c.note);
    setIsModalOpen(true);
  };

  const handleSubmitModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      onNotify('Nama pelanggan wajib diisi.', 'error');
      return;
    }
    onSaveCustomer({
      id: editingCustomer?.id,
      name: formName.trim(),
      phone: formPhone.trim(),
      note: formNote.trim(),
    });
    setIsModalOpen(false);
    setEditingCustomer(null);
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        onNotify(`Teks ${label} berhasil disalin!`, 'success');
        return;
      }
      onNotify('Clipboard browser tidak tersedia.', 'error');
    } catch {
      onNotify('Gagal menyalin teks ke clipboard.', 'error');
    }
  };

  const buildOrderMessage = (entry: CustomerOrderHistoryEntry): string => {
    if (entry.kind === 'po' && entry.preorder) {
      return buildPOWhatsAppMessage(entry.preorder, brand, 'bill');
    }
    if (entry.kind === 'pos' && entry.sale) {
      return buildSaleWhatsAppMessage(entry.sale, brand);
    }
    return '';
  };

  const buildCustomerQuickWaUrl = (c: CustomerSummary): string => {
    if (!c.waNumber) return '';
    const unpaidOrder = c.orders.find((o) => o.kind === 'po' && o.remaining > 0 && o.preorder);
    if (unpaidOrder?.preorder) {
      return buildWhatsAppUrl(c.phone, buildPOWhatsAppMessage(unpaidOrder.preorder, brand, 'bill'));
    }
    const storeName = brand.name || 'Toko Kami';
    const greeting = `Halo Kak *${c.name}*, terima kasih sudah berlangganan di *${storeName}*. Ada pesanan yang bisa kami bantu hari ini?`;
    return buildWhatsAppUrl(c.phone, greeting);
  };

  const renderOrderHistory = (c: CustomerSummary) => {
    if (c.orders.length === 0) {
      return (
        <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/70 text-xs text-stone-500">
          Belum ada riwayat transaksi untuk pelanggan ini.
        </div>
      );
    }

    return (
      <div className="space-y-2">
        <p className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
          Riwayat Transaksi ({c.orders.length})
        </p>
        <div className="space-y-2">
          {c.orders.map((ord) => {
            const msg = buildOrderMessage(ord);
            const waUrl = msg ? buildWhatsAppUrl(c.phone, msg) : '';
            const itemSummary = ord.items.map((it) => `${it.name} x${it.qty}`).join(', ');
            const isUnpaidPO = ord.kind === 'po' && ord.remaining > 0 && ord.status !== 'Dibatalkan';

            return (
              <div
                key={`${ord.kind}-${ord.id}`}
                className="p-2.5 sm:p-3 rounded-xl bg-stone-50 border border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs tabular-nums"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-extrabold text-stone-900">
                      {ord.kind === 'po' ? 'PO' : 'POS'} #{ord.id}
                    </span>
                    <span className="text-stone-400">·</span>
                    <span
                      className={`font-bold ${
                        ord.status === 'Dibatalkan'
                          ? 'text-stone-400'
                          : isUnpaidPO
                            ? 'text-rose-600'
                            : 'text-emerald-700'
                      }`}
                    >
                      {isUnpaidPO ? `Sisa ${formatRupiah(ord.remaining)}` : ord.status}
                    </span>
                    <span className="text-stone-400">·</span>
                    <span className="text-stone-500">{formatDate(ord.date)}</span>
                  </div>
                  {itemSummary && (
                    <p className="text-[11px] text-stone-600 truncate">{itemSummary}</p>
                  )}
                  <p className="text-[11px] font-semibold text-stone-700">
                    Total {formatRupiah(ord.total)} · {ord.paymentMethod}
                    {ord.dueDate ? ` · Ambil: ${ord.dueDate}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {ord.kind === 'po' && ord.preorder && (
                    <button
                      type="button"
                      onClick={() => onPrintPO(ord.preorder!)}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3" />
                      <span>Faktur</span>
                    </button>
                  )}
                  {ord.kind === 'pos' && ord.sale && (
                    <button
                      type="button"
                      onClick={() => onPrintSale(ord.sale!)}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3" />
                      <span>Struk</span>
                    </button>
                  )}
                  {isUnpaidPO && ord.preorder && (
                    <button
                      type="button"
                      onClick={() => onOpenPayPO(ord.preorder!)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                    >
                      Lunasi
                    </button>
                  )}
                  {waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>{isUnpaidPO ? 'Tagih WA' : 'Kirim WA'}</span>
                    </a>
                  ) : (
                    msg && (
                      <button
                        type="button"
                        onClick={() => void handleCopyText(msg, `tagihan ${ord.id}`)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-stone-600 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Salin Teks</span>
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* KPI Summary Cards */}
      <div
        className={`grid gap-2.5 sm:gap-3.5 ${
          isMobileMode ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4'
        }`}
      >
        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-stone-200/80">
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Total Pelanggan</p>
          <p className="text-base sm:text-xl font-extrabold text-stone-900 mt-0.5 sm:mt-1 tabular-nums">
            {stats.totalCustomers}
          </p>
        </div>
        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-stone-200/80">
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Punya No. WA</p>
          <p className="text-base sm:text-xl font-extrabold text-emerald-700 mt-0.5 sm:mt-1 tabular-nums">
            {stats.withWa} kontak
          </p>
        </div>
        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-stone-200/80">
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Total Belanja CRM</p>
          <p className="text-base sm:text-xl font-extrabold text-stone-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(stats.totalSpent)}
          </p>
        </div>
        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-stone-200/80">
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Total Piutang PO</p>
          <p
            className={`text-base sm:text-xl font-extrabold mt-0.5 sm:mt-1 tabular-nums ${
              stats.totalUnpaid > 0 ? 'text-rose-600' : 'text-emerald-700'
            }`}
          >
            {formatRupiah(stats.totalUnpaid)}
          </p>
        </div>
      </div>

      {/* Filter & Actions Bar */}
      <div className="bg-white rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-0 sm:max-w-xs">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Cari pelanggan"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, No. WA, atau catatan..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
            />
          </div>

          <div
            role="group"
            aria-label="Filter pelanggan"
            className="inline-flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200 self-start sm:self-auto"
          >
            {[
              { id: 'all' as const, label: 'Semua' },
              { id: 'unpaid' as const, label: 'Piutang PO' },
              { id: 'has_wa' as const, label: 'Punya WA' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                  filterMode === tab.id
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onBackfillFromHistory}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-700 text-xs font-semibold transition whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Impor dari POS &amp; PO</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold transition whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Pelanggan</span>
          </button>
        </div>
      </div>

      {/* Customer Directory Table / Cards */}
      <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
        {/* Mobile Cards */}
        <div
          className={`${
            isMobileMode ? 'divide-y divide-stone-100' : 'divide-y divide-stone-100 md:hidden'
          }`}
        >
          {filteredSummaries.length === 0 ? (
            <p className="py-8 text-center text-xs text-stone-400">
              Belum ada data pelanggan yang cocok.
            </p>
          ) : (
            filteredSummaries.map((c) => {
              const isExpanded = expandedId === c.id;
              const quickWaUrl = buildCustomerQuickWaUrl(c);
              return (
                <div key={c.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-stone-900 text-xs flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-bakery-600 shrink-0" />
                        <span className="truncate">{c.name}</span>
                      </p>
                      <p className="text-[11px] text-stone-500 flex items-center gap-1 mt-0.5 tabular-nums">
                        <Phone className="w-3 h-3 text-stone-400 shrink-0" />
                        <span>{c.phone || 'Belum ada No. WA'}</span>
                      </p>
                      {c.note && <p className="text-[11px] text-stone-500 mt-0.5">{c.note}</p>}
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-xs font-extrabold text-stone-900">
                        {formatRupiah(c.totalSpent)}
                      </p>
                      <p className="text-[10px] text-stone-500">
                        {c.poCount} PO · {c.posCount} POS
                      </p>
                      {c.unpaidBalance > 0 && (
                        <p className="text-[10px] font-bold text-rose-600">
                          Piutang {formatRupiah(c.unpaidBalance)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {quickWaUrl && (
                      <a
                        href={quickWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>{c.unpaidBalance > 0 ? 'Tagih WA' : 'Chat WA'}</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : c.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <History className="w-3 h-3" />
                      <span>Riwayat ({c.orders.length})</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(c)}
                      aria-label={`Edit ${c.name}`}
                      className="p-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDeleteCustomer({
                          id: c.id,
                          name: c.name,
                          phone: c.phone,
                          note: c.note,
                          createdAt: c.createdAt,
                          updatedAt: c.updatedAt,
                        })
                      }
                      aria-label={`Hapus ${c.name}`}
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isExpanded && <div className="pt-1">{renderOrderHistory(c)}</div>}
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
                <th className="py-3 px-4 font-semibold">Pelanggan</th>
                <th className="py-3 px-4 font-semibold">WhatsApp</th>
                <th className="py-3 px-4 font-semibold text-center">Transaksi</th>
                <th className="py-3 px-4 font-semibold text-right">Total Belanja</th>
                <th className="py-3 px-4 font-semibold text-right">Piutang PO</th>
                <th className="py-3 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {filteredSummaries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-stone-400">
                    Belum ada data pelanggan yang cocok.
                  </td>
                </tr>
              ) : (
                filteredSummaries.map((c) => {
                  const isExpanded = expandedId === c.id;
                  const quickWaUrl = buildCustomerQuickWaUrl(c);
                  return (
                    <React.Fragment key={c.id}>
                      <tr className="hover:bg-stone-50/70">
                        <td className="py-3 px-4">
                          <p className="font-bold text-xs text-stone-900">{c.name}</p>
                          <p className="text-[11px] text-stone-500 truncate max-w-[240px]">
                            {c.note || `Terakhir aktif: ${formatDate(c.lastOrderDate)}`}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-stone-700 whitespace-nowrap">
                          {c.phone || <span className="text-stone-400">Belum ada</span>}
                        </td>
                        <td className="py-3 px-4 text-center text-xs text-stone-700 whitespace-nowrap">
                          {c.poCount} PO · {c.posCount} POS
                        </td>
                        <td className="py-3 px-4 text-right text-xs font-bold text-stone-900 whitespace-nowrap">
                          {formatRupiah(c.totalSpent)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right text-xs font-bold whitespace-nowrap ${
                            c.unpaidBalance > 0 ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {c.unpaidBalance > 0 ? formatRupiah(c.unpaidBalance) : 'Lunas'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {quickWaUrl && (
                              <a
                                href={quickWaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>{c.unpaidBalance > 0 ? 'Tagih WA' : 'Chat WA'}</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : c.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <History className="w-3 h-3" />
                              <span>Riwayat ({c.orders.length})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(c)}
                              aria-label={`Edit ${c.name}`}
                              className="p-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onDeleteCustomer({
                                  id: c.id,
                                  name: c.name,
                                  phone: c.phone,
                                  note: c.note,
                                  createdAt: c.createdAt,
                                  updatedAt: c.updatedAt,
                                })
                              }
                              aria-label={`Hapus ${c.name}`}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-stone-50/40">
                          <td colSpan={6} className="p-4">
                            {renderOrderHistory(c)}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Customer Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-modal-title"
          className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-3"
        >
          <div className="bg-white rounded-2xl w-full max-w-md border border-stone-200 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between gap-2">
              <h3 id="customer-modal-title" className="font-bold text-stone-900 text-sm">
                {editingCustomer ? 'Edit Data Pelanggan' : 'Tambah Pelanggan Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Tutup form pelanggan"
                className="p-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitModal} className="p-4 space-y-3 text-xs">
              <div>
                <label htmlFor="crm-cust-name" className="block text-stone-600 font-semibold mb-1">
                  Nama Pelanggan *
                </label>
                <input
                  id="crm-cust-name"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: Ibu Melati / Cafe Senja"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
                />
              </div>

              <div>
                <label htmlFor="crm-cust-phone" className="block text-stone-600 font-semibold mb-1">
                  No. WhatsApp
                </label>
                <input
                  id="crm-cust-phone"
                  type="text"
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="0812-3456-7890"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-bakery-500"
                />
                <p className="text-[10px] text-stone-400 mt-1">
                  Format 08xx atau +628xx otomatis dikonversi untuk tombol WhatsApp 1-Klik.
                </p>
              </div>

              <div>
                <label htmlFor="crm-cust-note" className="block text-stone-600 font-semibold mb-1">
                  Catatan / Alamat Pengiriman
                </label>
                <textarea
                  id="crm-cust-note"
                  rows={2}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="Preferensi rasa, alergi, atau alamat kirim..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white font-bold shadow-xs"
                >
                  Simpan Pelanggan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
