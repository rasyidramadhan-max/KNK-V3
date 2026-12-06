import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { BrandConfig } from '../../types/erp';
import { extractGasUrlFromSearch, isValidGasUrl } from '../../utils/cloudSync';
import { getBrandFallbackLogo } from '../../utils/format';

interface LoginViewProps {
  brand: BrandConfig;
  hasAccounts: boolean;
  isCheckingCloud: boolean;
  isCloudConnected: boolean;
  cloudAuthSupported: boolean;
  gasUrl: string;
  authError: string | null;
  onLogin: (username: string, password: string) => Promise<void>;
  onSetupFirstAdmin: (params: {
    fullName: string;
    username: string;
    password: string;
  }) => Promise<void>;
  onConnectGasUrl: (url: string) => Promise<void>;
  onDisconnectGasUrl: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  brand,
  hasAccounts,
  isCheckingCloud,
  isCloudConnected,
  cloudAuthSupported,
  gasUrl,
  authError,
  onLogin,
  onSetupFirstAdmin,
  onConnectGasUrl,
  onDisconnectGasUrl,
}) => {
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showCloudConfig, setShowCloudConfig] = useState(false);
  const [gasInput, setGasInput] = useState(gasUrl);
  const [isConnectingGas, setIsConnectingGas] = useState(false);

  const fallbackLogo = getBrandFallbackLogo();
  const logoSrc = brand.logo || fallbackLogo;
  const effectiveError = localError || authError;

  const isSetupMode = !hasAccounts;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser) {
      setLocalError('Username wajib diisi.');
      return;
    }

    if (isSetupMode) {
      if (fullName.trim().length < 2) {
        setLocalError('Nama lengkap minimal 2 karakter.');
        return;
      }
      if (!/^[a-z0-9._-]{3,32}$/.test(cleanUser)) {
        setLocalError(
          'Username harus 3–32 karakter (huruf kecil, angka, titik, garis bawah, atau strip).'
        );
        return;
      }
      if (password.length < 6) {
        setLocalError('Password minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Konfirmasi password tidak sama.');
        return;
      }

      setIsSubmitting(true);
      try {
        await onSetupFirstAdmin({
          fullName: fullName.trim(),
          username: cleanUser,
          password,
        });
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!password) {
      setLocalError('Password wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onLogin(cleanUser, password);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConnectCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const trimmed = gasInput.trim();
    let target = trimmed;
    if (trimmed.includes('?')) {
      try {
        const parsed = new URL(trimmed);
        const fromParam = extractGasUrlFromSearch(parsed.search);
        if (fromParam) target = fromParam;
      } catch {
        // keep trimmed
      }
    }
    if (!isValidGasUrl(target)) {
      setLocalError('Masukkan URL Apps Script (https://script.google.com/...) atau Link Cloud yang valid.');
      return;
    }
    setIsConnectingGas(true);
    try {
      await onConnectGasUrl(target);
      setShowCloudConfig(false);
    } finally {
      setIsConnectingGas(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-stone-100 text-stone-900">
      {/* Left Brand Showcase (Desktop) */}
      <aside className="hidden lg:flex lg:col-span-5 bg-stone-900 text-stone-100 flex-col justify-between p-10 xl:p-12 border-r border-stone-800">
        <div className="flex items-center gap-3.5">
          <img
            src={logoSrc}
            onError={(e) => {
              e.currentTarget.src = fallbackLogo;
            }}
            referrerPolicy="no-referrer"
            alt={`Logo ${brand.name}`}
            className="w-12 h-12 rounded-2xl object-cover border border-stone-700 bg-bakery-500 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-base font-bold text-white truncate">{brand.name}</p>
            <p className="text-xs text-stone-400 truncate">
              {brand.subtitle || 'ERP Bakery, PO & POS'}
            </p>
          </div>
        </div>

        <div className="space-y-6 max-w-md">
          <h1 className="text-3xl xl:text-4xl font-extrabold tracking-tight text-white leading-tight [text-wrap:balance]">
            Kelola Kasir, Pre-Order, Produksi, dan Arus Kas dalam Satu Tempat
          </h1>
          <p className="text-sm text-stone-300 leading-relaxed">
            Akses sistem operasional toko secara aman per akun untuk Owner, Kasir, dan Tim Produksi.
          </p>

          <div className="space-y-3 pt-2 border-t border-stone-800 text-sm text-stone-300">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-4 h-4 text-bakery-400 shrink-0" />
              <span>Hak akses terpisah antara Owner, Kasir, dan Produksi</span>
            </div>
            <div className="flex items-center gap-3">
              <Cloud className="w-4 h-4 text-bakery-400 shrink-0" />
              <span>Sinkronisasi akun &amp; data real-time lewat Google Sheets</span>
            </div>
            <div className="flex items-center gap-3">
              <UserCheck className="w-4 h-4 text-bakery-400 shrink-0" />
              <span>Riwayat kas, nota bahan, dan faktur QRIS tetap terjaga</span>
            </div>
          </div>
        </div>

        <p className="text-xs text-stone-500">
          {brand.address || 'Kin & Krust Bakery Management'}
        </p>
      </aside>

      {/* Right Authentication Surface */}
      <main className="lg:col-span-7 flex flex-col items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md space-y-5">
          {/* Mobile Brand Lockup */}
          <div className="flex lg:hidden items-center justify-center gap-3">
            <img
              src={logoSrc}
              onError={(e) => {
                e.currentTarget.src = fallbackLogo;
              }}
              referrerPolicy="no-referrer"
              alt={`Logo ${brand.name}`}
              className="w-11 h-11 rounded-2xl object-cover border border-stone-200 bg-bakery-500 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-extrabold text-stone-900 text-base leading-tight truncate">
                {brand.name}
              </h1>
              <p className="text-xs text-stone-500 truncate">
                {brand.subtitle || 'ERP Bakery, PO & POS'}
              </p>
            </div>
          </div>

          <section className="bg-white rounded-2xl border border-stone-200/90 p-5 sm:p-7 space-y-5 shadow-xs">
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-stone-900 tracking-tight">
                {isSetupMode ? 'Buat Akun Owner Pertama' : 'Masuk ke Sistem ERP'}
              </h2>
              <p className="text-xs text-stone-500 leading-relaxed">
                {isSetupMode
                  ? 'Siapkan akun Owner/Admin utama terlebih dahulu untuk mengamankan akses toko dan menambah akun kasir atau staf.'
                  : 'Masukkan username dan password akun Anda untuk melanjutkan.'}
              </p>
            </div>

            {isCheckingCloud && (
              <div className="flex items-center gap-2 rounded-xl bg-stone-50 border border-stone-200 px-3 py-2.5 text-xs text-stone-600">
                <Loader2 className="w-4 h-4 animate-spin text-bakery-600 shrink-0" />
                <span>Memeriksa daftar akun dari Google Sheets...</span>
              </div>
            )}

            {effectiveError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs text-rose-800"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{effectiveError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              {isSetupMode && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-stone-700">Nama Lengkap Owner</span>
                  <input
                    type="text"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder="Contoh: Rasyid Ramadhan"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:border-bakery-500 focus:bg-white transition"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-stone-700">Username</span>
                <input
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setLocalError(null);
                  }}
                  placeholder={isSetupMode ? 'Contoh: owner atau admin' : 'Masukkan username'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:border-bakery-500 focus:bg-white transition"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-stone-700">Password</span>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder={isSetupMode ? 'Minimal 6 karakter' : 'Masukkan password'}
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:border-bakery-500 focus:bg-white transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-stone-500 hover:text-stone-800 hover:bg-stone-100 transition"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              {isSetupMode && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-stone-700">Konfirmasi Password</span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder="Ulangi password"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:border-bakery-500 focus:bg-white transition"
                  />
                </label>
              )}

              <button
                type="submit"
                disabled={isSubmitting || isCheckingCloud}
                className="w-full py-2.5 px-4 rounded-xl bg-bakery-600 hover:bg-bakery-700 disabled:opacity-60 text-white text-sm font-bold transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>{isSetupMode ? 'Menyimpan Akun...' : 'Memverifikasi...'}</span>
                  </>
                ) : (
                  <>
                    {isSetupMode ? (
                      <KeyRound className="w-4 h-4 shrink-0" />
                    ) : (
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    )}
                    <span>{isSetupMode ? 'Buat Akun Owner & Masuk' : 'Masuk'}</span>
                  </>
                )}
              </button>
            </form>

            {/* Cloud Google Sheets Connection Option */}
            <div className="pt-3 border-t border-stone-100 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-stone-500 inline-flex items-center gap-1.5 min-w-0 truncate">
                  <Cloud className="w-3.5 h-3.5 shrink-0 text-stone-400" />
                  <span className="truncate">
                    {isCloudConnected
                      ? cloudAuthSupported
                        ? 'Terhubung ke Google Sheets'
                        : 'GSheet terhubung (mode lokal aktif)'
                      : 'Database Lokal (belum konek GSheet)'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowCloudConfig((prev) => !prev)}
                  className="font-semibold text-bakery-700 hover:text-bakery-800 whitespace-nowrap shrink-0"
                >
                  {showCloudConfig
                    ? 'Tutup'
                    : isCloudConnected
                      ? 'Ganti URL'
                      : 'Konek GSheet'}
                </button>
              </div>

              {showCloudConfig && (
                <form
                  onSubmit={(e) => void handleConnectCloud(e)}
                  className="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-2"
                >
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-stone-700">
                      Tempel URL Apps Script atau Link Cloud Toko
                    </span>
                    <input
                      type="url"
                      value={gasInput}
                      onChange={(e) => setGasInput(e.target.value)}
                      placeholder="https://script.google.com/macros/s/.../exec"
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs font-mono text-stone-800"
                    />
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isConnectingGas}
                      className="flex-1 py-2 px-3 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white text-xs font-semibold transition whitespace-nowrap"
                    >
                      {isConnectingGas ? 'Menghubungkan...' : 'Hubungkan'}
                    </button>
                    {isCloudConnected && (
                      <button
                        type="button"
                        onClick={() => {
                          onDisconnectGasUrl();
                          setGasInput('');
                          setShowCloudConfig(false);
                        }}
                        className="py-2 px-3 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-xs font-semibold text-stone-700 whitespace-nowrap"
                      >
                        Putus
                      </button>
                    )}
                  </div>
                </form>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
