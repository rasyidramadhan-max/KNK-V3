import test from 'node:test';
import assert from 'node:assert/strict';
import type { AppState, PreOrder } from '../types/erp';
import {
  aggregateMultiplePOItems,
  applyBatchPOPayment,
  applyManualIngredientAdjustment,
  applyManualProductStockAdjustment,
  applyPOPayment,
  applyPOStatusChange,
  applyPurchaseNota,
  assignPOProductionGroup,
  buildAssetsCSV,
  buildBackupFilename,
  buildCashflowCSV,
  buildCombinedPOReceiptData,
  buildCookingScheduleWhatsAppMessage,
  buildPOItemsRecapText,
  buildWhatsAppTextShareUrl,
  calculateBOMCost,
  calculateCartTotals,
  calculatePOTotals,
  checkoutCart,
  computeAssetMetrics,
  computeDashboardMetrics,
  computeGopayComparison,
  computeIngredientMetrics,
  computeProfitLossMetrics,
  createBackupBundle,
  createCashflowEntry,
  deleteCashflowEntry,
  extractProductionGroupNames,
  executeProductionBatch,
  formatKloterDateLabel,
  formatKloterFromDate,
  getCashflowDateInputValue,
  getIngredientStockValue,
  getPOProductionProgress,
  groupOrderItemsByPack,
  isDividendCategory,
  normalizePOPayments,
  normalizeProductionGroup,
  parseBackupPayload,
  parseDateFromKloter,
  parsePOIds,
  resolveEditedCashflowDate,
  resolveShippingFee,
  rollbackProductionBatch,
  safeParseArray,
  sanitizeAppState,
  sanitizeOrderItems,
  sanitizePreOrderRecord,
  sanitizeProductionBatchRecord,
  summarizeCookingSchedule,
  summarizePOItemQuantities,
  summarizePOProductionGroups,
  summarizeSettlementByKloter,
  updateCartItemPrice,
  updateCashflowEntry,
  updateExistingPO,
} from './erpLogic';
import { buildPOWhatsAppMessage } from './crmLogic';
import { formatDate } from './format';

function createFixtureState(): AppState {
  return {
    brand: {
      name: 'BakeFlow Artisan Bakery',
      subtitle: 'ERP Bakery, PO & POS',
      address: 'Jl. Roti Hangat No. 12',
      logo: '',
    },
    products: [
      {
        id: 'PRD-01',
        image: '',
        name: 'Butter Croissant',
        category: 'Pastry',
        cost: 11200,
        price: 24000,
        stock: 10,
        bom: [
          { ingredientId: 'BHN-01', qty: 0.1 },
          { ingredientId: 'BHN-02', qty: 0.05 },
        ],
      },
    ],
    ingredients: [
      { id: 'BHN-01', name: 'Tepung', unit: 'kg', stock: 5, minStock: 2, costPerUnit: 15000 },
      { id: 'BHN-02', name: 'Butter', unit: 'kg', stock: 2, minStock: 1, costPerUnit: 160000 },
    ],
    ingredientMovements: [],
    purchases: [],
    productions: [],
    preorders: [
      {
        id: 'PO-101',
        orderDate: '2026-12-01T08:00:00.000Z',
        dueDate: '2026-12-03',
        customer: 'Ibu Melati',
        phone: '0812345',
        status: 'Menunggu',
        subtotal: 240000,
        discount: 0,
        total: 240000,
        paidAmount: 100000,
        note: '',
        items: [{ id: 'PRD-01', name: 'Butter Croissant', price: 24000, qty: 10 }],
        payments: [{ date: '2026-12-01T08:00:00.000Z', amount: 100000, method: 'Transfer', type: 'DP Awal' }],
      },
    ],
    sales: [],
    customers: [],
    cashflow: [
      {
        id: 'CF-1',
        date: '2026-12-01T08:00:00.000Z',
        type: 'masuk',
        category: 'DP Pre-Order',
        note: 'DP #PO-101',
        amount: 100000,
      },
    ],
    assets: [
      {
        id: 'AST-01',
        name: 'Oven Deck',
        category: 'Peralatan Dapur',
        qty: 2,
        price: 5000000,
        purchaseDate: '2026-01-01',
        condition: 'Baik',
        location: 'Dapur',
      },
      {
        id: 'AST-02',
        name: 'Mixer',
        category: 'Peralatan Dapur',
        qty: 1,
        price: 3000000,
        purchaseDate: '2026-01-01',
        condition: 'Perlu Perawatan',
        location: 'Dapur',
      },
    ],
  };
}

test('calculateBOMCost computes unit ingredient cost accurately', () => {
  const state = createFixtureState();
  const cost = calculateBOMCost(state.products[0].bom, state.ingredients);
  // 0.1 * 15000 + 0.05 * 160000 = 1500 + 8000 = 9500
  assert.equal(cost, 9500);
});

test('calculateCartTotals and calculatePOTotals enforce floors, caps, and shippingFee', () => {
  const cartTotals = calculateCartTotals(
    [{ id: 'PRD-01', name: 'Croissant', price: 24000, qty: 2 }],
    8000,
    70000,
    15000
  );
  assert.deepEqual(cartTotals, {
    subtotal: 48000,
    discount: 8000,
    shippingFee: 15000,
    total: 55000,
    change: 15000,
  });

  const poTotals = calculatePOTotals(
    [{ id: 'PRD-01', name: 'Croissant', price: 24000, qty: 2 }],
    0,
    999999,
    20000
  );
  assert.deepEqual(poTotals, {
    subtotal: 48000,
    discount: 0,
    shippingFee: 20000,
    total: 68000,
    dp: 68000,
    remaining: 0,
  });

  assert.equal(resolveShippingFee(48000, 8000, 55000), 15000);
  assert.equal(resolveShippingFee(48000, 0, 48000), 0);
  assert.equal(resolveShippingFee(48000, 0, 48000, 12000), 12000);
});

test('executeProductionBatch deducts ingredients, adds product stock, updates PO status, and rolls back cleanly', () => {
  const state = createFixtureState();
  const result = executeProductionBatch(state, {
    productId: 'PRD-01',
    qty: 10,
    poId: 'PO-101',
    autoUpdatePOStatus: true,
    batchId: 'BCH-TEST',
    nowIso: '2026-12-02T10:00:00.000Z',
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.nextState.products[0].stock, 20);
  assert.equal(result.nextState.ingredients[0].stock, 4); // 5 - (0.1 * 10)
  assert.equal(result.nextState.ingredients[1].stock, 1.5); // 2 - (0.05 * 10)
  assert.equal(result.nextState.preorders[0].status, 'Diproses');
  assert.equal(result.batch.totalCost, 95000);

  // Rejects when insufficient stock
  const overResult = executeProductionBatch(result.nextState, {
    productId: 'PRD-01',
    qty: 100,
  });
  assert.equal(overResult.ok, false);

  // Rollback restores exact prior stocks
  const rolledBack = rollbackProductionBatch(result.nextState, 'BCH-TEST');
  assert.equal(rolledBack.products[0].stock, 10);
  assert.equal(rolledBack.ingredients[0].stock, 5);
  assert.equal(rolledBack.ingredients[1].stock, 2);
  assert.equal(rolledBack.productions.length, 0);
});

test('checkoutCart deducts product stock and records sale + cashflow', () => {
  const state = createFixtureState();
  const res = checkoutCart(state, {
    items: [{ id: 'PRD-01', name: 'Butter Croissant', price: 24000, qty: 3 }],
    customer: 'Budi',
    payment: 'QRIS',
    discount: 2000,
    invId: 'INV-999',
  });

  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.nextState.products[0].stock, 7);
  assert.equal(res.sale.total, 70000);
  assert.equal(res.nextState.sales.length, 1);
  assert.equal(res.nextState.cashflow[0].amount, 70000);
  assert.equal(res.nextState.cashflow[0].type, 'masuk');
  assert.equal(res.nextState.customers.length, 1);
  assert.equal(res.nextState.customers[0].name, 'Budi');
});

test('applyPOPayment marks PO settled and logs cashflow', () => {
  const state = createFixtureState();
  const res = applyPOPayment(state, {
    poId: 'PO-101',
    amount: 140000,
    method: 'Tunai',
  });

  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.isLunas, true);
  assert.equal(res.nextState.preorders[0].paidAmount, 240000);
  assert.equal(res.nextState.preorders[0].payments.length, 2);
  assert.equal(res.nextState.cashflow[0].amount, 140000);
});

test('applyPurchaseNota updates ingredient stock, unit cost, and cashflow', () => {
  const state = createFixtureState();
  const res = applyPurchaseNota(state, {
    notaNo: 'NOTA-55',
    date: '2026-12-02',
    supplier: 'TBK Sinar',
    extraFee: 10000,
    items: [
      {
        ingredientId: 'BHN-01',
        name: 'Tepung',
        unit: 'kg',
        qty: 10,
        actualTotal: 160000,
        unitCost: 16000,
      },
    ],
    updatePrice: true,
    recordCashflow: true,
  });

  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.nota.total, 170000);
  assert.equal(res.nextState.ingredients[0].stock, 15);
  assert.equal(res.nextState.ingredients[0].costPerUnit, 16000);
  assert.equal(res.nextState.cashflow[0].type, 'keluar');
  assert.equal(res.nextState.cashflow[0].amount, 170000);
});

test('computeDashboardMetrics, computeAssetMetrics, and CSV builders return expected values', () => {
  const state = createFixtureState();
  const dash = computeDashboardMetrics(state);
  assert.equal(dash.cashIn, 100000);
  assert.equal(dash.cashOut, 0);
  assert.equal(dash.netCash, 100000);
  assert.equal(dash.unpaidPOCount, 1);
  assert.equal(dash.totalReceivable, 140000);
  assert.equal(dash.totalAssetValue, 13000000);
  assert.equal(dash.totalIngredientValue, 395000);

  const assetMetrics = computeAssetMetrics(state.assets);
  assert.equal(assetMetrics.totalUnits, 3);
  assert.equal(assetMetrics.goodUnits, 2);
  assert.equal(assetMetrics.issueUnits, 1);

  const ingMetrics = computeIngredientMetrics([
    ...state.ingredients,
    { id: 'BHN-03', name: 'Cokelat', unit: 'kg', stock: 1.5, minStock: 2, costPerUnit: 140000 },
    { id: 'BHN-04', name: 'Garam', unit: 'gr', stock: -5, minStock: 10, costPerUnit: 50 },
  ]);
  assert.equal(getIngredientStockValue({ stock: 1.5, costPerUnit: 140000 }), 210000);
  assert.equal(ingMetrics.totalValue, 605000);
  assert.equal(ingMetrics.totalItems, 4);
  assert.equal(ingMetrics.lowStockCount, 2);
  assert.equal(ingMetrics.outOfStockCount, 1);

  assert.ok(buildCashflowCSV(state.cashflow).includes('DP Pre-Order'));
  assert.ok(buildAssetsCSV(state.assets).includes('Oven Deck'));
});

test('aggregateMultiplePOItems sums bread needs across multiple POs and tracks multi-PO batch completion', () => {
  const base = createFixtureState();
  const state: AppState = {
    ...base,
    products: [
      ...base.products,
      {
        id: 'PRD-02',
        image: '',
        name: 'Sourdough Loaf',
        category: 'Roti',
        cost: 15000,
        price: 38000,
        stock: 4,
        bom: [{ ingredientId: 'BHN-01', qty: 0.2 }],
      },
    ],
    ingredients: [
      { id: 'BHN-01', name: 'Tepung', unit: 'kg', stock: 20, minStock: 2, costPerUnit: 15000 },
      { id: 'BHN-02', name: 'Butter', unit: 'kg', stock: 5, minStock: 1, costPerUnit: 160000 },
    ],
    preorders: [
      ...base.preorders,
      {
        id: 'PO-102',
        orderDate: '2026-12-01T09:00:00.000Z',
        dueDate: '2026-12-03',
        customer: 'Pak Budi',
        phone: '0819999',
        status: 'Menunggu',
        subtotal: 272000,
        discount: 0,
        total: 272000,
        paidAmount: 272000,
        note: '',
        items: [
          { id: 'PRD-01', name: 'Butter Croissant', price: 24000, qty: 5 },
          { id: 'PRD-02', name: 'Sourdough Loaf', price: 38000, qty: 4 },
        ],
        payments: [],
      },
    ],
  };

  const initialSummary = aggregateMultiplePOItems(
    state.preorders,
    state.productions,
    state.products,
    state.preorders
  );
  assert.equal(initialSummary.totalOrderedPcs, 19); // 10+5 croissant + 4 sourdough
  assert.equal(initialSummary.totalRemainPcs, 19);
  assert.equal(initialSummary.items.length, 2);
  assert.equal(initialSummary.items[0].productId, 'PRD-01');
  assert.equal(initialSummary.items[0].totalOrdered, 15);
  assert.equal(initialSummary.items[0].remainQty, 15);
  assert.equal(initialSummary.items[0].poBreakdown.length, 2);

  // Produce 15 Butter Croissant linked to BOTH POs
  const batchRes = executeProductionBatch(state, {
    productId: 'PRD-01',
    qty: 15,
    poIds: ['PO-101', 'PO-102'],
    autoUpdatePOStatus: true,
    batchId: 'BCH-MULTI',
  });
  assert.equal(batchRes.ok, true);
  if (!batchRes.ok) return;

  assert.deepEqual(parsePOIds(batchRes.batch.poId), ['PO-101', 'PO-102']);
  assert.equal(batchRes.nextState.preorders[0].status, 'Diproses');
  assert.equal(batchRes.nextState.preorders[1].status, 'Diproses');

  const afterSummary = aggregateMultiplePOItems(
    batchRes.nextState.preorders,
    batchRes.nextState.productions,
    batchRes.nextState.products,
    batchRes.nextState.preorders
  );
  const croissantNeed = afterSummary.items.find((i) => i.productId === 'PRD-01');
  const sourdoughNeed = afterSummary.items.find((i) => i.productId === 'PRD-02');
  assert.equal(croissantNeed?.remainQty, 0);
  assert.equal(sourdoughNeed?.remainQty, 4);
  assert.equal(afterSummary.totalRemainPcs, 4);
  assert.deepEqual(afterSummary.readyPOIds, ['PO-101']);
});

test('applyPOStatusChange deducts product stock on Selesai, prevents double deduction, and restores on revert', () => {
  const base = createFixtureState(); // PRD-01 stock = 10, PO-101 orders 10
  const finished = applyPOStatusChange(base, 'PO-101', 'Selesai');
  assert.equal(finished.stockAction, 'deducted');
  assert.equal(finished.nextState.products[0].stock, 0);
  assert.equal(finished.nextState.preorders[0].stockDeducted, true);

  // Calling Selesai again does NOT deduct twice
  const repeat = applyPOStatusChange(finished.nextState, 'PO-101', 'Selesai');
  assert.equal(repeat.stockAction, 'none');
  assert.equal(repeat.nextState.products[0].stock, 0);

  // Reverting status out of Selesai restores exact deducted stock
  const reverted = applyPOStatusChange(finished.nextState, 'PO-101', 'Diproses');
  assert.equal(reverted.stockAction, 'restored');
  assert.equal(reverted.nextState.products[0].stock, 10);
  assert.equal(reverted.nextState.preorders[0].stockDeducted, false);

  // Completing with less stock than ordered clamps cleanly and restores exact deducted amount
  const lowStockState: AppState = {
    ...base,
    products: [{ ...base.products[0], stock: 4 }],
  };
  const partialFinish = applyPOStatusChange(lowStockState, 'PO-101', 'Selesai');
  assert.equal(partialFinish.stockAction, 'deducted');
  assert.equal(partialFinish.nextState.products[0].stock, 0);
  assert.equal(partialFinish.shortItems.length, 1);

  const partialRevert = applyPOStatusChange(partialFinish.nextState, 'PO-101', 'Dibatalkan');
  assert.equal(partialRevert.nextState.products[0].stock, 4);
});

test('computeProfitLossMetrics isolates Dividen cashflow so it updates cash without reducing Profit & Loss', () => {
  assert.equal(isDividendCategory('Dividen'), true);
  assert.equal(isDividendCategory('dividen pemegang saham'), true);
  assert.equal(isDividendCategory('Penjualan POS'), false);

  const base = createFixtureState();
  const withExpenseAndDividend: AppState = {
    ...base,
    cashflow: [
      ...base.cashflow, // +100.000 DP Pre-Order
      {
        id: 'CF-EXP',
        date: '2026-12-02T09:00:00.000Z',
        type: 'keluar',
        category: 'Listrik & Air',
        note: 'Tagihan listrik',
        amount: 25000,
      },
      {
        id: 'CF-DIV-IN',
        date: '2026-12-02T10:00:00.000Z',
        type: 'masuk',
        category: 'Dividen',
        note: 'Dividen masuk kas',
        amount: 50000,
      },
      {
        id: 'CF-DIV-OUT',
        date: '2026-12-02T11:00:00.000Z',
        type: 'keluar',
        category: 'Dividen',
        note: 'Pembagian dividen owner',
        amount: 40000,
      },
    ],
  };

  const dash = computeDashboardMetrics(withExpenseAndDividend);
  // Real cashflow reflects all cash movements: +100k + 50k = 150k in; 25k + 40k = 65k out -> 85k netCash
  assert.equal(dash.cashIn, 150000);
  assert.equal(dash.cashOut, 65000);
  assert.equal(dash.netCash, 85000);

  // Profit & Loss stays strictly operational: 100k - 25k = 75k (unaffected by Dividen)
  const pl = computeProfitLossMetrics(withExpenseAndDividend.cashflow);
  assert.equal(pl.operatingIncome, 100000);
  assert.equal(pl.operatingExpense, 25000);
  assert.equal(pl.netProfit, 75000);
  assert.equal(pl.dividendIn, 50000);
  assert.equal(pl.dividendOut, 40000);
  assert.equal(pl.totalDividend, 90000);
  assert.deepEqual(dash.profitLoss, pl);
});

test('checkoutCart includes shippingFee in Sale total and cashflow', () => {
  const state = createFixtureState();
  const res = checkoutCart(state, {
    items: [{ id: 'PRD-01', name: 'Butter Croissant', price: 24000, qty: 2 }],
    customer: 'Sari',
    customerPhone: '0812-8888-9999',
    payment: 'Transfer',
    discount: 3000,
    shippingFee: 15000,
    invId: 'INV-ONGKIR',
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.sale.subtotal, 48000);
  assert.equal(res.sale.discount, 3000);
  assert.equal(res.sale.shippingFee, 15000);
  assert.equal(res.sale.total, 60000);
  assert.equal(res.sale.customerPhone, '0812-8888-9999');
  assert.equal(res.nextState.cashflow[0].amount, 60000);
  assert.equal(res.nextState.customers[0].phone, '0812-8888-9999');
});

test('updateExistingPO updates items, ongkir, payment delta cashflow, and reconciles stockDeducted safely', () => {
  const base = createFixtureState(); // PO-101: qty 10 @24k = 240k, paidAmount 100k, PRD-01 stock 10
  // 1) Edit PO: change qty to 5, add 15k shippingFee, increase paidAmount to 130k (+30k)
  const edited = updateExistingPO(base, {
    poId: 'PO-101',
    customer: 'Ibu Melati Updated',
    phone: '089999',
    dueDate: '2026-12-05',
    note: 'Kirim sore',
    items: [{ id: 'PRD-01', name: 'Butter Croissant', price: 24000, qty: 5 }],
    discount: 5000,
    shippingFee: 15000,
    paidAmount: 130000,
    paymentMethod: 'QRIS',
    cashflowId: 'CF-EDIT-1',
  });
  assert.equal(edited.ok, true);
  if (!edited.ok) return;

  assert.equal(edited.preorder.customer, 'Ibu Melati Updated');
  assert.equal(edited.preorder.subtotal, 120000);
  assert.equal(edited.preorder.discount, 5000);
  assert.equal(edited.preorder.shippingFee, 15000);
  assert.equal(edited.preorder.total, 130000);
  assert.equal(edited.preorder.paidAmount, 130000);
  assert.equal(edited.nextState.cashflow[0].id, 'CF-EDIT-1');
  assert.equal(edited.nextState.cashflow[0].type, 'masuk');
  assert.equal(edited.nextState.cashflow[0].amount, 30000);

  // 2) Mark completed (stock deducted: 10 - 5 = 5 remaining), then edit qty from 5 -> 3 and lower paidAmount
  const completed = applyPOStatusChange(edited.nextState, 'PO-101', 'Selesai');
  assert.equal(completed.nextState.products[0].stock, 5);

  const editedAfterFinish = updateExistingPO(completed.nextState, {
    poId: 'PO-101',
    customer: 'Ibu Melati Updated',
    phone: '089999',
    dueDate: '2026-12-05',
    note: 'Kurangi qty jadi 3',
    items: [{ id: 'PRD-01', name: 'Butter Croissant', price: 24000, qty: 3 }],
    discount: 0,
    shippingFee: 10000,
    paidAmount: 82000,
    paymentMethod: 'Transfer',
    cashflowId: 'CF-EDIT-2',
  });
  assert.equal(editedAfterFinish.ok, true);
  if (!editedAfterFinish.ok) return;

  // Restored 5 -> 10, deducted new 3 -> 7
  assert.equal(editedAfterFinish.nextState.products[0].stock, 7);
  assert.equal(editedAfterFinish.preorder.total, 82000);
  // Paid dropped 130k -> 82k => 48k correction cashflow out
  assert.equal(editedAfterFinish.nextState.cashflow[0].type, 'keluar');
  assert.equal(editedAfterFinish.nextState.cashflow[0].amount, 48000);
});

test('safeParseArray, normalizePOPayments, sanitizePreOrderRecord, and formatDate guard against malformed data', () => {
  assert.deepEqual(safeParseArray('[]'), []);
  assert.deepEqual(safeParseArray('"[{\\"amount\\":50000}]"'), [{ amount: 50000 }]);
  assert.deepEqual(safeParseArray({ broken: true }), []);
  assert.deepEqual(safeParseArray('not-json'), []);

  const normalizedPayments = normalizePOPayments(
    [null, { date: { weird: 1 }, amount: '25000', method: '', type: '' }],
    '2026-12-01T08:00:00.000Z'
  );
  assert.equal(normalizedPayments.length, 1);
  assert.equal(normalizedPayments[0].amount, 25000);
  assert.equal(normalizedPayments[0].method, 'QRIS');
  assert.equal(normalizedPayments[0].type, 'Pembayaran');
  assert.equal(normalizedPayments[0].date, '2026-12-01T08:00:00.000Z');

  const sanitized = sanitizePreOrderRecord({
    id: 'PO-CORRUPT',
    orderDate: '2026-12-01T08:00:00.000Z',
    dueDate: '2026-12-04',
    customer: 'Ani',
    phone: '0812',
    subtotal: 50000,
    discount: 0,
    total: 60000,
    paidAmount: 20000,
    items: '[{"id":"PRD-01","name":"Roti","price":25000,"qty":2}]' as unknown as PreOrder['items'],
    payments: '{"bad":true}' as unknown as PreOrder['payments'],
  });
  assert.ok(sanitized);
  assert.equal(Array.isArray(sanitized?.items), true);
  assert.equal(sanitized?.items.length, 1);
  assert.equal(Array.isArray(sanitized?.payments), true);
  assert.equal(sanitized?.payments.length, 0);
  assert.equal(sanitized?.shippingFee, 10000);

  // formatDate always returns string, never an object or "[object Object]"
  assert.equal(formatDate({} as unknown as string), '-');
  assert.equal(formatDate(null as unknown as string), '-');
  assert.equal(formatDate(undefined as unknown as string), '-');
  assert.ok(formatDate('2026-12-01T08:00:00.000Z').length > 0);
});

test('createBackupBundle and parseBackupPayload export, validate, and sanitize restore files', () => {
  const defaults = createFixtureState();
  assert.equal(buildBackupFilename(new Date('2026-12-06T12:00:00Z')), 'kin-krust-backup-2026-12-06.json');

  const bundle = createBackupBundle({
    state: defaults,
    receiptTemplate: { storeName: 'Kin & Krust Bakery', showQris: true, qrisPayload: '000201' },
    printFormat: '58mm',
    exportedAt: '2026-12-06T12:00:00.000Z',
  });
  assert.equal(bundle.version, 1);
  assert.equal(bundle.printFormat, '58mm');

  const parsed = parseBackupPayload(JSON.stringify(bundle), defaults);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.counts.products, 1);
  assert.equal(parsed.counts.preorders, 1);
  assert.equal(parsed.printFormat, '58mm');
  assert.equal(parsed.receiptTemplate?.qrisPayload, '000201');
  assert.equal(parsed.state.preorders[0].id, 'PO-101');

  // Rejects invalid / unrelated JSON cleanly
  assert.equal(parseBackupPayload('', defaults).ok, false);
  assert.equal(parseBackupPayload('{broken', defaults).ok, false);
  assert.equal(parseBackupPayload('{"hello":"world"}', defaults).ok, false);

  // Sanitizes corrupted payments inside restored backup
  const dirtyRaw = JSON.stringify({
    preorders: [
      {
        id: 'PO-RESTORE',
        orderDate: {},
        dueDate: '2026-12-09',
        customer: 'Sari',
        phone: '0811',
        status: 'Menunggu',
        subtotal: 50000,
        discount: 0,
        total: 60000,
        paidAmount: 20000,
        items: '[{"id":"PRD-01","name":"Roti","price":25000,"qty":2}]',
        payments: 'not-array',
      },
    ],
  });
  const cleaned = parseBackupPayload(dirtyRaw, defaults);
  assert.equal(cleaned.ok, true);
  if (!cleaned.ok) return;
  assert.equal(cleaned.state.preorders[0].payments.length, 0);
  assert.equal(cleaned.state.preorders[0].items.length, 1);
  assert.equal(cleaned.state.preorders[0].shippingFee, 10000);
});

test('parsePOIds, getPOProductionProgress, aggregateMultiplePOItems, and applyPOStatusChange survive malformed legacy data', () => {
  assert.deepEqual(parsePOIds(202601 as unknown as string), ['202601']);
  assert.deepEqual(parsePOIds({} as unknown as string), []);
  assert.deepEqual(parsePOIds(['PO-1', 22] as unknown as string), ['PO-1', '22']);

  const dirtyBatch = sanitizeProductionBatchRecord({
    id: 101 as unknown as string,
    date: {} as unknown as string,
    productId: 'PRD-01',
    productName: null as unknown as string,
    poId: 202601 as unknown as string,
    qty: 4,
    totalCost: 10000,
    note: {} as unknown as string,
    materialsUsed: null as unknown as AppState['productions'][number]['materialsUsed'],
  });
  assert.ok(dirtyBatch);
  assert.equal(dirtyBatch?.poId, '202601');
  assert.deepEqual(dirtyBatch?.materialsUsed, []);

  const state = createFixtureState();
  const dirtyPO: PreOrder = {
    ...state.preorders[0],
    id: '202601',
    items: [
      null as unknown as PreOrder['items'][number],
      { id: 'PRD-01', name: 'Butter Croissant', price: 24000, qty: 4 },
    ],
    stockDeductedItems: 'corrupt' as unknown as Record<string, number>,
  };

  const progress = getPOProductionProgress(dirtyPO, [dirtyBatch!], [dirtyPO]);
  assert.equal(progress.producedByProduct['PRD-01'], 4);
  assert.equal(progress.allDone, true);

  const agg = aggregateMultiplePOItems([dirtyPO], [dirtyBatch!], state.products, [dirtyPO]);
  assert.equal(agg.totalOrderedPcs, 4);
  assert.equal(agg.totalProducedPcs, 4);
  assert.equal(agg.totalRemainPcs, 0);

  const dirtyState: AppState = {
    ...state,
    preorders: [dirtyPO],
    productions: [dirtyBatch!],
  };
  const finished = applyPOStatusChange(dirtyState, '202601', 'Selesai');
  assert.equal(finished.stockAction, 'deducted');
  assert.equal(finished.nextState.products[0].stock, 6);

  const reverted = applyPOStatusChange(finished.nextState, '202601', 'Menunggu');
  assert.equal(reverted.stockAction, 'restored');
  assert.equal(reverted.nextState.products[0].stock, 10);
});

test('applyManualIngredientAdjustment and automatic purchase/production/rollback movements maintain full ingredient ledger', () => {
  const base = createFixtureState();

  // 1) Manual add (+)
  const addRes = applyManualIngredientAdjustment(base, {
    ingredientId: 'BHN-01',
    type: 'masuk',
    qty: 3.5,
    note: 'Stok Opname Masuk',
    nowIso: '2026-12-07T08:00:00.000Z',
    movementId: 'MOV-ADD',
  });
  assert.equal(addRes.ok, true);
  if (!addRes.ok) return;
  assert.equal(addRes.nextState.ingredients[0].stock, 8.5);
  assert.equal(addRes.nextState.ingredientMovements.length, 1);
  assert.equal(addRes.movement.type, 'masuk');
  assert.equal(addRes.movement.source, 'Penyesuaian Manual');
  assert.equal(addRes.movement.stockAfter, 8.5);

  // 2) Manual subtract (-) exceeding available stock fails cleanly
  const overOut = applyManualIngredientAdjustment(addRes.nextState, {
    ingredientId: 'BHN-01',
    type: 'keluar',
    qty: 50,
    note: 'Terlalu banyak',
  });
  assert.equal(overOut.ok, false);

  // 3) Valid manual subtract (-)
  const subRes = applyManualIngredientAdjustment(addRes.nextState, {
    ingredientId: 'BHN-01',
    type: 'keluar',
    qty: 1.5,
    note: 'Bahan Tumpah',
    movementId: 'MOV-SUB',
  });
  assert.equal(subRes.ok, true);
  if (!subRes.ok) return;
  assert.equal(subRes.nextState.ingredients[0].stock, 7);
  assert.equal(subRes.nextState.ingredientMovements[0].type, 'keluar');
  assert.equal(subRes.nextState.ingredientMovements[0].stockAfter, 7);

  // 4) Purchase nota logs 'masuk'
  const purRes = applyPurchaseNota(subRes.nextState, {
    notaNo: 'NOTA-77',
    date: '2026-12-07',
    supplier: 'TBK Jaya',
    extraFee: 0,
    items: [
      {
        ingredientId: 'BHN-01',
        name: 'Tepung',
        unit: 'kg',
        qty: 3,
        actualTotal: 45000,
        unitCost: 15000,
      },
    ],
    updatePrice: false,
    recordCashflow: false,
  });
  assert.equal(purRes.ok, true);
  if (!purRes.ok) return;
  assert.equal(purRes.nextState.ingredients[0].stock, 10);
  assert.equal(purRes.nextState.ingredientMovements[0].source, 'Nota Pembelian');
  assert.equal(purRes.nextState.ingredientMovements[0].type, 'masuk');
  assert.equal(purRes.nextState.ingredientMovements[0].stockAfter, 10);

  // 5) Production logs 'keluar' for used materials, rollback logs 'masuk'
  const prodRes = executeProductionBatch(purRes.nextState, {
    productId: 'PRD-01',
    qty: 5,
    batchId: 'BCH-MOV',
  });
  assert.equal(prodRes.ok, true);
  if (!prodRes.ok) return;
  const prodMovements = prodRes.nextState.ingredientMovements.filter(
    (m) => m.source === 'Produksi & BOM'
  );
  assert.equal(prodMovements.length, 2);
  assert.equal(prodMovements[0].type, 'keluar');

  const rbState = rollbackProductionBatch(prodRes.nextState, 'BCH-MOV');
  const rbMovements = rbState.ingredientMovements.filter(
    (m) => m.source === 'Rollback Produksi'
  );
  assert.equal(rbMovements.length, 2);
  assert.equal(rbMovements[0].type, 'masuk');
  assert.equal(rbState.ingredients[0].stock, 10);

  // 6) Backup round-trip preserves ingredientMovements
  const bundle = createBackupBundle({ state: rbState });
  const parsed = parseBackupPayload(JSON.stringify(bundle), base);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.state.ingredientMovements.length, rbState.ingredientMovements.length);
  }
});

test('applyManualProductStockAdjustment and updateCartItemPrice keep master prices intact during temporary POS edits', () => {
  const base = createFixtureState();

  const plusProd = applyManualProductStockAdjustment(base, { productId: 'PRD-01', delta: 4 });
  assert.equal(plusProd.ok, true);
  if (!plusProd.ok) return;
  assert.equal(plusProd.product.stock, 14);

  const minusProd = applyManualProductStockAdjustment(plusProd.nextState, {
    productId: 'PRD-01',
    delta: -4,
  });
  assert.equal(minusProd.ok, true);
  if (!minusProd.ok) return;
  assert.equal(minusProd.product.stock, 10);

  const zeroFail = applyManualProductStockAdjustment(minusProd.nextState, {
    productId: 'PRD-01',
    delta: -99,
  });
  assert.equal(zeroFail.ok, false);

  // Temporary price override in POS cart does NOT change product catalog price
  const initialCart = [{ id: 'PRD-01', name: 'Butter Croissant', price: 24000, qty: 2 }];
  const discountedCart = updateCartItemPrice(initialCart, 'PRD-01', 19500);
  assert.equal(discountedCart[0].price, 19500);

  const checkout = checkoutCart(minusProd.nextState, {
    items: discountedCart,
    customer: 'Ani',
    payment: 'Tunai',
    discount: 0,
    cashReceived: 50000,
    invId: 'INV-TMP',
  });
  assert.equal(checkout.ok, true);
  if (!checkout.ok) return;
  assert.equal(checkout.sale.total, 39000);
  assert.equal(checkout.nextState.products[0].price, 24000); // master price untouched
});

test('sanitizeAppState and parseBackupPayload preserve ingredient images and fallback cleanly', () => {
  const base = createFixtureState();
  base.ingredients[0] = {
    ...base.ingredients[0],
    image: 'https://example.com/flour.jpg',
  };
  base.ingredients.push({
    id: 'BHN-NEW',
    image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    name: 'Matcha Powder',
    unit: 'gr',
    stock: 500,
    minStock: 100,
    costPerUnit: 350,
  });

  const bundle = createBackupBundle({ state: base });
  const parsed = parseBackupPayload(JSON.stringify(bundle), createFixtureState());
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.state.ingredients[0].image, 'https://example.com/flour.jpg');
  assert.equal(parsed.state.ingredients[2].image, 'data:image/jpeg;base64,/9j/4AAQSkZJRg==');

  const sanitizedWithoutImg = sanitizeAppState(
    {
      ingredients: [{ id: 'BHN-99', name: 'Garam', unit: 'gr', stock: 100, minStock: 10, costPerUnit: 20 }],
    },
    createFixtureState()
  );
  assert.equal(sanitizedWithoutImg.ingredients[0].image, '');
});

test('computeGopayComparison routes all non-cancelled POS/PO QRIS inflows and deducts all expenses from single GoPay balance without double counting', () => {
  const base = createFixtureState();
  const state: AppState = {
    ...base,
    sales: [
      {
        id: 'INV-201',
        date: '2026-12-08T08:00:00',
        customer: 'Budi',
        payment: 'QRIS',
        subtotal: 93000,
        discount: 0,
        total: 93000,
        items: [],
      },
      {
        id: 'INV-202',
        date: '2026-12-08T09:00:00',
        customer: 'Ani',
        payment: 'QRIS',
        subtotal: 50000,
        discount: 0,
        total: 50000,
        items: [],
      },
      {
        id: 'INV-203',
        date: '2026-11-25T10:00:00',
        customer: 'Siti',
        payment: 'GoPay',
        subtotal: 120000,
        discount: 0,
        total: 120000,
        items: [],
      },
    ],
    preorders: [
      {
        id: 'PO-201',
        orderDate: '2026-12-08T07:00:00',
        dueDate: '2026-12-09',
        customer: 'PT Maju',
        phone: '081',
        status: 'Diproses',
        subtotal: 430000,
        discount: 0,
        total: 430000,
        paidAmount: 430000,
        note: '',
        items: [],
        payments: [{ date: '2026-12-08T07:00:00', amount: 430000, method: 'QRIS', type: 'Lunas' }],
      },
      {
        id: 'PO-202',
        orderDate: '2026-12-08T07:30:00',
        dueDate: '2026-12-09',
        customer: 'Batal',
        phone: '082',
        status: 'Dibatalkan',
        subtotal: 100000,
        discount: 0,
        total: 100000,
        paidAmount: 100000,
        note: '',
        items: [],
        payments: [{ date: '2026-12-08T07:30:00', amount: 100000, method: 'QRIS', type: 'DP' }],
      },
    ],
    cashflow: [
      // Auto-generated POS/PO/PO-correction entries should NOT be double counted
      {
        id: 'CF-AUTO-1',
        date: '2026-12-08T08:00:00',
        type: 'masuk',
        category: 'Penjualan POS',
        note: 'Penjualan #INV-201 (Budi - QRIS)',
        amount: 93000,
      },
      {
        id: 'CF-AUTO-2',
        date: '2026-12-08T09:00:00',
        type: 'masuk',
        category: 'Penjualan POS',
        note: 'Penjualan #INV-202 (Ani - QRIS)',
        amount: 50000,
      },
      {
        id: 'CF-AUTO-3',
        date: '2026-11-25T10:00:00',
        type: 'masuk',
        category: 'Penjualan POS',
        note: 'Penjualan #INV-203 (Siti - GoPay)',
        amount: 120000,
      },
      {
        id: 'CF-AUTO-4',
        date: '2026-12-08T07:00:00',
        type: 'masuk',
        category: 'Pelunasan Pre-Order',
        note: 'Lunas Pre-Order #PO-201 (PT Maju - QRIS)',
        amount: 430000,
      },
      {
        id: 'CF-AUTO-CORR',
        date: '2026-12-08T07:05:00',
        type: 'keluar',
        category: 'Koreksi Pembayaran PO',
        note: 'Penyesuaian Edit PO #PO-999 (Test - QRIS)',
        amount: 99999,
      },
      // Manual inflow + All expense types (Belanja Bahan Baku & Biaya MDR GoPay)
      {
        id: 'CF-IN-1',
        date: '2026-12-08T06:30:00',
        type: 'masuk',
        category: 'Setoran Modal',
        note: 'Top up modal awal GoPay',
        amount: 100000,
      },
      {
        id: 'CF-EXP-1',
        date: '2026-12-08T10:00:00',
        type: 'keluar',
        category: 'Belanja Bahan Baku',
        note: 'Nota #NOTA-202601 (TBK Sumber Sari)',
        amount: 200000,
      },
      {
        id: 'CF-EXP-2',
        date: '2026-12-08T11:00:00',
        type: 'keluar',
        category: 'Biaya MDR GoPay',
        note: 'Potongan MDR GoPay Merchant',
        amount: 3000,
      },
    ],
  };

  // All time: POS (93k + 50k + 120k = 263k) + PO (430k) + Other In (100k) - Expenses (200k + 3k = 203k) = 590k
  const emptyRes = computeGopayComparison({
    sales: state.sales,
    preorders: state.preorders,
    cashflow: state.cashflow,
    gopayInput: null,
    period: 'all',
  });
  assert.equal(emptyRes.posTotal, 263000);
  assert.equal(emptyRes.poTotal, 430000);
  assert.equal(emptyRes.otherInTotal, 100000);
  assert.equal(emptyRes.expenseTotal, 203000);
  assert.equal(emptyRes.manualNetTotal, -103000);
  assert.equal(emptyRes.systemTotal, 590000);
  assert.equal(emptyRes.status, 'empty');
  assert.equal(emptyRes.difference, null);

  // Parity check: when all POs are active and cashflow entries match, systemTotal equals dashboard netCash
  const balancedState: AppState = {
    ...state,
    preorders: state.preorders.filter((p) => p.status !== 'Dibatalkan'),
    cashflow: state.cashflow.filter((c) => c.id !== 'CF-AUTO-CORR'),
  };
  assert.equal(
    computeGopayComparison({
      sales: balancedState.sales,
      preorders: balancedState.preorders,
      cashflow: balancedState.cashflow,
      gopayInput: null,
      period: 'all',
    }).systemTotal,
    computeDashboardMetrics(balancedState).netCash
  );

  // Today only (2026-12-08): POS (93k + 50k = 143k) + PO (430k) + In (100k) - Out (203k) = 470k
  const refDate = new Date(2026, 11, 8, 15, 0, 0);
  const matched = computeGopayComparison({
    sales: state.sales,
    preorders: state.preorders,
    cashflow: state.cashflow,
    gopayInput: 470000,
    period: 'today',
    referenceDate: refDate,
  });
  assert.equal(matched.systemTotal, 470000);
  assert.equal(matched.difference, 0);
  assert.equal(matched.status, 'matched');

  // GoPay higher by Rp 15.000
  const higher = computeGopayComparison({
    sales: state.sales,
    preorders: state.preorders,
    cashflow: state.cashflow,
    gopayInput: 485000,
    period: 'today',
    referenceDate: refDate,
  });
  assert.equal(higher.difference, 15000);
  assert.equal(higher.absDifference, 15000);
  assert.equal(higher.status, 'gopay_higher');

  // GoPay lower by Rp 20.000
  const lower = computeGopayComparison({
    sales: state.sales,
    preorders: state.preorders,
    cashflow: state.cashflow,
    gopayInput: 450000,
    period: 'today',
    referenceDate: refDate,
  });
  assert.equal(lower.difference, -20000);
  assert.equal(lower.absDifference, 20000);
  assert.equal(lower.status, 'gopay_lower');
});

test('PO production group classification: date->KLO-MMDDYY, normalize, assign, edit, summarize, and preserve across backup', () => {
  assert.equal(formatKloterFromDate('2026-12-09'), 'KLO-120926');
  assert.equal(formatKloterFromDate('2026-01-05'), 'KLO-010526');
  assert.equal(formatKloterFromDate('invalid'), '');
  assert.equal(parseDateFromKloter('KLO-120926'), '2026-12-09');
  assert.equal(parseDateFromKloter('klo-010526'), '2026-01-05');
  assert.equal(parseDateFromKloter('Kloter Pagi'), '');

  assert.equal(normalizeProductionGroup('  Kloter   Pagi  '), 'Kloter Pagi');
  assert.equal(normalizeProductionGroup(null), '');

  const base = createFixtureState();
  const poB: PreOrder = {
    id: 'PO-102',
    orderDate: '2026-12-01T09:00:00.000Z',
    dueDate: '2026-12-03',
    customer: 'Pak Budi',
    phone: '0819999',
    status: 'Diproses',
    subtotal: 240000,
    discount: 0,
    total: 240000,
    paidAmount: 240000,
    note: '',
    items: [{ id: 'PRD-01', name: 'Butter Croissant', price: 24000, qty: 6 }],
    payments: [],
  };
  const poDone: PreOrder = {
    ...poB,
    id: 'PO-103',
    status: 'Selesai',
    productionGroup: 'Kloter Pagi',
  };
  const poCancelled: PreOrder = {
    ...poB,
    id: 'PO-104',
    status: 'Dibatalkan',
    productionGroup: 'Batch Sore',
  };

  const assigned = assignPOProductionGroup(
    [...base.preorders, poB, poDone, poCancelled],
    ['PO-101', 'PO-102'],
    '  Batch   Gabungan '
  );
  assert.equal(assigned[0].productionGroup, 'Batch Gabungan');
  assert.equal(assigned[1].productionGroup, 'Batch Gabungan');
  assert.equal(assigned[2].productionGroup, 'Kloter Pagi');

  // Group names across all POs deduped case-insensitively
  assert.deepEqual(extractProductionGroupNames(assigned), [
    'Batch Gabungan',
    'Kloter Pagi',
    'Batch Sore',
  ]);

  // Summarize active POs (only Menunggu & Diproses, ignores Selesai & Dibatalkan)
  const batchPartial = executeProductionBatch(
    { ...base, preorders: assigned },
    {
      productId: 'PRD-01',
      qty: 4,
      poIds: ['PO-101'],
      batchId: 'BCH-GRP',
    }
  );
  assert.equal(batchPartial.ok, true);
  if (!batchPartial.ok) return;

  const summary = summarizePOProductionGroups(
    batchPartial.nextState.preorders,
    batchPartial.nextState.productions
  );
  assert.equal(summary.groups.length, 1);
  assert.equal(summary.groups[0].groupName, 'Batch Gabungan');
  assert.deepEqual(summary.groups[0].poIds, ['PO-101', 'PO-102']);
  assert.equal(summary.groups[0].poCount, 2);
  assert.equal(summary.groups[0].totalPcs, 16);
  assert.equal(summary.groups[0].remainPcs, 12); // 16 - 4
  assert.equal(summary.ungroupedPOs.length, 0);

  // Clear classification on PO-102 -> moves into ungroupedPOs
  const cleared = assignPOProductionGroup(batchPartial.nextState.preorders, ['PO-102'], '');
  assert.equal(cleared[1].productionGroup, undefined);
  const summaryAfterClear = summarizePOProductionGroups(
    cleared,
    batchPartial.nextState.productions
  );
  assert.equal(summaryAfterClear.groups[0].poCount, 1);
  assert.equal(summaryAfterClear.ungroupedPOs.length, 1);
  assert.equal(summaryAfterClear.ungroupedPOs[0].id, 'PO-102');

  // updateExistingPO persists productionGroup change cleanly
  const editRes = updateExistingPO(
    { ...batchPartial.nextState, preorders: cleared },
    {
      poId: 'PO-102',
      customer: 'Pak Budi',
      phone: '0819999',
      dueDate: '2026-12-03',
      note: '',
      productionGroup: 'Kloter Siang',
      items: [{ id: 'PRD-01', name: 'Butter Croissant', price: 24000, qty: 6 }],
      discount: 0,
    }
  );
  assert.equal(editRes.ok, true);
  if (!editRes.ok) return;
  assert.equal(editRes.preorder.productionGroup, 'Kloter Siang');

  // sanitizePreOrderRecord & backup round-trip preserve productionGroup
  const sanitized = sanitizePreOrderRecord(editRes.preorder);
  assert.equal(sanitized?.productionGroup, 'Kloter Siang');
  const bundle = createBackupBundle({ state: editRes.nextState });
  const parsed = parseBackupPayload(JSON.stringify(bundle), base);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.state.preorders[1].productionGroup, 'Kloter Siang');
  }
});

test('summarizeCookingSchedule groups active POs chronologically by kloter with customer details and product totals', () => {
  assert.ok(formatKloterDateLabel('KLO-120926').length > 0);
  assert.equal(formatKloterDateLabel('invalid'), '');

  const base = createFixtureState();
  const po1: PreOrder = {
    ...base.preorders[0],
    id: 'PO-201',
    customer: 'Ibu Melati',
    dueDate: '2026-12-10',
    status: 'Menunggu',
    productionGroup: 'KLO-121526',
    items: [{ id: 'PRD-01', name: 'Butter Croissant', price: 24000, qty: 10 }],
  };
  const po2: PreOrder = {
    ...base.preorders[0],
    id: 'PO-202',
    customer: 'Pak Budi',
    dueDate: '2026-12-09',
    status: 'Diproses',
    productionGroup: 'KLO-120926',
    items: [{ id: 'PRD-01', name: 'Butter Croissant', price: 24000, qty: 6 }],
  };
  const po3: PreOrder = {
    ...base.preorders[0],
    id: 'PO-203',
    customer: 'Kafe Senja',
    dueDate: '2026-12-11',
    status: 'Menunggu',
    items: [{ id: 'PRD-02', name: 'Pain au Chocolat', price: 27000, qty: 8 }],
  };
  const poReady: PreOrder = {
    ...base.preorders[0],
    id: 'PO-204',
    customer: 'Sudah Siap',
    status: 'Siap Diambil',
    productionGroup: 'KLO-120926',
  };
  const poCancelled: PreOrder = {
    ...base.preorders[0],
    id: 'PO-205',
    customer: 'Batal',
    status: 'Dibatalkan',
    productionGroup: 'KLO-120926',
  };

  const prod = executeProductionBatch(
    { ...base, preorders: [po1, po2, po3, poReady, poCancelled] },
    { productId: 'PRD-01', qty: 4, poIds: ['PO-201'], batchId: 'BCH-COOK' }
  );
  assert.equal(prod.ok, true);
  if (!prod.ok) return;

  const schedule = summarizeCookingSchedule(prod.nextState.preorders, prod.nextState.productions);
  assert.equal(schedule.totalGroups, 3);
  assert.equal(schedule.totalPOs, 3);
  assert.equal(schedule.totalPcs, 24);
  assert.equal(schedule.totalRemainPcs, 20);

  // Sorted earliest kloter date first (KLO-120926), then KLO-121526, then ungrouped
  assert.equal(schedule.groups[0].label, 'KLO-120926');
  assert.equal(schedule.groups[0].pos[0].customer, 'Pak Budi');
  assert.equal(schedule.groups[0].remainPcs, 6);

  assert.equal(schedule.groups[1].label, 'KLO-121526');
  assert.equal(schedule.groups[1].pos[0].customer, 'Ibu Melati');
  assert.equal(schedule.groups[1].pos[0].producedPcs, 4);
  assert.equal(schedule.groups[1].pos[0].remainPcs, 6);
  assert.equal(schedule.groups[1].productTotals[0].remainQty, 6);

  assert.equal(schedule.groups[2].isUngrouped, true);
  assert.equal(schedule.groups[2].label, 'Belum Masuk Kloter');
  assert.equal(schedule.groups[2].pos[0].id, 'PO-203');

  // Full WA message includes all kloters, product summary, and PO customer entries
  const fullWaMsg = buildCookingScheduleWhatsAppMessage({
    schedule,
    brandName: 'Kin & Krust',
  });
  assert.ok(fullWaMsg.includes('*JADWAL MASAK & DAFTAR PO — Kin & Krust*'));
  assert.ok(fullWaMsg.includes('*KLO-120926*'));
  assert.ok(fullWaMsg.includes('Pak Budi'));
  assert.ok(fullWaMsg.includes('*KLO-121526*'));
  assert.ok(fullWaMsg.includes('Ibu Melati'));
  assert.ok(fullWaMsg.includes('Kafe Senja'));

  // Single kloter WA message isolates only targetGroupKey
  const singleWaMsg = buildCookingScheduleWhatsAppMessage({
    schedule,
    brandName: 'Kin & Krust',
    targetGroupKey: 'klo-121526',
  });
  assert.ok(singleWaMsg.includes('*KLO-121526*'));
  assert.ok(singleWaMsg.includes('Ibu Melati'));
  assert.ok(!singleWaMsg.includes('Pak Budi'));

  const waUrl = buildWhatsAppTextShareUrl(singleWaMsg);
  assert.ok(waUrl.startsWith('https://wa.me/?text='));
  assert.ok(decodeURIComponent(waUrl.split('?text=')[1]).includes('Ibu Melati'));
  assert.equal(buildWhatsAppTextShareUrl('   '), '');
});

test('summarizeSettlementByKloter groups active POs by kloter with totals, paid counts, and remaining receivables', () => {
  const base = createFixtureState();
  const preorders: PreOrder[] = [
    {
      ...base.preorders[0],
      id: 'PO-301',
      customer: 'Ibu Melati',
      dueDate: '2026-12-10',
      status: 'Menunggu',
      productionGroup: 'KLO-120926',
      total: 390000,
      paidAmount: 150000,
    },
    {
      ...base.preorders[0],
      id: 'PO-302',
      customer: 'PT Maju',
      dueDate: '2026-12-10',
      status: 'Diproses',
      productionGroup: 'KLO-120926',
      total: 430000,
      paidAmount: 430000,
    },
    {
      ...base.preorders[0],
      id: 'PO-303',
      customer: 'Pak Andi',
      dueDate: '2026-12-12',
      status: 'Menunggu',
      total: 200000,
      paidAmount: 50000,
    },
    {
      ...base.preorders[0],
      id: 'PO-304',
      customer: 'Lunas Kloter Lain',
      dueDate: '2026-12-08',
      status: 'Selesai',
      productionGroup: 'KLO-120826',
      total: 100000,
      paidAmount: 100000,
    },
    {
      ...base.preorders[0],
      id: 'PO-305',
      customer: 'Dibatalkan',
      status: 'Dibatalkan',
      productionGroup: 'KLO-120926',
      total: 500000,
      paidAmount: 0,
    },
  ];

  const groups = summarizeSettlementByKloter(preorders);
  assert.equal(groups.length, 3);

  // Unpaid kloters first, sorted by kloter date then ungrouped, settled kloter last
  assert.equal(groups[0].label, 'KLO-120926');
  assert.equal(groups[0].totalPOCount, 2);
  assert.equal(groups[0].paidPOCount, 1);
  assert.equal(groups[0].unpaidPOCount, 1);
  assert.equal(groups[0].totalAmount, 820000);
  assert.equal(groups[0].paidAmount, 580000);
  assert.equal(groups[0].remainingAmount, 240000);
  assert.equal(groups[0].unpaidPOs[0].id, 'PO-301');

  assert.equal(groups[1].label, 'Tanpa Kloter');
  assert.equal(groups[1].isUngrouped, true);
  assert.equal(groups[1].remainingAmount, 150000);

  assert.equal(groups[2].label, 'KLO-120826');
  assert.equal(groups[2].unpaidPOCount, 0);
  assert.equal(groups[2].paidPOCount, 1);
  assert.equal(groups[2].remainingAmount, 0);
});

test('createCashflowEntry, updateCashflowEntry, and deleteCashflowEntry edit/remove entries cleanly and update dashboard & profit-loss metrics', () => {
  const base: AppState = { ...createFixtureState(), cashflow: [] };

  // 1) Create manual expense
  const created = createCashflowEntry(base.cashflow, {
    id: 'CF-NEW-1',
    type: 'keluar',
    category: 'Operasional Lainnya',
    amount: 50000,
    note: 'Salah ketik listrik',
    date: '2026-12-10',
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.cashflow.length, 1);
  assert.equal(created.entry.amount, 50000);
  assert.equal(getCashflowDateInputValue(created.entry.date), '2026-12-10');

  // Create second entry (Dividen)
  const createdDiv = createCashflowEntry(created.cashflow, {
    id: 'CF-NEW-2',
    type: 'keluar',
    category: 'Dividen',
    amount: 100000,
    note: 'Bagi hasil',
    date: '2026-12-11',
  });
  assert.equal(createdDiv.ok, true);
  if (!createdDiv.ok) return;

  // Reject invalid create
  assert.equal(
    createCashflowEntry(createdDiv.cashflow, {
      type: 'keluar',
      category: 'Listrik',
      amount: 0,
      note: 'Invalid',
    }).ok,
    false
  );
  assert.equal(
    createCashflowEntry(createdDiv.cashflow, {
      type: 'keluar',
      category: '   ',
      amount: 10000,
      note: 'No category',
    }).ok,
    false
  );

  // 2) Edit CF-NEW-1: fix category, amount (50k -> 75k), note, and date (2026-12-10 -> 2026-12-12)
  const edited = updateCashflowEntry(createdDiv.cashflow, {
    id: 'CF-NEW-1',
    type: 'keluar',
    category: 'Listrik & Air',
    amount: 75000,
    note: 'Bayar listrik koreksi',
    date: '2026-12-12',
  });
  assert.equal(edited.ok, true);
  if (!edited.ok) return;
  assert.equal(edited.cashflow.length, 2);
  const editedItem = edited.cashflow.find((c) => c.id === 'CF-NEW-1');
  assert.ok(editedItem);
  assert.equal(editedItem.category, 'Listrik & Air');
  assert.equal(editedItem.amount, 75000);
  assert.equal(editedItem.note, 'Bayar listrik koreksi');
  assert.equal(getCashflowDateInputValue(editedItem.date), '2026-12-12');

  // Preserve original timestamp when date YMD is unchanged
  assert.equal(
    resolveEditedCashflowDate('2026-12-12T08:15:30.000Z', getCashflowDateInputValue('2026-12-12T08:15:30.000Z')),
    '2026-12-12T08:15:30.000Z'
  );

  // Reject edit for missing ID or non-positive amount
  assert.equal(
    updateCashflowEntry(edited.cashflow, {
      id: 'CF-MISSING',
      type: 'masuk',
      category: 'Setoran Modal',
      amount: 10000,
      note: 'Missing',
    }).ok,
    false
  );
  assert.equal(
    updateCashflowEntry(edited.cashflow, {
      id: 'CF-NEW-1',
      type: 'keluar',
      category: 'Listrik & Air',
      amount: -500,
      note: 'Negatif',
    }).ok,
    false
  );

  // Verify dashboard & profit-loss metrics reflect the edited 75k expense (Dividen excluded from operatingExpense)
  const metricsAfterEdit = computeDashboardMetrics({ ...base, cashflow: edited.cashflow });
  assert.equal(metricsAfterEdit.cashOut, 175000);
  assert.equal(metricsAfterEdit.netCash, -175000);
  assert.equal(metricsAfterEdit.profitLoss.operatingExpense, 75000);
  assert.equal(metricsAfterEdit.profitLoss.dividendOut, 100000);

  // Edit CF-NEW-1 from keluar -> masuk
  const flipped = updateCashflowEntry(edited.cashflow, {
    id: 'CF-NEW-1',
    type: 'masuk',
    category: 'Pemasukan Lainnya',
    amount: 200000,
    note: 'Revisi jadi uang masuk',
    date: '2026-12-12',
  });
  assert.equal(flipped.ok, true);
  if (!flipped.ok) return;
  const metricsAfterFlip = computeDashboardMetrics({ ...base, cashflow: flipped.cashflow });
  assert.equal(metricsAfterFlip.cashIn, 200000);
  assert.equal(metricsAfterFlip.cashOut, 100000);
  assert.equal(metricsAfterFlip.netCash, 100000);
  assert.equal(metricsAfterFlip.profitLoss.operatingIncome, 200000);
  assert.equal(metricsAfterFlip.profitLoss.operatingExpense, 0);

  // 3) Delete Dividen entry and check metrics + GoPay comparison update cleanly
  const deleted = deleteCashflowEntry(flipped.cashflow, 'CF-NEW-2');
  assert.equal(deleted.ok, true);
  if (!deleted.ok) return;
  assert.equal(deleted.removed.id, 'CF-NEW-2');
  assert.equal(deleted.cashflow.length, 1);

  const metricsAfterDelete = computeDashboardMetrics({ ...base, cashflow: deleted.cashflow });
  assert.equal(metricsAfterDelete.cashIn, 200000);
  assert.equal(metricsAfterDelete.cashOut, 0);
  assert.equal(metricsAfterDelete.netCash, 200000);

  const gopayAfterDelete = computeGopayComparison({
    sales: [],
    preorders: [],
    cashflow: deleted.cashflow,
    gopayInput: 200000,
    period: 'all',
  });
  assert.equal(gopayAfterDelete.systemTotal, 200000);
  assert.equal(gopayAfterDelete.status, 'matched');

  // Missing delete returns error cleanly
  assert.equal(deleteCashflowEntry(deleted.cashflow, 'CF-NON-EXISTENT').ok, false);
});

test('summarizePOItemQuantities sums product quantities across multiple POs (e.g. Evita + Ci Natch) and builds recap text', () => {
  const base = createFixtureState();
  const poEvita: PreOrder = {
    ...base.preorders[0],
    id: 'PO-EVITA',
    customer: 'Evita',
    status: 'Menunggu',
    items: [
      { id: 'PRD-SB-ORI', name: 'Salt Bread Ori', price: 18000, qty: 2 },
      { id: 'PRD-SB-CHOCO', name: 'Salt Bread Choco', price: 22000, qty: 1 },
    ],
  };
  const poCiNatch: PreOrder = {
    ...base.preorders[0],
    id: 'PO-CINATCH',
    customer: 'Ci Natch',
    status: 'Diproses',
    items: [
      { id: 'PRD-SB-ORI', name: 'Salt Bread Ori', price: 18000, qty: 3 },
      { id: 'PRD-SB-CHOCO', name: 'Salt Bread Choco', price: 22000, qty: 2 },
      { id: '', name: 'Brioche Loaf', price: 35000, qty: 1 },
    ],
  };
  const poCancelled: PreOrder = {
    ...base.preorders[0],
    id: 'PO-BATAL',
    customer: 'Batal',
    status: 'Dibatalkan',
    items: [{ id: 'PRD-SB-ORI', name: 'Salt Bread Ori', price: 18000, qty: 10 }],
  };

  // Default excludes cancelled POs
  const activeSummary = summarizePOItemQuantities([poEvita, poCiNatch, poCancelled]);
  assert.equal(activeSummary.poCount, 2);
  assert.equal(activeSummary.totalPcs, 9);
  assert.equal(activeSummary.variantCount, 3);

  assert.equal(activeSummary.items[0].name, 'Salt Bread Ori');
  assert.equal(activeSummary.items[0].totalQty, 5); // 2 + 3
  assert.equal(activeSummary.items[0].poCount, 2);
  assert.deepEqual(
    activeSummary.items[0].breakdown.map((b) => `${b.customer}:${b.qty}`),
    ['Evita:2', 'Ci Natch:3']
  );

  assert.equal(activeSummary.items[1].name, 'Salt Bread Choco');
  assert.equal(activeSummary.items[1].totalQty, 3); // 1 + 2

  assert.equal(activeSummary.items[2].name, 'Brioche Loaf');
  assert.equal(activeSummary.items[2].totalQty, 1);

  // Explicit include cancelled when user specifically selects or filters cancelled
  const withCancelled = summarizePOItemQuantities([poEvita, poCancelled], {
    excludeCancelled: false,
  });
  assert.equal(withCancelled.poCount, 2);
  assert.equal(withCancelled.items[0].totalQty, 12);

  // Recap text formatting
  const recapText = buildPOItemsRecapText(activeSummary, 'Rekap Item PO Terpilih');
  assert.ok(recapText.includes('*Rekap Item PO Terpilih* (2 PO · Total 9 pcs)'));
  assert.ok(recapText.includes('Salt Bread Ori: *5 pcs* (Evita x2, Ci Natch x3)'));
  assert.ok(recapText.includes('Salt Bread Choco: *3 pcs* (Evita x1, Ci Natch x2)'));
});

test('split packaging in 1 PO preserves packGroup, avoids production double-counting, and formats WhatsApp', () => {
  const base = createFixtureState();
  const zahraItems = sanitizeOrderItems([
    { id: 'PRD-01', name: 'Salt Bread OG', price: 15000, qty: 2, packGroup: '  Zahra  ' },
    { id: 'PRD-02', name: 'Salt Bread Cho', price: 18000, qty: 3, packGroup: 'Zahra' },
    { id: 'PRD-01', name: 'Salt Bread OG', price: 15000, qty: 3, packGroup: 'Teman Zahra' },
    { id: 'PRD-02', name: 'Salt Bread Cho', price: 18000, qty: 5, packGroup: 'Teman Zahra' },
  ]);
  assert.equal(zahraItems.length, 4);
  assert.equal(zahraItems[0].packGroup, 'Zahra');

  const sections = groupOrderItemsByPack(zahraItems);
  assert.equal(sections.length, 2);
  assert.equal(sections[0].packName, 'Zahra');
  assert.equal(sections[0].hasPack, true);
  assert.equal(sections[0].totalPcs, 5);
  assert.equal(sections[0].subtotal, 2 * 15000 + 3 * 18000);
  assert.equal(sections[1].packName, 'Teman Zahra');
  assert.equal(sections[1].totalPcs, 8);
  assert.equal(sections[1].subtotal, 3 * 15000 + 5 * 18000);

  const poZahra: PreOrder = {
    ...base.preorders[0],
    id: 'PO-ZAHRA',
    customer: 'Zahra',
    status: 'Menunggu',
    productionGroup: 'KLO-121526',
    subtotal: 219000,
    discount: 0,
    shippingFee: 0,
    total: 219000,
    paidAmount: 100000,
    items: zahraItems,
    payments: [],
  };

  // Produce 3 pcs of PRD-01 (out of 2 + 3 = 5 total) -> remain must be 2, not double-counted
  const prod = executeProductionBatch(
    { ...base, preorders: [poZahra] },
    { productId: 'PRD-01', qty: 3, poIds: ['PO-ZAHRA'], batchId: 'BCH-ZAHRA' }
  );
  assert.equal(prod.ok, true);
  if (!prod.ok) return;

  const progress = getPOProductionProgress(
    prod.nextState.preorders[0],
    prod.nextState.productions,
    prod.nextState.preorders
  );
  assert.equal(progress.orderedByProduct['PRD-01'], 5);
  assert.equal(progress.orderedByProduct['PRD-02'], 8);
  assert.equal(progress.totalOrderedPcs, 13);
  assert.equal(progress.totalProducedPcs, 3);
  assert.equal(progress.remainPcs, 10);
  assert.equal(progress.allDone, false);

  const multi = aggregateMultiplePOItems(
    prod.nextState.preorders,
    prod.nextState.productions,
    prod.nextState.products,
    prod.nextState.preorders
  );
  assert.equal(multi.totalOrderedPcs, 13);
  assert.equal(multi.totalProducedPcs, 3);
  assert.equal(multi.totalRemainPcs, 10);

  const schedule = summarizeCookingSchedule(prod.nextState.preorders, prod.nextState.productions);
  assert.equal(schedule.totalPcs, 13);
  assert.equal(schedule.totalRemainPcs, 10);

  // WhatsApp message groups by packaging cleanly
  const waMsg = buildPOWhatsAppMessage(poZahra, base.brand, 'bill');
  assert.ok(waMsg.includes('Packaging: Zahra'));
  assert.ok(waMsg.includes('Packaging: Teman Zahra'));
  assert.ok(waMsg.includes('Salt Bread OG (2x)'));
  assert.ok(waMsg.includes('Salt Bread OG (3x)'));
});

test('applyBatchPOPayment settles multiple POs in one GoPay cashflow entry and buildCombinedPOReceiptData merges sections', () => {
  const base = createFixtureState();
  const po1: PreOrder = {
    ...base.preorders[0],
    id: 'PO-Z1',
    customer: 'Zahra',
    phone: '08123456789',
    dueDate: '2026-12-16',
    status: 'Menunggu',
    subtotal: 84000,
    discount: 0,
    shippingFee: 0,
    total: 84000,
    paidAmount: 0,
    items: [
      { id: 'PRD-01', name: 'Salt Bread OG', price: 15000, qty: 2 },
      { id: 'PRD-02', name: 'Salt Bread Cho', price: 18000, qty: 3 },
    ],
    payments: [],
  };
  const po2: PreOrder = {
    ...base.preorders[0],
    id: 'PO-Z2',
    customer: 'Teman Zahra',
    phone: '',
    dueDate: '2026-12-16',
    status: 'Menunggu',
    subtotal: 135000,
    discount: 0,
    shippingFee: 0,
    total: 135000,
    paidAmount: 35000,
    items: [
      { id: 'PRD-01', name: 'Salt Bread OG', price: 15000, qty: 3 },
      { id: 'PRD-02', name: 'Salt Bread Cho', price: 18000, qty: 5 },
    ],
    payments: [{ date: '2026-12-14T10:00:00.000Z', amount: 35000, method: 'QRIS', type: 'DP Awal' }],
  };

  // Combined receipt before full payment
  const combinedReceipt = buildCombinedPOReceiptData([po1, po2]);
  assert.ok(combinedReceipt);
  assert.equal(combinedReceipt.total, 219000);
  assert.equal(combinedReceipt.paidAmount, 35000);
  assert.equal(combinedReceipt.customer, 'Zahra & Teman Zahra');
  assert.equal(combinedReceipt.customerPhone, '08123456789');
  assert.equal(combinedReceipt.items.length, 4);
  assert.equal(combinedReceipt.items[0].packGroup, 'PO-Z1 · Zahra');
  assert.equal(combinedReceipt.items[2].packGroup, 'PO-Z2 · Teman Zahra');

  const initialState: AppState = {
    ...base,
    sales: [],
    cashflow: [
      {
        id: 'CF-DP-Z2',
        date: '2026-12-14T10:00:00.000Z',
        type: 'masuk',
        category: 'DP Pre-Order',
        note: 'DP Pre-Order #PO-Z2',
        amount: 35000,
      },
    ],
    preorders: [po1, po2],
  };

  // Partial combined payment of Rp 100.000 -> settles PO-Z1 (84k) + partial PO-Z2 (16k)
  const partialRes = applyBatchPOPayment(initialState, {
    poIds: ['PO-Z1', 'PO-Z2'],
    amount: 100000,
    method: 'QRIS',
  });
  assert.equal(partialRes.ok, true);
  if (!partialRes.ok) return;
  assert.equal(partialRes.totalPaidNow, 100000);
  assert.equal(partialRes.allocated.length, 2);
  assert.equal(partialRes.nextState.preorders[0].paidAmount, 84000);
  assert.equal(partialRes.nextState.preorders[1].paidAmount, 51000); // 35k + 16k
  assert.equal(partialRes.nextState.cashflow[0].category, 'Pelunasan Pre-Order');
  assert.equal(partialRes.nextState.cashflow[0].amount, 100000);

  // Overpayment beyond combined remaining (84k) is rejected safely
  const overRes = applyBatchPOPayment(partialRes.nextState, {
    poIds: ['PO-Z1', 'PO-Z2'],
    amount: 100000,
    method: 'QRIS',
  });
  assert.equal(overRes.ok, false);

  // Remaining balance payment of Rp 84.000 -> finishes PO-Z2 (135k - 51k = 84k)
  const finalRes = applyBatchPOPayment(partialRes.nextState, {
    poIds: ['PO-Z1', 'PO-Z2'],
    amount: 84000,
    method: 'QRIS',
  });
  assert.equal(finalRes.ok, true);
  if (!finalRes.ok) return;
  assert.equal(finalRes.totalPaidNow, 84000);
  assert.equal(finalRes.nextState.preorders[0].paidAmount, 84000);
  assert.equal(finalRes.nextState.preorders[1].paidAmount, 135000);

  // Single-kas GoPay comparison matches exact PO total (219k) without double-counting
  const gopay = computeGopayComparison({
    sales: finalRes.nextState.sales,
    preorders: finalRes.nextState.preorders,
    cashflow: finalRes.nextState.cashflow,
    gopayInput: 219000,
    period: 'all',
  });
  assert.equal(gopay.systemTotal, 219000);
  assert.equal(gopay.status, 'matched');
});

