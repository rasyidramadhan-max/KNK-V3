import React, { useEffect, useState } from 'react';
import { Download, ImageOff, Loader2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { getInvoicePhoto, type StoredInvoicePhoto } from '../../utils/invoiceStorage';
import { formatDate, formatRupiah } from '../../utils/format';

export interface InvoicePhotoTarget {
  photoId: string;
  title: string;
  subtitle?: string;
  amount?: number;
  date?: string;
}

interface InvoicePhotoModalProps {
  target: InvoicePhotoTarget | null;
  onClose: () => void;
}

export const InvoicePhotoModal: React.FC<InvoicePhotoModalProps> = ({ target, onClose }) => {
  const [photo, setPhoto] = useState<StoredInvoicePhoto | null>(null);
  const [loading, setLoading] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (!target) {
      setPhoto(null);
      setZoomed(false);
      return;
    }
    let active = true;
    setLoading(true);
    setZoomed(false);
    void getInvoicePhoto(target.photoId).then((res) => {
      if (!active) return;
      setPhoto(res);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [target]);

  if (!target) return null;

  const handleDownload = () => {
    if (!photo?.dataUrl) return;
    const a = document.createElement('a');
    a.href = photo.dataUrl;
    const safeName = (target.title || 'faktur').replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase();
    a.download = `${safeName}.jpg`;
    a.click();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-photo-viewer-title"
      className="fixed inset-0 z-[60] bg-stone-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-stone-100 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="invoice-photo-viewer-title"
              className="font-bold text-stone-900 text-sm sm:text-base truncate"
            >
              {target.title}
            </h3>
            <p className="text-[11px] text-stone-500 truncate tabular-nums">
              {[
                target.subtitle,
                target.date ? formatDate(target.date) : '',
                typeof target.amount === 'number' && target.amount > 0
                  ? formatRupiah(target.amount)
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {photo?.dataUrl && (
              <>
                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  aria-label={zoomed ? 'Perkecil foto faktur' : 'Perbesar foto faktur'}
                  className="p-2 rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-50 hover:text-stone-900 transition"
                >
                  {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  aria-label="Unduh foto faktur"
                  className="p-2 rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-50 hover:text-stone-900 transition"
                >
                  <Download className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup tampilan foto faktur"
              className="p-2 rounded-xl text-stone-400 hover:text-stone-800 hover:bg-stone-100 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-stone-900/5 p-3 sm:p-4 flex items-center justify-center min-h-[260px]">
          {loading ? (
            <div className="flex flex-col items-center gap-2 text-stone-500 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-bakery-600" />
              <span>Memuat foto faktur...</span>
            </div>
          ) : photo?.dataUrl ? (
            <img
              src={photo.dataUrl}
              alt={`Foto faktur ${target.title}`}
              className={`rounded-xl border border-stone-200 bg-white shadow-sm transition-transform duration-200 ${
                zoomed ? 'w-full max-w-none cursor-zoom-out' : 'max-h-[70vh] w-auto object-contain cursor-zoom-in'
              }`}
              onClick={() => setZoomed((z) => !z)}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-center py-8 px-4">
              <ImageOff className="w-8 h-8 text-stone-400" />
              <p className="text-xs font-semibold text-stone-700">
                Foto tidak ditemukan di penyimpanan perangkat ini.
              </p>
              <p className="text-[11px] text-stone-500 max-w-xs">
                Foto faktur tersimpan secara lokal di browser tempat faktur pertama kali difoto.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
