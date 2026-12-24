import type { Ingredient, PurchaseItem } from '../types/erp';

export type InvoiceDocMode = 'purchase' | 'expense';

export interface RawScannedInvoiceItem {
  rawName?: unknown;
  qty?: unknown;
  unit?: unknown;
  totalPrice?: unknown;
  matchedIngredientId?: unknown;
}

export interface RawScannedInvoice {
  docType?: unknown;
  invoiceNumber?: unknown;
  date?: unknown;
  vendor?: unknown;
  suggestedCategory?: unknown;
  summaryNote?: unknown;
  extraFee?: unknown;
  discount?: unknown;
  total?: unknown;
  items?: unknown;
}

export interface InvoiceDraftItem {
  key: string;
  rawName: string;
  /** Existing ingredient id, or '__NEW__' to create a new ingredient, or '' if ignored */
  ingredientId: string;
  /** Editable qty in stock unit (for purchase mode) or invoice qty */
  qty: number;
  unit: string;
  totalPrice: number;
  newIngredientName: string;
  newIngredientUnit: string;
  conversionNote?: string;
}

export interface NormalizedInvoiceScan {
  docType: InvoiceDocMode;
  invoiceNumber: string;
  date: string;
  vendor: string;
  suggestedCategory: string;
  summaryNote: string;
  extraFee: number;
  discount: number;
  total: number;
  items: InvoiceDraftItem[];
}

const VALID_EXPENSE_CATEGORIES = new Set([
  'Belanja Bahan Baku',
  'Gas & Kemasan',
  'Listrik & Air',
  'Biaya MDR GoPay',
  'Gaji Karyawan',
  'Operasional Lainnya',
]);

function normalizeText(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value.replace(/\s+/g, ' ').trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}

function normalizePositiveNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

export function normalizeDateYmd(value: unknown, fallbackYmd: string): string {
  const clean = normalizeText(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const isoPrefix = /^(\d{4}-\d{2}-\d{2})T/.exec(clean);
  if (isoPrefix) return isoPrefix[1];
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(clean);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month}-${day}`;
    }
  }
  return fallbackYmd;
}

function tokenizeName(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !['cap', 'merk', 'isi', 'pcs', 'pack', 'kg', 'gr', 'ml'].includes(tok));
}

export function matchIngredientByName(
  rawName: string,
  ingredients: Ingredient[]
): Ingredient | null {
  const clean = rawName.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!clean || ingredients.length === 0) return null;

  // Exact match
  const exact = ingredients.find((ing) => ing.name.toLowerCase().trim() === clean);
  if (exact) return exact;

  // Direct substring match (prefer longest ingredient name match)
  const containsMatches = ingredients
    .filter((ing) => {
      const ingName = ing.name.toLowerCase().trim();
      return ingName.length >= 3 && (clean.includes(ingName) || ingName.includes(clean));
    })
    .sort((a, b) => b.name.length - a.name.length);
  if (containsMatches.length > 0) return containsMatches[0];

  // Token overlap score
  const rawTokens = tokenizeName(clean);
  if (rawTokens.length === 0) return null;

  let best: Ingredient | null = null;
  let bestScore = 0;
  for (const ing of ingredients) {
    const ingTokens = tokenizeName(ing.name);
    if (ingTokens.length === 0) continue;
    let overlap = 0;
    for (const tok of ingTokens) {
      if (rawTokens.some((r) => r === tok || r.startsWith(tok) || tok.startsWith(r))) {
        overlap += 1;
      }
    }
    if (overlap === 0) continue;
    const score = overlap / Math.min(ingTokens.length, rawTokens.length);
    if (score > bestScore && score >= 0.5) {
      bestScore = score;
      best = ing;
    }
  }
  return best;
}

function canonicalUnit(unit: string): string {
  const u = unit.toLowerCase().replace(/[^a-z]/g, '');
  if (['kg', 'kilogram', 'kilo'].includes(u)) return 'kg';
  if (['g', 'gr', 'gram', 'grm'].includes(u)) return 'gr';
  if (['l', 'lt', 'ltr', 'liter', 'litre'].includes(u)) return 'l';
  if (['ml', 'mililiter', 'cc'].includes(u)) return 'ml';
  if (['pcs', 'pc', 'buah', 'biji', 'btg'].includes(u)) return 'pcs';
  return u;
}

export function convertScannedQtyToStockUnit(
  qty: number,
  scannedUnit: string,
  stockUnit: string
): { qty: number; converted: boolean; note?: string } {
  const safeQty = qty > 0 ? qty : 1;
  const from = canonicalUnit(scannedUnit);
  const to = canonicalUnit(stockUnit);

  if (!from || !to || from === to) {
    return { qty: Number(safeQty.toFixed(4)), converted: false };
  }

  if (from === 'kg' && to === 'gr') {
    const convertedQty = Number((safeQty * 1000).toFixed(4));
    return {
      qty: convertedQty,
      converted: true,
      note: `Otomatis dikonversi: ${safeQty} ${scannedUnit} → ${convertedQty} ${stockUnit}`,
    };
  }
  if (from === 'gr' && to === 'kg') {
    const convertedQty = Number((safeQty / 1000).toFixed(4));
    return {
      qty: convertedQty,
      converted: true,
      note: `Otomatis dikonversi: ${safeQty} ${scannedUnit} → ${convertedQty} ${stockUnit}`,
    };
  }
  if (from === 'l' && to === 'ml') {
    const convertedQty = Number((safeQty * 1000).toFixed(4));
    return {
      qty: convertedQty,
      converted: true,
      note: `Otomatis dikonversi: ${safeQty} ${scannedUnit} → ${convertedQty} ${stockUnit}`,
    };
  }
  if (from === 'ml' && to === 'l') {
    const convertedQty = Number((safeQty / 1000).toFixed(4));
    return {
      qty: convertedQty,
      converted: true,
      note: `Otomatis dikonversi: ${safeQty} ${scannedUnit} → ${convertedQty} ${stockUnit}`,
    };
  }

  return { qty: Number(safeQty.toFixed(4)), converted: false };
}

export function normalizeScannedInvoice(
  raw: RawScannedInvoice,
  ingredients: Ingredient[],
  fallbackDateYmd: string,
  preferredMode?: 'auto' | InvoiceDocMode
): NormalizedInvoiceScan {
  const rawDocType = normalizeText(raw?.docType).toLowerCase();
  const detectedDocType: InvoiceDocMode =
    rawDocType === 'expense' ? 'expense' : rawDocType === 'purchase' ? 'purchase' : 'purchase';
  const docType: InvoiceDocMode =
    preferredMode === 'purchase' || preferredMode === 'expense' ? preferredMode : detectedDocType;

  const vendor = normalizeText(raw?.vendor, '');
  const rawInvoiceNo = normalizeText(raw?.invoiceNumber, '');
  const invoiceNumber =
    rawInvoiceNo || `NOTA-${Date.now().toString().slice(-5)}`;
  const date = normalizeDateYmd(raw?.date, fallbackDateYmd);

  const rawCategory = normalizeText(raw?.suggestedCategory, '');
  const suggestedCategory = VALID_EXPENSE_CATEGORIES.has(rawCategory)
    ? rawCategory
    : docType === 'purchase'
    ? 'Belanja Bahan Baku'
    : 'Operasional Lainnya';

  const extraFee = Math.round(normalizePositiveNumber(raw?.extraFee, 0));
  const discount = Math.round(normalizePositiveNumber(raw?.discount, 0));

  const rawItems = Array.isArray(raw?.items) ? (raw.items as RawScannedInvoiceItem[]) : [];
  const items: InvoiceDraftItem[] = rawItems
    .filter((it) => Boolean(it && typeof it === 'object'))
    .map((it, idx) => {
      const rawName = normalizeText(it.rawName, `Item ${idx + 1}`);
      const scannedQty = normalizePositiveNumber(it.qty, 1) || 1;
      const scannedUnit = normalizeText(it.unit, 'pcs') || 'pcs';
      const totalPrice = Math.round(normalizePositiveNumber(it.totalPrice, 0));

      const aiMatchId = normalizeText(it.matchedIngredientId, '');
      const matched =
        ingredients.find((ing) => ing.id === aiMatchId) ||
        matchIngredientByName(rawName, ingredients);

      if (matched) {
        const conv = convertScannedQtyToStockUnit(scannedQty, scannedUnit, matched.unit);
        return {
          key: `row-${idx}-${Date.now().toString(36)}`,
          rawName,
          ingredientId: matched.id,
          qty: conv.qty,
          unit: matched.unit,
          totalPrice,
          newIngredientName: rawName,
          newIngredientUnit: scannedUnit,
          conversionNote: conv.note,
        };
      }

      return {
        key: `row-${idx}-${Date.now().toString(36)}`,
        rawName,
        ingredientId: '__NEW__',
        qty: Number(scannedQty.toFixed(4)),
        unit: scannedUnit,
        totalPrice,
        newIngredientName: rawName,
        newIngredientUnit: scannedUnit,
      };
    });

  const sumItems = items.reduce((acc, it) => acc + it.totalPrice, 0);
  const rawTotal = Math.round(normalizePositiveNumber(raw?.total, 0));
  const computedTotal = Math.max(0, sumItems + extraFee - discount);
  const total = rawTotal > 0 ? rawTotal : computedTotal;

  const rawSummary = normalizeText(raw?.summaryNote, '');
  const summaryNote =
    rawSummary ||
    buildExpenseNoteFromParts({
      vendor,
      items,
    });

  return {
    docType,
    invoiceNumber,
    date,
    vendor,
    suggestedCategory,
    summaryNote,
    extraFee,
    discount,
    total,
    items,
  };
}

export function buildExpenseNoteFromParts(params: {
  vendor: string;
  items: Array<{ rawName: string; qty?: number; unit?: string }>;
  invoiceNumber?: string;
}): string {
  const itemSummary = params.items
    .map((it) => it.rawName.trim())
    .filter(Boolean)
    .slice(0, 4)
    .join(', ');
  const extraCount = params.items.length > 4 ? ` +${params.items.length - 4} item` : '';
  const prefix = params.vendor.trim() ? `${params.vendor.trim()}` : 'Pengeluaran';
  const ref =
    params.invoiceNumber && params.invoiceNumber.trim()
      ? ` (#${params.invoiceNumber.trim()})`
      : '';
  if (!itemSummary) return `${prefix}${ref}`;
  return `${prefix}${ref} — ${itemSummary}${extraCount}`;
}

export interface PreparedPurchaseFromDrafts {
  purchaseItems: PurchaseItem[];
  newIngredients: Ingredient[];
  skippedCount: number;
}

export function preparePurchaseItemsFromDrafts(
  drafts: InvoiceDraftItem[],
  existingIngredients: Ingredient[],
  idSeed = Date.now().toString().slice(-5)
): PreparedPurchaseFromDrafts {
  const purchaseItems: PurchaseItem[] = [];
  const newIngredients: Ingredient[] = [];
  let skippedCount = 0;

  drafts.forEach((draft, idx) => {
    const qty = Number(draft.qty);
    const totalPrice = Math.round(Number(draft.totalPrice) || 0);
    if (!draft.ingredientId || !Number.isFinite(qty) || qty <= 0 || totalPrice < 0) {
      skippedCount += 1;
      return;
    }

    if (draft.ingredientId === '__NEW__') {
      const cleanName = (draft.newIngredientName || draft.rawName || '').trim();
      const cleanUnit = (draft.newIngredientUnit || draft.unit || 'pcs').trim();
      if (!cleanName) {
        skippedCount += 1;
        return;
      }
      const newId = `BHN-${idSeed}-${idx + 1}`;
      const unitCost = Math.round(totalPrice / qty);
      newIngredients.push({
        id: newId,
        name: cleanName,
        unit: cleanUnit,
        stock: 0,
        minStock: 1,
        costPerUnit: unitCost,
      });
      purchaseItems.push({
        ingredientId: newId,
        name: cleanName,
        unit: cleanUnit,
        qty,
        actualTotal: totalPrice,
        unitCost,
      });
      return;
    }

    const ing = existingIngredients.find((i) => i.id === draft.ingredientId);
    if (!ing) {
      skippedCount += 1;
      return;
    }
    purchaseItems.push({
      ingredientId: ing.id,
      name: ing.name,
      unit: ing.unit,
      qty,
      actualTotal: totalPrice,
      unitCost: Math.round(totalPrice / qty),
    });
  });

  return { purchaseItems, newIngredients, skippedCount };
}

export function validateInvoicePhotoMeta(file: {
  type: string;
  size: number;
}): { ok: true } | { ok: false; error: string } {
  const mime = (file.type || '').toLowerCase();
  const isImage =
    mime.startsWith('image/') &&
    ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(
      mime
    );
  if (!isImage && mime !== '') {
    return {
      ok: false,
      error: 'File harus berupa foto/gambar (JPG, PNG, WebP, atau HEIC).',
    };
  }
  if (file.size <= 0) {
    return { ok: false, error: 'File foto kosong atau rusak.' };
  }
  if (file.size > 15 * 1024 * 1024) {
    return { ok: false, error: 'Ukuran foto maksimal 15 MB.' };
  }
  return { ok: true };
}
