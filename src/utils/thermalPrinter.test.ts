import test from 'node:test';
import assert from 'node:assert/strict';
import type { BrandConfig, ReceiptData, ReceiptTemplateConfig } from '../types/erp';
import {
  buildBatchPrintableReceiptHtml,
  buildDynamicQrisPayload,
  buildEscPosReceiptBytes,
  buildPrintableReceiptHtml,
  computeCrc16Ccitt,
  DEFAULT_STORE_QRIS_PAYLOAD,
  formatEscPosRow,
  formatReceiptDateParts,
  formatUnitNumber,
  generateQrDataUrl,
  getDefaultReceiptTemplate,
  getReceiptQrisAmount,
  rgbaToEscPosRasterBands,
} from './thermalPrinter';
import { buildPOReceiptData } from './erpLogic';

const BRAND_FIXTURE: BrandConfig = {
  name: 'Kin and Krust',
  subtitle: 'Artisan Bakery',
  address: 'Heliconia V',
  logo: 'https://example.com/logo.png',
};

const RECEIPT_FIXTURE: ReceiptData = {
  title: 'FAKTUR PRE-ORDER',
  id: '0-56',
  date: '2026-11-13T13:56:43.000',
  customer: 'Bianca Castafiore <VIP>',
  customerPhone: '08123456',
  dueDate: '2026-11-15',
  note: 'Box isi 6',
  payment: 'Cash',
  items: [
    { id: 'PRD-01', name: 'Matilda Whole Cake 20 cm', price: 224000, qty: 1 },
    { id: 'PRD-02', name: 'Ongkos Kirim (Ramean)', price: 5000, qty: 1 },
  ],
  subtotal: 229000,
  discount: 0,
  total: 229000,
  cashReceived: 229000,
  change: 0,
};

const CUSTOM_TEMPLATE: ReceiptTemplateConfig = {
  storeName: 'Kin and Krust',
  address: 'Heliconia V',
  phoneOrCode: '291245220261113135643',
  cashierName: 'rasyid ramadhan',
  showLogo: true,
  showCashier: true,
  sawtoothEdge: true,
  footerTitle: 'Link Kritik dan Saran',
  footerSubtitle: 'olshopin.com/f/2731009',
  bluetoothPrintMode: 'graphic',
};

test('formatReceiptDateParts and formatUnitNumber format receipt metadata cleanly', () => {
  const parts = formatReceiptDateParts('2026-11-13T13:56:43');
  assert.equal(parts.dateStr, '2026-11-13');
  assert.equal(parts.timeStr, '13:56:43');
  assert.equal(formatUnitNumber(224000), '224.000');

  const defaults = getDefaultReceiptTemplate(BRAND_FIXTURE);
  assert.equal(defaults.storeName, 'Kin and Krust');
  assert.equal(defaults.address, 'Heliconia V');
  assert.equal(defaults.sawtoothEdge, true);
  assert.equal(defaults.bluetoothPrintMode, 'graphic');
  assert.equal(defaults.showQris, true);
  assert.equal(defaults.qrisMode, 'code');
  assert.equal(defaults.qrisPayload, DEFAULT_STORE_QRIS_PAYLOAD);
  assert.equal(defaults.qrisDynamicAmount, true);
});

test('formatEscPosRow pads columns to requested width', () => {
  const row32 = formatEscPosRow('Subtotal', 'Rp 229.000', 32);
  assert.equal(row32.length, 32);
  assert.ok(row32.startsWith('Subtotal'));
  assert.ok(row32.endsWith('Rp 229.000'));
});

test('buildEscPosReceiptBytes preserves exact column alignment spaces without collapsing', () => {
  const bytes58 = buildEscPosReceiptBytes(
    RECEIPT_FIXTURE,
    BRAND_FIXTURE,
    '58mm',
    CUSTOM_TEMPLATE
  );
  assert.equal(bytes58[0], 0x1b);
  assert.equal(bytes58[1], 0x40);
  // Selects Font A right after init
  assert.deepEqual(Array.from(bytes58.slice(2, 5)), [0x1b, 0x4d, 0x00]);
  assert.deepEqual(Array.from(bytes58.slice(-4)), [0x1d, 0x56, 0x42, 0x00]);

  const decoded = Buffer.from(bytes58).toString('ascii');
  // Must preserve exact 32-column spacing rather than collapsing to 'Total Rp 229.000'
  assert.ok(decoded.includes(formatEscPosRow('Total', 'Rp 229.000', 32)));
  assert.ok(decoded.includes(formatEscPosRow('1 x 224.000', 'Rp 224.000', 32)));
  assert.ok(decoded.includes('Kin and Krust'));
  assert.ok(decoded.includes('291245220261113135643'));
  assert.ok(decoded.includes('rasyid ramadhan'));
  assert.ok(decoded.includes('No.0-56'));
  assert.ok(decoded.includes('Link Kritik dan Saran'));

  const noCashierTpl = { ...CUSTOM_TEMPLATE, showCashier: false };
  const bytes80 = buildEscPosReceiptBytes(RECEIPT_FIXTURE, BRAND_FIXTURE, '80mm', noCashierTpl);
  const decoded80 = Buffer.from(bytes80).toString('ascii');
  assert.ok(decoded80.includes('-'.repeat(48)));
  assert.ok(!decoded80.includes('rasyid ramadhan'));
});

test('rgbaToEscPosRasterBands converts RGBA pixels into GS v 0 bands and compact white feeds', () => {
  // 16x16 RGBA image: first 8 rows have a black left pixel at (0,0), next 8 rows are all white
  const width = 16;
  const height = 16;
  const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
  // Make pixel (0, 0) solid black
  rgba[0] = 0;
  rgba[1] = 0;
  rgba[2] = 0;
  rgba[3] = 255;

  const bands = rgbaToEscPosRasterBands(rgba, width, height, { bandHeight: 8 });
  assert.equal(bands.length, 2);

  // Band 0 is GS v 0 (1D 76 30 00, xL=2, xH=0, yL=8, yH=0) with MSB set in byte 0
  assert.deepEqual(Array.from(bands[0].slice(0, 8)), [0x1d, 0x76, 0x30, 0x00, 2, 0, 8, 0]);
  assert.equal(bands[0][8], 0b10000000);
  assert.equal(bands[0][9], 0);

  // Band 1 is all white -> emits compact ESC J 8 feed command
  assert.deepEqual(Array.from(bands[1]), [0x1b, 0x4a, 8]);
});

test('buildPrintableReceiptHtml renders customized A4 and thermal receipts with safe HTML escaping and no-referrer logo', () => {
  const htmlA4 = buildPrintableReceiptHtml(
    RECEIPT_FIXTURE,
    BRAND_FIXTURE,
    'a4',
    BRAND_FIXTURE.logo,
    CUSTOM_TEMPLATE
  );
  assert.ok(htmlA4.includes('size: A4 portrait'));
  assert.ok(htmlA4.includes('FAKTUR TRANSAKSI'));
  assert.ok(htmlA4.includes('Bianca Castafiore &lt;VIP&gt;'));
  assert.ok(!htmlA4.includes('Bianca Castafiore <VIP>'));
  assert.ok(htmlA4.includes('referrerpolicy="no-referrer"'));

  const html58 = buildPrintableReceiptHtml(
    RECEIPT_FIXTURE,
    BRAND_FIXTURE,
    '58mm',
    BRAND_FIXTURE.logo,
    CUSTOM_TEMPLATE
  );
  assert.ok(html58.includes('size: 58mm auto'));
  assert.ok(html58.includes('width: 58mm'));
  assert.ok(html58.includes('referrerpolicy="no-referrer"'));
  assert.ok(html58.includes('No.0-56'));
  assert.ok(html58.includes('1 x 224.000'));
});

test('computeCrc16Ccitt and buildDynamicQrisPayload convert static EMVCo QRIS to dynamic nominal with valid CRC', () => {
  // Standard test vector for CRC16-CCITT (0xFFFF init, 0x1021 poly): "123456789" -> "29B1"
  assert.equal(computeCrc16Ccitt('123456789'), '29B1');

  // Verify the built-in Kin and Krust QRIS payload has valid CRC16-CCITT ("A76A")
  assert.equal(
    DEFAULT_STORE_QRIS_PAYLOAD.slice(-4),
    computeCrc16Ccitt(DEFAULT_STORE_QRIS_PAYLOAD.slice(0, -4))
  );

  const dynamicQris = buildDynamicQrisPayload(DEFAULT_STORE_QRIS_PAYLOAD, 240000);

  assert.ok(dynamicQris.startsWith('000201010212'));
  assert.ok(dynamicQris.includes('Kin and Krust, Makanan &'));
  assert.ok(dynamicQris.includes('5406240000'));
  const bodyWithoutCrc = dynamicQris.slice(0, -4);
  const crcPart = dynamicQris.slice(-4);
  assert.equal(crcPart, computeCrc16Ccitt(bodyWithoutCrc));

  // Non-EMVCo URLs stay unmodified
  const paymentUrl = 'https://pay.kinandkrust.id/inv/001';
  assert.equal(buildDynamicQrisPayload(paymentUrl, 240000), paymentUrl);
});

test('getReceiptQrisAmount, generateQrDataUrl, and buildPrintableReceiptHtml handle QRIS across A4 and 58mm', async () => {
  assert.equal(getReceiptQrisAmount(RECEIPT_FIXTURE), 229000);
  const poReceipt: ReceiptData = {
    ...RECEIPT_FIXTURE,
    total: 340000,
    paidAmount: 100000,
  };
  assert.equal(getReceiptQrisAmount(poReceipt), 240000);

  const qrDataUrl = await generateQrDataUrl('https://pay.kinandkrust.id/inv/001', 160);
  assert.ok(qrDataUrl && qrDataUrl.startsWith('data:image/png;base64,'));

  const qrisTpl: ReceiptTemplateConfig = {
    ...CUSTOM_TEMPLATE,
    showQris: true,
    qrisLabel: 'Scan QRIS Kasir <Kin>',
  };

  const htmlA4 = buildPrintableReceiptHtml(
    poReceipt,
    BRAND_FIXTURE,
    'a4',
    BRAND_FIXTURE.logo,
    qrisTpl,
    qrDataUrl
  );
  assert.ok(htmlA4.includes('alt="QRIS Pembayaran"'));
  assert.ok(htmlA4.includes('Scan QRIS Kasir &lt;Kin&gt;'));
  assert.ok(htmlA4.includes('Nominal: Rp 240.000'));
  assert.ok(htmlA4.includes('referrerpolicy="no-referrer"'));

  const html58 = buildPrintableReceiptHtml(
    poReceipt,
    BRAND_FIXTURE,
    '58mm',
    BRAND_FIXTURE.logo,
    qrisTpl,
    qrDataUrl
  );
  assert.ok(html58.includes('alt="QRIS Pembayaran"'));
  assert.ok(html58.includes('Scan QRIS Kasir &lt;Kin&gt;'));
  assert.ok(html58.includes('Nominal: Rp 240.000'));
});

test('receipts render Subtotal and Ongkir across ESC/POS, A4 HTML, and 58mm HTML when shippingFee > 0', () => {
  const ongkirReceipt: ReceiptData = {
    ...RECEIPT_FIXTURE,
    items: [{ id: 'PRD-01', name: 'Matilda Whole Cake 20 cm', price: 224000, qty: 1 }],
    subtotal: 224000,
    discount: 4000,
    shippingFee: 15000,
    total: 235000,
    cashReceived: 235000,
    change: 0,
  };

  const escPosBytes = buildEscPosReceiptBytes(
    ongkirReceipt,
    BRAND_FIXTURE,
    '58mm',
    CUSTOM_TEMPLATE
  );
  const escPosAscii = Buffer.from(escPosBytes).toString('ascii');
  assert.ok(escPosAscii.includes(formatEscPosRow('Subtotal', 'Rp 224.000', 32)));
  assert.ok(escPosAscii.includes(formatEscPosRow('Diskon', '-Rp 4.000', 32)));
  assert.ok(escPosAscii.includes(formatEscPosRow('Ongkir', 'Rp 15.000', 32)));
  assert.ok(escPosAscii.includes(formatEscPosRow('Total', 'Rp 235.000', 32)));

  const htmlA4 = buildPrintableReceiptHtml(
    ongkirReceipt,
    BRAND_FIXTURE,
    'a4',
    BRAND_FIXTURE.logo,
    CUSTOM_TEMPLATE
  );
  assert.ok(htmlA4.includes('<span>Ongkir</span><span>Rp 15.000</span>'));
  assert.ok(htmlA4.includes('<span>Subtotal</span><span>Rp 224.000</span>'));

  const html58 = buildPrintableReceiptHtml(
    ongkirReceipt,
    BRAND_FIXTURE,
    '58mm',
    BRAND_FIXTURE.logo,
    CUSTOM_TEMPLATE
  );
  assert.ok(html58.includes('<span>Ongkir</span><span>Rp 15.000</span>'));
});

test('buildPOReceiptData and buildBatchPrintableReceiptHtml render multi-invoice A4 and 58mm HTML with page breaks', async () => {
  const po1Receipt = buildPOReceiptData({
    id: 'PO-101',
    orderDate: '2026-12-06T08:00:00.000Z',
    dueDate: '2026-12-08',
    customer: 'Ibu Sari',
    phone: '08111',
    status: 'Diproses',
    subtotal: 100000,
    discount: 0,
    shippingFee: 10000,
    total: 110000,
    paidAmount: 50000,
    note: 'Pagi',
    items: [{ id: 'PRD-1', name: 'Croissant', price: 25000, qty: 4 }],
    payments: [],
  });
  const po2Receipt = buildPOReceiptData({
    id: 'PO-102',
    orderDate: '2026-12-06T09:00:00.000Z',
    dueDate: '2026-12-09',
    customer: 'Pak Budi',
    phone: '08222',
    status: 'Menunggu',
    subtotal: 80000,
    discount: 5000,
    shippingFee: 0,
    total: 75000,
    paidAmount: 75000,
    note: '',
    items: [{ id: 'PRD-2', name: 'Sourdough', price: 40000, qty: 2 }],
    payments: [],
  });

  assert.equal(po1Receipt.shippingFee, 10000);
  assert.equal(po1Receipt.payment, 'DP / CICILAN');
  assert.equal(po2Receipt.payment, 'LUNAS');

  const qr1 = await generateQrDataUrl('qr-1', 120);
  const qr2 = await generateQrDataUrl('qr-2', 120);

  const qrisTpl: ReceiptTemplateConfig = {
    ...CUSTOM_TEMPLATE,
    showQris: true,
    qrisLabel: 'Scan QRIS untuk Pembayaran',
  };

  const batchA4 = buildBatchPrintableReceiptHtml(
    [po1Receipt, po2Receipt],
    BRAND_FIXTURE,
    'a4',
    BRAND_FIXTURE.logo,
    qrisTpl,
    [qr1, qr2]
  );
  assert.ok(batchA4.includes('<title>Cetak 2 Faktur</title>'));
  assert.ok(batchA4.includes('page-break-after: always'));
  assert.equal((batchA4.match(/<section class="batch-page">/g) || []).length, 2);
  assert.ok(batchA4.includes('No.PO-101'));
  assert.ok(batchA4.includes('No.PO-102'));
  assert.ok(batchA4.includes('Nominal: Rp 60.000'));

  const batch58 = buildBatchPrintableReceiptHtml(
    [po1Receipt, po2Receipt],
    BRAND_FIXTURE,
    '58mm',
    BRAND_FIXTURE.logo,
    qrisTpl,
    [qr1, qr2]
  );
  assert.ok(batch58.includes('width: 58mm'));
  assert.equal((batch58.match(/<section class="batch-page">/g) || []).length, 2);
  assert.ok(batch58.includes('Ibu Sari'));
  assert.ok(batch58.includes('Pak Budi'));
});



