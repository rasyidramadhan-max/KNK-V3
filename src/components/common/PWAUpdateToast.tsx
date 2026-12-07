import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import {
  applySwUpdate,
  dismissSwUpdate,
  getSwUpdateSnapshot,
  subscribeSwUpdate,
  type SwUpdateSnapshot,
} from '../../utils/swUpdate';

export const PWAUpdateToast: React.FC = () => {
  const [snapshot, setSnapshot] = useState<SwUpdateSnapshot>(getSwUpdateSnapshot);

  useEffect(() => {
    return subscribeSwUpdate(setSnapshot);
  }, []);

  if (!snapshot.updateAvailable) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 inset-x-3 sm:inset-x-auto sm:bottom-6 sm:right-6 z-50 sm:max-w-sm w-auto pointer-events-auto"
    >
      <div className="bg-stone-900 text-white border border-stone-700/90 rounded-2xl shadow-2xl p-3.5 sm:p-4 flex items-start gap-3">
        <div className="w-8 h-8 rounded-xl bg-bakery-600 text-white flex items-center justify-center shrink-0 mt-0.5">
          <RefreshCw className={`w-4 h-4 ${snapshot.isUpdating ? 'animate-spin' : ''}`} />
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-white leading-tight">Update Tersedia</p>
              <p className="text-[11px] text-stone-300 leading-relaxed mt-0.5">
                Versi terbaru aplikasi siap dimuat tanpa perlu hapus cache manual.
              </p>
            </div>
            <button
              type="button"
              onClick={dismissSwUpdate}
              disabled={snapshot.isUpdating}
              aria-label="Tutup notifikasi update"
              className="p-1 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition shrink-0 disabled:opacity-40"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={snapshot.isUpdating}
              onClick={() => void applySwUpdate()}
              className="px-3 py-1.5 rounded-xl bg-bakery-600 hover:bg-bakery-500 disabled:opacity-70 text-white text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${snapshot.isUpdating ? 'animate-spin' : ''}`} />
              <span>{snapshot.isUpdating ? 'Memperbarui...' : 'Muat Ulang'}</span>
            </button>
            <button
              type="button"
              disabled={snapshot.isUpdating}
              onClick={dismissSwUpdate}
              className="px-2.5 py-1.5 rounded-xl text-stone-300 hover:text-white hover:bg-stone-800 text-xs font-semibold transition whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              Nanti
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
