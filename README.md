# Endog — Pencatatan Produksi Telur Ayam

Aplikasi pencatatan produksi telur ayam: **backend FastAPI** + **aplikasi Android
(Flutter)** + **web dashboard manajemen (React)**.

## Fitur

- **Produksi Telur**: total harian + **rincian per ekor ayam** (ID ayam, jumlah butir;
  baris rincian baru di Android otomatis terisi Butir = 1)
- **Register Ayam**: identitas per ekor (kode unik, nama, jenis, status) + **foto profil**
- **Riwayat Kesehatan Ayam (event)**: catatan per kejadian **sakit, pengobatan, pulih, mati** —
  tertaut ke ayam register (snapshot kode/nama) atau label kandang/umum; **bisa memilih beberapa
  ayam register sekaligus saat mencatat baru** (satu catatan per ayam, status masing-masing ikut
  disesuaikan); daftar selalu disusun
  dari **data terakhir** (terbaru di atas), filter ayam/event/tanggal, gejala/tindakan/catatan.
  Event `sakit`/`pulih`/`mati` terbaru untuk seekor ayam otomatis menyesuaikan status ayam di
  Register (sakit/aktif/mati). Tersedia di web (Data Ayam → tab **🩺 Kesehatan**), Android
  (Data → **Riwayat Kesehatan Ayam**, filter ayam/event/tanggal, offline queue), penanda
  titik merah hari ayam sakit/mati di grafik Tren harian Statistik (web) maupun grafik
  Produksi Telur, serta kartu **Kesehatan Ayam (7 Hari Terakhir)** di Statistik Android
- **Produktivitas Ayam**: telur/ekor/hari, laying rate %, peringkat teratas/terbawah
- **Pemberian Pakan (Feeding)**: catat pakan yang diberikan + **stok sisa per jenis pakan** (dibatasi stok, tidak bisa over)
- **Biaya**: pakan (otomatis tercatat saat beli, lengkap dengan kg & harga/kg), obat-obatan,
  operasional (subkategori: Perbaikan kandang, Perawatan kandang, Pembuatan kandang baru,
  **Pembelian ayam (DOC/pullet)**, **Pembelian kandang & peralatan**), lain-lain —
  **setiap transaksi bisa dilampiri gambar bukti belanja** (JPG/PNG/WebP ≤5 MB; unggah di
  form Tambah/Ubah, tombol **🧾 Lihat bukti belanja** membuka pop-up gambar)
- **Penjualan Telur**: per butir / per kg, total dihitung server
- **Cetak Struk Bluetooth**: struk 58mm ke printer thermal (atur di Pengaturan → Printer)
- **Keuangan (neraca)**: pemasukan vs pengeluaran, saldo, grafik arus kas, filter periode,
  rincian per kategori, kartu **Gap keuangan: modal vs penjualan telur** (khusus admin &
  investor: biaya dianggap bersumber dari modal, penjualan telur = pemasukan murni; tampil
  sisa modal, rasio penjualan terhadap modal, dan gap balik modal), kartu **Prediksi Titik
  Balik Modal (payback)** (khusus admin & investor: regresi linear OLS + simulasi kumulatif
  atas histori penjualan/pengeluaran bulanan, pembanding rata-rata, proyeksi per bulan),
  kartu Pemodalan (khusus admin & investor), arus terakhir
- **Laporan Bulanan (PDF A4)**: menu **📄 Laporan** (khusus admin & investor) — ringkasan
  2 halaman A4 yang diekspor dari HTML lewat dialog cetak browser (*Save as PDF*, nama file
  `Laporan-Bulanan-Endog-YYYY-MM.pdf`). Halaman 1: KPI, rincian pemasukan/pengeluaran, saldo,
  grafik arus kas mingguan & produksi telur harian, tabel ringkasan mingguan. Halaman 2:
  produksi & populasi ayam, pakan, penjualan telur, pemodalan per pemodal, jumlah aktivitas
  tercatat, catatan. Populasi ayam bersumber dari **register ayam** (aktif + sakit, posisi saat
  dicetak), dengan rincian bulanan dari catatan populasi bila ada. Halaman 2 juga memuat
  **prediksi titik balik modal** (regresi linear OLS + simulasi kumulatif dari seluruh data:
  gap modal, estimasi bulan/hari, pembanding rata-rata, proyeksi penjualan/pengeluaran/
  operasional). Pilih bulan laporan (default bulan lalu).
- **Transaksi Kas**: pemasukan lain (ayam afkir, setoran modal, lain-lain) & pengeluaran lain
- **Pemodalan**: catatan modal — siapa pemodal, jumlah modal disetor, kapan disetor,
  catatan opsional, dan **bukti transfer (gambar)**. **Menu hanya tampil untuk admin &
  investor** (disembunyikan dari pegawai di web & Android; kartu Pemodalan di Keuangan
  juga tidak tampil untuk pegawai). **Hanya admin** yang boleh mencatat/mengubah/menghapus;
  investor hanya membaca. Setiap setoran **otomatis tercatat
  sebagai kas masuk kategori “Setoran modal”** (ubah/hapus di Pemodalan ikut menyinkronkan
  kas; jika kas dihapus manual dari menu Kas, catatan modal tetap ada dengan penanda
  “kas terpisah”). Tersedia total, jumlah setoran, jumlah pemodal, dan **rekap per pemodal**
  dengan filter tanggal; tombol **🧾 Lihat bukti setor** membuka pop-up bukti transfer.
- **Statistik**: grafik produksi, ayam, biaya, pendapatan; **Tren harian** (web) menampilkan
  semua tanggal dalam rentang (hari tanpa catatan produksi = 0, terlihat di grafik & tooltip)
  dan menandai hari dengan event ayam sakit/mati; Android menandai hal yang sama di grafik
  Produksi Telur + kartu **Kesehatan Ayam (7 Hari Terakhir)**
- **Bantuan** (web): panduan tiap menu + matriks hak akses; **log aktivitas** otomatis
  untuk semua aksi tulis (admin melihat di Manajemen → Log Aktivitas)
- **3 Role**: admin (semua + kelola user), pegawai (input & lihat miliknya sendiri),
  investor (lihat semua, read-only)
- **Mode Offline (Android)**: catat tanpa internet → antrean lokal → terkirim otomatis saat online
- **Profil & ganti password** langsung dari aplikasi/web
- **Notifikasi harian** (Android), pilihan 3 warna tema

## Perhitungan Keuangan

Rumus baku (dipakai web, Android, dan endpoint ringkasan perusahaan):

- **Pemasukan** = penjualan telur + seluruh kas masuk (termasuk “Setoran modal”)
- **Pengeluaran** = **semua Biaya** (termasuk pembelian ayam/kandang di kategori operasional)
  + seluruh kas keluar
- **Saldo** = pemasukan − pengeluaran

Catatan:
- Setoran modal di menu **Pemodalan** hanya menambah uang masuk. **Belanja** pembelian
  ayam/kandang/peralatan dicatat di menu **Biaya** (kategori operasional) agar saldo akurat —
  jangan input dua kali di Kas.
- Pemberian pakan hanya mengatur stok dan tidak memengaruhi kas.
- Untuk role **pegawai**, halaman Kas/Keuangan hanya menampilkan catatan miliknya sendiri
  (banner “Menampilkan catatan milik Anda saja…”). Posisi kas perusahaan tetap bisa
  dilihat lewat kartu **“Saldo kas perusahaan”** (read-only: total masuk, total keluar,
  saldo — tanpa rincian transaksi) dari `GET /api/cash-transactions/company-summary`.

## Struktur Project

```
.
├── backend/                 # FastAPI + PostgreSQL 15 (Docker)
│   ├── app/
│   │   ├── routers/        # auth, user_management, egg_production (+rincian),
│   │   │                   # chickens (+foto), chicken_management,
│   │   │                   # feedings (+stok), feed_records (pensiun),
│   │   │                   # cost_records (+bukti belanja), egg_sales,
│   │   │                   # cash_transactions (+company-summary),
│   │   │                   # capital_injections (+bukti transfer, summary),
│   │   │                   # statistics, activity_logs
│   │   ├── models.py       # SQLAlchemy models
│   │   ├── schemas.py      # Pydantic schemas
│   │   ├── auth.py         # JWT guards (require_editor/require_admin/can_view_all_data)
│   │   ├── activity.py     # Audit log otomatis (middleware describe_write)
│   │   └── main.py         # Entry point + migrasi startup + /uploads
│   ├── docker-compose.yml  # egg-api (8800), egg-db (5445), egg-backup
│   └── requirements.txt
├── frontend/               # Flutter Android (Riverpod + GoRouter)
│   └── lib/
│       ├── models/         # termasuk capital_injection.dart, cost_record.dart
│       ├── providers/      # cache + antrean offline per modul
│       ├── screens/        # termasuk capital_injection_screen.dart,
│       │                   # finance_screen.dart, cost_record_screen.dart
│       ├── services/       # api_service, sync_service, local_storage_service
│       └── widgets/ utils/
├── web/                    # React + Vite + TS + Tailwind (TailAdmin)
│   ├── src/pages/          # Login, Dashboard, Statistik, Produksi, Ayam,
│   │                       # Pakan, Biaya, Penjualan, Kas, Keuangan, Pemodalan,
│   │                       # Laporan, Bantuan, Pengguna, Pengaturan
│   ├── Dockerfile          # multi-stage node → nginx
│   ├── docker-compose.yml  # egg-web (8801), lifecycle terpisah
│   └── nginx.conf          # SPA fallback
└── docs/
    └── HANDOFF-WEB.md      # Konteks antar-sesi (wajib dibaca tab baru)
```

## Setup Backend (Docker, dipakai produksi)

```bash
cd backend
cp .env.example .env   # sesuaikan kredensial & SECRET_KEY
docker compose up -d --build
```

- API: `http://localhost:8800` → docs di `/docs`, skema di `/openapi.json`
- DB: `localhost:5445` (PostgreSQL 15)
- Backup: manual bila perlu (lihat komentar di `backend/docker-compose.yml`); file lama di `backend/backups/`
- Migrasi skema jalan otomatis saat container start (`app/main.py`): tabel baru dibuat via
  `create_all`, kolom baru via `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` (antara lain
  `capital_injections.evidence_path`, `cost_records.evidence_path`,
  `cost_records.subcategory`, kolom pakan di biaya, `users.theme_color`), enum `investor`
  ditambahkan ke `userrole`, dan data `feed_records` lama dipindah ke Biaya-pakan.

> ⚠️ Jangan pernah `docker compose down -v` / `volume prune` di server —
> menghapus seluruh data. File gambar (foto ayam, bukti transfer, bukti belanja)
> disimpan di volume `uploads` dan disajikan di `/uploads/...`.

## Deploy ke VPS

```bash
cd /opt/projects/telur-apps
git pull
cd backend && docker compose up -d --build     # tanpa -v; migrasi kolom/tabel otomatis
cd ../web && cp .env.example .env && docker compose up -d --build
```

Lalu di laptop, bila ada perubahan aplikasi Android:

```bash
cd frontend
flutter build apk --release
# hasil: build/app/outputs/flutter-apk/app-release.apk → install ke HP
```

Urutan: **backend dulu** (kontrak API), baru web/APK. Cek cepat backend baru aktif:

```bash
curl -s https://egg.mibt.my.id/openapi.json | grep -o capital-injections | head -1
```

Routing Nginx (`mibt-nginx`, `docker exec mibt-nginx nginx -s reload` sesudah edit):
`/`, → web (`127.0.0.1:8801`); `/api/`, `/docs`, `/openapi.json`, `/uploads/` → API (`127.0.0.1:8800`).
Domain produksi: `https://egg.mibt.my.id`.

## Setup Android

```bash
cd frontend
flutter pub get
flutter build apk --release
# hasil: build/app/outputs/flutter-apk/app-release.apk
```

Base URL API: `frontend/lib/services/api_service.dart` (`baseUrl`,
`serverRoot` untuk foto/bukti yang disajikan di `/uploads/...`).

## Setup Web Dashboard

```bash
cd web
cp .env.example .env   # VITE_API_URL=https://egg.mibt.my.id/api (jangan commit .env)
npm install
npm run dev            # http://localhost:5173
```

Docker (terpisah dari backend):

```bash
cd web
docker compose up -d --build   # egg-web di 8801:80
```

Login memakai `POST {VITE_API_URL}/auth/login` (form-urlencoded), JWT di
`localStorage`, guard role meniru matriks di bawah.

## Role & Hak Akses

| Kemampuan | admin | pegawai | investor |
|---|---|---|---|
| Lihat semua data | ✅ | ❌ (milik sendiri) | ✅ |
| Input/edit/hapus data | ✅ | ✅ milik sendiri | ❌ read-only |
| Riwayat kesehatan ayam | ✅ lihat semua, catat/ubah, hapus semua | ✅ lihat semua, catat/ubah, hapus milik sendiri | ✅ lihat semua (read-only) |
| Lihat menu **Pemodalan** | ✅ | ❌ (disembunyikan) | ✅ |
| Catat/ubah/hapus **Pemodalan** | ✅ | ❌ | ❌ |
| Unduh **Laporan Bulanan (PDF)** | ✅ | ❌ (menu disembunyikan) | ✅ |
| Manajemen user & log aktivitas | ✅ | ❌ | ❌ |
| Ringkasan saldo kas perusahaan | ✅ | ✅ (read-only, tanpa rincian) | ✅ |

Pengecualian & catatan:
- Register ayam, riwayat kesehatan ayam & stok pakan terlihat semua role (**aset kandang
  bersama**); hapus ayam hanya pemilik/admin. Riwayat kesehatan: tulis = pegawai+admin,
  hapus = pencatat/admin; status ayam di register ikut disinkronkan server dari event
  sakit/pulih/mati terbaru.
- **Uang per-user**: data Biaya, Kas, Penjualan, dan Keuangan difilter `user_id` untuk
  pegawai; investor read-only tetapi melihat semua data. Pemodalan hanya bisa diakses
  admin & investor (pegawai tidak melihat menu/kartunya; API GET tetap memfilter milik
  pegawai untuk catatan lama, API tulis khusus admin).
- Khusus pegawai tersedia kartu **Saldo kas perusahaan** di halaman Keuangan (web &
  Android) yang mengambil ringkasan read-only tanpa rincian transaksi.

## API Endpoints (ringkas)

| Method | Endpoint | Keterangan |
|---|---|---|
| POST | `/api/auth/login` | Login (form-urlencoded) → JWT |
| POST | `/api/auth/register` | Publik, selalu jadi pegawai (bootstrap admin jika DB kosong) |
| GET/PUT | `/api/auth/me` | Profil / update profil |
| PUT | `/api/auth/change-password` | Ganti password (`old_password`, `new_password` min 6) |
| POST | `/api/auth/logout` | Logout (catat aktivitas, token dibuang di klien) |
| GET | `/api/auth/client-ip` | IP klien (tanpa auth, untuk layar login) |
| GET | `/api/activity-logs/` | Log aktivitas (admin only, filter tanggal/aksi/user) |
| CRUD | `/api/egg-productions/` | + `details[]` per ayam; total dihitung server |
| CRUD | `/api/chickens/` | Register ayam; `POST /{id}/photo` upload foto |
| CRUD | `/api/chicken-health/` | Riwayat kesehatan ayam per event (`sakit`/`pengobatan`/`pulih`/`mati`); `chicken_id` opsional (snapshot kode/nama) atau `chicken_name` label kandang; list urut terbaru (`date DESC, id DESC`), filter `chicken_id`, `event_type`, `start_date`, `end_date`; lihat semua role, tulis pegawai+admin, hapus pencatat/admin; status ayam register disinkronkan dari event status terbaru |
| POST | `/api/chicken-health/bulk` | Catat satu event untuk **beberapa ayam sekaligus**: `{date, event_type, chicken_ids[], symptoms, treatment, notes}` → daftar catatan (satu per ayam, id duplikat diabaikan, maks 100); semua ayam divalidasi lebih dulu (400 bila ada yang tidak ada); hak sama dengan create |
| CRUD | `/api/feedings/` | Pemberian pakan (validasi stok); `GET /feedings/stock` sisa global |
| CRUD | `/api/cost-records/` | Biaya; kategori pakan wajib `feed_type`+kg+harga; operasional pakai `subcategory` |
| POST/DELETE | `/api/cost-records/{id}/evidence` | Upload/hapus gambar bukti belanja (field `evidence`, ≤5MB, jpg/png/webp); hapus biaya ikut menghapus file |
| CRUD | `/api/egg-sales/` | Penjualan; `total_price` dihitung server |
| GET | `/api/cash-transactions/company-summary` | Ringkasan saldo kas perusahaan: `{balance, income, expense, income_egg, income_cash, expense_cost, expense_cash}` — semua role login, read-only, tanpa rincian |
| CRUD | `/api/cash-transactions/` | Kas masuk/keluar manual; hapus kas melepas tautan pemodalan |
| CRUD | `/api/capital-injections/` | Pemodalan (**tulis khusus admin**): `pemodal`, `amount` (>0), `date`, `notes`; otomatis buat kas masuk “Setoran modal” (ubah/hapus ikut sinkron); filter `pemodal`, `start_date`, `end_date` |
| GET | `/api/capital-injections/summary` | `{total, count, by_pemodal:[{pemodal,total,count}]}` (filter `start_date`/`end_date`) |
| POST/DELETE | `/api/capital-injections/{id}/evidence` | Upload/hapus gambar bukti transfer (**admin only**; field `evidence`, ≤5MB, jpg/png/webp; disajikan di `/uploads/`); hapus catatan ikut menghapus file |
| GET | `/api/statistics/daily`, `/monthly` | Agregat produksi, biaya, pendapatan, kas |
| CRUD | `/api/users/` | Admin only |
| GET | `/uploads/<file>` | File statis: foto ayam, bukti transfer, bukti belanja |

Tabel `feed_records` sudah **dipensiunkan** (datanya dimigrasikan otomatis ke
Biaya-pakan saat start; jangan dipakai untuk fitur baru).

Skema lengkap selalu di `/openapi.json` — itu acuan yang berlaku.

## License

MIT License
