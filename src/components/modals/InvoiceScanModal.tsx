import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Loader2,
  Plus,
  ReceiptText,
  RefreshCw,
  Trash2,
  Upload,
  Wallet,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Ingredient, Product, PurchaseItem } from '../../types/erp';
import { simulatePurchaseNotaMarginImpact } from '../../utils/analyticsLogic';
import { formatRupiah } from '../../utils/format';
import {
  buildExpenseNoteFromParts,
  normalizeScannedInvoice,
  preparePurchaseItemsFromDrafts,
  validateInvoicePhotoMeta,
  type InvoiceDocMode,
  type InvoiceDraftItem,
  type RawScannedInvoice,
} from '../../utils/invoiceLogic';
import {
  compressInvoiceImageFile,
  createInvoicePhotoId,
  saveInvoicePhoto,
} from '../../utils/invoiceStorage';

interface InvoiceScanModalProps {
  isOpen: boolean;
  initialMode: 'auto' | InvoiceDocMode;
  ingredients: Ingredient[];
  products: Product[];
  onClose: () => void;
  onConfirmPurchase: (payload: {
    notaNo: string;
    date: string;
    supplier: string;
    extraFee: number;
    items: PurchaseItem[];
    newIngredients: Ingredient[];
    updatePrice: boolean;
    recordCashflow: boolean;
    receiptPhotoId: string;
  }) => void;
  onConfirmExpense: (payload: {
    date: string;
    category: string;
    amount: number;
    note: string;
    receiptPhotoId: string;
  }) => void;
  onNotify: (msg: string, type: 'error' | 'info' | 'success') => void;
}

type ModalStage = 'upload' | 'scanning' | 'confirm';

const EXPENSE_CATEGORIES = [
  'Belanja Bahan Baku',
  'Gas & Kemasan',
  'Listrik & Air',
  'Biaya MDR GoPay',
  'Gaji Karyawan',
  'Operasional Lainnya',
];

function getTodayYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const InvoiceScanModal: React.FC<InvoiceScanModalProps> = ({
  isOpen,
  initialMode,
  ingredients,
  products,
  onClose,
  onConfirmPurchase,
  onConfirmExpense,
  onNotify,
}) => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [stage, setStage] = useState<ModalStage>('upload');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [zoomPhoto, setZoomPhoto] = useState(false);
  const [showMobilePhoto, setShowMobilePhoto] = useState(true);

  // Confirm form state
  const [mode, setMode] = useState<InvoiceDocMode>(
    initialMode === 'expense' ? 'expense' : 'purchase'
  );
  const [notaNo, setNotaNo] = useState('');
  const [date, setDate] = useState(getTodayYmd());
  const [vendor, setVendor] = useState('');
  const [items, setItems] = useState<InvoiceDraftItem[]>([]);
  const [extraFee, setExtraFee] = useState('0');
  const [discount, setDiscount] = useState('0');
  const [updatePrice, setUpdatePrice] = useState(true);
  const [recordCashflow, setRecordCashflow] = useState(true);

  // Expense fields
  const [expenseCategory, setExpenseCategory] = useState('Operasional Lainnya');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseNote, setExpenseNote] = useState('');

  useEffect(() => {
    if (!isOpen) {
      abortRef.current?.abort();
      abortRef.current = null;
      return;
    }
    setStage('upload');
    setPhotoDataUrl('');
    setIsDragging(false);
    setScanError(null);
    setIsSaving(false);
    setZoomPhoto(false);
    setShowMobilePhoto(true);
    setMode(initialMode === 'expense' ? 'expense' : 'purchase');
    setNotaNo(`NOTA-${Date.now().toString().slice(-5)}`);
    setDate(getTodayYmd());
    setVendor('');
    setItems([]);
    setExtraFee('0');
    setDiscount('0');
    setUpdatePrice(true);
    setRecordCashflow(true);
    setExpenseCategory(initialMode === 'purchase' ? 'Belanja Bahan Baku' : 'Operasional Lainnya');
    setExpenseAmount('');
    setExpenseNote('');
  }, [isOpen, initialMode]);

  const preparedPurchase = useMemo(
    () => preparePurchaseItemsFromDrafts(items, ingredients),
    [items, ingredients]
  );

  const marginSimulation = useMemo(() => {
    if (mode !== 'purchase') {
      return { impactedProducts: [], priceIncreasedIngredients: [] };
    }
    const existingOnly = preparedPurchase.purchaseItems.filter((it) =>
      ingredients.some((ing) => ing.id === it.ingredientId)
    );
    return simulatePurchaseNotaMarginImpact({
      products,
      ingredients,
      notaItems: existingOnly,
      updatePrice,
    });
  }, [mode, preparedPurchase.purchaseItems, ingredients, products, updatePrice]);

  const purchaseItemsSubtotal = useMemo(
    () =>
      items
        .filter((it) => Boolean(it.ingredientId))
        .reduce((sum, it) => sum + (Number(it.totalPrice) || 0), 0),
    [items]
  );

  const purchaseGrandTotal = Math.max(
    0,
    purchaseItemsSubtotal + Math.max(0, Number(extraFee) || 0) - Math.max(0, Number(discount) || 0)
  );

  if (!isOpen) return null;

  const runScan = async (dataUrl: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStage('scanning');
    setScanError(null);

    try {
      const response = await fetch('/api/invoice/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: dataUrl,
          preferredMode: initialMode,
          ingredients: ingredients.map((i) => ({
            id: i.id,
            name: i.name,
            unit: i.unit,
          })),
        }),
        signal: controller.signal,
      });

      const body = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        data?: RawScannedInvoice;
        error?: string;
      };

      if (!response.ok || !body.ok || !body.data) {
        throw new Error(
          body.error || `Gagal membaca faktur (HTTP ${response.status}). Silakan coba lagi atau isi manual.`
        );
      }

      const normalized = normalizeScannedInvoice(
        body.data,
        ingredients,
        getTodayYmd(),
        initialMode === 'auto' ? 'auto' : undefined
      );

      setMode(initialMode === 'auto' ? normalized.docType : initialMode);
      setNotaNo(normalized.invoiceNumber);
      setDate(normalized.date);
      setVendor(normalized.vendor);
      setItems(normalized.items);
      setExtraFee(String(normalized.extraFee));
      setDiscount(String(normalized.discount));
      setExpenseCategory(normalized.suggestedCategory);
      setExpenseAmount(normalized.total > 0 ? String(normalized.total) : '');
      setExpenseNote(
        normalized.summaryNote ||
          buildExpenseNoteFromParts({
            vendor: normalized.vendor,
            invoiceNumber: normalized.invoiceNumber,
            items: normalized.items,
          })
      );
      setStage('confirm');
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal membaca foto faktur. Anda tetap bisa menyimpan foto dan mengisi transaksi secara manual.';
      setScanError(message);
      setStage('confirm');
    }
  };

  const handleSelectedFile = async (file: File | undefined | null) => {
    if (!file) return;
    const check = validateInvoicePhotoMeta({ type: file.type, size: file.size });
    if (!check.ok) {
      onNotify(check.error, 'error');
      return;
    }

    try {
      const compressedDataUrl = await compressInvoiceImageFile(file);
      setPhotoDataUrl(compressedDataUrl);
      await runScan(compressedDataUrl);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memproses foto faktur.', 'error');
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    void handleSelectedFile(file);
  };

  const handleSkipToManual = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (items.length === 0) {
      setItems([
        {
          key: `manual-${Date.now()}`,
          rawName: '',
          ingredientId: ingredients[0]?.id || '__NEW__',
          qty: 1,
          unit: ingredients[0]?.unit || 'pcs',
          totalPrice: 0,
          newIngredientName: '',
          newIngredientUnit: 'pcs',
        },
      ]);
    }
    setStage('confirm');
  };

  const handleUpdateItem = (key: string, patch: Partial<InvoiceDraftItem>) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        if (patch.ingredientId !== undefined && patch.ingredientId !== '__NEW__' && patch.ingredientId !== '') {
          const matched = ingredients.find((i) => i.id === patch.ingredientId);
          if (matched) {
            next.unit = matched.unit;
          }
        }
        if (patch.ingredientId === '__NEW__' && !next.newIngredientName) {
          next.newIngredientName = row.rawName;
        }
        return next;
      })
    );
  };

  const handleAddItemRow = () => {
    setItems((prev) => [
      ...prev,
      {
        key: `row-${Date.now()}-${prev.length}`,
        rawName: '',
        ingredientId: ingredients[0]?.id || '__NEW__',
        qty: 1,
        unit: ingredients[0]?.unit || 'pcs',
        totalPrice: 0,
        newIngredientName: '',
        newIngredientUnit: 'pcs',
      },
    ]);
  };

  const handleRemoveItem = (key: string) => {
    setItems((prev) => prev.filter((row) => row.key !== key));
  };

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoDataUrl) {
      onNotify('Silakan pilih atau ambil foto faktur terlebih dahulu.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const photoId = createInvoicePhotoId();
      const targetTotal =
        mode === 'purchase' ? purchaseGrandTotal : Math.max(0, Math.round(Number(expenseAmount) || 0));

      const savedOk = await saveInvoicePhoto({
        id: photoId,
        dataUrl: photoDataUrl,
        createdAt: new Date().toISOString(),
        vendor: vendor.trim(),
        invoiceNo: notaNo.trim(),
        total: targetTotal,
      });

      if (!savedOk) {
        onNotify('Peringatan: foto faktur gagal disimpan di perangkat, transaksi tetap dicatat.', 'info');
      }

      if (mode === 'purchase') {
        const prepared = preparePurchaseItemsFromDrafts(items, ingredients);
        if (prepared.purchaseItems.length === 0) {
          onNotify('Tambahkan minimal 1 item bahan baku valid (pilih bahan atau buat baru).', 'error');
          setIsSaving(false);
          return;
        }
        const extra = Math.max(0, Number(extraFee) || 0);
        const disc = Math.max(0, Number(discount) || 0);
        onConfirmPurchase({
          notaNo: notaNo.trim() || `NOTA-${Date.now().toString().slice(-5)}`,
          date: date || getTodayYmd(),
          supplier: vendor.trim() || 'Supplier Umum',
          extraFee: Math.max(0, extra - disc),
          items: prepared.purchaseItems,
          newIngredients: prepared.newIngredients,
          updatePrice,
          recordCashflow,
          receiptPhotoId: photoId,
        });
      } else {
        const amount = Math.round(Number(expenseAmount) || 0);
        if (!Number.isFinite(amount) || amount <= 0) {
          onNotify('Nominal total pengeluaran harus lebih dari 0.', 'error');
          setIsSaving(false);
          return;
        }
        const finalNote =
          expenseNote.trim() ||
          buildExpenseNoteFromParts({
            vendor,
            invoiceNumber: notaNo,
            items,
          });
        onConfirmExpense({
          date: date || getTodayYmd(),
          category: expenseCategory.trim() || 'Operasional Lainnya',
          amount,
          note: finalNote,
          receiptPhotoId: photoId,
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-scan-title"
      className="fixed inset-0 z-50 bg-stone-950/65 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
    >
      <div
        className={`bg-white rounded-2xl w-full shadow-2xl border border-stone-200 flex flex-col max-h-[94vh] overflow-hidden ${
          stage === 'confirm' ? 'max-w-5xl' : 'max-w-lg'
        }`}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-stone-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-bakery-50 border border-bakery-200 text-bakery-700 flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="invoice-scan-title"
                className="font-bold text-stone-900 text-sm sm:text-base truncate"
              >
                {stage === 'upload' && 'Foto & Scan Faktur / Nota'}
                {stage === 'scanning' && 'Membaca Foto Faktur...'}
                {stage === 'confirm' && 'Konfirmasi Transaksi dari Faktur'}
              </h3>
              <p className="text-[11px] text-stone-500 truncate">
                {stage === 'upload' && 'Foto disimpan otomatis & isi transaksi dibaca untuk dikonfirmasi'}
                {stage === 'scanning' && 'Mengekstrak supplier, tanggal, item belanja & nominal'}
                {stage === 'confirm' && 'Periksa hasil bacaan lalu konfirmasi agar foto & transaksi tersimpan'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal foto faktur"
            className="p-1.5 rounded-xl text-stone-400 hover:text-stone-800 hover:bg-stone-100 transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Hidden file inputs */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          aria-label="Ambil foto faktur dari kamera"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            void handleSelectedFile(f);
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
          aria-label="Pilih foto faktur dari galeri atau file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            void handleSelectedFile(f);
          }}
        />

        {/* Body */}
        {stage === 'upload' && (
          <div className="p-4 sm:p-6 space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition space-y-4 ${
                isDragging
                  ? 'border-bakery-500 bg-bakery-50/70'
                  : 'border-stone-300 bg-stone-50/80 hover:border-bakery-300'
              }`}
            >
              <div className="w-14 h-14 rounded-2xl bg-white border border-stone-200 text-bakery-700 flex items-center justify-center mx-auto shadow-sm">
                <Upload className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-stone-900">
                  Foto struk belanja bahan baku atau bukti pengeluaran
                </p>
                <p className="text-xs text-stone-500 max-w-sm mx-auto">
                  Pastikan tulisan barang, tanggal, dan total nominal terlihat terang &amp; tidak terpotong. Format JPG, PNG, WebP, atau HEIC (maks. 15 MB).
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="px-4 py-2.5 rounded-xl bg-bakery-600 hover:bg-bakery-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition"
                >
                  <Camera className="w-4 h-4" />
                  <span>Ambil Foto (Kamera)</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2.5 rounded-xl bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 text-xs font-bold inline-flex items-center justify-center gap-2 transition"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>Pilih dari Galeri / File</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {stage === 'scanning' && (
          <div className="p-5 sm:p-6 space-y-4 text-center">
            {photoDataUrl && (
              <div className="relative mx-auto w-full max-w-xs rounded-2xl overflow-hidden border border-stone-200 bg-stone-100 shadow-sm">
                <img
                  src={photoDataUrl}
                  alt="Preview foto faktur yang sedang dipindai"
                  className="w-full max-h-64 object-contain bg-white"
                />
                <div className="absolute inset-0 bg-stone-950/35 flex items-center justify-center">
                  <div className="px-3.5 py-2 rounded-xl bg-white/95 shadow-md inline-flex items-center gap-2 text-xs font-bold text-stone-900">
                    <Loader2 className="w-4 h-4 animate-spin text-bakery-600" />
                    <span>Membaca isi faktur...</span>
                  </div>
                </div>
              </div>
            )}
            <p className="text-xs text-stone-500">
              Mohon tunggu beberapa detik, hasil bacaan akan langsung muncul untuk Anda konfirmasi.
            </p>
            <button
              type="button"
              onClick={handleSkipToManual}
              className="px-3.5 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-[11px] font-semibold text-stone-700"
            >
              Lewati Scan &amp; Isi Manual
            </button>
          </div>
        )}

        {stage === 'confirm' && (
          <form onSubmit={(e) => void handleConfirmSubmit(e)} className="flex-1 overflow-y-auto">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 sm:p-5">
              {/* Left: Photo Preview */}
              <div className="lg:col-span-4 space-y-2.5">
                <div className="rounded-2xl border border-stone-200 bg-stone-50 overflow-hidden lg:sticky lg:top-0">
                  <div className="px-3 py-2 border-b border-stone-200 flex items-center justify-between gap-2 bg-white">
                    <span className="text-[11px] font-bold text-stone-700">Foto Faktur Tersimpan</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setZoomPhoto((z) => !z)}
                        aria-label={zoomPhoto ? 'Perkecil preview faktur' : 'Perbesar preview faktur'}
                        className="p-1 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 hidden lg:inline-flex"
                      >
                        {zoomPhoto ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowMobilePhoto((v) => !v)}
                        className="lg:hidden px-2 py-0.5 rounded-lg bg-stone-100 text-[10px] font-semibold text-stone-700 inline-flex items-center gap-1"
                      >
                        <span>{showMobilePhoto ? 'Sembunyikan' : 'Lihat'}</span>
                        {showMobilePhoto ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className={`${showMobilePhoto ? 'block' : 'hidden lg:block'} p-2.5 bg-stone-100/70`}>
                    <div className={zoomPhoto ? 'overflow-auto max-h-[55vh]' : ''}>
                      <img
                        src={photoDataUrl}
                        alt="Foto faktur yang akan disimpan"
                        className={`rounded-xl bg-white border border-stone-200 mx-auto ${
                          zoomPhoto
                            ? 'w-[160%] max-w-none cursor-zoom-out'
                            : 'w-full max-h-56 lg:max-h-[420px] object-contain cursor-zoom-in'
                        }`}
                        onClick={() => setZoomPhoto((z) => !z)}
                      />
                    </div>
                  </div>
                  <div className="px-3 py-2 border-t border-stone-200 bg-white flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[11px] font-semibold text-stone-600 hover:text-stone-900 inline-flex items-center gap-1"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Ganti Foto</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void runScan(photoDataUrl)}
                      className="text-[11px] font-semibold text-bakery-700 hover:text-bakery-900 inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Scan Ulang</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Right: Confirm Form */}
              <div className="lg:col-span-8 space-y-3.5">
                {scanError ? (
                  <div
                    role="alert"
                    className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex items-start gap-2.5 text-xs text-amber-950"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 min-w-0">
                      <p className="font-bold">Foto tersimpan, namun pembacaan otomatis belum berhasil</p>
                      <p className="text-[11px] text-amber-900 leading-relaxed">{scanError}</p>
                      <p className="text-[11px] text-amber-800">
                        Anda tetap dapat mengisi transaksi secara manual di bawah ini dan foto faktur akan tetap tersimpan.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 flex items-center gap-2 text-xs text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Hasil bacaan siap dikonfirmasi. Periksa nominal &amp; kecocokan bahan sebelum menyimpan.
                    </span>
                  </div>
                )}

                {/* Mode Switch */}
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-stone-100">
                  <button
                    type="button"
                    onClick={() => setMode('purchase')}
                    className={`px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                      mode === 'purchase'
                        ? 'bg-white text-stone-900 shadow-sm'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <ReceiptText className="w-3.5 h-3.5" />
                    <span>Pembelian Bahan Baku</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('expense');
                      if (!expenseAmount && purchaseGrandTotal > 0) {
                        setExpenseAmount(String(purchaseGrandTotal));
                      }
                      if (!expenseNote) {
                        setExpenseNote(
                          buildExpenseNoteFromParts({
                            vendor,
                            invoiceNumber: notaNo,
                            items,
                          })
                        );
                      }
                    }}
                    className={`px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                      mode === 'expense'
                        ? 'bg-white text-stone-900 shadow-sm'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Pengeluaran Lain (Arus Kas)</span>
                  </button>
                </div>

                {/* Common Header Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label
                      htmlFor="scan-date"
                      className="block text-[11px] font-semibold text-stone-600 mb-1"
                    >
                      Tanggal
                    </label>
                    <input
                      id="scan-date"
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="scan-vendor"
                      className="block text-[11px] font-semibold text-stone-600 mb-1"
                    >
                      {mode === 'purchase' ? 'Supplier / Toko' : 'Toko / Penerima'}
                    </label>
                    <input
                      id="scan-vendor"
                      type="text"
                      required={mode === 'purchase'}
                      value={vendor}
                      onChange={(e) => setVendor(e.target.value)}
                      placeholder="Contoh: TBK Sinar Jaya"
                      className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="scan-nota-no"
                      className="block text-[11px] font-semibold text-stone-600 mb-1"
                    >
                      No. Nota / Faktur
                    </label>
                    <input
                      id="scan-nota-no"
                      type="text"
                      value={notaNo}
                      onChange={(e) => setNotaNo(e.target.value)}
                      placeholder="NOTA-12345"
                      className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
                    />
                  </div>
                </div>

                {mode === 'purchase' ? (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-stone-800">
                          Daftar Item dari Faktur ({items.length})
                        </p>
                        <button
                          type="button"
                          onClick={handleAddItemRow}
                          className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Tambah Baris</span>
                        </button>
                      </div>

                      {items.length === 0 ? (
                        <p className="py-4 text-center text-xs text-stone-400">
                          Belum ada item. Klik &ldquo;Tambah Baris&rdquo; atau &ldquo;Scan Ulang&rdquo;.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {items.map((row, idx) => {
                            const isNew = row.ingredientId === '__NEW__';
                            const isIgnored = row.ingredientId === '';
                            const unitCost =
                              row.qty > 0 ? Math.round((Number(row.totalPrice) || 0) / row.qty) : 0;
                            return (
                              <div
                                key={row.key}
                                className={`rounded-xl border p-2.5 space-y-2 bg-white ${
                                  isIgnored ? 'border-stone-200 opacity-60' : 'border-stone-200'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-bold text-stone-800 truncate">
                                      #{idx + 1} {row.rawName || 'Item Baru'}
                                    </p>
                                    {row.conversionNote && !isNew && !isIgnored && (
                                      <p className="text-[10px] text-sky-700 font-medium">
                                        {row.conversionNote}
                                      </p>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveItem(row.key)}
                                    aria-label={`Hapus baris item ${idx + 1}`}
                                    className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                  <div className="sm:col-span-6">
                                    <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                                      Cocokkan ke Bahan Baku
                                    </label>
                                    <select
                                      aria-label={`Pilih bahan baku untuk item ${idx + 1}`}
                                      value={row.ingredientId}
                                      onChange={(e) =>
                                        handleUpdateItem(row.key, {
                                          ingredientId: e.target.value,
                                        })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs"
                                    >
                                      <option value="__NEW__">+ Buat Bahan Baru Otomatis</option>
                                      <option value="">— Abaikan Baris Ini —</option>
                                      {ingredients.map((ing) => (
                                        <option key={ing.id} value={ing.id}>
                                          {ing.name} ({ing.unit})
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="grid grid-cols-2 sm:contents gap-2">
                                    <div className="sm:col-span-2">
                                      <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                                        Qty ({isNew ? row.newIngredientUnit || row.unit : row.unit})
                                      </label>
                                      <input
                                        type="number"
                                        step="any"
                                        min="0.01"
                                        disabled={isIgnored}
                                        aria-label={`Qty item ${idx + 1}`}
                                        value={row.qty || ''}
                                        onChange={(e) =>
                                          handleUpdateItem(row.key, {
                                            qty: Number(e.target.value) || 0,
                                          })
                                        }
                                        className="w-full px-2 py-1.5 rounded-lg border border-stone-200 text-xs tabular-nums"
                                      />
                                    </div>
                                    <div className="sm:col-span-4">
                                      <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                                        Total Harga (Rp)
                                      </label>
                                      <input
                                        type="number"
                                        min="0"
                                        disabled={isIgnored}
                                        aria-label={`Total harga item ${idx + 1}`}
                                        value={row.totalPrice === 0 ? '' : row.totalPrice}
                                        onChange={(e) =>
                                          handleUpdateItem(row.key, {
                                            totalPrice: Math.max(0, Number(e.target.value) || 0),
                                          })
                                        }
                                        placeholder="0"
                                        className="w-full px-2 py-1.5 rounded-lg border border-stone-200 text-xs font-bold tabular-nums"
                                      />
                                    </div>
                                  </div>
                                </div>

                                {isNew && (
                                  <div className="grid grid-cols-3 gap-2 pt-1 border-t border-stone-100">
                                    <div className="col-span-2">
                                      <input
                                        type="text"
                                        aria-label={`Nama bahan baru item ${idx + 1}`}
                                        value={row.newIngredientName}
                                        onChange={(e) =>
                                          handleUpdateItem(row.key, {
                                            newIngredientName: e.target.value,
                                          })
                                        }
                                        placeholder="Nama bahan baku baru"
                                        className="w-full px-2.5 py-1.5 rounded-lg border border-bakery-200 bg-bakery-50/50 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <input
                                        type="text"
                                        aria-label={`Satuan bahan baru item ${idx + 1}`}
                                        value={row.newIngredientUnit}
                                        onChange={(e) =>
                                          handleUpdateItem(row.key, {
                                            newIngredientUnit: e.target.value,
                                            unit: e.target.value,
                                          })
                                        }
                                        placeholder="kg/gr/pcs"
                                        className="w-full px-2.5 py-1.5 rounded-lg border border-bakery-200 bg-bakery-50/50 text-xs"
                                      />
                                    </div>
                                  </div>
                                )}

                                {!isIgnored && row.qty > 0 && (
                                  <p className="text-[10px] text-stone-400 tabular-nums text-right">
                                    Harga satuan aktual: {formatRupiah(unitCost)} /{' '}
                                    {isNew ? row.newIngredientUnit || row.unit : row.unit}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 items-center">
                      <div>
                        <label
                          htmlFor="scan-extra-fee"
                          className="block text-[11px] font-semibold text-stone-600 mb-1"
                        >
                          Ongkir / Pajak / Admin
                        </label>
                        <input
                          id="scan-extra-fee"
                          type="number"
                          min="0"
                          value={extraFee}
                          onChange={(e) => setExtraFee(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="scan-discount"
                          className="block text-[11px] font-semibold text-stone-600 mb-1"
                        >
                          Diskon / Potongan
                        </label>
                        <input
                          id="scan-discount"
                          type="number"
                          min="0"
                          value={discount}
                          onChange={(e) => setDiscount(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs tabular-nums"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-1 bg-emerald-50 p-2.5 rounded-xl border border-emerald-200 text-right">
                        <p className="text-[10px] font-semibold text-emerald-700">
                          TOTAL FAKTUR
                        </p>
                        <p className="text-base font-extrabold text-emerald-900 tabular-nums">
                          {formatRupiah(purchaseGrandTotal)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs text-stone-700">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={updatePrice}
                          onChange={(e) => setUpdatePrice(e.target.checked)}
                          className="rounded text-bakery-600"
                        />
                        <span>Update harga satuan bahan baku sesuai harga aktual faktur</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={recordCashflow}
                          onChange={(e) => setRecordCashflow(e.target.checked)}
                          className="rounded text-bakery-600"
                        />
                        <span>Catat otomatis sebagai Uang Keluar (Arus Kas GoPay)</span>
                      </label>
                    </div>

                    {marginSimulation.impactedProducts.length > 0 && (
                      <div
                        role="alert"
                        className="rounded-xl border border-rose-200 bg-rose-50/90 p-3 space-y-1.5 text-[11px] tabular-nums"
                      >
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-extrabold text-rose-900">
                              Alert Margin Otomatis: {marginSimulation.impactedProducts.length} produk terdampak kenaikan harga bahan
                            </p>
                            <p className="text-rose-700">
                              {marginSimulation.impactedProducts
                                .slice(0, 3)
                                .map((p) => `${p.name} (${p.newMarginPct}%)`)
                                .join(' · ')}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="scan-exp-category"
                        className="block text-[11px] font-semibold text-stone-600 mb-1"
                      >
                        Kategori Pengeluaran
                      </label>
                      <input
                        id="scan-exp-category"
                        type="text"
                        required
                        value={expenseCategory}
                        onChange={(e) => setExpenseCategory(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
                      />
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {EXPENSE_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setExpenseCategory(cat)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                              expenseCategory.trim().toLowerCase() === cat.toLowerCase()
                                ? 'bg-bakery-600 text-white border-bakery-600'
                                : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="scan-exp-amount"
                        className="block text-[11px] font-semibold text-stone-600 mb-1"
                      >
                        Total Pengeluaran (Rp)
                      </label>
                      <input
                        id="scan-exp-amount"
                        type="number"
                        min="1"
                        required
                        value={expenseAmount}
                        onChange={(e) => setExpenseAmount(e.target.value)}
                        placeholder="Contoh: 150000"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm font-extrabold tabular-nums"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="scan-exp-note"
                        className="block text-[11px] font-semibold text-stone-600 mb-1"
                      >
                        Keterangan / Rincian Transaksi
                      </label>
                      <textarea
                        id="scan-exp-note"
                        rows={2}
                        required
                        value={expenseNote}
                        onChange={(e) => setExpenseNote(e.target.value)}
                        placeholder="Ringkasan pembelian / pembayaran..."
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
                      />
                    </div>

                    {items.length > 0 && (
                      <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-1.5">
                        <p className="text-[11px] font-bold text-stone-700">
                          Rincian Terbaca dari Faktur ({items.length} item)
                        </p>
                        <div className="divide-y divide-stone-200/70 text-[11px] tabular-nums">
                          {items.map((it) => (
                            <div key={it.key} className="py-1 flex items-center justify-between gap-2">
                              <span className="text-stone-700 truncate">
                                {it.rawName} ({it.qty} {it.unit})
                              </span>
                              <span className="font-bold text-stone-900 shrink-0">
                                {formatRupiah(it.totalPrice)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-stone-100">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={isSaving}
                    className="px-4 py-2.5 rounded-xl border border-stone-200 text-xs font-semibold text-stone-600 hover:bg-stone-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                  >
                    {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {mode === 'purchase'
                        ? 'Konfirmasi & Simpan Nota + Foto'
                        : 'Konfirmasi & Simpan Pengeluaran + Foto'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
