import React, { useRef } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type { AppState } from '../../types/erp';

interface DataBackupViewProps {
  state: AppState;
  isMobileMode: boolean;
  onExportBackup: () => void;
  onImportBackupFile: (file: File) => void;
  onResetDemo: () => void;
}

export const DataBackupView: React.FC<DataBackupViewProps> = ({
  state,
  isMobileMode,
  onExportBackup,
  onImportBackupFile,
  onResetDemo,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const estimatedKb = (() => {
    try {
      const bytes = new Blob([JSON.stringify(state)]).size;
      return Math.max(1, Math.round(bytes / 1024));
    } catch {
      return 0;
    }
  })();

  const stats = [
    { label: 'Produk Katalog', value: state.products.length },
    { label: 'Bahan Baku', value: state.ingredients.length },
    { label: 'Pre-Order (PO)', value: state.preorders.length },
    { label: 'Transaksi Kasir', value: state.sales.length },
    { label: 'Pelanggan (CRM)', value: state.customers.length },
    { label: 'Batch Produksi', value: state.productions.length },
    { label: 'Mutasi Arus Kas', value: state.cashflow.length },
    { label: 'Nota Belanja', value: state.purchases.length },
    { label: 'Aset & Inventaris', value: state.assets.length },
  ];

  return (
    <div className={`grid gap-5 ${isMobileMode ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>
      {/* Card 1: Backup & Restore JSON */}
      <div className="bg-white rounded-2xl border border-stone-200/80 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-bakery-50 text-bakery-700 border border-bakery-200">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-stone-900 text-sm">Backup &amp; Pulihkan Data (JSON)</h3>
              <p className="text-[11px] text-stone-500">
                Simpan cadangan atau pindahkan data antar perangkat
              </p>
            </div>
          </div>
          <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Tersimpan Lokal</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onExportBackup}
            className="py-3 px-4 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold shadow-sm transition inline-flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Unduh Backup (.json)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="py-3 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold shadow-sm transition inline-flex items-center justify-center gap-2"
          >
            <Upload className="w-4 h-4" />
            <span>Pulihkan dari File (.json)</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            aria-label="Pilih file backup JSON"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onImportBackupFile(file);
              }
              e.target.value = '';
            }}
          />
        </div>

        <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-700 leading-relaxed space-y-1.5">
          <p className="font-bold text-stone-900">Mode Offline-First (GitHub Pages / PWA)</p>
          <p>
            Seluruh transaksi Kasir, Pre-Order, Stok, Arus Kas, Logo Toko, dan Pengaturan Struk/QRIS
            disimpan langsung di penyimpanan browser perangkat Anda sehingga tetap bisa digunakan
            walaupun sedang offline.
          </p>
          <p className="text-[11px] text-stone-500">
            Tips: Unduh file <code className="font-mono">.json</code> secara berkala untuk cadangan
            atau saat ingin memindahkan data ke HP / laptop lain.
          </p>
        </div>

        <div className="pt-3 border-t border-stone-100 flex justify-between items-center gap-2">
          <span className="text-xs text-stone-500">Ingin mengulang data contoh awal?</span>
          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:underline shrink-0 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Data Demo</span>
          </button>
        </div>
      </div>

      {/* Card 2: Ringkasan Data Tersimpan */}
      <div className="bg-white rounded-2xl border border-stone-200/80 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-stone-100 text-stone-700 border border-stone-200">
              <HardDrive className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-stone-900 text-sm">Ringkasan Penyimpanan Lokal</h3>
              <p className="text-[11px] text-stone-500">
                Toko aktif: <strong className="text-stone-700">{state.brand.name}</strong>
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-stone-600 tabular-nums">
            ~{estimatedKb} KB
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {stats.map((item) => (
            <div
              key={item.label}
              className="p-3 rounded-xl bg-stone-50 border border-stone-200/80 space-y-0.5"
            >
              <p className="text-[11px] text-stone-500 truncate">{item.label}</p>
              <p className="text-base font-extrabold text-stone-900 tabular-nums">
                {item.value}
              </p>
            </div>
          ))}
        </div>

        <div className="p-3.5 rounded-xl bg-bakery-50 border border-bakery-200 text-xs text-bakery-900 leading-relaxed space-y-1">
          <p className="font-bold">Isi File Cadangan Lengkap:</p>
          <p className="text-[11px] text-bakery-800">
            Satu file backup mencakup seluruh data produk, resep BOM, bahan baku, nota belanja,
            batch produksi, Pre-Order &amp; riwayat bayar, transaksi POS, database pelanggan CRM,
            arus kas, aset, profil toko, serta kode QRIS &amp; format struk thermal.
          </p>
        </div>
      </div>
    </div>
  );
};
