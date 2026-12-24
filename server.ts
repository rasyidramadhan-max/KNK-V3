import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const MAX_IMAGE_BASE64_CHARS = 12 * 1024 * 1024; // ~9 MB raw image

interface IngredientRef {
  id: string;
  name: string;
  unit: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY belum dikonfigurasi di server. Silakan atur API key di panel Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function parseDataUrl(input: string): { mimeType: string; base64: string } | null {
  const trimmed = input.trim();
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(trimmed);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (!ALLOWED_MIME_TYPES.has(mimeType)) return null;
  const base64 = match[2].replace(/\s+/g, '');
  if (!base64) return null;
  return { mimeType, base64 };
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const maybeErr = err as {
    status?: number;
    statusCode?: number;
    message?: string;
    code?: string | number;
  };
  const status = Number(maybeErr?.statusCode || maybeErr?.status || maybeErr?.code || 0);
  const rawMsg = typeof maybeErr?.message === 'string' ? maybeErr.message : String(err);

  if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(rawMsg)) {
    return {
      status: 400,
      message: 'API key Gemini tidak valid. Periksa kembali key Anda di panel Settings > Secrets.',
    };
  }
  if (status === 403 || /PERMISSION_DENIED/i.test(rawMsg)) {
    return {
      status: 403,
      message: 'Akses ke Gemini API ditolak. Periksa API key Anda di panel Settings > Secrets.',
    };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(rawMsg)) {
    return {
      status: 429,
      message: 'Kuota scan sementara penuh (429). Coba lagi sebentar atau periksa paket API key di Settings > Secrets.',
    };
  }
  if (status === 500 && rawMsg.includes('GEMINI_API_KEY')) {
    return { status: 500, message: rawMsg };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMsg || 'Gagal memproses foto faktur di server.',
  };
}

const INVOICE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    docType: {
      type: 'string',
      description:
        'Gunakan "purchase" jika faktur/struk berisi pembelian bahan baku bakery/dapur/kemasan produk yang bisa distok. Gunakan "expense" jika pengeluaran operasional umum (listrik, air, gas LPG, bensin, parkir, ojol, maintenance, gaji, makan, dll).',
    },
    invoiceNumber: {
      type: 'string',
      description: 'Nomor nota/faktur/struk jika terlihat, atau string kosong jika tidak ada.',
    },
    date: {
      type: 'string',
      description: 'Tanggal transaksi dalam format YYYY-MM-DD jika terlihat, atau string kosong.',
    },
    vendor: {
      type: 'string',
      description: 'Nama toko/supplier/merchant pada nota.',
    },
    suggestedCategory: {
      type: 'string',
      description:
        'Kategori pengeluaran bahasa Indonesia, pilih salah satu yang paling cocok: Belanja Bahan Baku, Gas & Kemasan, Listrik & Air, Biaya MDR GoPay, Gaji Karyawan, Operasional Lainnya.',
    },
    summaryNote: {
      type: 'string',
      description: 'Ringkasan singkat isi transaksi dalam 1 baris bahasa Indonesia.',
    },
    extraFee: {
      type: 'number',
      description: 'Ongkir, pajak/PPN, biaya layanan, atau biaya tambahan lain (angka rupiah, 0 jika tidak ada).',
    },
    discount: {
      type: 'number',
      description: 'Total diskon/potongan pada nota (angka rupiah positif, 0 jika tidak ada).',
    },
    total: {
      type: 'number',
      description: 'Grand total yang dibayar pada nota dalam rupiah (angka bulat).',
    },
    items: {
      type: 'array',
      description: 'Daftar baris barang/jasa yang tertera pada nota.',
      items: {
        type: 'object',
        properties: {
          rawName: {
            type: 'string',
            description: 'Nama barang sesuai tulisan di nota (dibersihkan agar rapi).',
          },
          qty: {
            type: 'number',
            description: 'Jumlah barang yang dibeli (default 1 jika tidak tertulis).',
          },
          unit: {
            type: 'string',
            description: 'Satuan pada nota seperti kg, gr, L, ml, pcs, pack, dus, botol, tray, ikat.',
          },
          totalPrice: {
            type: 'number',
            description: 'Total harga baris barang tersebut dalam rupiah (bukan harga satuan kecuali qty=1).',
          },
          matchedIngredientId: {
            type: 'string',
            description:
              'ID bahan baku dari daftar referensi yang paling cocok jika memang sama/setara, atau string kosong jika tidak ada yang cocok.',
          },
        },
        required: ['rawName', 'qty', 'unit', 'totalPrice', 'matchedIngredientId'],
      },
    },
  },
  required: [
    'docType',
    'invoiceNumber',
    'date',
    'vendor',
    'suggestedCategory',
    'summaryNote',
    'extraFee',
    'discount',
    'total',
    'items',
  ],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    const key = process.env.GEMINI_API_KEY?.trim();
    res.json({
      ok: true,
      geminiConfigured: Boolean(key && key !== 'MY_GEMINI_API_KEY'),
    });
  });

  app.post('/api/invoice/scan', async (req, res) => {
    try {
      const body = req.body as {
        imageDataUrl?: unknown;
        ingredients?: unknown;
        preferredMode?: unknown;
      };

      if (typeof body?.imageDataUrl !== 'string' || !body.imageDataUrl.trim()) {
        res.status(400).json({ error: 'Foto faktur wajib dikirim.' });
        return;
      }

      const parsedImg = parseDataUrl(body.imageDataUrl);
      if (!parsedImg) {
        res.status(400).json({
          error: 'Format gambar tidak didukung. Gunakan JPG, PNG, WebP, atau HEIC.',
        });
        return;
      }

      if (parsedImg.base64.length > MAX_IMAGE_BASE64_CHARS) {
        res.status(413).json({
          error: 'Ukuran foto terlalu besar. Coba kompres atau pilih foto yang lebih kecil.',
        });
        return;
      }

      const rawIngredients = Array.isArray(body.ingredients) ? body.ingredients : [];
      const ingredientRefs: IngredientRef[] = rawIngredients
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, 150)
        .map((item) => ({
          id: typeof item.id === 'string' ? item.id.slice(0, 64) : '',
          name: typeof item.name === 'string' ? item.name.slice(0, 100) : '',
          unit: typeof item.unit === 'string' ? item.unit.slice(0, 24) : '',
        }))
        .filter((item) => item.id && item.name);

      const preferredMode =
        body.preferredMode === 'purchase' || body.preferredMode === 'expense'
          ? body.preferredMode
          : 'auto';

      const ingredientListText =
        ingredientRefs.length > 0
          ? ingredientRefs
              .map((ing) => `- ID: "${ing.id}" | Nama: "${ing.name}" | Satuan stok: "${ing.unit}"`)
              .join('\n')
          : '(Belum ada daftar bahan baku)';

      const systemInstruction = [
        'Anda adalah asisten pembukuan ERP bakery Indonesia yang sangat teliti membaca foto nota, faktur, struk belanja, atau bukti transfer pengeluaran.',
        'Aturan penting:',
        '1. Baca semua angka dalam Rupiah dengan akurat. Titik pada format Indonesia (mis. 45.000 atau Rp120.500) adalah pemisah ribuan, bukan desimal.',
        '2. Untuk setiap baris barang, masukkan totalPrice sebagai TOTAL harga baris tersebut (qty × harga satuan), bukan harga per 1 pcs kecuali qty = 1.',
        '3. Jangan mengarang barang atau nominal yang tidak ada di foto. Jika tidak terbaca jelas, berikan angka 0 atau string kosong.',
        '4. Jika ada baris ongkir/biaya layanan/PPN/admin/kantong plastik, masukkan ke extraFee (bukan ke items) kecuali hanya ada 1 baris.',
        '5. Cocokkan setiap item dengan daftar bahan baku referensi di bawah menggunakan matchedIngredientId hanya jika memang bahan yang sama/setara.',
        '6. Jika tanggal pada nota memakai format DD/MM/YY atau DD-MM-YYYY atau "20 Des 2026", konversikan ke YYYY-MM-DD.',
        '7. Jika ini jelas merupakan nota pembelian bahan baku kue/roti/kemasan produk, isi docType = "purchase". Jika ini pengeluaran non-stok (listrik, air, gas, bensin, parkir, ojol, perbaikan, dsb.), isi docType = "expense".',
      ].join('\n');

      const promptText = [
        `Mode awal dari pengguna: ${preferredMode === 'auto' ? 'Otomatis deteksi' : preferredMode === 'purchase' ? 'Cenderung pembelian bahan baku' : 'Cenderung pengeluaran operasional'}.`,
        'Daftar bahan baku referensi di gudang:',
        ingredientListText,
        '',
        'Ekstrak seluruh informasi faktur/nota/struk dari foto ini sesuai skema JSON.',
      ].join('\n');

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: [
          {
            type: 'image',
            mime_type: parsedImg.mimeType,
            data: parsedImg.base64,
          },
          {
            type: 'text',
            text: promptText,
          },
        ],
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: INVOICE_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Model tidak mengembalikan hasil bacaan. Pastikan foto cukup jelas dan tidak buram.',
        });
        return;
      }

      let parsedJson: Record<string, unknown>;
      try {
        parsedJson = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        res.status(502).json({
          error: 'Hasil pembacaan faktur tidak valid. Coba foto ulang dengan pencahayaan lebih jelas.',
        });
        return;
      }

      res.json({ ok: true, data: parsedJson });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Catch unknown API routes before SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      app.get('*', (_req, res) => {
        res.status(500).send('Build folder (dist) tidak ditemukan. Jalankan npm run build terlebih dahulu.');
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`Kin & Krust ERP server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
