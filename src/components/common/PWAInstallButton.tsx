import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isIOSChrome, isAndroid, install } =
    usePWAInstall();
  const [guideMode, setGuideMode] = useState<'ios' | 'android' | null>(null);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS && !isAndroid) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    if (isIOS) {
      setGuideMode('ios');
      return;
    }
    if (isAndroid) {
      setGuideMode('android');
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="Install Aplikasi ke HP"
        title="Install Kin & Krust App ke layar utama HP"
        className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-800 text-xs font-semibold transition whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-bakery-600" />
        <span className="hidden sm:inline">Install App</span>
        <span className="sm:hidden">Install</span>
      </button>

      {guideMode &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-stone-950/60 backdrop-blur-xs p-3 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
          >
          <div className="w-full max-w-sm rounded-2xl bg-white border border-stone-200 shadow-2xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-stone-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-bakery-100 text-bakery-700 flex items-center justify-center">
                  <Smartphone className="w-4 h-4" />
                </span>
                <div>
                  <h3 id="pwa-guide-title" className="text-sm font-bold text-stone-900">
                    {guideMode === 'ios'
                      ? 'Install di iPhone / iPad'
                      : 'Install di Android Chrome'}
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Jalankan seperti aplikasi penuh tanpa bar browser
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideMode(null)}
                aria-label="Tutup panduan install"
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs text-stone-700 leading-relaxed">
              {guideMode === 'ios' ? (
                <ol className="space-y-2.5 list-decimal pl-4">
                  <li>
                    {isIOSChrome ? (
                      <>
                        Ketuk ikon <strong className="inline-flex items-center gap-1 text-stone-900"><Share className="w-3.5 h-3.5 text-bakery-600" /> Bagikan (Share)</strong> di kanan atas bilah alamat Chrome.
                      </>
                    ) : (
                      <>
                        Ketuk ikon <strong className="inline-flex items-center gap-1 text-stone-900"><Share className="w-3.5 h-3.5 text-bakery-600" /> Bagikan (Share)</strong> di bilah bawah Safari (atau kanan atas Chrome iPhone).
                      </>
                    )}
                  </li>
                  <li>
                    Gulir lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
                  </li>
                  <li>
                    Ketuk <strong>Tambah (Add)</strong> di pojok kanan atas — ikon <strong>Kin &amp; Krust App</strong> langsung muncul di layar utama iPhone Anda.
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2.5 list-decimal pl-4">
                  <li>
                    Pastikan tautan dibuka langsung di tab <strong>Google Chrome</strong> (bukan di dalam pratinjau/iframe).
                  </li>
                  <li>
                    Ketuk ikon menu <strong className="inline-flex items-center gap-0.5 text-stone-900"><MoreVertical className="w-3.5 h-3.5 text-bakery-600" /> Tiga Titik</strong> di kanan atas Chrome.
                  </li>
                  <li>
                    Pilih <strong>Tambahkan ke layar utama</strong> atau <strong>Install aplikasi</strong>, lalu ketuk <strong>Install</strong>.
                  </li>
                </ol>
              )}

              <button
                type="button"
                onClick={() => setGuideMode(null)}
                className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-semibold text-xs transition"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
