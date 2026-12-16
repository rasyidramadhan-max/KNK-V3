import type { StoredUserAccount, TabId, UserAccountPublic, UserRole } from '../types/erp';

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Owner / Admin',
  kasir: 'Kasir & Penjualan',
  produksi: 'Produksi & Gudang',
};

const ROLE_ALLOWED_TABS: Record<UserRole, TabId[]> = {
  admin: [
    'dashboard',
    'pos',
    'preorder',
    'settlement',
    'customers',
    'production',
    'products',
    'ingredients',
    'cashflow',
    'reconciliation',
    'analytics',
    'assets',
    'accounts',
    'appscript',
    'backup',
  ],
  kasir: ['dashboard', 'pos', 'preorder', 'settlement', 'customers', 'products', 'accounts'],
  produksi: ['dashboard', 'preorder', 'production', 'products', 'ingredients', 'accounts'],
};

const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

function getSubtleCrypto(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error('Web Crypto API tidak tersedia di perangkat ini.');
  }
  return c.subtle;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateSaltHex(byteLength = 16): string {
  const buf = new Uint8Array(byteLength);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(buf);
  } else {
    throw new Error('Generator angka acak aman tidak tersedia.');
  }
  return bytesToHex(buf);
}

export function generateSessionToken(): string {
  return generateSaltHex(24);
}

export function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPasswordPBKDF2(
  password: string,
  saltHex: string,
  iterations = 100000
): Promise<string> {
  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(saltHex),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2$${iterations}$${bytesToHex(new Uint8Array(derivedBits))}`;
}

export async function verifyPasswordPBKDF2(
  password: string,
  saltHex: string,
  storedHash: string
): Promise<boolean> {
  if (!storedHash || !saltHex) return false;
  const parts = storedHash.split('$');
  const iterations = parts.length === 3 && parts[0] === 'pbkdf2' ? Number(parts[1]) : 100000;
  if (!Number.isFinite(iterations) || iterations < 1000 || iterations > 500000) {
    return false;
  }
  const computed = await hashPasswordPBKDF2(password, saltHex, iterations);
  return constantTimeHexEqual(computed, storedHash);
}

export function normalizeUsername(raw: string): string {
  return (raw || '').trim().toLowerCase();
}

export function normalizeRole(raw: unknown): UserRole {
  if (raw === 'admin' || raw === 'kasir' || raw === 'produksi') return raw;
  return 'kasir';
}

export function validateAccountInput(params: {
  username: string;
  fullName: string;
  password?: string;
  requirePassword?: boolean;
}): { ok: true; username: string; fullName: string } | { ok: false; error: string } {
  const username = normalizeUsername(params.username);
  const fullName = (params.fullName || '').trim();

  if (!USERNAME_PATTERN.test(username)) {
    return {
      ok: false,
      error: 'Username harus 3–32 karakter (huruf kecil, angka, titik, garis bawah, atau strip).',
    };
  }
  if (fullName.length < 2 || fullName.length > 60) {
    return {
      ok: false,
      error: 'Nama lengkap harus 2–60 karakter.',
    };
  }
  if (params.requirePassword) {
    const pwd = params.password || '';
    if (pwd.length < 6) {
      return { ok: false, error: 'Password minimal 6 karakter.' };
    }
    if (pwd.length > 128) {
      return { ok: false, error: 'Password terlalu panjang (maksimal 128 karakter).' };
    }
  }
  return { ok: true, username, fullName };
}

export function toPublicUser(account: StoredUserAccount | UserAccountPublic): UserAccountPublic {
  return {
    id: account.id,
    username: normalizeUsername(account.username),
    fullName: (account.fullName || '').trim() || account.username,
    role: normalizeRole(account.role),
    active: account.active !== false,
    createdAt: account.createdAt || '',
  };
}

export function sanitizeStoredAccounts(raw: unknown): StoredUserAccount[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: StoredUserAccount[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Partial<StoredUserAccount>;
    const username = normalizeUsername(typeof rec.username === 'string' ? rec.username : '');
    if (!USERNAME_PATTERN.test(username) || seen.has(username)) continue;
    const salt = typeof rec.salt === 'string' ? rec.salt : '';
    const passwordHash = typeof rec.passwordHash === 'string' ? rec.passwordHash : '';
    if (!salt || !passwordHash) continue;
    seen.add(username);
    out.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `USR-${out.length + 1}`,
      username,
      fullName:
        typeof rec.fullName === 'string' && rec.fullName.trim() ? rec.fullName.trim() : username,
      role: normalizeRole(rec.role),
      active: rec.active !== false,
      createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : '',
      salt,
      passwordHash,
    });
  }
  return out;
}

export function canAccessTab(role: UserRole | undefined | null, tab: TabId): boolean {
  const r = normalizeRole(role);
  return ROLE_ALLOWED_TABS[r].includes(tab);
}

export function getAllowedTabsForRole(role: UserRole | undefined | null): TabId[] {
  return [...ROLE_ALLOWED_TABS[normalizeRole(role)]];
}

export async function setupFirstLocalAdmin(
  accounts: StoredUserAccount[],
  params: {
    username: string;
    fullName: string;
    password: string;
    nowIso?: string;
    id?: string;
  }
): Promise<
  | { ok: true; nextAccounts: StoredUserAccount[]; user: UserAccountPublic }
  | { ok: false; error: string }
> {
  if (accounts.length > 0) {
    return {
      ok: false,
      error: 'Akun Owner sudah terdaftar. Silakan masuk menggunakan akun yang ada.',
    };
  }
  const check = validateAccountInput({
    username: params.username,
    fullName: params.fullName,
    password: params.password,
    requirePassword: true,
  });
  if (!check.ok) return check;

  const salt = generateSaltHex(16);
  const passwordHash = await hashPasswordPBKDF2(params.password, salt);
  const created: StoredUserAccount = {
    id: params.id || `USR-${Date.now().toString().slice(-6)}`,
    username: check.username,
    fullName: check.fullName,
    role: 'admin',
    active: true,
    createdAt: params.nowIso || new Date().toISOString(),
    salt,
    passwordHash,
  };
  return {
    ok: true,
    nextAccounts: [created],
    user: toPublicUser(created),
  };
}

export async function authenticateLocalAccount(
  accounts: StoredUserAccount[],
  usernameInput: string,
  passwordInput: string
): Promise<{ ok: true; user: UserAccountPublic } | { ok: false; error: string }> {
  const username = normalizeUsername(usernameInput);
  if (!username || !passwordInput) {
    return { ok: false, error: 'Masukkan username dan password Anda.' };
  }
  const match = accounts.find((a) => normalizeUsername(a.username) === username);
  if (!match) {
    return { ok: false, error: 'Username atau password salah.' };
  }
  if (!match.active) {
    return { ok: false, error: 'Akun ini sedang dinonaktifkan oleh Owner.' };
  }
  const valid = await verifyPasswordPBKDF2(passwordInput, match.salt, match.passwordHash);
  if (!valid) {
    return { ok: false, error: 'Username atau password salah.' };
  }
  return { ok: true, user: toPublicUser(match) };
}

export async function createLocalUserAccount(
  accounts: StoredUserAccount[],
  actor: UserAccountPublic,
  params: {
    username: string;
    fullName: string;
    role: UserRole;
    password: string;
    nowIso?: string;
    id?: string;
  }
): Promise<
  | { ok: true; nextAccounts: StoredUserAccount[]; user: UserAccountPublic }
  | { ok: false; error: string }
> {
  if (actor.role !== 'admin') {
    return { ok: false, error: 'Hanya Owner / Admin yang dapat menambah akun baru.' };
  }
  const check = validateAccountInput({
    username: params.username,
    fullName: params.fullName,
    password: params.password,
    requirePassword: true,
  });
  if (!check.ok) return check;

  if (accounts.some((a) => normalizeUsername(a.username) === check.username)) {
    return { ok: false, error: `Username "${check.username}" sudah digunakan.` };
  }

  const salt = generateSaltHex(16);
  const passwordHash = await hashPasswordPBKDF2(params.password, salt);
  const created: StoredUserAccount = {
    id: params.id || `USR-${Date.now().toString().slice(-6)}`,
    username: check.username,
    fullName: check.fullName,
    role: normalizeRole(params.role),
    active: true,
    createdAt: params.nowIso || new Date().toISOString(),
    salt,
    passwordHash,
  };
  return {
    ok: true,
    nextAccounts: [...accounts, created],
    user: toPublicUser(created),
  };
}

export async function updateLocalUserAccount(
  accounts: StoredUserAccount[],
  actor: UserAccountPublic,
  params: {
    targetId: string;
    fullName?: string;
    role?: UserRole;
    active?: boolean;
    newPassword?: string;
  }
): Promise<
  | { ok: true; nextAccounts: StoredUserAccount[]; updatedUser: UserAccountPublic }
  | { ok: false; error: string }
> {
  if (actor.role !== 'admin') {
    return { ok: false, error: 'Hanya Owner / Admin yang dapat mengubah data akun pengguna.' };
  }
  const target = accounts.find((a) => a.id === params.targetId);
  if (!target) {
    return { ok: false, error: 'Akun tidak ditemukan.' };
  }

  const nextRole = params.role !== undefined ? normalizeRole(params.role) : target.role;
  const nextActive = params.active !== undefined ? Boolean(params.active) : target.active;
  const nextFullName =
    params.fullName !== undefined ? params.fullName.trim() : target.fullName;

  if (nextFullName.length < 2 || nextFullName.length > 60) {
    return { ok: false, error: 'Nama lengkap harus 2–60 karakter.' };
  }

  if (params.newPassword && params.newPassword.length < 6) {
    return { ok: false, error: 'Password baru minimal 6 karakter.' };
  }

  // Ensure at least one active admin remains
  const otherActiveAdmins = accounts.filter(
    (a) => a.id !== target.id && a.role === 'admin' && a.active
  );
  if (otherActiveAdmins.length === 0 && (nextRole !== 'admin' || !nextActive)) {
    return {
      ok: false,
      error: 'Minimal harus ada 1 akun Owner / Admin yang aktif.',
    };
  }

  let salt = target.salt;
  let passwordHash = target.passwordHash;
  if (params.newPassword) {
    salt = generateSaltHex(16);
    passwordHash = await hashPasswordPBKDF2(params.newPassword, salt);
  }

  const updated: StoredUserAccount = {
    ...target,
    fullName: nextFullName,
    role: nextRole,
    active: nextActive,
    salt,
    passwordHash,
  };

  return {
    ok: true,
    nextAccounts: accounts.map((a) => (a.id === target.id ? updated : a)),
    updatedUser: toPublicUser(updated),
  };
}

export async function changeOwnLocalPassword(
  accounts: StoredUserAccount[],
  actor: UserAccountPublic,
  params: { currentPassword: string; newPassword: string }
): Promise<{ ok: true; nextAccounts: StoredUserAccount[] } | { ok: false; error: string }> {
  const target = accounts.find((a) => a.id === actor.id);
  if (!target) {
    return { ok: false, error: 'Akun tidak ditemukan.' };
  }
  if (!params.newPassword || params.newPassword.length < 6) {
    return { ok: false, error: 'Password baru minimal 6 karakter.' };
  }
  const currentValid = await verifyPasswordPBKDF2(
    params.currentPassword,
    target.salt,
    target.passwordHash
  );
  if (!currentValid) {
    return { ok: false, error: 'Password saat ini tidak sesuai.' };
  }
  const salt = generateSaltHex(16);
  const passwordHash = await hashPasswordPBKDF2(params.newPassword, salt);
  return {
    ok: true,
    nextAccounts: accounts.map((a) => (a.id === target.id ? { ...a, salt, passwordHash } : a)),
  };
}

export function deleteLocalUserAccount(
  accounts: StoredUserAccount[],
  actor: UserAccountPublic,
  targetId: string
): { ok: true; nextAccounts: StoredUserAccount[] } | { ok: false; error: string } {
  if (actor.role !== 'admin') {
    return { ok: false, error: 'Hanya Owner / Admin yang dapat menghapus akun.' };
  }
  if (actor.id === targetId) {
    return { ok: false, error: 'Anda tidak dapat menghapus akun yang sedang digunakan.' };
  }
  const target = accounts.find((a) => a.id === targetId);
  if (!target) {
    return { ok: false, error: 'Akun tidak ditemukan.' };
  }
  const remainingActiveAdmins = accounts.filter(
    (a) => a.id !== targetId && a.role === 'admin' && a.active
  );
  if (remainingActiveAdmins.length === 0) {
    return { ok: false, error: 'Tidak dapat menghapus akun Owner / Admin terakhir.' };
  }
  return {
    ok: true,
    nextAccounts: accounts.filter((a) => a.id !== targetId),
  };
}
