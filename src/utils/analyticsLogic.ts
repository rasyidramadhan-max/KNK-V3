import type { Ingredient, PreOrder, Product, PurchaseItem, Sale } from '../types/erp';
import { calculateBOMCost } from './erpLogic';

export type MarginStatus = 'loss' | 'critical' | 'thin' | 'healthy';

export interface MarginThresholds {
  criticalPct: number;
  healthyPct: number;
}

export const DEFAULT_MARGIN_THRESHOLDS: MarginThresholds = {
  criticalPct: 15,
  healthyPct: 25,
};

export interface BOMCostDriver {
  ingredientId: string;
  name: string;
  unit: string;
  qty: number;
  unitCost: number;
  lineCost: number;
  sharePct: number;
}

export interface ProductMarginAnalysis {
  productId: string;
  name: string;
  category: string;
  image: string;
  hasBom: boolean;
  bomCount: number;
  sellingPrice: number;
  catalogCost: number;
  actualBomCost: number;
  costDeltaRp: number;
  costDeltaPct: number;
  actualMarginRp: number;
  actualMarginPct: number;
  catalogMarginPct: number;
  marginDropPctPoints: number;
  status: MarginStatus;
  statusLabel: string;
  needsAttention: boolean;
  isCostOutdated: boolean;
  reason: string;
  bomDrivers: BOMCostDriver[];
}

export interface ActualMarginSummary {
  totalProducts: number;
  bomProductsCount: number;
  lossCount: number;
  criticalCount: number;
  thinCount: number;
  healthyCount: number;
  alertCount: number;
  staleCostCount: number;
  averageMarginPct: number;
}

export interface ActualMarginReport {
  items: ProductMarginAnalysis[];
  alertItems: ProductMarginAnalysis[];
  summary: ActualMarginSummary;
}

export interface AffectedIngredientPriceDelta {
  ingredientId: string;
  name: string;
  unit: string;
  oldUnitCost: number;
  newUnitCost: number;
  deltaRp: number;
  deltaPct: number;
}

export interface NotaProductMarginImpact {
  productId: string;
  name: string;
  sellingPrice: number;
  oldBomCost: number;
  newBomCost: number;
  costIncreaseRp: number;
  oldMarginPct: number;
  newMarginPct: number;
  marginDropPctPoints: number;
  newStatus: MarginStatus;
  statusLabel: string;
  alertReason: string;
  severityScore: number;
  affectedIngredients: AffectedIngredientPriceDelta[];
}

export interface NotaMarginSimulationResult {
  hasPriceIncrease: boolean;
  priceIncreasedIngredients: AffectedIngredientPriceDelta[];
  impactedProducts: NotaProductMarginImpact[];
  urgentCount: number;
}

export type RevenueGranularity = 'daily' | 'monthly';

export interface RevenueTrendBucket {
  key: string;
  label: string;
  shortLabel: string;
  posRevenue: number;
  poRevenue: number;
  totalRevenue: number;
  posCount: number;
  poCount: number;
  txCount: number;
}

export interface RevenueTrendReport {
  granularity: RevenueGranularity;
  buckets: RevenueTrendBucket[];
  totalRevenue: number;
  totalPosRevenue: number;
  totalPoRevenue: number;
  totalTransactions: number;
  averageRevenue: number;
  peakBucket: RevenueTrendBucket | null;
  latestVsPrevPct: number | null;
}

export type TopSellingSortBy = 'qty' | 'revenue' | 'profit';

export interface TopSellingProductItem {
  productId: string;
  name: string;
  category: string;
  image: string;
  qtySold: number;
  posQty: number;
  poQty: number;
  orderCount: number;
  totalRevenue: number;
  avgSellingPrice: number;
  actualBomCost: number;
  estimatedTotalProfit: number;
  actualMarginPct: number;
  marginStatus: MarginStatus;
  revenueSharePct: number;
}

const MONTH_NAMES_ID = [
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

function roundPct(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 10) / 10;
}

export function classifyMarginStatus(
  sellingPrice: number,
  actualCost: number,
  thresholds: MarginThresholds = DEFAULT_MARGIN_THRESHOLDS
): { status: MarginStatus; statusLabel: string; marginPct: number; marginRp: number } {
  const price = Math.max(0, Number(sellingPrice) || 0);
  const cost = Math.max(0, Number(actualCost) || 0);
  const marginRp = price - cost;
  const marginPct = price > 0 ? roundPct((marginRp / price) * 100) : cost > 0 ? -100 : 0;

  if (price <= 0 || marginRp <= 0) {
    return {
      status: 'loss',
      statusLabel: 'Rugi',
      marginPct,
      marginRp,
    };
  }
  if (marginPct < thresholds.criticalPct) {
    return {
      status: 'critical',
      statusLabel: 'Kritis',
      marginPct,
      marginRp,
    };
  }
  if (marginPct < thresholds.healthyPct) {
    return {
      status: 'thin',
      statusLabel: 'Menipis',
      marginPct,
      marginRp,
    };
  }
  return {
    status: 'healthy',
    statusLabel: 'Sehat',
    marginPct,
    marginRp,
  };
}

function getStatusSeverity(status: MarginStatus): number {
  switch (status) {
    case 'loss':
      return 3;
    case 'critical':
      return 2;
    case 'thin':
      return 1;
    default:
      return 0;
  }
}

export function computeActualMarginReport(
  products: Product[],
  ingredients: Ingredient[],
  thresholds: MarginThresholds = DEFAULT_MARGIN_THRESHOLDS
): ActualMarginReport {
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const items: ProductMarginAnalysis[] = products.map((product) => {
    const bom = Array.isArray(product.bom) ? product.bom : [];
    const hasBom = bom.length > 0;
    const sellingPrice = Math.max(0, Number(product.price) || 0);
    const catalogCost = Math.max(0, Number(product.cost) || 0);
    const rawBomCost = hasBom ? calculateBOMCost(bom, ingredients) : catalogCost;
    const actualBomCost = Math.round(Math.max(0, rawBomCost));

    const costDeltaRp = actualBomCost - catalogCost;
    const costDeltaPct =
      catalogCost > 0 ? roundPct((costDeltaRp / catalogCost) * 100) : actualBomCost > 0 ? 100 : 0;

    const actualClass = classifyMarginStatus(sellingPrice, actualBomCost, thresholds);
    const catalogClass = classifyMarginStatus(sellingPrice, catalogCost, thresholds);
    const marginDropPctPoints = roundPct(catalogClass.marginPct - actualClass.marginPct);
    const isCostOutdated = hasBom && Math.abs(costDeltaRp) >= 100;

    const bomDrivers: BOMCostDriver[] = bom
      .map((item) => {
        const ing = ingMap.get(item.ingredientId);
        if (!ing) return null;
        const unitCost = Math.max(0, Number(ing.costPerUnit) || 0);
        const qty = Math.max(0, Number(item.qty) || 0);
        const lineCost = Math.round(unitCost * qty);
        return {
          ingredientId: ing.id,
          name: ing.name,
          unit: ing.unit,
          qty,
          unitCost,
          lineCost,
          sharePct: rawBomCost > 0 ? roundPct(((unitCost * qty) / rawBomCost) * 100) : 0,
        };
      })
      .filter((d): d is BOMCostDriver => d !== null)
      .sort((a, b) => b.lineCost - a.lineCost);

    let reason = `Margin aktual ${actualClass.marginPct}% berada pada zona sehat.`;
    if (actualClass.status === 'loss') {
      reason =
        sellingPrice <= 0
          ? 'Harga jual belum diatur (> Rp 0).'
          : `HPP BOM (${actualBomCost.toLocaleString('id-ID')}) melebihi atau sama dengan harga jual.`;
    } else if (actualClass.status === 'critical') {
      reason = `Margin aktual kritis (${actualClass.marginPct}% < ${thresholds.criticalPct}%).`;
    } else if (actualClass.status === 'thin') {
      reason = `Margin menipis (${actualClass.marginPct}%, di bawah target ${thresholds.healthyPct}%).`;
    } else if (costDeltaRp >= 500) {
      reason = `HPP BOM naik ${costDeltaRp.toLocaleString('id-ID')} dibanding HPP katalog.`;
    }

    const needsAttention =
      actualClass.status !== 'healthy' || (hasBom && costDeltaRp >= 500 && marginDropPctPoints >= 3);

    return {
      productId: product.id,
      name: product.name,
      category: product.category,
      image: product.image,
      hasBom,
      bomCount: bom.length,
      sellingPrice,
      catalogCost,
      actualBomCost,
      costDeltaRp,
      costDeltaPct,
      actualMarginRp: actualClass.marginRp,
      actualMarginPct: actualClass.marginPct,
      catalogMarginPct: catalogClass.marginPct,
      marginDropPctPoints,
      status: actualClass.status,
      statusLabel: actualClass.statusLabel,
      needsAttention,
      isCostOutdated,
      reason,
      bomDrivers,
    };
  });

  const sortedItems = [...items].sort((a, b) => {
    const sevDiff = getStatusSeverity(b.status) - getStatusSeverity(a.status);
    if (sevDiff !== 0) return sevDiff;
    if (a.actualMarginPct !== b.actualMarginPct) return a.actualMarginPct - b.actualMarginPct;
    return b.costDeltaRp - a.costDeltaRp;
  });

  const alertItems = sortedItems.filter((item) => item.needsAttention);
  const lossCount = sortedItems.filter((i) => i.status === 'loss').length;
  const criticalCount = sortedItems.filter((i) => i.status === 'critical').length;
  const thinCount = sortedItems.filter((i) => i.status === 'thin').length;
  const healthyCount = sortedItems.filter((i) => i.status === 'healthy').length;
  const staleCostCount = sortedItems.filter((i) => i.isCostOutdated).length;
  const bomProductsCount = sortedItems.filter((i) => i.hasBom).length;
  const pricedItems = sortedItems.filter((i) => i.sellingPrice > 0);
  const averageMarginPct =
    pricedItems.length > 0
      ? roundPct(pricedItems.reduce((sum, i) => sum + i.actualMarginPct, 0) / pricedItems.length)
      : 0;

  return {
    items: sortedItems,
    alertItems,
    summary: {
      totalProducts: sortedItems.length,
      bomProductsCount,
      lossCount,
      criticalCount,
      thinCount,
      healthyCount,
      alertCount: alertItems.length,
      staleCostCount,
      averageMarginPct,
    },
  };
}

export function simulatePurchaseNotaMarginImpact(params: {
  products: Product[];
  ingredients: Ingredient[];
  notaItems: PurchaseItem[];
  updatePrice: boolean;
  thresholds?: MarginThresholds;
}): NotaMarginSimulationResult {
  const {
    products,
    ingredients,
    notaItems,
    updatePrice,
    thresholds = DEFAULT_MARGIN_THRESHOLDS,
  } = params;

  if (!updatePrice || notaItems.length === 0) {
    return {
      hasPriceIncrease: false,
      priceIncreasedIngredients: [],
      impactedProducts: [],
      urgentCount: 0,
    };
  }

  // Match applyPurchaseNota behavior: latest item in nota wins for unitCost
  const incomingPriceByIng = new Map<string, number>();
  for (const item of notaItems) {
    if (!item.ingredientId) continue;
    const unitCost = Math.max(0, Math.round(Number(item.unitCost) || 0));
    incomingPriceByIng.set(item.ingredientId, unitCost);
  }

  const priceIncreasedIngredients: AffectedIngredientPriceDelta[] = [];
  const priceDeltaMap = new Map<string, AffectedIngredientPriceDelta>();

  const simulatedIngredients: Ingredient[] = ingredients.map((ing) => {
    const newUnitCost = incomingPriceByIng.get(ing.id);
    if (newUnitCost === undefined) return ing;
    const oldUnitCost = Math.max(0, Number(ing.costPerUnit) || 0);
    if (newUnitCost > oldUnitCost) {
      const deltaRp = newUnitCost - oldUnitCost;
      const deltaPct = oldUnitCost > 0 ? roundPct((deltaRp / oldUnitCost) * 100) : 100;
      const deltaObj: AffectedIngredientPriceDelta = {
        ingredientId: ing.id,
        name: ing.name,
        unit: ing.unit,
        oldUnitCost,
        newUnitCost,
        deltaRp,
        deltaPct,
      };
      priceIncreasedIngredients.push(deltaObj);
      priceDeltaMap.set(ing.id, deltaObj);
    }
    return { ...ing, costPerUnit: newUnitCost };
  });

  if (priceIncreasedIngredients.length === 0) {
    return {
      hasPriceIncrease: false,
      priceIncreasedIngredients: [],
      impactedProducts: [],
      urgentCount: 0,
    };
  }

  const impactedProducts: NotaProductMarginImpact[] = [];

  for (const product of products) {
    const bom = Array.isArray(product.bom) ? product.bom : [];
    if (bom.length === 0) continue;

    const affectedIngredients = bom
      .map((b) => priceDeltaMap.get(b.ingredientId))
      .filter((d): d is AffectedIngredientPriceDelta => d !== undefined);

    if (affectedIngredients.length === 0) continue;

    const oldBomCost = Math.round(calculateBOMCost(bom, ingredients));
    const newBomCost = Math.round(calculateBOMCost(bom, simulatedIngredients));
    const costIncreaseRp = newBomCost - oldBomCost;
    if (costIncreaseRp <= 0) continue;

    const sellingPrice = Math.max(0, Number(product.price) || 0);
    const oldClass = classifyMarginStatus(sellingPrice, oldBomCost, thresholds);
    const newClass = classifyMarginStatus(sellingPrice, newBomCost, thresholds);
    const marginDropPctPoints = roundPct(oldClass.marginPct - newClass.marginPct);

    const shouldAlert =
      newClass.status === 'loss' ||
      newClass.status === 'critical' ||
      newClass.status === 'thin' ||
      marginDropPctPoints >= 3;

    if (!shouldAlert) continue;

    let alertReason = `Margin tergerus ${marginDropPctPoints}% menjadi ${newClass.marginPct}%`;
    if (newClass.status === 'loss') {
      alertReason = `HPP BOM baru melebihi harga jual (rugi ${Math.abs(newClass.marginRp).toLocaleString('id-ID')}/pcs)`;
    } else if (newClass.status === 'critical') {
      alertReason = `Margin kritis tinggal ${newClass.marginPct}% (< ${thresholds.criticalPct}%)`;
    } else if (newClass.status === 'thin') {
      alertReason = `Margin menipis menjadi ${newClass.marginPct}% (< ${thresholds.healthyPct}%)`;
    }

    const severityScore =
      getStatusSeverity(newClass.status) * 100 + Math.max(0, Math.round(marginDropPctPoints));

    impactedProducts.push({
      productId: product.id,
      name: product.name,
      sellingPrice,
      oldBomCost,
      newBomCost,
      costIncreaseRp,
      oldMarginPct: oldClass.marginPct,
      newMarginPct: newClass.marginPct,
      marginDropPctPoints,
      newStatus: newClass.status,
      statusLabel: newClass.statusLabel,
      alertReason,
      severityScore,
      affectedIngredients,
    });
  }

  impactedProducts.sort((a, b) => b.severityScore - a.severityScore);

  return {
    hasPriceIncrease: true,
    priceIncreasedIngredients,
    impactedProducts,
    urgentCount: impactedProducts.length,
  };
}

export function syncProductsCostFromBOM(
  products: Product[],
  ingredients: Ingredient[],
  productIds?: string[]
): { nextProducts: Product[]; updatedCount: number } {
  const idFilter = productIds && productIds.length > 0 ? new Set(productIds) : null;
  let updatedCount = 0;

  const nextProducts = products.map((product) => {
    const bom = Array.isArray(product.bom) ? product.bom : [];
    if (bom.length === 0) return product;
    if (idFilter && !idFilter.has(product.id)) return product;
    const bomCost = Math.round(calculateBOMCost(bom, ingredients));
    if (bomCost === Math.round(Number(product.cost) || 0)) return product;
    updatedCount += 1;
    return {
      ...product,
      cost: bomCost,
    };
  });

  return { nextProducts, updatedCount };
}

export function extractUtcDateKey(rawDate: string | undefined | null): string | null {
  if (!rawDate) return null;
  const str = String(rawDate).trim();
  if (!str) return null;
  const plainDateMatch = /^(\d{4}-\d{2}-\d{2})$/.exec(str);
  if (plainDateMatch) {
    return plainDateMatch[1];
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) {
    const prefixMatch = /^(\d{4}-\d{2}-\d{2})/.exec(str);
    return prefixMatch ? prefixMatch[1] : null;
  }
  return d.toISOString().slice(0, 10);
}

function getOrderProductRevenue(order: { subtotal?: number; discount?: number; total?: number }): number {
  const subtotal = Number(order.subtotal);
  const discount = Math.max(0, Number(order.discount) || 0);
  if (Number.isFinite(subtotal) && subtotal > 0) {
    return Math.max(0, subtotal - discount);
  }
  return Math.max(0, Number(order.total) || 0);
}

function formatDayShortLabel(dateKey: string): string {
  const [, mm, dd] = dateKey.split('-');
  const monthIdx = Number(mm) - 1;
  return `${Number(dd)} ${MONTH_NAMES_ID[monthIdx] || mm}`;
}

function formatDayFullLabel(dateKey: string): string {
  const [yyyy, mm, dd] = dateKey.split('-');
  const monthIdx = Number(mm) - 1;
  return `${Number(dd)} ${MONTH_NAMES_ID[monthIdx] || mm} ${yyyy}`;
}

function formatMonthLabel(monthKey: string): string {
  const [yyyy, mm] = monthKey.split('-');
  const monthIdx = Number(mm) - 1;
  return `${MONTH_NAMES_ID[monthIdx] || mm} ${yyyy}`;
}

function formatMonthShortLabel(monthKey: string): string {
  const [yyyy, mm] = monthKey.split('-');
  const monthIdx = Number(mm) - 1;
  return `${MONTH_NAMES_ID[monthIdx] || mm} '${yyyy.slice(-2)}`;
}

export function computeRevenueTrend(params: {
  sales: Sale[];
  preorders: PreOrder[];
  granularity: RevenueGranularity;
  referenceDate?: string;
  periods?: number;
}): RevenueTrendReport {
  const { sales, preorders, granularity, referenceDate, periods } = params;
  const periodCount = periods ?? (granularity === 'daily' ? 14 : 6);
  const refKey = extractUtcDateKey(referenceDate) || new Date().toISOString().slice(0, 10);

  const buckets: RevenueTrendBucket[] = [];
  const bucketMap = new Map<string, RevenueTrendBucket>();

  if (granularity === 'daily') {
    const [ry, rm, rd] = refKey.split('-').map(Number);
    const endDate = new Date(Date.UTC(ry, (rm || 1) - 1, rd || 1));
    for (let offset = periodCount - 1; offset >= 0; offset -= 1) {
      const d = new Date(endDate.getTime() - offset * 86400000);
      const key = d.toISOString().slice(0, 10);
      const bucket: RevenueTrendBucket = {
        key,
        label: formatDayFullLabel(key),
        shortLabel: formatDayShortLabel(key),
        posRevenue: 0,
        poRevenue: 0,
        totalRevenue: 0,
        posCount: 0,
        poCount: 0,
        txCount: 0,
      };
      buckets.push(bucket);
      bucketMap.set(key, bucket);
    }
  } else {
    const [ry, rm] = refKey.split('-').map(Number);
    const startYear = ry || 2026;
    const startMonthIdx = (rm || 1) - 1;
    for (let offset = periodCount - 1; offset >= 0; offset -= 1) {
      const d = new Date(Date.UTC(startYear, startMonthIdx - offset, 1));
      const key = d.toISOString().slice(0, 7);
      const bucket: RevenueTrendBucket = {
        key,
        label: formatMonthLabel(key),
        shortLabel: formatMonthShortLabel(key),
        posRevenue: 0,
        poRevenue: 0,
        totalRevenue: 0,
        posCount: 0,
        poCount: 0,
        txCount: 0,
      };
      buckets.push(bucket);
      bucketMap.set(key, bucket);
    }
  }

  for (const sale of sales) {
    const dateKey = extractUtcDateKey(sale.date);
    if (!dateKey) continue;
    const key = granularity === 'daily' ? dateKey : dateKey.slice(0, 7);
    const bucket = bucketMap.get(key);
    if (!bucket) continue;
    const rev = getOrderProductRevenue(sale);
    bucket.posRevenue += rev;
    bucket.totalRevenue += rev;
    bucket.posCount += 1;
    bucket.txCount += 1;
  }

  for (const po of preorders) {
    if (!po || po.status === 'Dibatalkan') continue;
    const dateKey = extractUtcDateKey(po.orderDate || po.dueDate);
    if (!dateKey) continue;
    const key = granularity === 'daily' ? dateKey : dateKey.slice(0, 7);
    const bucket = bucketMap.get(key);
    if (!bucket) continue;
    const rev = getOrderProductRevenue(po);
    bucket.poRevenue += rev;
    bucket.totalRevenue += rev;
    bucket.poCount += 1;
    bucket.txCount += 1;
  }

  const totalPosRevenue = buckets.reduce((sum, b) => sum + b.posRevenue, 0);
  const totalPoRevenue = buckets.reduce((sum, b) => sum + b.poRevenue, 0);
  const totalRevenue = totalPosRevenue + totalPoRevenue;
  const totalTransactions = buckets.reduce((sum, b) => sum + b.txCount, 0);
  const averageRevenue = buckets.length > 0 ? Math.round(totalRevenue / buckets.length) : 0;

  let peakBucket: RevenueTrendBucket | null = null;
  for (const b of buckets) {
    if (!peakBucket || b.totalRevenue > peakBucket.totalRevenue) {
      peakBucket = b;
    }
  }
  if (peakBucket && peakBucket.totalRevenue === 0) {
    peakBucket = null;
  }

  let latestVsPrevPct: number | null = null;
  if (buckets.length >= 2) {
    const latest = buckets[buckets.length - 1];
    const prev = buckets[buckets.length - 2];
    if (prev.totalRevenue > 0) {
      latestVsPrevPct = roundPct(((latest.totalRevenue - prev.totalRevenue) / prev.totalRevenue) * 100);
    }
  }

  return {
    granularity,
    buckets,
    totalRevenue,
    totalPosRevenue,
    totalPoRevenue,
    totalTransactions,
    averageRevenue,
    peakBucket,
    latestVsPrevPct,
  };
}

export function computeTopSellingProducts(params: {
  sales: Sale[];
  preorders: PreOrder[];
  products: Product[];
  ingredients: Ingredient[];
  sortBy?: TopSellingSortBy;
  limit?: number;
}): TopSellingProductItem[] {
  const { sales, preorders, products, ingredients, sortBy = 'qty', limit } = params;
  const productMap = new Map(products.map((p) => [p.id, p]));

  interface Acc {
    productId: string;
    name: string;
    qtySold: number;
    posQty: number;
    poQty: number;
    orderCount: number;
    totalRevenue: number;
  }

  const map = new Map<string, Acc>();

  const accumulateOrder = (
    order: { subtotal?: number; discount?: number; items?: Sale['items'] },
    source: 'pos' | 'po'
  ) => {
    const items = Array.isArray(order.items) ? order.items : [];
    const rawSubtotal = items.reduce(
      (sum, it) => sum + Math.max(0, Number(it.price) || 0) * Math.max(0, Number(it.qty) || 0),
      0
    );
    const discount = Math.max(0, Number(order.discount) || 0);
    const netRatio = rawSubtotal > 0 ? Math.max(0, rawSubtotal - discount) / rawSubtotal : 1;
    const seenInOrder = new Set<string>();

    for (const item of items) {
      const qty = Math.max(0, Number(item.qty) || 0);
      if (qty <= 0) continue;
      const key = item.id || item.name;
      const lineNetRevenue = Math.round(Math.max(0, Number(item.price) || 0) * qty * netRatio);

      const existing = map.get(key) || {
        productId: key,
        name: item.name || productMap.get(key)?.name || 'Produk',
        qtySold: 0,
        posQty: 0,
        poQty: 0,
        orderCount: 0,
        totalRevenue: 0,
      };

      existing.qtySold += qty;
      if (source === 'pos') existing.posQty += qty;
      else existing.poQty += qty;
      existing.totalRevenue += lineNetRevenue;
      if (!seenInOrder.has(key)) {
        existing.orderCount += 1;
        seenInOrder.add(key);
      }
      map.set(key, existing);
    }
  };

  for (const sale of sales) {
    accumulateOrder(sale, 'pos');
  }
  for (const po of preorders) {
    if (!po || po.status === 'Dibatalkan') continue;
    accumulateOrder(po, 'po');
  }

  const totalAllRevenue = Array.from(map.values()).reduce((sum, it) => sum + it.totalRevenue, 0);

  const items: TopSellingProductItem[] = Array.from(map.values()).map((acc) => {
    const product = productMap.get(acc.productId);
    const avgSellingPrice = acc.qtySold > 0 ? Math.round(acc.totalRevenue / acc.qtySold) : 0;
    const hasBom = Boolean(product?.bom && product.bom.length > 0);
    const actualBomCost = product
      ? Math.round(hasBom ? calculateBOMCost(product.bom, ingredients) : Number(product.cost) || 0)
      : 0;
    const estimatedTotalProfit = acc.totalRevenue - actualBomCost * acc.qtySold;
    const marginClass = classifyMarginStatus(
      product ? Number(product.price) || avgSellingPrice : avgSellingPrice,
      actualBomCost
    );

    return {
      productId: acc.productId,
      name: product?.name || acc.name,
      category: product?.category || 'Lainnya',
      image: product?.image || '',
      qtySold: acc.qtySold,
      posQty: acc.posQty,
      poQty: acc.poQty,
      orderCount: acc.orderCount,
      totalRevenue: acc.totalRevenue,
      avgSellingPrice,
      actualBomCost,
      estimatedTotalProfit,
      actualMarginPct: marginClass.marginPct,
      marginStatus: marginClass.status,
      revenueSharePct:
        totalAllRevenue > 0 ? roundPct((acc.totalRevenue / totalAllRevenue) * 100) : 0,
    };
  });

  items.sort((a, b) => {
    if (sortBy === 'revenue') {
      if (b.totalRevenue !== a.totalRevenue) return b.totalRevenue - a.totalRevenue;
      return b.qtySold - a.qtySold;
    }
    if (sortBy === 'profit') {
      if (b.estimatedTotalProfit !== a.estimatedTotalProfit) {
        return b.estimatedTotalProfit - a.estimatedTotalProfit;
      }
      return b.totalRevenue - a.totalRevenue;
    }
    if (b.qtySold !== a.qtySold) return b.qtySold - a.qtySold;
    return b.totalRevenue - a.totalRevenue;
  });

  return limit !== undefined && limit > 0 ? items.slice(0, limit) : items;
}
