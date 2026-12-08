export function formatRupiah(num: number | string | undefined): string {
  return 'Rp ' + Math.round(Number(num) || 0).toLocaleString('id-ID');
}

export function formatDate(iso: string | number | Date | undefined | null): string {
  if (iso === undefined || iso === null || iso === '') return '-';
  if (iso instanceof Date) {
    if (Number.isNaN(iso.getTime())) return '-';
    return iso.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  if (typeof iso === 'object') return '-';
  const str = typeof iso === 'string' ? iso : String(iso);
  if (!str || str === '[object Object]') return '-';
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getProductFallbackImage(name?: string, category?: string): string {
  const safeName = (name || 'Produk Bakery').replace(/[<>&"']/g, '').slice(0, 22);
  const isBeverage = category === 'Minuman' || /kopi|teh|latte|matcha|minum/i.test(safeName);
  const bg = isBeverage ? '#4a2c1d' : '#faeedf';
  const accent = isBeverage ? '#ecbd8c' : '#a74d23';
  const textFill = isBeverage ? '#fdf8f3' : '#6c341f';

  const icon = isBeverage
    ? `<path d="M132 58h56l-7 66a12 12 0 0 1-12 11h-18a12 12 0 0 1-12-11l-7-66Z" fill="none" stroke="${accent}" stroke-width="4" stroke-linejoin="round"/><path d="M126 58h68M146 42l4-10M162 42l4-10M176 42l4-10" stroke="${accent}" stroke-width="3.5" stroke-linecap="round"/><path d="M136 86h48" stroke="${accent}" stroke-width="3" stroke-dasharray="4 4"/>`
    : `<path d="M112 104c0-22 22-38 48-38s48 16 48 38c0 10-8 16-20 16h-56c-12 0-20-6-20-16Z" fill="none" stroke="${accent}" stroke-width="4"/><path d="M138 74l8 18M160 68v24M182 74l-8 18" stroke="${accent}" stroke-width="3.5" stroke-linecap="round"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220" viewBox="0 0 320 220"><rect width="320" height="220" fill="${bg}"/><circle cx="160" cy="94" r="54" fill="${accent}" fill-opacity="0.12"/>${icon}<text x="160" y="172" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="700" fill="${textFill}">${safeName}</text></svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function getIngredientFallbackImage(name?: string, unit?: string): string {
  const safeName = (name || 'Bahan Baku').replace(/[<>&"']/g, '').trim();
  const initials = safeName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'BH';
  const safeUnit = (unit || '').replace(/[<>&"']/g, '').slice(0, 8);
  const lower = safeName.toLowerCase();

  let bg = '#f5efe6';
  let accent = '#8f4b23';
  let textFill = '#4b2714';
  if (/coklat|cocoa|choco/.test(lower)) {
    bg = '#3e2723';
    accent = '#e6be9a';
    textFill = '#fdf6ee';
  } else if (/susu|milk|cream|butter|mentega|keju/.test(lower)) {
    bg = '#fef7e4';
    accent = '#b7791f';
    textFill = '#5c3c09';
  } else if (/telur|egg/.test(lower)) {
    bg = '#fff3e0';
    accent = '#c05621';
    textFill = '#652b19';
  } else if (/ragi|yeast|gula|sugar/.test(lower)) {
    bg = '#eef5ef';
    accent = '#276749';
    textFill = '#1c4532';
  }

  const label = safeUnit ? `${initials} · ${safeUnit}` : initials;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" rx="20" fill="${bg}"/><circle cx="64" cy="52" r="28" fill="${accent}" fill-opacity="0.14"/><path d="M48 44h32l-4 28a6 6 0 0 1-6 5H58a6 6 0 0 1-6-5l-4-28Z" fill="none" stroke="${accent}" stroke-width="3.5" stroke-linejoin="round"/><path d="M44 44h40M56 36h16" stroke="${accent}" stroke-width="3.5" stroke-linecap="round"/><text x="64" y="103" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="700" fill="${textFill}">${label}</text></svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function getBrandFallbackLogo(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" rx="24" fill="#f7f3ea"/><text x="60" y="72" text-anchor="middle" font-family="Georgia, serif" font-size="40" font-weight="800" fill="#3b1508">K&amp;K</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const MAX_SHEET_IMAGE_CHARS = 38000;

export function compressImageFile(
  file: File,
  maxSize: number,
  callback: (dataUrl: string) => void
): void {
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const render = (targetMax: number, quality: number): string => {
        const canvas = document.createElement('canvas');
        let w = img.width;
        let h = img.height;
        if (w > h && w > targetMax) {
          h = Math.round((h * targetMax) / w);
          w = targetMax;
        } else if (h >= w && h > targetMax) {
          w = Math.round((w * targetMax) / h);
          h = targetMax;
        }
        canvas.width = Math.max(1, w);
        canvas.height = Math.max(1, h);
        const ctx = canvas.getContext('2d');
        if (!ctx) return '';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', quality);
      };

      let currentMax = maxSize;
      let result = render(currentMax, 0.78);
      for (const quality of [0.65, 0.52, 0.4, 0.3]) {
        if (result.length <= MAX_SHEET_IMAGE_CHARS) break;
        result = render(currentMax, quality);
      }
      while (result.length > MAX_SHEET_IMAGE_CHARS && currentMax > 120) {
        currentMax = Math.round(currentMax * 0.75);
        result = render(currentMax, 0.45);
      }
      if (result) callback(result);
    };
    if (typeof ev.target?.result === 'string') {
      img.src = ev.target.result;
    }
  };
  reader.readAsDataURL(file);
}

export function downloadCSV(csvText: string, filename: string): void {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
