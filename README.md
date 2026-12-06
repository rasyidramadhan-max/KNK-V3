# Kin & Krust App — ERP, Pre-Order & POS

Aplikasi **ERP Bakery, Kasir (POS), Pre-Order (PO), Produksi & Resep (BOM), Pembelian Bahan Baku per Nota, Arus Kas, dan Manajemen Aset** berbasis React + TypeScript + Tailwind CSS. Antarmuka HTML/PWA di-host statis di **GitHub Pages**, dengan penyimpanan cloud **Google Sheets via Google Apps Script (`gas/Code.gs`)** dan cache lokal offline-first.

## Fitur Utama

- **Dashboard Operasional**: Ringkasan Uang Masuk, Uang Keluar, Laba Rugi Operasional (terpisah dari mutasi Dividen), Saldo Kas Bersih, Piutang PO Aktif, Peringatan Bahan Menipis, dan Total Nilai Aset.
- **Kasir (POS)**: Katalog produk berbasis foto, filter kategori, keranjang belanja, diskon, ongkir, metode pembayaran (`Tunai`, `QRIS`, `Transfer`), kalkulasi kembalian, dan cetak struk 58mm / 80mm / A4 lengkap dengan QRIS dinamis.
- **Pre-Order (PO) & Pelunasan**: Composer Pre-Order bergaya kasir, edit PO, ongkir, DP awal, status pengerjaan (`Menunggu`, `Diproses`, `Siap Diambil`, `Selesai`, `Dibatalkan`), faktur PO, serta pelunasan/cicilan.
- **Produksi & BOM (Bill of Materials)**: Tautkan batch produksi ke satu atau beberapa PO aktif, hitung estimasi HPP otomatis, potong stok bahan baku, tambah stok produk jadi, dan dukungan rollback batch.
- **Bahan Baku & Nota Pembelian**: Input nota pembelian multi-item sesuai harga aktual supplier, ongkos kirim, pembaruan harga satuan otomatis, dan pencatatan arus kas keluar.
- **Arus Kas & Aset Inventaris**: Mutasi uang masuk/keluar, pelacakan kondisi peralatan bakery, serta export laporan ke CSV.
- **Database Cloud Google Sheets (Apps Script)**: Sinkronisasi 2 arah (`GET` & `POST`) antara HTML GitHub Pages dan 9 tab tabel Google Spreadsheet (`gas/Code.gs`), termasuk auto-sync setiap transaksi berubah, tombol Tarik/Kirim manual, serta **Link Cloud (`?gas=...`)** untuk berbagi koneksi antar perangkat.
- **Backup & Pulihkan Data (JSON)**: Cadangan data lengkap dalam format `.json` serta penyimpanan lokal browser (offline-ready).
- **PWA Installable**: Dapat diinstal langsung di Android/iPhone Chrome/Safari dari URL GitHub Pages.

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

## Publikasi HTML ke GitHub Pages + Database Google Sheets

Repositori ini sudah dilengkapi workflow otomatis di `.github/workflows/deploy.yml` dan konfigurasi `base: './'` pada `vite.config.ts`.

### 1. Deploy HTML ke GitHub Pages
1. Push seluruh kode ke branch `main` (atau `master`) di repositori GitHub Anda (untuk akun GitHub Free, pastikan repositori bersifat **Public**).
2. Buka **Settings → Pages** pada repositori GitHub Anda dan pastikan **Build and deployment → Source** diatur ke **GitHub Actions**.
3. *(Opsional)* Jika ingin URL Google Apps Script langsung tertanam otomatis di hasil build tanpa perlu input ulang di browser baru, tambahkan Repository Variable bernama `VITE_GAS_URL` pada **Settings → Secrets and variables → Actions → Variables**.
4. Setiap push ke `main`/`master` akan otomatis menjalankan `npm run lint`, `npm test`, `npm run build`, lalu menerbitkan folder `dist/` ke GitHub Pages.

### 2. Siapkan Google Sheets + Apps Script (`gas/Code.gs`)
1. Buat **Google Spreadsheet** baru di Google Drive Anda.
2. Buka **Extensions → Apps Script**, salin seluruh isi file `gas/Code.gs` (juga tersedia untuk disalin langsung di menu **Google Sheets** dalam aplikasi), lalu simpan.
3. Klik **Deploy → New deployment** → pilih **Web app** → Execute as: **Me** → Who has access: **Anyone** → klik **Deploy**.
4. Salin **Web app URL** (`https://script.google.com/macros/s/.../exec`), buka menu **Google Sheets** pada aplikasi GitHub Pages Anda, tempel URL tersebut, lalu klik **Simpan URL & Tarik Data**.
5. Anda dapat menyalin **Link Cloud** (`https://<user>.github.io/<repo>/?gas=...`) untuk membuka aplikasi di Chrome HP lain dengan Google Sheets yang sudah otomatis terhubung.

## Struktur Proyek

```text
├── .github/workflows/deploy.yml   # CI/CD otomatis ke GitHub Pages
├── gas/Code.gs                    # Backend Google Apps Script (9 sheet tables)
├── public/                        # Aset statis & ikon PWA
├── src/
│   ├── assets/images/             # Aset gambar produk
│   ├── components/                # Komponen UI modular (views & modals)
│   ├── data/                      # Data demo default & salinan Code.gs
│   ├── types/                     # Definisi tipe TypeScript ERP
│   ├── utils/                     # Logika bisnis, cloud sync, formatter & unit tests
│   ├── App.tsx                    # State container & navigasi utama
│   └── main.tsx                   # Entry point React & registrasi PWA
├── index.html
├── package.json
└── vite.config.ts
```

## Lisensi

Dirilis di bawah lisensi [MIT](./LICENSE).
