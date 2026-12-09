import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Package,
  RefreshCw,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import type { Ingredient, PreOrder, Product, Sale } from '../../types/erp';
import {
  computeActualMarginReport,
  computeRevenueTrend,
  computeTopSellingProducts,
  type MarginStatus,
  type ProductMarginAnalysis,
  type RevenueGranularity,
  type TopSellingSortBy,
} from '../../utils/analyticsLogic';
import { formatRupiah, getProductFallbackImage } from '../../utils/format';

interface AnalyticsViewProps {
  products: Product[];
  ingredients: Ingredient[];
  sales: Sale[];
  preorders: PreOrder[];
  isMobileMode?: boolean;
  onEditProduct: (product: Product) => void;
  onOpenBOMModal: (product: Product) => void;
  onSyncProductCostsFromBOM: (productIds?: string[]) => void;
}

function getStatusColorClasses(status: MarginStatus): {
  text: string;
  surface: string;
  bar: string;
} {
  switch (status) {
    case 'loss':
      return {
        text: 'text-rose-700',
        surface: 'bg-rose-50 border-rose-200',
        bar: 'bg-rose-600',
      };
    case 'critical':
      return {
        text: 'text-rose-700',
        surface: 'bg-rose-50/80 border-rose-200',
        bar: 'bg-rose-500',
      };
    case 'thin':
      return {
        text: 'text-amber-800',
        surface: 'bg-amber-50 border-amber-200',
        bar: 'bg-amber-500',
      };
    default:
      return {
        text: 'text-emerald-700',
        surface: 'bg-emerald-50 border-emerald-200',
        bar: 'bg-emerald-600',
      };
  }
}

function formatCompactAxisRupiah(value: number): string {
  if (value <= 0) return 'Rp 0';
  if (value >= 1_000_000) {
    const jt = value / 1_000_000;
    return `Rp ${jt % 1 === 0 ? jt.toFixed(0) : jt.toFixed(1)} jt`;
  }
  if (value >= 1_000) {
    return `Rp ${Math.round(value / 1_000)} rb`;
  }
  return `Rp ${Math.round(value)}`;
}

function buildTopRoundedRectPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): string {
  const r = Math.max(0, Math.min(radius, width / 2, height));
  return [
    `M ${x} ${y + height}`,
    `L ${x} ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    `L ${x + width - r} ${y}`,
    `Q ${x + width} ${y} ${x + width} ${y + r}`,
    `L ${x + width} ${y + height}`,
    'Z',
  ].join(' ');
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  products,
  ingredients,
  sales,
  preorders,
  isMobileMode = false,
  onEditProduct,
  onOpenBOMModal,
  onSyncProductCostsFromBOM,
}) => {
  const [granularity, setGranularity] = useState<RevenueGranularity>('daily');
  const [selectedBucketKey, setSelectedBucketKey] = useState<string>('');
  const [topSortBy, setTopSortBy] = useState<TopSellingSortBy>('qty');
  const [marginFilter, setMarginFilter] = useState<'all' | 'alerts' | 'healthy'>('all');
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (e: MediaQueryListEvent) => setIsNarrowViewport(e.matches);
    setIsNarrowViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isCompactChart = isMobileMode || isNarrowViewport;

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const marginReport = useMemo(
    () => computeActualMarginReport(products, ingredients),
    [products, ingredients]
  );

  const chartPeriods = isCompactChart && granularity === 'daily' ? 7 : undefined;
  const dailyWindowLabel = isCompactChart ? '7 Hari' : '14 Hari';

  const trendReport = useMemo(
    () =>
      computeRevenueTrend({
        sales,
        preorders,
        granularity,
        periods: chartPeriods,
      }),
    [sales, preorders, granularity, chartPeriods]
  );

  useEffect(() => {
    if (trendReport.buckets.length === 0) {
      setSelectedBucketKey('');
      return;
    }
    const stillExists = trendReport.buckets.some((b) => b.key === selectedBucketKey);
    if (!stillExists) {
      const target =
        trendReport.peakBucket || trendReport.buckets[trendReport.buckets.length - 1];
      setSelectedBucketKey(target.key);
    }
  }, [trendReport, selectedBucketKey]);

  const activeBucket = useMemo(() => {
    if (trendReport.buckets.length === 0) return null;
    return (
      trendReport.buckets.find((b) => b.key === selectedBucketKey) ||
      trendReport.buckets[trendReport.buckets.length - 1]
    );
  }, [trendReport, selectedBucketKey]);

  const topProducts = useMemo(
    () =>
      computeTopSellingProducts({
        sales,
        preorders,
        products,
        ingredients,
        sortBy: topSortBy,
        limit: 10,
      }),
    [sales, preorders, products, ingredients, topSortBy]
  );

  const filteredMarginItems = useMemo(() => {
    if (marginFilter === 'alerts') return marginReport.alertItems;
    if (marginFilter === 'healthy') {
      return marginReport.items.filter((i) => !i.needsAttention);
    }
    return marginReport.items;
  }, [marginReport, marginFilter]);

  const erodedHealthyCount = useMemo(
    () => marginReport.alertItems.filter((i) => i.status === 'healthy').length,
    [marginReport.alertItems]
  );

  // SVG Chart Metrics
  const maxBucketTotal = useMemo(() => {
    const rawMax = Math.max(0, ...trendReport.buckets.map((b) => b.totalRevenue));
    if (rawMax <= 0) return 100000;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const normalized = rawMax / magnitude;
    const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
    return nice * magnitude;
  }, [trendReport.buckets]);

  const svgWidth = isCompactChart ? 360 : 760;
  const svgHeight = isCompactChart ? 210 : 230;
  const padLeft = isCompactChart ? 54 : 72;
  const padRight = isCompactChart ? 10 : 18;
  const padTop = 18;
  const padBottom = 36;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;
  const barSlotWidth =
    trendReport.buckets.length > 0 ? plotWidth / trendReport.buckets.length : plotWidth;
  const barWidth = Math.min(44, Math.max(14, barSlotWidth * 0.56));

  const topWinner = topProducts[0] || null;
  const outdatedIds = useMemo(
    () => marginReport.items.filter((i) => i.isCostOutdated).map((i) => i.productId),
    [marginReport.items]
  );

  const renderMarginAction = (item: ProductMarginAnalysis) => {
    const prod = productMap.get(item.productId);
    if (!prod) return null;
    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {item.isCostOutdated && (
          <button
            type="button"
            onClick={() => onSyncProductCostsFromBOM([item.productId])}
            className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-semibold whitespace-nowrap transition"
          >
            Sinkron HPP
          </button>
        )}
        <button
          type="button"
          onClick={() => onOpenBOMModal(prod)}
          className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-semibold whitespace-nowrap transition"
        >
          Resep BOM
        </button>
        <button
          type="button"
          onClick={() => onEditProduct(prod)}
          className="px-2.5 py-1 rounded-lg bg-bakery-600 hover:bg-bakery-700 text-white text-[11px] font-semibold whitespace-nowrap transition"
        >
          Edit Harga
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* KPI Strip */}
      <div
        className={`grid gap-2.5 sm:gap-3.5 ${
          isMobileMode ? 'grid-cols-2' : 'grid-cols-2 xl:grid-cols-4'
        }`}
      >
        <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-stone-200/80 tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] sm:text-xs font-semibold text-stone-500">
              Omzet {granularity === 'daily' ? dailyWindowLabel : '6 Bulan'}
            </p>
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-base sm:text-2xl font-extrabold text-stone-900 mt-1">
            {formatRupiah(trendReport.totalRevenue)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-stone-500 mt-0.5 leading-snug">
            {trendReport.totalTransactions} trx (POS {formatRupiah(trendReport.totalPosRevenue)} · PO{' '}
            {formatRupiah(trendReport.totalPoRevenue)})
          </p>
        </div>

        <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-stone-200/80 tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] sm:text-xs font-semibold text-stone-500">
              Rata-rata Margin Aktual
            </p>
            <BarChart3 className="w-4 h-4 text-bakery-600 shrink-0" />
          </div>
          <p className="text-base sm:text-2xl font-extrabold text-stone-900 mt-1">
            {marginReport.summary.averageMarginPct}%
          </p>
          <p className="text-[10px] sm:text-[11px] text-stone-500 mt-0.5 leading-snug">
            {marginReport.summary.bomProductsCount} dari {marginReport.summary.totalProducts} produk
            memakai HPP BOM
          </p>
        </div>

        <div
          className={`rounded-2xl p-3.5 sm:p-4 border tabular-nums ${
            marginReport.summary.alertCount > 0
              ? 'bg-rose-50/90 border-rose-200'
              : 'bg-emerald-50/90 border-emerald-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p
              className={`text-[11px] sm:text-xs font-semibold ${
                marginReport.summary.alertCount > 0 ? 'text-rose-800' : 'text-emerald-800'
              }`}
            >
              Alert Margin Produk
            </p>
            {marginReport.summary.alertCount > 0 ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
          </div>
          <p
            className={`text-base sm:text-2xl font-extrabold mt-1 ${
              marginReport.summary.alertCount > 0 ? 'text-rose-900' : 'text-emerald-900'
            }`}
          >
            {marginReport.summary.alertCount} Produk
          </p>
          <p
            className={`text-[10px] sm:text-[11px] mt-0.5 leading-snug ${
              marginReport.summary.alertCount > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {marginReport.summary.alertCount > 0
              ? `Rugi ${marginReport.summary.lossCount} · Kritis ${marginReport.summary.criticalCount} · Menipis ${marginReport.summary.thinCount}${erodedHealthyCount > 0 ? ` · Tergerus ${erodedHealthyCount}` : ''}`
              : 'Semua produk di zona margin sehat (>=25%)'}
          </p>
        </div>

        <div className="bg-bakery-50 rounded-2xl p-3.5 sm:p-4 border border-bakery-200 tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] sm:text-xs font-semibold text-bakery-800">
              Produk Terlaris #1
            </p>
            <Package className="w-4 h-4 text-bakery-700 shrink-0" />
          </div>
          <p className="text-sm sm:text-lg font-extrabold text-bakery-950 mt-1 truncate">
            {topWinner ? topWinner.name : 'Belum ada data'}
          </p>
          <p className="text-[10px] sm:text-[11px] text-bakery-700 mt-0.5 leading-snug">
            {topWinner
              ? `${topWinner.qtySold} pcs terjual · ${formatRupiah(topWinner.totalRevenue)}`
              : 'Catat transaksi POS atau PO terlebih dahulu'}
          </p>
        </div>
      </div>

      {/* Grafik Tren Omzet Harian / Bulanan */}
      <section
        aria-label="Grafik Tren Omzet Harian dan Bulanan"
        className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
              Grafik Tren Omzet {granularity === 'daily' ? 'Harian' : 'Bulanan'}
            </h3>
            <p className="text-[11px] text-stone-500 tabular-nums">
              Gabungan penjualan POS langsung dan Pre-Order aktif (di luar PO dibatalkan)
              {trendReport.peakBucket
                ? ` · Puncak ${trendReport.peakBucket.label}: ${formatRupiah(trendReport.peakBucket.totalRevenue)}`
                : ''}
            </p>
          </div>

            <div
              role="group"
              aria-label="Periode grafik omzet"
              className="inline-flex flex-wrap rounded-xl bg-stone-100 p-1 border border-stone-200/70 self-start sm:self-auto max-w-full"
            >
              <button
                type="button"
                onClick={() => setGranularity('daily')}
                aria-pressed={granularity === 'daily'}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                  granularity === 'daily'
                    ? 'bg-stone-900 text-white shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Harian ({dailyWindowLabel})
              </button>
              <button
                type="button"
                onClick={() => setGranularity('monthly')}
                aria-pressed={granularity === 'monthly'}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                  granularity === 'monthly'
                    ? 'bg-stone-900 text-white shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Bulanan (6 Bulan)
              </button>
            </div>
        </div>

        <div className="p-4 sm:p-5 space-y-3">
          {/* Legend + Active Bucket Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-4 text-[11px] font-semibold text-stone-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                <span>POS Kasir</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-bakery-600 inline-block" />
                <span>Pre-Order (PO)</span>
              </span>
            </div>

            {activeBucket && (
              <div className="text-[11px] text-stone-700 bg-stone-50 border border-stone-200/80 rounded-xl px-3 py-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                <span className="font-bold text-stone-900">{activeBucket.label}</span>
                <span aria-hidden="true" className="text-stone-400">
                  ·
                </span>
                <span>
                  POS: <strong className="text-emerald-700">{formatRupiah(activeBucket.posRevenue)}</strong> ({activeBucket.posCount})
                </span>
                <span aria-hidden="true" className="text-stone-400">
                  ·
                </span>
                <span>
                  PO: <strong className="text-bakery-700">{formatRupiah(activeBucket.poRevenue)}</strong> ({activeBucket.poCount})
                </span>
                <span aria-hidden="true" className="text-stone-400">
                  ·
                </span>
                <span>
                  Total: <strong className="text-stone-900">{formatRupiah(activeBucket.totalRevenue)}</strong>
                </span>
              </div>
            )}
          </div>

          {/* Responsive SVG Stacked Column Chart */}
          <div className="w-full overflow-x-auto pb-1">
            <svg
              role="img"
              aria-label={`Grafik batang omzet ${granularity === 'daily' ? 'harian' : 'bulanan'}`}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className={`w-full h-auto select-none ${isCompactChart ? 'min-w-0' : 'min-w-[540px]'}`}
            >
              {/* Horizontal Grid Lines & Y-Axis Labels */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padTop + plotHeight * (1 - ratio);
                const val = maxBucketTotal * ratio;
                return (
                  <g key={ratio}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgWidth - padRight}
                      y2={y}
                      stroke={ratio === 0 ? '#d6d3d1' : '#e7e5e4'}
                      strokeDasharray={ratio === 0 ? undefined : '4 4'}
                      strokeWidth={1}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      fill="#78716c"
                      fontSize="10"
                      fontWeight="600"
                    >
                      {formatCompactAxisRupiah(val)}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {trendReport.buckets.map((bucket, idx) => {
                const slotX = padLeft + idx * barSlotWidth;
                const x = slotX + (barSlotWidth - barWidth) / 2;
                const posH =
                  maxBucketTotal > 0 ? (bucket.posRevenue / maxBucketTotal) * plotHeight : 0;
                const poH =
                  maxBucketTotal > 0 ? (bucket.poRevenue / maxBucketTotal) * plotHeight : 0;
                const totalH = posH + poH;
                const baseY = padTop + plotHeight;
                const posY = baseY - posH;
                const poY = posY - poH;
                const isSelected = activeBucket?.key === bucket.key;
                const showTick =
                  granularity === 'monthly' ||
                  trendReport.buckets.length <= 10 ||
                  idx % 2 === 0 ||
                  idx === trendReport.buckets.length - 1;

                return (
                  <g
                    key={bucket.key}
                    role="button"
                    tabIndex={0}
                    aria-label={`${bucket.label}: Total ${formatRupiah(bucket.totalRevenue)}`}
                    onClick={() => setSelectedBucketKey(bucket.key)}
                    onMouseEnter={() => setSelectedBucketKey(bucket.key)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedBucketKey(bucket.key);
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    {/* Invisible wider hit target */}
                    <rect
                      x={slotX + 2}
                      y={padTop}
                      width={Math.max(4, barSlotWidth - 4)}
                      height={plotHeight + 24}
                      fill={isSelected ? 'rgba(196, 98, 43, 0.06)' : 'transparent'}
                      rx={6}
                    />

                    {/* Empty baseline stub */}
                    {totalH <= 0 ? (
                      <rect
                        x={x}
                        y={baseY - 3}
                        width={barWidth}
                        height={3}
                        rx={1.5}
                        fill="#e7e5e4"
                      />
                    ) : (
                      <>
                        {posH > 0 &&
                          (poH > 0 ? (
                            <rect
                              x={x}
                              y={posY}
                              width={barWidth}
                              height={posH}
                              fill={isSelected ? '#047857' : '#059669'}
                            />
                          ) : (
                            <path
                              d={buildTopRoundedRectPath(x, posY, barWidth, posH, 4)}
                              fill={isSelected ? '#047857' : '#059669'}
                            />
                          ))}
                        {poH > 0 && (
                          <path
                            d={buildTopRoundedRectPath(x, poY, barWidth, poH, 4)}
                            fill={isSelected ? '#a74d23' : '#c4622b'}
                          />
                        )}
                      </>
                    )}

                    {/* X-axis label */}
                    {showTick && (
                      <text
                        x={slotX + barSlotWidth / 2}
                        y={svgHeight - 12}
                        textAnchor="middle"
                        fill={isSelected ? '#1c1917' : '#78716c'}
                        fontSize="10"
                        fontWeight={isSelected ? '700' : '500'}
                      >
                        {bucket.shortLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {trendReport.totalRevenue === 0 && (
            <p className="text-center text-xs text-stone-400 pb-1">
              Belum ada omzet tercatat pada rentang{' '}
              {granularity === 'daily' ? dailyWindowLabel.toLowerCase() : '6 bulan'} terakhir.
            </p>
          )}
        </div>
      </section>

      {/* Main Split: Top Selling Products & Margin Summary */}
      <div
        className={`grid gap-4 sm:gap-5 ${
          isMobileMode ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
        }`}
      >
        {/* Top Selling Products */}
        <section
          aria-label="Daftar Produk Terlaris"
          className={`${
            isMobileMode ? '' : 'lg:col-span-12'
          } bg-white rounded-2xl border border-stone-200/80 overflow-hidden`}
        >
          <div className="px-4 sm:px-5 py-3.5 border-b border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h3 className="font-bold text-stone-900 text-xs sm:text-sm">Produk Terlaris</h3>
              <p className="text-[11px] text-stone-500">
                Peringkat penjualan gabungan POS &amp; Pre-Order beserta estimasi margin aktual
              </p>
            </div>
            <div
              role="group"
              aria-label="Urutkan produk terlaris"
              className="inline-flex flex-wrap rounded-xl bg-stone-100 p-1 border border-stone-200/70 self-start sm:self-auto max-w-full"
            >
              <button
                type="button"
                onClick={() => setTopSortBy('qty')}
                aria-pressed={topSortBy === 'qty'}
                className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                  topSortBy === 'qty'
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Terlaris (Qty)
              </button>
              <button
                type="button"
                onClick={() => setTopSortBy('revenue')}
                aria-pressed={topSortBy === 'revenue'}
                className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                  topSortBy === 'revenue'
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Omzet Tertinggi
              </button>
              <button
                type="button"
                onClick={() => setTopSortBy('profit')}
                aria-pressed={topSortBy === 'profit'}
                className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                  topSortBy === 'profit'
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Laba Tertinggi
              </button>
            </div>
          </div>

          {topProducts.length === 0 ? (
            <p className="p-6 text-center text-xs text-stone-400">
              Belum ada produk terjual dari POS maupun Pre-Order.
            </p>
          ) : (
            <>
              {/* Mobile Top Selling Cards */}
              <div className={`${isMobileMode ? 'divide-y divide-stone-100' : 'divide-y divide-stone-100 md:hidden'}`}>
                {topProducts.map((item, idx) => {
                  const statusStyle = getStatusColorClasses(item.marginStatus);
                  const fallback = getProductFallbackImage(item.name, item.category);
                  return (
                    <div key={item.productId} className="p-3.5 space-y-2 tabular-nums">
                      <div className="flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-lg bg-stone-100 text-stone-700 text-[11px] font-extrabold flex items-center justify-center shrink-0">
                          #{idx + 1}
                        </span>
                        <img
                          src={item.image || fallback}
                          onError={(e) => {
                            e.currentTarget.src = fallback;
                          }}
                          referrerPolicy="no-referrer"
                          alt={item.name}
                          className="w-9 h-9 rounded-lg object-cover border border-stone-200 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-xs text-stone-900 truncate">{item.name}</p>
                          <p className="text-[10px] text-stone-500">
                            {item.qtySold} pcs (POS {item.posQty} · PO {item.poQty}) · {item.revenueSharePct}% omzet
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="text-stone-600">
                          Omzet: <strong className="text-stone-900">{formatRupiah(item.totalRevenue)}</strong>
                        </span>
                        <span className={`font-bold ${statusStyle.text}`}>
                          Laba {formatRupiah(item.estimatedTotalProfit)} ({item.actualMarginPct}%)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Top Selling Table */}
              <div className={`${isMobileMode ? 'hidden' : 'hidden md:block'} overflow-x-auto`}>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-stone-50 text-[11px] text-stone-500 border-b border-stone-200">
                      <th className="py-3 px-5 font-semibold w-12">Rank</th>
                      <th className="py-3 px-4 font-semibold">Produk</th>
                      <th className="py-3 px-4 font-semibold text-right">Terjual</th>
                      <th className="py-3 px-4 font-semibold text-right">Omzet Kontribusi</th>
                      <th className="py-3 px-4 font-semibold text-right">HPP BOM / Pcs</th>
                      <th className="py-3 px-5 font-semibold text-right">Estimasi Laba &amp; Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 tabular-nums">
                    {topProducts.map((item, idx) => {
                      const statusStyle = getStatusColorClasses(item.marginStatus);
                      const fallback = getProductFallbackImage(item.name, item.category);
                      return (
                        <tr key={item.productId} className="hover:bg-stone-50">
                          <td className="py-3 px-5 text-xs font-extrabold text-stone-700">
                            #{idx + 1}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <img
                                src={item.image || fallback}
                                onError={(e) => {
                                  e.currentTarget.src = fallback;
                                }}
                                referrerPolicy="no-referrer"
                                alt={item.name}
                                className="w-9 h-9 rounded-lg object-cover border border-stone-200 shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-bold text-xs text-stone-900 truncate">{item.name}</p>
                                <p className="text-[11px] text-stone-400">
                                  {item.category} · {item.orderCount} transaksi
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <p className="text-xs font-extrabold text-stone-900">{item.qtySold} pcs</p>
                            <p className="text-[10px] text-stone-400">
                              POS {item.posQty} · PO {item.poQty}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <p className="text-xs font-bold text-stone-900">
                              {formatRupiah(item.totalRevenue)}
                            </p>
                            <p className="text-[10px] text-stone-400">{item.revenueSharePct}% porsi</p>
                          </td>
                          <td className="py-3 px-4 text-right text-xs text-stone-600">
                            {formatRupiah(item.actualBomCost)}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <p className={`text-xs font-extrabold ${statusStyle.text}`}>
                              {formatRupiah(item.estimatedTotalProfit)}
                            </p>
                            <p className={`text-[10px] font-semibold ${statusStyle.text}`}>
                              Margin {item.actualMarginPct}%
                            </p>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Analitik Margin Aktual & Alert HPP BOM */}
      <section
        aria-label="Analitik Margin Aktual dan Alert HPP BOM"
        className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-stone-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
              Analitik Margin Aktual (HPP BOM Terkini vs Harga Jual)
            </h3>
            <p className="text-[11px] text-stone-500">
              Menggunakan harga bahan baku terbaru dari Nota Pembelian · Alert otomatis aktif jika
              margin &lt; 25% atau HPP naik signifikan
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Filter status margin produk"
              className="inline-flex flex-wrap rounded-xl bg-stone-100 p-1 border border-stone-200/70 max-w-full"
            >
              <button
                type="button"
                onClick={() => setMarginFilter('all')}
                aria-pressed={marginFilter === 'all'}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                  marginFilter === 'all'
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Semua ({marginReport.summary.totalProducts})
              </button>
              <button
                type="button"
                onClick={() => setMarginFilter('alerts')}
                aria-pressed={marginFilter === 'alerts'}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                  marginFilter === 'alerts'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Perlu Alert ({marginReport.summary.alertCount})
              </button>
              <button
                type="button"
                onClick={() => setMarginFilter('healthy')}
                aria-pressed={marginFilter === 'healthy'}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                  marginFilter === 'healthy'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Sehat ({marginReport.summary.totalProducts - marginReport.summary.alertCount})
              </button>
            </div>

            {outdatedIds.length > 0 && (
              <button
                type="button"
                onClick={() => onSyncProductCostsFromBOM(outdatedIds)}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sinkron HPP BOM ({outdatedIds.length})</span>
              </button>
            )}
          </div>
        </div>

        {filteredMarginItems.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">
            {marginFilter === 'alerts'
              ? 'Tidak ada produk yang mengalami penipisan margin saat ini.'
              : 'Belum ada produk pada filter ini.'}
          </div>
        ) : (
          <>
            {/* Mobile Margin Cards */}
            <div className={`${isMobileMode ? 'divide-y divide-stone-100' : 'divide-y divide-stone-100 md:hidden'}`}>
              {filteredMarginItems.map((item) => {
                const isErodedHealthy = item.status === 'healthy' && item.needsAttention;
                const statusStyle = getStatusColorClasses(item.status);
                const displayStatusText = isErodedHealthy ? 'Tergerus' : item.statusLabel;
                const displayStatusClass = isErodedHealthy ? 'text-amber-700' : statusStyle.text;
                const topDriver = item.bomDrivers[0];
                return (
                  <div key={item.productId} className="p-3.5 space-y-2.5 tabular-nums">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-xs text-stone-900 truncate">{item.name}</p>
                        <p className="text-[11px] text-stone-500">
                          Jual {formatRupiah(item.sellingPrice)} · HPP BOM{' '}
                          <strong className="text-stone-800">{formatRupiah(item.actualBomCost)}</strong>
                        </p>
                      </div>
                      <span className={`text-xs font-extrabold shrink-0 ${displayStatusClass}`}>
                        {displayStatusText} ({item.actualMarginPct}%)
                      </span>
                    </div>

                    <div className="text-[11px] text-stone-600 space-y-0.5">
                      <p>{item.reason}</p>
                      {item.isCostOutdated && (
                        <p className="text-amber-800 font-semibold">
                          HPP Katalog {formatRupiah(item.catalogCost)} · Selisih{' '}
                          {item.costDeltaRp >= 0 ? '+' : ''}
                          {formatRupiah(item.costDeltaRp)}
                        </p>
                      )}
                      {topDriver && (
                        <p className="text-stone-500">
                          Pemicu biaya: {topDriver.name} ({formatRupiah(topDriver.lineCost)} ·{' '}
                          {topDriver.sharePct}%)
                        </p>
                      )}
                    </div>

                    {renderMarginAction(item)}
                  </div>
                );
              })}
            </div>

            {/* Desktop Margin Table */}
            <div className={`${isMobileMode ? 'hidden' : 'hidden md:block'} overflow-x-auto`}>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-stone-50 text-[11px] text-stone-500 border-b border-stone-200">
                    <th className="py-3 px-5 font-semibold">Produk &amp; Pemicu Biaya</th>
                    <th className="py-3 px-4 font-semibold text-right">Harga Jual</th>
                    <th className="py-3 px-4 font-semibold text-right">HPP Katalog</th>
                    <th className="py-3 px-4 font-semibold text-right">HPP Aktual (BOM)</th>
                    <th className="py-3 px-4 font-semibold text-right">Margin Aktual</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-5 font-semibold text-right">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 tabular-nums">
                  {filteredMarginItems.map((item) => {
                    const isErodedHealthy = item.status === 'healthy' && item.needsAttention;
                    const statusStyle = getStatusColorClasses(item.status);
                    const displayStatusText = isErodedHealthy
                      ? `Tergerus (-${item.marginDropPctPoints}%)`
                      : item.statusLabel;
                    const displayStatusClass = isErodedHealthy ? 'text-amber-700' : statusStyle.text;
                    const topDriver = item.bomDrivers[0];
                    return (
                      <tr key={item.productId} className="hover:bg-stone-50">
                        <td className="py-3 px-5">
                          <p className="font-bold text-xs text-stone-900">{item.name}</p>
                          <p className="text-[11px] text-stone-500">
                            {item.hasBom
                              ? topDriver
                                ? `Pemicu utama: ${topDriver.name} (${formatRupiah(topDriver.lineCost)} / ${topDriver.sharePct}%)`
                                : `${item.bomCount} bahan BOM`
                              : 'Belum ada resep BOM (memakai HPP katalog)'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right text-xs font-bold text-stone-900 whitespace-nowrap">
                          {formatRupiah(item.sellingPrice)}
                        </td>
                        <td className="py-3 px-4 text-right text-xs text-stone-500 whitespace-nowrap">
                          {formatRupiah(item.catalogCost)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <p className="text-xs font-extrabold text-stone-900">
                            {formatRupiah(item.actualBomCost)}
                          </p>
                          {item.isCostOutdated && (
                            <p
                              className={`text-[10px] font-semibold ${
                                item.costDeltaRp > 0 ? 'text-rose-600' : 'text-emerald-700'
                              }`}
                            >
                              {item.costDeltaRp > 0 ? '+' : ''}
                              {formatRupiah(item.costDeltaRp)} vs katalog
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <p className={`text-xs font-extrabold ${displayStatusClass}`}>
                            {formatRupiah(item.actualMarginRp)}
                          </p>
                          <p className={`text-[10px] font-semibold ${displayStatusClass}`}>
                            {item.actualMarginPct}%
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            {item.status === 'healthy' && !item.needsAttention ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <AlertTriangle
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  item.status === 'thin' || isErodedHealthy
                                    ? 'text-amber-600'
                                    : 'text-rose-600'
                                }`}
                              />
                            )}
                            <div>
                              <p className={`text-xs font-bold ${displayStatusClass}`}>
                                {displayStatusText}
                              </p>
                              <p className="text-[10px] text-stone-500 max-w-[200px] truncate">
                                {item.reason}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-5 text-right">{renderMarginAction(item)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="px-4 sm:px-5 py-2.5 bg-stone-50 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>
              Batas evaluasi: Rugi (&le;0%) · Kritis (&lt;15%) · Menipis (15%–24,9%) · Sehat
              (&ge;25%)
            </span>
          </span>
        </div>
      </section>
    </div>
  );
};
