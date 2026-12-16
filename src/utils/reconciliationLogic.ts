import type { CashflowEntry, PreOrder, Sale } from '../types/erp';
import {
  type CashflowMutationPayload,
  type GopayComparePeriod,
  normalizePOPayments,
  safeText,
} from './erpLogic';

export interface MerchantStatementRow {
  id: string;
  date: string; // YYYY-MM-DD
  refId: string;
  note: string;
  status: string;
  grossAmount: number;
  mdrAmount: number;
  netAmount: number;
  isSuccess: boolean;
  source: 'csv' | 'manual';
}

export interface MerchantColumnMapping {
  dateCol: number;
  refCol: number;
  noteCol: number;
  grossCol: number;
  mdrCol: number;
  netCol: number;
  statusCol: number;
}

export interface DelimitedParseResult {
  headers: string[];
  rows: string[][];
  delimiter: ',' | ';' | '\t';
}

export type MerchantMatchStatus =
  | 'matched_cashflow'
  | 'matched_order_only'
  | 'unmatched'
  | 'skipped_status';

export interface ReconciledMerchantItem {
  row: MerchantStatementRow;
  status: MerchantMatchStatus;
  matchedLabel?: string;
  matchedEntryId?: string;
  alreadyRecordedInCashflow: boolean;
}

export interface GoPayExpenseCategorySummary {
  category: string;
  count: number;
  total: number;
}

export interface GoPayExpensePullResult {
  items: CashflowEntry[];
  total: number;
  count: number;
  recordedMdrTotal: number;
  byCategory: GoPayExpenseCategorySummary[];
}

export interface UnmatchedSystemInflow {
  id: string;
  date: string;
  category: string;
  note: string;
  amount: number;
}

export interface BankReconciliationResult {
  merchantItems: ReconciledMerchantItem[];
  merchantActiveCount: number;
  merchantSkippedCount: number;
  merchantGrossTotal: number;
  merchantMdrTotal: number;
  merchantNetTotal: number;
  matchedCount: number;
  unrecordedMerchantCount: number;
  unrecordedMerchantTotal: number;
  expenses: GoPayExpensePullResult;
  reconciledNetBalance: number;
  cashflowPeriodIn: number;
  cashflowPeriodOut: number;
  cashflowPeriodNet: number;
  cashflowAllNet: number;
  reconciledVsPeriodCashflowDiff: number;
  reconciledVsAllCashflowDiff: number;
  actualWalletInput: number | null;
  actualWalletDiff: number | null;
  unrecordedMdrGap: number;
  unmatchedSystemInflows: UnmatchedSystemInflow[];
}

export const SAMPLE_GOPAY_MERCHANT_CSV = [
  'Tanggal Transaksi,ID Transaksi,Keterangan,Metode,Gross Amount,MDR / Biaya Layanan,Net Settlement,Status',
  `${toLocalYMD(new Date())},GPM-20260401-01,Order QRIS Etalase Pagi,QRIS,150000,1050,148950,Berhasil`,
  `${toLocalYMD(new Date())},GPM-20260401-02,Pelunasan PO Salt Bread,QRIS,240000,1680,238320,Berhasil`,
  `${toLocalYMD(new Date())},GPM-20260401-03,Penjualan Croissant Box,QRIS,110000,770,109230,Settlement`,
].join('\n');

export function toLocalYMD(dateInput: string | Date): string {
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

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

export function parseFlexibleDateToYMD(raw: string): string {
  const s = safeText(raw, '').replace(/^\uFEFF/, '').trim();
  if (!s) return '';

  // ISO or YYYY-MM-DD or YYYY/MM/DD (with optional time)
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY (with optional time)
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[\s,T].*)?$/.exec(s);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    // Indonesia standard DD/MM/YYYY; flip only if second > 12 and first <= 12
    const day = second > 12 && first <= 12 ? second : first;
    const month = second > 12 && first <= 12 ? first : second;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // DD MMM YYYY or DD-MMM-YYYY (Indonesian / English month name)
  const textMatch = /^(\d{1,2})[\s-]+([A-Za-z]+)[\s-]+(\d{4})(?:[\s,].*)?$/.exec(s);
  if (textMatch) {
    const day = Number(textMatch[1]);
    const month = MONTH_MAP[textMatch[2].toLowerCase()];
    const year = Number(textMatch[3]);
    if (month && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return toLocalYMD(parsed);
  }
  return '';
}

export function parseIndoMoney(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw) : 0;
  }
  let s = safeText(raw, '').trim();
  if (!s) return 0;

  const isNegative = s.startsWith('-') || s.startsWith('(') || /-\s*rp/i.test(s);
  s = s.replace(/rp/gi, '').replace(/[()\s-]/g, '').trim();
  if (!s) return 0;

  const hasDot = s.includes('.');
  const hasComma = s.includes(',');

  if (hasDot && hasComma) {
    const lastDot = s.lastIndexOf('.');
    const lastComma = s.lastIndexOf(',');
    if (lastComma > lastDot) {
      // 125.000,50 -> Indonesian format
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      // 125,000.50 -> US format
      s = s.replace(/,/g, '');
    }
  } else if (hasDot) {
    const parts = s.split('.');
    const allThreeAfterFirst = parts.slice(1).every((p) => p.length === 3);
    if (parts.length > 2 || allThreeAfterFirst) {
      s = s.replace(/\./g, '');
    }
  } else if (hasComma) {
    const parts = s.split(',');
    const allThreeAfterFirst = parts.slice(1).every((p) => p.length === 3);
    if (parts.length > 2 || allThreeAfterFirst) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
  }

  const num = Number(s.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round(num);
  return isNegative ? -rounded : rounded;
}

function splitDelimitedLine(line: string, delimiter: ',' | ';' | '\t'): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  result.push(current.trim());
  return result;
}

function detectDelimiter(sampleLines: string[]): ',' | ';' | '\t' {
  const candidates: Array<',' | ';' | '\t'> = ['\t', ';', ','];
  let best: ',' | ';' | '\t' = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = sampleLines.map((l) => splitDelimitedLine(l, delim).length);
    const first = counts[0] || 0;
    if (first <= 1) continue;
    const consistent = counts.filter((c) => c === first).length;
    const score = first * 10 + consistent;
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }
  return best;
}

export function parseDelimitedTable(rawText: string): DelimitedParseResult {
  const cleaned = safeText(rawText, '').replace(/^\uFEFF/, '');
  const rawLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (rawLines.length === 0) {
    return { headers: [], rows: [], delimiter: ',' };
  }

  const delimiter = detectDelimiter(rawLines.slice(0, 5));
  const parsedLines = rawLines.map((line) => splitDelimitedLine(line, delimiter));
  const headers = parsedLines[0] || [];
  const rows = parsedLines.slice(1).filter((r) => r.some((cell) => cell.trim() !== ''));

  return {
    headers,
    rows,
    delimiter,
  };
}

export function inferMerchantColumnMapping(headers: string[]): MerchantColumnMapping {
  const lower = headers.map((h) => h.trim().toLowerCase());
  const findCol = (patterns: RegExp[], exclude: number[] = []): number => {
    for (const pat of patterns) {
      const idx = lower.findIndex((h, i) => !exclude.includes(i) && pat.test(h));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const dateCol = findCol([/tanggal|tgl|waktu|settlement.*date|created|date|time/]);
  const statusCol = findCol([/status|state|keadaan/], [dateCol]);
  const mdrCol = findCol([/\bmdr\b|biaya|fee|potongan|komisi|admin/], [dateCol, statusCol]);
  const netCol = findCol(
    [/\bnet\b|bersih|cair|settlement.*amount|diterima|payout/],
    [dateCol, statusCol, mdrCol]
  );
  const grossCol = findCol(
    [/gross|kotor|nominal|jumlah|amount|total|nilai|kredit|credit|pemasukan/],
    [dateCol, statusCol, mdrCol, netCol]
  );
  const refCol = findCol(
    [/id transaksi|transaction.*id|order.*id|invoice|referensi|\bref\b|\btrx\b|kode/],
    [dateCol, statusCol, mdrCol, netCol, grossCol]
  );
  const noteCol = findCol(
    [/keterangan|catatan|deskripsi|description|note|customer|pelanggan|outlet|produk|metode/],
    [dateCol, statusCol, mdrCol, netCol, grossCol, refCol]
  );

  return {
    dateCol,
    refCol,
    noteCol,
    grossCol,
    mdrCol,
    netCol,
    statusCol,
  };
}

export function isMerchantStatusSuccessful(statusRaw: string): boolean {
  const s = safeText(statusRaw, '').trim().toLowerCase();
  if (!s) return true;
  if (
    s.includes('gagal') ||
    s.includes('fail') ||
    s.includes('batal') ||
    s.includes('cancel') ||
    s.includes('expired') ||
    s.includes('kadaluarsa') ||
    s.includes('refund') ||
    s.includes('void') ||
    s.includes('pending') ||
    s.includes('menunggu')
  ) {
    return false;
  }
  return true;
}

export function mapMerchantRows(params: {
  rows: string[][];
  mapping: MerchantColumnMapping;
  fallbackDate?: string;
}): MerchantStatementRow[] {
  const fallbackYmd = toLocalYMD(params.fallbackDate || new Date());
  const out: MerchantStatementRow[] = [];

  params.rows.forEach((cols, idx) => {
    const getCell = (colIdx: number) => (colIdx >= 0 && colIdx < cols.length ? cols[colIdx] : '');

    const rawDate = getCell(params.mapping.dateCol);
    const date = parseFlexibleDateToYMD(rawDate) || fallbackYmd;
    const rawRef = getCell(params.mapping.refCol).trim();
    const rawNote = getCell(params.mapping.noteCol).trim();
    const status = getCell(params.mapping.statusCol).trim() || 'Berhasil';

    let gross = params.mapping.grossCol >= 0 ? Math.abs(parseIndoMoney(getCell(params.mapping.grossCol))) : 0;
    let mdr = params.mapping.mdrCol >= 0 ? Math.abs(parseIndoMoney(getCell(params.mapping.mdrCol))) : 0;
    let net = params.mapping.netCol >= 0 ? Math.abs(parseIndoMoney(getCell(params.mapping.netCol))) : 0;

    if (gross === 0 && net > 0) {
      gross = net + mdr;
    } else if (net === 0 && gross > 0) {
      net = Math.max(0, gross - mdr);
    } else if (gross > 0 && net > 0 && params.mapping.mdrCol < 0) {
      mdr = Math.max(0, gross - net);
    }

    if (gross === 0 && net === 0) return;

    const refId = rawRef || `GPM-${date.replace(/-/g, '')}-${String(idx + 1).padStart(2, '0')}`;
    out.push({
      id: `MR-${date}-${idx}-${refId.slice(0, 12)}`,
      date,
      refId,
      note: rawNote || 'Transaksi GoPay Merchant',
      status,
      grossAmount: gross,
      mdrAmount: mdr,
      netAmount: net,
      isSuccess: isMerchantStatusSuccessful(status),
      source: 'csv',
    });
  });

  return out;
}

function matchesPeriodYmd(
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

function isMdrCategoryOrNote(category: string, note: string): boolean {
  const combined = `${category} ${note}`.toLowerCase();
  return (
    combined.includes('mdr') ||
    combined.includes('biaya layanan qris') ||
    combined.includes('potongan gopay') ||
    combined.includes('fee gopay')
  );
}

export function extractGoPayExpenses(params: {
  cashflow: CashflowEntry[];
  period?: GopayComparePeriod;
  customStart?: string;
  customEnd?: string;
  referenceDate?: Date;
}): GoPayExpensePullResult {
  const period = params.period || 'all';
  const customStart = safeText(params.customStart, '').trim();
  const customEnd = safeText(params.customEnd, '').trim();
  const ref = params.referenceDate || new Date();
  const refYmd = toLocalYMD(ref);
  const sevenAgo = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - 6);
  const sevenDaysAgoYmd = toLocalYMD(sevenAgo);

  const items: CashflowEntry[] = [];
  const catMap = new Map<string, { count: number; total: number }>();
  let total = 0;
  let recordedMdrTotal = 0;

  for (const cf of Array.isArray(params.cashflow) ? params.cashflow : []) {
    if (!cf || typeof cf !== 'object' || cf.type !== 'keluar') continue;
    if (!matchesPeriodYmd(cf.date, period, customStart, customEnd, refYmd, sevenDaysAgoYmd)) {
      continue;
    }
    const amt = Math.round(Number(cf.amount) || 0);
    const cat = safeText(cf.category, 'Lainnya').trim() || 'Lainnya';
    items.push(cf);
    total += amt;

    if (isMdrCategoryOrNote(cat, safeText(cf.note, ''))) {
      recordedMdrTotal += amt;
    }

    const prev = catMap.get(cat) || { count: 0, total: 0 };
    catMap.set(cat, { count: prev.count + 1, total: prev.total + amt });
  }

  items.sort(
    (a, b) =>
      (toLocalYMD(b.date) || b.date).localeCompare(toLocalYMD(a.date) || a.date) ||
      b.date.localeCompare(a.date)
  );

  const byCategory = Array.from(catMap.entries())
    .map(([category, stats]) => ({ category, count: stats.count, total: stats.total }))
    .sort((a, b) => b.total - a.total);

  return {
    items,
    total,
    count: items.length,
    recordedMdrTotal,
    byCategory,
  };
}

function daysBetweenYmd(a: string, b: string): number {
  if (!a || !b) return 999;
  const da = new Date(`${a}T00:00:00`);
  const db = new Date(`${b}T00:00:00`);
  if (Number.isNaN(da.getTime()) || Number.isNaN(db.getTime())) return 999;
  return Math.abs(Math.round((da.getTime() - db.getTime()) / 86400000));
}

export function reconcileMerchantAndGoPay(params: {
  merchantRows: MerchantStatementRow[];
  sales: Sale[];
  preorders: PreOrder[];
  cashflow: CashflowEntry[];
  period?: GopayComparePeriod;
  customStart?: string;
  customEnd?: string;
  actualWalletInput?: number | null;
  referenceDate?: Date;
}): BankReconciliationResult {
  const period = params.period || 'all';
  const customStart = safeText(params.customStart, '').trim();
  const customEnd = safeText(params.customEnd, '').trim();
  const ref = params.referenceDate || new Date();
  const refYmd = toLocalYMD(ref);
  const sevenAgo = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - 6);
  const sevenDaysAgoYmd = toLocalYMD(sevenAgo);

  const safeCashflow = Array.isArray(params.cashflow) ? params.cashflow : [];
  const safeSales = Array.isArray(params.sales) ? params.sales : [];
  const safePreorders = Array.isArray(params.preorders) ? params.preorders : [];
  const safeMerchant = Array.isArray(params.merchantRows) ? params.merchantRows : [];

  // 1. Pull Pengeluaran GoPay for period
  const expenses = extractGoPayExpenses({
    cashflow: safeCashflow,
    period,
    customStart,
    customEnd,
    referenceDate: ref,
  });

  // 2. Cashflow totals (period + all-time)
  let cashflowPeriodIn = 0;
  let cashflowPeriodOut = 0;
  let cashflowAllIn = 0;
  let cashflowAllOut = 0;

  interface SystemInCandidate {
    kind: 'cashflow' | 'order';
    id: string;
    dateYmd: string;
    amount: number;
    label: string;
    searchableText: string;
    used: boolean;
  }

  const cashflowInCandidates: SystemInCandidate[] = [];
  const orderInCandidates: SystemInCandidate[] = [];

  for (const cf of safeCashflow) {
    if (!cf || typeof cf !== 'object') continue;
    const amt = Math.round(Number(cf.amount) || 0);
    if (cf.type === 'keluar') {
      cashflowAllOut += amt;
    } else {
      cashflowAllIn += amt;
    }

    const inPeriod = matchesPeriodYmd(
      cf.date,
      period,
      customStart,
      customEnd,
      refYmd,
      sevenDaysAgoYmd
    );
    if (!inPeriod) continue;

    if (cf.type === 'keluar') {
      cashflowPeriodOut += amt;
    } else {
      cashflowPeriodIn += amt;
      const ymd = toLocalYMD(cf.date);
      cashflowInCandidates.push({
        kind: 'cashflow',
        id: cf.id,
        dateYmd: ymd,
        amount: amt,
        label: `${safeText(cf.category, 'Masuk')}${cf.note ? ` · ${cf.note}` : ''}`,
        searchableText: `${cf.id} ${cf.category} ${cf.note}`.toLowerCase(),
        used: false,
      });
    }
  }

  for (const sale of safeSales) {
    if (!sale || typeof sale !== 'object') continue;
    if (!matchesPeriodYmd(sale.date, period, customStart, customEnd, refYmd, sevenDaysAgoYmd)) {
      continue;
    }
    const amt = Math.round(Number(sale.total) || 0);
    if (amt <= 0) continue;
    orderInCandidates.push({
      kind: 'order',
      id: `POS-${sale.id}`,
      dateYmd: toLocalYMD(sale.date),
      amount: amt,
      label: `POS #${sale.id} · ${safeText(sale.customer, 'Umum')}`,
      searchableText: `${sale.id} ${sale.customer}`.toLowerCase(),
      used: false,
    });
  }

  for (const po of safePreorders) {
    if (!po || typeof po !== 'object' || po.status === 'Dibatalkan') continue;
    const payments = normalizePOPayments(po.payments, safeText(po.orderDate, ''));
    payments.forEach((pay, idx) => {
      const payDate = safeText(pay.date, po.orderDate);
      if (!matchesPeriodYmd(payDate, period, customStart, customEnd, refYmd, sevenDaysAgoYmd)) {
        return;
      }
      const amt = Math.round(Number(pay.amount) || 0);
      if (amt <= 0) return;
      orderInCandidates.push({
        kind: 'order',
        id: `PO-${po.id}-${idx}`,
        dateYmd: toLocalYMD(payDate),
        amount: amt,
        label: `PO #${po.id} · ${safeText(po.customer, 'Pelanggan')}`,
        searchableText: `${po.id} ${po.customer} ${pay.type}`.toLowerCase(),
        used: false,
      });
    });
  }

  // 3. Filter Merchant rows in period & match
  const periodMerchantRows = safeMerchant.filter((r) =>
    matchesPeriodYmd(r.date, period, customStart, customEnd, refYmd, sevenDaysAgoYmd)
  );

  const findCandidateMatch = (
    row: MerchantStatementRow,
    pool: SystemInCandidate[]
  ): SystemInCandidate | null => {
    const refLower = row.refId.trim().toLowerCase();
    // 1) Ref ID match anywhere in searchableText (even if already synced via [Recon #refId])
    if (refLower.length >= 4) {
      const byRef = pool.find((c) => !c.used && c.searchableText.includes(refLower));
      if (byRef) return byRef;
    }

    // 2) Exact gross or net amount within +-2 days settlement window (closest date first)
    let best: SystemInCandidate | null = null;
    let bestDayDiff = 999;
    for (const c of pool) {
      if (c.used) continue;
      const amountMatches = c.amount === row.grossAmount || c.amount === row.netAmount;
      if (!amountMatches) continue;
      const dayDiff = daysBetweenYmd(row.date, c.dateYmd);
      if (dayDiff <= 2 && dayDiff < bestDayDiff) {
        best = c;
        bestDayDiff = dayDiff;
      }
    }
    return best;
  };

  const merchantItems: ReconciledMerchantItem[] = [];
  let merchantActiveCount = 0;
  let merchantSkippedCount = 0;
  let merchantGrossTotal = 0;
  let merchantMdrTotal = 0;
  let merchantNetTotal = 0;
  let matchedCount = 0;
  let unrecordedMerchantCount = 0;
  let unrecordedMerchantTotal = 0;

  for (const row of periodMerchantRows) {
    if (!row.isSuccess) {
      merchantSkippedCount += 1;
      merchantItems.push({
        row,
        status: 'skipped_status',
        alreadyRecordedInCashflow: false,
      });
      continue;
    }

    merchantActiveCount += 1;
    merchantGrossTotal += row.grossAmount;
    merchantMdrTotal += row.mdrAmount;
    merchantNetTotal += row.netAmount;

    const cfMatch = findCandidateMatch(row, cashflowInCandidates);
    if (cfMatch) {
      cfMatch.used = true;
      matchedCount += 1;
      merchantItems.push({
        row,
        status: 'matched_cashflow',
        matchedLabel: cfMatch.label,
        matchedEntryId: cfMatch.id,
        alreadyRecordedInCashflow: true,
      });
      continue;
    }

    const orderMatch = findCandidateMatch(row, orderInCandidates);
    if (orderMatch) {
      orderMatch.used = true;
      unrecordedMerchantCount += 1;
      unrecordedMerchantTotal += row.netAmount;
      merchantItems.push({
        row,
        status: 'matched_order_only',
        matchedLabel: orderMatch.label,
        matchedEntryId: orderMatch.id,
        alreadyRecordedInCashflow: false,
      });
      continue;
    }

    unrecordedMerchantCount += 1;
    unrecordedMerchantTotal += row.netAmount;
    merchantItems.push({
      row,
      status: 'unmatched',
      alreadyRecordedInCashflow: false,
    });
  }

  const unmatchedSystemInflows: UnmatchedSystemInflow[] = cashflowInCandidates
    .filter((c) => !c.used)
    .map((c) => {
      const cf = safeCashflow.find((e) => e.id === c.id);
      return {
        id: c.id,
        date: cf?.date || c.dateYmd,
        category: safeText(cf?.category, 'Masuk'),
        note: safeText(cf?.note, ''),
        amount: c.amount,
      };
    });

  const reconciledNetBalance = merchantNetTotal - expenses.total;
  const cashflowPeriodNet = cashflowPeriodIn - cashflowPeriodOut;
  const cashflowAllNet = cashflowAllIn - cashflowAllOut;
  const actualWalletInput =
    typeof params.actualWalletInput === 'number' &&
    Number.isFinite(params.actualWalletInput) &&
    params.actualWalletInput >= 0
      ? Math.round(params.actualWalletInput)
      : null;

  return {
    merchantItems,
    merchantActiveCount,
    merchantSkippedCount,
    merchantGrossTotal,
    merchantMdrTotal,
    merchantNetTotal,
    matchedCount,
    unrecordedMerchantCount,
    unrecordedMerchantTotal,
    expenses,
    reconciledNetBalance,
    cashflowPeriodIn,
    cashflowPeriodOut,
    cashflowPeriodNet,
    cashflowAllNet,
    reconciledVsPeriodCashflowDiff: reconciledNetBalance - cashflowPeriodNet,
    reconciledVsAllCashflowDiff: reconciledNetBalance - cashflowAllNet,
    actualWalletInput,
    actualWalletDiff:
      actualWalletInput !== null ? actualWalletInput - reconciledNetBalance : null,
    unrecordedMdrGap: Math.max(0, merchantMdrTotal - expenses.recordedMdrTotal),
    unmatchedSystemInflows,
  };
}

export function buildMerchantInflowCashflowPayload(
  row: MerchantStatementRow,
  amountMode: 'net' | 'gross' = 'net'
): CashflowMutationPayload {
  const amount = amountMode === 'gross' ? row.grossAmount : row.netAmount;
  const feeTag =
    amountMode === 'net' && row.mdrAmount > 0
      ? ` · Net setelah MDR Rp ${row.mdrAmount.toLocaleString('id-ID')}`
      : '';
  return {
    type: 'masuk',
    category: 'Pemasukan GoPay Merchant',
    amount,
    date: row.date,
    note: `GoPay Merchant #${row.refId} (${row.note}${feeTag})`,
  };
}

export function buildMdrExpenseCashflowPayload(params: {
  amount: number;
  periodLabel: string;
  date?: string;
}): CashflowMutationPayload {
  return {
    type: 'keluar',
    category: 'Biaya MDR GoPay',
    amount: Math.round(params.amount),
    date: params.date || toLocalYMD(new Date()),
    note: `Rekonsiliasi Potongan MDR GoPay Merchant (${params.periodLabel})`,
  };
}
