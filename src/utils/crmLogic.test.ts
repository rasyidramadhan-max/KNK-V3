import test from 'node:test';
import assert from 'node:assert/strict';
import type { CustomerRecord, PreOrder, Sale } from '../types/erp';
import {
  buildPOWhatsAppMessage,
  buildSaleWhatsAppMessage,
  buildWhatsAppUrl,
  deriveCustomerSummaries,
  filterCustomerAutocomplete,
  isGenericCustomerName,
  normalizeWhatsAppNumber,
  resolveCustomerPhone,
  syncCustomersFromTransactions,
  upsertCustomerRecord,
} from './crmLogic';

test('normalizeWhatsAppNumber and isGenericCustomerName normalize Indonesian phone formats and generic walk-in names', () => {
  assert.equal(normalizeWhatsAppNumber('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('+62 812 3456 7890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('8123456789'), '628123456789');
  assert.equal(normalizeWhatsAppNumber('0062811223344'), '62811223344');
  assert.equal(normalizeWhatsAppNumber('1234'), '');
  assert.equal(normalizeWhatsAppNumber(''), '');

  assert.equal(isGenericCustomerName('Pelanggan Umum'), true);
  assert.equal(isGenericCustomerName('walk-in'), true);
  assert.equal(isGenericCustomerName('Ibu Melati'), false);
});

test('upsertCustomerRecord skips generic names without phone, deduplicates by phone/name, and fills empty phone later', () => {
  const skipped = upsertCustomerRecord([], { name: 'Pelanggan Umum' });
  assert.equal(skipped.action, 'skipped');
  assert.equal(skipped.customers.length, 0);

  const first = upsertCustomerRecord([], {
    id: 'CUS-1',
    name: 'Ibu Melati',
    phone: '',
    nowIso: '2026-12-01T08:00:00.000Z',
  });
  assert.equal(first.action, 'created');
  assert.equal(first.customers.length, 1);

  // Deduplicates by case-insensitive name and adds missing phone
  const filledPhone = upsertCustomerRecord(first.customers, {
    name: 'ibu melati',
    phone: '0812-3456-7890',
    nowIso: '2026-12-02T09:00:00.000Z',
  });
  assert.equal(filledPhone.action, 'updated');
  assert.equal(filledPhone.customers.length, 1);
  assert.equal(filledPhone.customers[0].phone, '0812-3456-7890');

  // Deduplicates by normalized phone number even when formatted differently
  const byPhone = upsertCustomerRecord(filledPhone.customers, {
    name: 'Ibu Melati VIP',
    phone: '+62 812 3456 7890',
    note: 'Langganan Sourdough',
    nowIso: '2026-12-03T10:00:00.000Z',
  });
  assert.equal(byPhone.action, 'updated');
  assert.equal(byPhone.customers.length, 1);
  assert.equal(byPhone.customers[0].name, 'Ibu Melati VIP');
  assert.equal(byPhone.customers[0].note, 'Langganan Sourdough');
});

test('deriveCustomerSummaries aggregates POS + PO spend, unpaid balance, and ignores cancelled POs in totals', () => {
  const customers: CustomerRecord[] = [
    {
      id: 'CUS-1',
      name: 'Ibu Melati',
      phone: '081234567890',
      note: '',
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-01T08:00:00.000Z',
    },
    {
      id: 'CUS-2',
      name: 'Budi Santoso',
      phone: '',
      note: '',
      createdAt: '2026-12-02T08:00:00.000Z',
      updatedAt: '2026-12-02T08:00:00.000Z',
    },
  ];

  const preorders: PreOrder[] = [
    {
      id: 'PO-1',
      orderDate: '2026-12-05T08:00:00.000Z',
      dueDate: '2026-12-07',
      customer: 'Ibu Melati',
      phone: '081234567890',
      status: 'Diproses',
      subtotal: 200000,
      discount: 0,
      total: 200000,
      paidAmount: 80000,
      note: '',
      items: [{ id: 'P1', name: 'Brioche', price: 40000, qty: 5 }],
      payments: [{ date: '2026-12-05T08:00:00.000Z', amount: 80000, method: 'QRIS', type: 'DP' }],
    },
    {
      id: 'PO-2',
      orderDate: '2026-12-04T08:00:00.000Z',
      dueDate: '2026-12-06',
      customer: 'Ibu Melati',
      phone: '081234567890',
      status: 'Dibatalkan',
      subtotal: 100000,
      discount: 0,
      total: 100000,
      paidAmount: 0,
      note: '',
      items: [],
      payments: [],
    },
  ];

  const sales: Sale[] = [
    {
      id: 'INV-1',
      date: '2026-12-06T10:00:00.000Z',
      customer: 'Ibu Melati',
      customerPhone: '+6281234567890',
      payment: 'Tunai',
      subtotal: 50000,
      discount: 0,
      total: 50000,
      items: [{ id: 'P2', name: 'Croissant', price: 25000, qty: 2 }],
    },
    {
      id: 'INV-2',
      date: '2026-12-06T11:00:00.000Z',
      customer: 'Budi Santoso',
      payment: 'QRIS',
      subtotal: 75000,
      discount: 0,
      total: 75000,
      items: [],
    },
  ];

  const summaries = deriveCustomerSummaries(customers, sales, preorders);
  assert.equal(summaries.length, 2);
  // Ranked first because of highest unpaidBalance (120000)
  assert.equal(summaries[0].name, 'Ibu Melati');
  assert.equal(summaries[0].poCount, 1);
  assert.equal(summaries[0].posCount, 1);
  assert.equal(summaries[0].totalTransactions, 2);
  assert.equal(summaries[0].totalSpent, 250000);
  assert.equal(summaries[0].unpaidBalance, 120000);
  assert.equal(summaries[0].waNumber, '6281234567890');
  // Order history still lists newest first (INV-1, then PO-1, then PO-2)
  assert.equal(summaries[0].orders[0].id, 'INV-1');
  assert.equal(summaries[0].orders.length, 3);

  assert.equal(summaries[1].name, 'Budi Santoso');
  assert.equal(summaries[1].totalSpent, 75000);
  assert.equal(summaries[1].waNumber, '');

  const synced = syncCustomersFromTransactions([], sales, preorders);
  assert.equal(synced.length, 2);
  assert.equal(resolveCustomerPhone(synced, '', 'Ibu Melati'), '+6281234567890');

  const ac = filterCustomerAutocomplete(summaries, 'melati');
  assert.equal(ac.length, 1);
  assert.equal(ac[0].name, 'Ibu Melati');

  const acByDigits = filterCustomerAutocomplete(summaries, '81234');
  assert.equal(acByDigits.length, 1);
  assert.equal(acByDigits[0].id, 'CUS-1');
});

test('buildPOWhatsAppMessage, buildSaleWhatsAppMessage, and buildWhatsAppUrl generate clean wa.me links', () => {
  const brand = { name: 'Kin & Krust Bakery', address: 'Jl. Melati No. 1' };
  const unpaidPO: PreOrder = {
    id: 'PO-202601',
    orderDate: '2026-12-05T08:00:00.000Z',
    dueDate: '2026-12-08',
    customer: 'Ibu Melati',
    phone: '0812-3456-7890',
    status: 'Menunggu',
    subtotal: 240000,
    discount: 10000,
    shippingFee: 15000,
    total: 245000,
    paidAmount: 100000,
    note: 'Ambil jam 10 pagi',
    items: [{ id: 'P1', name: 'Butter Croissant', price: 24000, qty: 10 }],
    payments: [],
  };

  const billText = buildPOWhatsAppMessage(unpaidPO, brand, 'bill');
  assert.ok(billText.includes('Kin & Krust Bakery'));
  assert.ok(billText.includes('PO-202601'));
  assert.ok(billText.includes('Sisa Pelunasan'));
  assert.ok(billText.includes('145.000'));

  const paidPO: PreOrder = { ...unpaidPO, paidAmount: 245000 };
  const paidText = buildPOWhatsAppMessage(paidPO, brand, 'bill');
  assert.ok(paidText.includes('*LUNAS*'));

  const sale: Sale = {
    id: 'INV-1001',
    date: '2026-12-06T09:00:00.000Z',
    customer: 'Budi Santoso',
    customerPhone: '081234567890',
    payment: 'QRIS',
    subtotal: 76000,
    discount: 0,
    total: 76000,
    items: [{ id: 'P2', name: 'Sourdough Loaf', price: 38000, qty: 2 }],
  };
  const saleText = buildSaleWhatsAppMessage(sale, brand);
  assert.ok(saleText.includes('INV-1001'));
  assert.ok(saleText.includes('76.000'));

  const waUrl = buildWhatsAppUrl('0812-3456-7890', billText);
  assert.ok(waUrl.startsWith('https://wa.me/6281234567890?text='));
  assert.equal(buildWhatsAppUrl('', billText), '');
});
