import type {
  BrandConfig,
  CustomerRecord,
  OrderLineItem,
  PreOrder,
  Sale,
} from '../types/erp';

function asStr(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val.toISOString();
  return fallback;
}

function formatRupiahPlain(num: number | string | undefined): string {
  return 'Rp ' + Math.round(Number(num) || 0).toLocaleString('id-ID');
}

function formatShortDateIndo(iso: string | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function isGenericCustomerName(name: string): boolean {
  const clean = (name || '').trim().toLowerCase();
  if (!clean) return true;
  return /^(pelanggan\s*umum|umum|walk-?in|guest|-)$/.test(clean);
}

/**
 * Normalizes Indonesian/international phone numbers into canonical WA format (`628...`),
 * returning empty string if too short/invalid.
 */
export function normalizeWhatsAppNumber(rawPhone: string | number | undefined | null): string {
  const str = asStr(rawPhone, '').trim();
  if (!str) return '';
  let digits = str.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8') && digits.length >= 8) {
    digits = '62' + digits;
  }
  if (digits.length < 9 || digits.length > 15) {
    return '';
  }
  return digits;
}

export function formatPhoneDisplay(rawPhone: string | undefined | null): string {
  const clean = asStr(rawPhone, '').trim();
  if (!clean) return '';
  return clean;
}

export function buildWhatsAppUrl(phone: string | undefined | null, message: string): string {
  const waNumber = normalizeWhatsAppNumber(phone);
  if (!waNumber) return '';
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
}

export function sanitizeCustomerRecord(
  raw: Partial<CustomerRecord> | null | undefined,
  index = 0
): CustomerRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const name = asStr(raw.name, '').trim();
  const phone = asStr(raw.phone, '').trim();
  if (!name && !phone) return null;
  const nowIso = new Date().toISOString();
  const createdAt = asStr(raw.createdAt, '') || nowIso;
  const updatedAt = asStr(raw.updatedAt, '') || createdAt;
  return {
    id:
      asStr(raw.id, '').trim() ||
      `CUS-${(index + 1).toString().padStart(3, '0')}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    name: name || phone,
    phone,
    note: asStr(raw.note, '').trim(),
    createdAt,
    updatedAt,
  };
}

export function upsertCustomerRecord(
  customers: CustomerRecord[],
  input: {
    id?: string;
    name: string;
    phone?: string;
    note?: string;
    nowIso?: string;
  }
): { customers: CustomerRecord[]; customer: CustomerRecord | null; action: 'created' | 'updated' | 'skipped' } {
  const safeList = Array.isArray(customers) ? customers.filter((c) => Boolean(c && typeof c === 'object')) : [];
  const cleanName = asStr(input.name, '').trim();
  const cleanPhone = asStr(input.phone, '').trim();
  const cleanNote = input.note !== undefined ? asStr(input.note, '').trim() : undefined;
  const normPhone = normalizeWhatsAppNumber(cleanPhone);

  if (isGenericCustomerName(cleanName) && !normPhone) {
    return { customers: safeList, customer: null, action: 'skipped' };
  }
  if (!cleanName && !normPhone) {
    return { customers: safeList, customer: null, action: 'skipped' };
  }

  const nowIso = input.nowIso || new Date().toISOString();
  const nameLower = cleanName.toLowerCase();

  let matchIndex = -1;
  if (input.id) {
    matchIndex = safeList.findIndex((c) => c.id === input.id);
  }
  if (matchIndex === -1 && normPhone) {
    matchIndex = safeList.findIndex((c) => normalizeWhatsAppNumber(c.phone) === normPhone);
  }
  if (matchIndex === -1 && cleanName && !isGenericCustomerName(cleanName)) {
    matchIndex = safeList.findIndex((c) => c.name.trim().toLowerCase() === nameLower);
  }

  if (matchIndex >= 0) {
    const existing = safeList[matchIndex];
    const nextName =
      cleanName && !isGenericCustomerName(cleanName)
        ? cleanName
        : existing.name || cleanName;
    const nextPhone = cleanPhone || existing.phone;
    const nextNote = cleanNote !== undefined ? cleanNote : existing.note;

    const updated: CustomerRecord = {
      ...existing,
      name: nextName,
      phone: nextPhone,
      note: nextNote,
      updatedAt: nowIso,
    };
    const nextCustomers = safeList.map((c, idx) => (idx === matchIndex ? updated : c));
    return { customers: nextCustomers, customer: updated, action: 'updated' };
  }

  const created: CustomerRecord = {
    id:
      input.id?.trim() ||
      `CUS-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`,
    name: cleanName || cleanPhone,
    phone: cleanPhone,
    note: cleanNote ?? '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return { customers: [created, ...safeList], customer: created, action: 'created' };
}

export function syncCustomersFromTransactions(
  existingCustomers: CustomerRecord[],
  sales: Sale[],
  preorders: PreOrder[],
  nowIso?: string
): CustomerRecord[] {
  let acc = Array.isArray(existingCustomers)
    ? existingCustomers
        .map((c, idx) => sanitizeCustomerRecord(c, idx))
        .filter((c): c is CustomerRecord => c !== null)
    : [];

  // Oldest first so latest orders refresh phone/name cleanly
  const orderedPOs = [...(Array.isArray(preorders) ? preorders : [])].reverse();
  for (let i = 0; i < orderedPOs.length; i += 1) {
    const po = orderedPOs[i];
    if (!po || typeof po !== 'object') continue;
    const res = upsertCustomerRecord(acc, {
      name: asStr(po.customer, ''),
      phone: asStr(po.phone, ''),
      nowIso: nowIso || asStr(po.orderDate, '') || undefined,
    });
    acc = res.customers;
  }

  const orderedSales = [...(Array.isArray(sales) ? sales : [])].reverse();
  for (let i = 0; i < orderedSales.length; i += 1) {
    const sale = orderedSales[i];
    if (!sale || typeof sale !== 'object') continue;
    const res = upsertCustomerRecord(acc, {
      name: asStr(sale.customer, ''),
      phone: asStr(sale.customerPhone, ''),
      nowIso: nowIso || asStr(sale.date, '') || undefined,
    });
    acc = res.customers;
  }

  return acc;
}

export function resolveCustomerPhone(
  customers: CustomerRecord[],
  explicitPhone?: string | null,
  customerName?: string | null
): string {
  const direct = asStr(explicitPhone, '').trim();
  if (direct) return direct;
  const cleanName = asStr(customerName, '').trim().toLowerCase();
  if (!cleanName || isGenericCustomerName(cleanName)) return '';
  const match = (Array.isArray(customers) ? customers : []).find(
    (c) => c && c.name.trim().toLowerCase() === cleanName && asStr(c.phone, '').trim() !== ''
  );
  return match ? match.phone.trim() : '';
}

export interface CustomerOrderHistoryEntry {
  kind: 'po' | 'pos';
  id: string;
  date: string;
  dueDate?: string;
  total: number;
  paidAmount: number;
  remaining: number;
  status: string;
  paymentMethod: string;
  items: OrderLineItem[];
  preorder?: PreOrder;
  sale?: Sale;
}

export interface CustomerSummary {
  id: string;
  name: string;
  phone: string;
  waNumber: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  poCount: number;
  posCount: number;
  totalTransactions: number;
  totalSpent: number;
  totalPaid: number;
  unpaidBalance: number;
  lastOrderDate: string;
  orders: CustomerOrderHistoryEntry[];
}

function orderMatchesCustomer(
  customer: CustomerRecord,
  orderName: string,
  orderPhone?: string
): boolean {
  const custWa = normalizeWhatsAppNumber(customer.phone);
  const ordWa = normalizeWhatsAppNumber(orderPhone);
  if (custWa && ordWa && custWa === ordWa) return true;
  const cName = customer.name.trim().toLowerCase();
  const oName = orderName.trim().toLowerCase();
  return Boolean(cName && oName && !isGenericCustomerName(oName) && cName === oName);
}

export function deriveCustomerSummaries(
  customers: CustomerRecord[],
  sales: Sale[],
  preorders: PreOrder[]
): CustomerSummary[] {
  const safeCustomers = (Array.isArray(customers) ? customers : []).filter(
    (c): c is CustomerRecord => Boolean(c && typeof c === 'object')
  );
  const safeSales = (Array.isArray(sales) ? sales : []).filter(
    (s): s is Sale => Boolean(s && typeof s === 'object')
  );
  const safePOs = (Array.isArray(preorders) ? preorders : []).filter(
    (p): p is PreOrder => Boolean(p && typeof p === 'object')
  );

  const summaries = safeCustomers.map((cust) => {
    const orders: CustomerOrderHistoryEntry[] = [];
    let poCount = 0;
    let posCount = 0;
    let totalSpent = 0;
    let totalPaid = 0;
    let unpaidBalance = 0;

    for (const po of safePOs) {
      if (!orderMatchesCustomer(cust, asStr(po.customer, ''), asStr(po.phone, ''))) {
        continue;
      }
      const total = Math.max(0, Number(po.total) || 0);
      const paid = Math.max(0, Number(po.paidAmount) || 0);
      const remaining = Math.max(0, total - paid);
      const isCancelled = po.status === 'Dibatalkan';
      if (!isCancelled) {
        poCount += 1;
        totalSpent += total;
        totalPaid += paid;
        unpaidBalance += remaining;
      }
      const paymentHistory = Array.isArray(po.payments) ? po.payments : [];
      const lastMethod =
        paymentHistory.length > 0
          ? asStr(paymentHistory[paymentHistory.length - 1]?.method, 'QRIS')
          : paid >= total && total > 0
            ? 'Lunas'
            : 'DP / QRIS';
      orders.push({
        kind: 'po',
        id: asStr(po.id, '-'),
        date: asStr(po.orderDate, ''),
        dueDate: asStr(po.dueDate, ''),
        total,
        paidAmount: paid,
        remaining: isCancelled ? 0 : remaining,
        status: asStr(po.status, 'Menunggu'),
        paymentMethod: lastMethod,
        items: Array.isArray(po.items) ? po.items : [],
        preorder: po,
      });
    }

    for (const sale of safeSales) {
      if (!orderMatchesCustomer(cust, asStr(sale.customer, ''), asStr(sale.customerPhone, ''))) {
        continue;
      }
      const total = Math.max(0, Number(sale.total) || 0);
      posCount += 1;
      totalSpent += total;
      totalPaid += total;
      orders.push({
        kind: 'pos',
        id: asStr(sale.id, '-'),
        date: asStr(sale.date, ''),
        total,
        paidAmount: total,
        remaining: 0,
        status: 'Lunas (POS)',
        paymentMethod: asStr(sale.payment, 'QRIS'),
        items: Array.isArray(sale.items) ? sale.items : [],
        sale,
      });
    }

    orders.sort((a, b) => {
      const ta = new Date(a.date).getTime();
      const tb = new Date(b.date).getTime();
      const safeA = Number.isFinite(ta) ? ta : 0;
      const safeB = Number.isFinite(tb) ? tb : 0;
      return safeB - safeA || b.id.localeCompare(a.id);
    });

    const lastOrderDate = orders[0]?.date || cust.updatedAt || cust.createdAt;
    return {
      id: cust.id,
      name: cust.name,
      phone: cust.phone,
      waNumber: normalizeWhatsAppNumber(cust.phone),
      note: cust.note,
      createdAt: cust.createdAt,
      updatedAt: cust.updatedAt,
      poCount,
      posCount,
      totalTransactions: poCount + posCount,
      totalSpent,
      totalPaid,
      unpaidBalance,
      lastOrderDate,
      orders,
    };
  });

  return summaries.sort(
    (a, b) =>
      b.unpaidBalance - a.unpaidBalance ||
      b.totalSpent - a.totalSpent ||
      a.name.localeCompare(b.name, 'id-ID')
  );
}

export function filterCustomerAutocomplete(
  summaries: CustomerSummary[],
  query: string,
  limit = 6
): CustomerSummary[] {
  const q = asStr(query, '').trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const list = Array.isArray(summaries) ? summaries : [];

  const matched = !q
    ? list
    : list.filter((c) => {
        if (c.name.toLowerCase().includes(q)) return true;
        if (c.phone.toLowerCase().includes(q)) return true;
        if (qDigits && (c.waNumber.includes(qDigits) || c.phone.replace(/\D/g, '').includes(qDigits))) {
          return true;
        }
        return false;
      });

  return matched.slice(0, Math.max(1, limit));
}

export function buildPOWhatsAppMessage(
  po: PreOrder,
  brand: Pick<BrandConfig, 'name' | 'address'>,
  mode: 'bill' | 'receipt' = 'bill'
): string {
  const total = Math.max(0, Number(po.total) || 0);
  const paid = Math.max(0, Number(po.paidAmount) || 0);
  const remain = Math.max(0, total - paid);
  const discount = Math.max(0, Number(po.discount) || 0);
  const shippingFee = Math.max(0, Number(po.shippingFee) || 0);
  const items = Array.isArray(po.items) ? po.items : [];
  const storeName = asStr(brand?.name, 'Toko Kami').trim() || 'Toko Kami';
  const customerName = asStr(po.customer, 'Pelanggan').trim() || 'Pelanggan';

  const lines: string[] = [];
  lines.push(`*${storeName}*`);
  lines.push(`Halo Kak *${customerName}*,`);
  if (remain > 0) {
    lines.push(
      mode === 'receipt'
        ? `Berikut faktur Pre-Order dan rincian sisa tagihan Anda:`
        : `Berikut rincian tagihan Pre-Order Anda:`
    );
  } else {
    lines.push(`Terima kasih! Pesanan Pre-Order Anda sudah *LUNAS*.`);
  }
  lines.push('');
  lines.push(`• No. PO: *${asStr(po.id, '-')}*`);
  lines.push(`• Tgl Ambil/Kirim: ${asStr(po.dueDate, '-')}`);
  lines.push(`• Status Pesanan: ${asStr(po.status, 'Menunggu')}`);

  if (items.length > 0) {
    lines.push('');
    lines.push('*Rincian Pesanan:*');
    const hasPackGroup = items.some((it) => Boolean(asStr(it.packGroup, '').trim()));
    if (!hasPackGroup) {
      for (const it of items) {
        const qty = Number(it.qty) || 0;
        const lineTotal = (Number(it.price) || 0) * qty;
        lines.push(`- ${it.name} (${qty}x) = ${formatRupiahPlain(lineTotal)}`);
      }
    } else {
      const packOrder: string[] = [];
      const packMap = new Map<string, { label: string; rows: OrderLineItem[] }>();
      for (const it of items) {
        const label = asStr(it.packGroup, '').trim() || 'Utama';
        const key = label.toLowerCase();
        let grp = packMap.get(key);
        if (!grp) {
          grp = { label, rows: [] };
          packMap.set(key, grp);
          packOrder.push(key);
        }
        grp.rows.push(it);
      }
      for (const key of packOrder) {
        const grp = packMap.get(key);
        if (!grp) continue;
        const grpPcs = grp.rows.reduce((s, r) => s + (Number(r.qty) || 0), 0);
        const grpSub = grp.rows.reduce(
          (s, r) => s + (Number(r.price) || 0) * (Number(r.qty) || 0),
          0
        );
        lines.push('');
        lines.push(`📦 *Packaging: ${grp.label}* (${grpPcs} pcs · ${formatRupiahPlain(grpSub)})`);
        for (const it of grp.rows) {
          const qty = Number(it.qty) || 0;
          const lineTotal = (Number(it.price) || 0) * qty;
          lines.push(`- ${it.name} (${qty}x) = ${formatRupiahPlain(lineTotal)}`);
        }
      }
    }
  }

  lines.push('');
  if (discount > 0) {
    lines.push(`Diskon: -${formatRupiahPlain(discount)}`);
  }
  if (shippingFee > 0) {
    lines.push(`Ongkir: ${formatRupiahPlain(shippingFee)}`);
  }
  lines.push(`*Total Tagihan:* ${formatRupiahPlain(total)}`);
  lines.push(`Sudah Dibayar: ${formatRupiahPlain(paid)}`);
  if (remain > 0) {
    lines.push(`*Sisa Pelunasan:* *${formatRupiahPlain(remain)}*`);
  } else {
    lines.push(`Status Pembayaran: *LUNAS*`);
  }

  if (po.note && po.note.trim()) {
    lines.push('');
    lines.push(`Catatan: ${po.note.trim()}`);
  }

  lines.push('');
  lines.push(
    remain > 0
      ? `Mohon konfirmasi jika sudah melakukan pembayaran ya Kak. Terima kasih!`
      : `Terima kasih sudah memesan di ${storeName}!`
  );
  if (brand?.address) {
    lines.push(brand.address);
  }

  return lines.join('\n');
}

export function buildSaleWhatsAppMessage(
  sale: Sale,
  brand: Pick<BrandConfig, 'name' | 'address'>
): string {
  const total = Math.max(0, Number(sale.total) || 0);
  const discount = Math.max(0, Number(sale.discount) || 0);
  const shippingFee = Math.max(0, Number(sale.shippingFee) || 0);
  const items = Array.isArray(sale.items) ? sale.items : [];
  const storeName = asStr(brand?.name, 'Toko Kami').trim() || 'Toko Kami';
  const customerName = asStr(sale.customer, 'Pelanggan').trim() || 'Pelanggan';

  const lines: string[] = [];
  lines.push(`*${storeName}*`);
  lines.push(`Halo Kak *${customerName}*, terima kasih sudah berbelanja!`);
  lines.push(`Berikut rincian struk transaksi Anda:`);
  lines.push('');
  lines.push(`• No. Struk: *${asStr(sale.id, '-')}*`);
  lines.push(`• Tanggal: ${formatShortDateIndo(sale.date)}`);
  lines.push(`• Pembayaran: ${asStr(sale.payment, 'QRIS')} (LUNAS)`);

  if (items.length > 0) {
    lines.push('');
    lines.push('*Daftar Belanja:*');
    for (const it of items) {
      const qty = Number(it.qty) || 0;
      const lineTotal = (Number(it.price) || 0) * qty;
      lines.push(`- ${it.name} (${qty}x) = ${formatRupiahPlain(lineTotal)}`);
    }
  }

  lines.push('');
  if (discount > 0) {
    lines.push(`Diskon: -${formatRupiahPlain(discount)}`);
  }
  if (shippingFee > 0) {
    lines.push(`Ongkir: ${formatRupiahPlain(shippingFee)}`);
  }
  lines.push(`*Total Dibayar:* *${formatRupiahPlain(total)}*`);
  lines.push('');
  lines.push(`Terima kasih dan ditunggu kunjungannya kembali!`);
  if (brand?.address) {
    lines.push(brand.address);
  }

  return lines.join('\n');
}
