# BakeFlow Artisan Bakery — ERP, Pre-Order & POS

Aplikasi **ERP Bakery, Kasir (POS), Pre-Order (PO), Produksi & Resep (BOM), Pembelian Bahan Baku per Nota, Arus Kas, dan Manajemen Aset** berbasis React + TypeScript + Tailwind CSS, lengkap dengan integrasi cloud gratis ke **Google Sheets** melalui **Google Apps Script**.

## Fitur Utama

- **Dashboard Operasional**: Ringkasan Uang Masuk, Uang Keluar, Saldo Kas Bersih, Piutang PO Aktif, Mutasi Kas Terbaru, Peringatan Bahan Menipis, dan Total Nilai Aset.
- **Kasir (POS)**: Katalog produk berbasis foto, filter kategori (`Roti`, `Pastry`, `Kue`, `Minuman`), keranjang belanja, diskon, metode pembayaran (`Tunai`, `QRIS`, `Transfer`), kalkulasi kembalian, dan cetak struk thermal 80mm.
- **Pre-Order (PO) & Pelunasan**: Pencatatan pesanan terjadwal, DP awal, status pengerjaan (`Menunggu`, `Diproses`, `Siap Diambil`, `Selesai`, `Dibatalkan`), nota PO, serta pelunasan/cicilan terintegrasi ke Arus Kas.
- **Produksi & BOM (Bill of Materials)**: Tautkan batch produksi ke PO aktif atau stok etalase, hitung estimasi HPP otomatis, potong stok bahan baku, tambah stok produk jadi, dan dukungan rollback batch.
- **Bahan Baku & Nota Pembelian**: Input nota pembelian multi-item sesuai harga aktual supplier, ongkos kirim, pembaruan harga satuan otomatis, dan pencatatan arus kas keluar.
- **Arus Kas & Aset Inventaris**: Mutasi uang masuk/keluar, pelacakan kondisi peralatan bakery (`Baik`, `Perlu Perawatan`, `Rusak`), serta export laporan ke CSV.
- **Sinkronisasi Google Sheets**: Backend serverless gratis menggunakan `gas/Code.gs` dengan dukungan *Push*, *Pull*, dan *Auto-Sync*.
- **Mode Tampilan Desktop & Mobile**: Switch cepat antara layout Desktop dan simulasi layar Handphone (`430px`) serta navigasi bawah ramah sentuhan.

## Menjalankan Secara Lokal

Pastikan Anda sudah menginstal **Node.js 20+** dan **npm**.

```bash
# 1. Install dependencies
npm install

# 2. Jalankan mode development (http://localhost:3000)
npm run dev

# 3. Jalankan typecheck & unit test
npm run lint
npm test

# 4. Build versi produksi ke folder dist/
npm run build
```

## Publikasi ke GitHub Pages

Repositori ini sudah dilengkapi workflow otomatis di `.github/workflows/deploy.yml` dan konfigurasi `base: './'` pada `vite.config.ts`.

1. Push seluruh kode ke branch `main` (atau `master`) di repositori GitHub Anda (untuk akun GitHub Free, pastikan repositori bersifat **Public**).
2. Buka **Settings → Pages** pada repositori GitHub Anda dan pastikan **Build and deployment → Source** diatur ke **GitHub Actions** (workflow juga mencoba mengaktifkannya secara otomatis).
3. Setiap push ke `main`/`master` akan otomatis menjalankan `npm run lint`, `npm test`, `npm run build`, lalu menerbitkan folder `dist/` ke GitHub Pages.

Anda juga bisa langsung men-deploy hasil `npm run build` (`dist/`) ke **Vercel**, **Netlify**, atau **Cloudflare Pages** tanpa konfigurasi tambahan.

## Menghubungkan ke Google Sheets (Opsional)

1. Buat spreadsheet baru di Google Sheets.
2. Buka **Extensions → Apps Script**.
3. Salin seluruh isi file [`gas/Code.gs`](./gas/Code.gs) ke editor Apps Script, lalu simpan.
4. Klik **Deploy → New deployment**, pilih **Web app**, atur:
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**
5. Salin URL Web App (`https://script.google.com/macros/s/.../exec`), lalu tempelkan di menu **Apps Script & Sheets** di dalam aplikasi BakeFlow dan klik **Push ke Sheets** dari perangkat utama.

### Sinkronisasi Antar Perangkat (Laptop & HP)

Karena pengaturan URL disimpan di browser masing-masing perangkat, pilih salah satu cara berikut agar HP otomatis terhubung ke backend Google Sheets yang sama:

- **Cara Cepat (Link Sync)**: Di menu **Apps Script & Sheets**, klik **Salin Link Sync HP**, lalu kirim dan buka link tersebut di browser HP Anda.
- **Cara Permanen (GitHub Variable)**: Di repositori GitHub Anda, buka **Settings → Secrets and variables → Actions → Variables**, tambahkan variable bernama `VITE_GAS_URL` berisi URL Web App Apps Script Anda, lalu deploy ulang. Semua perangkat yang membuka link GitHub Pages akan otomatis terhubung dan menarik data terbaru.

## Struktur Proyek

```text
├── .github/workflows/deploy.yml   # CI/CD otomatis ke GitHub Pages
├── gas/Code.gs                    # Kode backend Google Apps Script
├── public/                        # Aset statis publik
├── src/
│   ├── assets/images/             # Aset gambar produk & logo bakery
│   ├── components/                # Komponen UI modular (views & modals)
│   ├── data/                      # Data demo default & konstanta Apps Script
│   ├── types/                     # Definisi tipe TypeScript ERP
│   ├── utils/                     # Logika bisnis murni, formatter, & unit tests
│   ├── App.tsx                    # State container & router tab utama
│   └── main.tsx                   # Entry point React
├── index.html
├── package.json
└── vite.config.ts
```

## Lisensi

Dirilis di bawah lisensi [MIT](./LICENSE).
