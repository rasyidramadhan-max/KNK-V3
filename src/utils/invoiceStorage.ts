export interface StoredInvoicePhoto {
  id: string;
  dataUrl: string;
  createdAt: string;
  vendor?: string;
  invoiceNo?: string;
  total?: number;
}

const DB_NAME = 'kin_krust_invoice_photos_v1';
const STORE_NAME = 'photos';
const DB_VERSION = 1;

const memoryFallback = new Map<string, StoredInvoicePhoto>();

function openPhotoDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveInvoicePhoto(photo: StoredInvoicePhoto): Promise<boolean> {
  memoryFallback.set(photo.id, photo);
  const db = await openPhotoDb();
  if (!db) return true;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(photo);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function getInvoicePhoto(id: string): Promise<StoredInvoicePhoto | null> {
  if (!id) return null;
  const cached = memoryFallback.get(id);
  const db = await openPhotoDb();
  if (!db) return cached || null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        db.close();
        const found = req.result as StoredInvoicePhoto | undefined;
        if (found) {
          memoryFallback.set(id, found);
          resolve(found);
        } else {
          resolve(cached || null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(cached || null);
      };
    } catch {
      db.close();
      resolve(cached || null);
    }
  });
}

export async function deleteInvoicePhoto(id: string): Promise<boolean> {
  if (!id) return false;
  memoryFallback.delete(id);
  const db = await openPhotoDb();
  if (!db) return true;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export function createInvoicePhotoId(): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `INVPH-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

/**
 * Compresses an invoice/receipt photo while keeping text sharp enough for OCR
 * and readable later when archived (targets ~1280px max edge, JPEG ~0.8).
 */
export function compressInvoiceImageFile(
  file: File,
  maxDimension = 1280,
  initialQuality = 0.8
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.onload = (ev) => {
      const src = typeof ev.target?.result === 'string' ? ev.target.result : '';
      if (!src) {
        reject(new Error('File foto tidak valid.'));
        return;
      }
      const img = new Image();
      img.onerror = () => {
        // Fallback: if browser cannot decode (e.g. some HEIC files), return raw dataUrl
        resolve(src);
      };
      img.onload = () => {
        const render = (maxEdge: number, quality: number): string => {
          const canvas = document.createElement('canvas');
          let w = img.width;
          let h = img.height;
          if (w > h && w > maxEdge) {
            h = Math.round((h * maxEdge) / w);
            w = maxEdge;
          } else if (h >= w && h > maxEdge) {
            w = Math.round((w * maxEdge) / h);
            h = maxEdge;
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

        let result = render(maxDimension, initialQuality);
        // Keep archived photos comfortably under ~1.2 MB dataUrl
        const maxChars = 1_200_000;
        for (const q of [0.7, 0.58, 0.48]) {
          if (result.length <= maxChars) break;
          result = render(maxDimension, q);
        }
        if (result.length > maxChars) {
          result = render(960, 0.55);
        }
        if (!result) {
          reject(new Error('Gagal mengompres foto faktur.'));
          return;
        }
        resolve(result);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
