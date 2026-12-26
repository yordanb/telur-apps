# HANDOFF — Web Dashboard (manajemen via website)

> Dokumen jembatan antar-tab/sesi OpenCode. Tab baru WAJIB baca file ini dulu
> sebelum coding. Setiap selesai milestone, update bagian "Status terakhir"
> lalu commit + push.

## 1. Gambaran proyek

Aplikasi pencatatan produksi telur ayam ("Endog"):
- **Backend**: FastAPI + PostgreSQL 15 (Docker) — `backend/`
- **Mobile**: Flutter Android (Riverpod + GoRouter) — `frontend/`
- **Web dashboard**: folder `web/` — stack diputuskan tab web:
  **React + Vite + TypeScript + Tailwind** (§6).

Repo: `https://github.com/yordanb/telur-apps.git`, branch utama `master`.

## 2. Backend — kontrak API (sumber kebenaran)

Base URL produksi: `https://egg.mibt.my.id/api`
OpenAPI/Swagger: `https://egg.mibt.my.id/openapi.json` (selalu cek ini dulu —
skema di sini yang berlaku, bukan tebakan).

### Auth
- Login: `POST /api/auth/login` body **form-urlencoded**
  (`username=...&password=...`) → `{access_token, token_type}`
- Selanjutnya: header `Authorization: Bearer <token>` (JWT, expiry 1440 mnt)
- Profil: `GET /api/auth/me`; ubah profil: `PUT /api/auth/me`
  (hanya `email`/`full_name`/`theme_color` — role tidak bisa diubah sendiri;
  `theme_color` ∈ oranye/hijau/biru, 400 jika lain)
- Ganti password: `PUT /api/auth/change-password`
  `{old_password, new_password(min 6)}` → 400 jika password lama salah
- Logout: `POST /api/auth/logout` (butuh token; token dibuang di klien)
- IP klien: `GET /api/auth/client-ip` (tanpa auth) → `{ip}` (hormat
  `X-Forwarded-For`; untuk info di halaman login)
- Log aktivitas: `GET /api/activity-logs/` (**admin only**,
  filter tanggal/aksi/username + `skip/limit`). Sumber: login sukses/
  gagal, logout, register, ganti password, CRUD user (eksplisit) +
  middleware untuk SEMUA tulis-data modul lain
  (`<resource>.create/update/delete`, tanpa token valid tidak dicatat)
- Register publik `POST /api/auth/register` hanya menghasilkan role
  **pegawai** (kecuali DB kosong → bootstrap admin). Jangan andalkan untuk
  membuat admin/investor — itu lewat Manajemen User.

### Role & permission matrix (ditegakkan server via guard)

| Guard | Arti |
|---|---|
| `require_editor` | Tolak investor (403). Dipakai SEMUA POST/PUT/DELETE/upload |
| `require_admin` | Hanya admin. Dipakai SEMUA endpoint `/api/users/*` |
| `can_view_all_data()` | True utk admin+investor (lihat semua), pegawai difilter `user_id` miliknya |

| Kemampuan | admin | pegawai | investor |
|---|---|---|---|
| Lihat semua data | ✅ | ❌ (milik sendiri) | ✅ |
| Tulis (7 modul data) | ✅ | ✅ milik sendiri | ❌ 403 |
| Statistik/Keuangan/Produktivitas | ✅ semua | ✅ sendiri | ✅ semua |
| Manajemen user | ✅ | ❌ | ❌ |

### Endpoint (prefix `/api`, pola CRUD identik: list ada filter tanggal + pagination `skip/limit`)
**Semantik tanggal**: `end_date` inklusif seharian penuh
(`< end_date + 1 hari`; sebelumnya `<= end_date` = tengah malam awal hari
sehingga data hari-H tidak muncul).

| Prefix | Modul | Aturan bisnis khusus |
|---|---|---|
| `/egg-productions/` | Produksi telur | `details[]` opsional `{chicken_id, eggs}`; jika diisi server **paksa** `total_eggs=good_eggs=sum(rincian)`. Response nested `details[]` (+`chicken_code/name`). Validasi: ayam harus terdaftar, 1 ayam 1× per catatan |
| `/chickens/` | Register ayam | **Aset kandang bersama**: list/detail terlihat semua role; tulis = pegawai+admin; hapus = pemilik/admin. `code` unik global. Status: aktif/sakit/mati/terjual |
| `/chickens/{id}/photo` | Upload foto (multipart `photo`, ≤5MB, jpg/png/webp) | Disajikan di `/uploads/<file>` (bukan di bawah `/api`!) |
| `/chicken-health/` | Riwayat kesehatan ayam (2026-12-26) | Catatan per event `event_type`: `sakit`/`pengobatan`/`pulih`/`mati` (lain → 400). Opsional tertaut register `chicken_id` (tidak ada → 400 "Ayam tidak ditemukan di register") — snapshot `chicken_code`/`chicken_name` disimpan; tanpa ayam → `chicken_name` = label kandang bebas. Field: `date` (datetime), `symptoms`, `treatment`, `notes`. List urut **`date DESC, id DESC`** (data terakhir di atas), filter `chicken_id`, `event_type`, `start_date`, `end_date` (inklusif). **Sinkron status register**: event `sakit`→`sakit`, `pulih`→`aktif`, `mati`→`mati` hanya bila event itu yang terbaru untuk ayam tsb (`pengobatan` tidak mengubah); saat ubah/hapus event terbaru status dihitung ulang dari event tersisa, fallback `aktif` (kecuali `terjual`). Hapus ayam → `chicken_id` jadi `null`, snapshot tetap. Hak: lihat = semua role login (aset kandang bersama); tulis = `require_editor` (pegawai+admin, investor 403); hapus = pencatat atau admin (selain itu 403). **Beberapa ayam sekaligus**: `POST /chicken-health/bulk` body `{date, event_type, chicken_ids:[...], symptoms, treatment, notes}` → daftar catatan (satu per ayam, dedupe id, urutan dipertahankan, maks 100; semua ayam divalidasi lebih dulu → 400 "Ayam tidak ditemukan di register" tanpa membuat catatan apa pun; daftar kosong 400; hak sama dengan create); status tiap ayam disinkronkan |
| `/chicken-managements/` | Agregat ayam | Biasa, per-user |
| `/feedings/` | Pemberian pakan | Validasi **stok**: `quantity ≤ sisa` (400 jika over). `GET /feedings/stock` → `{jenis: sisa_kg}` **global**, boleh semua role login |
| `/cost-records/` | Biaya | Kategori: pakan/obat/operasional/lainnya. Jika `pakan`: wajib `feed_type`, `quantity_kg`, `price_per_kg`; `amount` = qty×harga. Jika operasional: `subcategory` (Perbaikan/Perawatan/Pembuatan kandang, Pembelian ayam (DOC/pullet), Pembelian kandang & peralatan). Bukti belanja (2026-12-20): `evidence_path`; `POST /{id}/evidence` multipart field **`evidence`** (jpg/png/webp ≤5MB, `evidence_path = uploads/cost_<id>_<uuid>.<ext>`), `DELETE /{id}/evidence` hapus bukti saja (ganti bukti/hapus biaya ikut menghapus file lama). Hak: lihat sesuai `can_view_all_data`, tulis/unggah = `require_editor` |
| `/egg-sales/` | Penjualan | `unit` butir/kg; `total_price` **dihitung server** |
| `/cash-transactions/` | Kas manual | `direction` masuk/keluar; `amount` > 0 (server menolak ≤0). Hak lihat: `can_view_all_data` (admin+investor semua, pegawai miliknya). **Ringkasan perusahaan (semua role login, read-only, tanpa rincian)**: `GET /cash-transactions/company-summary` → `{balance, income, expense, income_egg, income_cash, expense_cost, expense_cash}` (seluruh data; aturan sama dengan Keuangan; dideklarasikan SEBELUM `/{tx_id}`) |
| `/capital-injections/` | Pemodalan (2026-12-20) | Catatan modal: `pemodal` (wajib, di-trim), `amount` > 0, `date` = kapan disetor, `notes`, `evidence_path` (bukti transfer). **Setiap setoran otomatis membuat** kas masuk `cash_transactions` (kategori `Setoran modal`, deskripsi `Setoran modal dari <pemodal>`, `user_id` = pencatat, tanggal & nominal sama) dan menautkan `cash_transaction_id`. Ubah → kas tertaut ikut diubah; hapus → kas tertaut + file bukti ikut dihapus. Jika kas dihapus dari `/cash-transactions/`, tautan dilepas (`null`) dan catatan modal tetap ada. `GET /summary?start_date&end_date` → `{total, count, by_pemodal:[{pemodal,total,count}]}` (tanpa paginasi). Bukti: `POST /{id}/evidence` multipart field **`evidence`** (jpg/png/webp ≤5MB, `evidence_path = uploads/<file>`), `DELETE /{id}/evidence` menghapus bukti saja. Hak: lihat = `can_view_all_data` (admin/investor semua, pegawai miliknya); tulis (create/update/delete/bukti) = **`require_admin` — khusus admin** (pegawai & investor 403). **Menu web & Android hanya tampil untuk admin & investor**; pegawai tidak melihat menu Pemodalan maupun kartu Pemodalan di Keuangan (web juga menolak akses URL langsung `/pemodalan`) |
| `/statistics/daily` | Statistik harian | Berbasis tanggal produksi; ada `feed_cost` (dari Biaya-pakan), `other_cost`, `sales_revenue` |
| `/statistics/monthly` | Statistik bulanan | +`total_sales_revenue`, `total_other_income`, `total_other_expense` |
| `/users/` | Manajemen user | Admin only. Role: admin/pegawai/investor |

### Aturan domain penting (jangan dilanggar di web)
1. **Stok pakan** = pembelian (Biaya kategori pakan, per `feed_type`) − pemberian (`feedings`). Tabel lama `feed_records` **pensiun** (dikosongkan via migrasi, jangan dipakai lagi).
2. **Keuangan**: pemasukan = penjualan telur + kas masuk; pengeluaran = SEMUA Biaya + kas keluar. Catatan Pakan/feeding tidak menyentuh kas.
3. **Ayam bersama, uang per-user**: ayam & stok terlihat semua role; Biaya/kas difilter pemilik utk pegawai.
4. Foto: `photo_path` = `uploads/<file>` → URL penuh = `https://egg.mibt.my.id/uploads/<file>`.
5. **Pemodalan**: setoran modal dicatat di `/capital-injections/` dan otomatis menjadi kas masuk kategori `Setoran modal` — JANGAN input ulang manual di Kas (dobel). Keuangan tetap: pemasukan = penjualan telur + kas masuk (modal sudah termasuk di situ). Server selalu membuat kas tertaut saat input baru dan ikut menyinkronkan saat ubah/hapus.

## 3. Database

PostgreSQL 15. Tabel: `users`, `egg_productions`, `egg_production_details`,
`chickens`, `chicken_health_records` (riwayat kesehatan ayam per event:
`chicken_id` → FK `chickens.id` ON DELETE SET NULL, snapshot `chicken_code`/
`chicken_name`, `event_type`, `date`, `symptoms`, `treatment`, `notes`;
dibuat via `create_all`, tanpa migrasi DDL),
`chicken_managements`, `feed_records` (pensiun/kosong),
`feedings`, `cost_records`, `egg_sales`, `cash_transactions`,
`capital_injections` (pemodalan: `pemodal`, `amount`, `date`, `notes`,
`evidence_path` (bukti transfer, migrasi `ADD COLUMN IF NOT EXISTS` di
`main.py`), `cash_transaction_id` → FK `cash_transactions.id` ON DELETE SET NULL;
dibuat via `create_all`, tanpa migrasi DDL),
`activity_logs` (audit: user, aksi, detail, IP, waktu; dibuat via
`create_all`, tanpa migrasi DDL).
Kolom tambah manual (pola `ADD COLUMN IF NOT EXISTS` di `main.py`):
`cost_records.subcategory`, kolom pakan di biaya, `cost_records.evidence_path`
(bukti belanja), `capital_injections.evidence_path` (bukti transfer),
`users.theme_color`
(oranye/hijau/biru, default oranye — tema per-profil meniru Android).
Enum: `userrole` (admin/pegawai/investor), `saleunit`, `cashdirection`.

Migrasi jalan otomatis saat container start (`backend/app/main.py`):
tambah enum investor, kolom `cost_records.subcategory`, kolom pakan di biaya,
pindah data `feed_records`→Biaya (sekali jalan, atomik). Tabel baru via
`create_all`. **Pola yang sama wajib dipakai utk perubahan skema baru**
(jangan ekspektasi migrasi otomatis selain itu — tidak ada Alembic aktif).

## 4. Infrastruktur & deploy (VPS)

- VPS path: `/opt/projects/telur-apps`, backend di `.../backend`
- Compose (`backend/docker-compose.yml`): `egg-api` (host 8800→8000),
  `egg-db` (host 5445→5432, PG15), `egg-backup` (pg_dump/6 jam + arsip
  foto harian → `backend/backups/`, retensi 14 hari)
- Volume: `postgres_data`, `uploads` (foto ayam)
- Domain `https://egg.mibt.my.id` via Cloudflare → Nginx → 8800.
  **Penting**: pastikan Nginx mem-proxy `location /uploads/` ke backend
  (sama seperti `/api`), kalau tidak foto 404.
- Deploy: `git pull && cd backend && docker compose up -d --build`
- **LARANGAN**: `down -v`, `volume prune`, `system prune --volumes`
  (pernah menghapus seluruh data produksi).

## 5. Aplikasi mobile (referensi perilaku)

Flutter + Riverpod + GoRouter, bottom nav 5: Beranda·Produksi·Data·Statistik·Pengaturan.
Pola offline-first: tulis gagal → antrean lokal (id sementara **negatif**,
chip "Offline") → auto-sync saat online/kembali (listener konektivitas +
setiap refresh) → cache respons terakhir untuk lihat offline.
Web **tidak wajib** meniru offline ini, tapi wajib meniru **matriks
permission & aturan domain §2**.

## 6. Rencana web dashboard (dikerjakan di tab baru)

Stack (diputuskan): **React + Vite + TypeScript + Tailwind**, basis tema
**TailAdmin** (aksen oranye Endog), folder `web/`.
Hak akses wajib meniru mobile: investor read-only, Manajemen User admin only.

### Docker (diputuskan — mengikuti pola backend)
- `web/Dockerfile` multi-stage: `node:20-alpine` build → `nginx:alpine`
  serve statis + `web/nginx.conf` (fallback SPA `try_files`).
- `web/docker-compose.yml` TERPISAH dari backend (lifecycle independen):
  container `egg-web`, publish host `8801:80`, `restart: unless-stopped`.
- Config build-time: `VITE_API_URL=https://egg.mibt.my.id/api`
  (via `web/.env`, contoh di `web/.env.example` — jangan commit `.env`).
- Routing satu domain (nginx VPS, dikelola manual):
  `/` → web (`192.168.1.10:8801`), `/api/`, `/uploads/` → `egg-api`
  (`192.168.1.10:8800`). Lalu `sudo nginx -t && sudo systemctl reload nginx`.
  (`/docs` & `/openapi.json` belum di-proxy — opsional, pola sama.)
- Deploy web: `cd web && docker compose up -d --build` (tanpa `-v`,
  larangan §4 tetap berlaku).

## 7. Aturan kerja multi-tab (WAJIB)

1. Backend = kontrak bersama. Ubah API/skema/permission → update §2/§3
   file ini + umumkan di commit message.
2. Satu fitur satu branch jika paralel dengan mobile; merge via `master`.
3. Setiap perubahan backend diuji: `compileall` + **uji import/boot lokal**
   (pernah lolos bug NameError yang crash-kan produksi).
4. Verifikasi solusi via eksekusi (tes endpoint, bukan asumsi).
5. Jangan tebak URL/endpoint — cek `/openapi.json` atau baca router.

## 8. Status terakhir (update tiap milestone)

- `c9bd80f` (2026-10-04): Feed redesign — beli di Biaya + kg, Feeding +
  stok per jenis, migrasi otomatis pembelian lama. **Sudah deploy VPS.**
- Akun uji: `admin/admin123` (admin). Pegawai: `imam`. Investor: `goyu`, `rosi`.
- Data produksi = data dummy trial; rencana reset via TRUNCATE sebelum go-live
  (belum dieksekusi saat dokumen ini ditulis).
- Web dashboard: **scaffold + modul berjalan** (React 18 + Vite 5 + TS +
  Tailwind + react-router 6, basis TailAdmin; `web/` + Dockerfile multi-stage
  + compose terpisah `egg-web:8801` + nginx SPA fallback). Halaman:
  Login (JWT), Dashboard, Statistik, Produksi, Ayam (+foto), Pakan
  (pakai `/feedings/` + `/feedings/stock`), Biaya, Penjualan, Kas,
  Pengguna (admin), Pengaturan (profil + ganti password),
  Keuangan (neraca arus kas), Produktivitas (hen-day per ekor).
- Backend bertambah (oleh tab web): `PUT /api/auth/change-password`
  (`old_password`, `new_password` min 6; 400 jika salah/pendek).
- README.md repo diperbarui mengikuti implementasi (2026-10-04).
- Web scaffold `web/` (2026-10-04): Vite React-TS + Tailwind + React Router,
  halaman Login (JWT), Dockerfile multi-stage + nginx.conf + docker-compose
  terpisah (`egg-web` 8801:80). Sudah deploy VPS, Login jalan.
- Web milestone Dashboard+Statistik: sidebar TailAdmin-oranye + Dashboard
  ringkasan + halaman Statistik (filter tanggal + tahun). Sudah deploy, jalan.
- Web milestone modul data (2026-10-04): Produksi (+rincian/ayam),
  Ayam (register + foto + agregat), Pakan (stok global), Biaya (pakan/kg
  auto, subkategori operasional), Penjualan (total server), Kas (kategori
  per arah), Pengguna (admin only). Filter tanggal + "Muat lagi",
  investor read-only (tombol tulis disembunyikan).
  Fix susulan foto ayam: indikator "Mengunggah…", reset input file,
  fallback "gambar tidak bisa dimuat" + `location /uploads/` di nginx VPS.
- Web+API Pengaturan (2026-10-04): halaman Pengaturan (ubah nama/email +
  ganti password) + endpoint baru `PUT /api/auth/change-password`
  (verifikasi password lama, min 6). Diuji lokal: compileall + impor
  router + unit logika (400 salah/pendek, sukses+hash). Perlu deploy
  backend juga: `git pull && cd backend && docker compose up -d --build`.
- Web grafik + kualitas (2026-10-04): Recharts di Dashboard (produksi
  14 hari), Statistik (tren telur + pendapatan), Keuangan (masuk vs
  keluar); halaman grafik di-lazy-load agar bundle awal kecil.
  Validasi form client-side (wajib isi, angka > 0, email, min password 6)
  sebelum request; §1 dibersihkan (stack tercatat diputuskan).
- Audit log (2026-10-04): tabel `activity_logs` + `POST /auth/logout` +
  `GET /api/activity-logs/` (admin) + halaman 📋 Log Aktivitas web
  (filter tanggal/aksi/username). Tercatat: login/gagal, logout,
  register, ganti password, CRUD user, semua tulis-data modul
  (middleware). Diuji lokal: compileall + impor router + unit
  (describe_write 9 kasus, log_activity, client_ip). Deploy backend
  + web (keduanya berubah).
- Bugfix end_date (2026-10-04): `<= end_date` (tengah malam) membuat SEMUA
  list web menyembunyikan data hari-H (terlihat di Log: 4 baris ada di DB
  tapi halaman kosong). Kini inklusif seharian penuh di 9 router list.
  Mobile tidak terdampak (tidak pernah kirim start/end_date).
- Tema per-profil (2026-10-04): kolom `users.theme_color` + migrasi
  `ADD COLUMN IF NOT EXISTS`, `PUT /me` terima tema (whitelist,
  semua role), web: picker di Pengaturan + Tailwind brand via CSS var
  (`data-theme`, grafik ikut). Diuji: unit whitelist + `npm run build`.
  Deploy backend + web.
- Sidebar mini (2026-10-04): tombol ◀/▶, mode ikon saja (w-16, tooltip),
  pilihan tersimpan per browser (`endog_sidebar`).
- Bantuan (2026-10-04): halaman 📖 panduan per-menu (aturan + hak akses,
  banner sesuai role), grid tile Fiori + popup detail. Web saja.
- Idle timeout (2026-10-04): 30 mnt tanpa aktivitas → logout otomatis;
  popup peringatan 2 mnt sebelumnya + "Tetap masuk". Multi-tab sinkron
  via localStorage. Web saja.
- Login info IP (2026-10-04): catatan JWT dihapus, tampil "IP Anda: …"
  dari `GET /api/auth/client-ip`. Deploy backend + web.
- Pemodalan (2026-12-20): modul baru catatan modal — **siapa pemodal**,
  **jumlah modal disetor**, **kapan disetor**, catatan opsional. Backend
  `capital_injections` + CRUD `/api/capital-injections/` + `/summary`
  (rekap per pemodal); setiap setoran otomatis membuat kas masuk kategori
  `Setoran modal` (ubah/hapus ikut sinkron). Web: menu 🏦 Pemodalan
  (daftar + rekap + total) + kartu Pemodalan di Keuangan + Bantuan. Bukti
  transfer: tombol "🧾 Lihat bukti setor" per baris membuka pop-up gambar
  (thumbnail tidak lagi memenuhi kartu).
  Android: layar Pemodalan (offline queue), kartu di menu Data, ringkasan
  per pemodal + tombol di Keuangan. Diuji backend: smoke test sqlite
  (create/update/delete, sinkron kas, validasi 400, investor 403, pegawai
  scoped, audit log) + `npm run build` + `flutter analyze` (tanpa error).
  **Deploy perlu backend + web + APK baru.**
- Biaya (2026-12-20): subkategori operasional ditambah **Pembelian ayam
  (DOC/pullet)** dan **Pembelian kandang & peralatan** (web + Android) supaya
  belanja modal (pembelian ayam/kandang) tercatat sebagai pengeluaran di
  Keuangan. Modal di menu Pemodalan hanya uang masuk. Hanya perubahan web +
  Android (tanpa perubahan backend).
- Biaya bukti belanja (2026-12-20): setiap transaksi biaya bisa dilampiri gambar
  bukti belanja (JPG/PNG/WebP ≤5MB) via `POST/DELETE /api/cost-records/{id}/evidence`
  (kolom `cost_records.evidence_path`, migrasi otomatis di `main.py`). Web Biaya:
  input bukti di form catat/ubah + tombol "🧾 Lihat bukti belanja" (pop-up).
  Android: menu kartu "Unggah/ganti bukti", "Hapus bukti", tombol "Lihat bukti
  belanja" (pop-up zoom); sejak 2026-12-20 form **Tambah/Edit Biaya** juga punya
  pemilih foto bukti (kamera/galeri + pratinjau/ganti/hapus) dan langsung
  mengunggah setelah data tersimpan (`SaveResult.syncedAttachmentFailed` bila
  unggahan gagal; bukti tidak bisa diantrekan offline). Diuji smoke test sqlite (upload/ganti/validasi/403/
  hapus bukti/hapus biaya menghapus file) + `npm run build` + `flutter analyze`.
  **Deploy perlu backend + web + APK baru.**
- Kejelasan akses pegawai (2026-12-20): kebijakan tetap (pegawai hanya melihat
  Kas/Keuangan miliknya). Ditambah (A) banner "Menampilkan catatan milik Anda
  saja…" di web Kas & Keuangan dan Android Transaksi Kas & Keuangan untuk role
  pegawai; (B) endpoint read-only `GET /api/cash-transactions/company-summary`
  + kartu "Saldo kas perusahaan" (total masuk/keluar, tanpa rincian) di
  Keuangan web & Android khusus pegawai. Diuji smoke test sqlite (pegawai list
  kosong tapi ringkasan benar, semua role 200, tanpa token 401, route `/{tx_id}`
  tidak tertimpa) + `npm run build` + `flutter analyze`. **Deploy backend + web
  + APK baru.**
- Pemodalan khusus admin (2026-12-22): POST/PUT/DELETE `/api/capital-injections/`
  dan bukti transfer kini `require_admin` (pegawai & investor 403). Baca tetap:
  admin/investor semua, pegawai miliknya. Web & Android: tombol "Catat modal",
  Ubah, Hapus hanya muncul untuk admin; role lain melihat banner read-only.
  Diuji smoke test sqlite (pegawai 403 di create/update/delete/evidence, catatan
  lama milik pegawai tetap terbaca tapi tak bisa diubah). **Deploy backend +
  web + APK baru.**
- Menu Pemodalan disembunyikan dari pegawai (2026-12-22): web sidebar/mobile-nav
  pakai filter `roles: ['admin','investor']`; route `/pemodalan` menampilkan
  "Khusus admin & investor" bila dibuka langsung. Android: kartu Pemodalan di
  menu Data, ikon Pemodalan di Keuangan, dan kartu Pemodalan di Keuangan hanya
  dirender untuk admin/investor. Pegawai tidak lagi melihat menu/kartu Pemodalan.
  **Deploy web + APK baru** (tanpa perubahan backend).
- Perbaikan tooltip grafik Keuangan (2026-12-22): label tooltip batang
  "Arus masuk vs keluar" sebelumnya selalu "Keluar" karena formatter membandingkan
  `name` dengan `'masuk'` (huruf kecil), padahal `name` batang = `'Masuk'/'Keluar'`.
  Kini perbandingan case-insensitive → batang hijau "Masuk", merah "Keluar".
  **Deploy web saja.**
- Laporan Bulanan PDF A4 dari HTML (2026-12-26): halaman web baru `/laporan`
  (menu **📄 Laporan**, khusus admin & investor; pegawai melihat gate "Khusus
  admin & investor" bila membuka URL langsung). 2 lembar A4 (`.report-sheet`,
  `@page size A4; margin 0` di `web/src/index.css`; sidebar/header layout
  `print:hidden`): Halaman 1 = KPI (produksi, rata-rata/hari, populasi,
  penjualan, biaya, kas masuk lain, modal disetor, saldo), rincian
  pemasukan/pengeluaran, strip saldo, grafik CSS arus kas mingguan (M1..M5,
  hijau masuk/merah keluar) + produksi telur harian, tabel ringkasan mingguan;
  Halaman 2 = produksi & populasi ayam (awal bulan dari catatan terakhir sebelum
  bulan berjalan), pakan (pembelian dari Biaya pakan vs pemberian), penjualan
  per satuan (butir/kg), pemodalan per pemodal, jumlah aktivitas tercatat, catatan.
  Ekspor PDF = tombol "🖨️ Unduh PDF (A4)" → `window.print()` (dialog cetak
  browser → Save as PDF; `document.title` = `Laporan-Bulanan-Endog-YYYY-MM`
  sebagai nama file default). Data ditarik dari endpoint list yang ada
  (`start_date`/`end_date`/`limit=1000`) + `/capital-injections/summary`;
  **tanpa perubahan backend**. Rumus sama dengan Keuangan. Web: `npm run build`
  lulus. **Deploy web saja.**
  - Perbaikan (2026-12-26): KPI populasi ayam sebelumnya hanya membaca
    `/chicken-managements/` (catatan agregat manual) sehingga tampil "—" bila
    ayam dicatat lewat register per ekor. Kini populasi diambil dari register
    ayam `GET /chickens/?limit=2000` (semua user login boleh melihat; hidup =
    status `aktif` + `sakit`, posisi saat laporan dicetak). Fallback: catatan
    populasi bulan terpilih (rincian awal/akhir, baru, mati, sehat/sakit) →
    catatan terakhir s.d. akhir bulan (`/chicken-managements/?end_date=<akhir
    bulan>&limit=1`). Halaman 2 menampilkan Aktif/Sakit/Populasi hidup/Mati/
    Terjual dari register + ringkasan catatan bulanan bila ada. **Deploy web
    saja.**
- Ringkasan "Sumber dana & sisa saldo" di halaman Keuangan (2026-12-26, khusus
  admin & investor; pegawai tidak melihat kartu ini karena itu datanya sendiri
  dan modal tidak terlihat olehnya): kartu di bawah "Saldo periode" memisah
  saldo menjadi **dana operasional** (penjualan telur + kas masuk non-modal)
  dan **dana modal** (setoran modal dari `/capital-injections/summary`), dengan
  rumus: porsi modal di kas masuk = min(modal tercatat, kas masuk); pengeluaran
  dibayar dulu dari dana operasional, kekurangannya menutup dari modal →
  `opUsed = min(opIncome, expense)`, `opBalance = opIncome − opUsed`,
  `capitalUsed = min(capitalIn, max(0, expense − opIncome))`,
  `capitalBalance = capitalIn − capitalUsed`; total = saldo periode (identik
  dengan `income − expense`). Ada bar komposisi % operasional vs modal dan
  peringatan bila pengeluaran melebihi seluruh dana masuk (defisit). Tanpa
  perubahan backend; data dari endpoint yang sudah dipanggil halaman Keuangan.
  Bantuan & README diperbarui. Web: `npm run build` lulus. **Deploy web saja.**
- Koreksi metode gap keuangan (2026-12-26): kartu "Sumber dana & sisa saldo"
  (asumsi operasional dulu) diganti menjadi **"Gap keuangan: modal vs penjualan
  telur"** sesuai permintaan: (1) seluruh pengeluaran (semua Biaya + kas keluar)
  dianggap dibiayai dari modal → `modal = min(capital.total, kas masuk)`,
  `sisaModal = modal − expense` (bisa negatif = pengeluaran melebihi modal); (2)
  penjualan telur `incomeEgg` + kas masuk non-modal `kasLain` = pemasukan usaha
  murni (tidak menutup biaya); (3) `gap = modal − incomeEgg` (positif = belum
  balik modal, negatif = surplus), `rasioModal = incomeEgg / modal × 100%`,
  bar progres + 3 stat (modal disetor, penjualan telur, gap) + narasi; posisi
  kas = `sisaModal + pemasukanUsaha` = saldo periode. Tetap khusus admin &
  investor, tanpa perubahan backend. Bantuan/README/HANDOFF diperbarui. **Deploy
  web saja.**
- Prediksi Titik Balik Modal (2026-12-26): kartu baru "🔮 Prediksi Titik Balik
  Modal (Payback)" di halaman Keuangan (khusus admin & investor), logika di file
  baru `web/src/lib/payback.ts`. Teknik: agregasi bulanan (waktu lokal), lalu
  1) proyeksi penjualan & pengeluaran dengan **regresi linear kuadrat terkecil
  (OLS)** atas maks. 6 bulan lengkap terakhir; bila < 3 bulan dipakai rata-rata
  datar (tren belum dipakai); 2) pembanding konservatif = rata-rata penjualan
  bulanan; 3) simulasi kumulatif gap (modal disetor − penjualan kumulatif) hingga
  tertutup, maks. 5 tahun; hasil bulan (pecahan) + hari (≈ bulan × 30) + tanggal
  perkiraan. Bila belum ada bulan lengkap → estimasi laju harian bulan berjalan
  (penjualan bulan ini ÷ tanggal × 30), ditandai "kepercayaan rendah". Kartu
  menampilkan gap saat ini, estimasi tren & pembanding rata-rata, proyeksi
  penjualan/pengeluaran/operasional per bulan (surplus vs bakar modal), tabel
  bulan dasar prediksi (penjualan, pengeluaran, kas masuk non-modal, selisih),
  dan disclaimer estimasi. Data semua waktu diambil terpisah dari filter periode
  (`/egg-sales/`, `/cost-records/`, `/cash-transactions/`, `/capital-injections/`
  + `/summary`, limit 1000); gagal memuat → kartu disembunyikan. Tanpa perubahan
  backend. Uji logika via Node (skenario: tren naik, tren turun/tidak tercapai,
  bulan berjalan saja, sudah balik modal, tanpa modal). `npm run build` lulus.
  **Deploy web saja.**
- Prediksi payback masuk Laporan PDF (2026-12-26): halaman 2 laporan bulanan
  mendapat blok "Prediksi Titik Balik Modal (Payback)" (di bawah Pemodalan)
  memakai `buildPaybackPrediction` + `summarizePayback` dari
  `web/src/lib/payback.ts`. Data semua waktu ditarik sekali saat halaman dibuka
  (`/egg-sales/`, `/cost-records/`, `/cash-transactions/`,
  `/capital-injections/summary` + `/?limit=1000`), independen dari bulan laporan;
  bila gagal memuat, blok menampilkan "Data prediksi belum tersedia". Isi: badge
  kepercayaan, 3 tile (Gap saat ini; Perkiraan balik modal tren OLS/rata-rata
  beserta bulan & hari + sekitar bulan-tahun; pembanding rata-rata atau proyeksi
  penjualan), baris proyeksi penjualan/pengeluaran/operasional per bulan
  (surplus vs defisit), dan catatan teknik + disclaimer; status khusus: belum
  ada modal, belum ada penjualan, sudah balik modal (surplus). Catatan laporan
  ditambah butir prediksi. Logika ringkas tampilan dipusatkan di
  `summarizePayback` (dipakai juga halaman Keuangan). Tanpa perubahan backend.
  Web: `npm run build` lulus. **Deploy web saja.**
- Grafik "Tren harian" Statistik menampilkan tanggal kosong (2026-12-26): data
  `/statistics/daily` hanya berisi tanggal yang punya catatan produksi; grafik
  kini melengkapi seluruh tanggal dalam rentang `start`–`end` (helper `dateRange`
  di `web/src/pages/Statistik.tsx`, kalender lokal) dengan nilai 0 untuk hari
  tanpa catatan. Header grafik menampilkan jumlah hari kosong; tooltip menandai
  "tidak ada catatan produksi" untuk hari kosong; XAxis menampilkan semua tick
  bila rentang ≤ 12 hari. Tabel harian tetap menampilkan tanggal yang ada
  catatannya saja (total tidak berubah). Tanpa perubahan backend. **Deploy web
  saja.**
- Riwayat Kesehatan Ayam berbasis event (2026-12-26): fitur baru untuk evaluasi
  hari tanpa produksi telur. Backend: model/tabel `chicken_health_records`
  (`create_all`) + router `/api/chicken-health/` — event `sakit`/`pengobatan`/
  `pulih`/`mati`, opsional tertaut ayam register (`chicken_id` + snapshot
  `chicken_code`/`chicken_name`) atau label kandang bebas; list urut **data
  terakhir** (`date DESC, id DESC`) dengan filter ayam/event/tanggal; event
  `sakit`/`pulih`/`mati` terbaru otomatis menyinkronkan status ayam di register
  (fallback `aktif` saat event terbaru dihapus/diubah, kecuali `terjual`); hapus
  ayam melepas tautan tapi snapshot tetap. Hak: lihat semua role login, tulis
  `require_editor`, hapus pencatat/admin. Web: tab **🩺 Kesehatan** di halaman
  Data Ayam (helper `web/src/lib/health.ts`, komponen `AyamKesehatan.tsx`:
  filter, daftar kartu terbaru di atas, form catat/ubah, konfirmasi hapus,
  info status ayam otomatis); grafik **Tren harian** Statistik menandai hari
  dengan event sakit/mati (titik merah `ReferenceDot` + rincian di tooltip,
  fetch `/chicken-health/?start_date&end_date&limit=1000` semua role, gagal
  muat tidak menggagalkan grafik). Android: model `ChickenHealth`, provider
  offline-first (antrean `offline_chicken_health` + cache), layar
  `ChickenHealthScreen` (filter event, form, ubah/hapus), kartu "Riwayat
  Kesehatan Ayam" di menu Data; register ayam disegarkan setelah tulis. Diuji
  backend: smoke test sqlite (CRUD, urutan, filter, snapshot, sinkron status &
  fallback, 400/403/404, hapus ayam) + 3 smoke test lama tetap lulus;
  `python -m compileall`; web `npm run build` + cek teks chunk; `flutter analyze`
  tanpa error pada file baru. Bantuan/README/HANDOFF §2/§3 diperbarui. **Deploy
  perlu backend + web + APK baru.**
- Kesehatan ayam: catat beberapa ayam sekaligus (2026-12-26): form "Catat event"
  di web & Android kini memungkinkan **memilih lebih dari satu ayam register**
  (checkbox di web, chips/checkbox list di Android); saat menyimpan, backend
  `POST /api/chicken-health/bulk` membuat **satu catatan per ayam** dengan
  tanggal & detail yang sama (dedupe `chicken_ids`, maks 100, semua ayam
  divalidasi lebih dulu — 400 tanpa membuat catatan bila ada yang tidak ada)
  lalu menyinkronkan status tiap ayam; opsi "Kandang / umum" tetap ada dengan
  label bebas (mis. "3 ekor di kandang B"). Ubah/hapus tetap per catatan
  (per ayam). Android offline: pembuatan banyak ayam diantrekan sebagai
  beberapa entri `offline_chicken_health`. Diuji: smoke test sqlite bulk
  (dedupe, validasi atomik, 400/403/422, status pulih/backfill/pengobatan,
  hapus) + smoke lama; web `npm run build`; `flutter analyze`. **Deploy perlu
  backend + web + APK baru.**
- Kesehatan ayam di aplikasi Android — paritas fitur (2026-12-26): layar
  `ChickenHealthScreen` kini punya **filter ayam register, rentang tanggal
  (Dari–Sampai), dan event** (filter nonaktif otomatis bila ayamnya sudah
  dihapus; ada info jumlah catatan terfilter + tombol reset). Layar
  `StatisticsScreen` menampilkan kartu **"Kesehatan Ayam (7 Hari Terakhir)"**
  (event terbaru di atas, tanda "tanpa catatan produksi" untuk event pada hari
  tanpa produksi telur, tombol Kelola ke layar kesehatan) dan menandai **titik
  merah** pada tanggal di grafik Produksi Telur bila ada event sakit/mati, plus
  memuat data kesehatan saat refresh. File: `frontend/lib/screens/
  chicken_health_screen.dart`, `frontend/lib/screens/statistics_screen.dart`.
  Diuji `flutter analyze` (hanya warning lama `todayFeedKg` di
  `dashboard_screen.dart` milik pengguna). **Deploy perlu APK baru.**
