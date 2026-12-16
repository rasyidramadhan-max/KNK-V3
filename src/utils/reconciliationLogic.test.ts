import assert from 'node:assert/strict';
import test from 'node:test';
import type { CashflowEntry, PreOrder, Sale } from '../types/erp';
import {
  buildMdrExpenseCashflowPayload,
  buildMerchantInflowCashflowPayload,
  extractGoPayExpenses,
  inferMerchantColumnMapping,
  mapMerchantRows,
  parseDelimitedTable,
  parseFlexibleDateToYMD,
  parseIndoMoney,
  reconcileMerchantAndGoPay,
} from './reconciliationLogic';

test('parseIndoMoney handles Rp prefixes, thousands dots, commas, and decimals', () => {
  assert.equal(parseIndoMoney('Rp 150.000'), 150000);
  assert.equal(parseIndoMoney('1.250.000,00'), 1250000);
  assert.equal(parseIndoMoney('240,000.00'), 240000);
  assert.equal(parseIndoMoney('-Rp 1.680'), -1680);
  assert.equal(parseIndoMoney('75.500'), 75500);
});

test('parseFlexibleDateToYMD parses ISO, DD/MM/YYYY, and Indonesian month names', () => {
  assert.equal(parseFlexibleDateToYMD('2026-04-12 14:20:00'), '2026-04-12');
  assert.equal(parseFlexibleDateToYMD('12/04/2026 09:15'), '2026-04-12');
  assert.equal(parseFlexibleDateToYMD('12 Agu 2026'), '2026-08-12');
  assert.equal(parseFlexibleDateToYMD('05 Des 2026'), '2026-12-05');
});

test('parseDelimitedTable + inferMerchantColumnMapping + mapMerchantRows parses GoPay Merchant CSV & calculates MDR/Net', () => {
  const csv = [
    'Tanggal Transaksi;ID Transaksi;Keterangan;Gross Amount;Biaya MDR;Net Cair;Status',
    '12/04/2026;GPM-101;QRIS Etalase;Rp 200.000;Rp 1.400;Rp 198.600;Berhasil',
    '12/04/2026;GPM-102;QRIS PO Zahra;Rp 100.000;;Rp 99.300;Settlement',
    '12/04/2026;GPM-103;QRIS Expired;Rp 50.000;Rp 0;Rp 50.000;Expired',
  ].join('\n');

  const parsed = parseDelimitedTable(csv);
  assert.equal(parsed.delimiter, ';');
  assert.equal(parsed.rows.length, 3);

  const mapping = inferMerchantColumnMapping(parsed.headers);
  assert.equal(mapping.dateCol, 0);
  assert.equal(mapping.refCol, 1);
  assert.equal(mapping.noteCol, 2);
  assert.equal(mapping.grossCol, 3);
  assert.equal(mapping.mdrCol, 4);
  assert.equal(mapping.netCol, 5);
  assert.equal(mapping.statusCol, 6);

  const mapped = mapMerchantRows({ rows: parsed.rows, mapping });
  assert.equal(mapped.length, 3);
  assert.equal(mapped[0].date, '2026-04-12');
  assert.equal(mapped[0].grossAmount, 200000);
  assert.equal(mapped[0].mdrAmount, 1400);
  assert.equal(mapped[0].netAmount, 198600);
  assert.equal(mapped[0].isSuccess, true);

  // When MDR column is blank or not selected, compute MDR = gross - net if both provided
  const noMdrMapping = { ...mapping, mdrCol: -1 };
  const mappedNoMdr = mapMerchantRows({ rows: parsed.rows, mapping: noMdrMapping });
  assert.equal(mappedNoMdr[1].mdrAmount, 700);
  assert.equal(mapped[2].isSuccess, false);
});

test('extractGoPayExpenses pulls outflows from cashflow grouped by category and tracks recorded MDR', () => {
  const cashflow: CashflowEntry[] = [
    {
      id: 'CF-1',
      date: '2026-04-12T08:00:00.000Z',
      type: 'masuk',
      category: 'Penjualan POS',
      note: 'Penjualan #INV-1',
      amount: 200000,
    },
    {
      id: 'CF-2',
      date: '2026-04-12T10:00:00.000Z',
      type: 'keluar',
      category: 'Belanja Bahan Baku',
      note: 'Tepung & Butter',
      amount: 120000,
    },
    {
      id: 'CF-3',
      date: '2026-04-12T11:00:00.000Z',
      type: 'keluar',
      category: 'Biaya MDR GoPay',
      note: 'Potongan QRIS',
      amount: 1400,
    },
  ];

  const pulled = extractGoPayExpenses({ cashflow, period: 'all' });
  assert.equal(pulled.count, 2);
  assert.equal(pulled.total, 121400);
  assert.equal(pulled.recordedMdrTotal, 1400);
  assert.equal(pulled.byCategory[0].category, 'Belanja Bahan Baku');
});

test('reconcileMerchantAndGoPay matches inflows, surfaces unrecorded merchant settlements & MDR gap, and computes net balance', () => {
  const cashflow: CashflowEntry[] = [
    {
      id: 'CF-IN-1',
      date: '2026-04-12T08:00:00.000Z',
      type: 'masuk',
      category: 'Penjualan POS',
      note: 'Penjualan #INV-1001 (Umum - QRIS)',
      amount: 150000,
    },
    {
      id: 'CF-OUT-1',
      date: '2026-04-12T12:00:00.000Z',
      type: 'keluar',
      category: 'Belanja Bahan Baku',
      note: 'Nota Susu & Ragi',
      amount: 95000,
    },
  ];
  const sales: Sale[] = [
    {
      id: 'INV-1001',
      date: '2026-04-12T08:00:00.000Z',
      customer: 'Umum',
      payment: 'QRIS',
      subtotal: 150000,
      discount: 0,
      total: 150000,
      items: [],
    },
  ];
  const preorders: PreOrder[] = [];

  const merchantRows = mapMerchantRows({
    rows: [
      ['2026-04-12', 'GPM-01', 'POS Etalase', '150000', '1050', '148950', 'Berhasil'],
      ['2026-04-12', 'GPM-02', 'Order Transfer QRIS Baru', '100000', '700', '99300', 'Berhasil'],
    ],
    mapping: {
      dateCol: 0,
      refCol: 1,
      noteCol: 2,
      grossCol: 3,
      mdrCol: 4,
      netCol: 5,
      statusCol: 6,
    },
  });

  const recon = reconcileMerchantAndGoPay({
    merchantRows,
    sales,
    preorders,
    cashflow,
    period: 'all',
    actualWalletInput: 153250,
  });

  assert.equal(recon.merchantActiveCount, 2);
  assert.equal(recon.merchantGrossTotal, 250000);
  assert.equal(recon.merchantMdrTotal, 1750);
  assert.equal(recon.merchantNetTotal, 248250);
  assert.equal(recon.expenses.total, 95000);
  assert.equal(recon.reconciledNetBalance, 153250);
  assert.equal(recon.actualWalletDiff, 0);
  assert.equal(recon.matchedCount, 1);
  assert.equal(recon.unrecordedMerchantCount, 1);
  assert.equal(recon.unrecordedMerchantTotal, 99300);
  assert.equal(recon.unrecordedMdrGap, 1750);

  const inflowPayload = buildMerchantInflowCashflowPayload(merchantRows[1], 'net');
  assert.equal(inflowPayload.type, 'masuk');
  assert.equal(inflowPayload.amount, 99300);
  assert.ok(inflowPayload.note.includes('GPM-02'));

  const mdrPayload = buildMdrExpenseCashflowPayload({
    amount: recon.unrecordedMdrGap,
    periodLabel: 'Semua',
  });
  assert.equal(mdrPayload.type, 'keluar');
  assert.equal(mdrPayload.category, 'Biaya MDR GoPay');
  assert.equal(mdrPayload.amount, 1750);
});
