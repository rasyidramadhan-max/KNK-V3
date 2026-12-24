import test from 'node:test';
import assert from 'node:assert/strict';
import type { Ingredient } from '../types/erp';
import {
  buildExpenseNoteFromParts,
  convertScannedQtyToStockUnit,
  matchIngredientByName,
  normalizeDateYmd,
  normalizeScannedInvoice,
  preparePurchaseItemsFromDrafts,
  validateInvoicePhotoMeta,
} from './invoiceLogic';

const SAMPLE_INGREDIENTS: Ingredient[] = [
  {
    id: 'BHN-1',
    name: 'Tepung Protein Tinggi',
    unit: 'gr',
    stock: 2000,
    minStock: 500,
    costPerUnit: 15,
  },
  {
    id: 'BHN-2',
    name: 'Butter Anchor',
    unit: 'gr',
    stock: 500,
    minStock: 200,
    costPerUnit: 160,
  },
  {
    id: 'BHN-3',
    name: 'Susu Cair Full Cream',
    unit: 'ml',
    stock: 1000,
    minStock: 500,
    costPerUnit: 20,
  },
  {
    id: 'BHN-4',
    name: 'Coklat Batang Dark',
    unit: 'gr',
    stock: 400,
    minStock: 100,
    costPerUnit: 120,
  },
];

test('matchIngredientByName matches exact, substring, and token overlap', () => {
  assert.equal(matchIngredientByName('Butter Anchor', SAMPLE_INGREDIENTS)?.id, 'BHN-2');
  assert.equal(matchIngredientByName('Anchor Butter Unsalted 227g', SAMPLE_INGREDIENTS)?.id, 'BHN-2');
  assert.equal(matchIngredientByName('Susu Full Cream Ultra 1L', SAMPLE_INGREDIENTS)?.id, 'BHN-3');
  assert.equal(matchIngredientByName('Plastik Kresek Besar', SAMPLE_INGREDIENTS), null);
});

test('convertScannedQtyToStockUnit converts kg->gr and L->ml accurately', () => {
  const kgToGr = convertScannedQtyToStockUnit(2.5, 'kg', 'gr');
  assert.equal(kgToGr.converted, true);
  assert.equal(kgToGr.qty, 2500);

  const lToMl = convertScannedQtyToStockUnit(3, 'L', 'ml');
  assert.equal(lToMl.converted, true);
  assert.equal(lToMl.qty, 3000);

  const same = convertScannedQtyToStockUnit(500, 'gr', 'gram');
  assert.equal(same.converted, false);
  assert.equal(same.qty, 500);
});

test('normalizeDateYmd handles ISO, DD/MM/YYYY, DD-MM-YY, and fallback', () => {
  assert.equal(normalizeDateYmd('2026-12-20', '2026-01-01'), '2026-12-20');
  assert.equal(normalizeDateYmd('20/12/2026', '2026-01-01'), '2026-12-20');
  assert.equal(normalizeDateYmd('5-08-26', '2026-01-01'), '2026-08-05');
  assert.equal(normalizeDateYmd('tidak terbaca', '2026-12-21'), '2026-12-21');
});

test('normalizeScannedInvoice matches ingredients, converts units, and computes fallback total', () => {
  const res = normalizeScannedInvoice(
    {
      docType: 'purchase',
      invoiceNumber: 'INV-889',
      date: '19/12/2026',
      vendor: 'TBK Sinar Jaya',
      suggestedCategory: 'Belanja Bahan Baku',
      extraFee: 15000,
      discount: 5000,
      total: 0,
      items: [
        {
          rawName: 'Tepung Protein Tinggi Cakra',
          qty: 2,
          unit: 'kg',
          totalPrice: 32000,
          matchedIngredientId: '',
        },
        {
          rawName: 'Minyak Goreng 1L',
          qty: 1,
          unit: 'btl',
          totalPrice: 20000,
          matchedIngredientId: '',
        },
      ],
    },
    SAMPLE_INGREDIENTS,
    '2026-12-21'
  );

  assert.equal(res.docType, 'purchase');
  assert.equal(res.invoiceNumber, 'INV-889');
  assert.equal(res.date, '2026-12-19');
  assert.equal(res.vendor, 'TBK Sinar Jaya');
  assert.equal(res.total, 62000); // 32000 + 20000 + 15000 - 5000
  assert.equal(res.items.length, 2);

  // First item matched and converted 2 kg -> 2000 gr
  assert.equal(res.items[0].ingredientId, 'BHN-1');
  assert.equal(res.items[0].qty, 2000);
  assert.equal(res.items[0].unit, 'gr');
  assert.ok(res.items[0].conversionNote?.includes('2000 gr'));

  // Second item unmatched -> flagged to create new ingredient
  assert.equal(res.items[1].ingredientId, '__NEW__');
  assert.equal(res.items[1].newIngredientName, 'Minyak Goreng 1L');
});

test('preparePurchaseItemsFromDrafts separates existing and new ingredients cleanly', () => {
  const prepared = preparePurchaseItemsFromDrafts(
    [
      {
        key: '1',
        rawName: 'Butter Anchor',
        ingredientId: 'BHN-2',
        qty: 500,
        unit: 'gr',
        totalPrice: 85000,
        newIngredientName: 'Butter Anchor',
        newIngredientUnit: 'gr',
      },
      {
        key: '2',
        rawName: 'Box Roti Kraft',
        ingredientId: '__NEW__',
        qty: 50,
        unit: 'pcs',
        totalPrice: 75000,
        newIngredientName: 'Box Roti Kraft',
        newIngredientUnit: 'pcs',
      },
      {
        key: '3',
        rawName: 'Abaikan ini',
        ingredientId: '',
        qty: 1,
        unit: 'pcs',
        totalPrice: 5000,
        newIngredientName: '',
        newIngredientUnit: 'pcs',
      },
    ],
    SAMPLE_INGREDIENTS,
    'TEST1'
  );

  assert.equal(prepared.skippedCount, 1);
  assert.equal(prepared.newIngredients.length, 1);
  assert.equal(prepared.newIngredients[0].id, 'BHN-TEST1-2');
  assert.equal(prepared.newIngredients[0].costPerUnit, 1500);
  assert.equal(prepared.purchaseItems.length, 2);
  assert.equal(prepared.purchaseItems[0].unitCost, 170);
  assert.equal(prepared.purchaseItems[1].ingredientId, 'BHN-TEST1-2');
});

test('buildExpenseNoteFromParts builds concise summary', () => {
  const note = buildExpenseNoteFromParts({
    vendor: 'PLN Mobile',
    invoiceNumber: 'TRX-1',
    items: [{ rawName: 'Token Listrik 200rb' }, { rawName: 'Biaya Admin' }],
  });
  assert.equal(note, 'PLN Mobile (#TRX-1) — Token Listrik 200rb, Biaya Admin');
});

test('validateInvoicePhotoMeta rejects invalid types and oversized files', () => {
  assert.equal(validateInvoicePhotoMeta({ type: 'image/jpeg', size: 500_000 }).ok, true);
  assert.equal(validateInvoicePhotoMeta({ type: 'application/pdf', size: 500_000 }).ok, false);
  assert.equal(validateInvoicePhotoMeta({ type: 'image/png', size: 20 * 1024 * 1024 }).ok, false);
  assert.equal(validateInvoicePhotoMeta({ type: 'image/png', size: 0 }).ok, false);
});
