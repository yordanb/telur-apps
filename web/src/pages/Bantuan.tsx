import { useState } from 'react';
import { useAuth } from '../lib/auth';
import { Modal, PageHead } from '../components/ui';

interface Section {
  icon: string;
  title: string;
  desc: string;
  roles?: string;
  points: string[];
}

const SECTIONS: Section[] = [
  {
    icon: '🏠', title: 'Dashboard',
    desc: 'Ringkasan 30 hari, grafik & tabel cepat',
    points: [
      'Ringkasan 30 hari terakhir: total telur, pendapatan, biaya pakan, biaya lain, dan perkiraan laba kotor.',
      'Grafik 14 hari terakhir + tabel 7 hari dan bulanan tahun berjalan.',
      'Klik "Lihat statistik lengkap" untuk filter tanggal bebas.',
    ],
  },
  {
    icon: '📊', title: 'Statistik',
    desc: 'Tren harian & rekap bulanan + filter',
    points: [
      'Tabel harian (telur, baik, rusak, biaya pakan/lain, pendapatan) + total, dan tabel bulanan (termasuk kas masuk/keluar).',
      'Grafik Tren harian menampilkan seluruh tanggal dalam rentang; hari tanpa catatan produksi tetap muncul dengan nilai 0 (tooltip memberi keterangan "tidak ada catatan produksi").',
      'Titik merah di grafik = hari ada catatan ayam sakit/mati (dari Riwayat Kesehatan Ayam); tooltip menampilkan rincian eventnya. Berguna untuk mengevaluasi hari tanpa produksi telur.',
      'Atur rentang tanggal dan tahun, lalu tekan Tampilkan.',
      'Data mengikuti hak lihat: pegawai hanya data miliknya, admin/investor semua data.',
    ],
  },
  {
    icon: '🥚', title: 'Produksi Telur',
    desc: 'Catat hasil harian + rincian per ayam',
    roles: 'Tulis: admin + pegawai. Investor baca saja.',
    points: [
      'Catat hasil harian: total, baik, rusak, berat rata-rata (opsional), catatan.',
      'Rincian per ayam opsional: jika diisi, Total & Baik OTOMATIS = jumlah rincian (aturan server). Satu ayam 1× per catatan.',
      'Ubah: kirim ulang rincian untuk mengganti total; Hapus: konfirmasi dulu.',
    ],
  },
  {
    icon: '🐔', title: 'Ayam',
    desc: 'Register bersama, riwayat kesehatan, foto & agregat harian',
    roles: 'Lihat: semua role. Tulis: admin + pegawai. Hapus: pemilik/admin (kesehatan: pencatat/admin).',
    points: [
      'Register: ayam adalah ASET KANDANG BERSAMA — terlihat semua user. Kode unik global; status: aktif/sakit/mati/terjual.',
      'Foto: tombol Foto per kartu (JPG/PNG/WebP ≤5MB); mengganti foto lama otomatis.',
      '🩺 Kesehatan: catat event per kejadian — sakit, pengobatan, pulih, atau mati — untuk ayam tertentu di register atau label kandang/umum. Isi gejala, tindakan/obat, dan catatan.',
      'Jika yang sakit/pulih/mati lebih dari satu ayam: saat mencatat baru, centang beberapa ayam di register sekaligus → satu catatan dibuat untuk tiap ayam (detail & tanggal sama) dan status masing-masing ayam ikut disesuaikan. Untuk kandang/umum, tulis jumlahnya di keterangan (mis. "3 ekor di kandang B").',
      'Riwayat Kesehatan disusun dari DATA TERAKHIR (event terbaru di atas) dan bisa difilter per ayam, jenis event, dan rentang tanggal — untuk evaluasi hari tanpa produksi telur.',
      'Event sakit/pulih/mati yang TERBARU untuk seekor ayam otomatis menyesuaikan status ayam di tab Register (sakit → aktif → mati); pengobatan tidak mengubah status. Menghapus/mengubah event terbaru menghitung ulang status dari event tersisa.',
      'Agregat harian: rekap jumlah total/sehat/sakit/mati/baru per tanggal (milik masing-masing user).',
    ],
  },
  {
    icon: '🌾', title: 'Pakan',
    desc: 'Stok global & riwayat pemberian',
    roles: 'Tulis: admin + pegawai. Investor baca saja.',
    points: [
      'Kartu stok = pembelian (menu Biaya kategori pakan) − pemberian. Global satu kandang, terlihat semua role.',
      'Jumlah pemberian TIDAK BOLEH melebihi sisa (server menolak 400 + pesan sisa).',
      'Pemberian pakan tidak menyentuh kas — hanya mengatur stok.',
    ],
  },
  {
    icon: '🧾', title: 'Biaya',
    desc: 'Pembelian pakan (kg), obat & operasional',
    roles: 'Tulis: admin + pegawai (milik sendiri). Investor baca semua.',
    points: [
      'Kategori pakan = pembelian: wajib jenis + kg + harga/kg; total OTOMATIS = kg × harga, sekaligus menambah stok.',
      'Kategori operasional: wajib subkategori (Perbaikan/Perawatan/Pembuatan kandang, Pembelian ayam DOC/pullet, Pembelian kandang & peralatan).',
      'Setiap transaksi biaya bisa dilampiri gambar bukti belanja (JPG/PNG/WebP maks 5 MB) lewat form catat/ubah; di daftar ada tombol "🧾 Lihat bukti belanja" yang membuka pop-up gambar. Bukti bisa diganti/dihapus.',
      'Di aplikasi Android: form Tambah/Edit Biaya punya tombol "Pilih foto bukti belanja" (kamera/galeri, pratinjau + ganti/hapus), lalu kartu menampilkan "Lihat bukti belanja".',
      'Modal dari menu Pemodalan hanya uang MASUK. Pembelian ayam/kandang/peralatan dicatat di sini (kategori operasional) agar saldo Keuangan akurat — jangan hanya mengandalkan menu Pemodalan.',
      'Kategori obat/lainnya: deskripsi + jumlah rupiah.',
    ],
  },
  {
    icon: '💰', title: 'Penjualan Telur',
    desc: 'Butir/kg, total dihitung server',
    roles: 'Tulis: admin + pegawai. Investor baca saja.',
    points: [
      'Satuan butir atau kg; isi jumlah + harga per satuan.',
      'Total OTOMATIS dihitung server (jumlah × harga).',
    ],
  },
  {
    icon: '👛', title: 'Kas Manual',
    desc: 'Arus kas di luar penjualan & biaya',
    roles: 'Tulis: admin + pegawai. Investor baca saja.',
    points: [
      'Arah masuk (cth: Penjualan ayam afkir, Setoran modal) atau keluar; jumlah harus > 0.',
      'Kas di luar Biaya: jangan catat pembelian pakan/operasional di sini (sudah di Biaya).',
      'Khusus "Setoran modal": lebih rapi catat lewat menu 🏦 Pemodalan (otomatis membuat kas masuk ini lengkap dengan nama pemodal & tanggal setor).',
    ],
  },
  {
    icon: '🏦', title: 'Pemodalan',
    desc: 'Catatan modal: siapa pemodal, jumlah & tanggal setor',
    roles: 'Menu khusus admin & investor. Tulis: admin saja; investor baca semua. Pegawai tidak melihat menu ini.',
    points: [
      'Menu Pemodalan hanya tampil untuk ADMIN dan INVESTOR; role pegawai tidak melihat menu maupun kartu Pemodalan di Keuangan.',
      'Hanya ADMIN yang boleh mencatat, mengubah, menghapus, dan mengunggah bukti transfer; investor hanya membaca.',
      'Catat siapa pemodal, jumlah modal disetor (Rp), kapan disetor, dan catatan opsional.',
      'Setiap setoran OTOMATIS membuat kas masuk kategori "Setoran modal" → ikut saldo Keuangan, tidak perlu input dua kali.',
      'Ubah/hapus catatan di sini ikut mengubah/menghapus kas masuk yang tertaut (tidak dobel).',
      'Lampirkan gambar bukti transfer (JPG/PNG/WebP maks 5 MB) lewat form catat/ubah; bukti bisa diganti atau dihapus.',
      'Di daftar setoran ada tombol "🧾 Lihat bukti setor" → membuka pop-up gambar bukti (tidak memenuhi tampilan; ada tautan buka di tab baru).',
      'Rekap per pemodal + total modal disetor mengikuti filter tanggal.',
    ],
  },
  {
    icon: '💳', title: 'Keuangan',
    desc: 'Neraca arus kas + rincian kategori',
    points: [
      'Pemasukan = penjualan telur + kas masuk. Pengeluaran = SEMUA Biaya + kas keluar.',
      'Pilihan periode 7/30/90 hari atau Semua (periode panjang diagregat per bulan di grafik).',
      'Kartu Pemodalan (khusus admin & investor) menampilkan total modal disetor + rekap per pemodal (sudah termasuk di kas masuk, tidak dihitung dua kali).',
      'Kartu "Gap keuangan: modal vs penjualan telur" (khusus admin & investor): seluruh pengeluaran (Biaya + kas keluar) dianggap dibiayai dari modal, sedangkan penjualan telur dicatat penuh sebagai pemasukan murni. Menampilkan sisa modal (modal − pengeluaran), rasio penjualan telur terhadap modal (%), serta gap: kurang Rp X untuk balik modal atau surplus bila penjualan sudah melampaui modal.',
      'Kartu "Prediksi Titik Balik Modal (Payback)" (khusus admin & investor): memproyeksikan kapan modal tertutup penjualan telur memakai regresi linear (OLS) atas penjualan/ pengeluaran bulanan (maks. 6 bulan lengkap terakhir) + simulasi kumulatif; ada pembanding rata-rata (konservatif), proyeksi penjualan/pengeluaran/operasional per bulan, dan tabel bulan-bulan dasar prediksi. Jika belum ada bulan lengkap, estimasi memakai laju harian bulan berjalan. Bersifat estimasi, bukan jaminan.',
      'Maksimal 1000 baris per sumber ditarik; cukup untuk skala saat ini.',
    ],
  },
  {
    icon: '📄', title: 'Laporan Bulanan (PDF)',
    desc: 'Ringkasan transaksi & aktivitas bulanan — cetak A4 dari HTML',
    roles: 'Menu khusus admin & investor (data perusahaan).',
    points: [
      'Pilih bulan laporan (default bulan lalu), lalu klik "🖨️ Unduh PDF (A4)" → di dialog cetak pilih tujuan "Save as PDF"/"Simpan sebagai PDF" dengan kertas A4.',
      'Nama file default mengikuti judul halaman: Laporan-Bulanan-Endog-YYYY-MM.pdf.',
      'Isi 2 halaman: (1) KPI, rincian pemasukan/pengeluaran, saldo bulan, grafik arus kas mingguan & produksi telur harian, tabel ringkasan mingguan; (2) produksi & populasi ayam, pakan, penjualan telur, pemodalan per pemodal, prediksi titik balik modal (payback), jumlah aktivitas tercatat, catatan.',
      'Prediksi titik balik modal di halaman 2 memakai regresi linear (OLS) atas penjualan & pengeluaran bulanan + simulasi kumulatif terhadap seluruh data terkini (tidak terikat bulan laporan): gap modal, estimasi bulan/hari + perkiraan bulan-tahun, pembanding rata-rata, proyeksi penjualan/pengeluaran/operasional per bulan, dan label kepercayaan. Estimasi matematis — bukan jaminan.',
      'Rumus sama dengan Keuangan: pemasukan = penjualan telur + kas masuk; pengeluaran = semua Biaya + kas keluar; setoran modal sudah termasuk kas masuk (tidak dihitung dua kali).',
      'Populasi ayam diambil dari register ayam (status aktif + sakit) — posisi saat laporan dicetak; rincian bulanan (awal/akhir, baru, mati) dari catatan populasi bila ada.',
    ],
  },
  {
    icon: '🏆', title: 'Produktivitas Ayam',
    desc: 'Laying rate per ekor & peringkat',
    points: [
      'Laying rate per ekor = total butir ÷ hari-hadir × 100%.',
      'Hari-hadir = dari maks(awal periode, tanggal masuk ayam) sampai hari ini.',
      'Butuh rincian per ayam di Produksi agar per-ekor terhitung; peringkat hanya ayam aktif.',
    ],
  },
  {
    icon: '👥', title: 'Pengguna',
    desc: 'Kelola akun & role',
    roles: 'KHUSUS ADMIN.',
    points: [
      'Tambah user: username, email, nama, password, role (admin/pegawai/investor).',
      'Register publik hanya menghasilkan pegawai — admin/investor dibuat di sini.',
      'Tidak bisa menghapus akun sendiri.',
    ],
  },
  {
    icon: '📋', title: 'Log Aktivitas',
    desc: 'Audit login, gagal & tulis-data',
    roles: 'KHUSUS ADMIN.',
    points: [
      'Mencatat login (termasuk GAGAL + username yang dicoba), logout, register, ganti password, CRUD user, dan semua tulis-data modul.',
      'Filter tanggal/aksi/username + Muat lagi. Login gagal berbadge merah.',
      'Tulis tanpa token valid tidak dicatat (menghindari noise).',
    ],
  },
  {
    icon: '⚙️', title: 'Pengaturan',
    desc: 'Profil, password & warna tema',
    points: [
      'Ubah nama & email sendiri (username & role tidak bisa diubah).',
      'Ganti password: wajib tahu password lama, min. 6 karakter.',
      'Warna tema (Oranye/Hijau/Biru) tersimpan di profil — ikut pindah device. Sidebar mini (ikon saja) tersimpan per browser.',
    ],
  },
];

export default function Bantuan() {
  const { user } = useAuth();
  const [open, setOpen] = useState<Section | null>(null);
  const isInvestor = user?.role === 'investor';

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHead title="📖 Bantuan Penggunaan" />
      <div className="rounded-2xl bg-brand-100 p-4 text-sm text-brand-800">
        <b>Hak akses Anda: {user?.role}</b>
        {isInvestor
          ? ' — read-only: Anda bisa melihat semua data, tombol Tambah/Ubah/Hapus disembunyikan.'
          : user?.role === 'pegawai'
            ? ' — tulis data milik sendiri; data Biaya/Kas difilter milik Anda.'
            : ' — akses penuh termasuk Pengguna & Log Aktivitas.'}
      </div>

      {/* Grid tile ala Fiori launchpad */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((s) => (
          <button
            key={s.title}
            onClick={() => setOpen(s)}
            className="group rounded-2xl bg-white p-5 text-left shadow transition hover:-translate-y-0.5 hover:shadow-lg"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-100 text-2xl transition group-hover:bg-brand-200">
              {s.icon}
            </span>
            <p className="mt-3 font-bold text-gray-900">{s.title}</p>
            <p className="mt-0.5 text-sm text-gray-500">{s.desc}</p>
            <p className="mt-2 text-xs font-medium text-brand-700">
              {s.roles ?? 'Semua role'} →
            </p>
          </button>
        ))}
      </div>
      <p className="text-center text-xs text-gray-400">
        Klik tile untuk panduan lengkap. Filter tanggal "Sampai" mencakup seharian penuh.
      </p>

      {open && (
        <Modal title={`${open.icon} ${open.title}`} onClose={() => setOpen(null)}>
          <div className="space-y-3">
            {open.roles && (
              <p className="rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-700">
                {open.roles}
              </p>
            )}
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-gray-600">
              {open.points.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
    </div>
  );
}
