# Onyxa

Scan-first purchasing and expense tracker for Indonesian small businesses (UMKM).

Staff photograph a supplier receipt. The app uploads the image to Cloudinary,
uses Gemini to extract a draft with catalog matching, and opens it in an editable
review flow. Manual transaction entry is also available from `/transaksi` (`Tambah transaksi`).

## Task Distribution

| Team Member | Module | Responsibilities |
| --- | --- | --- |
| Felix | Inventory Intelligence | Track inventory movement and flag dead stock. |
| Clarice | Invoice Processing | Scan invoices and automatically categorize them. |
| Eileen | Procurement Pricing | Track changes in supplier prices over time. |

## Features
- **Receipt scanner (`invoice-processing`)**: Cloudinary photo upload + live camera (`LiveCameraModal`), Gemini AI extraction (`gemini-3.5-flash` with active catalog matching and `gemini-3.8-flash` fallback), editable review (`SupplierPicker`, `CatalogItemPicker`, `CategoryPicker` for `Item.category`, inline `current_stock_before`), manual entry from `/transaksi` (`/scan/review?mode=manual`), and full transaction edit/delete & payment tracking on `/transaksi/[id]`.
- **Price change alerts (`procurement-pricing`)**: Normalizes purchase unit prices to each item's `baseUnit` (`KG`, `LITER`, `PCS`), compares each purchase against the immediately preceding purchase (`CRITICAL` / `WARNING` / `PRICE_DROP` / `NORMAL`), compares suppliers per item, and plots purchase price trends on `/barang/[id]`.
- **Inventory intelligence & Stock Opname (`inventory-intelligence`)**: Unified 30-day Segment-Chain speedflow with store-wide FSN classification (`Cepat`, `Normal`, `Lambat`, `Stok mati`, `Stok habis`, `Perlu hitung`, `Barang baru`), configurable slow-moving day threshold (`slowMovingDohDays`, default 14 days) per business in `/pengaturan`, Stock Opname audit reconciliation & 24-hour cooldown (`/barang/[id]`), and interactive Harian / Mingguan / Bulanan moving-speed line chart. Run `pnpm test:inventory`.
- **Business finance & reporting (`business-finance`)**: `/beranda` BI dashboard (date period filter, cash/QRIS summary cards, cash-flow chart, income & item-category composition charts, movement ranking), `/pemasukan` daily cash/QRIS settlements, and Excel (`.xlsx`), PDF (`.pdf`), and SMTP email report export.

## Tech stack
Next.js, TypeScript, Tailwind CSS, shadcn/ui, Prisma, PostgreSQL, Supabase (Auth & PostgREST),
Cloudinary, Google Gen AI SDK, Recharts, ExcelJS, jsPDF, Nodemailer

### Progress:
| Modul / Fitur Utama | Status |
| :--- | :---: |
| **1. Authentication & Session (`auth`)** | 100% |
| **2. Business, Onboarding & Team Invitations (`business-management`)** | 100% |
| **3. Receipt Upload, OCR & Transaction Management (`invoice-processing`)** | 100% |
| **4. Segment-Chain Speedflow, FSN & Stock Opname (`inventory-intelligence`)** | 100% |
| **5. Procurement Pricing & Supplier Comparison (`procurement-pricing`)** | 100% |
| **6. Business Finance Dashboard, Settlements & Report Export (`business-finance`)** | 100% |

---

### Summary of Updates

1. **Integrasi Autentikasi & Database Cloud Supabase ([`src/lib/prisma.ts`](src/lib/prisma.ts), [`src/features/auth/ui/session.ts`](src/features/auth/ui/session.ts))**
   - Autentikasi menggunakan Supabase Auth (`/daftar`, `/masuk`, `/auth/callback`) dan sinkronisasi profil pengguna ke database.
   - Menghubungkan query aplikasi ke Supabase (`SUPABASE_URL` + `SUPABASE_SECRET_KEY`) lewat REST API PostgREST, serta menggunakan `DATABASE_URL` untuk migrasi Prisma dan transaksi PostgreSQL atomik (simpan nota, stock opname, dan manajemen usaha).

2. **Integrasi Cloudinary, Live Camera, Gemini AI OCR & Manajemen Transaksi (`/scan`, `/scan/review`, `/transaksi`)**
   - Menggunakan **`gemini-3.5-flash`** sebagai model utama (dengan fallback ke `gemini-3.8-flash` & timeout 25 detik) di [`gemini.ts`](src/features/invoice-processing/repository/gemini.ts) yang turut menerima katalog aktif item & alias bisnis agar `matched_item` terisi otomatis.
   - Menambahkan **Live Camera Viewfinder (`LiveCameraModal`)** di [`receipt-scanner.tsx`](src/features/invoice-processing/ui/receipt-scanner.tsx) pada tombol *"Ambil foto"* serta badge jumlah draf aktif pada tombol *"Scan nota"* di `/transaksi`.
   - Mempercepat scan lewat **parallel upload Cloudinary + Gemini OCR** (`uploadAndScanReceiptAction` di [`actions.ts`](src/features/invoice-processing/ui/actions.ts)) dan resize gambar di [`use-scan-receipt.ts`](src/features/invoice-processing/ui/use-scan-receipt.ts).
   - Menambahkan perhitungan otomatis **`Harga satuan = Jumlah harga / Jumlah`**, biaya tambahan nota (pajak, ongkos kirim, biaya layanan), nomor nota, catatan, jatuh tempo, `SupplierPicker`, `CatalogItemPicker`, dan `CategoryPicker` (menyimpan kategori ke `Item.category`) di [`receipt-review-form.tsx`](src/features/invoice-processing/ui/receipt-review-form.tsx) serta edit/hapus/status bayar nota di [`transaction-detail-controls.tsx`](src/features/invoice-processing/ui/transaction-detail-controls.tsx).

3. **Modul Procurement Pricing / Supplier Price Fluctuation ([`src/features/procurement-pricing/`](src/features/procurement-pricing/core/ppv-rules.ts))**
   - **Core Engine ([`ppv-rules.ts`](src/features/procurement-pricing/core/ppv-rules.ts) & [`ppv-rules.test.ts`](src/features/procurement-pricing/core/ppv-rules.test.ts))**: Normalisasi harga satuan ke `baseUnit` (`KG`, `LITER`, `PCS`), perhitungan persentase perubahan harga dengan membandingkan setiap pembelian terhadap **harga pembelian sebelumnya** (`previousUnitPrice`), klasifikasi status (`CRITICAL`, `WARNING`, `PRICE_DROP`, `NORMAL`), serta perbandingan harga antar-pemasok.
   - **UI**: Badge & kartu ringkasan di [`/barang`](src/app/%28authenticated%29/barang/page.tsx) (menampilkan `-` bila data kurang dari 2 pembelian), serta grafik tren harga Recharts ([`PriceTrendChart`](src/features/procurement-pricing/ui/price-trend-chart.tsx)), tabel riwayat pembelian, dan perbandingan harga pemasok di [`/barang/[id]`](src/app/%28authenticated%29/barang/%5Bid%5D/page.tsx).

4. **Modul Inventory Intelligence, Segment-Chain Speedflow & Stock Opname ([`src/features/inventory-intelligence/`](src/features/inventory-intelligence/core/speedflow-rules.ts))**
   - **Segment-Chain & FSN Engine ([`speedflow-rules.ts`](src/features/inventory-intelligence/core/speedflow-rules.ts))**: Replay kronologis `RESTOCK` & `UPDATE_STOCK` (termasuk input sisa stok inline saat review nota), batas aman `days > 0` agar restock di hari yang sama tanpa interval multi-hari tidak falsely ditandai `DEAD_STOCK`, serta klasifikasi FSN (`FAST_MOVING`, `NORMAL`, `SLOW_MOVING`, `DEAD_STOCK`, `OUT_OF_STOCK`, `NEEDS_COUNT`, `NEW_ITEM`).
   - **Stock Opname & Pengaturan Ambang Batas**: Rekonsiliasi opname antar-anchor (keluar aktual & HPP aktual) dengan cooldown 24 jam di `/barang/[id]`, ambang batas stok lambat `slowMovingDohDays` (default `14` hari) yang dapat diatur per usaha di `/pengaturan`, dan line chart kecepatan jual ([`MovingSpeedChart`](src/features/inventory-intelligence/ui/moving-speed-chart.tsx)) dengan filter `Harian`, `Mingguan`, dan `Bulanan`.

5. **Modul Business Finance & Ekspor Laporan ([`src/features/business-finance/`](src/features/business-finance/services/finance-service.ts))**
   - **Dashboard ([`/beranda`](src/app/%28authenticated%29/beranda/page.tsx))**: Ringkasan pemasukan & pengeluaran, filter rentang tanggal (`DashboardPeriodFilter`), grafik arus kas ([`CashFlowChart`](src/features/business-finance/ui/daily-chart.tsx)), komposisi pemasukan & pengeluaran per kategori barang (`Item.category`), serta peringkat pergerakan barang ([`SpeedflowMovementRanking`](src/features/inventory-intelligence/ui/speedflow-movement-ranking.tsx)).
   - **Setoran & Ekspor Laporan**: Pencatatan setoran kas/QRIS di [`/pemasukan`](src/app/%28authenticated%29/pemasukan/page.tsx) serta ekspor laporan Excel (`.xlsx`), PDF (`.pdf`), dan kirim laporan via email SMTP ([`ReportExportControls`](src/features/business-finance/ui/report-export-controls.tsx)).

---

### Done
- [x] Autentikasi akun via Supabase Auth (Daftar, Masuk, Keluar) & proteksi halaman berbasis peran (`OWNER` / `STAFF`).
- [x] Pembuatan usaha (Onboarding), pemilihan usaha aktif, foto profil usaha, pengaturan ambang batas harga & stok lambat (`slowMovingDohDays`), dan undangan anggota tim (Inbox & email).
- [x] Upload foto nota ke Cloudinary, live camera viewfinder (*Ambil foto*), ekstraksi Gemini AI (`gemini-3.5-flash` + pencocokan katalog aktif & fallback `gemini-3.8-flash`), serta input manual melalui `/transaksi` (`Tambah transaksi`).
- [x] Review & simpan nota belanja (Supplier picker, Item picker, Category picker ke `Item.category`, sisa stok inline, diskon/pajak/ongkir/biaya layanan, konversi satuan dasar).
- [x] Halaman `/transaksi` & `/transaksi/[id]` untuk melihat riwayat nota, status bayar (lunas / belum dibayar), serta mengedit atau menghapus nota.
- [x] Segment-Chain speedflow 30 hari, klasifikasi FSN, Stock Opname (audit keluar aktual & HPP), dan line chart kecepatan jual (`Harian` / `Mingguan` / `Bulanan`) di `/barang` dan `/barang/[id]`.
- [x] Analisis perubahan harga beli dibanding pembelian sebelumnya (`CRITICAL` / `WARNING` / `PRICE_DROP` / `NORMAL`), grafik tren harga (`PriceTrendChart`), dan perbandingan pemasok di `/barang` dan `/barang/[id]`.
- [x] Dashboard `/beranda` (arus kas, pengeluaran per kategori barang, peringkat kecepatan barang), halaman `/pemasukan`, serta ekspor laporan Excel (`.xlsx`), PDF (`.pdf`), dan email SMTP.
