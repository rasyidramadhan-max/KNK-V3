import test from 'node:test';
import assert from 'node:assert/strict';
import type { Ingredient, PreOrder, Product, Sale } from '../types/erp';
import {
  classifyMarginStatus,
  computeActualMarginReport,
  computeRevenueTrend,
  computeTopSellingProducts,
  simulatePurchaseNotaMarginImpact,
  syncProductsCostFromBOM,
} from './analyticsLogic';

const sampleIngredients: Ingredient[] = [
  { id: 'BHN-01', name: 'Tepung Protein Tinggi', unit: 'kg', stock: 20, minStock: 5, costPerUnit: 14000 },
  { id: 'BHN-02', name: 'Unsalted Butter', unit: 'kg', stock: 5, minStock: 2, costPerUnit: 160000 },
  { id: 'BHN-03', name: 'Coklat Batang', unit: 'kg', stock: 4, minStock: 1, costPerUnit: 120000 },
];

const sampleProducts: Product[] = [
  {
    id: 'PRD-01',
    image: '',
    name: 'Butter Croissant',
    category: 'Pastry',
    cost: 10000,
    price: 25000,
    stock: 10,
    bom: [
      { ingredientId: 'BHN-01', qty: 0.1 }, // 1,400
      { ingredientId: 'BHN-02', qty: 0.05 }, // 8,000 => BOM = 9,400 (margin 62.4% -> healthy)
    ],
  },
  {
    id: 'PRD-02',
    image: '',
    name: 'Pain au Chocolat',
    category: 'Pastry',
    cost: 13000,
    price: 20000,
    stock: 8,
    bom: [
      { ingredientId: 'BHN-01', qty: 0.1 }, // 1,400
      { ingredientId: 'BHN-02', qty: 0.06 }, // 9,600
      { ingredientId: 'BHN-03', qty: 0.04 }, // 4,800 => BOM = 15,800 (margin 21% -> thin)
    ],
  },
  {
    id: 'PRD-03',
    image: '',
    name: 'Donat Gula',
    category: 'Roti',
    cost: 4000,
    price: 10000,
    stock: 12,
    bom: [], // No BOM -> fallback to catalog cost 4,000 (margin 60% -> healthy)
  },
];

test('classifyMarginStatus categorizes loss, critical, thin, and healthy accurately', () => {
  assert.equal(classifyMarginStatus(20000, 22000).status, 'loss');
  assert.equal(classifyMarginStatus(20000, 20000).status, 'loss');
  assert.equal(classifyMarginStatus(20000, 18000).status, 'critical'); // 10% < 15%
  assert.equal(classifyMarginStatus(20000, 16000).status, 'thin'); // 20% < 25%
  assert.equal(classifyMarginStatus(20000, 14000).status, 'healthy'); // 30% >= 25%
});

test('computeActualMarginReport detects thin/critical/loss margins and top BOM cost drivers', () => {
  const report = computeActualMarginReport(sampleProducts, sampleIngredients);
  assert.equal(report.summary.totalProducts, 3);
  assert.equal(report.summary.thinCount, 1);
  assert.equal(report.summary.healthyCount, 2);
  assert.equal(report.summary.alertCount, 1);
  assert.equal(report.alertItems[0].productId, 'PRD-02');
  assert.equal(report.alertItems[0].actualBomCost, 15800);
  assert.equal(report.alertItems[0].bomDrivers[0].ingredientId, 'BHN-02');
});

test('simulatePurchaseNotaMarginImpact alerts when ingredient price spike erodes or exceeds selling price', () => {
  const sim = simulatePurchaseNotaMarginImpact({
    products: sampleProducts,
    ingredients: sampleIngredients,
    notaItems: [
      {
        ingredientId: 'BHN-02',
        name: 'Unsalted Butter',
        unit: 'kg',
        qty: 2,
        actualTotal: 700000,
        unitCost: 350000, // jumped from 160,000 -> 350,000
      },
    ],
    updatePrice: true,
  });

  assert.equal(sim.hasPriceIncrease, true);
  assert.equal(sim.priceIncreasedIngredients.length, 1);
  assert.equal(sim.urgentCount, 2);

  // PRD-02: 1400 + (0.06*350000=21000) + 4800 = 27200 > price 20000 -> loss
  const prd2 = sim.impactedProducts.find((p) => p.productId === 'PRD-02');
  assert.ok(prd2);
  assert.equal(prd2.newStatus, 'loss');
  assert.equal(prd2.newBomCost, 27200);

  // PRD-01: 1400 + (0.05*350000=17500) = 18900 vs price 25000 -> margin 24.4% -> thin
  const prd1 = sim.impactedProducts.find((p) => p.productId === 'PRD-01');
  assert.ok(prd1);
  assert.equal(prd1.newStatus, 'thin');
  assert.equal(prd1.newBomCost, 18900);
});

test('simulatePurchaseNotaMarginImpact returns no alerts when updatePrice is false or price drops', () => {
  const noUpdate = simulatePurchaseNotaMarginImpact({
    products: sampleProducts,
    ingredients: sampleIngredients,
    notaItems: [
      {
        ingredientId: 'BHN-02',
        name: 'Unsalted Butter',
        unit: 'kg',
        qty: 1,
        actualTotal: 400000,
        unitCost: 400000,
      },
    ],
    updatePrice: false,
  });
  assert.equal(noUpdate.hasPriceIncrease, false);
  assert.equal(noUpdate.impactedProducts.length, 0);

  const lowerPrice = simulatePurchaseNotaMarginImpact({
    products: sampleProducts,
    ingredients: sampleIngredients,
    notaItems: [
      {
        ingredientId: 'BHN-02',
        name: 'Unsalted Butter',
        unit: 'kg',
        qty: 1,
        actualTotal: 140000,
        unitCost: 140000,
      },
    ],
    updatePrice: true,
  });
  assert.equal(lowerPrice.hasPriceIncrease, false);
  assert.equal(lowerPrice.impactedProducts.length, 0);
});

test('syncProductsCostFromBOM updates stale catalog costs from BOM without touching non-BOM products', () => {
  const { nextProducts, updatedCount } = syncProductsCostFromBOM(sampleProducts, sampleIngredients);
  assert.equal(updatedCount, 2);
  assert.equal(nextProducts.find((p) => p.id === 'PRD-01')?.cost, 9400);
  assert.equal(nextProducts.find((p) => p.id === 'PRD-02')?.cost, 15800);
  assert.equal(nextProducts.find((p) => p.id === 'PRD-03')?.cost, 4000);
});

test('computeRevenueTrend aggregates daily and monthly revenue across POS and non-cancelled POs', () => {
  const sales: Sale[] = [
    {
      id: 'INV-1',
      date: '2026-12-08T10:00:00.000Z',
      customer: 'A',
      payment: 'QRIS',
      subtotal: 100000,
      discount: 10000,
      shippingFee: 15000,
      total: 105000,
      items: [{ id: 'PRD-01', name: 'Butter Croissant', price: 25000, qty: 4 }],
    },
    {
      id: 'INV-2',
      date: '2026-12-09T09:00:00.000Z',
      customer: 'B',
      payment: 'QRIS',
      subtotal: 50000,
      discount: 0,
      total: 50000,
      items: [{ id: 'PRD-01', name: 'Butter Croissant', price: 25000, qty: 2 }],
    },
  ];

  const preorders: PreOrder[] = [
    {
      id: 'PO-1',
      orderDate: '2026-12-09T08:00:00.000Z',
      dueDate: '2026-12-10',
      customer: 'C',
      phone: '0812',
      status: 'Menunggu',
      subtotal: 200000,
      discount: 0,
      total: 200000,
      paidAmount: 100000,
      note: '',
      items: [{ id: 'PRD-02', name: 'Pain au Chocolat', price: 20000, qty: 10 }],
      payments: [],
    },
    {
      id: 'PO-CANCEL',
      orderDate: '2026-12-09T08:30:00.000Z',
      dueDate: '2026-12-10',
      customer: 'D',
      phone: '0813',
      status: 'Dibatalkan',
      subtotal: 500000,
      discount: 0,
      total: 500000,
      paidAmount: 0,
      note: '',
      items: [{ id: 'PRD-01', name: 'Butter Croissant', price: 25000, qty: 20 }],
      payments: [],
    },
  ];

  const daily = computeRevenueTrend({
    sales,
    preorders,
    granularity: 'daily',
    referenceDate: '2026-12-09',
    periods: 7,
  });

  assert.equal(daily.buckets.length, 7);
  assert.equal(daily.totalPosRevenue, 140000); // 90k + 50k (ongkir excluded)
  assert.equal(daily.totalPoRevenue, 200000); // cancelled PO excluded
  assert.equal(daily.totalRevenue, 340000);
  assert.equal(daily.peakBucket?.key, '2026-12-09');
  assert.equal(daily.peakBucket?.totalRevenue, 250000);

  const monthly = computeRevenueTrend({
    sales,
    preorders,
    granularity: 'monthly',
    referenceDate: '2026-12-09',
    periods: 6,
  });
  assert.equal(monthly.buckets.length, 6);
  assert.equal(monthly.buckets[5].key, '2026-12');
  assert.equal(monthly.buckets[5].totalRevenue, 340000);
});

test('computeTopSellingProducts ranks by qty, revenue, and estimated profit', () => {
  const sales: Sale[] = [
    {
      id: 'INV-1',
      date: '2026-12-08T10:00:00.000Z',
      customer: 'A',
      payment: 'QRIS',
      subtotal: 125000,
      discount: 0,
      total: 125000,
      items: [
        { id: 'PRD-01', name: 'Butter Croissant', price: 25000, qty: 5 },
      ],
    },
  ];
  const preorders: PreOrder[] = [
    {
      id: 'PO-1',
      orderDate: '2026-12-09T08:00:00.000Z',
      dueDate: '2026-12-10',
      customer: 'C',
      phone: '0812',
      status: 'Diproses',
      subtotal: 160000,
      discount: 0,
      total: 160000,
      paidAmount: 80000,
      note: '',
      items: [
        { id: 'PRD-02', name: 'Pain au Chocolat', price: 20000, qty: 8 },
        { id: 'PRD-03', name: 'Donat Gula', price: 10000, qty: 2 },
      ],
      payments: [],
    },
  ];

  const byQty = computeTopSellingProducts({
    sales,
    preorders,
    products: sampleProducts,
    ingredients: sampleIngredients,
    sortBy: 'qty',
  });
  assert.equal(byQty[0].productId, 'PRD-02');
  assert.equal(byQty[0].qtySold, 8);

  const byProfit = computeTopSellingProducts({
    sales,
    preorders,
    products: sampleProducts,
    ingredients: sampleIngredients,
    sortBy: 'profit',
  });
  // PRD-01: rev 125k - (5 * 9400 = 47k) = 78k profit
  // PRD-02: rev 160k - (8 * 15800 = 126.4k) = 33.6k profit
  assert.equal(byProfit[0].productId, 'PRD-01');
  assert.equal(byProfit[0].estimatedTotalProfit, 78000);
});
