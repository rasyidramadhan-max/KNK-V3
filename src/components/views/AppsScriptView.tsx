import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudOff,
  CloudUpload,
  Copy,
  FileCode2,
  Link2,
  Loader2,
  Unlink,
} from 'lucide-react';
import { APPS_SCRIPT_CODE } from '../../data/appsScriptCode';
import type { CloudSyncStatus } from '../../types/erp';
import { buildCloudShareLink, isValidGasUrl } from '../../utils/cloudSync';

interface AppsScriptViewProps {
  gasUrl: string;
  autoSync: boolean;
  syncStatus: CloudSyncStatus;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  isMobileMode: boolean;
  onSaveGasUrl: (url: string) => void;
  onClearGasUrl: () => void;
  onToggleAutoSync: (enabled: boolean) => void;
  onPullFromCloud: (overrideUrl?: string) => void;
  onPushToCloud: (overrideUrl?: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AppsScriptView: React.FC<AppsScriptViewProps> = ({
  gasUrl,
  autoSync,
  syncStatus,
  lastSyncAt,
  lastSyncError,
  isMobileMode,
  onSaveGasUrl,
  onClearGasUrl,
  onToggleAutoSync,
  onPullFromCloud,
  onPushToCloud,
  onNotify,
}) => {
  const [urlInput, setUrlInput] = useState(gasUrl);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  useEffect(() => {
    setUrlInput(gasUrl);
  }, [gasUrl]);

  const trimmedInput = urlInput.trim();
  const isInputValid = isValidGasUrl(trimmedInput);
  const isConnected = isValidGasUrl(gasUrl);
  const isSyncing = syncStatus === 'syncing';
  const effectiveUrl = isInputValid ? trimmedInput : gasUrl;
  const shareLink =
    typeof window !== 'undefined' && isConnected
      ? buildCloudShareLink(window.location.href, gasUrl)
      : '';

  const copyText = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fall through to textarea fallback
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopyCode = async () => {
    const ok = await copyText(APPS_SCRIPT_CODE);
    if (ok) {
      setCopiedCode(true);
      onNotify('Kode Google Apps Script (Code.gs) berhasil disalin!', 'success');
      setTimeout(() => setCopiedCode(false), 2500);
    } else {
      onNotify('Gagal menyalin otomatis. Silakan salin manual dari kotak kode.', 'error');
    }
  };

  const handleCopyShareLink = async () => {
    if (!shareLink) return;
    const ok = await copyText(shareLink);
    if (ok) {
      setCopiedShareLink(true);
      onNotify('Link Cloud GitHub Pages berhasil disalin!', 'success');
      setTimeout(() => setCopiedShareLink(false), 2500);
    } else {
      onNotify('Gagal menyalin Link Cloud.', 'error');
    }
  };

  const handleSubmitUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isInputValid) {
      onNotify('Masukkan URL Web App Apps Script yang valid (diawali https://).', 'error');
      return;
    }
    onSaveGasUrl(trimmedInput);
  };

  const formattedLastSync = (() => {
    if (!lastSyncAt) return null;
    try {
      return new Date(lastSyncAt).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return lastSyncAt;
    }
  })();

  return (
    <div className={`grid gap-5 ${isMobileMode ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>
      {/* Card 1: Connection & Sync Controls */}
      <div className="bg-white rounded-2xl border border-stone-200/80 p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
              <Cloud className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-stone-900 text-sm">Database Google Sheets (Apps Script)</h3>
              <p className="text-[11px] text-stone-500">
                HTML di-host di GitHub Pages, data tersimpan &amp; sinkron otomatis ke Google Sheets
              </p>
            </div>
          </div>

          {isSyncing ? (
            <span className="text-xs font-bold text-bakery-700 inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>Menyinkronkan...</span>
            </span>
          ) : syncStatus === 'error' ? (
            <span className="text-xs font-bold text-rose-600 inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Gagal Sinkron</span>
            </span>
          ) : isConnected ? (
            <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Terhubung</span>
            </span>
          ) : (
            <span className="text-xs font-bold text-stone-500 inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
              <CloudOff className="w-3.5 h-3.5 shrink-0" />
              <span>Belum Konek</span>
            </span>
          )}
        </div>

        <form onSubmit={handleSubmitUrl} className="space-y-2.5">
          <label
            htmlFor="gas-url-input"
            className="block text-xs font-semibold text-stone-700"
          >
            URL Web App Google Apps Script
          </label>
          <input
            id="gas-url-input"
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://script.google.com/macros/s/AKfycb.../exec"
            className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 bg-stone-50 text-xs font-mono text-stone-800 focus:outline-none focus:ring-2 focus:ring-bakery-500 focus:bg-white"
          />
          {trimmedInput !== '' && !isInputValid && (
            <p className="text-[11px] text-rose-600 font-medium">
              URL harus lengkap dan diawali <code className="font-mono">https://</code>.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={!isInputValid || isSyncing}
              className="flex-1 min-w-[160px] py-2.5 px-4 rounded-xl bg-bakery-600 hover:bg-bakery-700 disabled:opacity-50 text-white text-xs font-semibold shadow-sm transition inline-flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Simpan URL &amp; Tarik Data</span>
            </button>
            {isConnected && (
              <button
                type="button"
                onClick={onClearGasUrl}
                disabled={isSyncing}
                className="py-2.5 px-3.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold transition inline-flex items-center justify-center gap-1.5"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>Putuskan</span>
              </button>
            )}
          </div>
        </form>

        {/* Auto-sync toggle */}
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-stone-50 border border-stone-200/80">
          <div className="min-w-0">
            <p className="text-xs font-bold text-stone-800">Sinkronisasi Otomatis (Real-time Save)</p>
            <p className="text-[11px] text-stone-500">
              Otomatis kirim ke Google Sheets setiap transaksi Kasir, PO, Produksi, atau Arus Kas berubah
            </p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={autoSync}
              onChange={(e) => onToggleAutoSync(e.target.checked)}
              aria-label="Aktifkan sinkronisasi otomatis ke Google Sheets"
              className="sr-only peer"
            />
            <div className="w-10 h-5 bg-stone-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-bakery-500 rounded-full peer peer-checked:bg-emerald-600 transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
          </label>
        </div>

        {/* Manual Pull & Push */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!isValidGasUrl(effectiveUrl) || isSyncing}
            onClick={() => onPullFromCloud(effectiveUrl)}
            className="py-2.5 px-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-xs font-semibold transition inline-flex items-center justify-center gap-2"
          >
            <CloudDownload className="w-4 h-4" />
            <span>Tarik dari GSheet</span>
          </button>

          <button
            type="button"
            disabled={!isValidGasUrl(effectiveUrl) || isSyncing}
            onClick={() => onPushToCloud(effectiveUrl)}
            className="py-2.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition inline-flex items-center justify-center gap-2"
          >
            <CloudUpload className="w-4 h-4" />
            <span>Simpan &amp; Kirim ke GSheet</span>
          </button>
        </div>

        {formattedLastSync && (
          <p className="text-[11px] text-stone-500">
            Sinkronisasi terakhir: <strong className="text-stone-700">{formattedLastSync}</strong>
          </p>
        )}

        {lastSyncError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Terjadi kendala sinkronisasi</p>
              <p className="text-[11px] mt-0.5">{lastSyncError}</p>
            </div>
          </div>
        )}

        {/* Cloud Share Link for Android / iPhone GitHub Pages */}
        {isConnected && shareLink && (
          <div className="p-3.5 rounded-xl bg-bakery-50 border border-bakery-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-bakery-900 inline-flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" />
                <span>Link Cloud GitHub Pages (Multi-Perangkat)</span>
              </span>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="px-2.5 py-1 rounded-lg bg-bakery-600 hover:bg-bakery-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
              >
                {copiedShareLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedShareLink ? 'Tersalin' : 'Salin Link'}</span>
              </button>
            </div>
            <p className="text-[11px] text-bakery-800 leading-relaxed">
              Buka link di bawah ini dari Chrome Android/iPhone agar perangkat lain langsung terhubung ke Google Sheets yang sama tanpa input URL lagi:
            </p>
            <p className="p-2 rounded-lg bg-white border border-bakery-200/80 text-[10px] font-mono text-stone-700 break-all select-all">
              {shareLink}
            </p>
          </div>
        )}

        <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-[11px] text-stone-600 leading-relaxed space-y-1">
          <p className="font-bold text-stone-800">Tips GitHub Pages Permanen:</p>
          <p>
            Jika ingin URL Apps Script langsung tertanam otomatis di hasil build GitHub Pages, tambahkan Repository Variable bernama{' '}
            <code className="font-mono bg-white px-1 py-0.5 rounded border border-stone-200">VITE_GAS_URL</code>{' '}
            di <strong>Settings → Secrets and variables → Actions → Variables</strong> pada repo GitHub Anda.
          </p>
        </div>
      </div>

      {/* Card 2: Apps Script Code & Tutorial */}
      <div className="bg-white rounded-2xl border border-stone-200/80 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-stone-100 text-stone-700 border border-stone-200 shrink-0">
              <FileCode2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-stone-900 text-sm">Kode Backend Apps Script (Code.gs)</h3>
              <p className="text-[11px] text-stone-500">
                Salin ke Google Spreadsheet agar dapat menyimpan 11 tab tabel ERP &amp; akun login
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyCode}
            className="px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCode ? 'Kode Disalin' : 'Salin Code.gs'}</span>
          </button>
        </div>

        <ol className="list-decimal list-inside space-y-1.5 text-xs text-stone-700 bg-stone-50 p-3.5 rounded-xl border border-stone-200/80 leading-relaxed">
          <li>Buat <strong>Google Spreadsheet</strong> baru di Google Drive Anda.</li>
          <li>Klik menu <strong>Extensions → Apps Script</strong>.</li>
          <li>Hapus isi editor, tempel kode <code className="font-mono">Code.gs</code> di bawah, lalu simpan (<code className="font-mono">Ctrl+S</code>).</li>
          <li>
            Klik <strong>Deploy → New deployment</strong> → pilih <strong>Web app</strong> → Execute as: <strong>Me</strong> → Who has access: <strong>Anyone</strong> → klik <strong>Deploy</strong>.
          </li>
          <li>Salin <strong>Web app URL</strong> (<code className="font-mono">.../exec</code>) dan tempel ke form sebelah kiri.</li>
        </ol>

        <div className="rounded-xl border border-stone-800 bg-stone-950 overflow-hidden">
          <div className="px-3 py-2 bg-stone-900 border-b border-stone-800 flex items-center justify-between gap-3 text-[11px] text-stone-400">
            <span className="font-mono shrink-0 text-stone-200">gas/Code.gs</span>
            <span className="truncate">11 Sheets: Profil, Produk, BahanBaku, MutasiBahan, NotaPembelian, Produksi, PreOrder, TransaksiPOS, ArusKas, Aset, AkunPengguna</span>
          </div>
          <pre className="p-3 text-[11px] font-mono text-stone-200 overflow-x-auto max-h-72 leading-relaxed">
            {APPS_SCRIPT_CODE}
          </pre>
        </div>
      </div>
    </div>
  );
};
