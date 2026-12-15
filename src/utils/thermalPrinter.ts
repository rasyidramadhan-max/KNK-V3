import QRCode from 'qrcode';
import type { BrandConfig, ReceiptData, ReceiptTemplateConfig } from '../types/erp';
import { groupOrderItemsByPack } from './erpLogic';
import { formatDate, formatRupiah } from './format';

export type ReceiptPaperFormat = '58mm' | '80mm' | 'a4';

const THERMAL_SERVICE_UUIDS: string[] = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ff00-0000-1000-8000-00805f9b34fb',
];

interface BluetoothCharacteristicLike {
  properties?: {
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

interface BluetoothGattServerLike {
  connected: boolean;
  disconnect: () => void;
  getPrimaryServices: () => Promise<
    Array<{
      getCharacteristics: () => Promise<BluetoothCharacteristicLike[]>;
    }>
  >;
}

interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connect: () => Promise<BluetoothGattServerLike>;
  };
}

let activePrinterDevice: BluetoothDeviceLike | null = null;
let activePrinterChar: BluetoothCharacteristicLike | null = null;

export const DEFAULT_STORE_QRIS_PAYLOAD =
  '00020101021126610014COM.GO-JEK.WWW01189360091437816329320210G7816329320303UMI51440014ID.CO.QRIS.WWW0215ID10265351744150303UMI5204581253033605802ID5924Kin and Krust, Makanan &6007TANGSEL61051532362070703A016304A76A';

export function getDefaultReceiptTemplate(brand: BrandConfig): ReceiptTemplateConfig {
  return {
    storeName: brand.name || 'Kin & Krust App',
    address: brand.address || '',
    phoneOrCode: '',
    cashierName: 'Kasir',
    showLogo: true,
    showCashier: true,
    sawtoothEdge: true,
    footerTitle: 'Terima kasih telah berbelanja!',
    footerSubtitle: '',
    bluetoothPrintMode: 'graphic',
    showQris: true,
    qrisMode: 'code',
    qrisImageUrl: '',
    qrisPayload: DEFAULT_STORE_QRIS_PAYLOAD,
    qrisDynamicAmount: true,
    qrisLabel: 'Scan QRIS untuk Pembayaran',
  };
}

export function computeCrc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Converts a static EMVCo QRIS string (`000201...`) into dynamic QRIS with tag `54` amount
 * and recomputed CRC16-CCITT checksum. Leaves non-EMVCo strings (e.g. URLs) untouched.
 */
export function buildDynamicQrisPayload(rawQris: string, amount: number): string {
  const clean = typeof rawQris === 'string' ? rawQris.trim() : '';
  const safeAmount = Math.round(Number(amount) || 0);
  if (!clean || !clean.startsWith('000201') || safeAmount <= 0) {
    return clean;
  }

  // Strip trailing CRC (6304XXXX) if present
  const body = clean.replace(/6304[0-9A-Fa-f]{4}$/, '');
  const tags: Array<{ tag: string; value: string }> = [];
  let cursor = 0;

  while (cursor + 4 <= body.length) {
    const tag = body.slice(cursor, cursor + 2);
    const len = Number.parseInt(body.slice(cursor + 2, cursor + 4), 10);
    if (!Number.isFinite(len) || len < 0 || cursor + 4 + len > body.length) {
      return clean; // malformed TLV -> return unmodified
    }
    const value = body.slice(cursor + 4, cursor + 4 + len);
    tags.push({ tag, value });
    cursor += 4 + len;
  }

  if (cursor !== body.length || tags.length === 0) {
    return clean;
  }

  const amountStr = String(safeAmount);
  const nextTags: Array<{ tag: string; value: string }> = [];
  let insertedAmount = false;

  for (const item of tags) {
    if (item.tag === '01') {
      nextTags.push({ tag: '01', value: '12' }); // Dynamic QRIS
      continue;
    }
    if (item.tag === '54') {
      nextTags.push({ tag: '54', value: amountStr });
      insertedAmount = true;
      continue;
    }
    if (!insertedAmount && Number.parseInt(item.tag, 10) > 54) {
      nextTags.push({ tag: '54', value: amountStr });
      insertedAmount = true;
    }
    if (item.tag !== '63') {
      nextTags.push(item);
    }
  }

  if (!insertedAmount) {
    nextTags.push({ tag: '54', value: amountStr });
  }

  const rebuilt =
    nextTags
      .map((t) => `${t.tag}${String(t.value.length).padStart(2, '0')}${t.value}`)
      .join('') + '6304';

  return rebuilt + computeCrc16Ccitt(rebuilt);
}

export function getReceiptQrisAmount(receipt: ReceiptData): number {
  if (receipt.paidAmount !== undefined) {
    return Math.max(0, Number(receipt.total) - Number(receipt.paidAmount));
  }
  return Math.max(0, Number(receipt.total) || 0);
}

export async function generateQrDataUrl(payload: string, width = 240): Promise<string | null> {
  const clean = (payload || '').trim();
  if (!clean) return null;
  try {
    return await QRCode.toDataURL(clean, {
      width,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    });
  } catch {
    return null;
  }
}

export async function resolveReceiptQrisImageSrc(
  receipt: ReceiptData,
  template?: ReceiptTemplateConfig
): Promise<string | null> {
  if (!template?.showQris) return null;
  const rawImage = typeof template.qrisImageUrl === 'string' ? template.qrisImageUrl.trim() : '';
  const rawPayload = typeof template.qrisPayload === 'string' ? template.qrisPayload.trim() : '';
  const mode = template.qrisMode || (rawImage ? 'image' : 'code');
  if (mode === 'code') {
    if (!rawPayload) return null;
    const amount = getReceiptQrisAmount(receipt);
    const finalPayload =
      template.qrisDynamicAmount !== false && amount > 0
        ? buildDynamicQrisPayload(rawPayload, amount)
        : rawPayload;
    return generateQrDataUrl(finalPayload, 260);
  }
  return rawImage || null;
}

export function formatReceiptDateParts(iso: string): { dateStr: string; timeStr: string } {
  const safeIso = typeof iso === 'string' ? iso : '';
  const d = new Date(safeIso);
  if (!safeIso || Number.isNaN(d.getTime())) {
    return { dateStr: safeIso.slice(0, 10) || '-', timeStr: '' };
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const timeStr = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return { dateStr, timeStr };
}

export function formatUnitNumber(num: number | string | undefined): string {
  return Math.round(Number(num) || 0).toLocaleString('id-ID');
}

function sanitizeAscii(text: string): string {
  return (text || '')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatEscPosRow(left: string, right: string, cols: number): string {
  const cleanLeft = sanitizeAscii(left);
  const cleanRight = sanitizeAscii(right);
  const maxLeft = Math.max(4, cols - cleanRight.length - 1);
  const trimmedLeft =
    cleanLeft.length > maxLeft ? cleanLeft.slice(0, maxLeft - 1) + '.' : cleanLeft;
  const spaces = Math.max(1, cols - trimmedLeft.length - cleanRight.length);
  return `${trimmedLeft}${' '.repeat(spaces)}${cleanRight}`;
}

function wrapLine(text: string, cols: number): string[] {
  const clean = sanitizeAscii(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word.slice(0, cols);
    } else if (current.length + 1 + word.length <= cols) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word.slice(0, cols);
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function buildEscPosReceiptBytes(
  receipt: ReceiptData,
  brand: BrandConfig,
  paperWidth: '58mm' | '80mm' = '58mm',
  template?: ReceiptTemplateConfig,
  options?: { skipInit?: boolean }
): Uint8Array {
  const tpl = template || getDefaultReceiptTemplate(brand);
  const cols = paperWidth === '80mm' ? 48 : 32;
  const divider = '-'.repeat(cols);
  const bytes: number[] = [];

  const pushBytes = (...vals: number[]) => {
    bytes.push(...vals);
  };
  // Writes pre-formatted ASCII verbatim without collapsing column-alignment spaces
  const pushRawAsciiLine = (line: string) => {
    for (let i = 0; i < line.length; i += 1) {
      const code = line.charCodeAt(i);
      bytes.push(code >= 0x20 && code <= 0x7e ? code : 0x20);
    }
    bytes.push(0x0a);
  };

  const ESC = 0x1b;
  const GS = 0x1d;
  const alignLeft = () => pushBytes(ESC, 0x61, 0x00);
  const alignCenter = () => pushBytes(ESC, 0x61, 0x01);
  const boldOn = () => pushBytes(ESC, 0x45, 0x01);
  const boldOff = () => pushBytes(ESC, 0x45, 0x00);

  if (!options?.skipInit) {
    pushBytes(ESC, 0x40); // Initialize printer
  }
  pushBytes(ESC, 0x4d, 0x00); // Select standard Font A (fixed-width 12x24)

  // Header
  alignCenter();
  boldOn();
  for (const l of wrapLine(tpl.storeName || brand.name || 'Bakery', cols)) {
    pushRawAsciiLine(l);
  }
  boldOff();
  if (tpl.address || brand.address) {
    for (const l of wrapLine(tpl.address || brand.address, cols)) {
      pushRawAsciiLine(l);
    }
  }
  if (tpl.phoneOrCode) {
    for (const l of wrapLine(tpl.phoneOrCode, cols)) {
      pushRawAsciiLine(l);
    }
  }
  alignLeft();
  pushRawAsciiLine(divider);

  // Two-column metadata block
  const { dateStr, timeStr } = formatReceiptDateParts(receipt.date);
  const rightTop = tpl.showCashier && tpl.cashierName ? tpl.cashierName : '';
  pushRawAsciiLine(formatEscPosRow(dateStr, rightTop, cols));
  pushRawAsciiLine(formatEscPosRow(timeStr || '-', receipt.customer, cols));
  const dueOrPhone = receipt.dueDate
    ? `Ambil: ${receipt.dueDate}`
    : receipt.customerPhone || '';
  pushRawAsciiLine(formatEscPosRow(`No.${receipt.id}`, dueOrPhone, cols));
  pushRawAsciiLine(divider);

  // Items (grouped by packaging when present)
  const packSections = groupOrderItemsByPack(receipt.items);
  for (let sIdx = 0; sIdx < packSections.length; sIdx += 1) {
    const sec = packSections[sIdx];
    if (sec.hasPack) {
      if (sIdx > 0) bytes.push(0x0a);
      boldOn();
      pushRawAsciiLine(formatEscPosRow(`PACK: ${sec.packName}`, `${sec.totalPcs} pcs`, cols));
      boldOff();
    }
    for (const item of sec.items) {
      boldOn();
      for (const nameLine of wrapLine(item.name, cols)) {
        pushRawAsciiLine(nameLine);
      }
      boldOff();
      const qtyUnit = `${item.qty} x ${formatUnitNumber(item.price)}`;
      const lineTotal = formatRupiah(Number(item.price) * Number(item.qty));
      pushRawAsciiLine(formatEscPosRow(qtyUnit, lineTotal, cols));
    }
  }
  pushRawAsciiLine(divider);

  // Totals
  const shippingFee = Math.max(0, Number(receipt.shippingFee) || 0);
  if (receipt.discount > 0 || shippingFee > 0) {
    pushRawAsciiLine(formatEscPosRow('Subtotal', formatRupiah(receipt.subtotal), cols));
  }
  if (receipt.discount > 0) {
    pushRawAsciiLine(formatEscPosRow('Diskon', `-${formatRupiah(receipt.discount)}`, cols));
  }
  if (shippingFee > 0) {
    pushRawAsciiLine(formatEscPosRow('Ongkir', formatRupiah(shippingFee), cols));
  }
  boldOn();
  pushRawAsciiLine(formatEscPosRow('Total', formatRupiah(receipt.total), cols));
  boldOff();

  if (receipt.paidAmount !== undefined) {
    const remain = Math.max(0, Number(receipt.total) - Number(receipt.paidAmount));
    pushRawAsciiLine(
      formatEscPosRow(`Bayar (${receipt.payment})`, formatRupiah(receipt.paidAmount), cols)
    );
    boldOn();
    pushRawAsciiLine(formatEscPosRow('Sisa', formatRupiah(remain), cols));
    boldOff();
  } else if (receipt.cashReceived !== undefined && receipt.cashReceived > 0) {
    pushRawAsciiLine(
      formatEscPosRow(`Bayar (${receipt.payment})`, formatRupiah(receipt.cashReceived), cols)
    );
    pushRawAsciiLine(formatEscPosRow('Kembali', formatRupiah(receipt.change || 0), cols));
  } else {
    pushRawAsciiLine(
      formatEscPosRow(`Bayar (${receipt.payment})`, formatRupiah(receipt.total), cols)
    );
    pushRawAsciiLine(formatEscPosRow('Kembali', 'Rp 0', cols));
  }

  if (receipt.note) {
    pushRawAsciiLine(divider);
    for (const l of wrapLine(`Catatan: ${receipt.note}`, cols)) {
      pushRawAsciiLine(l);
    }
  }

  if (tpl.footerTitle || tpl.footerSubtitle) {
    bytes.push(0x0a);
    alignCenter();
    if (tpl.footerTitle) {
      for (const l of wrapLine(tpl.footerTitle, cols)) pushRawAsciiLine(l);
    }
    if (tpl.footerSubtitle) {
      for (const l of wrapLine(tpl.footerSubtitle, cols)) pushRawAsciiLine(l);
    }
  }

  pushBytes(0x0a, 0x0a, 0x0a, 0x0a);
  pushBytes(GS, 0x56, 0x42, 0x00);

  return new Uint8Array(bytes);
}

/**
 * Converts RGBA pixel buffer into ESC/POS `GS v 0` raster bands (`0x1D 0x76 0x30 0x00`).
 * Pure function so it can be unit-tested deterministically without DOM canvas.
 */
export function rgbaToEscPosRasterBands(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options?: {
    bandHeight?: number;
    threshold?: number;
    ditherUntilY?: number;
  }
): Uint8Array[] {
  const alignedWidth = Math.floor(width / 8) * 8;
  if (alignedWidth <= 0 || height <= 0) return [];

  const widthBytes = alignedWidth / 8;
  const bandHeight = Math.max(8, options?.bandHeight ?? 24);
  const threshold = options?.threshold ?? 175;
  const ditherUntilY = options?.ditherUntilY ?? 0;

  // Build grayscale luminance buffer (transparent pixels treated as white 255)
  const lum = new Float32Array(alignedWidth * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < alignedWidth; x += 1) {
      const idx = (y * width + x) * 4;
      const a = (rgba[idx + 3] ?? 255) / 255;
      const r = rgba[idx] ?? 255;
      const g = rgba[idx + 1] ?? 255;
      const b = rgba[idx + 2] ?? 255;
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      lum[y * alignedWidth + x] = gray * a + 255 * (1 - a);
    }
  }

  // Apply Floyd-Steinberg dithering to photo/logo header region only so text below stays razor sharp
  if (ditherUntilY > 0) {
    const maxDitherY = Math.min(height, ditherUntilY);
    for (let y = 0; y < maxDitherY; y += 1) {
      for (let x = 0; x < alignedWidth; x += 1) {
        const i = y * alignedWidth + x;
        const oldVal = lum[i];
        const newVal = oldVal < 145 ? 0 : 255;
        const err = oldVal - newVal;
        lum[i] = newVal;
        if (x + 1 < alignedWidth) lum[i + 1] += (err * 7) / 16;
        if (y + 1 < maxDitherY) {
          if (x - 1 >= 0) lum[(y + 1) * alignedWidth + (x - 1)] += (err * 3) / 16;
          lum[(y + 1) * alignedWidth + x] += (err * 5) / 16;
          if (x + 1 < alignedWidth) lum[(y + 1) * alignedWidth + (x + 1)] += err / 16;
        }
      }
    }
  }

  const bands: Uint8Array[] = [];
  const xL = widthBytes & 0xff;
  const xH = (widthBytes >> 8) & 0xff;

  for (let startY = 0; startY < height; startY += bandHeight) {
    const h = Math.min(bandHeight, height - startY);
    const yL = h & 0xff;
    const yH = (h >> 8) & 0xff;
    const band = new Uint8Array(8 + widthBytes * h);
    band[0] = 0x1d;
    band[1] = 0x76;
    band[2] = 0x30;
    band[3] = 0x00;
    band[4] = xL;
    band[5] = xH;
    band[6] = yL;
    band[7] = yH;

    let hasInk = false;
    for (let row = 0; row < h; row += 1) {
      const y = startY + row;
      for (let byteIdx = 0; byteIdx < widthBytes; byteIdx += 1) {
        let b = 0;
        for (let bit = 0; bit < 8; bit += 1) {
          const x = byteIdx * 8 + bit;
          const pixelLum = lum[y * alignedWidth + x];
          if (pixelLum < threshold) {
            b |= 1 << (7 - bit);
            hasInk = true;
          }
        }
        band[8 + row * widthBytes + byteIdx] = b;
      }
    }

    if (hasInk) {
      bands.push(band);
    } else {
      // Compact vertical feed instead of transmitting blank white rows
      bands.push(new Uint8Array([0x1b, 0x4a, Math.min(255, h)]));
    }
  }

  return bands;
}

export function isWebBluetoothSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean((navigator as Navigator & { bluetooth?: unknown }).bluetooth)
  );
}

export function getConnectedPrinterName(): string | null {
  return activePrinterDevice?.name || (activePrinterChar ? 'Printer Bluetooth' : null);
}

export function disconnectBluetoothPrinter(): void {
  try {
    const dev = activePrinterDevice as unknown as {
      gatt?: { connected?: boolean; disconnect?: () => void };
    } | null;
    if (dev?.gatt?.connected && dev.gatt.disconnect) {
      dev.gatt.disconnect();
    }
  } catch {
    // ignore disconnect error
  }
  activePrinterDevice = null;
  activePrinterChar = null;
}

async function writeChunkedEscPos(
  characteristic: BluetoothCharacteristicLike,
  payload: Uint8Array,
  chunkSize = 80,
  delayMs = 25
): Promise<void> {
  for (let offset = 0; offset < payload.length; offset += chunkSize) {
    const chunk = payload.slice(offset, offset + chunkSize);
    if (characteristic.properties?.writeWithoutResponse && characteristic.writeValueWithoutResponse) {
      await characteristic.writeValueWithoutResponse(chunk);
    } else if (characteristic.writeValueWithResponse) {
      await characteristic.writeValueWithResponse(chunk);
    } else if (characteristic.writeValue) {
      await characteristic.writeValue(chunk);
    } else {
      throw new Error('Karakteristik printer Bluetooth tidak mendukung penulisan data.');
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}

function wrapCanvasTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function buildEscPosGraphicPayload(
  receipt: ReceiptData,
  brand: BrandConfig,
  paperWidth: '58mm' | '80mm',
  logoUrl?: string,
  template?: ReceiptTemplateConfig,
  qrisImageSrc?: string | null
): Promise<Uint8Array> {
  const tpl = template || getDefaultReceiptTemplate(brand);
  const width = paperWidth === '80mm' ? 576 : 384;
  const padX = paperWidth === '80mm' ? 16 : 8;
  const leftX = padX;
  const rightX = width - padX;
  const innerW = width - padX * 2;
  const scale = paperWidth === '80mm' ? 1.25 : 1;

  const fontSans = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const logoImg = tpl.showLogo && logoUrl ? await loadImageElement(logoUrl) : null;
  const logoSize = Math.round(86 * scale);
  const resolvedQris = tpl.showQris
    ? qrisImageSrc ?? (await resolveReceiptQrisImageSrc(receipt, tpl))
    : null;
  const qrisImg = resolvedQris ? await loadImageElement(resolvedQris) : null;
  const qrisSize = Math.round(184 * scale);
  const qrisAmount = getReceiptQrisAmount(receipt);
  const qrisLabel = (tpl.qrisLabel || 'Scan QRIS untuk Pembayaran').trim();

  // Measure dynamic height accurately before painting
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) throw new Error('Canvas tidak tersedia untuk mencetak.');

  let calcY = 12;
  let ditherUntilY = 0;
  if (logoImg) {
    calcY += logoSize + Math.round(14 * scale);
    ditherUntilY = calcY;
  }

  mCtx.font = `600 ${Math.round(23 * scale)}px ${fontSans}`;
  const storeNameLines = wrapCanvasTextLines(
    mCtx,
    tpl.storeName || brand.name || 'Kin & Krust App',
    innerW
  );
  calcY += Math.max(1, storeNameLines.length) * Math.round(28 * scale);

  mCtx.font = `400 ${Math.round(16 * scale)}px ${fontSans}`;
  const addrLines =
    tpl.address || brand.address
      ? wrapCanvasTextLines(mCtx, tpl.address || brand.address, innerW)
      : [];
  calcY += addrLines.length * Math.round(21 * scale);

  const phoneLines = tpl.phoneOrCode
    ? wrapCanvasTextLines(mCtx, tpl.phoneOrCode, innerW)
    : [];
  calcY += phoneLines.length * Math.round(21 * scale);

  calcY += Math.round(28 * scale); // first dashed line
  calcY += Math.round(23 * scale) * 3; // 3 metadata rows
  calcY += Math.round(24 * scale); // second dashed line

  const packSections = groupOrderItemsByPack(receipt.items);
  mCtx.font = `700 ${Math.round(17 * scale)}px ${fontSans}`;
  for (let sIdx = 0; sIdx < packSections.length; sIdx += 1) {
    const sec = packSections[sIdx];
    if (sec.hasPack) {
      if (sIdx > 0) calcY += Math.round(8 * scale);
      calcY += Math.round(28 * scale);
    }
    for (const it of sec.items) {
      const nameLines = wrapCanvasTextLines(mCtx, it.name, innerW);
      calcY += Math.max(1, nameLines.length) * Math.round(22 * scale);
      calcY += Math.round(26 * scale);
    }
  }

  calcY += Math.round(22 * scale); // third dashed line
  const shippingFeeVal = Math.max(0, Number(receipt.shippingFee) || 0);
  const summaryRows =
    (receipt.discount > 0 || shippingFeeVal > 0 ? 1 : 0) +
    (receipt.discount > 0 ? 1 : 0) +
    (shippingFeeVal > 0 ? 1 : 0) +
    3; // Total + Bayar + Sisa/Kembali
  calcY += summaryRows * Math.round(24 * scale);

  mCtx.font = `400 ${Math.round(15 * scale)}px ${fontSans}`;
  const noteLines = receipt.note
    ? wrapCanvasTextLines(mCtx, `Catatan: ${receipt.note}`, innerW)
    : [];
  if (noteLines.length > 0) {
    calcY += Math.round(18 * scale) + noteLines.length * Math.round(20 * scale);
  }

  mCtx.font = `400 ${Math.round(16 * scale)}px ${fontSans}`;
  const f1Lines = tpl.footerTitle ? wrapCanvasTextLines(mCtx, tpl.footerTitle, innerW) : [];
  const f2Lines = tpl.footerSubtitle ? wrapCanvasTextLines(mCtx, tpl.footerSubtitle, innerW) : [];
  if (qrisImg) {
    calcY += Math.round(24 * scale) + Math.round(22 * scale) + qrisSize + (qrisAmount > 0 ? Math.round(24 * scale) : Math.round(10 * scale));
  }
  if (f1Lines.length > 0 || f2Lines.length > 0) {
    calcY += Math.round(18 * scale) + (f1Lines.length + f2Lines.length) * Math.round(21 * scale);
  }
  calcY += 16;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.max(240, calcY);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia untuk mencetak.');

  // Crisp pure white background & pure black ink for 1-bit thermal printing
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let y = 12;

  if (logoImg) {
    const cx = width / 2;
    const cy = y + logoSize / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, logoSize / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logoImg, cx - logoSize / 2, y, logoSize, logoSize);
    ctx.restore();
    y += logoSize + Math.round(14 * scale);
  }

  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.font = `600 ${Math.round(23 * scale)}px ${fontSans}`;
  for (const line of storeNameLines) {
    y += Math.round(22 * scale);
    ctx.fillText(line, width / 2, y);
    y += Math.round(6 * scale);
  }

  ctx.font = `400 ${Math.round(16 * scale)}px ${fontSans}`;
  for (const line of addrLines) {
    y += Math.round(16 * scale);
    ctx.fillText(line, width / 2, y);
    y += Math.round(5 * scale);
  }
  for (const line of phoneLines) {
    y += Math.round(16 * scale);
    ctx.fillText(line, width / 2, y);
    y += Math.round(5 * scale);
  }

  const drawDashed = (lineY: number) => {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(leftX, lineY);
    ctx.lineTo(rightX, lineY);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  y += Math.round(12 * scale);
  drawDashed(y);
  y += Math.round(20 * scale);

  // Two-column metadata
  const { dateStr, timeStr } = formatReceiptDateParts(receipt.date);
  ctx.font = `400 ${Math.round(16 * scale)}px ${fontSans}`;

  ctx.textAlign = 'left';
  ctx.fillText(dateStr, leftX, y);
  ctx.textAlign = 'right';
  if (tpl.showCashier && tpl.cashierName) {
    ctx.fillText(tpl.cashierName, rightX, y);
  }
  y += Math.round(23 * scale);

  ctx.textAlign = 'left';
  ctx.fillText(timeStr || '-', leftX, y);
  ctx.textAlign = 'right';
  ctx.fillText(receipt.customer, rightX, y);
  y += Math.round(23 * scale);

  ctx.textAlign = 'left';
  ctx.fillText(`No.${receipt.id}`, leftX, y);
  ctx.textAlign = 'right';
  if (receipt.dueDate) {
    ctx.fillText(`Ambil: ${receipt.dueDate}`, rightX, y);
  } else if (receipt.customerPhone) {
    ctx.fillText(receipt.customerPhone, rightX, y);
  }
  y += Math.round(12 * scale);

  drawDashed(y);
  y += Math.round(22 * scale);

  // Items (grouped by packaging when present)
  for (let sIdx = 0; sIdx < packSections.length; sIdx += 1) {
    const sec = packSections[sIdx];
    if (sec.hasPack) {
      if (sIdx > 0) y += Math.round(8 * scale);
      ctx.textAlign = 'left';
      ctx.font = `700 ${Math.round(16 * scale)}px ${fontSans}`;
      ctx.fillText(`PACK: ${sec.packName}`.slice(0, 26), leftX, y);
      ctx.textAlign = 'right';
      ctx.fillText(`${sec.totalPcs} pcs`, rightX, y);
      y += Math.round(6 * scale);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(leftX, y);
      ctx.lineTo(rightX, y);
      ctx.stroke();
      y += Math.round(22 * scale);
    }
    for (const it of sec.items) {
      ctx.textAlign = 'left';
      ctx.font = `700 ${Math.round(17 * scale)}px ${fontSans}`;
      const nameLines = wrapCanvasTextLines(ctx, it.name, innerW);
      for (const nl of nameLines) {
        ctx.fillText(nl, leftX, y);
        y += Math.round(22 * scale);
      }

      ctx.font = `400 ${Math.round(16.5 * scale)}px ${fontSans}`;
      ctx.fillText(`${it.qty} x ${formatUnitNumber(it.price)}`, leftX, y);
      ctx.textAlign = 'right';
      ctx.fillText(formatRupiah(Number(it.price) * Number(it.qty)), rightX, y);
      y += Math.round(25 * scale);
    }
  }

  y -= Math.round(6 * scale);
  drawDashed(y);
  y += Math.round(22 * scale);

  const drawRow = (label: string, val: string, bold = false) => {
    ctx.font = `${bold ? '700' : '400'} ${Math.round(17 * scale)}px ${fontSans}`;
    ctx.textAlign = 'left';
    ctx.fillText(label, leftX, y);
    ctx.textAlign = 'right';
    ctx.fillText(val, rightX, y);
    y += Math.round(24 * scale);
  };

  if (receipt.discount > 0 || shippingFeeVal > 0) {
    drawRow('Subtotal', formatRupiah(receipt.subtotal));
  }
  if (receipt.discount > 0) {
    drawRow('Diskon', `-${formatRupiah(receipt.discount)}`);
  }
  if (shippingFeeVal > 0) {
    drawRow('Ongkir', formatRupiah(shippingFeeVal));
  }
  drawRow('Total', formatRupiah(receipt.total), true);

  if (receipt.paidAmount !== undefined) {
    const remain = Math.max(0, Number(receipt.total) - Number(receipt.paidAmount));
    drawRow(`Bayar (${receipt.payment})`, formatRupiah(receipt.paidAmount));
    drawRow('Sisa', formatRupiah(remain), remain > 0);
  } else {
    const paidVal =
      receipt.cashReceived && receipt.cashReceived > 0 ? receipt.cashReceived : receipt.total;
    drawRow(`Bayar (${receipt.payment})`, formatRupiah(paidVal));
    drawRow('Kembali', formatRupiah(receipt.change || 0));
  }

  if (noteLines.length > 0) {
    y += Math.round(4 * scale);
    drawDashed(y);
    y += Math.round(18 * scale);
    ctx.textAlign = 'left';
    ctx.font = `400 ${Math.round(15 * scale)}px ${fontSans}`;
    for (const nl of noteLines) {
      ctx.fillText(nl, leftX, y);
      y += Math.round(20 * scale);
    }
  }

  if (qrisImg) {
    y += Math.round(4 * scale);
    drawDashed(y);
    y += Math.round(20 * scale);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000000';
    ctx.font = `700 ${Math.round(16 * scale)}px ${fontSans}`;
    ctx.fillText(qrisLabel, width / 2, y);
    y += Math.round(10 * scale);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrisImg, Math.round((width - qrisSize) / 2), y, qrisSize, qrisSize);
    ctx.restore();
    y += qrisSize + Math.round(18 * scale);

    if (qrisAmount > 0) {
      ctx.font = `600 ${Math.round(15 * scale)}px ${fontSans}`;
      ctx.fillText(`Nominal: ${formatRupiah(qrisAmount)}`, width / 2, y);
      y += Math.round(10 * scale);
    }
  }

  if (f1Lines.length > 0 || f2Lines.length > 0) {
    y += Math.round(16 * scale);
    ctx.textAlign = 'center';
    ctx.font = `400 ${Math.round(16 * scale)}px ${fontSans}`;
    for (const fl of f1Lines) {
      ctx.fillText(fl, width / 2, y);
      y += Math.round(21 * scale);
    }
    for (const fl of f2Lines) {
      ctx.fillText(fl, width / 2, y);
      y += Math.round(21 * scale);
    }
  }

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const bands = rgbaToEscPosRasterBands(imgData.data, canvas.width, canvas.height, {
    bandHeight: 24,
    threshold: 175,
    ditherUntilY,
  });

  const chunks: number[] = [0x1b, 0x40]; // ESC @ initialize
  for (const band of bands) {
    for (let i = 0; i < band.length; i += 1) chunks.push(band[i]);
  }
  chunks.push(0x0a, 0x0a, 0x0a, 0x0a); // Paper feed before tear
  chunks.push(0x1d, 0x56, 0x42, 0x00); // GS V 66 0 cut
  return new Uint8Array(chunks);
}

async function buildEscPosLogoHeaderBytes(logoUrl?: string): Promise<Uint8Array | null> {
  if (!logoUrl) return null;
  const img = await loadImageElement(logoUrl);
  if (!img) return null;

  const size = 128; // Must be divisible by 8
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(img, 0, 0, size, size);
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, size, size);
  const bands = rgbaToEscPosRasterBands(imgData.data, size, size, {
    bandHeight: 32,
    threshold: 165,
    ditherUntilY: size,
  });

  const out: number[] = [0x1b, 0x40, 0x1b, 0x61, 0x01]; // Init + center align
  for (const b of bands) {
    for (let i = 0; i < b.length; i += 1) out.push(b[i]);
  }
  out.push(0x0a);
  return new Uint8Array(out);
}

async function buildEscPosQrisFooterBytes(
  receipt: ReceiptData,
  template: ReceiptTemplateConfig,
  qrisImageSrc?: string | null
): Promise<Uint8Array | null> {
  if (!template.showQris) return null;
  const resolved = qrisImageSrc ?? (await resolveReceiptQrisImageSrc(receipt, template));
  if (!resolved) return null;
  const img = await loadImageElement(resolved);
  if (!img) return null;

  const size = 192; // Divisible by 8
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const bands = rgbaToEscPosRasterBands(imgData.data, size, size, {
    bandHeight: 24,
    threshold: 165,
    ditherUntilY: 0, // Keep QR modules sharp without dithering
  });

  const out: number[] = [0x1b, 0x61, 0x01]; // Center align
  const label = sanitizeAscii(template.qrisLabel || 'Scan QRIS untuk Pembayaran');
  if (label) {
    for (let i = 0; i < label.length; i += 1) out.push(label.charCodeAt(i));
    out.push(0x0a);
  }
  for (const b of bands) {
    for (let i = 0; i < b.length; i += 1) out.push(b[i]);
  }
  const qrisAmount = getReceiptQrisAmount(receipt);
  if (qrisAmount > 0) {
    const amtLine = sanitizeAscii(`Nominal: ${formatRupiah(qrisAmount)}`);
    for (let i = 0; i < amtLine.length; i += 1) out.push(amtLine.charCodeAt(i));
    out.push(0x0a);
  }
  out.push(0x0a, 0x0a, 0x0a);
  out.push(0x1d, 0x56, 0x42, 0x00); // Cut after QRIS footer
  return new Uint8Array(out);
}

async function ensureBluetoothCharacteristic(): Promise<{
  device: BluetoothDeviceLike;
  characteristic: BluetoothCharacteristicLike;
}> {
  const nav = navigator as Navigator & {
    bluetooth?: {
      requestDevice: (opts: {
        acceptAllDevices: boolean;
        optionalServices: string[];
      }) => Promise<BluetoothDeviceLike>;
    };
  };

  if (!nav.bluetooth) {
    throw new Error(
      'Browser ini belum mendukung Web Bluetooth. Gunakan Google Chrome di Android / Laptop, atau gunakan Cetak PDF / Simpan PNG.'
    );
  }

  let char = activePrinterChar;
  let device = activePrinterDevice;

  const isDeviceConnected = Boolean(
    (device as unknown as { gatt?: { connected?: boolean } } | null)?.gatt?.connected
  );

  if (!char || !device || !isDeviceConnected) {
    device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: THERMAL_SERVICE_UUIDS,
    });
    if (!device.gatt) {
      throw new Error('Perangkat Bluetooth yang dipilih tidak memiliki layanan cetak GATT.');
    }
    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();

    let foundChar: BluetoothCharacteristicLike | null = null;
    for (const service of services) {
      try {
        const chars = await service.getCharacteristics();
        for (const c of chars) {
          if (c.properties?.write || c.properties?.writeWithoutResponse) {
            foundChar = c;
            break;
          }
        }
        if (foundChar) break;
      } catch {
        // skip restricted service
      }
    }

    if (!foundChar) {
      throw new Error(
        'Printer terhubung tetapi tidak ditemukan kanal cetak ESC/POS BLE. Pastikan printer mendukung BLE atau gunakan Cetak / PDF.'
      );
    }

    activePrinterDevice = device;
    activePrinterChar = foundChar;
    char = foundChar;
  }

  return { device, characteristic: char };
}

async function buildBluetoothPayload(
  receipt: ReceiptData,
  brand: BrandConfig,
  paperWidth: '58mm' | '80mm',
  logoUrl?: string,
  template?: ReceiptTemplateConfig,
  qrisImageSrc?: string | null
): Promise<Uint8Array> {
  const tpl = template || getDefaultReceiptTemplate(brand);
  const mode = tpl.bluetoothPrintMode ?? 'graphic';

  if (mode === 'graphic') {
    return buildEscPosGraphicPayload(receipt, brand, paperWidth, logoUrl, tpl, qrisImageSrc);
  }

  const logoHeader = tpl.showLogo ? await buildEscPosLogoHeaderBytes(logoUrl) : null;
  const textBody = buildEscPosReceiptBytes(receipt, brand, paperWidth, tpl, {
    skipInit: Boolean(logoHeader),
  });
  const qrisFooter = tpl.showQris
    ? await buildEscPosQrisFooterBytes(receipt, tpl, qrisImageSrc)
    : null;

  // If QRIS raster footer is appended, trim trailing cut command from textBody so cut only happens once at the end
  const bodySlice = qrisFooter ? textBody.slice(0, Math.max(0, textBody.length - 4)) : textBody;
  const totalLen = (logoHeader?.length || 0) + bodySlice.length + (qrisFooter?.length || 0);
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  if (logoHeader) {
    merged.set(logoHeader, offset);
    offset += logoHeader.length;
  }
  merged.set(bodySlice, offset);
  offset += bodySlice.length;
  if (qrisFooter) {
    merged.set(qrisFooter, offset);
  }
  return merged;
}

export async function printViaWebBluetooth(
  receipt: ReceiptData,
  brand: BrandConfig,
  paperWidth: '58mm' | '80mm' = '58mm',
  logoUrl?: string,
  template?: ReceiptTemplateConfig,
  qrisImageSrc?: string | null
): Promise<{ printerName: string }> {
  const { device, characteristic } = await ensureBluetoothCharacteristic();
  const payload = await buildBluetoothPayload(
    receipt,
    brand,
    paperWidth,
    logoUrl,
    template,
    qrisImageSrc
  );
  await writeChunkedEscPos(characteristic, payload);
  return { printerName: device.name || 'Printer Bluetooth' };
}

export async function printBatchViaWebBluetooth(
  receipts: ReceiptData[],
  brand: BrandConfig,
  paperWidth: '58mm' | '80mm' = '58mm',
  logoUrl?: string,
  template?: ReceiptTemplateConfig,
  qrisImageSources?: Array<string | null>,
  onProgress?: (current: number, total: number) => void
): Promise<{ printerName: string; count: number }> {
  if (receipts.length === 0) {
    throw new Error('Tidak ada faktur yang dipilih untuk dicetak.');
  }
  const { device, characteristic } = await ensureBluetoothCharacteristic();

  for (let i = 0; i < receipts.length; i += 1) {
    onProgress?.(i + 1, receipts.length);
    const payload = await buildBluetoothPayload(
      receipts[i],
      brand,
      paperWidth,
      logoUrl,
      template,
      qrisImageSources?.[i]
    );
    await writeChunkedEscPos(characteristic, payload);
    if (i < receipts.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }

  return {
    printerName: device.name || 'Printer Bluetooth',
    count: receipts.length,
  };
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderReceiptBodyHtml(
  receipt: ReceiptData,
  brand: BrandConfig,
  format: ReceiptPaperFormat,
  logoUrl?: string,
  template?: ReceiptTemplateConfig,
  qrisImageSrc?: string | null
): string {
  const tpl = template || getDefaultReceiptTemplate(brand);
  const safeName = escapeHtml(tpl.storeName || brand.name || 'Kin & Krust App');
  const safeAddr = escapeHtml(tpl.address || brand.address || '');
  const safePhoneOrCode = escapeHtml(tpl.phoneOrCode || '');
  const safeCashier = tpl.showCashier && tpl.cashierName ? escapeHtml(tpl.cashierName) : '';
  const safeTitle = escapeHtml(receipt.title);
  const safeId = escapeHtml(receipt.id);
  const safeDate = escapeHtml(formatDate(receipt.date));
  const { dateStr, timeStr } = formatReceiptDateParts(receipt.date);
  const safeCustomer = escapeHtml(receipt.customer);
  const safePhone = receipt.customerPhone ? escapeHtml(receipt.customerPhone) : '';
  const safeDue = receipt.dueDate ? escapeHtml(receipt.dueDate) : '';
  const safePayment = escapeHtml(receipt.payment);
  const safeNote = receipt.note ? escapeHtml(receipt.note) : '';
  const safeFooter1 = escapeHtml(tpl.footerTitle || '');
  const safeFooter2 = escapeHtml(tpl.footerSubtitle || '');
  const safeLogo = tpl.showLogo && logoUrl ? escapeHtml(logoUrl) : '';
  const safeQris = tpl.showQris && qrisImageSrc ? escapeHtml(qrisImageSrc) : '';
  const safeQrisLabel = escapeHtml(tpl.qrisLabel || 'Scan QRIS untuk Pembayaran');
  const qrisAmount = getReceiptQrisAmount(receipt);
  const shippingFee = Math.max(0, Number(receipt.shippingFee) || 0);
  const remain =
    receipt.paidAmount !== undefined
      ? Math.max(0, Number(receipt.total) - Number(receipt.paidAmount))
      : 0;

  const packSections = groupOrderItemsByPack(receipt.items);

  if (format === 'a4') {
    let rowIdx = 0;
    const itemRows = packSections
      .map((sec) => {
        const headerRow = sec.hasPack
          ? `<tr>
              <td colspan="5" style="padding:7px 10px;background:#fef3c7;border-bottom:1px solid #fde68a;font-weight:700;font-size:11px;color:#92400e;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <span>Packaging: ${escapeHtml(sec.packName)}</span>
                  <span>${sec.totalPcs} pcs · ${escapeHtml(formatRupiah(sec.subtotal))}</span>
                </div>
              </td>
            </tr>`
          : '';
        const rows = sec.items
          .map((it) => {
            rowIdx += 1;
            return `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #e7e5e4;text-align:center;">${rowIdx}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e7e5e4;font-weight:600;">${escapeHtml(it.name)}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e7e5e4;text-align:center;">${it.qty}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e7e5e4;text-align:right;">${escapeHtml(formatRupiah(it.price))}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e7e5e4;text-align:right;font-weight:700;">${escapeHtml(formatRupiah(Number(it.price) * Number(it.qty)))}</td>
          </tr>`;
          })
          .join('');
        return `${headerRow}${rows}`;
      })
      .join('');

    return `
  <div class="header">
    <div class="brand">
      ${safeLogo ? `<img src="${safeLogo}" referrerpolicy="no-referrer" alt="Logo" />` : ''}
      <div>
        <h1>${safeName}</h1>
        ${safeAddr ? `<p>${safeAddr}</p>` : ''}
        ${safePhoneOrCode ? `<p>${safePhoneOrCode}</p>` : ''}
      </div>
    </div>
    <div class="doc-title">
      <h2>FAKTUR TRANSAKSI</h2>
      <p>No.${safeId} · ${safeTitle}</p>
    </div>
  </div>
  <div class="meta">
    <div>
      <p><strong>Pelanggan:</strong> ${safeCustomer}</p>
      ${safePhone ? `<p><strong>No. HP:</strong> ${safePhone}</p>` : ''}
      ${safeDue ? `<p><strong>Jadwal Ambil:</strong> ${safeDue}</p>` : ''}
    </div>
    <div style="text-align:right;">
      <p><strong>Tanggal:</strong> ${safeDate}</p>
      ${safeCashier ? `<p><strong>Kasir:</strong> ${safeCashier}</p>` : ''}
      <p><strong>Pembayaran:</strong> ${safePayment}</p>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:42px;text-align:center;">No</th>
        <th>Nama Produk</th>
        <th style="width:70px;text-align:center;">Qty</th>
        <th style="width:120px;text-align:right;">Harga</th>
        <th style="width:130px;text-align:right;">Subtotal</th>
      </tr>
    </thead>
    <tbody>${itemRows}</tbody>
  </table>
  <div class="bottom-grid">
    ${
      safeQris
        ? `<div class="qris-box">
             <div style="font-weight:700;font-size:11px;">${safeQrisLabel}</div>
             <img src="${safeQris}" referrerpolicy="no-referrer" alt="QRIS Pembayaran" />
             ${qrisAmount > 0 ? `<div style="font-size:11px;font-weight:700;">Nominal: ${escapeHtml(formatRupiah(qrisAmount))}</div>` : ''}
           </div>`
        : '<div></div>'
    }
    <div class="summary">
      ${receipt.discount > 0 || shippingFee > 0 ? `<div class="summary-row"><span>Subtotal</span><span>${escapeHtml(formatRupiah(receipt.subtotal))}</span></div>` : ''}
      ${receipt.discount > 0 ? `<div class="summary-row"><span>Diskon</span><span>-${escapeHtml(formatRupiah(receipt.discount))}</span></div>` : ''}
      ${shippingFee > 0 ? `<div class="summary-row"><span>Ongkir</span><span>${escapeHtml(formatRupiah(shippingFee))}</span></div>` : ''}
      <div class="summary-row summary-total"><span>Total</span><span>${escapeHtml(formatRupiah(receipt.total))}</span></div>
      ${receipt.paidAmount !== undefined ? `
        <div class="summary-row"><span>Bayar (${safePayment})</span><span>${escapeHtml(formatRupiah(receipt.paidAmount))}</span></div>
        <div class="summary-row" style="font-weight:700;color:${remain > 0 ? '#be123c' : '#047857'};"><span>${remain > 0 ? 'Sisa Tagihan' : 'Status'}</span><span>${remain > 0 ? escapeHtml(formatRupiah(remain)) : 'LUNAS'}</span></div>` : `
        <div class="summary-row"><span>Bayar (${safePayment})</span><span>${escapeHtml(formatRupiah(receipt.cashReceived && receipt.cashReceived > 0 ? receipt.cashReceived : receipt.total))}</span></div>
        <div class="summary-row"><span>Kembali</span><span>${escapeHtml(formatRupiah(receipt.change || 0))}</span></div>`}
    </div>
  </div>
  ${safeNote ? `<div class="note"><strong>Catatan:</strong> ${safeNote}</div>` : ''}
  <div class="signs">
    <div><div class="sign-box"></div><p>Hormat Kami (${safeName})</p></div>
    <div><div class="sign-box"></div><p>Penerima (${safeCustomer})</p></div>
  </div>
  ${safeFooter1 || safeFooter2 ? `<div class="footer"><div>${safeFooter1}</div><div>${safeFooter2}</div></div>` : ''}`;
  }

  const thermalItems = packSections
    .map((sec) => {
      const headerHtml = sec.hasPack
        ? `<div class="pack-header"><span>Pack: ${escapeHtml(sec.packName)}</span><span>${sec.totalPcs} pcs</span></div>`
        : '';
      const linesHtml = sec.items
        .map(
          (it) => `
      <div class="item">
        <div class="item-name">${escapeHtml(it.name)}</div>
        <div class="row">
          <span>${it.qty} x ${escapeHtml(formatUnitNumber(it.price))}</span>
          <span>${escapeHtml(formatRupiah(Number(it.price) * Number(it.qty)))}</span>
        </div>
      </div>`
        )
        .join('');
      return `${headerHtml}${linesHtml}`;
    })
    .join('');

  return `
  <div class="center">
    ${safeLogo ? `<img class="logo" referrerpolicy="no-referrer" src="${safeLogo}" alt="Logo" />` : ''}
    <div class="store-name">${safeName}</div>
    ${safeAddr ? `<div class="store-sub">${safeAddr}</div>` : ''}
    ${safePhoneOrCode ? `<div class="store-sub">${safePhoneOrCode}</div>` : ''}
  </div>
  <div class="hr"></div>
  <div class="row"><span>${escapeHtml(dateStr)}</span><span>${safeCashier}</span></div>
  <div class="row"><span>${escapeHtml(timeStr)}</span><span>${safeCustomer}</span></div>
  <div class="row"><span>No.${safeId}</span><span>${safeDue ? `Ambil: ${safeDue}` : safePhone}</span></div>
  <div class="hr"></div>
  ${thermalItems}
  <div class="hr"></div>
  ${receipt.discount > 0 || shippingFee > 0 ? `<div class="row"><span>Subtotal</span><span>${escapeHtml(formatRupiah(receipt.subtotal))}</span></div>` : ''}
  ${receipt.discount > 0 ? `<div class="row"><span>Diskon</span><span>-${escapeHtml(formatRupiah(receipt.discount))}</span></div>` : ''}
  ${shippingFee > 0 ? `<div class="row"><span>Ongkir</span><span>${escapeHtml(formatRupiah(shippingFee))}</span></div>` : ''}
  <div class="row"><span>Total</span><span>${escapeHtml(formatRupiah(receipt.total))}</span></div>
  ${receipt.paidAmount !== undefined ? `
    <div class="row"><span>Bayar (${safePayment})</span><span>${escapeHtml(formatRupiah(receipt.paidAmount))}</span></div>
    <div class="row" style="font-weight:700;"><span>Sisa</span><span>${escapeHtml(formatRupiah(remain))}</span></div>` : `
    <div class="row"><span>Bayar (${safePayment})</span><span>${escapeHtml(formatRupiah(receipt.cashReceived && receipt.cashReceived > 0 ? receipt.cashReceived : receipt.total))}</span></div>
    <div class="row"><span>Kembali</span><span>${escapeHtml(formatRupiah(receipt.change || 0))}</span></div>`}
  ${safeNote ? `<div class="hr"></div><div style="font-size:10px;color:#374151;">Catatan: ${safeNote}</div>` : ''}
  ${
    safeQris
      ? `<div class="hr"></div>
         <div class="center">
           <div class="qris-label">${safeQrisLabel}</div>
           <img class="qris" referrerpolicy="no-referrer" src="${safeQris}" alt="QRIS Pembayaran" />
           ${qrisAmount > 0 ? `<div class="qris-amount">Nominal: ${escapeHtml(formatRupiah(qrisAmount))}</div>` : ''}
         </div>`
      : ''
  }
  ${safeFooter1 || safeFooter2 ? `<div class="footer">${safeFooter1 ? `<div>${safeFooter1}</div>` : ''}${safeFooter2 ? `<div>${safeFooter2}</div>` : ''}</div>` : ''}`;
}

function getReceiptDocumentStyles(format: ReceiptPaperFormat): string {
  if (format === 'a4') {
    return `
  @page { size: A4 portrait; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #1c1917; margin: 0; font-size: 12px; line-height: 1.5; }
  .batch-page { page-break-after: always; break-after: page; }
  .batch-page:last-child { page-break-after: auto; break-after: auto; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #292524; padding-bottom: 14px; margin-bottom: 16px; gap: 16px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand img { width: 52px; height: 52px; border-radius: 9999px; object-fit: cover; border: 1px solid #d6d3d1; }
  .brand h1 { margin: 0; font-size: 18px; font-weight: 800; }
  .brand p { margin: 2px 0 0; color: #57534e; font-size: 11px; }
  .doc-title { text-align: right; }
  .doc-title h2 { margin: 0; font-size: 18px; letter-spacing: 0.04em; color: #a74d23; }
  .doc-title p { margin: 2px 0 0; font-size: 12px; font-weight: 700; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; background: #fafaf9; border: 1px solid #e7e5e4; border-radius: 10px; padding: 12px; margin-bottom: 16px; }
  .meta p { margin: 2px 0; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-variant-numeric: tabular-nums; }
  th { background: #f5f5f4; color: #44403c; font-size: 11px; text-transform: uppercase; padding: 9px 10px; border-bottom: 2px solid #d6d3d1; text-align: left; }
  .bottom-grid { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; }
  .qris-box { border: 1px solid #e7e5e4; border-radius: 10px; padding: 10px 14px; text-align: center; background: #ffffff; }
  .qris-box img { width: 132px; height: 132px; object-fit: contain; display: block; margin: 6px auto; }
  .summary { width: 280px; margin-left: auto; font-variant-numeric: tabular-nums; }
  .summary-row { display: flex; justify-content: space-between; padding: 4px 0; }
  .summary-total { border-top: 2px solid #1c1917; margin-top: 6px; padding-top: 8px; font-size: 14px; font-weight: 800; }
  .note { margin-top: 14px; padding: 10px 12px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; font-size: 11px; }
  .footer { margin-top: 18px; text-align: center; color: #57534e; font-size: 11px; }
  .signs { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; margin-top: 28px; text-align: center; }
  .sign-box { padding-top: 48px; border-bottom: 1px solid #78716c; width: 180px; margin: 0 auto 6px; }`;
  }

  const pageWidth = format === '58mm' ? '58mm' : '80mm';
  return `
  @page { size: ${pageWidth} auto; margin: 2mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', sans-serif; width: ${pageWidth}; margin: 0 auto; padding: 6px 4px; color: #111827; font-size: ${format === '58mm' ? '10px' : '11.5px'}; line-height: 1.45; font-variant-numeric: tabular-nums; }
  .batch-page { page-break-after: always; break-after: page; padding-bottom: 10px; }
  .batch-page:last-child { page-break-after: auto; break-after: auto; padding-bottom: 0; }
  .center { text-align: center; }
  .hr { border-top: 1px dashed #6b7280; margin: 7px 0; }
  .row { width: 100%; display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
  .item { margin: 5px 0; }
  .item-name { font-weight: 700; color: #111827; }
  .pack-header { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; margin: 7px 0 3px; padding: 3px 6px; background: #f3f4f6; border-bottom: 1px solid #d1d5db; font-weight: 800; font-size: ${format === '58mm' ? '9.5px' : '10.5px'}; color: #111827; }
  img.logo { width: 52px; height: 52px; border-radius: 9999px; object-fit: cover; margin: 0 auto 6px; display: block; }
  img.qris { width: ${format === '58mm' ? '128px' : '148px'}; height: ${format === '58mm' ? '128px' : '148px'}; object-fit: contain; margin: 6px auto; display: block; image-rendering: pixelated; }
  .qris-label { font-weight: 700; font-size: ${format === '58mm' ? '10px' : '11px'}; }
  .qris-amount { font-weight: 600; font-size: ${format === '58mm' ? '10px' : '11px'}; }
  .store-name { font-size: ${format === '58mm' ? '14px' : '16px'}; font-weight: 600; color: #111827; }
  .store-sub { font-size: ${format === '58mm' ? '10px' : '11px'}; color: #374151; }
  .footer { text-align: center; margin-top: 12px; font-size: ${format === '58mm' ? '10px' : '11px'}; color: #111827; }`;
}

export function buildPrintableReceiptHtml(
  receipt: ReceiptData,
  brand: BrandConfig,
  format: ReceiptPaperFormat = '80mm',
  logoUrl?: string,
  template?: ReceiptTemplateConfig,
  qrisImageSrc?: string | null
): string {
  const safeId = escapeHtml(receipt.id);
  const titlePrefix = format === 'a4' ? 'Faktur' : 'Struk';
  const bodyHtml = renderReceiptBodyHtml(receipt, brand, format, logoUrl, template, qrisImageSrc);
  const styles = getReceiptDocumentStyles(format);

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>${titlePrefix} ${safeId}</title>
<style>${styles}</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

export function buildBatchPrintableReceiptHtml(
  receipts: ReceiptData[],
  brand: BrandConfig,
  format: ReceiptPaperFormat = '80mm',
  logoUrl?: string,
  template?: ReceiptTemplateConfig,
  qrisImageSources?: Array<string | null>
): string {
  if (receipts.length <= 1 && receipts[0]) {
    return buildPrintableReceiptHtml(
      receipts[0],
      brand,
      format,
      logoUrl,
      template,
      qrisImageSources?.[0]
    );
  }
  const styles = getReceiptDocumentStyles(format);
  const pages = receipts
    .map(
      (receipt, idx) =>
        `<section class="batch-page">${renderReceiptBodyHtml(
          receipt,
          brand,
          format,
          logoUrl,
          template,
          qrisImageSources?.[idx]
        )}</section>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Cetak ${receipts.length} Faktur</title>
<style>${styles}</style>
</head>
<body>${pages}</body>
</html>`;
}

function waitForIframeImages(doc: Document | null, maxWaitMs = 1500): Promise<void> {
  if (!doc) return Promise.resolve();
  const imgs = Array.from(doc.querySelectorAll('img'));
  if (imgs.length === 0) return Promise.resolve();

  const imgPromises = imgs.map(
    (img) =>
      new Promise<void>((resolve) => {
        if (img.complete) {
          resolve();
          return;
        }
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      })
  );

  return Promise.race([
    Promise.all(imgPromises).then(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, maxWaitMs)),
  ]);
}

function printHtmlViaHiddenIframe(html: string): void {
  try {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';

    const cleanup = () => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    iframe.onload = () => {
      try {
        const win = iframe.contentWindow;
        if (!win) {
          cleanup();
          window.print();
          return;
        }
        void waitForIframeImages(iframe.contentDocument).then(() => {
          win.focus();
          setTimeout(() => {
            win.print();
            setTimeout(cleanup, 1500);
          }, 80);
        });
      } catch {
        cleanup();
        window.print();
      }
    };

    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  } catch {
    window.print();
  }
}

export function printReceiptDirectIframe(
  receipt: ReceiptData,
  brand: BrandConfig,
  format: ReceiptPaperFormat,
  logoUrl?: string,
  template?: ReceiptTemplateConfig,
  qrisImageSrc?: string | null
): void {
  const html = buildPrintableReceiptHtml(receipt, brand, format, logoUrl, template, qrisImageSrc);
  printHtmlViaHiddenIframe(html);
}

export function printBatchReceiptsDirectIframe(
  receipts: ReceiptData[],
  brand: BrandConfig,
  format: ReceiptPaperFormat,
  logoUrl?: string,
  template?: ReceiptTemplateConfig,
  qrisImageSources?: Array<string | null>
): void {
  const html = buildBatchPrintableReceiptHtml(
    receipts,
    brand,
    format,
    logoUrl,
    template,
    qrisImageSources
  );
  printHtmlViaHiddenIframe(html);
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderReceiptPngBlob(
  receipt: ReceiptData,
  brand: BrandConfig,
  format: ReceiptPaperFormat = '80mm',
  logoUrl?: string,
  template?: ReceiptTemplateConfig,
  qrisImageSrc?: string | null
): Promise<Blob> {
  const tpl = template || getDefaultReceiptTemplate(brand);
  const isWide = format === 'a4';
  const width = isWide ? 720 : 460;
  const padding = isWide ? 42 : 34;

  const logoImg = tpl.showLogo && logoUrl ? await loadImageElement(logoUrl) : null;
  const resolvedQris = tpl.showQris
    ? qrisImageSrc ?? (await resolveReceiptQrisImageSrc(receipt, tpl))
    : null;
  const qrisImg = resolvedQris ? await loadImageElement(resolvedQris) : null;
  const qrisSize = isWide ? 170 : 156;
  const qrisAmount = getReceiptQrisAmount(receipt);
  const qrisSpace = qrisImg ? qrisSize + (qrisAmount > 0 ? 74 : 52) : 0;

  const logoSpace = logoImg ? 82 : 0;
  const extraHeader = (tpl.address || brand.address ? 22 : 0) + (tpl.phoneOrCode ? 22 : 0);
  const footerSpace =
    (tpl.footerTitle ? 22 : 0) +
    (tpl.footerSubtitle ? 22 : 0) +
    (tpl.footerTitle || tpl.footerSubtitle ? 28 : 0);
  const noteSpace = receipt.note ? 36 : 0;
  const shippingFee = Math.max(0, Number(receipt.shippingFee) || 0);
  const extraSummaryRows =
    (receipt.discount > 0 || shippingFee > 0 ? 1 : 0) +
    (receipt.discount > 0 ? 1 : 0) +
    (shippingFee > 0 ? 1 : 0);
  const extraSummarySpace = extraSummaryRows * 24;
  const packSections = groupOrderItemsByPack(receipt.items);
  const packHeaderCount = packSections.filter((s) => s.hasPack).length;
  const packHeaderSpace = packHeaderCount * 32;
  const height = Math.max(
    540,
    padding * 2 +
      28 +
      logoSpace +
      extraHeader +
      225 +
      packHeaderSpace +
      receipt.items.length * 46 +
      extraSummarySpace +
      noteSpace +
      qrisSpace +
      footerSpace
  );

  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia untuk membuat gambar faktur.');

  ctx.scale(scale, scale);

  // Dark receipt backdrop + crisp white sawtooth paper (matches reference receipt style)
  if (tpl.sawtoothEdge && !isWide) {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, width, height);

    const marginX = 14;
    const topY = 16;
    const botY = height - 16;
    const toothW = 12;
    const toothH = 6;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(marginX, topY);
    for (let x = marginX; x < width - marginX; x += toothW) {
      ctx.lineTo(Math.min(width - marginX, x + toothW / 2), topY - toothH);
      ctx.lineTo(Math.min(width - marginX, x + toothW), topY);
    }
    ctx.lineTo(width - marginX, botY);
    for (let x = width - marginX; x > marginX; x -= toothW) {
      ctx.lineTo(Math.max(marginX, x - toothW / 2), botY + toothH);
      ctx.lineTo(Math.max(marginX, x - toothW), botY);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  let y = padding + (tpl.sawtoothEdge && !isWide ? 10 : 0);
  const leftX = padding;
  const rightX = width - padding;
  const fontSans = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';

  // Circular Logo
  if (logoImg) {
    const size = 64;
    const cx = width / 2;
    const cy = y + size / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logoImg, cx - size / 2, y, size, size);
    ctx.restore();
    y += size + 16;
  }

  // Store Header
  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.font = `600 ${isWide ? 24 : 21}px ${fontSans}`;
  ctx.fillText(tpl.storeName || brand.name || 'Kin & Krust App', width / 2, y + 16);
  y += 28;

  if (tpl.address || brand.address) {
    ctx.fillStyle = '#374151';
    ctx.font = `400 13px ${fontSans}`;
    ctx.fillText((tpl.address || brand.address).slice(0, 56), width / 2, y + 12);
    y += 20;
  }

  if (tpl.phoneOrCode) {
    ctx.fillStyle = '#374151';
    ctx.font = `400 13px ${fontSans}`;
    ctx.fillText(tpl.phoneOrCode.slice(0, 44), width / 2, y + 12);
    y += 20;
  }

  const drawDashed = (lineY: number) => {
    ctx.strokeStyle = '#6b7280';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(leftX, lineY);
    ctx.lineTo(rightX, lineY);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  y += 12;
  drawDashed(y);
  y += 22;

  // Two-column metadata block
  const { dateStr, timeStr } = formatReceiptDateParts(receipt.date);
  ctx.fillStyle = '#111827';
  ctx.font = `400 13px ${fontSans}`;

  ctx.textAlign = 'left';
  ctx.fillText(dateStr, leftX, y);
  ctx.textAlign = 'right';
  if (tpl.showCashier && tpl.cashierName) {
    ctx.fillText(tpl.cashierName, rightX, y);
  }
  y += 20;

  ctx.textAlign = 'left';
  ctx.fillText(timeStr || '-', leftX, y);
  ctx.textAlign = 'right';
  ctx.fillText(receipt.customer, rightX, y);
  y += 20;

  ctx.textAlign = 'left';
  ctx.fillText(`No.${receipt.id}`, leftX, y);
  ctx.textAlign = 'right';
  if (receipt.dueDate) {
    ctx.fillText(`Ambil: ${receipt.dueDate}`, rightX, y);
  } else if (receipt.customerPhone) {
    ctx.fillText(receipt.customerPhone, rightX, y);
  }
  y += 16;

  drawDashed(y);
  y += 22;

  // Items (grouped by packaging when present)
  for (let sIdx = 0; sIdx < packSections.length; sIdx += 1) {
    const sec = packSections[sIdx];
    if (sec.hasPack) {
      if (sIdx > 0) y += 4;
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(leftX, y - 14, rightX - leftX, 20);
      ctx.fillStyle = '#92400e';
      ctx.font = `700 11.5px ${fontSans}`;
      ctx.textAlign = 'left';
      ctx.fillText(`Packaging: ${sec.packName}`.slice(0, 34), leftX + 6, y);
      ctx.textAlign = 'right';
      ctx.fillText(`${sec.totalPcs} pcs · ${formatRupiah(sec.subtotal)}`, rightX - 6, y);
      y += 24;
    }
    for (const it of sec.items) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#111827';
      ctx.font = `700 13.5px ${fontSans}`;
      ctx.fillText(it.name, leftX, y);
      y += 19;

      ctx.fillStyle = '#1f2937';
      ctx.font = `400 13px ${fontSans}`;
      ctx.fillText(`${it.qty} x ${formatUnitNumber(it.price)}`, leftX, y);
      ctx.textAlign = 'right';
      ctx.fillText(formatRupiah(Number(it.price) * Number(it.qty)), rightX, y);
      y += 24;
    }
  }

  y -= 4;
  drawDashed(y);
  y += 22;

  const drawRow = (label: string, val: string, bold = false, color = '#111827') => {
    ctx.font = `${bold ? '700' : '400'} 13.5px ${fontSans}`;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.fillText(label, leftX, y);
    ctx.textAlign = 'right';
    ctx.fillText(val, rightX, y);
    y += 22;
  };

  if (receipt.discount > 0 || shippingFee > 0) {
    drawRow('Subtotal', formatRupiah(receipt.subtotal));
  }
  if (receipt.discount > 0) {
    drawRow('Diskon', `-${formatRupiah(receipt.discount)}`);
  }
  if (shippingFee > 0) {
    drawRow('Ongkir', formatRupiah(shippingFee));
  }
  drawRow('Total', formatRupiah(receipt.total));

  if (receipt.paidAmount !== undefined) {
    const remain = Math.max(0, Number(receipt.total) - Number(receipt.paidAmount));
    drawRow(`Bayar (${receipt.payment})`, formatRupiah(receipt.paidAmount));
    drawRow(
      'Sisa',
      formatRupiah(remain),
      remain > 0,
      remain > 0 ? '#be123c' : '#047857'
    );
  } else {
    const paidVal =
      receipt.cashReceived && receipt.cashReceived > 0 ? receipt.cashReceived : receipt.total;
    drawRow(`Bayar (${receipt.payment})`, formatRupiah(paidVal));
    drawRow('Kembali', formatRupiah(receipt.change || 0));
  }

  if (receipt.note) {
    y += 4;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#92400e';
    ctx.font = `400 11.5px ${fontSans}`;
    ctx.fillText(`Catatan: ${receipt.note}`, leftX, y);
    y += 20;
  }

  if (qrisImg) {
    y += 8;
    drawDashed(y);
    y += 20;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#111827';
    ctx.font = `700 12.5px ${fontSans}`;
    ctx.fillText(tpl.qrisLabel || 'Scan QRIS untuk Pembayaran', width / 2, y);
    y += 10;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrisImg, Math.round((width - qrisSize) / 2), y, qrisSize, qrisSize);
    ctx.restore();
    y += qrisSize + 18;

    if (qrisAmount > 0) {
      ctx.font = `600 12px ${fontSans}`;
      ctx.fillStyle = '#111827';
      ctx.fillText(`Nominal: ${formatRupiah(qrisAmount)}`, width / 2, y);
      y += 10;
    }
  }

  if (tpl.footerTitle || tpl.footerSubtitle) {
    y += 16;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#111827';
    ctx.font = `400 13px ${fontSans}`;
    if (tpl.footerTitle) {
      ctx.fillText(tpl.footerTitle, width / 2, y);
      y += 20;
    }
    if (tpl.footerSubtitle) {
      ctx.fillText(tpl.footerSubtitle, width / 2, y);
    }
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Gagal mengekspor gambar faktur.'));
    }, 'image/png');
  });
}
