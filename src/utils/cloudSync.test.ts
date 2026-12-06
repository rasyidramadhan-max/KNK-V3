import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppState } from '../types/erp';
import {
  buildCloudShareLink,
  extractGasUrlFromSearch,
  isValidGasUrl,
  mergeCloudPayloadIntoState,
  pullFromGoogleSheets,
  pushToGoogleSheets,
} from './cloudSync';

function makeSampleState(): AppState {
  return {
    brand: {
      name: 'Kin & Krust App',
      subtitle: 'Artisan Bakery',
      address: 'Tangsel',
      logo: '/assets/aistudio/logo.jpeg',
    },
    products: [
      {
        id: 'PRD-1',
        image: '',
        name: 'Butter Croissant',
        category: 'Pastry',
        cost: 10000,
        price: 25000,
        stock: 12,
        bom: [{ ingredientId: 'BHN-1', qty: 50 }],
      },
    ],
    ingredients: [
      {
        id: 'BHN-1',
        name: 'Tepung Terigu',
        unit: 'gr',
        stock: 5000,
        minStock: 1000,
        costPerUnit: 20,
      },
    ],
    purchases: [],
    productions: [],
    preorders: [],
    sales: [],
    cashflow: [],
    assets: [
      {
        id: 'AST-1',
        name: 'Oven Deck',
        category: 'Peralatan Dapur',
        qty: 1,
        price: 12000000,
        purchaseDate: '2026-01-10',
        condition: 'Baik',
        location: 'Dapur',
      },
    ],
  };
}

test('isValidGasUrl validates http/https URLs and rejects invalid or relative values', () => {
  assert.equal(isValidGasUrl('https://script.google.com/macros/s/abc123/exec'), true);
  assert.equal(isValidGasUrl('  http://localhost:8080/exec  '), true);
  assert.equal(isValidGasUrl(''), false);
  assert.equal(isValidGasUrl('1234'), false);
  assert.equal(isValidGasUrl('/1234'), false);
  assert.equal(isValidGasUrl('javascript:alert(1)'), false);
  assert.equal(isValidGasUrl(null), false);
});

test('extractGasUrlFromSearch reads ?gas= and ?appsScriptUrl= safely', () => {
  const target = 'https://script.google.com/macros/s/AKfycb123/exec';
  assert.equal(
    extractGasUrlFromSearch(`?gas=${encodeURIComponent(target)}`),
    target
  );
  assert.equal(
    extractGasUrlFromSearch(`?foo=bar&appsScriptUrl=${encodeURIComponent(target)}`),
    target
  );
  assert.equal(extractGasUrlFromSearch('?gas=not-a-url'), null);
  assert.equal(extractGasUrlFromSearch(''), null);
});

test('buildCloudShareLink appends valid ?gas= parameter to GitHub Pages URL', () => {
  const gasUrl = 'https://script.google.com/macros/s/AKfycb999/exec';
  const result = buildCloudShareLink('https://kinandkrust.github.io/erp-app/', gasUrl);
  assert.equal(
    result,
    `https://kinandkrust.github.io/erp-app/?gas=${encodeURIComponent(gasUrl)}`
  );
  assert.equal(buildCloudShareLink('https://kinandkrust.github.io/erp-app/', 'bad-url'), '');
});

test('mergeCloudPayloadIntoState detects newly initialized empty spreadsheet', () => {
  const def = makeSampleState();
  const res = mergeCloudPayloadIntoState(
    {
      brand: null,
      products: [],
      ingredients: [],
      purchases: [],
      productions: [],
      preorders: [],
      sales: [],
      cashflow: [],
      assets: [],
    },
    def,
    def
  );
  assert.equal(res.isSheetEmpty, true);
  assert.equal(res.state.products.length, def.products.length);
});

test('mergeCloudPayloadIntoState sanitizes numeric PO IDs and date values from Google Sheets', () => {
  const def = makeSampleState();
  const res = mergeCloudPayloadIntoState(
    {
      brand: { name: 'Kin & Krust Cloud', subtitle: 'Bakery', address: 'Tangsel', logo: '' },
      products: def.products,
      ingredients: def.ingredients,
      purchases: [],
      productions: [
        {
          id: 501,
          date: '2026-12-06T00:00:00.000Z',
          productId: def.products[0].id,
          productName: def.products[0].name,
          poId: 1001,
          qty: 3,
          totalCost: 30000,
          note: '',
          materialsUsed: [],
        },
      ],
      preorders: [
        {
          id: 1001,
          orderDate: '2026-12-06T00:00:00.000Z',
          dueDate: '2026-12-08',
          customer: 12345,
          phone: 812345678,
          status: 'Diproses',
          subtotal: 50000,
          discount: 0,
          shippingFee: 10000,
          total: 60000,
          paidAmount: 20000,
          note: '',
          items: [{ id: def.products[0].id, name: def.products[0].name, price: 25000, qty: 2 }],
          payments: [],
        },
      ],
      sales: [],
      cashflow: [],
      assets: [],
    },
    def,
    def
  );

  assert.equal(res.isSheetEmpty, false);
  assert.equal(res.state.brand.name, 'Kin & Krust Cloud');
  assert.equal(res.state.preorders[0].id, '1001');
  assert.equal(res.state.preorders[0].customer, '12345');
  assert.equal(res.state.preorders[0].phone, '812345678');
  assert.equal(res.state.productions[0].poId, '1001');
});

test('pullFromGoogleSheets fetches with cache-buster and parses Apps Script JSON response', async () => {
  const def = makeSampleState();
  const origFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedMethod = '';

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedMethod = init?.method || 'GET';
    return new Response(
      JSON.stringify({
        status: 'success',
        data: {
          brand: { name: 'Kin & Krust GSheet', subtitle: 'Tangsel', address: 'BSD', logo: '' },
          products: def.products,
          ingredients: def.ingredients,
          purchases: [],
          productions: [],
          preorders: [],
          sales: [],
          cashflow: [],
          assets: def.assets,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const res = await pullFromGoogleSheets(
      'https://script.google.com/macros/s/AKfycbTest/exec',
      def,
      def
    );
    assert.equal(res.ok, true);
    assert.equal(capturedMethod, 'GET');
    assert.ok(capturedUrl.includes('_t='));
    if (res.ok) {
      assert.equal(res.isSheetEmpty, false);
      assert.equal(res.state.brand.name, 'Kin & Krust GSheet');
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('pushToGoogleSheets uses text/plain simple CORS request with syncAll payload', async () => {
  const def = makeSampleState();
  const origFetch = globalThis.fetch;
  let capturedMethod = '';
  let capturedHeaders: Record<string, string> = {};
  let capturedBody = '';

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedMethod = init?.method || '';
    capturedHeaders = (init?.headers as Record<string, string>) || {};
    capturedBody = typeof init?.body === 'string' ? init.body : '';
    return new Response(JSON.stringify({ status: 'success', message: 'Sinkronisasi berhasil' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const res = await pushToGoogleSheets(
      'https://script.google.com/macros/s/AKfycbTest/exec',
      def
    );
    assert.equal(res.ok, true);
    assert.equal(capturedMethod, 'POST');
    assert.equal(capturedHeaders['Content-Type'], 'text/plain;charset=utf-8');
    const parsed = JSON.parse(capturedBody) as { action: string; payload: { brand: { name: string } } };
    assert.equal(parsed.action, 'syncAll');
    assert.equal(parsed.payload.brand.name, def.brand.name);
  } finally {
    globalThis.fetch = origFetch;
  }
});
