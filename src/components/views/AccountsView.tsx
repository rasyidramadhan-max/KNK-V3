import React, { useState } from 'react';
import {
  Check,
  KeyRound,
  LogOut,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { AuthSession, UserAccountPublic, UserRole } from '../../types/erp';
import { USER_ROLE_LABELS } from '../../utils/authLogic';
import { formatDate } from '../../utils/format';

interface AccountsViewProps {
  session: AuthSession;
  users: UserAccountPublic[];
  isCloudConnected: boolean;
  cloudAuthSupported: boolean;
  isMobileMode: boolean;
  onCreateUser: (params: {
    fullName: string;
    username: string;
    role: UserRole;
    password: string;
  }) => Promise<boolean>;
  onUpdateUser: (params: {
    targetId: string;
    role?: UserRole;
    active?: boolean;
    newPassword?: string;
  }) => Promise<boolean>;
  onDeleteUser: (user: UserAccountPublic) => Promise<void>;
  onChangeOwnPassword: (params: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<boolean>;
  onLogout: () => void;
  onNavigateToAppsScript: () => void;
}

const ROLE_OPTIONS: Array<{ value: UserRole; label: string; summary: string }> = [
  {
    value: 'admin',
    label: 'Owner / Admin',
    summary: 'Akses penuh ke semua menu, laporan keuangan, dan pengelolaan akun.',
  },
  {
    value: 'kasir',
    label: 'Kasir & Penjualan',
    summary: 'Akses Kasir (POS), Pre-Order (PO), Pelunasan PO, dan Katalog Produk.',
  },
  {
    value: 'produksi',
    label: 'Produksi & Gudang',
    summary: 'Akses Produksi & BOM, Katalog Produk, Bahan Baku, dan daftar Pre-Order.',
  },
];

export const AccountsView: React.FC<AccountsViewProps> = ({
  session,
  users,
  isCloudConnected,
  cloudAuthSupported,
  isMobileMode,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onChangeOwnPassword,
  onLogout,
  onNavigateToAppsScript,
}) => {
  const { user: currentUser } = session;
  const isAdmin = currentUser.role === 'admin';

  // Change own password form
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmNewPwd, setConfirmNewPwd] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [isUpdatingPwd, setIsUpdatingPwd] = useState(false);

  // Add new user form
  const [showAddForm, setShowAddForm] = useState(false);
  const [addFullName, setAddFullName] = useState('');
  const [addUsername, setAddUsername] = useState('');
  const [addRole, setAddRole] = useState<UserRole>('kasir');
  const [addPassword, setAddPassword] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Inline password reset for staff
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    if (!currentPwd) {
      setPwdError('Masukkan password saat ini.');
      return;
    }
    if (newPwd.length < 6) {
      setPwdError('Password baru minimal 6 karakter.');
      return;
    }
    if (newPwd !== confirmNewPwd) {
      setPwdError('Konfirmasi password baru tidak sama.');
      return;
    }
    setIsUpdatingPwd(true);
    try {
      const ok = await onChangeOwnPassword({
        currentPassword: currentPwd,
        newPassword: newPwd,
      });
      if (ok) {
        setCurrentPwd('');
        setNewPwd('');
        setConfirmNewPwd('');
      }
    } finally {
      setIsUpdatingPwd(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreating(true);
    try {
      const ok = await onCreateUser({
        fullName: addFullName,
        username: addUsername,
        role: addRole,
        password: addPassword,
      });
      if (ok) {
        setAddFullName('');
        setAddUsername('');
        setAddRole('kasir');
        setAddPassword('');
        setShowAddForm(false);
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleResetStaffPassword = async (targetId: string) => {
    if (resetPasswordInput.length < 6) return;
    setBusyUserId(targetId);
    try {
      const ok = await onUpdateUser({ targetId, newPassword: resetPasswordInput });
      if (ok) {
        setResetTargetId(null);
        setResetPasswordInput('');
      }
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div className={`grid gap-5 ${isMobileMode ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'}`}>
      {/* Left Column: Current Profile & Change Password */}
      <div className="lg:col-span-5 space-y-5">
        <section className="bg-white rounded-2xl border border-stone-200/80 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-bakery-100 text-bakery-800 font-extrabold text-base flex items-center justify-center shrink-0">
                {currentUser.fullName.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-stone-900 text-sm truncate">
                  {currentUser.fullName}
                </h3>
                <p className="text-xs text-stone-500 truncate">
                  @{currentUser.username} · {USER_ROLE_LABELS[currentUser.role]}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-xs font-semibold text-stone-700 inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Keluar</span>
            </button>
          </div>

          <div className="pt-3 border-t border-stone-100 text-xs text-stone-600 space-y-1">
            <p>
              Mode penyimpanan akun:{' '}
              <strong className="text-stone-900">
                {session.source === 'cloud'
                  ? 'Google Sheets (Apps Script)'
                  : 'Penyimpanan Lokal Perangkat'}
              </strong>
            </p>
            <p className="text-[11px] text-stone-500">
              {ROLE_OPTIONS.find((r) => r.value === currentUser.role)?.summary}
            </p>
          </div>

          {isCloudConnected && !cloudAuthSupported && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
              <p className="leading-relaxed">
                Google Sheets Anda terhubung, tetapi <code className="font-mono">Code.gs</code>{' '}
                masih memakai versi lama sebelum fitur akun login. Perbarui skrip di Apps Script
                agar daftar akun sinkron antar perangkat.
              </p>
              <button
                type="button"
                onClick={onNavigateToAppsScript}
                className="text-xs font-bold text-amber-900 underline"
              >
                Buka Panduan &amp; Kode Google Sheets
              </button>
            </div>
          )}
        </section>

        <section className="bg-white rounded-2xl border border-stone-200/80 p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-bakery-600 shrink-0" />
            <h3 className="font-bold text-stone-900 text-sm">Ubah Password Saya</h3>
          </div>

          {pwdError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {pwdError}
            </p>
          )}

          <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-2.5">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-stone-600">Password Saat Ini</span>
              <input
                type="password"
                autoComplete="current-password"
                value={currentPwd}
                onChange={(e) => {
                  setCurrentPwd(e.target.value);
                  setPwdError(null);
                }}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:bg-white"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-stone-600">Password Baru</span>
              <input
                type="password"
                autoComplete="new-password"
                value={newPwd}
                onChange={(e) => {
                  setNewPwd(e.target.value);
                  setPwdError(null);
                }}
                placeholder="Minimal 6 karakter"
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:bg-white"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-stone-600">Konfirmasi Password Baru</span>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmNewPwd}
                onChange={(e) => {
                  setConfirmNewPwd(e.target.value);
                  setPwdError(null);
                }}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:bg-white"
              />
            </label>
            <button
              type="submit"
              disabled={isUpdatingPwd}
              className="w-full py-2.5 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white text-xs font-semibold transition whitespace-nowrap"
            >
              {isUpdatingPwd ? 'Menyimpan...' : 'Simpan Password Baru'}
            </button>
          </form>
        </section>
      </div>

      {/* Right Column: User Directory & Role Management (Admin) */}
      <div className="lg:col-span-7">
        {isAdmin ? (
          <section className="bg-white rounded-2xl border border-stone-200/80 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-bakery-600 shrink-0" />
                <div>
                  <h3 className="font-bold text-stone-900 text-sm">
                    Daftar Akun Pengguna ({users.length})
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Tambah akun untuk kasir atau tim produksi beserta batas akses menunya
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                className="px-3.5 py-2 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span>{showAddForm ? 'Tutup Form' : 'Tambah Akun'}</span>
              </button>
            </div>

            {showAddForm && (
              <form
                onSubmit={(e) => void handleCreateSubmit(e)}
                className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3"
              >
                <p className="text-xs font-bold text-stone-800">Buat Akun Baru</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-stone-600">Nama Lengkap</span>
                    <input
                      type="text"
                      required
                      value={addFullName}
                      onChange={(e) => setAddFullName(e.target.value)}
                      placeholder="Contoh: Siti Kasir"
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs text-stone-900"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-stone-600">Username</span>
                    <input
                      type="text"
                      required
                      autoCapitalize="none"
                      value={addUsername}
                      onChange={(e) => setAddUsername(e.target.value)}
                      placeholder="Contoh: kasir1"
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs text-stone-900"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-stone-600">Peran / Hak Akses</span>
                    <select
                      value={addRole}
                      onChange={(e) => setAddRole(e.target.value as UserRole)}
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs text-stone-900"
                    >
                      {ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-stone-600">Password Awal</span>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={addPassword}
                      onChange={(e) => setAddPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs text-stone-900"
                    />
                  </label>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="px-3 py-2 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-200/60"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isCreating}
                    className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isCreating ? 'Menyimpan...' : 'Simpan Akun'}</span>
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-stone-100">
              {users.map((u) => {
                const isSelf = u.id === currentUser.id;
                const isBusy = busyUserId === u.id;
                const isResetting = resetTargetId === u.id;
                return (
                  <div key={u.id} className="py-3.5 first:pt-1 last:pb-1 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-stone-900 truncate">
                            {u.fullName}
                          </span>
                          {isSelf && (
                            <span className="text-[11px] font-semibold text-bakery-700 whitespace-nowrap">
                              (Anda)
                            </span>
                          )}
                          <span
                            className={`text-[11px] font-semibold whitespace-nowrap ${
                              u.active ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            · {u.active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                        <p className="text-xs text-stone-500 tabular-nums truncate">
                          @{u.username}
                          {u.createdAt ? ` · Dibuat ${formatDate(u.createdAt)}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                        <select
                          aria-label={`Peran akun ${u.username}`}
                          disabled={isBusy}
                          value={u.role}
                          onChange={(e) => {
                            const nextRole = e.target.value as UserRole;
                            setBusyUserId(u.id);
                            void onUpdateUser({ targetId: u.id, role: nextRole }).finally(() =>
                              setBusyUserId(null)
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-stone-50 text-xs font-semibold text-stone-700"
                        >
                          {ROLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>

                        {!isSelf && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setBusyUserId(u.id);
                              void onUpdateUser({ targetId: u.id, active: !u.active }).finally(() =>
                                setBusyUserId(null)
                              );
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 whitespace-nowrap"
                          >
                            {u.active ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setResetTargetId(isResetting ? null : u.id);
                            setResetPasswordInput('');
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 whitespace-nowrap"
                        >
                          Reset Sandi
                        </button>

                        {!isSelf && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void onDeleteUser(u)}
                            aria-label={`Hapus akun ${u.username}`}
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isResetting && (
                      <div className="flex items-center gap-2 bg-stone-50 border border-stone-200 rounded-xl p-2.5">
                        <input
                          type="password"
                          minLength={6}
                          value={resetPasswordInput}
                          onChange={(e) => setResetPasswordInput(e.target.value)}
                          placeholder={`Password baru untuk @${u.username} (min. 6 karakter)`}
                          className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-900"
                        />
                        <button
                          type="button"
                          disabled={resetPasswordInput.length < 6 || isBusy}
                          onClick={() => void handleResetStaffPassword(u.id)}
                          className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Simpan</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ) : (
          <section className="bg-white rounded-2xl border border-stone-200/80 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-bakery-600 shrink-0" />
              <h3 className="font-bold text-stone-900 text-sm">
                Hak Akses Akun Anda: {USER_ROLE_LABELS[currentUser.role]}
              </h3>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              {ROLE_OPTIONS.find((r) => r.value === currentUser.role)?.summary} Untuk mengubah peran
              atau menambah akun baru, hubungi Owner / Admin toko.
            </p>
          </section>
        )}
      </div>
    </div>
  );
};
