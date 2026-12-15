import React, { useEffect, useState } from 'react';
import {
  Bluetooth,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  MessageCircle,
  Printer,
  QrCode,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BrandConfig, CustomerRecord, ReceiptData, ReceiptTemplateConfig } from '../../types/erp';
import {
  buildPOWhatsAppMessage,
  buildSaleWhatsAppMessage,
  buildWhatsAppUrl,
  resolveCustomerPhone,
} from '../../utils/crmLogic';
import { groupOrderItemsByPack } from '../../utils/erpLogic';
import { formatDate, formatRupiah, getBrandFallbackLogo } from '../../utils/format';
import {
  DEFAULT_STORE_QRIS_PAYLOAD,
  disconnectBluetoothPrinter,
  formatReceiptDateParts,
  formatUnitNumber,
  getConnectedPrinterName,
  getDefaultReceiptTemplate,
  getReceiptQrisAmount,
  isWebBluetoothSupported,
  printBatchReceiptsDirectIframe,
  printBatchViaWebBluetooth,
  printReceiptDirectIframe,
  printViaWebBluetooth,
  renderReceiptPngBlob,
  resolveReceiptQrisImageSrc,
  type ReceiptPaperFormat,
} from '../../utils/thermalPrinter';

interface ReceiptModalProps {
  receipts: ReceiptData[];
  brand: BrandConfig;
  customers?: CustomerRecord[];
  onClose: () => void;
  onNotify: (msg: string, type: 'success' | 'error' | 'info') => void;
}

const FORMAT_STORAGE_KEY = 'bakeflow_print_format';
const TEMPLATE_STORAGE_KEY = 'bakeflow_receipt_template';

function loadSavedFormat(): ReceiptPaperFormat {
  try {
    const val = localStorage.getItem(FORMAT_STORAGE_KEY);
    if (val === '58mm' || val === '80mm' || val === 'a4') return val;
  } catch {
    // ignore storage errors
  }
  return '80mm';
}

function asStr(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : fallback;
}

function loadSavedTemplate(brand: BrandConfig): {
  config: ReceiptTemplateConfig;
  isCustomized: boolean;
} {
  const defaults = getDefaultReceiptTemplate(brand);
  try {
    const raw = localStorage.getItem(TEMPLATE_STORAGE_KEY);
    if (raw) {
      const parsedUnknown: unknown = JSON.parse(raw);
      if (!parsedUnknown || typeof parsedUnknown !== 'object' || Array.isArray(parsedUnknown)) {
        return { config: defaults, isCustomized: false };
      }
      const parsed = parsedUnknown as Record<string, unknown>;
      const qrisPayload = asStr(parsed.qrisPayload, '');
      const qrisImageUrl = asStr(parsed.qrisImageUrl, '');
      const hasCustomQris = Boolean(qrisPayload.trim() || qrisImageUrl.trim());
      const rawStoreName = asStr(parsed.storeName, '');
      const migratedStoreName =
        !rawStoreName || rawStoreName === 'BakeFlow Artisan Bakery'
          ? defaults.storeName
          : rawStoreName;

      return {
        config: {
          ...defaults,
          storeName: migratedStoreName,
          address: asStr(parsed.address, defaults.address),
          phoneOrCode: asStr(parsed.phoneOrCode, defaults.phoneOrCode),
          cashierName: asStr(parsed.cashierName, defaults.cashierName),
          showLogo: typeof parsed.showLogo === 'boolean' ? parsed.showLogo : defaults.showLogo,
          showCashier:
            typeof parsed.showCashier === 'boolean' ? parsed.showCashier : defaults.showCashier,
          sawtoothEdge:
            typeof parsed.sawtoothEdge === 'boolean' ? parsed.sawtoothEdge : defaults.sawtoothEdge,
          footerTitle: asStr(parsed.footerTitle, defaults.footerTitle),
          footerSubtitle: asStr(parsed.footerSubtitle, defaults.footerSubtitle),
          bluetoothPrintMode:
            parsed.bluetoothPrintMode === 'text' || parsed.bluetoothPrintMode === 'graphic'
              ? parsed.bluetoothPrintMode
              : defaults.bluetoothPrintMode,
          showQris: hasCustomQris
            ? typeof parsed.showQris === 'boolean'
              ? parsed.showQris
              : defaults.showQris
            : defaults.showQris,
          qrisMode: hasCustomQris
            ? parsed.qrisMode === 'image' || parsed.qrisMode === 'code'
              ? parsed.qrisMode
              : qrisImageUrl.trim()
                ? 'image'
                : 'code'
            : defaults.qrisMode,
          qrisImageUrl,
          qrisPayload: hasCustomQris ? qrisPayload : defaults.qrisPayload,
          qrisDynamicAmount:
            typeof parsed.qrisDynamicAmount === 'boolean'
              ? parsed.qrisDynamicAmount
              : defaults.qrisDynamicAmount,
          qrisLabel: asStr(parsed.qrisLabel, defaults.qrisLabel),
        },
        isCustomized: true,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { config: defaults, isCustomized: false };
}

function compressQrisFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 420;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia untuk memproses gambar QRIS.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('File gambar QRIS tidak valid.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Gagal membaca file QRIS.'));
    reader.readAsDataURL(file);
  });
}

const SawtoothEdge: React.FC<{ direction: 'top' | 'bottom' }> = ({ direction }) => {
  const teethCount = 24;
  const viewWidth = teethCount * 10;
  const points: string[] = [];

  if (direction === 'top') {
    points.push(`0,6`);
    for (let i = 0; i < teethCount; i += 1) {
      const xStart = i * 10;
      points.push(`${xStart + 5},0`);
      points.push(`${xStart + 10},6`);
    }
  } else {
    points.push(`0,0`);
    for (let i = 0; i < teethCount; i += 1) {
      const xStart = i * 10;
      points.push(`${xStart + 5},6`);
      points.push(`${xStart + 10},0`);
    }
  }

  return (
    <svg
      viewBox={`0 0 ${viewWidth} 6`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className="w-full h-1.5 block text-white fill-current shrink-0"
    >
      <polygon points={points.join(' ')} />
    </svg>
  );
};

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  receipts,
  brand,
  customers = [],
  onClose,
  onNotify,
}) => {
  const [format, setFormat] = useState<ReceiptPaperFormat>(loadSavedFormat);
  const [showCustomize, setShowCustomize] = useState(false);
  const [templateState, setTemplateState] = useState<{
    config: ReceiptTemplateConfig;
    isCustomized: boolean;
  }>(() => loadSavedTemplate(brand));
  const [activeIndex, setActiveIndex] = useState(0);
  const [waPhoneInput, setWaPhoneInput] = useState('');
  const [resolvedQrisSources, setResolvedQrisSources] = useState<Array<string | null>>([]);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(
    null
  );
  const [isPrintingBt, setIsPrintingBt] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [connectedPrinter, setConnectedPrinter] = useState<string | null>(() =>
    getConnectedPrinterName()
  );

  useEffect(() => {
    setActiveIndex(0);
    setBatchProgress(null);
    if (receipts.length > 0) {
      setConnectedPrinter(getConnectedPrinterName());
    }
  }, [receipts]);

  useEffect(() => {
    const activeReceipt = receipts[Math.min(activeIndex, Math.max(0, receipts.length - 1))];
    if (!activeReceipt) {
      setWaPhoneInput('');
      return;
    }
    setWaPhoneInput(
      resolveCustomerPhone(customers, activeReceipt.customerPhone, activeReceipt.customer)
    );
  }, [receipts, activeIndex, customers]);

  useEffect(() => {
    if (!templateState.isCustomized) {
      setTemplateState({
        config: getDefaultReceiptTemplate(brand),
        isCustomized: false,
      });
    }
  }, [brand, templateState.isCustomized]);

  const template = templateState.config;

  useEffect(() => {
    let active = true;
    if (receipts.length === 0 || !template.showQris) {
      setResolvedQrisSources([]);
      return;
    }
    void Promise.all(receipts.map((item) => resolveReceiptQrisImageSrc(item, template))).then(
      (sources) => {
        if (active) setResolvedQrisSources(sources);
      }
    );
    return () => {
      active = false;
    };
  }, [receipts, template]);

  if (receipts.length === 0) return null;

  const isBatch = receipts.length > 1;
  const safeIndex = Math.min(activeIndex, receipts.length - 1);
  const receipt = receipts[safeIndex];
  const resolvedQrisSrc = resolvedQrisSources[safeIndex] ?? null;

  const fallbackLogo = getBrandFallbackLogo();
  const logoSrc = brand.logo || fallbackLogo;
  const btSupported = isWebBluetoothSupported();
  const remain =
    receipt.paidAmount !== undefined
      ? Math.max(0, Number(receipt.total) - Number(receipt.paidAmount))
      : 0;
  const qrisAmount = getReceiptQrisAmount(receipt);
  const { dateStr, timeStr } = formatReceiptDateParts(receipt.date);
  const safeItems = Array.isArray(receipt.items)
    ? receipt.items.filter((it) => Boolean(it && typeof it === 'object'))
    : [];
  const packSections = groupOrderItemsByPack(safeItems);
  const safeQrisPayload = typeof template.qrisPayload === 'string' ? template.qrisPayload : '';
  const safeQrisImageUrl = typeof template.qrisImageUrl === 'string' ? template.qrisImageUrl : '';
  const qrisMode = template.qrisMode || (safeQrisImageUrl ? 'image' : 'code');
  const hasQrisConfigured = Boolean(
    qrisMode === 'code' ? safeQrisPayload.trim() : safeQrisImageUrl.trim()
  );

  const updateTemplate = (patch: Partial<ReceiptTemplateConfig>) => {
    setTemplateState((prev) => {
      const next = { ...prev.config, ...patch };
      try {
        localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return { config: next, isCustomized: true };
    });
  };

  const resetTemplate = () => {
    const defaults = getDefaultReceiptTemplate(brand);
    try {
      localStorage.removeItem(TEMPLATE_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setTemplateState({ config: defaults, isCustomized: false });
    onNotify('Tampilan faktur dikembalikan ke pengaturan toko.', 'info');
  };

  const handleToggleQris = () => {
    const nextShow = !template.showQris;
    updateTemplate({ showQris: nextShow });
    if (nextShow && !hasQrisConfigured) {
      setShowCustomize(true);
    }
  };

  const handleUploadQrisFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressQrisFileToDataUrl(file);
      updateTemplate({
        showQris: true,
        qrisMode: 'image',
        qrisImageUrl: dataUrl,
      });
      onNotify('Gambar QRIS pembayaran berhasil disimpan!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat gambar QRIS.';
      onNotify(msg, 'error');
    }
  };

  const handleChangeFormat = (next: ReceiptPaperFormat) => {
    setFormat(next);
    try {
      localStorage.setItem(FORMAT_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const handleDirectPrint = () => {
    if (isBatch) {
      printBatchReceiptsDirectIframe(
        receipts,
        brand,
        format,
        logoSrc,
        template,
        resolvedQrisSources
      );
      return;
    }
    printReceiptDirectIframe(receipt, brand, format, logoSrc, template, resolvedQrisSrc);
  };

  const handleBluetoothPrint = async () => {
    const paperWidth = format === '58mm' ? '58mm' : '80mm';
    setIsPrintingBt(true);
    setBatchProgress(isBatch ? { current: 1, total: receipts.length } : null);
    try {
      if (isBatch) {
        const res = await printBatchViaWebBluetooth(
          receipts,
          brand,
          paperWidth,
          logoSrc,
          template,
          resolvedQrisSources,
          (current, total) => setBatchProgress({ current, total })
        );
        setConnectedPrinter(res.printerName);
        onNotify(`Berhasil mengirim ${res.count} faktur ke ${res.printerName}!`, 'success');
      } else {
        const res = await printViaWebBluetooth(
          receipt,
          brand,
          paperWidth,
          logoSrc,
          template,
          resolvedQrisSrc
        );
        setConnectedPrinter(res.printerName);
        onNotify(`Faktur terkirim langsung ke ${res.printerName}!`, 'success');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal mencetak ke printer Bluetooth.';
      if (!/User cancelled|chooser/i.test(msg)) {
        onNotify(msg, 'error');
      }
    } finally {
      setIsPrintingBt(false);
      setBatchProgress(null);
    }
  };

  const handleDownloadPng = async () => {
    setIsExportingPng(true);
    try {
      if (isBatch) {
        for (let i = 0; i < receipts.length; i += 1) {
          const item = receipts[i];
          setBatchProgress({ current: i + 1, total: receipts.length });
          const blob = await renderReceiptPngBlob(
            item,
            brand,
            format,
            logoSrc,
            template,
            resolvedQrisSources[i] ?? null
          );
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `faktur-${item.id.toLowerCase()}.png`;
          a.click();
          URL.revokeObjectURL(url);
          if (i < receipts.length - 1) {
            await new Promise((resolve) => setTimeout(resolve, 180));
          }
        }
        onNotify(`${receipts.length} gambar faktur berhasil diunduh.`, 'success');
      } else {
        const blob = await renderReceiptPngBlob(
          receipt,
          brand,
          format,
          logoSrc,
          template,
          resolvedQrisSrc
        );
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `faktur-${receipt.id.toLowerCase()}.png`;
        a.click();
        URL.revokeObjectURL(url);
        onNotify(`Gambar faktur ${receipt.id} berhasil diunduh.`, 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan gambar faktur.';
      onNotify(msg, 'error');
    } finally {
      setIsExportingPng(false);
      setBatchProgress(null);
    }
  };

  const storeTitle = template.storeName || brand.name;
  const storeAddress = template.address || brand.address;
  const waMessage =
    receipt.paidAmount !== undefined
      ? buildPOWhatsAppMessage(
          {
            id: receipt.id,
            orderDate: receipt.date,
            dueDate: receipt.dueDate || '-',
            customer: receipt.customer,
            phone: waPhoneInput,
            status: remain > 0 ? 'Menunggu' : 'Selesai',
            subtotal: receipt.subtotal,
            discount: receipt.discount,
            shippingFee: receipt.shippingFee,
            total: receipt.total,
            paidAmount: receipt.paidAmount,
            note: receipt.note || '',
            items: safeItems,
            payments: [],
          },
          { name: storeTitle, address: storeAddress },
          'receipt'
        )
      : buildSaleWhatsAppMessage(
          {
            id: receipt.id,
            date: receipt.date,
            customer: receipt.customer,
            customerPhone: waPhoneInput,
            payment: receipt.payment,
            subtotal: receipt.subtotal,
            discount: receipt.discount,
            shippingFee: receipt.shippingFee,
            total: receipt.total,
            items: safeItems,
          },
          { name: storeTitle, address: storeAddress }
        );
  const waUrl = buildWhatsAppUrl(waPhoneInput, waMessage);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isBatch ? `Cetak ${receipts.length} Faktur Gabungan` : 'Cetak Faktur dan Struk'}
      className="no-print-backdrop fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
    >
      <div
        className={`bg-white rounded-2xl w-full ${
          format === 'a4' ? 'max-w-xl' : 'max-w-md'
        } max-h-[94vh] flex flex-col p-3.5 sm:p-5 shadow-2xl space-y-3 border border-stone-200 my-auto transition-all`}
      >
        {/* Modal Top Bar */}
        <div className="no-print flex items-center justify-between gap-2 pb-2 border-b border-stone-100 shrink-0">
          <div className="min-w-0">
            <h3 className="font-bold text-stone-900 text-sm">
              {isBatch
                ? `Cetak Faktur Gabungan (${receipts.length} Faktur)`
                : 'Cetak Faktur Langsung'}
            </h3>
            <p className="text-[11px] text-stone-500 truncate">
              {isBatch
                ? '1 kali klik cetak semua faktur terpilih (PDF, Printer, Bluetooth, atau PNG)'
                : 'Browser/PDF, PNG, atau Bluetooth — bisa dikustomisasi & QRIS'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau faktur"
            className="p-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format Switcher + QRIS & Kustomisasi Toggles */}
        <div className="no-print flex items-center gap-1.5 shrink-0 flex-wrap sm:flex-nowrap">
          <div
            role="group"
            aria-label="Pilih ukuran kertas faktur"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-stone-100 flex-1 min-w-[200px]"
          >
            {[
              { id: '58mm' as const, label: 'Struk 58mm' },
              { id: '80mm' as const, label: 'Struk 80mm' },
              { id: 'a4' as const, label: 'Faktur A4' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleChangeFormat(opt.id)}
                aria-pressed={format === opt.id}
                className={`py-1.5 px-1.5 rounded-lg text-[11px] font-bold transition ${
                  format === opt.id
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleToggleQris}
            aria-pressed={Boolean(template.showQris)}
            className={`px-2.5 py-2 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 border transition shrink-0 ${
              template.showQris
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>QRIS</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCustomize((prev) => !prev)}
            aria-expanded={showCustomize}
            className={`px-2.5 py-2 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 border transition shrink-0 ${
              showCustomize
                ? 'bg-bakery-600 text-white border-bakery-600 shadow-xs'
                : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Kustomisasi</span>
          </button>
        </div>

        {/* Scrollable Content: Customization Panel + Live Preview */}
        <div className="overflow-y-auto space-y-3 pr-0.5 flex-1 min-h-0">
          {showCustomize && (
            <div className="no-print bg-stone-50 border border-stone-200 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-stone-800">
                  Kustomisasi Isi &amp; Tampilan Faktur
                </span>
                <button
                  type="button"
                  onClick={resetTemplate}
                  className="text-[11px] font-semibold text-bakery-700 hover:underline inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Default</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-stone-600">Nama Toko</span>
                  <input
                    type="text"
                    value={template.storeName}
                    onChange={(e) => updateTemplate({ storeName: e.target.value })}
                    placeholder={brand.name}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:border-bakery-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-stone-600">Alamat Toko</span>
                  <input
                    type="text"
                    value={template.address}
                    onChange={(e) => updateTemplate({ address: e.target.value })}
                    placeholder="Contoh: Heliconia V"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:border-bakery-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-stone-600">No. HP / ID Toko</span>
                  <input
                    type="text"
                    value={template.phoneOrCode}
                    onChange={(e) => updateTemplate({ phoneOrCode: e.target.value })}
                    placeholder="Contoh: 0812-3456-7890"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:border-bakery-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-stone-600">Nama Kasir</span>
                  <input
                    type="text"
                    value={template.cashierName}
                    onChange={(e) => updateTemplate({ cashierName: e.target.value })}
                    placeholder="Contoh: rasyid ramadhan"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:border-bakery-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-stone-600">Footer Baris 1</span>
                  <input
                    type="text"
                    value={template.footerTitle}
                    onChange={(e) => updateTemplate({ footerTitle: e.target.value })}
                    placeholder="Contoh: Link Kritik dan Saran"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:border-bakery-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-stone-600">
                    Footer Baris 2 (Link)
                  </span>
                  <input
                    type="text"
                    value={template.footerSubtitle}
                    onChange={(e) => updateTemplate({ footerSubtitle: e.target.value })}
                    placeholder="Contoh: olshopin.com/f/..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:border-bakery-500"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[11px] text-stone-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={template.showLogo}
                    onChange={(e) => updateTemplate({ showLogo: e.target.checked })}
                    className="rounded border-stone-300 text-bakery-600 focus:ring-bakery-500"
                  />
                  <span>Tampilkan Logo</span>
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={template.showCashier}
                    onChange={(e) => updateTemplate({ showCashier: e.target.checked })}
                    className="rounded border-stone-300 text-bakery-600 focus:ring-bakery-500"
                  />
                  <span>Tampilkan Kasir</span>
                </label>

                {format !== 'a4' && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={template.sawtoothEdge}
                      onChange={(e) => updateTemplate({ sawtoothEdge: e.target.checked })}
                      className="rounded border-stone-300 text-bakery-600 focus:ring-bakery-500"
                    />
                    <span>Kertas Bergigi</span>
                  </label>
                )}

                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(template.showQris)}
                    onChange={(e) => updateTemplate({ showQris: e.target.checked })}
                    className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Cetak QRIS Pembayaran</span>
                </label>
              </div>

              {/* Pengaturan QRIS Pembayaran */}
              {template.showQris && (
                <div className="bg-white border border-emerald-200 rounded-xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-emerald-900 inline-flex items-center gap-1">
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Pengaturan QRIS Pembayaran</span>
                    </span>
                    <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => updateTemplate({ qrisMode: 'image' })}
                        className={`px-2 py-1 rounded-md transition ${
                          qrisMode === 'image'
                            ? 'bg-white text-stone-900 shadow-xs'
                            : 'text-stone-500'
                        }`}
                      >
                        Upload Gambar
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTemplate({ qrisMode: 'code' })}
                        className={`px-2 py-1 rounded-md transition ${
                          qrisMode === 'code'
                            ? 'bg-white text-stone-900 shadow-xs'
                            : 'text-stone-500'
                        }`}
                      >
                        Kode QRIS / Link
                      </button>
                    </div>
                  </div>

                  {qrisMode === 'image' ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <label className="flex-1 cursor-pointer inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50 text-[11px] font-semibold text-emerald-800 transition">
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {template.qrisImageUrl
                              ? 'Ganti Gambar QRIS'
                              : 'Pilih Foto / Gambar QRIS'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => void handleUploadQrisFile(e)}
                            className="hidden"
                          />
                        </label>
                        {template.qrisImageUrl && (
                          <button
                            type="button"
                            onClick={() => updateTemplate({ qrisImageUrl: '' })}
                            aria-label="Hapus gambar QRIS"
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={
                          safeQrisImageUrl.startsWith('data:')
                            ? ''
                            : safeQrisImageUrl
                        }
                        onChange={(e) => updateTemplate({ qrisImageUrl: e.target.value })}
                        placeholder="Atau tempel URL gambar QRIS (https://...)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-[11px] text-stone-900"
                      />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        aria-label="Kode String QRIS atau Link Pembayaran"
                        value={safeQrisPayload}
                        onChange={(e) => updateTemplate({ qrisPayload: e.target.value })}
                        placeholder="Tempel kode QRIS (000201...) atau link pembayaran..."
                        className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-[11px] font-mono text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={template.qrisDynamicAmount !== false}
                            onChange={(e) =>
                              updateTemplate({ qrisDynamicAmount: e.target.checked })
                            }
                            className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>Otomatis isi nominal tagihan ke QRIS (QRIS Dinamis)</span>
                        </label>
                        {safeQrisPayload.trim() !== DEFAULT_STORE_QRIS_PAYLOAD && (
                          <button
                            type="button"
                            onClick={() =>
                              updateTemplate({
                                showQris: true,
                                qrisMode: 'code',
                                qrisPayload: DEFAULT_STORE_QRIS_PAYLOAD,
                              })
                            }
                            className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 underline"
                          >
                            Pakai QRIS Bawaan Toko
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-stone-600">
                      Judul / Keterangan QRIS
                    </span>
                    <input
                      type="text"
                      value={template.qrisLabel ?? 'Scan QRIS untuk Pembayaran'}
                      onChange={(e) => updateTemplate({ qrisLabel: e.target.value })}
                      placeholder="Scan QRIS untuk Pembayaran"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-[11px] text-stone-900"
                    />
                  </label>
                </div>
              )}

              {format !== 'a4' && (
                <label className="block space-y-1 pt-1 border-t border-stone-200/70">
                  <span className="text-[11px] font-medium text-stone-600">
                    Mode Cetak Bluetooth Thermal
                  </span>
                  <select
                    value={template.bluetoothPrintMode ?? 'graphic'}
                    onChange={(e) =>
                      updateTemplate({
                        bluetoothPrintMode: e.target.value as 'graphic' | 'text',
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-bakery-500/30 focus:border-bakery-500"
                  >
                    <option value="graphic">
                      Grafis — Persis Preview + Logo (Direkomendasikan)
                    </option>
                    <option value="text">Teks Cepat — ESC/POS + Logo</option>
                  </select>
                </label>
              )}
            </div>
          )}

          {template.showQris && !resolvedQrisSrc && (
            <div className="no-print rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 flex items-center justify-between gap-2">
              <span>
                QRIS aktif, tetapi belum ada gambar atau kode QRIS yang diisi.
              </span>
              {!showCustomize && (
                <button
                  type="button"
                  onClick={() => setShowCustomize(true)}
                  className="font-bold text-amber-800 underline shrink-0"
                >
                  Atur QRIS
                </button>
              )}
            </div>
          )}

          {isBatch && (
            <div className="no-print flex items-center justify-between gap-2 bg-stone-50 border border-stone-200 rounded-xl px-2 py-1.5">
              <button
                type="button"
                onClick={() => setActiveIndex((prev) => Math.max(0, prev - 1))}
                disabled={safeIndex === 0}
                aria-label="Faktur sebelumnya"
                className="p-1.5 rounded-lg bg-white border border-stone-200 text-stone-700 hover:bg-stone-100 disabled:opacity-40 shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-2 min-w-0 flex-1">
                <select
                  aria-label="Pilih faktur untuk pratinjau"
                  value={safeIndex}
                  onChange={(e) => setActiveIndex(Number(e.target.value) || 0)}
                  className="w-full min-w-0 px-2 py-1 rounded-lg border border-stone-200 bg-white text-[11px] font-semibold text-stone-800 truncate"
                >
                  {receipts.map((item, idx) => (
                    <option key={`${item.id}-${idx}`} value={idx}>
                      {idx + 1}. {item.id} — {item.customer} ({formatRupiah(item.total)})
                    </option>
                  ))}
                </select>
                <span className="text-[11px] font-bold text-stone-500 tabular-nums whitespace-nowrap shrink-0">
                  {safeIndex + 1}/{receipts.length}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setActiveIndex((prev) => Math.min(receipts.length - 1, prev + 1))}
                disabled={safeIndex >= receipts.length - 1}
                aria-label="Faktur berikutnya"
                className="p-1.5 rounded-lg bg-white border border-stone-200 text-stone-700 hover:bg-stone-100 disabled:opacity-40 shrink-0"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Receipt Preview Area */}
          <div id="print-area" className="tabular-nums font-sans">
            {format === 'a4' ? (
              <div className="rounded-xl border border-stone-200/90 p-3.5 sm:p-4 bg-stone-50/40 text-stone-800 text-xs space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-3 border-b-2 border-stone-800 pb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {template.showLogo && (
                      <img
                        src={logoSrc}
                        onError={(e) => {
                          e.currentTarget.src = fallbackLogo;
                        }}
                        referrerPolicy="no-referrer"
                        alt={`Logo ${storeTitle}`}
                        className="w-11 h-11 rounded-full object-cover border border-stone-200 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="font-extrabold text-sm text-stone-900 break-words">
                        {storeTitle}
                      </p>
                      {storeAddress && (
                        <p className="text-[10px] text-stone-500 leading-snug">{storeAddress}</p>
                      )}
                      {template.phoneOrCode && (
                        <p className="text-[10px] text-stone-500 leading-snug">
                          {template.phoneOrCode}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="sm:text-right sm:shrink-0">
                    <p className="font-extrabold text-xs text-bakery-700 tracking-wide">
                      FAKTUR TRANSAKSI
                    </p>
                    <p className="font-bold text-[11px] text-stone-900">
                      No.{receipt.id} · {receipt.title}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 bg-white rounded-xl border border-stone-200 p-2.5 text-[11px]">
                  <div className="space-y-0.5">
                    <p>
                      <span className="text-stone-500">Pelanggan:</span>{' '}
                      <strong>{receipt.customer}</strong>
                    </p>
                    {receipt.customerPhone && (
                      <p>
                        <span className="text-stone-500">HP:</span> {receipt.customerPhone}
                      </p>
                    )}
                    {receipt.dueDate && (
                      <p>
                        <span className="text-stone-500">Ambil:</span> {receipt.dueDate}
                      </p>
                    )}
                  </div>
                  <div className="text-right space-y-0.5">
                    <p>{formatDate(receipt.date)}</p>
                    {template.showCashier && template.cashierName && (
                      <p>
                        <span className="text-stone-500">Kasir:</span>{' '}
                        <strong>{template.cashierName}</strong>
                      </p>
                    )}
                    <p>
                      <span className="text-stone-500">Metode:</span>{' '}
                      <strong>{receipt.payment}</strong>
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto bg-white rounded-xl border border-stone-200">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-stone-100 text-stone-600 border-b border-stone-200">
                        <th className="py-2 px-2.5 font-semibold">Item</th>
                        <th className="py-2 px-2 font-semibold text-center">Qty</th>
                        <th className="py-2 px-2 font-semibold text-right">Harga</th>
                        <th className="py-2 px-2.5 font-semibold text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {packSections.map((sec, sIdx) => (
                        <React.Fragment key={`a4-sec-${sIdx}-${sec.packName}`}>
                          {sec.hasPack && (
                            <tr className="bg-amber-50/90 border-y border-amber-200/80">
                              <td
                                colSpan={4}
                                className="py-1.5 px-2.5 text-[11px] font-bold text-amber-900"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span>Packaging: {sec.packName}</span>
                                  <span className="tabular-nums">
                                    {sec.totalPcs} pcs · {formatRupiah(sec.subtotal)}
                                  </span>
                                </div>
                              </td>
                            </tr>
                          )}
                          {sec.items.map((it, idx) => (
                            <tr key={`${it.id}-${sIdx}-${idx}`}>
                              <td className="py-2 px-2.5 font-semibold text-stone-900">{it.name}</td>
                              <td className="py-2 px-2 text-center">{it.qty}</td>
                              <td className="py-2 px-2 text-right">{formatRupiah(it.price)}</td>
                              <td className="py-2 px-2.5 text-right font-bold">
                                {formatRupiah(it.price * it.qty)}
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  {template.showQris && resolvedQrisSrc ? (
                    <div className="bg-white border border-stone-200 rounded-xl p-2.5 text-center shrink-0">
                      <p className="font-bold text-[11px] text-stone-800">
                        {template.qrisLabel || 'Scan QRIS untuk Pembayaran'}
                      </p>
                      <img
                        src={resolvedQrisSrc}
                        referrerPolicy="no-referrer"
                        alt="QRIS Pembayaran"
                        className="w-28 h-28 object-contain mx-auto my-1.5 [image-rendering:pixelated]"
                      />
                      {qrisAmount > 0 && (
                        <p className="text-[11px] font-bold text-stone-900">
                          Nominal: {formatRupiah(qrisAmount)}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div />
                  )}

                  <div className="sm:ml-auto w-full sm:max-w-[230px] space-y-1 text-[11px]">
                    {(receipt.discount > 0 || (receipt.shippingFee || 0) > 0) && (
                      <div className="flex justify-between">
                        <span className="text-stone-500">Subtotal</span>
                        <span>{formatRupiah(receipt.subtotal)}</span>
                      </div>
                    )}
                    {receipt.discount > 0 && (
                      <div className="flex justify-between">
                        <span className="text-stone-500">Diskon</span>
                        <span>-{formatRupiah(receipt.discount)}</span>
                      </div>
                    )}
                    {(receipt.shippingFee || 0) > 0 && (
                      <div className="flex justify-between">
                        <span className="text-stone-500">Ongkir</span>
                        <span>{formatRupiah(receipt.shippingFee || 0)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-extrabold text-xs pt-1 border-t border-stone-300">
                      <span>Total</span>
                      <span>{formatRupiah(receipt.total)}</span>
                    </div>
                    {receipt.paidAmount !== undefined ? (
                      <>
                        <div className="flex justify-between">
                          <span>Bayar ({receipt.payment})</span>
                          <span>{formatRupiah(receipt.paidAmount)}</span>
                        </div>
                        <div
                          className={`flex justify-between font-bold ${
                            remain > 0 ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          <span>{remain > 0 ? 'Sisa Tagihan' : 'Status'}</span>
                          <span>{remain > 0 ? formatRupiah(remain) : 'LUNAS'}</span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex justify-between">
                          <span>Bayar ({receipt.payment})</span>
                          <span>
                            {formatRupiah(
                              receipt.cashReceived && receipt.cashReceived > 0
                                ? receipt.cashReceived
                                : receipt.total
                            )}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Kembali</span>
                          <span>{formatRupiah(receipt.change || 0)}</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {receipt.note && (
                  <p className="bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 text-[11px] text-amber-900">
                    Catatan: {receipt.note}
                  </p>
                )}

                {(template.footerTitle || template.footerSubtitle) && (
                  <div className="text-center text-[11px] text-stone-600 pt-1">
                    {template.footerTitle && <p>{template.footerTitle}</p>}
                    {template.footerSubtitle && <p>{template.footerSubtitle}</p>}
                  </div>
                )}
              </div>
            ) : (
              /* Thermal Receipt Layout matching user reference */
              <div
                className={
                  template.sawtoothEdge
                    ? 'bg-zinc-950 p-3 rounded-xl'
                    : 'bg-white border border-stone-200 rounded-xl'
                }
              >
                <div className={format === '58mm' ? 'max-w-[272px] mx-auto' : 'w-full'}>
                  {template.sawtoothEdge && <SawtoothEdge direction="top" />}

                  <div className="bg-white px-4 py-4 text-stone-900 text-[12px] leading-relaxed">
                    {/* Store Header */}
                    <div className="text-center space-y-0.5 pb-3">
                      {template.showLogo && (
                        <img
                          src={logoSrc}
                          onError={(e) => {
                            e.currentTarget.src = fallbackLogo;
                          }}
                          referrerPolicy="no-referrer"
                          alt={`Logo ${storeTitle}`}
                          className="w-14 h-14 rounded-full object-cover mx-auto mb-2"
                        />
                      )}
                      <p className="text-[17px] font-medium tracking-tight text-stone-900">
                        {storeTitle}
                      </p>
                      {storeAddress && <p className="text-[11.5px] text-stone-700">{storeAddress}</p>}
                      {template.phoneOrCode && (
                        <p className="text-[11.5px] text-stone-700 break-all">
                          {template.phoneOrCode}
                        </p>
                      )}
                    </div>

                    <div className="border-t border-dashed border-stone-400 my-2.5" />

                    {/* 2-Column Metadata */}
                    <div className="space-y-0.5 text-[11.5px] text-stone-800">
                      <div className="flex justify-between gap-2">
                        <span>{dateStr}</span>
                        {template.showCashier && template.cashierName ? (
                          <span className="text-right font-medium">{template.cashierName}</span>
                        ) : (
                          <span />
                        )}
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>{timeStr || '-'}</span>
                        <span className="text-right truncate max-w-[60%]">{receipt.customer}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>No.{receipt.id}</span>
                        {(receipt.dueDate || receipt.customerPhone) && (
                          <span className="text-right text-stone-600">
                            {receipt.dueDate ? `Ambil: ${receipt.dueDate}` : receipt.customerPhone}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="border-t border-dashed border-stone-400 my-2.5" />

                    {/* Items */}
                    <div className="space-y-2 py-0.5">
                      {packSections.map((sec, sIdx) => (
                        <div key={`th-sec-${sIdx}-${sec.packName}`} className="space-y-1.5">
                          {sec.hasPack && (
                            <div className="flex items-center justify-between gap-2 bg-stone-100 border-b border-stone-300 px-2 py-1 rounded text-[10.5px] font-extrabold text-stone-900">
                              <span className="truncate">Pack: {sec.packName}</span>
                              <span className="tabular-nums shrink-0">{sec.totalPcs} pcs</span>
                            </div>
                          )}
                          {sec.items.map((it, idx) => (
                            <div key={`${it.id}-${sIdx}-${idx}`} className="text-[12px]">
                              <p className="font-bold text-stone-900 leading-snug">{it.name}</p>
                              <div className="flex justify-between gap-2 text-stone-800">
                                <span>
                                  {it.qty} x {formatUnitNumber(it.price)}
                                </span>
                                <span>{formatRupiah(Number(it.price) * Number(it.qty))}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-dashed border-stone-400 my-2.5" />

                    {/* Summary */}
                    <div className="space-y-1 text-[12px] text-stone-900">
                      {(receipt.discount > 0 || (receipt.shippingFee || 0) > 0) && (
                        <div className="flex justify-between">
                          <span>Subtotal</span>
                          <span>{formatRupiah(receipt.subtotal)}</span>
                        </div>
                      )}
                      {receipt.discount > 0 && (
                        <div className="flex justify-between">
                          <span>Diskon</span>
                          <span>-{formatRupiah(receipt.discount)}</span>
                        </div>
                      )}
                      {(receipt.shippingFee || 0) > 0 && (
                        <div className="flex justify-between">
                          <span>Ongkir</span>
                          <span>{formatRupiah(receipt.shippingFee || 0)}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-semibold">
                        <span>Total</span>
                        <span>{formatRupiah(receipt.total)}</span>
                      </div>
                      {receipt.paidAmount !== undefined ? (
                        <>
                          <div className="flex justify-between">
                            <span>Bayar ({receipt.payment})</span>
                            <span>{formatRupiah(receipt.paidAmount)}</span>
                          </div>
                          <div
                            className={`flex justify-between ${
                              remain > 0 ? 'font-bold text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            <span>Sisa</span>
                            <span>{formatRupiah(remain)}</span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex justify-between">
                            <span>Bayar ({receipt.payment})</span>
                            <span>
                              {formatRupiah(
                                receipt.cashReceived && receipt.cashReceived > 0
                                  ? receipt.cashReceived
                                  : receipt.total
                              )}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Kembali</span>
                            <span>{formatRupiah(receipt.change || 0)}</span>
                          </div>
                        </>
                      )}
                    </div>

                    {receipt.note && (
                      <div className="border-t border-dashed border-stone-400 mt-2.5 pt-2 text-[11px] text-stone-600">
                        Catatan: {receipt.note}
                      </div>
                    )}

                    {/* QRIS Payment Block */}
                    {template.showQris && resolvedQrisSrc && (
                      <>
                        <div className="border-t border-dashed border-stone-400 my-2.5" />
                        <div className="text-center space-y-1.5 py-1">
                          <p className="text-[11px] font-bold text-stone-900">
                            {template.qrisLabel || 'Scan QRIS untuk Pembayaran'}
                          </p>
                          <img
                            src={resolvedQrisSrc}
                            referrerPolicy="no-referrer"
                            alt="QRIS Pembayaran"
                            className="w-36 h-36 object-contain mx-auto [image-rendering:pixelated]"
                          />
                          {qrisAmount > 0 && (
                            <p className="text-[11px] font-semibold text-stone-800">
                              Nominal: {formatRupiah(qrisAmount)}
                            </p>
                          )}
                        </div>
                      </>
                    )}

                    {(template.footerTitle || template.footerSubtitle) && (
                      <div className="text-center text-[11.5px] text-stone-800 pt-4 space-y-0.5">
                        {template.footerTitle && <p>{template.footerTitle}</p>}
                        {template.footerSubtitle && <p>{template.footerSubtitle}</p>}
                      </div>
                    )}
                  </div>

                  {template.sawtoothEdge && <SawtoothEdge direction="bottom" />}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Connected Bluetooth Status */}
        {connectedPrinter && (
          <div className="no-print flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 shrink-0">
            <span className="inline-flex items-center gap-1.5 font-semibold truncate">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              Terhubung: {connectedPrinter}
            </span>
            <button
              type="button"
              onClick={() => {
                disconnectBluetoothPrinter();
                setConnectedPrinter(null);
              }}
              className="text-rose-700 font-bold hover:underline shrink-0"
            >
              Putus
            </button>
          </div>
        )}

        {/* Action Buttons */}
        <div className="no-print space-y-2 pt-1 shrink-0">
          {/* 1-Klik Kirim Faktur / Tagihan WhatsApp */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 bg-emerald-50/80 border border-emerald-200/80 rounded-xl p-1.5">
            <input
              type="text"
              aria-label="No. WhatsApp penerima faktur"
              value={waPhoneInput}
              onChange={(e) => setWaPhoneInput(e.target.value)}
              placeholder="No. WA (0812...)"
              className="flex-1 min-w-[120px] px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            {waUrl ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Kirim WA</span>
              </a>
            ) : (
              <span className="px-2.5 py-1.5 rounded-lg bg-white/80 border border-emerald-200 text-emerald-800/70 text-[11px] font-semibold whitespace-nowrap shrink-0">
                Isi No. WA
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                if (navigator.clipboard?.writeText) {
                  void navigator.clipboard
                    .writeText(waMessage)
                    .then(() => onNotify('Teks faktur WhatsApp berhasil disalin!', 'success'))
                    .catch(() => onNotify('Gagal menyalin teks WhatsApp.', 'error'));
                }
              }}
              aria-label="Salin teks faktur WhatsApp"
              className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-200 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Salin</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleDirectPrint}
              className="py-2.5 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>{isBatch ? `Cetak Semua (${receipts.length}) / PDF` : 'Cetak / PDF'}</span>
            </button>

            <button
              type="button"
              disabled={isExportingPng}
              onClick={() => void handleDownloadPng()}
              className="py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isExportingPng
                  ? batchProgress
                    ? `PNG ${batchProgress.current}/${batchProgress.total}...`
                    : 'Memproses...'
                  : isBatch
                    ? `Simpan ${receipts.length} PNG`
                    : 'Simpan PNG'}
              </span>
            </button>
          </div>

          {format !== 'a4' && (
            <button
              type="button"
              disabled={isPrintingBt || !btSupported}
              onClick={() => void handleBluetoothPrint()}
              className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                btSupported
                  ? 'bg-bakery-600 hover:bg-bakery-700 text-white shadow-xs disabled:opacity-60'
                  : 'bg-stone-100 text-stone-400 cursor-not-allowed'
              }`}
            >
              <Bluetooth className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {isPrintingBt
                  ? batchProgress
                    ? `Mencetak ${batchProgress.current}/${batchProgress.total} ke Printer...`
                    : 'Mengirim ke Printer...'
                  : btSupported
                    ? connectedPrinter
                      ? isBatch
                        ? `Cetak ${receipts.length} Faktur ke ${connectedPrinter}`
                        : `Cetak Langsung ke ${connectedPrinter}`
                      : isBatch
                        ? `Cetak Bluetooth (${receipts.length} Faktur · ${format})`
                        : `Cetak Bluetooth Thermal (${format})`
                    : 'Bluetooth Thermal hanya tersedia di Chrome'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
