import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtDate, fmtRp, toISODate } from '../lib/api';
import { useAuth } from '../lib/auth';
import { getOne, list } from '../lib/crud';
import { ErrorBox, PageHead } from '../components/ui';

interface Sale {
  id: number;
  date: string;
  total_price: number;
}

interface Cost {
  id: number;
  date: string;
  category: string;
  description: string;
  amount: number;
}

interface Cash {
  id: number;
  date: string;
  direction: string;
  category: string;
  description: string;
  amount: number;
}

interface CapitalSummary {
  total: number;
  count: number;
  by_pemodal: { pemodal: string; total: number; count: number }[];
}

interface CompanySummary {
  balance: number;
  income: number;
  expense: number;
  income_egg: number;
  income_cash: number;
  expense_cost: number;
  expense_cash: number;
}

const PERIODS = [
  { days: 7, label: '7 hari' },
  { days: 30, label: '30 hari' },
  { days: 90, label: '90 hari' },
  { days: 0, label: 'Semua' },
];

// Meniru mobile (finance_screen.dart):
// pemasukan = penjualan telur + kas masuk;
// pengeluaran = SEMUA Biaya + kas keluar.
// Pemberian pakan tidak menyentuh kas.
export default function Keuangan() {
  const { user } = useAuth();
  // Pegawai hanya menerima data Keuangan miliknya sendiri; saldo perusahaan
  // ditampilkan terpisah dari endpoint ringkas read-only.
  const isPegawai = user?.role === 'pegawai';
  const [days, setDays] = useState(30);
  const [sales, setSales] = useState<Sale[]>([]);
  const [costs, setCosts] = useState<Cost[]>([]);
  const [cash, setCash] = useState<Cash[]>([]);
  const [capital, setCapital] = useState<CapitalSummary | null>(null);
  const [company, setCompany] = useState<CompanySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = days === 0 ? '' : `?start_date=${toISODate(
        new Date(Date.now() - (days - 1) * 86400000),
      )}&limit=1000`;
      const sumQ = days === 0 ? '' : `?start_date=${toISODate(
        new Date(Date.now() - (days - 1) * 86400000),
      )}`;
      const [s, c, k, cap, comp] = await Promise.all([
        list<Sale>(`/egg-sales/${q || '?limit=1000'}`),
        list<Cost>(`/cost-records/${q || '?limit=1000'}`),
        list<Cash>(`/cash-transactions/${q || '?limit=1000'}`),
        getOne<CapitalSummary>(`/capital-injections/summary${sumQ}`),
        getOne<CompanySummary>('/cash-transactions/company-summary'),
      ]);
      setSales(s);
      setCosts(c);
      setCash(k);
      setCapital(cap);
      setCompany(comp);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const incomeEgg = sales.reduce((a, s) => a + s.total_price, 0);
  const cashIn = cash.filter((t) => t.direction === 'masuk');
  const cashOut = cash.filter((t) => t.direction !== 'masuk');
  const incomeOther = cashIn.reduce((a, t) => a + t.amount, 0);
  const expenseCost = costs.reduce((a, c) => a + c.amount, 0);
  const expenseOther = cashOut.reduce((a, t) => a + t.amount, 0);
  const income = incomeEgg + incomeOther;
  const expense = expenseCost + expenseOther;
  const balance = income - expense;

  // Metode gap keuangan (khusus admin & investor):
  // - Seluruh pengeluaran (semua Biaya + kas keluar) dianggap dibiayai dari modal.
  // - Penjualan telur dicatat penuh sebagai pemasukan usaha, tidak dipakai menutup biaya.
  // - Gap = modal disetor − penjualan telur terkumpul (positif = belum balik modal).
  const capitalRecorded = Math.max(0, capital?.total ?? 0);
  const modal = Math.min(capitalRecorded, incomeOther); // porsi kas masuk dari setoran modal
  const kasLain = incomeOther - modal; // kas masuk non-modal (mis. ayam afkir)
  const sisaModal = modal - expense; // bisa negatif bila pengeluaran melebihi modal
  const pemasukanUsaha = incomeEgg + kasLain;
  const gap = modal - incomeEgg;
  const rasioModal = modal > 0 ? (incomeEgg / modal) * 100 : null;
  const modalTerpakaiPct = modal > 0 ? Math.min(100, (Math.min(expense, modal) / modal) * 100) : 0;

  const sumBy = (items: { category: string; amount: number }[]) => {
    const m = new Map<string, number>();
    for (const it of items) m.set(it.category, (m.get(it.category) ?? 0) + it.amount);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };

  const recent = [
    ...sales.map((s) => ({ date: s.date, label: 'Penjualan telur', amount: s.total_price })),
    ...costs.map((c) => ({ date: c.date, label: `Biaya: ${c.description}`, amount: -c.amount })),
    ...cash.map((t) => ({
      date: t.date,
      label: `Kas: ${t.description}`,
      amount: t.direction === 'masuk' ? t.amount : -t.amount,
    })),
  ]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 10);

  // Grafik harian masuk vs keluar; periode "Semua" diagregat per bulan.
  const flowData = (() => {
    const m = new Map<string, { masuk: number; keluar: number }>();
    const bucket = (iso: string) => (days === 0 ? iso.slice(0, 7) : iso.slice(0, 10));
    const add = (iso: string, masuk: number, keluar: number) => {
      const k = bucket(iso);
      const e = m.get(k) ?? { masuk: 0, keluar: 0 };
      e.masuk += masuk;
      e.keluar += keluar;
      m.set(k, e);
    };
    for (const s of sales) add(s.date, s.total_price, 0);
    for (const c of costs) add(c.date, 0, c.amount);
    for (const t of cash) {
      if (t.direction === 'masuk') add(t.date, t.amount, 0);
      else add(t.date, 0, t.amount);
    }
    return [...m.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([k, v]) => ({ t: k, ...v }));
  })();

  return (
    <div className="space-y-4">
      <PageHead title="💳 Keuangan" />
      <div className="flex flex-wrap gap-2">
        {PERIODS.map((p) => (
          <button
            key={p.days}
            onClick={() => setDays(p.days)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${
              days === p.days ? 'bg-brand-600 text-white' : 'bg-white text-gray-600 shadow'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <ErrorBox msg={error} />
      {isPegawai && (
        <>
          <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Rincian di bawah ini <b>menampilkan catatan milik Anda saja</b> (penjualan,
            biaya, dan kas yang Anda catat). Saldo perusahaan dilihat oleh admin/investor.
          </p>
          {company && (
            <div className="rounded-2xl bg-white p-5 shadow">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-gray-900">🏢 Saldo kas perusahaan</h2>
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                  ringkasan · read-only
                </span>
              </div>
              <p className={`mt-1 text-3xl font-bold ${company.balance >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                {fmtRp(company.balance)}
              </p>
              <div className="mt-2 grid gap-1 text-sm text-gray-600 sm:grid-cols-2">
                <span>Total masuk: <b className="text-gray-900">{fmtRp(company.income)}</b></span>
                <span>Total keluar: <b className="text-gray-900">{fmtRp(company.expense)}</b></span>
              </div>
              <p className="mt-2 text-xs text-gray-500">
                Seluruh data (semua waktu), tanpa rincian transaksi.
                Masuk = penjualan telur + kas masuk; keluar = semua Biaya + kas keluar.
              </p>
            </div>
          )}
        </>
      )}
      {loading ? (
        <p className="py-6 text-center text-gray-500">Memuat…</p>
      ) : (
        <>
          <div className={`rounded-2xl p-5 shadow ${balance >= 0 ? 'bg-green-600' : 'bg-red-600'} text-white`}>
            <p className="text-sm opacity-80">Saldo periode</p>
            <p className="text-3xl font-bold">{fmtRp(balance)}</p>
            <div className="mt-2 flex gap-4 text-sm">
              <span>Masuk: <b>{fmtRp(income)}</b></span>
              <span>Keluar: <b>{fmtRp(expense)}</b></span>
            </div>
          </div>

          {!isPegawai && (
            <div className="rounded-2xl bg-white p-5 shadow">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-gray-900">🧭 Gap keuangan: modal vs penjualan telur</h2>
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                  biaya dari modal · penjualan = pemasukan murni
                </span>
              </div>

              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4">
                  <p className="text-sm font-semibold text-blue-800">🏦 Modal (sumber biaya)</p>
                  <dl className="mt-2 space-y-1 text-sm">
                    <div className="flex justify-between">
                      <dt>Modal disetor</dt>
                      <dd className="font-medium">{fmtRp(modal)}</dd>
                    </div>
                    <div className="flex justify-between text-gray-600">
                      <dt>Pengeluaran (Biaya + kas keluar)</dt>
                      <dd>−{fmtRp(expense)}</dd>
                    </div>
                    <div className="flex justify-between border-t border-blue-200 pt-1 font-bold">
                      <dt>Sisa modal</dt>
                      <dd
                        className={
                          sisaModal < 0 ? 'text-red-600' : sisaModal > 0 ? 'text-blue-700' : 'text-gray-900'
                        }
                      >
                        {fmtRp(sisaModal)}
                      </dd>
                    </div>
                  </dl>
                  {modal > 0 && (
                    <div className="mt-3">
                      <div className="flex justify-between text-[11px] text-gray-500">
                        <span>Modal terpakai</span>
                        <span>{Math.round(modalTerpakaiPct)}%</span>
                      </div>
                      <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-blue-100">
                        <div className="bg-blue-500" style={{ width: `${modalTerpakaiPct}%` }} />
                      </div>
                    </div>
                  )}
                  {modal === 0 && (
                    <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                      Belum ada setoran modal pada periode ini{expense > 0 ? ' — pengeluaran belum ada sumber modalnya' : ''}.
                    </p>
                  )}
                  {sisaModal < 0 && (
                    <p className="mt-2 text-xs font-medium text-red-600">
                      Pengeluaran melebihi modal tercatat sebesar {fmtRp(-sisaModal)}.
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-green-200 bg-green-50/60 p-4">
                  <p className="text-sm font-semibold text-green-800">
                    🥚 Penjualan telur (pemasukan murni)
                  </p>
                  <dl className="mt-2 space-y-1 text-sm">
                    <div className="flex justify-between">
                      <dt>Penjualan telur</dt>
                      <dd className="font-medium">{fmtRp(incomeEgg)}</dd>
                    </div>
                    <div className="flex justify-between text-gray-600">
                      <dt>Kas masuk lain (non-modal)</dt>
                      <dd>{fmtRp(kasLain)}</dd>
                    </div>
                    <div className="flex justify-between border-t border-green-200 pt-1 font-bold">
                      <dt>Total pemasukan usaha</dt>
                      <dd className="text-green-700">{fmtRp(pemasukanUsaha)}</dd>
                    </div>
                  </dl>
                  <p className="mt-2 text-xs text-gray-500">
                    Tidak dipakai menutup biaya — seluruh biaya dibebankan ke modal.
                  </p>
                </div>
              </div>

              <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-gray-900">
                    Gap: penjualan telur terhadap modal
                  </h3>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      rasioModal == null
                        ? 'bg-gray-200 text-gray-600'
                        : rasioModal >= 100
                          ? 'bg-green-100 text-green-800'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {rasioModal == null
                      ? 'Belum ada modal'
                      : `${Math.round(rasioModal).toLocaleString('id-ID')}% dari modal`}
                  </span>
                </div>
                <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-blue-100">
                  <div
                    className="bg-green-500"
                    style={{ width: `${Math.min(100, Math.max(0, rasioModal ?? 0))}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-gray-500">
                  <span>Penjualan telur {fmtRp(incomeEgg)}</span>
                  <span>Modal disetor {fmtRp(modal)}</span>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-gray-200">
                    <p className="text-[11px] uppercase tracking-wide text-gray-500">Modal disetor</p>
                    <p className="text-base font-bold tabular-nums text-blue-700">{fmtRp(modal)}</p>
                  </div>
                  <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-gray-200">
                    <p className="text-[11px] uppercase tracking-wide text-gray-500">Penjualan telur</p>
                    <p className="text-base font-bold tabular-nums text-green-700">{fmtRp(incomeEgg)}</p>
                  </div>
                  <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-gray-200">
                    <p className="text-[11px] uppercase tracking-wide text-gray-500">
                      {gap > 0 ? 'Gap (kurang balik modal)' : 'Gap (surplus)'}
                    </p>
                    <p
                      className={`text-base font-bold tabular-nums ${
                        gap > 0 ? 'text-amber-700' : 'text-green-700'
                      }`}
                    >
                      {gap > 0 ? fmtRp(gap) : fmtRp(-gap)}
                    </p>
                  </div>
                </div>

                <p className="mt-2 text-xs text-gray-600">
                  {rasioModal == null
                    ? 'Belum ada setoran modal pada periode ini; penjualan telur tercatat sebagai pemasukan murni.'
                    : gap > 0
                      ? `Penjualan telur baru menutup ${Math.round(rasioModal).toLocaleString('id-ID')}% dari modal — masih kurang ${fmtRp(gap)} untuk balik modal.`
                      : `Penjualan telur sudah melampaui modal ${Math.round(rasioModal).toLocaleString('id-ID')}% (surplus ${fmtRp(-gap)}).`}
                </p>
              </div>

              <p className="mt-3 text-xs text-gray-500">
                Metode: seluruh pengeluaran (semua Biaya + kas keluar) dianggap dibiayai dari modal;
                penjualan telur dicatat penuh sebagai pemasukan usaha. Gap = modal disetor −
                penjualan telur (positif = belum balik modal). Posisi kas periode = sisa modal +
                pemasukan usaha = <b className="text-gray-700">{fmtRp(balance)}</b> (sama dengan
                Saldo periode). Pastikan semua setoran modal (menu Pemodalan) dan pengeluaran
                tercatat agar gap akurat.
                {capitalRecorded > modal && (
                  <>
                    {' '}
                    Catatan: setoran modal tercatat {fmtRp(capitalRecorded)}, yang masuk sebagai kas{' '}
                    {fmtRp(modal)} (selisihnya berasal dari setoran yang transaksi kasnya sudah
                    dihapus).
                  </>
                )}
              </p>
            </div>
          )}

          <div className="rounded-2xl bg-white p-5 shadow">
            <h2 className="font-semibold text-gray-900">Arus masuk vs keluar</h2>
            {flowData.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">Belum ada data.</p>
            ) : (
              <div className="mt-4 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={flowData} margin={{ top: 4, right: 4, bottom: 0, left: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="t" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}rb` : `${v}`)} />
                    <Tooltip
                      formatter={(v, name) => [
                        fmtRp(Number(v)),
                        String(name).toLowerCase() === 'masuk' ? 'Masuk' : 'Keluar',
                      ]}
                    />
                    <Legend />
                    <Bar dataKey="masuk" name="Masuk" fill="#16a34a" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="keluar" name="Keluar" fill="#dc2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">            <div className="rounded-2xl bg-white p-5 shadow">
              <h2 className="font-semibold text-green-700">Rincian pemasukan</h2>
              <dl className="mt-2 space-y-1 text-sm">
                <div className="flex justify-between"><dt>Penjualan telur</dt><dd className="font-medium">{fmtRp(incomeEgg)}</dd></div>
                {sumBy(cashIn).map(([cat, v]) => (
                  <div key={cat} className="flex justify-between text-gray-600"><dt>{cat}</dt><dd>{fmtRp(v)}</dd></div>
                ))}
              </dl>
            </div>
            <div className="rounded-2xl bg-white p-5 shadow">
              <h2 className="font-semibold text-red-600">Rincian pengeluaran</h2>
              <dl className="mt-2 space-y-1 text-sm">
                {sumBy(costs).map(([cat, v]) => (
                  <div key={cat} className="flex justify-between"><dt>Biaya {cat}</dt><dd className="font-medium">{fmtRp(v)}</dd></div>
                ))}
                {sumBy(cashOut).map(([cat, v]) => (
                  <div key={cat} className="flex justify-between text-gray-600"><dt>Kas {cat}</dt><dd>{fmtRp(v)}</dd></div>
                ))}
              </dl>
            </div>
          </div>

          {!isPegawai && (
          <div className="rounded-2xl bg-white p-5 shadow">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-gray-900">🏦 Pemodalan (modal disetor)</h2>
              <span className="font-bold text-green-700">
                {fmtRp(capital?.total ?? 0)} · {capital?.count ?? 0}× setor
              </span>
            </div>
            {!capital || capital.by_pemodal.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">
                Belum ada setoran modal pada periode ini. Catat di menu Pemodalan.
              </p>
            ) : (
              <ul className="mt-2 divide-y text-sm">
                {capital.by_pemodal.map((p) => (
                  <li key={p.pemodal} className="flex items-center justify-between py-2">
                    <span className="text-gray-700">
                      {p.pemodal} <span className="text-xs text-gray-400">· {p.count}× setor</span>
                    </span>
                    <span className="font-medium">{fmtRp(p.total)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-gray-500">
              Setoran modal sudah termasuk kas masuk “Setoran modal” pada rincian pemasukan di atas
              (tidak dihitung dua kali).
            </p>
          </div>
          )}

          <div className="rounded-2xl bg-white p-5 shadow">
            <h2 className="font-semibold text-gray-900">Arus terakhir</h2>
            <ul className="mt-2 divide-y text-sm">
              {recent.map((r, i) => (
                <li key={i} className="flex items-center justify-between py-2">
                  <span className="text-gray-600">{fmtDate(r.date)} · {r.label}</span>
                  <span className={`font-semibold ${r.amount >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                    {r.amount >= 0 ? '+' : '−'}{fmtRp(Math.abs(r.amount))}
                  </span>
                </li>
              ))}
              {recent.length === 0 && <li className="py-3 text-center text-gray-400">Tidak ada data.</li>}
            </ul>
            <p className="mt-3 text-xs text-gray-500">
              Catatan: pengeluaran = SEMUA Biaya (termasuk pembelian ayam & kandang di
              kategori operasional) + kas keluar. Setoran modal hanya menambah kas masuk;
              belanjanya dicatat di menu Biaya. Pemberian pakan mengatur stok dan tidak
              memengaruhi kas.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
