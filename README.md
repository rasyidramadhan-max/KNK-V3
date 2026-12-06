# Kin & Krust App — ERP, Pre-Order & POS

Aplikasi **ERP Bakery, Kasir (POS), Pre-Order (PO), Produksi & Resep (BOM), Pembelian Bahan Baku per Nota, Arus Kas, dan Manajemen Aset** berbasis React + TypeScript + Tailwind CSS, dirancang offline-first (PWA) untuk di-hosting langsung di **GitHub Pages**.

## Fitur Utama

- **Dashboard Operasional**: Ringkasan Uang Masuk, Uang Keluar, Laba Rugi Operasional (terpisah dari mutasi Dividen), Saldo Kas Bersih, Piutang PO Aktif, Peringatan Bahan Menipis, dan Total Nilai Aset.
- **Kasir (POS)**: Katalog produk berbasis foto, filter kategori, keranjang belanja, diskon, ongkir, metode pembayaran (`Tunai`, `QRIS`, `Transfer`), kalkulasi kembalian, dan cetak struk 58mm / 80mm / A4 lengkap dengan QRIS dinamis.
- **Pre-Order (PO) & Pelunasan**: Composer Pre-Order bergaya kasir, edit PO, ongkir, DP awal, status pengerjaan (`Menunggu`, `Diproses`, `Siap Diambil`, `Selesai`, `Dibatalkan`), faktur PO, serta pelunasan/cicilan.
- **Produksi & BOM (Bill of Materials)**: Tautkan batch produksi ke satu atau beberapa PO aktif, hitung estimasi HPP otomatis, potong stok bahan baku, tambah stok produk jadi, dan dukungan rollback batch.
- **Bahan Baku & Nota Pembelian**: Input nota pembelian multi-item sesuai harga aktual supplier, ongkos kirim, pembaruan harga satuan otomatis, dan pencatatan arus kas keluar.
- **Arus Kas & Aset Inventaris**: Mutasi uang masuk/keluar, pelacakan kondisi peralatan bakery, serta export laporan ke CSV.
- **Backup & Pulihkan Data (JSON)**: Seluruh data aplikasi, logo, dan pengaturan struk/QRIS tersimpan lokal di browser (offline-ready) dan dapat diekspor atau dipulihkan via file `.json` untuk cadangan maupun pindah perangkat.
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

## Publikasi ke GitHub Pages

Repositori ini sudah dilengkapi workflow otomatis di `.github/workflows/deploy.yml` dan konfigurasi `base: './'` pada `vite.config.ts`.

1. Push seluruh kode ke branch `main` (atau `master`) di repositori GitHub Anda (untuk akun GitHub Free, pastikan repositori bersifat **Public**).
2. Buka **Settings → Pages** pada repositori GitHub Anda dan pastikan **Build and deployment → Source** diatur ke **GitHub Actions**.
3. Setiap push ke `main`/`master` akan otomatis menjalankan `npm run lint`, `npm test`, `npm run build`, lalu menerbitkan folder `dist/` ke GitHub Pages.

## Struktur Proyek

```text
├── .github/workflows/deploy.yml   # CI/CD otomatis ke GitHub Pages
├── public/                        # Aset statis & ikon PWA
├── src/
│   ├── assets/images/             # Aset gambar produk
│   ├── components/                # Komponen UI modular (views & modals)
│   ├── data/                      # Data demo default & aset bawaan
│   ├── types/                     # Definisi tipe TypeScript ERP
│   ├── utils/                     # Logika bisnis murni, formatter, printer & unit tests
│   ├── App.tsx                    # State container & navigasi utama
│   └── main.tsx                   # Entry point React & registrasi PWA
├── index.html
├── package.json
└── vite.config.ts
```

## Lisensi

Dirilis di bawah lisensi [MIT](./LICENSE).
