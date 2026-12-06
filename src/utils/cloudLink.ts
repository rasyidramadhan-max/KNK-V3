import type { AppState } from '../types/erp';

export function isValidGasUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractGasConfigFromSearch(
  search: string
): { gasUrl: string; autoSync: boolean } | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search);
    const rawUrl = params.get('gas')?.trim() || '';
    if (!isValidGasUrl(rawUrl)) return null;
    const autoParam = params.get('autosync');
    const autoSync = autoParam === null ? true : autoParam !== '0' && autoParam !== 'false';
    return { gasUrl: rawUrl, autoSync };
  } catch {
    return null;
  }
}

export function buildShareSyncUrl(currentHref: string, gasUrl: string): string {
  const trimmed = gasUrl.trim();
  if (!isValidGasUrl(trimmed)) return '';
  try {
    const base = new URL(currentHref);
    base.search = '';
    base.hash = '';
    base.searchParams.set('gas', trimmed);
    base.searchParams.set('autosync', '1');
    return base.toString();
  } catch {
    return '';
  }
}

export function isSheetPayloadEmpty(data: Partial<AppState> | undefined): boolean {
  if (!data) return true;
  if (data.brand && (data.brand.name || data.brand.logo)) return false;
  const keys: Array<keyof Pick<
    AppState,
    | 'products'
    | 'ingredients'
    | 'purchases'
    | 'productions'
    | 'preorders'
    | 'sales'
    | 'cashflow'
    | 'assets'
  >> = [
    'products',
    'ingredients',
    'purchases',
    'productions',
    'preorders',
    'sales',
    'cashflow',
    'assets',
  ];
  return keys.every((k) => !Array.isArray(data[k]) || data[k].length === 0);
}
