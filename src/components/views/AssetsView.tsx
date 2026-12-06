import React, { useState } from 'react';
import { Download } from 'lucide-react';
import type { Asset } from '../../types/erp';
import { computeAssetMetrics } from '../../utils/erpLogic';
import { formatRupiah } from '../../utils/format';

interface AssetsViewProps {
  assets: Asset[];
  isMobileMode: boolean;
  onOpenAssetModal: (asset?: Asset) => void;
  onDeleteAsset: (asset: Asset) => void;
  onExportCSV: () => void;
}

const CONDITION_STYLES: Record<string, string> = {
  Baik: 'text-emerald-700',
  'Perlu Perawatan': 'text-amber-700',
  Rusak: 'text-rose-600',
};

export const AssetsView: React.FC<AssetsViewProps> = ({
  assets,
  isMobileMode,
  onOpenAssetModal,
  onDeleteAsset,
  onExportCSV,
}) => {
  const [catFilter, setCatFilter] = useState('all');
  const [condFilter, setCondFilter] = useState('all');
  const [search, setSearch] = useState('');

  const metrics = computeAssetMetrics(assets);

  const filtered = assets.filter(
    (a) =>
      (catFilter === 'all' || a.category === catFilter) &&
      (condFilter === 'all' || a.condition === condFilter) &&
      (a.name.toLowerCase().includes(search.toLowerCase()) ||
        (a.location || '').toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="space-y-3.5 sm:space-y-5">
      <div
        className={`grid gap-2.5 sm:gap-3.5 ${
          isMobileMode ? 'grid-cols-2' : 'grid-cols-2 xl:grid-cols-4'
        }`}
      >
        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-stone-200/80">
          <p className="text-[11px] sm:text-xs font-semibold text-stone-500">Total Nilai Aset</p>
          <p className="text-base sm:text-2xl font-extrabold text-stone-900 mt-0.5 sm:mt-1 tabular-nums">
            {formatRupiah(metrics.totalValue)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-stone-400 mt-0.5 truncate">
            Nilai perolehan aset
          </p>
        </div>

        <div className="bg-bakery-50 rounded-2xl p-3 sm:p-4 border border-bakery-200">
          <p className="text-[11px] sm:text-xs font-semibold text-bakery-800">Total Unit Aset</p>
          <p className="text-base sm:text-2xl font-extrabold text-bakery-900 mt-0.5 sm:mt-1 tabular-nums">
            {metrics.totalUnits} Unit
          </p>
          <p className="text-[10px] sm:text-[11px] text-bakery-700 mt-0.5 tabular-nums">
            {metrics.itemTypes} jenis peralatan
          </p>
        </div>

        <div className="bg-emerald-50 rounded-2xl p-3 sm:p-4 border border-emerald-200">
          <p className="text-[11px] sm:text-xs font-semibold text-emerald-800">Kondisi Baik</p>
          <p className="text-base sm:text-2xl font-extrabold text-emerald-900 mt-0.5 sm:mt-1 tabular-nums">
            {metrics.goodUnits} Unit
          </p>
          <p className="text-[10px] sm:text-[11px] text-emerald-700 mt-0.5">Siap operasional</p>
        </div>

        <div className="bg-amber-50 rounded-2xl p-3 sm:p-4 border border-amber-200">
          <p className="text-[11px] sm:text-xs font-semibold text-amber-800">Perawatan / Rusak</p>
          <p className="text-base sm:text-2xl font-extrabold text-amber-900 mt-0.5 sm:mt-1 tabular-nums">
            {metrics.issueUnits} Unit
          </p>
          <p className="text-[10px] sm:text-[11px] text-amber-700 mt-0.5">Perlu pengecekan</p>
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 bg-white p-3.5 sm:p-4 rounded-2xl border border-stone-200/80">
        <div className="space-y-2 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:gap-2 w-full md:w-auto">
          <div className="grid grid-cols-2 sm:flex gap-2">
            <select
              aria-label="Filter kategori aset"
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-medium"
            >
              <option value="all">Semua Kategori</option>
              <option value="Peralatan Dapur">Peralatan Dapur</option>
              <option value="Elektronik & Pendingin">Elektronik & Pendingin</option>
              <option value="Furnitur & Etalase">Furnitur & Etalase</option>
              <option value="Kendaraan">Kendaraan</option>
              <option value="Lainnya">Lainnya</option>
            </select>
            <select
              aria-label="Filter kondisi aset"
              value={condFilter}
              onChange={(e) => setCondFilter(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-medium"
            >
              <option value="all">Semua Kondisi</option>
              <option value="Baik">Baik</option>
              <option value="Perlu Perawatan">Perlu Perawatan</option>
              <option value="Rusak">Rusak</option>
            </select>
          </div>
          <input
            type="text"
            aria-label="Cari aset"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama aset / lokasi..."
            className="w-full sm:w-52 px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onExportCSV}
            className="px-3 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold transition inline-flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenAssetModal()}
            className="px-3 py-2 sm:px-4 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-semibold transition"
          >
            + Tambah Aset
          </button>
        </div>
      </div>

      {/* Mobile Compact Cards */}
      <div className={`${isMobileMode ? 'space-y-2.5' : 'space-y-2.5 md:hidden'}`}>
        {filtered.length === 0 ? (
          <div className="py-8 text-center text-xs text-stone-400 bg-white rounded-2xl border border-stone-200">
            Tidak ada data aset yang sesuai.
          </div>
        ) : (
          filtered.map((a) => (
            <div
              key={a.id}
              className="bg-white rounded-2xl border border-stone-200/80 p-3.5 space-y-2 tabular-nums"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-stone-900 text-xs truncate">{a.name}</p>
                  <p className="text-[10px] text-stone-400">
                    {a.category} · {a.location || '-'}
                  </p>
                </div>
                <span
                  className={`text-[11px] font-bold shrink-0 ${
                    CONDITION_STYLES[a.condition] || 'text-stone-700'
                  }`}
                >
                  {a.condition}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-stone-100 text-xs">
                <div>
                  <span className="font-extrabold text-stone-900">
                    {formatRupiah(Number(a.price) * Number(a.qty))}
                  </span>
                  <span className="text-[10px] text-stone-400 ml-1.5">({a.qty} unit)</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenAssetModal(a)}
                    className="px-2.5 py-1 rounded-lg bg-stone-100 text-stone-700 text-[11px] font-semibold"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteAsset(a)}
                    aria-label={`Hapus aset ${a.name}`}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 text-[11px] font-semibold"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div
        className={`${
          isMobileMode ? 'hidden' : 'hidden md:block'
        } bg-white rounded-2xl border border-stone-200/80 overflow-hidden`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 text-[11px] text-stone-500 border-b border-stone-200">
                <th className="py-3 px-5 font-semibold">Nama Aset & Lokasi</th>
                <th className="py-3 px-4 font-semibold">Kategori</th>
                <th className="py-3 px-4 font-semibold text-center">Qty</th>
                <th className="py-3 px-4 font-semibold">Tgl Beli</th>
                <th className="py-3 px-4 font-semibold text-right">Nilai Aset</th>
                <th className="py-3 px-4 font-semibold text-center">Kondisi</th>
                <th className="py-3 px-5 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-stone-400">
                    Tidak ada data aset yang sesuai.
                  </td>
                </tr>
              ) : (
                filtered.map((a) => (
                  <tr key={a.id} className="hover:bg-stone-50">
                    <td className="py-3 px-5">
                      <p className="font-bold text-stone-900 text-xs sm:text-sm">{a.name}</p>
                      <p className="text-[11px] text-stone-400">
                        {a.id} · {a.location || '-'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-stone-600">{a.category}</td>
                    <td className="py-3 px-4 text-center font-bold text-xs">{a.qty}</td>
                    <td className="py-3 px-4 text-xs text-stone-500 whitespace-nowrap">
                      {a.purchaseDate || '-'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <p className="font-bold text-xs text-stone-900">
                        {formatRupiah(Number(a.price) * Number(a.qty))}
                      </p>
                      {a.qty > 1 && (
                        <p className="text-[10px] text-stone-400">
                          {formatRupiah(a.price)}/unit
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <span
                        className={`text-xs font-bold ${
                          CONDITION_STYLES[a.condition] || 'text-stone-700'
                        }`}
                      >
                        {a.condition}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap space-x-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenAssetModal(a)}
                        className="text-xs font-semibold text-stone-600 hover:text-stone-900"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAsset(a)}
                        aria-label={`Hapus aset ${a.name}`}
                        className="text-xs font-semibold text-rose-600 hover:underline"
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
