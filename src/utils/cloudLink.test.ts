import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShareSyncUrl,
  extractGasConfigFromSearch,
  isSheetPayloadEmpty,
  isValidGasUrl,
} from './cloudLink.ts';

test('isValidGasUrl validates http and https URLs only', () => {
  assert.equal(
    isValidGasUrl('https://script.google.com/macros/s/AKfycbxyz/exec'),
    true
  );
  assert.equal(isValidGasUrl('javascript:alert(1)'), false);
  assert.equal(isValidGasUrl(''), false);
});

test('extractGasConfigFromSearch parses gas URL and autosync flag', () => {
  const parsed = extractGasConfigFromSearch(
    '?gas=https%3A%2F%2Fscript.google.com%2Fmacros%2Fs%2Fabc%2Fexec&autosync=1'
  );
  assert.deepEqual(parsed, {
    gasUrl: 'https://script.google.com/macros/s/abc/exec',
    autoSync: true,
  });

  const disabledAuto = extractGasConfigFromSearch(
    '?gas=https%3A%2F%2Fscript.google.com%2Fmacros%2Fs%2Fabc%2Fexec&autosync=0'
  );
  assert.deepEqual(disabledAuto, {
    gasUrl: 'https://script.google.com/macros/s/abc/exec',
    autoSync: false,
  });

  assert.equal(extractGasConfigFromSearch('?gas=not-a-url'), null);
});

test('buildShareSyncUrl creates clean shareable URL preserving subpath', () => {
  const shareUrl = buildShareSyncUrl(
    'https://rasyidramadhan-max.github.io/Knkv2/#old',
    'https://script.google.com/macros/s/abc/exec'
  );
  assert.equal(
    shareUrl,
    'https://rasyidramadhan-max.github.io/Knkv2/?gas=https%3A%2F%2Fscript.google.com%2Fmacros%2Fs%2Fabc%2Fexec&autosync=1'
  );
  assert.equal(buildShareSyncUrl('https://example.com', ''), '');
});

test('isSheetPayloadEmpty identifies blank sheets vs populated sheets', () => {
  assert.equal(isSheetPayloadEmpty(undefined), true);
  assert.equal(
    isSheetPayloadEmpty({
      products: [],
      ingredients: [],
      purchases: [],
      productions: [],
      preorders: [],
      sales: [],
      cashflow: [],
      assets: [],
    }),
    true
  );
  assert.equal(
    isSheetPayloadEmpty({
      products: [
        {
          id: 'PRD-1',
          name: 'Croissant',
          category: 'Pastry',
          cost: 1000,
          price: 2000,
          stock: 1,
          image: '',
          bom: [],
        },
      ],
    }),
    false
  );
  assert.equal(
    isSheetPayloadEmpty({
      brand: {
        name: 'Toko Roti Baru',
        subtitle: 'Fresh Daily',
        address: 'Jl. Mawar 1',
        logo: '',
      },
    }),
    false
  );
});
