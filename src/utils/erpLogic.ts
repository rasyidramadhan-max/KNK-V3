import type {
  AppState,
  Asset,
  BOMItem,
  BrandConfig,
  CashflowEntry,
  CustomerRecord,
  Ingredient,
  IngredientMovement,
  MaterialUsed,
  OrderLineItem,
  POPayment,
  PreOrder,
  Product,
  ProductionBatch,
  PurchaseItem,
  PurchaseNota,
  ReceiptData,
  ReceiptTemplateConfig,
  Sale,
} from '../types/erp';
import {
  sanitizeCustomerRecord,
  syncCustomersFromTransactions,
  upsertCustomerRecord,
} from './crmLogic';

export function safeParseArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed as T[];
      if (typeof parsed === 'string') {
        const inner: unknown = JSON.parse(parsed);
        if (Array.isArray(inner)) return inner as T[];
      }
    } catch {
      return [];
    }
  }
  return [];
}

export function safeText(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val.toISOString();
  return fallback;
}

export function normalizePOPayments(rawPayments: unknown, fallbackDate = ''): POPayment[] {
  const arr = safeParseArray<unknown>(rawPayments);
  const out: POPayment[] = [];
  for (const entry of arr) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const rawAmount = Number(obj.amount);
    out.push({
      date: safeText(obj.date, fallbackDate),
      amount: Number.isFinite(rawAmount) ? rawAmount : 0,
      method: typeof obj.method === 'string' && obj.method ? obj.method : 'QRIS',
      type: typeof obj.type === 'string' && obj.type ? obj.type : 'Pembayaran',
    });
  }
  return out;
}

export function sanitizeOrderItems(rawItems: unknown): OrderLineItem[] {
  return safeParseArray<unknown>(rawItems)
    .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object' && !Array.isArray(it)))
    .map((it) => {
      const packGroup = safeText(it.packGroup, '').replace(/\s+/g, ' ').trim();
      return {
        id: safeText(it.id, ''),
        name: safeText(it.name, 'Produk') || 'Produk',
        price: Number(it.price) || 0,
        qty: Math.max(0, Number(it.qty) || 0),
        ...(packGroup ? { packGroup } : {}),
      };
    });
}

export interface OrderItemPackSection {
  packName: string;
  hasPack: boolean;
  totalPcs: number;
  subtotal: number;
  items: OrderLineItem[];
}

export function groupOrderItemsByPack(items: OrderLineItem[]): OrderItemPackSection[] {
  const safeItems = sanitizeOrderItems(items);
  if (safeItems.length === 0) return [];
  const hasAnyPack = safeItems.some((it) => Boolean(it.packGroup && it.packGroup.trim()));
  if (!hasAnyPack) {
    return [
      {
        packName: '',
        hasPack: false,
        totalPcs: safeItems.reduce((s, it) => s + Number(it.qty), 0),
        subtotal: safeItems.reduce((s, it) => s + Number(it.price) * Number(it.qty), 0),
        items: safeItems,
      },
    ];
  }

  const sections: OrderItemPackSection[] = [];
  const byKey = new Map<string, OrderItemPackSection>();
  for (const it of safeItems) {
    const label = (it.packGroup || '').trim() || 'Utama';
    const key = label.toLowerCase();
    let sec = byKey.get(key);
    if (!sec) {
      sec = {
        packName: label,
        hasPack: true,
        totalPcs: 0,
        subtotal: 0,
        items: [],
      };
      byKey.set(key, sec);
      sections.push(sec);
    }
    sec.items.push(it);
    sec.totalPcs += Number(it.qty) || 0;
    sec.subtotal += (Number(it.price) || 0) * (Number(it.qty) || 0);
  }
  return sections;
}

function sanitizeStockDeductedMap(rawMap: unknown): Record<string, number> | undefined {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawMap as Record<string, unknown>)) {
    const qty = Number(v);
    if (k && Number.isFinite(qty)) {
      out[k] = qty;
    }
  }
  return out;
}

export function normalizeProductionGroup(val: unknown): string {
  return safeText(val, '').replace(/\s+/g, ' ').trim();
}

export function formatKloterFromDate(dateStr: string): string {
  const clean = safeText(dateStr, '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (!match) return '';
  const [, yyyy, mm, dd] = match;
  const monthNum = Number(mm);
  const dayNum = Number(dd);
  if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) return '';
  return `KLO-${mm}${dd}${yyyy.slice(-2)}`;
}

export function parseDateFromKloter(groupName: unknown): string {
  const clean = normalizeProductionGroup(groupName).toUpperCase();
  const match = /^KLO-(\d{2})(\d{2})(\d{2})$/.exec(clean);
  if (!match) return '';
  const [, mm, dd, yy] = match;
  const monthNum = Number(mm);
  const dayNum = Number(dd);
  if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) return '';
  return `20${yy}-${mm}-${dd}`;
}

export function sanitizePreOrderRecord(po: Partial<PreOrder> | null | undefined): PreOrder | null {
  if (!po || typeof po !== 'object' || Array.isArray(po)) return null;
  const subtotal = Number(po.subtotal) || 0;
  const discount = Number(po.discount) || 0;
  const total = Number(po.total) || 0;
  const orderDate = safeText(po.orderDate, '');
  const items = sanitizeOrderItems(po.items);
  const productionGroup = normalizeProductionGroup(po.productionGroup);

  return {
    id: safeText(po.id, '') || `PO-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    orderDate,
    dueDate: safeText(po.dueDate, '-') || '-',
    customer: safeText(po.customer, 'Pelanggan') || 'Pelanggan',
    phone: safeText(po.phone, ''),
    status: typeof po.status === 'string' && po.status.trim() ? po.status : 'Menunggu',
    subtotal,
    discount,
    shippingFee: resolveShippingFee(subtotal, discount, total, po.shippingFee),
    total,
    paidAmount: Number(po.paidAmount) || 0,
    note: safeText(po.note, ''),
    items,
    payments: normalizePOPayments(po.payments, orderDate),
    stockDeducted: Boolean(po.stockDeducted ?? po.status === 'Selesai'),
    stockDeductedItems: sanitizeStockDeductedMap(po.stockDeductedItems),
    ...(productionGroup ? { productionGroup } : {}),
  };
}

export function sanitizeProductionBatchRecord(
  batch: Partial<ProductionBatch> | null | undefined
): ProductionBatch | null {
  if (!batch || typeof batch !== 'object' || Array.isArray(batch)) return null;
  const materialsUsed: MaterialUsed[] = safeParseArray<unknown>(batch.materialsUsed)
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object' && !Array.isArray(m)))
    .map((m) => ({
      ingredientId: safeText(m.ingredientId, ''),
      name: safeText(m.name, 'Bahan') || 'Bahan',
      unit: safeText(m.unit, 'unit') || 'unit',
      qty: Number(m.qty) || 0,
    }));

  return {
    id: safeText(batch.id, '') || `BCH-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
    date: safeText(batch.date, ''),
    productId: safeText(batch.productId, ''),
    productName: safeText(batch.productName, 'Produk') || 'Produk',
    poId: safeText(batch.poId, ''),
    qty: Number(batch.qty) || 0,
    totalCost: Number(batch.totalCost) || 0,
    note: safeText(batch.note, ''),
    materialsUsed,
  };
}

export function sanitizeIngredientMovementRecord(
  raw: Partial<IngredientMovement> | null | undefined
): IngredientMovement | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const qty = Number(raw.qty);
  const stockAfter = Number(raw.stockAfter);
  return {
    id: safeText(raw.id, '') || `MOV-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
    date: safeText(raw.date, ''),
    ingredientId: safeText(raw.ingredientId, ''),
    ingredientName: safeText(raw.ingredientName, 'Bahan') || 'Bahan',
    unit: safeText(raw.unit, 'unit') || 'unit',
    type: raw.type === 'masuk' ? 'masuk' : 'keluar',
    source: safeText(raw.source, 'Penyesuaian Manual') || 'Penyesuaian Manual',
    qty: Number.isFinite(qty) ? Math.max(0, qty) : 0,
    stockAfter: Number.isFinite(stockAfter) ? stockAfter : 0,
    note: safeText(raw.note, ''),
    ...(raw.refId ? { refId: safeText(raw.refId, '') } : {}),
  };
}

export function calculateBOMCost(bom: BOMItem[] | undefined, ingredients: Ingredient[]): number {
  return (bom || []).reduce((acc, item) => {
    const ing = ingredients.find((i) => i.id === item.ingredientId);
    return acc + (ing ? Number(ing.costPerUnit) * Number(item.qty) : 0);
  }, 0);
}

export function resolveShippingFee(
  subtotal: number,
  discount: number,
  total: number,
  explicitShippingFee?: number
): number {
  if (
    explicitShippingFee !== undefined &&
    explicitShippingFee !== null &&
    !Number.isNaN(Number(explicitShippingFee))
  ) {
    return Math.max(0, Number(explicitShippingFee));
  }
  const netItems = Math.max(0, Number(subtotal) - Math.max(0, Number(discount) || 0));
  return Math.max(0, Number(total) - netItems);
}

export function calculateCartTotals(
  items: OrderLineItem[],
  discountInput: number,
  cashReceived: number,
  shippingFeeInput = 0
): { subtotal: number; discount: number; shippingFee: number; total: number; change: number } {
  const subtotal = items.reduce((sum, item) => sum + Number(item.price) * Number(item.qty), 0);
  const discount = Math.max(0, Number(discountInput) || 0);
  const shippingFee = Math.max(0, Number(shippingFeeInput) || 0);
  const total = Math.max(0, subtotal - discount + shippingFee);
  const received = Math.max(0, Number(cashReceived) || 0);
  const change = Math.max(0, received - total);
  return { subtotal, discount, shippingFee, total, change };
}

export function calculatePOTotals(
  items: OrderLineItem[],
  discountInput: number,
  dpInput: number,
  shippingFeeInput = 0
): {
  subtotal: number;
  discount: number;
  shippingFee: number;
  total: number;
  dp: number;
  remaining: number;
} {
  const subtotal = items.reduce((sum, item) => sum + Number(item.price) * Number(item.qty), 0);
  const discount = Math.max(0, Number(discountInput) || 0);
  const shippingFee = Math.max(0, Number(shippingFeeInput) || 0);
  const total = Math.max(0, subtotal - discount + shippingFee);
  const dp = Math.min(total, Math.max(0, Number(dpInput) || 0));
  const remaining = Math.max(0, total - dp);
  return { subtotal, discount, shippingFee, total, dp, remaining };
}

export interface ProductionPreviewItem {
  ingredientId: string;
  name: string;
  unit: string;
  need: number;
  stock: number;
  sufficient: boolean;
  cost: number;
}

export function previewProductionMaterials(
  product: Product | undefined,
  qty: number,
  ingredients: Ingredient[]
): {
  items: ProductionPreviewItem[];
  enough: boolean;
  estimatedCost: number;
} {
  const safeQty = Math.max(1, Number(qty) || 1);
  if (!product || !product.bom || product.bom.length === 0) {
    return {
      items: [],
      enough: Boolean(product),
      estimatedCost: (product ? Number(product.cost) : 0) * safeQty,
    };
  }

  let enough = true;
  let estimatedCost = 0;
  const items: ProductionPreviewItem[] = [];

  for (const bomItem of product.bom) {
    const ing = ingredients.find((i) => i.id === bomItem.ingredientId);
    if (!ing) continue;
    const need = Number((Number(bomItem.qty) * safeQty).toFixed(4));
    const sufficient = Number(ing.stock) >= need;
    if (!sufficient) enough = false;
    const cost = need * Number(ing.costPerUnit);
    estimatedCost += cost;
    items.push({
      ingredientId: ing.id,
      name: ing.name,
      unit: ing.unit,
      need,
      stock: Number(ing.stock),
      sufficient,
      cost,
    });
  }

  return { items, enough, estimatedCost };
}

export function parsePOIds(poIdStr?: unknown): string[] {
  if (!poIdStr) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(poIdStr)) {
    for (const part of poIdStr) {
      const trimmed = safeText(part, '').trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        out.push(trimmed);
      }
    }
    return out;
  }
  const str = safeText(poIdStr, '').trim();
  if (!str) return [];
  for (const part of str.split(',')) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

export function normalizePOIds(poIds?: unknown, poId?: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const arrIds = Array.isArray(poIds) ? poIds : [];
  for (const id of [...arrIds, ...parsePOIds(poId)]) {
    const trimmed = safeText(id, '').trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

export function executeProductionBatch(
  state: AppState,
  params: {
    productId: string;
    qty: number;
    poId?: string;
    poIds?: string[];
    note?: string;
    autoUpdatePOStatus?: boolean;
    nowIso?: string;
    batchId?: string;
  }
): { ok: true; nextState: AppState; batch: ProductionBatch } | { ok: false; error: string } {
  const product = state.products.find((p) => p.id === params.productId);
  if (!product) {
    return { ok: false, error: 'Produk tidak ditemukan.' };
  }

  const safeQty = Math.max(1, Math.floor(Number(params.qty) || 0));
  const preview = previewProductionMaterials(product, safeQty, state.ingredients);

  for (const mat of preview.items) {
    if (!mat.sufficient) {
      return { ok: false, error: `Stok ${mat.name} tidak cukup!` };
    }
  }

  const materialsUsed: MaterialUsed[] = preview.items.map((m) => ({
    ingredientId: m.ingredientId,
    name: m.name,
    unit: m.unit,
    qty: m.need,
  }));

  const totalCost =
    preview.items.length > 0 ? Math.round(preview.estimatedCost) : Number(product.cost) * safeQty;

  const nowIso = params.nowIso || new Date().toISOString();
  const batchId = params.batchId || 'BCH-' + Date.now().toString().slice(-5);
  const linkedPOIds = normalizePOIds(params.poIds, params.poId);
  const poId = linkedPOIds.join(', ');
  const note =
    (params.note || '').trim() ||
    (linkedPOIds.length > 0 ? `Produksi untuk ${poId}` : 'Produksi Harian');

  const batch: ProductionBatch = {
    id: batchId,
    date: nowIso,
    productId: product.id,
    productName: product.name,
    poId,
    qty: safeQty,
    totalCost,
    note,
    materialsUsed,
  };

  const nextIngredients = state.ingredients.map((ing) => {
    const used = materialsUsed.find((m) => m.ingredientId === ing.id);
    if (!used) return ing;
    return {
      ...ing,
      stock: Number((Number(ing.stock) - used.qty).toFixed(4)),
    };
  });

  const prodMovements: IngredientMovement[] = materialsUsed.map((m, idx) => {
    const updatedIng = nextIngredients.find((i) => i.id === m.ingredientId);
    return {
      id: `MOV-${batchId}-${idx + 1}`,
      date: nowIso,
      ingredientId: m.ingredientId,
      ingredientName: m.name,
      unit: m.unit,
      type: 'keluar',
      source: 'Produksi & BOM',
      qty: m.qty,
      stockAfter: Number(updatedIng?.stock ?? 0),
      note: `${product.name} (${safeQty} pcs) · ${note}`,
      refId: batchId,
    };
  });

  const nextProducts = state.products.map((p) =>
    p.id === product.id ? { ...p, stock: Number(p.stock) + safeQty } : p
  );

  const linkedSet = new Set(linkedPOIds);
  const nextPreorders = state.preorders.map((po) => {
    if (params.autoUpdatePOStatus && linkedSet.has(po.id) && po.status === 'Menunggu') {
      return { ...po, status: 'Diproses' };
    }
    return po;
  });

  return {
    ok: true,
    batch,
    nextState: {
      ...state,
      ingredients: nextIngredients,
      ingredientMovements: [...prodMovements, ...(state.ingredientMovements || [])],
      products: nextProducts,
      preorders: nextPreorders,
      productions: [batch, ...state.productions],
    },
  };
}

export function rollbackProductionBatch(
  state: AppState,
  batchId: string,
  nowIso = new Date().toISOString()
): AppState {
  const target = state.productions.find((b) => b && b.id === batchId);
  if (!target) return state;

  const usedMaterials = safeParseArray<MaterialUsed>(target.materialsUsed).filter(
    (m) => m && typeof m === 'object'
  );

  const nextIngredients = state.ingredients.map((ing) => {
    const used = usedMaterials.find((m) => m.ingredientId === ing.id);
    if (!used) return ing;
    return {
      ...ing,
      stock: Number((Number(ing.stock) + Number(used.qty)).toFixed(4)),
    };
  });

  const rollbackMovements: IngredientMovement[] = usedMaterials.map((m, idx) => {
    const updatedIng = nextIngredients.find((i) => i.id === m.ingredientId);
    return {
      id: `MOV-RB-${batchId}-${idx + 1}`,
      date: nowIso,
      ingredientId: m.ingredientId,
      ingredientName: m.name,
      unit: m.unit,
      type: 'masuk',
      source: 'Rollback Produksi',
      qty: Number(m.qty) || 0,
      stockAfter: Number(updatedIng?.stock ?? 0),
      note: `Batal Batch #${batchId} (${target.productName})`,
      refId: batchId,
    };
  });

  const nextProducts = state.products.map((p) =>
    p.id === target.productId
      ? { ...p, stock: Math.max(0, Number(p.stock) - Number(target.qty)) }
      : p
  );

  return {
    ...state,
    ingredients: nextIngredients,
    ingredientMovements: [...rollbackMovements, ...(state.ingredientMovements || [])],
    products: nextProducts,
    productions: state.productions.filter((b) => b && b.id !== batchId),
  };
}

export function applyPOStatusChange(
  state: AppState,
  poId: string,
  nextStatus: string
): {
  nextState: AppState;
  stockAction: 'deducted' | 'restored' | 'none';
  shortItems: string[];
  deductedDetails: string[];
} {
  const targetPO = state.preorders.find((p) => p && p.id === poId);
  if (!targetPO) {
    return { nextState: state, stockAction: 'none', shortItems: [], deductedDetails: [] };
  }

  const targetItems = sanitizeOrderItems(targetPO.items);
  const wasDeducted = Boolean(targetPO.stockDeducted ?? targetPO.status === 'Selesai');

  // Transition into Selesai -> deduct ordered items from ready product stock
  if (nextStatus === 'Selesai' && !wasDeducted) {
    const orderedByProduct: Record<string, number> = {};
    for (const item of targetItems) {
      if (!item.id) continue;
      orderedByProduct[item.id] = (orderedByProduct[item.id] || 0) + Number(item.qty);
    }

    const deductedMap: Record<string, number> = {};
    const shortItems: string[] = [];
    const deductedDetails: string[] = [];

    const nextProducts = state.products.map((prod) => {
      const ordered = orderedByProduct[prod.id] || 0;
      if (ordered <= 0) return prod;
      const available = Math.max(0, Number(prod.stock) || 0);
      const deductQty = Math.min(available, ordered);
      if (available < ordered) {
        shortItems.push(`${prod.name} (tersedia ${available}, order ${ordered})`);
      }
      deductedMap[prod.id] = deductQty;
      if (deductQty > 0) {
        deductedDetails.push(`${prod.name} -${deductQty}`);
      }
      return {
        ...prod,
        stock: available - deductQty,
      };
    });

    const nextPreorders = state.preorders.map((po) =>
      po && po.id === poId
        ? {
            ...po,
            status: nextStatus,
            stockDeducted: true,
            stockDeductedItems: deductedMap,
          }
        : po
    );

    return {
      nextState: {
        ...state,
        products: nextProducts,
        preorders: nextPreorders,
      },
      stockAction: 'deducted',
      shortItems,
      deductedDetails,
    };
  }

  // Transition out of Selesai -> restore previously deducted product stock
  if (nextStatus !== 'Selesai' && wasDeducted) {
    const restoreMap: Record<string, number> = {};
    const savedMap = sanitizeStockDeductedMap(targetPO.stockDeductedItems);
    if (savedMap) {
      for (const [id, qty] of Object.entries(savedMap)) {
        restoreMap[id] = Number(qty) || 0;
      }
    } else {
      for (const item of targetItems) {
        if (!item.id) continue;
        restoreMap[item.id] = (restoreMap[item.id] || 0) + Number(item.qty);
      }
    }

    const nextProducts = state.products.map((prod) => {
      const addBack = restoreMap[prod.id] || 0;
      if (addBack <= 0) return prod;
      return {
        ...prod,
        stock: Number(prod.stock) + addBack,
      };
    });

    const nextPreorders = state.preorders.map((po) =>
      po && po.id === poId
        ? {
            ...po,
            status: nextStatus,
            stockDeducted: false,
            stockDeductedItems: undefined,
          }
        : po
    );

    return {
      nextState: {
        ...state,
        products: nextProducts,
        preorders: nextPreorders,
      },
      stockAction: 'restored',
      shortItems: [],
      deductedDetails: [],
    };
  }

  const nextPreorders = state.preorders.map((po) =>
    po && po.id === poId ? { ...po, status: nextStatus } : po
  );
  return {
    nextState: { ...state, preorders: nextPreorders },
    stockAction: 'none',
    shortItems: [],
    deductedDetails: [],
  };
}

export function applyPOPayment(
  state: AppState,
  params: {
    poId: string;
    amount: number;
    method: string;
    nowIso?: string;
    cashflowId?: string;
  }
): { ok: true; nextState: AppState; isLunas: boolean } | { ok: false; error: string } {
  const po = state.preorders.find((p) => p.id === params.poId);
  const amount = Number(params.amount);
  if (!po || amount <= 0) {
    return { ok: false, error: 'Nominal pembayaran tidak valid.' };
  }

  const nowIso = params.nowIso || new Date().toISOString();
  const nextPaid = Number(po.paidAmount) + amount;
  const isLunas = nextPaid >= Number(po.total);

  const nextPreorders = state.preorders.map((item) => {
    if (item.id !== po.id) return item;
    return {
      ...item,
      paidAmount: nextPaid,
      payments: [
        ...(item.payments || []),
        {
          date: nowIso,
          amount,
          method: params.method,
          type: isLunas ? 'Pelunasan' : 'Cicilan',
        },
      ],
    };
  });

  const cfEntry: CashflowEntry = {
    id: params.cashflowId || 'CF-' + Date.now().toString().slice(-6),
    date: nowIso,
    type: 'masuk',
    category: 'Pelunasan Pre-Order',
    note: `${isLunas ? 'Pelunasan' : 'Cicilan'} #${po.id} (${po.customer} - ${params.method})`,
    amount,
  };

  return {
    ok: true,
    isLunas,
    nextState: {
      ...state,
      preorders: nextPreorders,
      cashflow: [cfEntry, ...state.cashflow],
    },
  };
}

export function applyBatchPOPayment(
  state: AppState,
  params: {
    poIds: string[];
    amount: number;
    method: string;
    nowIso?: string;
    cashflowId?: string;
  }
):
  | {
      ok: true;
      nextState: AppState;
      paidCount: number;
      totalPaidNow: number;
      allocated: Array<{ poId: string; customer: string; paid: number; isLunas: boolean }>;
    }
  | { ok: false; error: string } {
  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const rawId of Array.isArray(params.poIds) ? params.poIds : []) {
    const clean = safeText(rawId, '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      uniqueIds.push(clean);
    }
  }

  const targetPOs = uniqueIds
    .map((id) => state.preorders.find((p) => p && p.id === id))
    .filter((po): po is PreOrder => Boolean(po && po.status !== 'Dibatalkan'))
    .filter((po) => Math.max(0, (Number(po.total) || 0) - (Number(po.paidAmount) || 0)) > 0);

  if (targetPOs.length === 0) {
    return { ok: false, error: 'Tidak ada PO belum lunas yang dipilih.' };
  }

  const rawAmount = Number(params.amount);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    return { ok: false, error: 'Nominal pembayaran gabungan tidak valid.' };
  }
  const amount = Math.round(rawAmount);
  const totalRemaining = targetPOs.reduce(
    (sum, po) => sum + Math.max(0, (Number(po.total) || 0) - (Number(po.paidAmount) || 0)),
    0
  );
  if (amount > totalRemaining) {
    return {
      ok: false,
      error: `Nominal bayar melebihi total sisa tagihan gabungan (${totalRemaining.toLocaleString('id-ID')}).`,
    };
  }

  const nowIso = params.nowIso || new Date().toISOString();
  const method = safeText(params.method, 'QRIS').trim() || 'QRIS';
  let budget = amount;
  const allocatedMap = new Map<string, { paid: number; isLunas: boolean; customer: string }>();
  const allocated: Array<{ poId: string; customer: string; paid: number; isLunas: boolean }> = [];

  for (const po of targetPOs) {
    if (budget <= 0) break;
    const remain = Math.max(0, (Number(po.total) || 0) - (Number(po.paidAmount) || 0));
    if (remain <= 0) continue;
    const payNow = Math.min(remain, budget);
    budget -= payNow;
    const nextPaid = (Number(po.paidAmount) || 0) + payNow;
    const isLunas = nextPaid >= (Number(po.total) || 0);
    const customer = safeText(po.customer, 'Pelanggan').trim() || 'Pelanggan';
    allocatedMap.set(po.id, { paid: payNow, isLunas, customer });
    allocated.push({ poId: po.id, customer, paid: payNow, isLunas });
  }

  if (allocated.length === 0) {
    return { ok: false, error: 'Gagal mengalokasikan pembayaran ke PO terpilih.' };
  }

  const nextPreorders = state.preorders.map((po) => {
    const alloc = allocatedMap.get(po.id);
    if (!alloc) return po;
    const nextPaid = (Number(po.paidAmount) || 0) + alloc.paid;
    return {
      ...po,
      paidAmount: nextPaid,
      payments: [
        ...(Array.isArray(po.payments) ? po.payments : []),
        {
          date: nowIso,
          amount: alloc.paid,
          method,
          type: alloc.isLunas ? 'Pelunasan Gabungan' : 'Cicilan Gabungan',
        },
      ],
    };
  });

  const summaryLabels = allocated.map((a) => `#${a.poId} ${a.customer}`).join(', ');
  const cfEntry: CashflowEntry = {
    id: params.cashflowId || 'CF-' + Date.now().toString().slice(-6),
    date: nowIso,
    type: 'masuk',
    category: 'Pelunasan Pre-Order',
    note: `Pelunasan Gabungan ${allocated.length} PO (${summaryLabels} - ${method})`,
    amount,
  };

  return {
    ok: true,
    nextState: {
      ...state,
      preorders: nextPreorders,
      cashflow: [cfEntry, ...state.cashflow],
    },
    paidCount: allocated.length,
    totalPaidNow: amount,
    allocated,
  };
}

export function updateExistingPO(
  state: AppState,
  params: {
    poId: string;
    customer: string;
    phone: string;
    dueDate: string;
    note: string;
    productionGroup?: string;
    items: OrderLineItem[];
    discount: number;
    shippingFee?: number;
    paidAmount?: number;
    paymentMethod?: string;
    nowIso?: string;
    cashflowId?: string;
  }
): { ok: true; nextState: AppState; preorder: PreOrder } | { ok: false; error: string } {
  const targetPO = state.preorders.find((p) => p.id === params.poId);
  if (!targetPO) {
    return { ok: false, error: 'Pre-Order tidak ditemukan.' };
  }
  if (params.items.length === 0) {
    return { ok: false, error: 'Tambahkan minimal 1 item PO!' };
  }

  const normalizedItems = params.items.map((it) => ({
    ...it,
    price: Number(it.price) || 0,
    qty: Math.max(1, Math.floor(Number(it.qty) || 1)),
  }));
  const oldPaid = Math.max(0, Number(targetPO.paidAmount) || 0);
  const totals = calculatePOTotals(
    normalizedItems,
    params.discount,
    params.paidAmount !== undefined ? params.paidAmount : oldPaid,
    params.shippingFee || 0
  );
  const nextPaid = totals.dp;
  const deltaPaid = nextPaid - oldPaid;
  const nowIso = params.nowIso || new Date().toISOString();
  const method = params.paymentMethod || 'QRIS';
  const customer = params.customer.trim() || targetPO.customer || 'Pelanggan PO';

  const targetItems = sanitizeOrderItems(targetPO.items);
  const nextPayments = [...normalizePOPayments(targetPO.payments, safeText(targetPO.orderDate, ''))];
  let nextCashflow = state.cashflow;

  if (deltaPaid !== 0) {
    if (deltaPaid > 0) {
      nextPayments.push({
        date: nowIso,
        amount: deltaPaid,
        method,
        type: nextPaid >= totals.total ? 'Pelunasan (Edit PO)' : 'Tambahan Bayar (Edit PO)',
      });
      nextCashflow = [
        {
          id: params.cashflowId || 'CF-' + Date.now().toString().slice(-6),
          date: nowIso,
          type: 'masuk',
          category: nextPaid >= totals.total ? 'Pelunasan Pre-Order' : 'DP Pre-Order',
          note: `Penyesuaian Edit PO #${targetPO.id} (${customer} - ${method})`,
          amount: deltaPaid,
        },
        ...state.cashflow,
      ];
    } else {
      const refundAmount = Math.abs(deltaPaid);
      nextPayments.push({
        date: nowIso,
        amount: deltaPaid,
        method,
        type: 'Koreksi Bayar (Edit PO)',
      });
      nextCashflow = [
        {
          id: params.cashflowId || 'CF-' + Date.now().toString().slice(-6),
          date: nowIso,
          type: 'keluar',
          category: 'Koreksi Pembayaran PO',
          note: `Penyesuaian Edit PO #${targetPO.id} (${customer} - ${method})`,
          amount: refundAmount,
        },
        ...state.cashflow,
      ];
    }
  }

  // If PO had already deducted ready stock (Selesai), reconcile product stock safely
  const wasDeducted = Boolean(targetPO.stockDeducted ?? (targetPO.status === 'Selesai'));
  let nextProducts = state.products;
  let nextStockDeductedItems = sanitizeStockDeductedMap(targetPO.stockDeductedItems);

  if (wasDeducted) {
    const restoreMap: Record<string, number> = {};
    if (nextStockDeductedItems) {
      for (const [id, qty] of Object.entries(nextStockDeductedItems)) {
        restoreMap[id] = Number(qty) || 0;
      }
    } else {
      for (const item of targetItems) {
        if (!item.id) continue;
        restoreMap[item.id] = (restoreMap[item.id] || 0) + Number(item.qty);
      }
    }

    const newOrderedMap: Record<string, number> = {};
    for (const item of normalizedItems) {
      newOrderedMap[item.id] = (newOrderedMap[item.id] || 0) + Number(item.qty);
    }

    const recalculatedDeductMap: Record<string, number> = {};
    nextProducts = state.products.map((prod) => {
      const restored = Number(prod.stock) + (restoreMap[prod.id] || 0);
      const newNeed = newOrderedMap[prod.id] || 0;
      const deductQty = Math.min(Math.max(0, restored), newNeed);
      if (newNeed > 0) {
        recalculatedDeductMap[prod.id] = deductQty;
      }
      return {
        ...prod,
        stock: Math.max(0, restored - deductQty),
      };
    });
    nextStockDeductedItems = recalculatedDeductMap;
  }

  const nextGroup =
    params.productionGroup !== undefined
      ? normalizeProductionGroup(params.productionGroup)
      : normalizeProductionGroup(targetPO.productionGroup);

  const updatedPO: PreOrder = {
    ...targetPO,
    customer,
    phone: params.phone.trim(),
    dueDate: params.dueDate,
    note: params.note.trim(),
    items: normalizedItems,
    subtotal: totals.subtotal,
    discount: totals.discount,
    shippingFee: totals.shippingFee,
    total: totals.total,
    paidAmount: nextPaid,
    payments: nextPayments,
    ...(wasDeducted ? { stockDeducted: true, stockDeductedItems: nextStockDeductedItems } : {}),
  };
  if (nextGroup) {
    updatedPO.productionGroup = nextGroup;
  } else {
    delete updatedPO.productionGroup;
  }

  return {
    ok: true,
    preorder: updatedPO,
    nextState: {
      ...state,
      products: nextProducts,
      preorders: state.preorders.map((po) => (po.id === targetPO.id ? updatedPO : po)),
      cashflow: nextCashflow,
    },
  };
}

export function checkoutCart(
  state: AppState,
  params: {
    items: OrderLineItem[];
    customer: string;
    customerPhone?: string;
    payment: string;
    discount: number;
    shippingFee?: number;
    cashReceived?: number;
    nowIso?: string;
    invId?: string;
    cashflowId?: string;
  }
): { ok: true; nextState: AppState; sale: Sale } | { ok: false; error: string } {
  if (params.items.length === 0) {
    return { ok: false, error: 'Keranjang masih kosong!' };
  }

  const { subtotal, discount, shippingFee, total } = calculateCartTotals(
    params.items,
    params.discount,
    params.cashReceived || 0,
    params.shippingFee || 0
  );

  if (params.payment === 'Tunai') {
    const received = Number(params.cashReceived) || 0;
    if (received > 0 && received < total) {
      return { ok: false, error: 'Uang diterima kurang dari total bayar!' };
    }
  }

  const nowIso = params.nowIso || new Date().toISOString();
  const invId = params.invId || 'INV-' + Date.now().toString().slice(-5);
  const customer = params.customer.trim() || 'Pelanggan Umum';
  const cleanPhone = (params.customerPhone || '').trim();
  const paymentMethod = safeText(params.payment, '').trim() || 'QRIS';

  const sale: Sale = {
    id: invId,
    date: nowIso,
    customer,
    ...(cleanPhone ? { customerPhone: cleanPhone } : {}),
    payment: paymentMethod,
    subtotal,
    discount,
    shippingFee,
    total,
    items: params.items.map((it) => ({ ...it })),
  };

  const nextProducts = state.products.map((prod) => {
    const sold = params.items.find((it) => it.id === prod.id);
    if (!sold) return prod;
    return {
      ...prod,
      stock: Math.max(0, Number(prod.stock) - Number(sold.qty)),
    };
  });

  const cfEntry: CashflowEntry = {
    id: params.cashflowId || 'CF-' + Date.now().toString().slice(-6),
    date: nowIso,
    type: 'masuk',
    category: 'Penjualan POS',
    note: `Penjualan #${invId} (${customer} - ${paymentMethod})`,
    amount: total,
  };

  const crmUpsert = upsertCustomerRecord(state.customers || [], {
    name: customer,
    phone: cleanPhone,
    nowIso,
  });

  return {
    ok: true,
    sale,
    nextState: {
      ...state,
      products: nextProducts,
      sales: [sale, ...state.sales],
      cashflow: [cfEntry, ...state.cashflow],
      customers: crmUpsert.customers,
    },
  };
}

export function applyPurchaseNota(
  state: AppState,
  params: {
    notaNo: string;
    date: string;
    supplier: string;
    extraFee: number;
    items: PurchaseItem[];
    updatePrice: boolean;
    recordCashflow: boolean;
    nowIso?: string;
    cashflowId?: string;
    receiptPhotoId?: string;
  }
): { ok: true; nextState: AppState; nota: PurchaseNota } | { ok: false; error: string } {
  if (params.items.length === 0) {
    return { ok: false, error: 'Tambahkan minimal 1 item pada nota!' };
  }

  const extraFee = Math.max(0, Number(params.extraFee) || 0);
  const grandTotal =
    params.items.reduce((sum, item) => sum + Number(item.actualTotal), 0) + extraFee;
  const cleanPhotoId = safeText(params.receiptPhotoId, '').trim();

  const nota: PurchaseNota = {
    id: params.notaNo.trim(),
    date: params.date,
    supplier: params.supplier.trim(),
    extraFee,
    total: grandTotal,
    items: params.items.map((it) => ({ ...it })),
    ...(cleanPhotoId ? { receiptPhotoId: cleanPhotoId } : {}),
  };

  const nowIso = params.nowIso || new Date().toISOString();
  const runningStock = new Map<string, number>();
  for (const ing of state.ingredients) {
    runningStock.set(ing.id, Number(ing.stock) || 0);
  }

  const purchaseMovements: IngredientMovement[] = [];
  params.items.forEach((item, idx) => {
    const prev = runningStock.get(item.ingredientId) ?? 0;
    const nextVal = Number((prev + Number(item.qty)).toFixed(4));
    runningStock.set(item.ingredientId, nextVal);
    purchaseMovements.unshift({
      id: `MOV-${nota.id}-${idx + 1}`,
      date: nowIso,
      ingredientId: item.ingredientId,
      ingredientName: item.name,
      unit: item.unit,
      type: 'masuk',
      source: 'Nota Pembelian',
      qty: Number(item.qty) || 0,
      stockAfter: nextVal,
      note: `Nota #${nota.id} (${nota.supplier})`,
      refId: nota.id,
    });
  });

  const nextIngredients = state.ingredients.map((ing) => {
    const bought = params.items.filter((it) => it.ingredientId === ing.id);
    if (bought.length === 0) return ing;
    const totalQty = bought.reduce((acc, b) => acc + Number(b.qty), 0);
    const lastCost = bought[bought.length - 1].unitCost;
    return {
      ...ing,
      stock: Number((Number(ing.stock) + totalQty).toFixed(4)),
      costPerUnit: params.updatePrice ? lastCost : ing.costPerUnit,
    };
  });

  const nextCashflow =
    params.recordCashflow && grandTotal > 0
      ? [
          {
            id: params.cashflowId || 'CF-' + Date.now().toString().slice(-6),
            date: nowIso,
            type: 'keluar' as const,
            category: 'Belanja Bahan Baku',
            note: `Nota #${nota.id} (${nota.supplier}) - ${params.items.length} item`,
            amount: grandTotal,
            ...(cleanPhotoId ? { receiptPhotoId: cleanPhotoId } : {}),
          },
          ...state.cashflow,
        ]
      : state.cashflow;

  return {
    ok: true,
    nota,
    nextState: {
      ...state,
      ingredients: nextIngredients,
      ingredientMovements: [...purchaseMovements, ...(state.ingredientMovements || [])],
      purchases: [nota, ...state.purchases],
      cashflow: nextCashflow,
    },
  };
}

export function applyManualIngredientAdjustment(
  state: AppState,
  params: {
    ingredientId: string;
    type: 'masuk' | 'keluar';
    qty: number;
    note?: string;
    nowIso?: string;
    movementId?: string;
  }
):
  | { ok: true; nextState: AppState; movement: IngredientMovement; ingredient: Ingredient }
  | { ok: false; error: string } {
  const target = state.ingredients.find((i) => i.id === params.ingredientId);
  if (!target) {
    return { ok: false, error: 'Bahan baku tidak ditemukan.' };
  }

  const rawQty = Number(params.qty);
  if (!Number.isFinite(rawQty) || rawQty <= 0) {
    return { ok: false, error: 'Jumlah penyesuaian harus lebih dari 0.' };
  }
  const qty = Number(rawQty.toFixed(4));
  const currentStock = Number(target.stock) || 0;

  if (params.type === 'keluar' && qty > currentStock) {
    return {
      ok: false,
      error: `Stok ${target.name} tidak mencukupi (tersedia ${currentStock} ${target.unit}).`,
    };
  }

  const nextStock = Number(
    (params.type === 'masuk' ? currentStock + qty : currentStock - qty).toFixed(4)
  );
  const nowIso = params.nowIso || new Date().toISOString();
  const movementId =
    params.movementId ||
    `MOV-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const cleanNote = (params.note || '').trim();
  const note =
    cleanNote ||
    (params.type === 'masuk' ? 'Penambahan stok manual' : 'Pengurangan stok manual');

  const updatedIngredient: Ingredient = {
    ...target,
    stock: nextStock,
  };

  const movement: IngredientMovement = {
    id: movementId,
    date: nowIso,
    ingredientId: target.id,
    ingredientName: target.name,
    unit: target.unit,
    type: params.type,
    source: 'Penyesuaian Manual',
    qty,
    stockAfter: nextStock,
    note,
  };

  return {
    ok: true,
    ingredient: updatedIngredient,
    movement,
    nextState: {
      ...state,
      ingredients: state.ingredients.map((i) => (i.id === target.id ? updatedIngredient : i)),
      ingredientMovements: [movement, ...(state.ingredientMovements || [])],
    },
  };
}

export function applyManualProductStockAdjustment(
  state: AppState,
  params: { productId: string; delta?: number; nextStock?: number }
): { ok: true; nextState: AppState; product: Product } | { ok: false; error: string } {
  const target = state.products.find((p) => p.id === params.productId);
  if (!target) {
    return { ok: false, error: 'Produk tidak ditemukan.' };
  }

  const currentStock = Number(target.stock) || 0;
  let computedStock = currentStock;

  if (params.nextStock !== undefined) {
    const parsed = Number(params.nextStock);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return { ok: false, error: 'Stok produk tidak boleh kurang dari 0.' };
    }
    computedStock = Math.round(parsed);
  } else if (params.delta !== undefined) {
    const delta = Number(params.delta);
    if (!Number.isFinite(delta) || delta === 0) {
      return { ok: false, error: 'Perubahan stok tidak valid.' };
    }
    if (currentStock + delta < 0) {
      return { ok: false, error: `Stok ${target.name} sudah 0, tidak bisa dikurangi lagi.` };
    }
    computedStock = Math.max(0, Math.round(currentStock + delta));
  } else {
    return { ok: false, error: 'Tentukan jumlah perubahan stok produk.' };
  }

  const updatedProduct: Product = { ...target, stock: computedStock };
  return {
    ok: true,
    product: updatedProduct,
    nextState: {
      ...state,
      products: state.products.map((p) => (p.id === target.id ? updatedProduct : p)),
    },
  };
}

export function updateCartItemPrice(
  cart: OrderLineItem[],
  productId: string,
  nextPrice: number
): OrderLineItem[] {
  const parsed = Number(nextPrice);
  if (!Number.isFinite(parsed) || parsed < 0) return cart;
  const cleanPrice = Math.round(parsed);
  return cart.map((item) => (item.id === productId ? { ...item, price: cleanPrice } : item));
}

export function isDividendCategory(category: string): boolean {
  return /dividen/i.test((category || '').trim());
}

export function isNonOperatingCashflowCategory(category: string): boolean {
  const c = (category || '').trim();
  return /dividen|prive|setoran\s*modal/i.test(c);
}

export interface ProfitLossMetrics {
  operatingIncome: number;
  operatingExpense: number;
  netProfit: number;
  dividendIn: number;
  dividendOut: number;
  netDividend: number;
  totalDividend: number;
}

export function computeProfitLossMetrics(cashflow: CashflowEntry[]): ProfitLossMetrics {
  let operatingIncome = 0;
  let operatingExpense = 0;
  let dividendIn = 0;
  let dividendOut = 0;

  for (const c of cashflow) {
    const amount = Number(c.amount) || 0;
    if (isDividendCategory(c.category)) {
      if (c.type === 'masuk') dividendIn += amount;
      else dividendOut += amount;
      continue;
    }
    if (isNonOperatingCashflowCategory(c.category)) {
      continue;
    }
    if (c.type === 'masuk') {
      operatingIncome += amount;
    } else {
      operatingExpense += amount;
    }
  }

  return {
    operatingIncome,
    operatingExpense,
    netProfit: operatingIncome - operatingExpense,
    dividendIn,
    dividendOut,
    netDividend: dividendIn - dividendOut,
    totalDividend: dividendIn + dividendOut,
  };
}

export function getIngredientStockValue(
  ing: Pick<Ingredient, 'stock' | 'costPerUnit'>
): number {
  const stock = Math.max(0, Number(ing.stock) || 0);
  const cost = Math.max(0, Number(ing.costPerUnit) || 0);
  return Math.round(stock * cost);
}

export function computeIngredientMetrics(ingredients: Ingredient[]) {
  const safeIngredients = Array.isArray(ingredients) ? ingredients : [];
  const totalValue = safeIngredients.reduce((acc, ing) => acc + getIngredientStockValue(ing), 0);
  const lowStockCount = safeIngredients.filter(
    (ing) => (Number(ing.stock) || 0) <= (Number(ing.minStock) || 0)
  ).length;
  const outOfStockCount = safeIngredients.filter((ing) => (Number(ing.stock) || 0) <= 0).length;
  return {
    totalValue,
    totalItems: safeIngredients.length,
    lowStockCount,
    outOfStockCount,
  };
}

export function computeDashboardMetrics(state: AppState) {
  const cashIn = state.cashflow
    .filter((c) => c.type === 'masuk')
    .reduce((sum, c) => sum + Number(c.amount), 0);
  const cashOut = state.cashflow
    .filter((c) => c.type === 'keluar')
    .reduce((sum, c) => sum + Number(c.amount), 0);
  const profitLoss = computeProfitLossMetrics(state.cashflow);
  const unpaidPOs = state.preorders.filter(
    (p) => p.status !== 'Dibatalkan' && Number(p.total) - Number(p.paidAmount) > 0
  );
  const totalReceivable = unpaidPOs.reduce(
    (sum, p) => sum + (Number(p.total) - Number(p.paidAmount)),
    0
  );
  const totalAssetValue = (state.assets || []).reduce(
    (sum, a) => sum + Number(a.price) * Number(a.qty),
    0
  );
  const ingredientMetrics = computeIngredientMetrics(state.ingredients || []);
  const lowStockIngredients = state.ingredients.filter(
    (i) => Number(i.stock) <= Number(i.minStock)
  );

  return {
    cashIn,
    cashOut,
    netCash: cashIn - cashOut,
    profitLoss,
    unpaidPOCount: unpaidPOs.length,
    totalReceivable,
    totalAssetValue,
    totalIngredientValue: ingredientMetrics.totalValue,
    lowStockIngredients,
  };
}

export function computeAssetMetrics(assets: Asset[]) {
  const totalValue = assets.reduce((acc, a) => acc + Number(a.price) * Number(a.qty), 0);
  const totalUnits = assets.reduce((acc, a) => acc + Number(a.qty), 0);
  const goodUnits = assets
    .filter((a) => a.condition === 'Baik')
    .reduce((acc, a) => acc + Number(a.qty), 0);
  const issueUnits = assets
    .filter((a) => a.condition !== 'Baik')
    .reduce((acc, a) => acc + Number(a.qty), 0);
  return { totalValue, totalUnits, itemTypes: assets.length, goodUnits, issueUnits };
}

export type GopayComparePeriod = 'all' | 'today' | '7d' | 'month' | 'custom';

export interface GopayTransactionItem {
  id: string;
  date: string;
  source: 'Kasir (POS)' | 'Pre-Order (PO)' | 'Pengeluaran GoPay' | 'Arus Kas Manual';
  label: string;
  amount: number;
}

export interface GopayComparisonResult {
  systemTotal: number;
  posTotal: number;
  posCount: number;
  poTotal: number;
  poCount: number;
  expenseTotal: number;
  expenseCount: number;
  otherInTotal: number;
  otherInCount: number;
  manualNetTotal: number;
  manualCount: number;
  gopayInput: number | null;
  difference: number | null;
  absDifference: number | null;
  status: 'empty' | 'matched' | 'gopay_higher' | 'gopay_lower';
  transactions: GopayTransactionItem[];
}

function toLocalYMD(dateInput: string | Date): string {
  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  }
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isGopayOrQrisMethod(method?: string): boolean {
  const s = safeText(method, '').toLowerCase();
  return s.includes('qris') || s.includes('gopay');
}

export function isAutoGeneratedCashflowEntry(entry: CashflowEntry): boolean {
  const cat = safeText(entry.category, '').trim().toLowerCase();
  const note = safeText(entry.note, '').trim().toLowerCase();
  if (
    cat === 'penjualan pos' ||
    cat === 'dp pre-order' ||
    cat === 'pelunasan pre-order' ||
    cat === 'tambah bayar pre-order' ||
    cat === 'penyesuaian po' ||
    cat === 'koreksi pembayaran po' ||
    cat === 'refund po' ||
    cat === 'dp po' ||
    cat === 'pelunasan po' ||
    cat === 'pembayaran po'
  ) {
    return true;
  }
  return (
    note.startsWith('penjualan #') ||
    note.startsWith('dp pre-order #') ||
    note.startsWith('lunas pre-order #') ||
    note.startsWith('pelunasan #') ||
    note.startsWith('pelunasan gabungan ') ||
    note.startsWith('cicilan #') ||
    note.startsWith('bayar po #') ||
    note.startsWith('kurangi bayar po #') ||
    note.startsWith('penyesuaian edit po #')
  );
}

export function getCashflowDateInputValue(dateStr: string): string {
  return toLocalYMD(dateStr);
}

export function resolveEditedCashflowDate(originalDate: string, inputYmd: string): string {
  const cleanYmd = safeText(inputYmd, '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanYmd)) {
    return originalDate || new Date().toISOString();
  }
  const origYmd = toLocalYMD(originalDate);
  if (origYmd === cleanYmd && originalDate) {
    return originalDate;
  }
  const [yyyy, mm, dd] = cleanYmd.split('-').map(Number);
  const origParsed = originalDate ? new Date(originalDate) : null;
  const hasValidOrigTime = origParsed !== null && !Number.isNaN(origParsed.getTime());
  const hh = hasValidOrigTime ? origParsed.getHours() : 12;
  const min = hasValidOrigTime ? origParsed.getMinutes() : 0;
  const sec = hasValidOrigTime ? origParsed.getSeconds() : 0;
  return new Date(yyyy, mm - 1, dd, hh, min, sec).toISOString();
}

export interface CashflowMutationPayload {
  id?: string;
  type: CashflowEntry['type'];
  category: string;
  amount: number;
  note: string;
  date?: string;
  receiptPhotoId?: string;
}

export function createCashflowEntry(
  cashflow: CashflowEntry[],
  payload: CashflowMutationPayload
):
  | { ok: true; cashflow: CashflowEntry[]; entry: CashflowEntry }
  | { ok: false; error: string } {
  const safeList = Array.isArray(cashflow) ? cashflow : [];
  const category = safeText(payload.category, '').trim();
  if (!category) {
    return { ok: false, error: 'Kategori mutasi kas wajib diisi.' };
  }
  const rawAmount = Number(payload.amount);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    return { ok: false, error: 'Nominal mutasi kas harus lebih dari 0.' };
  }
  const amount = Math.round(rawAmount);
  const type: CashflowEntry['type'] = payload.type === 'masuk' ? 'masuk' : 'keluar';
  const note = safeText(payload.note, '').trim();
  const cleanDateInput = safeText(payload.date, '').trim();
  let dateIso = new Date().toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDateInput)) {
    const now = new Date();
    const [yyyy, mm, dd] = cleanDateInput.split('-').map(Number);
    dateIso = new Date(yyyy, mm - 1, dd, now.getHours(), now.getMinutes(), now.getSeconds()).toISOString();
  } else if (cleanDateInput) {
    dateIso = cleanDateInput;
  }

  const cleanPhotoId = safeText(payload.receiptPhotoId, '').trim();
  const entry: CashflowEntry = {
    id: safeText(payload.id, '').trim() || `CF-${Date.now().toString().slice(-6)}`,
    date: dateIso,
    type,
    category,
    note,
    amount,
    ...(cleanPhotoId ? { receiptPhotoId: cleanPhotoId } : {}),
  };

  return {
    ok: true,
    cashflow: [entry, ...safeList],
    entry,
  };
}

export function updateCashflowEntry(
  cashflow: CashflowEntry[],
  payload: CashflowMutationPayload & { id: string }
):
  | { ok: true; cashflow: CashflowEntry[]; entry: CashflowEntry }
  | { ok: false; error: string } {
  const safeList = Array.isArray(cashflow) ? cashflow : [];
  const targetId = safeText(payload.id, '').trim();
  if (!targetId) {
    return { ok: false, error: 'ID mutasi kas tidak valid.' };
  }
  const existing = safeList.find((c) => c && c.id === targetId);
  if (!existing) {
    return { ok: false, error: 'Mutasi kas tidak ditemukan.' };
  }
  const category = safeText(payload.category, '').trim();
  if (!category) {
    return { ok: false, error: 'Kategori mutasi kas wajib diisi.' };
  }
  const rawAmount = Number(payload.amount);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    return { ok: false, error: 'Nominal mutasi kas harus lebih dari 0.' };
  }

  const nextPhotoId =
    payload.receiptPhotoId !== undefined
      ? safeText(payload.receiptPhotoId, '').trim()
      : existing.receiptPhotoId;

  const updated: CashflowEntry = {
    ...existing,
    type: payload.type === 'masuk' ? 'masuk' : 'keluar',
    category,
    amount: Math.round(rawAmount),
    note: safeText(payload.note, '').trim(),
    date: payload.date
      ? resolveEditedCashflowDate(existing.date, payload.date)
      : existing.date,
    ...(nextPhotoId ? { receiptPhotoId: nextPhotoId } : { receiptPhotoId: undefined }),
  };

  return {
    ok: true,
    cashflow: safeList.map((c) => (c.id === targetId ? updated : c)),
    entry: updated,
  };
}

export function deleteCashflowEntry(
  cashflow: CashflowEntry[],
  id: string
):
  | { ok: true; cashflow: CashflowEntry[]; removed: CashflowEntry }
  | { ok: false; error: string } {
  const safeList = Array.isArray(cashflow) ? cashflow : [];
  const targetId = safeText(id, '').trim();
  const removed = safeList.find((c) => c && c.id === targetId);
  if (!removed) {
    return { ok: false, error: 'Mutasi kas tidak ditemukan.' };
  }
  return {
    ok: true,
    cashflow: safeList.filter((c) => c.id !== targetId),
    removed,
  };
}

function matchesGopayPeriod(
  dateStr: string,
  period: GopayComparePeriod,
  customStart: string,
  customEnd: string,
  refYmd: string,
  sevenDaysAgoYmd: string
): boolean {
  if (period === 'all') return true;
  const ymd = toLocalYMD(dateStr);
  if (!ymd) return false;
  if (period === 'today') return ymd === refYmd;
  if (period === 'month') return ymd.slice(0, 7) === refYmd.slice(0, 7);
  if (period === '7d') return ymd >= sevenDaysAgoYmd && ymd <= refYmd;
  if (period === 'custom') {
    if (customStart && ymd < customStart) return false;
    if (customEnd && ymd > customEnd) return false;
    return true;
  }
  return true;
}

export function computeGopayComparison(params: {
  sales: Sale[];
  preorders: PreOrder[];
  cashflow: CashflowEntry[];
  gopayInput: number | null;
  period?: GopayComparePeriod;
  customStart?: string;
  customEnd?: string;
  referenceDate?: Date;
}): GopayComparisonResult {
  const period = params.period || 'all';
  const customStart = safeText(params.customStart, '').trim();
  const customEnd = safeText(params.customEnd, '').trim();
  const ref = params.referenceDate || new Date();
  const refYmd = toLocalYMD(ref);
  const sevenAgo = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - 6);
  const sevenDaysAgoYmd = toLocalYMD(sevenAgo);

  const transactions: GopayTransactionItem[] = [];
  let posTotal = 0;
  let posCount = 0;
  let poTotal = 0;
  let poCount = 0;
  let expenseTotal = 0;
  let expenseCount = 0;
  let otherInTotal = 0;
  let otherInCount = 0;

  // Single-kas GoPay mode: all POS & PO inflows route through QRIS into GoPay,
  // and all cashflow outflows (Belanja Bahan Baku, Aset, Operasional, MDR, Dividen) deduct from GoPay.
  for (const sale of Array.isArray(params.sales) ? params.sales : []) {
    if (!sale || typeof sale !== 'object') continue;
    if (!matchesGopayPeriod(sale.date, period, customStart, customEnd, refYmd, sevenDaysAgoYmd)) {
      continue;
    }
    const amt = Math.round(Number(sale.total) || 0);
    const payLabel = safeText(sale.payment, 'QRIS') || 'QRIS';
    posTotal += amt;
    posCount += 1;
    transactions.push({
      id: `POS-${sale.id}`,
      date: sale.date,
      source: 'Kasir (POS)',
      label: `#${sale.id} · ${safeText(sale.customer, 'Umum')} (${payLabel})`,
      amount: amt,
    });
  }

  for (const po of Array.isArray(params.preorders) ? params.preorders : []) {
    if (!po || typeof po !== 'object' || po.status === 'Dibatalkan') continue;
    const payments = normalizePOPayments(po.payments, safeText(po.orderDate, ''));
    payments.forEach((pay, idx) => {
      const payDate = safeText(pay.date, po.orderDate);
      if (!matchesGopayPeriod(payDate, period, customStart, customEnd, refYmd, sevenDaysAgoYmd)) {
        return;
      }
      const amt = Math.round(Number(pay.amount) || 0);
      poTotal += amt;
      poCount += 1;
      transactions.push({
        id: `PO-${po.id}-${idx}`,
        date: payDate,
        source: 'Pre-Order (PO)',
        label: `#${po.id} · ${safeText(po.customer, 'Pelanggan')} (${pay.type || 'Bayar'} - ${pay.method || 'QRIS'})`,
        amount: amt,
      });
    });
  }

  for (const cf of Array.isArray(params.cashflow) ? params.cashflow : []) {
    if (!cf || typeof cf !== 'object') continue;
    if (isAutoGeneratedCashflowEntry(cf)) continue;
    if (!matchesGopayPeriod(cf.date, period, customStart, customEnd, refYmd, sevenDaysAgoYmd)) {
      continue;
    }
    const rawAmt = Math.round(Number(cf.amount) || 0);
    const isOut = cf.type === 'keluar';
    const signedAmt = isOut ? -rawAmt : rawAmt;
    if (isOut) {
      expenseTotal += rawAmt;
      expenseCount += 1;
    } else {
      otherInTotal += rawAmt;
      otherInCount += 1;
    }
    transactions.push({
      id: `CF-${cf.id}`,
      date: cf.date,
      source: isOut ? 'Pengeluaran GoPay' : 'Arus Kas Manual',
      label: `${safeText(cf.category, 'Mutasi')}${cf.note ? ` · ${cf.note}` : ''}`,
      amount: signedAmt,
    });
  }

  transactions.sort(
    (a, b) =>
      (toLocalYMD(b.date) || b.date).localeCompare(toLocalYMD(a.date) || a.date) ||
      b.date.localeCompare(a.date)
  );

  const manualNetTotal = otherInTotal - expenseTotal;
  const manualCount = otherInCount + expenseCount;
  const systemTotal = posTotal + poTotal + manualNetTotal;
  const gopayInput =
    typeof params.gopayInput === 'number' && Number.isFinite(params.gopayInput) && params.gopayInput >= 0
      ? Math.round(params.gopayInput)
      : null;

  if (gopayInput === null) {
    return {
      systemTotal,
      posTotal,
      posCount,
      poTotal,
      poCount,
      expenseTotal,
      expenseCount,
      otherInTotal,
      otherInCount,
      manualNetTotal,
      manualCount,
      gopayInput: null,
      difference: null,
      absDifference: null,
      status: 'empty',
      transactions,
    };
  }

  const difference = gopayInput - systemTotal;
  const status =
    difference === 0 ? 'matched' : difference > 0 ? 'gopay_higher' : 'gopay_lower';

  return {
    systemTotal,
    posTotal,
    posCount,
    poTotal,
    poCount,
    expenseTotal,
    expenseCount,
    otherInTotal,
    otherInCount,
    manualNetTotal,
    manualCount,
    gopayInput,
    difference,
    absDifference: Math.abs(difference),
    status,
    transactions,
  };
}

export interface CashflowSystemDiscrepancyItem {
  id: string;
  label: string;
  amount: number;
  detail: string;
}

export interface CashflowSystemReconciliation {
  cashflowIn: number;
  cashflowOut: number;
  cashflowNet: number;
  systemTotal: number;
  difference: number;
  posAndPoSystemTotal: number;
  cashflowAutoNetTotal: number;
  missingInCashflowCount: number;
  missingInCashflowTotal: number;
  missingOrders: CashflowSystemDiscrepancyItem[];
  cancelledPOWithCashflowCount: number;
  cancelledPOWithCashflowTotal: number;
  cancelledPOItems: CashflowSystemDiscrepancyItem[];
  suspectedDuplicateManualCount: number;
  suspectedDuplicateManualTotal: number;
  suspectedDuplicateItems: CashflowSystemDiscrepancyItem[];
  amountMismatchCount: number;
  amountMismatchTotal: number;
  amountMismatchItems: CashflowSystemDiscrepancyItem[];
}

function extractOrderRefsFromNote(note: string): string[] {
  const clean = safeText(note, '');
  const out = new Set<string>();
  const hashMatches = clean.match(/#([A-Za-z0-9_-]+)/g) || [];
  for (const m of hashMatches) {
    out.add(m.slice(1).toLowerCase());
  }
  const bareMatches = clean.match(/\b((?:PO|INV)-[A-Za-z0-9_-]+)\b/gi) || [];
  for (const m of bareMatches) {
    out.add(m.toLowerCase());
  }
  return Array.from(out);
}

export function analyzeCashflowVsGopaySystem(params: {
  sales: Sale[];
  preorders: PreOrder[];
  cashflow: CashflowEntry[];
}): CashflowSystemReconciliation {
  const safeSales = Array.isArray(params.sales) ? params.sales : [];
  const safePreorders = Array.isArray(params.preorders) ? params.preorders : [];
  const safeCashflow = Array.isArray(params.cashflow) ? params.cashflow : [];

  let cashflowIn = 0;
  let cashflowOut = 0;
  let autoInTotal = 0;
  let autoOutTotal = 0;

  const autoEntriesByRef = new Map<string, { net: number; isMultiRef: boolean }>();
  const manualInEntries: CashflowEntry[] = [];

  for (const cf of safeCashflow) {
    if (!cf || typeof cf !== 'object') continue;
    const amt = Math.round(Number(cf.amount) || 0);
    const isOut = cf.type === 'keluar';
    if (isOut) {
      cashflowOut += amt;
    } else {
      cashflowIn += amt;
    }

    if (isAutoGeneratedCashflowEntry(cf)) {
      if (isOut) {
        autoOutTotal += amt;
      } else {
        autoInTotal += amt;
      }
      const signed = isOut ? -amt : amt;
      const refs = extractOrderRefsFromNote(cf.note);
      for (const ref of refs) {
        const prev = autoEntriesByRef.get(ref) || { net: 0, isMultiRef: false };
        autoEntriesByRef.set(ref, {
          net: prev.net + signed,
          isMultiRef: prev.isMultiRef || refs.length > 1,
        });
      }
    } else if (!isOut) {
      manualInEntries.push(cf);
    }
  }

  const cashflowNet = cashflowIn - cashflowOut;
  const comparison = computeGopayComparison({
    sales: safeSales,
    preorders: safePreorders,
    cashflow: safeCashflow,
    gopayInput: null,
    period: 'all',
  });
  const systemTotal = comparison.systemTotal;
  const difference = systemTotal - cashflowNet;
  const posAndPoSystemTotal = comparison.posTotal + comparison.poTotal;
  const cashflowAutoNetTotal = autoInTotal - autoOutTotal;

  const missingOrders: CashflowSystemDiscrepancyItem[] = [];
  const amountMismatchItems: CashflowSystemDiscrepancyItem[] = [];
  const cancelledPOItems: CashflowSystemDiscrepancyItem[] = [];
  const suspectedDuplicateItems: CashflowSystemDiscrepancyItem[] = [];

  const knownOrderIds = new Set<string>();

  for (const sale of safeSales) {
    if (!sale || typeof sale !== 'object') continue;
    const saleId = safeText(sale.id, '').trim();
    const saleKey = saleId.toLowerCase();
    if (saleKey) knownOrderIds.add(saleKey);
    const saleTotal = Math.round(Number(sale.total) || 0);
    if (saleTotal <= 0) continue;

    const matched = saleKey ? autoEntriesByRef.get(saleKey) : undefined;
    if (!matched) {
      missingOrders.push({
        id: `MISS-POS-${saleId}`,
        label: `#${saleId} · ${safeText(sale.customer, 'Pelanggan Umum')}`,
        amount: saleTotal,
        detail: 'Transaksi POS belum tercatat / dihapus di Arus Kas',
      });
    } else if (!matched.isMultiRef && matched.net !== saleTotal) {
      amountMismatchItems.push({
        id: `DIFF-POS-${saleId}`,
        label: `#${saleId} · ${safeText(sale.customer, 'Pelanggan Umum')}`,
        amount: saleTotal - matched.net,
        detail: `POS Rp ${saleTotal.toLocaleString('id-ID')} vs Arus Kas Rp ${matched.net.toLocaleString('id-ID')}`,
      });
    }
  }

  for (const po of safePreorders) {
    if (!po || typeof po !== 'object') continue;
    const poId = safeText(po.id, '').trim();
    const poKey = poId.toLowerCase();
    if (poKey) knownOrderIds.add(poKey);

    const payments = normalizePOPayments(po.payments, safeText(po.orderDate, ''));
    const poPayTotal = payments.reduce((sum, p) => sum + Math.round(Number(p.amount) || 0), 0);

    const matched = poKey ? autoEntriesByRef.get(poKey) : undefined;
    if (po.status === 'Dibatalkan') {
      if (matched && matched.net !== 0) {
        cancelledPOItems.push({
          id: `CANCEL-PO-${poId}`,
          label: `#${poId} · ${safeText(po.customer, 'Pelanggan')}`,
          amount: matched.net,
          detail: 'PO berstatus Dibatalkan, tetapi mutasi pembayaran masih ada di Arus Kas',
        });
      }
      continue;
    }

    if (poPayTotal <= 0) continue;
    if (!matched) {
      missingOrders.push({
        id: `MISS-PO-${poId}`,
        label: `#${poId} · ${safeText(po.customer, 'Pelanggan')}`,
        amount: poPayTotal,
        detail: `${payments.length} pembayaran PO belum tercatat / dihapus di Arus Kas`,
      });
    } else if (!matched.isMultiRef && matched.net !== poPayTotal) {
      amountMismatchItems.push({
        id: `DIFF-PO-${poId}`,
        label: `#${poId} · ${safeText(po.customer, 'Pelanggan')}`,
        amount: poPayTotal - matched.net,
        detail: `PO Rp ${poPayTotal.toLocaleString('id-ID')} vs Arus Kas Rp ${matched.net.toLocaleString('id-ID')}`,
      });
    }
  }

  for (const cf of manualInEntries) {
    const amt = Math.round(Number(cf.amount) || 0);
    if (amt <= 0) continue;
    const catLower = safeText(cf.category, '').trim().toLowerCase();
    const noteLower = safeText(cf.note, '').trim().toLowerCase();
    const refs = extractOrderRefsFromNote(cf.note);
    const hasKnownRef = refs.some((r) => knownOrderIds.has(r));
    const looksLikePOSorPO =
      hasKnownRef ||
      /#(po|inv)-/i.test(noteLower) ||
      /\b(pre[\s-]*order|pelunasan|dp\s+po|bayar\s+po)\b/i.test(catLower) ||
      /\b(pre[\s-]*order|pelunasan|dp\s+po|bayar\s+po)\b/i.test(noteLower);
    if (looksLikePOSorPO) {
      suspectedDuplicateItems.push({
        id: `DUP-CF-${cf.id}`,
        label: `${safeText(cf.category, 'Pemasukan')}${cf.note ? ` · ${cf.note}` : ''}`,
        amount: amt,
        detail:
          'Masuk sebagai Pemasukan Lain di Arus Kas meski merujuk transaksi POS/PO (berpotensi terhitung ganda)',
      });
    }
  }

  return {
    cashflowIn,
    cashflowOut,
    cashflowNet,
    systemTotal,
    difference,
    posAndPoSystemTotal,
    cashflowAutoNetTotal,
    missingInCashflowCount: missingOrders.length,
    missingInCashflowTotal: missingOrders.reduce((s, item) => s + item.amount, 0),
    missingOrders,
    cancelledPOWithCashflowCount: cancelledPOItems.length,
    cancelledPOWithCashflowTotal: cancelledPOItems.reduce((s, item) => s + item.amount, 0),
    cancelledPOItems,
    suspectedDuplicateManualCount: suspectedDuplicateItems.length,
    suspectedDuplicateManualTotal: suspectedDuplicateItems.reduce((s, item) => s + item.amount, 0),
    suspectedDuplicateItems,
    amountMismatchCount: amountMismatchItems.length,
    amountMismatchTotal: amountMismatchItems.reduce((s, item) => s + item.amount, 0),
    amountMismatchItems,
  };
}

export function getAllocatedProductionsByPO(
  preorders: PreOrder[],
  productions: ProductionBatch[]
): Record<string, Record<string, number>> {
  const result: Record<string, Record<string, number>> = {};
  const orderedByPO: Record<string, Record<string, number>> = {};
  const safePreorders = Array.isArray(preorders) ? preorders : [];
  const safeProductions = Array.isArray(productions) ? productions : [];

  for (const po of safePreorders) {
    if (!po || typeof po !== 'object') continue;
    const poKey = safeText(po.id, '');
    if (!poKey) continue;
    result[poKey] = {};
    orderedByPO[poKey] = {};
    for (const item of sanitizeOrderItems(po.items)) {
      if (!item.id) continue;
      orderedByPO[poKey][item.id] = (orderedByPO[poKey][item.id] || 0) + Number(item.qty);
    }
  }

  // First allocate single-PO batches directly
  const multiBatches: ProductionBatch[] = [];
  for (const batch of safeProductions) {
    if (!batch || typeof batch !== 'object') continue;
    const productKey = safeText(batch.productId, '');
    if (!productKey) continue;
    const ids = parsePOIds(batch.poId);
    if (ids.length === 0) continue;
    if (ids.length === 1) {
      const targetId = ids[0];
      if (!result[targetId]) result[targetId] = {};
      result[targetId][productKey] =
        (result[targetId][productKey] || 0) + (Number(batch.qty) || 0);
    } else {
      multiBatches.push(batch);
    }
  }

  // Then allocate multi-PO batches across remaining needs of linked POs (oldest first)
  for (const batch of [...multiBatches].reverse()) {
    const productKey = safeText(batch.productId, '');
    if (!productKey) continue;
    const ids = parsePOIds(batch.poId);
    let remaining = Number(batch.qty) || 0;

    const matchingIds = ids.filter((id) => (orderedByPO[id]?.[productKey] || 0) > 0);
    const targets = matchingIds.length > 0 ? matchingIds : ids;

    for (const id of targets) {
      if (remaining <= 0) break;
      if (!result[id]) result[id] = {};
      const ordered = orderedByPO[id]?.[productKey] || 0;
      const current = result[id][productKey] || 0;
      const need = Math.max(0, ordered - current);
      if (need > 0) {
        const give = Math.min(remaining, need);
        result[id][productKey] = current + give;
        remaining -= give;
      }
    }

    // Put any extra overproduction onto the first linked target
    if (remaining > 0 && targets.length > 0) {
      const firstId = targets[0];
      if (!result[firstId]) result[firstId] = {};
      result[firstId][productKey] = (result[firstId][productKey] || 0) + remaining;
    }
  }

  return result;
}

export function getPOProductionProgress(
  po: PreOrder,
  productions: ProductionBatch[],
  allPreorders?: PreOrder[]
) {
  if (!po || typeof po !== 'object') {
    return {
      producedByProduct: {},
      orderedByProduct: {},
      totalOrderedPcs: 0,
      totalProducedPcs: 0,
      remainPcs: 0,
      allDone: false,
    };
  }
  const poKey = safeText(po.id, '');
  const poItems = sanitizeOrderItems(po.items);
  const allocated = getAllocatedProductionsByPO(
    Array.isArray(allPreorders) ? allPreorders : [po],
    productions
  );
  const producedByProduct: Record<string, number> = (poKey && allocated[poKey]) || {};
  const orderedByProduct: Record<string, number> = {};
  for (const it of poItems) {
    const key = it.id || `name:${it.name.toLowerCase()}`;
    orderedByProduct[key] = (orderedByProduct[key] || 0) + Number(it.qty);
  }
  const entries = Object.entries(orderedByProduct);
  const totalOrderedPcs = entries.reduce((sum, [, qty]) => sum + qty, 0);
  const totalProducedPcs = entries.reduce(
    (sum, [key, qty]) => sum + Math.min(qty, producedByProduct[key] || 0),
    0
  );
  const remainPcs = Math.max(0, totalOrderedPcs - totalProducedPcs);
  const allDone =
    entries.length > 0 &&
    entries.every(([key, qty]) => (producedByProduct[key] || 0) >= qty);
  return {
    producedByProduct,
    orderedByProduct,
    totalOrderedPcs,
    totalProducedPcs,
    remainPcs,
    allDone,
  };
}

export interface MultiPOProductNeed {
  productId: string;
  name: string;
  currentStock: number;
  totalOrdered: number;
  totalProduced: number;
  remainQty: number;
  poBreakdown: Array<{
    poId: string;
    customer: string;
    dueDate: string;
    orderedQty: number;
    remainQty: number;
  }>;
}

export function aggregateMultiplePOItems(
  selectedPOs: PreOrder[],
  productions: ProductionBatch[],
  products: Product[],
  allPreorders?: PreOrder[]
): {
  items: MultiPOProductNeed[];
  totalOrderedPcs: number;
  totalProducedPcs: number;
  totalRemainPcs: number;
  readyPOIds: string[];
} {
  const safeSelected = Array.isArray(selectedPOs) ? selectedPOs.filter((p) => p && typeof p === 'object') : [];
  const safeProducts = Array.isArray(products) ? products.filter((p) => p && typeof p === 'object') : [];
  const pool =
    Array.isArray(allPreorders) && allPreorders.length > 0 ? allPreorders : safeSelected;
  const allocated = getAllocatedProductionsByPO(pool, productions);
  const byProduct = new Map<string, MultiPOProductNeed>();
  const readyPOIds: string[] = [];

  for (const po of safeSelected) {
    const poId = safeText(po.id, '');
    const poItems = sanitizeOrderItems(po.items);
    const poProducedMap = (poId && allocated[poId]) || {};

    // Sum per-product quantities inside this PO (handles split-packaging lines cleanly)
    const poItemMap = new Map<string, { name: string; qty: number }>();
    for (const it of poItems) {
      if (!it.id) continue;
      const prev = poItemMap.get(it.id);
      if (prev) {
        prev.qty += Number(it.qty);
      } else {
        poItemMap.set(it.id, { name: it.name, qty: Number(it.qty) });
      }
    }

    const poEntries = Array.from(poItemMap.entries());
    const poAllDone =
      poEntries.length > 0 &&
      poEntries.every(([pid, line]) => (poProducedMap[pid] || 0) >= line.qty);
    if (poAllDone && po.status !== 'Siap Diambil' && poId) {
      readyPOIds.push(poId);
    }

    for (const [productId, line] of poEntries) {
      const prodObj = safeProducts.find((p) => p.id === productId);
      const poDone = poProducedMap[productId] || 0;
      const poRemain = Math.max(0, line.qty - poDone);

      let entry = byProduct.get(productId);
      if (!entry) {
        entry = {
          productId,
          name: safeText(prodObj?.name, line.name) || line.name,
          currentStock: Number(prodObj?.stock || 0),
          totalOrdered: 0,
          totalProduced: 0,
          remainQty: 0,
          poBreakdown: [],
        };
        byProduct.set(productId, entry);
      }

      entry.totalOrdered += line.qty;
      entry.totalProduced += Math.min(line.qty, poDone);
      entry.remainQty += poRemain;
      entry.poBreakdown.push({
        poId,
        customer: safeText(po.customer, 'Pelanggan') || 'Pelanggan',
        dueDate: safeText(po.dueDate, '-') || '-',
        orderedQty: line.qty,
        remainQty: poRemain,
      });
    }
  }

  const items = Array.from(byProduct.values()).sort(
    (a, b) => b.remainQty - a.remainQty || b.totalOrdered - a.totalOrdered
  );

  const totalOrderedPcs = items.reduce((s, it) => s + it.totalOrdered, 0);
  const totalProducedPcs = items.reduce((s, it) => s + it.totalProduced, 0);
  const totalRemainPcs = items.reduce((s, it) => s + it.remainQty, 0);

  return {
    items,
    totalOrderedPcs,
    totalProducedPcs,
    totalRemainPcs,
    readyPOIds,
  };
}

export interface POItemBreakdown {
  poId: string;
  customer: string;
  qty: number;
}

export interface POAggregatedItemSummary {
  key: string;
  productId: string;
  name: string;
  totalQty: number;
  poCount: number;
  totalRevenue: number;
  breakdown: POItemBreakdown[];
}

export interface POItemsAggregateResult {
  poCount: number;
  totalPcs: number;
  variantCount: number;
  items: POAggregatedItemSummary[];
}

export function summarizePOItemQuantities(
  preorders: PreOrder[],
  options?: { excludeCancelled?: boolean }
): POItemsAggregateResult {
  const safePreorders = Array.isArray(preorders)
    ? preorders.filter((p): p is PreOrder => Boolean(p && typeof p === 'object'))
    : [];
  const excludeCancelled = options?.excludeCancelled !== false;

  const itemMap = new Map<string, POAggregatedItemSummary>();
  let poCount = 0;

  for (const po of safePreorders) {
    const status = safeText(po.status, 'Menunggu') || 'Menunggu';
    if (excludeCancelled && status === 'Dibatalkan') continue;

    poCount += 1;
    const poId = safeText(po.id, '').trim() || `PO-${poCount}`;
    const customer = safeText(po.customer, 'Pelanggan').trim() || 'Pelanggan';
    const poItems = sanitizeOrderItems(po.items);

    const perPoMap = new Map<string, { productId: string; name: string; qty: number; revenue: number }>();
    for (const it of poItems) {
      const qty = Number(it.qty) || 0;
      if (qty <= 0) continue;
      const productId = safeText(it.id, '').trim();
      const name = safeText(it.name, 'Produk').trim() || 'Produk';
      const key = productId || `name:${name.toLowerCase()}`;
      const revenue = Math.round((Number(it.price) || 0) * qty);

      const prev = perPoMap.get(key);
      if (prev) {
        prev.qty += qty;
        prev.revenue += revenue;
      } else {
        perPoMap.set(key, { productId, name, qty, revenue });
      }
    }

    for (const [key, line] of perPoMap.entries()) {
      let entry = itemMap.get(key);
      if (!entry) {
        entry = {
          key,
          productId: line.productId,
          name: line.name,
          totalQty: 0,
          poCount: 0,
          totalRevenue: 0,
          breakdown: [],
        };
        itemMap.set(key, entry);
      }
      entry.totalQty += line.qty;
      entry.totalRevenue += line.revenue;
      entry.poCount += 1;
      entry.breakdown.push({
        poId,
        customer,
        qty: line.qty,
      });
    }
  }

  const items = Array.from(itemMap.values()).sort(
    (a, b) => b.totalQty - a.totalQty || a.name.localeCompare(b.name, 'id')
  );
  const totalPcs = items.reduce((sum, it) => sum + it.totalQty, 0);

  return {
    poCount,
    totalPcs,
    variantCount: items.length,
    items,
  };
}

export function buildPOItemsRecapText(
  summary: POItemsAggregateResult,
  title = 'Rekap Jumlah Item Pre-Order'
): string {
  const cleanTitle = safeText(title, 'Rekap Jumlah Item Pre-Order').trim();
  if (!summary || summary.items.length === 0) {
    return `${cleanTitle}\nBelum ada item Pre-Order.`;
  }

  const lines: string[] = [];
  lines.push(`*${cleanTitle}* (${summary.poCount} PO · Total ${summary.totalPcs} pcs)`);
  for (const item of summary.items) {
    const breakdownText = item.breakdown.map((b) => `${b.customer} x${b.qty}`).join(', ');
    lines.push(`- ${item.name}: *${item.totalQty} pcs*${breakdownText ? ` (${breakdownText})` : ''}`);
  }
  return lines.join('\n');
}

export interface POProductionGroupSummary {
  groupName: string;
  poIds: string[];
  poCount: number;
  totalPcs: number;
  remainPcs: number;
  preorders: PreOrder[];
}

export function assignPOProductionGroup(
  preorders: PreOrder[],
  poIds: string[],
  groupName: string
): PreOrder[] {
  const safePreorders = Array.isArray(preorders) ? preorders : [];
  const targetSet = new Set(
    (Array.isArray(poIds) ? poIds : []).map((id) => safeText(id, '').trim()).filter(Boolean)
  );
  if (targetSet.size === 0) return safePreorders;
  const cleanGroup = normalizeProductionGroup(groupName);

  return safePreorders.map((po) => {
    if (!po || typeof po !== 'object' || !targetSet.has(po.id)) return po;
    const next = { ...po };
    if (cleanGroup) {
      next.productionGroup = cleanGroup;
    } else {
      delete next.productionGroup;
    }
    return next;
  });
}

export function extractProductionGroupNames(preorders: PreOrder[]): string[] {
  const safePreorders = Array.isArray(preorders) ? preorders : [];
  const seen = new Map<string, string>();
  for (const po of safePreorders) {
    if (!po || typeof po !== 'object') continue;
    const clean = normalizeProductionGroup(po.productionGroup);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, clean);
    }
  }
  return Array.from(seen.values());
}

export function summarizePOProductionGroups(
  preorders: PreOrder[],
  productions: ProductionBatch[],
  allPreorders?: PreOrder[]
): {
  groups: POProductionGroupSummary[];
  ungroupedPOs: PreOrder[];
} {
  const safePreorders = Array.isArray(preorders)
    ? preorders.filter((p): p is PreOrder => Boolean(p && typeof p === 'object'))
    : [];
  const pool =
    Array.isArray(allPreorders) && allPreorders.length > 0 ? allPreorders : safePreorders;
  const allocated = getAllocatedProductionsByPO(pool, productions);

  const byGroupKey = new Map<string, POProductionGroupSummary>();
  const ungroupedPOs: PreOrder[] = [];

  for (const po of safePreorders) {
    const status = safeText(po.status, 'Menunggu') || 'Menunggu';
    if (!['Menunggu', 'Diproses'].includes(status)) continue;

    const cleanGroup = normalizeProductionGroup(po.productionGroup);
    if (!cleanGroup) {
      ungroupedPOs.push(po);
      continue;
    }

    const items = sanitizeOrderItems(po.items);
    const poProduced = (po.id && allocated[po.id]) || {};
    const totalPcs = items.reduce((sum, it) => sum + Number(it.qty), 0);
    const remainPcs = items.reduce(
      (sum, it) => sum + Math.max(0, Number(it.qty) - (poProduced[it.id] || 0)),
      0
    );

    const key = cleanGroup.toLowerCase();
    let entry = byGroupKey.get(key);
    if (!entry) {
      entry = {
        groupName: cleanGroup,
        poIds: [],
        poCount: 0,
        totalPcs: 0,
        remainPcs: 0,
        preorders: [],
      };
      byGroupKey.set(key, entry);
    }
    entry.poIds.push(po.id);
    entry.poCount += 1;
    entry.totalPcs += totalPcs;
    entry.remainPcs += remainPcs;
    entry.preorders.push(po);
  }

  return {
    groups: Array.from(byGroupKey.values()),
    ungroupedPOs,
  };
}

export function formatKloterDateLabel(groupName: unknown): string {
  const ymd = parseDateFromKloter(groupName);
  if (!ymd) return '';
  const [yyyy, mm, dd] = ymd.split('-').map(Number);
  if (!yyyy || !mm || !dd) return '';
  const localDate = new Date(yyyy, mm - 1, dd);
  if (Number.isNaN(localDate.getTime())) return '';
  return localDate.toLocaleDateString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export interface CookingSchedulePOEntry {
  id: string;
  customer: string;
  phone: string;
  dueDate: string;
  status: string;
  totalPcs: number;
  producedPcs: number;
  remainPcs: number;
  itemsSummary: Array<{
    productId: string;
    name: string;
    orderedQty: number;
    remainQty: number;
  }>;
}

export interface CookingScheduleGroup {
  groupKey: string;
  groupName: string;
  label: string;
  scheduleDateYmd: string;
  scheduleDateLabel: string;
  isUngrouped: boolean;
  poCount: number;
  totalPcs: number;
  producedPcs: number;
  remainPcs: number;
  poIds: string[];
  pos: CookingSchedulePOEntry[];
  productTotals: Array<{
    productId: string;
    name: string;
    totalQty: number;
    remainQty: number;
  }>;
}

export interface CookingScheduleSummary {
  groups: CookingScheduleGroup[];
  totalGroups: number;
  totalPOs: number;
  totalPcs: number;
  totalRemainPcs: number;
}

export function summarizeCookingSchedule(
  preorders: PreOrder[],
  productions: ProductionBatch[]
): CookingScheduleSummary {
  const safePreorders = Array.isArray(preorders)
    ? preorders.filter((p): p is PreOrder => Boolean(p && typeof p === 'object'))
    : [];
  const safeProductions = Array.isArray(productions)
    ? productions.filter((b): b is ProductionBatch => Boolean(b && typeof b === 'object'))
    : [];

  const allocated = getAllocatedProductionsByPO(safePreorders, safeProductions);

  interface Bucket {
    groupKey: string;
    groupName: string;
    label: string;
    scheduleDateYmd: string;
    scheduleDateLabel: string;
    isUngrouped: boolean;
    poCount: number;
    totalPcs: number;
    producedPcs: number;
    remainPcs: number;
    poIds: string[];
    pos: CookingSchedulePOEntry[];
    productMap: Map<string, { productId: string; name: string; totalQty: number; remainQty: number }>;
  }

  const buckets = new Map<string, Bucket>();

  for (const po of safePreorders) {
    const status = safeText(po.status, 'Menunggu') || 'Menunggu';
    if (!['Menunggu', 'Diproses'].includes(status)) continue;

    const poId = safeText(po.id, '').trim();
    if (!poId) continue;

    const cleanGroup = normalizeProductionGroup(po.productionGroup);
    const isUngrouped = !cleanGroup;
    const groupKey = isUngrouped ? '__ungrouped__' : cleanGroup.toLowerCase();
    const label = isUngrouped ? 'Belum Masuk Kloter' : cleanGroup;
    const kloterYmd = parseDateFromKloter(cleanGroup);
    const dueDate = safeText(po.dueDate, '').trim();

    let bucket = buckets.get(groupKey);
    if (!bucket) {
      bucket = {
        groupKey,
        groupName: cleanGroup,
        label,
        scheduleDateYmd: kloterYmd || dueDate,
        scheduleDateLabel: kloterYmd ? formatKloterDateLabel(cleanGroup) : '',
        isUngrouped,
        poCount: 0,
        totalPcs: 0,
        producedPcs: 0,
        remainPcs: 0,
        poIds: [],
        pos: [],
        productMap: new Map(),
      };
      buckets.set(groupKey, bucket);
    } else if (!kloterYmd && dueDate && (!bucket.scheduleDateYmd || dueDate < bucket.scheduleDateYmd)) {
      bucket.scheduleDateYmd = dueDate;
    }

    const items = sanitizeOrderItems(po.items);
    const poProduced = allocated[poId] || {};
    const itemsSummary: CookingSchedulePOEntry['itemsSummary'] = [];
    let poTotalPcs = 0;
    let poProducedPcs = 0;
    let poRemainPcs = 0;

    const poProductMap = new Map<string, { productId: string; name: string; qty: number }>();
    for (const item of items) {
      const prodKey = item.id || item.name;
      const qty = Number(item.qty) || 0;
      const existing = poProductMap.get(prodKey);
      if (existing) {
        existing.qty += qty;
      } else {
        poProductMap.set(prodKey, {
          productId: item.id,
          name: item.name,
          qty,
        });
      }
    }

    for (const [prodKey, agg] of poProductMap.entries()) {
      const qty = agg.qty;
      const done = Math.min(qty, poProduced[agg.productId] || 0);
      const remain = Math.max(0, qty - done);
      poTotalPcs += qty;
      poProducedPcs += done;
      poRemainPcs += remain;

      itemsSummary.push({
        productId: agg.productId,
        name: agg.name,
        orderedQty: qty,
        remainQty: remain,
      });

      const existingProd = bucket.productMap.get(prodKey);
      if (existingProd) {
        existingProd.totalQty += qty;
        existingProd.remainQty += remain;
      } else {
        bucket.productMap.set(prodKey, {
          productId: agg.productId,
          name: agg.name,
          totalQty: qty,
          remainQty: remain,
        });
      }
    }

    bucket.poCount += 1;
    bucket.totalPcs += poTotalPcs;
    bucket.producedPcs += poProducedPcs;
    bucket.remainPcs += poRemainPcs;
    bucket.poIds.push(poId);
    bucket.pos.push({
      id: poId,
      customer: safeText(po.customer, 'Pelanggan') || 'Pelanggan',
      phone: safeText(po.phone, ''),
      dueDate: dueDate || '-',
      status,
      totalPcs: poTotalPcs,
      producedPcs: poProducedPcs,
      remainPcs: poRemainPcs,
      itemsSummary,
    });
  }

  const groups: CookingScheduleGroup[] = Array.from(buckets.values())
    .map((b) => ({
      groupKey: b.groupKey,
      groupName: b.groupName,
      label: b.label,
      scheduleDateYmd: b.scheduleDateYmd,
      scheduleDateLabel: b.scheduleDateLabel,
      isUngrouped: b.isUngrouped,
      poCount: b.poCount,
      totalPcs: b.totalPcs,
      producedPcs: b.producedPcs,
      remainPcs: b.remainPcs,
      poIds: b.poIds,
      pos: [...b.pos].sort((a, c) => a.dueDate.localeCompare(c.dueDate) || a.id.localeCompare(c.id)),
      productTotals: Array.from(b.productMap.values()).sort(
        (a, c) => c.remainQty - a.remainQty || c.totalQty - a.totalQty
      ),
    }))
    .sort((a, b) => {
      if (a.isUngrouped !== b.isUngrouped) return a.isUngrouped ? 1 : -1;
      if (a.scheduleDateYmd && b.scheduleDateYmd && a.scheduleDateYmd !== b.scheduleDateYmd) {
        return a.scheduleDateYmd.localeCompare(b.scheduleDateYmd);
      }
      if (a.scheduleDateYmd && !b.scheduleDateYmd) return -1;
      if (!a.scheduleDateYmd && b.scheduleDateYmd) return 1;
      return a.label.localeCompare(b.label);
    });

  return {
    groups,
    totalGroups: groups.length,
    totalPOs: groups.reduce((s, g) => s + g.poCount, 0),
    totalPcs: groups.reduce((s, g) => s + g.totalPcs, 0),
    totalRemainPcs: groups.reduce((s, g) => s + g.remainPcs, 0),
  };
}

const WA_ID_WEEKDAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const WA_ID_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function parseYmdDateParts(dateStr: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(safeText(dateStr, '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function formatLongIndonesianDate(dateStr: string): string {
  const parts = parseYmdDateParts(dateStr);
  if (!parts) return '';
  const dt = new Date(parts.year, parts.month - 1, parts.day);
  if (Number.isNaN(dt.getTime())) return '';
  const weekday = WA_ID_WEEKDAYS[dt.getDay()] || '';
  const month = WA_ID_MONTHS_SHORT[parts.month - 1] || '';
  return `${weekday}, ${parts.day} ${month} ${parts.year}`;
}

function formatDueDateSectionLabel(dueDate: string): string {
  const clean = safeText(dueDate, '').trim();
  if (!clean || clean === '-') return 'BELUM DIJADWALKAN';
  const parts = parseYmdDateParts(clean);
  if (!parts) return clean.toUpperCase();
  const month = (WA_ID_MONTHS_SHORT[parts.month - 1] || '').toUpperCase();
  return `${parts.day} ${month}`;
}

export function buildCookingScheduleWhatsAppMessage(params: {
  schedule: CookingScheduleSummary;
  brandName?: string;
  targetGroupKey?: string;
}): string {
  const storeName = safeText(params.brandName, 'Toko Kami').trim() || 'Toko Kami';
  const storeHeading = storeName.toUpperCase();
  const allGroups = Array.isArray(params.schedule?.groups) ? params.schedule.groups : [];
  const targetGroups = params.targetGroupKey
    ? allGroups.filter((g) => g.groupKey === params.targetGroupKey)
    : allGroups;

  if (targetGroups.length === 0) {
    return `*${storeHeading} — PRODUKSI & PO*\nTidak ada jadwal produksi PO aktif saat ini.`;
  }

  const DIVIDER = '━━━━━━━━━━━━━━━━━━';
  const lines: string[] = [];
  lines.push(`*${storeHeading} — PRODUKSI & PO*`);

  targetGroups.forEach((group, groupIdx) => {
    if (groupIdx > 0) {
      lines.push('');
      lines.push(DIVIDER);
      lines.push('');
    }

    const scheduleYmd = parseDateFromKloter(group.groupName) || group.scheduleDateYmd;
    const longDate = formatLongIndonesianDate(scheduleYmd);
    if (longDate) {
      lines.push(`📅 ${longDate} | Batch: ${group.label}`);
    } else {
      lines.push(`📅 Batch: ${group.label}`);
    }

    if (group.productTotals.length > 0) {
      lines.push('');
      lines.push(`*📦 REKAP TOTAL PRODUKSI (${group.totalPcs} pcs)*`);
      for (const prod of group.productTotals) {
        const qtyText =
          prod.remainQty === prod.totalQty
            ? `${prod.totalQty}`
            : `${prod.totalQty} (sisa ${prod.remainQty})`;
        lines.push(`• ${prod.name}: ${qtyText}`);
      }
    }

    if (group.pos.length > 0) {
      lines.push('');
      lines.push(DIVIDER);

      const dueDateMap = new Map<string, CookingSchedulePOEntry[]>();
      for (const po of group.pos) {
        const key = safeText(po.dueDate, '-').trim() || '-';
        const bucket = dueDateMap.get(key);
        if (bucket) {
          bucket.push(po);
        } else {
          dueDateMap.set(key, [po]);
        }
      }

      const sortedDueKeys = Array.from(dueDateMap.keys()).sort((a, b) => {
        const aMissing = !a || a === '-';
        const bMissing = !b || b === '-';
        if (aMissing !== bMissing) return aMissing ? 1 : -1;
        return a.localeCompare(b);
      });

      let poCounter = 0;
      for (const dueKey of sortedDueKeys) {
        const dueEntries = dueDateMap.get(dueKey) || [];
        lines.push(`*📅 KIRIM / AMBIL: ${formatDueDateSectionLabel(dueKey)}*`);
        for (const po of dueEntries) {
          poCounter += 1;
          const displayId = po.id.startsWith('#') ? po.id : `#${po.id}`;
          lines.push(`*${poCounter}. ${po.customer}* (${displayId})`);
          const itemsText = po.itemsSummary
            .map((it) => `${it.orderedQty} ${it.name}`)
            .join(' · ');
          if (itemsText) {
            lines.push(`   ↳ ${itemsText}`);
          }
          lines.push(`   _Status: ${po.status} (${po.producedPcs}/${po.totalPcs})_`);
          lines.push('');
        }
      }
    } else {
      lines.push('');
    }

    lines.push(DIVIDER);
    lines.push(
      `📊 *Progress: ${group.producedPcs}/${group.totalPcs} pcs* (Sisa: ${group.remainPcs} pcs)`
    );
  });

  if (targetGroups.length > 1) {
    const totalPOs = targetGroups.reduce((sum, g) => sum + g.poCount, 0);
    const totalPcs = targetGroups.reduce((sum, g) => sum + g.totalPcs, 0);
    const totalProduced = targetGroups.reduce((sum, g) => sum + g.producedPcs, 0);
    const totalRemain = targetGroups.reduce((sum, g) => sum + g.remainPcs, 0);
    lines.push('');
    lines.push(
      `📊 *Total Semua Batch (${targetGroups.length} batch · ${totalPOs} PO): ${totalProduced}/${totalPcs} pcs* (Sisa: ${totalRemain} pcs)`
    );
  }

  return lines.join('\n');
}

export function buildWhatsAppTextShareUrl(message: string): string {
  const clean = safeText(message, '').trim();
  if (!clean) return '';
  return `https://wa.me/?text=${encodeURIComponent(clean)}`;
}

export interface SettlementKloterGroup {
  groupKey: string;
  groupName: string;
  label: string;
  scheduleDateYmd: string;
  scheduleDateLabel: string;
  isUngrouped: boolean;
  totalPOCount: number;
  paidPOCount: number;
  unpaidPOCount: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  unpaidPOs: PreOrder[];
  allPOs: PreOrder[];
}

export function summarizeSettlementByKloter(preorders: PreOrder[]): SettlementKloterGroup[] {
  const safePreorders = Array.isArray(preorders)
    ? preorders.filter((p): p is PreOrder => Boolean(p && typeof p === 'object'))
    : [];

  const groupsMap = new Map<string, SettlementKloterGroup>();

  for (const po of safePreorders) {
    if (po.status === 'Dibatalkan') continue;

    const cleanGroup = normalizeProductionGroup(po.productionGroup);
    const isUngrouped = !cleanGroup;
    const groupKey = isUngrouped ? '__ungrouped__' : cleanGroup.toLowerCase();
    const kloterYmd = parseDateFromKloter(cleanGroup);
    const dueDate = safeText(po.dueDate, '').trim();

    let group = groupsMap.get(groupKey);
    if (!group) {
      group = {
        groupKey,
        groupName: cleanGroup,
        label: isUngrouped ? 'Tanpa Kloter' : cleanGroup,
        scheduleDateYmd: kloterYmd || dueDate,
        scheduleDateLabel: kloterYmd ? formatKloterDateLabel(cleanGroup) : '',
        isUngrouped,
        totalPOCount: 0,
        paidPOCount: 0,
        unpaidPOCount: 0,
        totalAmount: 0,
        paidAmount: 0,
        remainingAmount: 0,
        unpaidPOs: [],
        allPOs: [],
      };
      groupsMap.set(groupKey, group);
    } else if (!kloterYmd && dueDate && (!group.scheduleDateYmd || dueDate < group.scheduleDateYmd)) {
      group.scheduleDateYmd = dueDate;
    }

    const total = Number(po.total) || 0;
    const paid = Number(po.paidAmount) || 0;
    const remain = Math.max(0, total - paid);

    group.totalPOCount += 1;
    group.totalAmount += total;
    group.paidAmount += paid;
    group.remainingAmount += remain;
    group.allPOs.push(po);

    if (remain > 0) {
      group.unpaidPOCount += 1;
      group.unpaidPOs.push(po);
    } else {
      group.paidPOCount += 1;
    }
  }

  return Array.from(groupsMap.values())
    .map((g) => ({
      ...g,
      unpaidPOs: [...g.unpaidPOs].sort((a, b) =>
        safeText(a.dueDate, '').localeCompare(safeText(b.dueDate, '')) ||
        safeText(a.id, '').localeCompare(safeText(b.id, ''))
      ),
      allPOs: [...g.allPOs].sort((a, b) => {
        const remA = Math.max(0, (Number(a.total) || 0) - (Number(a.paidAmount) || 0));
        const remB = Math.max(0, (Number(b.total) || 0) - (Number(b.paidAmount) || 0));
        if ((remA > 0) !== (remB > 0)) return remA > 0 ? -1 : 1;
        return (
          safeText(a.dueDate, '').localeCompare(safeText(b.dueDate, '')) ||
          safeText(a.id, '').localeCompare(safeText(b.id, ''))
        );
      }),
    }))
    .sort((a, b) => {
      if ((a.unpaidPOCount > 0) !== (b.unpaidPOCount > 0)) {
        return a.unpaidPOCount > 0 ? -1 : 1;
      }
      if (a.isUngrouped !== b.isUngrouped) return a.isUngrouped ? 1 : -1;
      if (a.scheduleDateYmd && b.scheduleDateYmd && a.scheduleDateYmd !== b.scheduleDateYmd) {
        return a.scheduleDateYmd.localeCompare(b.scheduleDateYmd);
      }
      return a.label.localeCompare(b.label);
    });
}

export function buildCashflowCSV(cashflow: CashflowEntry[]): string {
  const headers = ['ID', 'Tanggal', 'Jenis', 'Kategori', 'Keterangan', 'Nominal'];
  const rows = cashflow.map((c) => [
    c.id,
    c.date,
    c.type,
    `"${c.category.replace(/"/g, '""')}"`,
    `"${c.note.replace(/"/g, '""')}"`,
    c.amount,
  ]);
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function buildAssetsCSV(assets: Asset[]): string {
  const headers = [
    'ID',
    'Nama Aset',
    'Kategori',
    'Qty',
    'Harga Satuan',
    'Total Nilai',
    'Tgl Beli',
    'Kondisi',
    'Lokasi',
  ];
  const rows = assets.map((a) => [
    a.id,
    `"${a.name.replace(/"/g, '""')}"`,
    `"${a.category.replace(/"/g, '""')}"`,
    a.qty,
    a.price,
    a.qty * a.price,
    a.purchaseDate || '',
    `"${a.condition.replace(/"/g, '""')}"`,
    `"${(a.location || '').replace(/"/g, '""')}"`,
  ]);
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export interface BackupBundle {
  version: number;
  exportedAt: string;
  appName: string;
  state: AppState;
  receiptTemplate?: Partial<ReceiptTemplateConfig>;
  printFormat?: '58mm' | '80mm' | 'a4';
}

export function buildBackupFilename(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `kin-krust-backup-${yyyy}-${mm}-${dd}.json`;
}

export function createBackupBundle(params: {
  state: AppState;
  receiptTemplate?: Partial<ReceiptTemplateConfig>;
  printFormat?: string | null;
  exportedAt?: string;
}): BackupBundle {
  const fmt =
    params.printFormat === '58mm' ||
    params.printFormat === '80mm' ||
    params.printFormat === 'a4'
      ? params.printFormat
      : undefined;
  return {
    version: 1,
    exportedAt: params.exportedAt || new Date().toISOString(),
    appName: 'Kin & Krust App',
    state: params.state,
    ...(params.receiptTemplate ? { receiptTemplate: params.receiptTemplate } : {}),
    ...(fmt ? { printFormat: fmt } : {}),
  };
}

export function sanitizeAppState(
  candidateState: Partial<AppState> | null | undefined,
  defaults: AppState
): AppState {
  if (!candidateState || typeof candidateState !== 'object' || Array.isArray(candidateState)) {
    return defaults;
  }

  const rawBrand =
    candidateState.brand && typeof candidateState.brand === 'object'
      ? (candidateState.brand as Partial<BrandConfig>)
      : {};
  const rawBrandName = safeText(rawBrand.name, '');
  const rawBrandLogo = safeText(rawBrand.logo, '');
  const isOldLogo =
    !rawBrandLogo ||
    rawBrandLogo.includes('bakery_brand_logo_') ||
    rawBrandLogo.includes('placehold.co');
  const brand: BrandConfig = {
    name:
      !rawBrandName || rawBrandName === 'BakeFlow Artisan Bakery'
        ? defaults.brand.name
        : rawBrandName,
    subtitle: safeText(rawBrand.subtitle, '') || defaults.brand.subtitle,
    address: safeText(rawBrand.address, '') || defaults.brand.address,
    logo: isOldLogo ? defaults.brand.logo : rawBrandLogo,
  };

  const rawProducts = Array.isArray(candidateState.products)
    ? candidateState.products
    : defaults.products;
  const products: Product[] = rawProducts
    .filter((p): p is Product => Boolean(p && typeof p === 'object' && !Array.isArray(p)))
    .map((p) => {
      const id = safeText(p.id, `PRD-${Math.random().toString(36).slice(2, 6)}`);
      const name = safeText(p.name, 'Produk') || 'Produk';
      const category = safeText(p.category, 'Roti') || 'Roti';
      const rawImg = safeText(p.image, '');
      const seedMatch = defaults.products.find((d) => d.id === id);
      const image =
        !rawImg || rawImg.trim() === '' || rawImg.includes('placehold.co')
          ? seedMatch?.image || ''
          : rawImg;
      return {
        id,
        image,
        name,
        category,
        cost: Number(p.cost) || 0,
        price: Number(p.price) || 0,
        stock: Number(p.stock) || 0,
        bom: safeParseArray<BOMItem>(p.bom).filter(
          (b): b is BOMItem => Boolean(b && typeof b === 'object')
        ),
      };
    });

  const ingredients: Ingredient[] = (
    Array.isArray(candidateState.ingredients)
      ? candidateState.ingredients
      : defaults.ingredients
  )
    .filter((i): i is Ingredient => Boolean(i && typeof i === 'object' && !Array.isArray(i)))
    .map((i) => {
      const id = safeText(i.id, '');
      const rawImg = safeText(i.image, '').trim();
      const seedMatch = defaults.ingredients.find((d) => d.id === id);
      const image =
        !rawImg || rawImg.includes('placehold.co') ? seedMatch?.image || '' : rawImg;
      return {
        id,
        image,
        name: safeText(i.name, 'Bahan') || 'Bahan',
        unit: safeText(i.unit, 'gr') || 'gr',
        stock: Number(i.stock) || 0,
        minStock: Number(i.minStock) || 0,
        costPerUnit: Number(i.costPerUnit) || 0,
      };
    });

  const purchases: PurchaseNota[] = (
    Array.isArray(candidateState.purchases) ? candidateState.purchases : []
  )
    .filter((n): n is PurchaseNota => Boolean(n && typeof n === 'object' && !Array.isArray(n)))
    .map((n) => ({
      id: safeText(n.id, ''),
      date: safeText(n.date, ''),
      supplier: safeText(n.supplier, ''),
      extraFee: Number(n.extraFee) || 0,
      total: Number(n.total) || 0,
      items: safeParseArray<PurchaseItem>(n.items).filter(
        (it): it is PurchaseItem => Boolean(it && typeof it === 'object')
      ),
    }));

  const productions: ProductionBatch[] = (
    Array.isArray(candidateState.productions) ? candidateState.productions : []
  )
    .map((b) => sanitizeProductionBatchRecord(b))
    .filter((b): b is ProductionBatch => b !== null);

  const preorders: PreOrder[] = (
    Array.isArray(candidateState.preorders) ? candidateState.preorders : []
  )
    .map((po) => sanitizePreOrderRecord(po))
    .filter((po): po is PreOrder => po !== null);

  const sales: Sale[] = (Array.isArray(candidateState.sales) ? candidateState.sales : [])
    .filter((s): s is Sale => Boolean(s && typeof s === 'object' && !Array.isArray(s)))
    .map((s) => {
      const subtotal = Number(s.subtotal) || 0;
      const discount = Number(s.discount) || 0;
      const total = Number(s.total) || 0;
      const phone = safeText(s.customerPhone, '').trim();
      return {
        id: safeText(s.id, ''),
        date: safeText(s.date, ''),
        customer: safeText(s.customer, 'Pelanggan Umum') || 'Pelanggan Umum',
        ...(phone ? { customerPhone: phone } : {}),
        payment: safeText(s.payment, 'QRIS') || 'QRIS',
        subtotal,
        discount,
        shippingFee: resolveShippingFee(subtotal, discount, total, s.shippingFee),
        total,
        items: sanitizeOrderItems(s.items),
      };
    });

  const cashflow: CashflowEntry[] = (
    Array.isArray(candidateState.cashflow) ? candidateState.cashflow : []
  )
    .filter((c): c is CashflowEntry => Boolean(c && typeof c === 'object' && !Array.isArray(c)))
    .map((c) => ({
      id: safeText(c.id, ''),
      date: safeText(c.date, ''),
      type: c.type === 'keluar' ? 'keluar' : 'masuk',
      category: safeText(c.category, 'Lainnya') || 'Lainnya',
      note: safeText(c.note, ''),
      amount: Number(c.amount) || 0,
    }));

  const assets: Asset[] = (
    Array.isArray(candidateState.assets) ? candidateState.assets : defaults.assets
  )
    .filter((a): a is Asset => Boolean(a && typeof a === 'object' && !Array.isArray(a)))
    .map((a) => ({
      id: safeText(a.id, ''),
      name: safeText(a.name, 'Aset') || 'Aset',
      category: safeText(a.category, 'Lainnya') || 'Lainnya',
      qty: Number(a.qty) || 0,
      price: Number(a.price) || 0,
      purchaseDate: safeText(a.purchaseDate, ''),
      condition: safeText(a.condition, 'Baik') || 'Baik',
      location: safeText(a.location, ''),
    }));

  const ingredientMovements: IngredientMovement[] = (
    Array.isArray(candidateState.ingredientMovements) ? candidateState.ingredientMovements : []
  )
    .map((m) => sanitizeIngredientMovementRecord(m))
    .filter((m): m is IngredientMovement => m !== null);

  const hasExplicitCustomers = Array.isArray(candidateState.customers);
  const rawCustomers: CustomerRecord[] = hasExplicitCustomers
    ? candidateState.customers!
        .map((c, idx) => sanitizeCustomerRecord(c, idx))
        .filter((c): c is CustomerRecord => c !== null)
    : syncCustomersFromTransactions([], sales, preorders);

  return {
    brand,
    products,
    ingredients,
    ingredientMovements,
    purchases,
    productions,
    preorders,
    sales,
    cashflow,
    assets,
    customers: rawCustomers,
  };
}

export function parseBackupPayload(
  rawText: string,
  defaults: AppState
):
  | {
      ok: true;
      state: AppState;
      receiptTemplate?: Partial<ReceiptTemplateConfig>;
      printFormat?: '58mm' | '80mm' | 'a4';
      exportedAt?: string;
      counts: {
        products: number;
        ingredients: number;
        preorders: number;
        sales: number;
        cashflow: number;
        assets: number;
        customers: number;
      };
    }
  | { ok: false; error: string } {
  if (!rawText || !rawText.trim()) {
    return { ok: false, error: 'File backup kosong.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Format file bukan JSON yang valid.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Struktur file backup tidak dikenali.' };
  }

  const root = parsed as Record<string, unknown>;
  const candidateState =
    root.state && typeof root.state === 'object' && !Array.isArray(root.state)
      ? (root.state as Partial<AppState>)
      : (root as Partial<AppState>);

  const recognizedKeys: Array<keyof AppState> = [
    'brand',
    'products',
    'ingredients',
    'ingredientMovements',
    'purchases',
    'productions',
    'preorders',
    'sales',
    'cashflow',
    'assets',
    'customers',
  ];
  const hasRecognizedSection = recognizedKeys.some((k) => k in candidateState);
  if (!hasRecognizedSection) {
    return {
      ok: false,
      error: 'File JSON ini tidak berisi data aplikasi Kin & Krust App.',
    };
  }

  const nextState = sanitizeAppState(candidateState, defaults);

  const rawTpl = root.receiptTemplate;
  const receiptTemplate =
    rawTpl && typeof rawTpl === 'object' && !Array.isArray(rawTpl)
      ? (rawTpl as Partial<ReceiptTemplateConfig>)
      : undefined;

  const printFormat =
    root.printFormat === '58mm' || root.printFormat === '80mm' || root.printFormat === 'a4'
      ? root.printFormat
      : undefined;

  return {
    ok: true,
    state: nextState,
    ...(receiptTemplate ? { receiptTemplate } : {}),
    ...(printFormat ? { printFormat } : {}),
    ...(typeof root.exportedAt === 'string' ? { exportedAt: root.exportedAt } : {}),
    counts: {
      products: nextState.products.length,
      ingredients: nextState.ingredients.length,
      preorders: nextState.preorders.length,
      sales: nextState.sales.length,
      cashflow: nextState.cashflow.length,
      assets: nextState.assets.length,
      customers: nextState.customers.length,
    },
  };
}

export function buildPOReceiptData(po: PreOrder): ReceiptData {
  const subtotal = Number(po.subtotal) || 0;
  const discount = Number(po.discount) || 0;
  const total = Number(po.total) || 0;
  const paidAmount = Number(po.paidAmount) || 0;
  return {
    title: 'FAKTUR PRE-ORDER',
    id: safeText(po.id, '-'),
    date: safeText(po.orderDate, ''),
    customer: safeText(po.customer, 'Pelanggan'),
    customerPhone: safeText(po.phone, ''),
    dueDate: safeText(po.dueDate, ''),
    note: safeText(po.note, ''),
    payment: paidAmount >= total ? 'LUNAS' : 'DP / CICILAN',
    items: sanitizeOrderItems(po.items),
    subtotal,
    discount,
    shippingFee: resolveShippingFee(subtotal, discount, total, po.shippingFee),
    total,
    paidAmount,
  };
}

export function buildCombinedPOReceiptData(pos: PreOrder[]): ReceiptData {
  const safeList = (Array.isArray(pos) ? pos : []).filter(
    (p): p is PreOrder => Boolean(p && typeof p === 'object')
  );
  if (safeList.length <= 1 && safeList[0]) {
    return buildPOReceiptData(safeList[0]);
  }

  const combinedItems: OrderLineItem[] = [];
  const uniqueCustomers: string[] = [];
  const customerSeen = new Set<string>();
  const notes: string[] = [];
  const dueDates: string[] = [];
  let firstPhone = '';
  let subtotal = 0;
  let discount = 0;
  let shippingFee = 0;
  let total = 0;
  let paidAmount = 0;

  for (const po of safeList) {
    const poId = safeText(po.id, '-');
    const cust = safeText(po.customer, 'Pelanggan').trim() || 'Pelanggan';
    if (!customerSeen.has(cust.toLowerCase())) {
      customerSeen.add(cust.toLowerCase());
      uniqueCustomers.push(cust);
    }
    if (!firstPhone && safeText(po.phone, '').trim()) {
      firstPhone = safeText(po.phone, '').trim();
    }
    const due = safeText(po.dueDate, '').trim();
    if (due && due !== '-' && !dueDates.includes(due)) {
      dueDates.push(due);
    }
    const poSub = Number(po.subtotal) || 0;
    const poDisc = Number(po.discount) || 0;
    const poTot = Number(po.total) || 0;
    subtotal += poSub;
    discount += poDisc;
    shippingFee += resolveShippingFee(poSub, poDisc, poTot, po.shippingFee);
    total += poTot;
    paidAmount += Number(po.paidAmount) || 0;
    if (safeText(po.note, '').trim()) {
      notes.push(`${poId}: ${safeText(po.note, '').trim()}`);
    }

    for (const it of sanitizeOrderItems(po.items)) {
      const basePack = `${poId} · ${cust}`;
      const packGroup = it.packGroup ? `${basePack} (${it.packGroup})` : basePack;
      combinedItems.push({
        ...it,
        packGroup,
      });
    }
  }

  const idLabel =
    safeList.length <= 2
      ? safeList.map((p) => safeText(p.id, '-')).join(' + ')
      : `GAB-${safeList.length}PO`;

  return {
    title: 'FAKTUR GABUNGAN PO',
    id: idLabel,
    date: safeList[0]?.orderDate || new Date().toISOString(),
    customer: uniqueCustomers.join(' & ') || 'Pelanggan',
    customerPhone: firstPhone,
    dueDate: dueDates.join(', '),
    note: notes.join(' | '),
    payment: paidAmount >= total && total > 0 ? 'LUNAS' : 'GABUNGAN PO',
    items: combinedItems,
    subtotal,
    discount,
    shippingFee,
    total,
    paidAmount,
  };
}



