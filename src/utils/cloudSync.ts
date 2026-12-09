import type { AppState, UserAccountPublic, UserRole } from '../types/erp';
import { normalizeRole, toPublicUser } from './authLogic';
import { sanitizeAppState } from './erpLogic';

export function isValidGasUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractGasUrlFromSearch(search: string): string | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search);
    const candidate = params.get('gas') || params.get('appsScriptUrl') || '';
    return isValidGasUrl(candidate) ? candidate.trim() : null;
  } catch {
    return null;
  }
}

export function buildCloudShareLink(currentHref: string, gasUrl: string): string {
  const cleanGas = gasUrl.trim();
  if (!isValidGasUrl(cleanGas)) return '';
  try {
    const url = new URL(currentHref);
    url.searchParams.set('gas', cleanGas);
    return url.toString();
  } catch {
    return `?gas=${encodeURIComponent(cleanGas)}`;
  }
}

export function mergeCloudPayloadIntoState(
  rawData: unknown,
  currentState: AppState,
  defaults: AppState
): { state: AppState; isSheetEmpty: boolean } {
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    return { state: currentState, isSheetEmpty: true };
  }
  const data = rawData as Partial<AppState>;
  const hasBrand = Boolean(data.brand && typeof data.brand === 'object' && data.brand.name);
  const hasProducts = Array.isArray(data.products) && data.products.length > 0;
  const hasIngredients = Array.isArray(data.ingredients) && data.ingredients.length > 0;
  const hasPreorders = Array.isArray(data.preorders) && data.preorders.length > 0;
  const hasSales = Array.isArray(data.sales) && data.sales.length > 0;
  const hasCashflow = Array.isArray(data.cashflow) && data.cashflow.length > 0;
  const hasAssets = Array.isArray(data.assets) && data.assets.length > 0;
  const hasIngredientMovements =
    Array.isArray(data.ingredientMovements) && data.ingredientMovements.length > 0;
  const hasCustomers = Array.isArray(data.customers) && data.customers.length > 0;

  const isSheetEmpty =
    !hasBrand &&
    !hasProducts &&
    !hasIngredients &&
    !hasIngredientMovements &&
    !hasPreorders &&
    !hasSales &&
    !hasCashflow &&
    !hasAssets &&
    !hasCustomers;

  if (isSheetEmpty) {
    return { state: currentState, isSheetEmpty: true };
  }

  const fallbackWithCurrent: AppState = {
    ...defaults,
    brand: currentState.brand,
    products: hasProducts ? defaults.products : currentState.products,
    ingredients: hasIngredients ? defaults.ingredients : currentState.ingredients,
    ingredientMovements: currentState.ingredientMovements || [],
    assets: hasAssets ? defaults.assets : currentState.assets,
    customers: currentState.customers || [],
  };

  const mergedCandidate: Partial<AppState> = {
    brand: hasBrand ? data.brand : currentState.brand,
    products: hasProducts ? data.products : currentState.products,
    ingredients: hasIngredients ? data.ingredients : currentState.ingredients,
    ingredientMovements: Array.isArray(data.ingredientMovements)
      ? data.ingredientMovements
      : currentState.ingredientMovements || [],
    purchases: Array.isArray(data.purchases) ? data.purchases : [],
    productions: Array.isArray(data.productions) ? data.productions : [],
    preorders: Array.isArray(data.preorders) ? data.preorders : [],
    sales: Array.isArray(data.sales) ? data.sales : [],
    cashflow: Array.isArray(data.cashflow) ? data.cashflow : [],
    assets: hasAssets ? data.assets : currentState.assets,
    ...(hasCustomers ? { customers: data.customers } : {}),
  };

  return {
    state: sanitizeAppState(mergedCandidate, fallbackWithCurrent),
    isSheetEmpty: false,
  };
}

export async function pullFromGoogleSheets(
  gasUrl: string,
  currentState: AppState,
  defaults: AppState
): Promise<{ ok: true; state: AppState; isSheetEmpty: boolean } | { ok: false; error: string }> {
  if (!isValidGasUrl(gasUrl)) {
    return { ok: false, error: 'URL Apps Script tidak valid (harus diawali https://).' };
  }
  try {
    const url = new URL(gasUrl.trim());
    url.searchParams.set('_t', String(Date.now()));
    const response = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
    });
    if (!response.ok) {
      return { ok: false, error: `Server Google Apps Script merespons HTTP ${response.status}.` };
    }
    const json = (await response.json()) as {
      status?: string;
      data?: unknown;
      message?: string;
    };
    if (json.status !== 'success') {
      return {
        ok: false,
        error: json.message || 'Gagal mengambil data dari Google Sheets.',
      };
    }
    const merged = mergeCloudPayloadIntoState(json.data, currentState, defaults);
    return { ok: true, state: merged.state, isSheetEmpty: merged.isSheetEmpty };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal terhubung ke Google Apps Script.';
    return { ok: false, error: msg };
  }
}

export async function pushToGoogleSheets(
  gasUrl: string,
  state: AppState
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  if (!isValidGasUrl(gasUrl)) {
    return { ok: false, error: 'URL Apps Script belum diisi atau tidak valid.' };
  }
  try {
    // Use text/plain to keep CORS simple request (Google Apps Script does not handle OPTIONS preflight)
    const response = await fetch(gasUrl.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'syncAll',
        payload: state,
      }),
      redirect: 'follow',
    });
    if (!response.ok) {
      return { ok: false, error: `Gagal mengirim data (HTTP ${response.status}).` };
    }
    const json = (await response.json()) as {
      status?: string;
      message?: string;
    };
    if (json.status !== 'success') {
      return {
        ok: false,
        error: json.message || 'Google Apps Script menolak sinkronisasi.',
      };
    }
    return {
      ok: true,
      message: json.message || 'Data tersimpan ke Google Sheets!',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi ke Google Sheets gagal.';
    return { ok: false, error: msg };
  }
}

function sanitizeCloudUserList(raw: unknown): UserAccountPublic[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === 'object' && !Array.isArray(u)))
    .map((u) =>
      toPublicUser({
        id: typeof u.id === 'string' ? u.id : '',
        username: typeof u.username === 'string' ? u.username : '',
        fullName: typeof u.fullName === 'string' ? u.fullName : '',
        role: normalizeRole(u.role),
        active: u.active !== false,
        createdAt: typeof u.createdAt === 'string' ? u.createdAt : '',
      })
    )
    .filter((u) => Boolean(u.username));
}

async function postCloudAuthAction<T>(
  gasUrl: string,
  body: Record<string, unknown>
): Promise<({ ok: true } & T) | { ok: false; error: string }> {
  if (!isValidGasUrl(gasUrl)) {
    return { ok: false, error: 'URL Apps Script belum diisi atau tidak valid.' };
  }
  try {
    const response = await fetch(gasUrl.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(body),
      redirect: 'follow',
    });
    if (!response.ok) {
      return { ok: false, error: `Server Google Apps Script merespons HTTP ${response.status}.` };
    }
    const json = (await response.json()) as Record<string, unknown>;
    if (json.status !== 'success') {
      const rawMsg = typeof json.message === 'string' ? json.message : 'Permintaan akun ditolak.';
      if (/action tidak dikenali/i.test(rawMsg)) {
        return {
          ok: false,
          error:
            'Versi Code.gs di Google Sheets masih lama. Perbarui Code.gs dari menu Google Sheets setelah login, atau gunakan login lokal.',
        };
      }
      return { ok: false, error: rawMsg };
    }
    return { ok: true, ...(json as T) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal terhubung ke Google Apps Script.';
    return { ok: false, error: msg };
  }
}

export async function fetchCloudAuthStatus(gasUrl: string): Promise<
  | {
      ok: true;
      authSupported: boolean;
      hasAccounts: boolean;
      users: UserAccountPublic[];
      brandName?: string;
    }
  | { ok: false; error: string }
> {
  if (!isValidGasUrl(gasUrl)) {
    return { ok: false, error: 'URL Apps Script tidak valid.' };
  }
  try {
    const url = new URL(gasUrl.trim());
    url.searchParams.set('action', 'authStatus');
    url.searchParams.set('_t', String(Date.now()));
    const response = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
    });
    if (!response.ok) {
      return { ok: false, error: `Server Google Apps Script merespons HTTP ${response.status}.` };
    }
    const json = (await response.json()) as Record<string, unknown>;
    if (json.status !== 'success') {
      return {
        ok: false,
        error: typeof json.message === 'string' ? json.message : 'Gagal memeriksa akun cloud.',
      };
    }
    const payload =
      json.data && typeof json.data === 'object' && !Array.isArray(json.data)
        ? (json.data as Record<string, unknown>)
        : json;
    const authSupported = Boolean(payload.authSupported || Array.isArray(payload.users));
    const users = sanitizeCloudUserList(payload.users);
    const hasAccounts = Boolean(payload.hasAccounts ?? users.length > 0);
    const brandObj =
      payload.brand && typeof payload.brand === 'object' && !Array.isArray(payload.brand)
        ? (payload.brand as Record<string, unknown>)
        : null;
    const brandName = brandObj && typeof brandObj.name === 'string' ? brandObj.name : undefined;

    return {
      ok: true,
      authSupported,
      hasAccounts,
      users,
      ...(brandName ? { brandName } : {}),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menghubungi Google Apps Script.';
    return { ok: false, error: msg };
  }
}

export async function setupCloudAdmin(
  gasUrl: string,
  params: { username: string; fullName: string; password: string }
): Promise<
  | { ok: true; user: UserAccountPublic; token: string; users: UserAccountPublic[] }
  | { ok: false; error: string }
> {
  const res = await postCloudAuthAction<{
    user?: unknown;
    token?: string;
    users?: unknown;
  }>(gasUrl, {
    action: 'authSetupAdmin',
    username: params.username,
    fullName: params.fullName,
    password: params.password,
  });
  if (!res.ok) return res;
  const users = sanitizeCloudUserList(res.users);
  const rawUser = res.user && typeof res.user === 'object' ? (res.user as Record<string, unknown>) : null;
  if (!rawUser || typeof res.token !== 'string' || !res.token) {
    return { ok: false, error: 'Respons akun Owner dari Apps Script tidak lengkap.' };
  }
  const user = sanitizeCloudUserList([rawUser])[0];
  if (!user) return { ok: false, error: 'Data akun Owner tidak valid.' };
  return { ok: true, user, token: res.token, users };
}

export async function loginCloudAccount(
  gasUrl: string,
  params: { username: string; password: string }
): Promise<
  | { ok: true; user: UserAccountPublic; token: string; users: UserAccountPublic[] }
  | { ok: false; error: string }
> {
  const res = await postCloudAuthAction<{
    user?: unknown;
    token?: string;
    users?: unknown;
  }>(gasUrl, {
    action: 'authLogin',
    username: params.username,
    password: params.password,
  });
  if (!res.ok) return res;
  const users = sanitizeCloudUserList(res.users);
  const rawUser = res.user && typeof res.user === 'object' ? (res.user as Record<string, unknown>) : null;
  if (!rawUser || typeof res.token !== 'string' || !res.token) {
    return { ok: false, error: 'Respons login dari Apps Script tidak lengkap.' };
  }
  const user = sanitizeCloudUserList([rawUser])[0];
  if (!user) return { ok: false, error: 'Data pengguna tidak valid.' };
  return { ok: true, user, token: res.token, users };
}

export async function logoutCloudSession(gasUrl: string, authToken: string): Promise<void> {
  if (!isValidGasUrl(gasUrl) || !authToken) return;
  await postCloudAuthAction(gasUrl, {
    action: 'authLogout',
    authToken,
  });
}

export async function createCloudUser(
  gasUrl: string,
  authToken: string,
  params: { username: string; fullName: string; role: UserRole; password: string }
): Promise<
  { ok: true; user: UserAccountPublic; users: UserAccountPublic[] } | { ok: false; error: string }
> {
  const res = await postCloudAuthAction<{ user?: unknown; users?: unknown }>(gasUrl, {
    action: 'authCreateUser',
    authToken,
    username: params.username,
    fullName: params.fullName,
    role: params.role,
    password: params.password,
  });
  if (!res.ok) return res;
  const users = sanitizeCloudUserList(res.users);
  const rawUser = res.user && typeof res.user === 'object' ? (res.user as Record<string, unknown>) : null;
  const user = rawUser ? sanitizeCloudUserList([rawUser])[0] : undefined;
  if (!user) return { ok: false, error: 'Gagal membaca data akun baru dari Apps Script.' };
  return { ok: true, user, users };
}

export async function updateCloudUser(
  gasUrl: string,
  authToken: string,
  params: {
    targetId: string;
    fullName?: string;
    role?: UserRole;
    active?: boolean;
    newPassword?: string;
  }
): Promise<{ ok: true; users: UserAccountPublic[] } | { ok: false; error: string }> {
  const res = await postCloudAuthAction<{ users?: unknown }>(gasUrl, {
    action: 'authUpdateUser',
    authToken,
    targetId: params.targetId,
    ...(params.fullName !== undefined ? { fullName: params.fullName } : {}),
    ...(params.role !== undefined ? { role: params.role } : {}),
    ...(params.active !== undefined ? { active: params.active } : {}),
    ...(params.newPassword ? { newPassword: params.newPassword } : {}),
  });
  if (!res.ok) return res;
  return { ok: true, users: sanitizeCloudUserList(res.users) };
}

export async function changeCloudPassword(
  gasUrl: string,
  authToken: string,
  params: { currentPassword: string; newPassword: string }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await postCloudAuthAction(gasUrl, {
    action: 'authChangePassword',
    authToken,
    currentPassword: params.currentPassword,
    newPassword: params.newPassword,
  });
  if (!res.ok) return res;
  return { ok: true };
}

export async function deleteCloudUser(
  gasUrl: string,
  authToken: string,
  targetId: string
): Promise<{ ok: true; users: UserAccountPublic[] } | { ok: false; error: string }> {
  const res = await postCloudAuthAction<{ users?: unknown }>(gasUrl, {
    action: 'authDeleteUser',
    authToken,
    targetId,
  });
  if (!res.ok) return res;
  return { ok: true, users: sanitizeCloudUserList(res.users) };
}
