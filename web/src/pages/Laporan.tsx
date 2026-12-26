import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from '../lib/auth';
import { fmtDate, fmtNum, fmtRp, toISODate } from '../lib/api';
import { getOne, list } from '../lib/crud';
import { buildPaybackPrediction, summarizePayback } from '../lib/payback';
import type { PaybackInput } from '../lib/payback';
import { Btn, ErrorBox, Field, FilterBar, PageHead, inputCls } from '../components/ui';

// ===== Tipe data (kontrak backend: docs/HANDOFF-WEB.md §2) =====

interface Production {
  id: number;
  date: string;
  total_eggs: number;
  good_eggs: number;
  bad_eggs: number;
  weight_avg?: number | null;
}

interface ChickenMgmt {
  id: number;
  date: string;
  total_chickens: number;
  healthy_chickens: number;
  sick_chickens: number;
  dead_chickens: number;
  new_chickens: number;
}

/** Register ayam per ekor (aset kandang bersama, status: aktif|sakit|mati|terjual). */
interface ChickenReg {
  id: number;
  code: string;
  status: string;
}

interface Feeding {
  id: number;
  date: string;
  feed_type: string;
  quantity_kg: number;
}

interface Cost {
  id: number;
  date: string;
  category: string;
  subcategory?: string | null;
  description: string;
  amount: number;
  quantity_kg?: number | null;
}

interface Sale {
  id: number;
  date: string;
  unit: string;
  quantity: number;
  price_per_unit: number;
  total_price: number;
}

interface Cash {
  id: number;
  date: string;
  direction: string;
  category: string;
  amount: number;
}

interface CapitalSummary {
  total: number;
  count: number;
  by_pemodal: { pemodal: string; total: number; count: number }[];
}

interface CapitalItem {
  id: number;
  date: string;
  amount: number;
}

interface ReportData {
  productions: Production[];
  chickens: ChickenMgmt[];
  prevChickens: ChickenMgmt[];
  latestChickens: ChickenMgmt[];
  chickenRegister: ChickenReg[];
  feedings: Feeding[];
  costs: Cost[];
  sales: Sale[];
  cash: Cash[];
  capital: CapitalSummary;
}

// ===== Konstanta & util =====

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const COST_LABELS: Record<string, string> = {
  pakan: 'Pakan',
  obat: 'Obat',
  operasional: 'Operasional',
  lainnya: 'Lainnya',
};

const pad2 = (n: number) => String(n).padStart(2, '0');
const monthKeyOf = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;

const fmtQty = (n: number) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(n);

function fmtDurasi(months: number | null, days: number | null): string {
  if (months == null) return '> 5 tahun';
  const m =
    months < 10
      ? months.toLocaleString('id-ID', { maximumFractionDigits: 1 })
      : Math.round(months).toLocaleString('id-ID');
  return `${m} bulan (± ${days ?? Math.round(months * 30)} hari)`;
}

const fmtBulanTahun = (d: Date | null) =>
  d ? d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }) : '—';

/** Nominal ringkas untuk label grafik (rb / jt). */
function fmtShort(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000_000) return `${(n / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`;
  if (a >= 1_000_000) return `${(n / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
  if (a >= 1_000) return `${Math.round(n / 1_000).toLocaleString('id-ID')} rb`;
  return fmtNum(Math.round(n));
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function localDateKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function localDayOf(iso: string, daysInMonth: number): number {
  const n = new Date(iso).getDate();
  return Math.min(daysInMonth, Math.max(1, n));
}

function groupSum<T>(
  items: T[],
  key: (item: T) => string,
  value: (item: T) => number,
): [string, number][] {
  const m = new Map<string, number>();
  for (const it of items) {
    const k = key(it);
    m.set(k, (m.get(k) ?? 0) + value(it));
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

// ===== Perhitungan laporan (rumus sama dengan halaman Keuangan) =====

function buildReport(month: string, d: ReportData) {
  const [year, mon] = month.split('-').map(Number);
  const daysInMonth = new Date(year, mon, 0).getDate();
  const now = new Date();
  const currentMonth = monthKeyOf(now);
  const elapsed =
    month === currentMonth ? now.getDate() : month < currentMonth ? daysInMonth : 0;
  const divisor = Math.max(elapsed, 1);

  const monthName = MONTHS[mon - 1] ?? month;
  const periodLabel = `${monthName} ${year}`;
  const periodRange = `1–${daysInMonth} ${monthName} ${year}`;
  const monthShort = MONTHS_SHORT[mon - 1] ?? '';

  // Produksi telur
  const totalEggs = sum(d.productions.map((p) => p.total_eggs));
  const goodEggs = sum(d.productions.map((p) => p.good_eggs));
  const badEggs = sum(d.productions.map((p) => p.bad_eggs));
  const weights = d.productions
    .map((p) => p.weight_avg)
    .filter((w): w is number => typeof w === 'number' && w > 0);
  const avgWeight = weights.length ? sum(weights) / weights.length : null;
  const prodDays = new Set(d.productions.map((p) => localDateKey(p.date))).size;
  const avgDailyGood = goodEggs / divisor;

  const dailyGood = Array.from({ length: daysInMonth }, () => 0);
  for (const p of d.productions) {
    dailyGood[localDayOf(p.date, daysInMonth) - 1] += p.good_eggs;
  }
  const maxDailyRaw = Math.max(0, ...dailyGood);
  const maxDaily = Math.max(1, maxDailyRaw);

  // Populasi ayam:
  // - Register ayam (`/chickens/`) = data per ekor yang dipakai sehari-hari;
  //   populasi hidup = status aktif + sakit. Ini sumber utama.
  // - `chicken-managements` = catatan agregat manual; dipakai untuk rincian
  //   bulanan (awal/akhir, baru, mati) dan fallback bila register kosong.
  const regAktif = d.chickenRegister.filter((c) => c.status === 'aktif').length;
  const regSakit = d.chickenRegister.filter((c) => c.status === 'sakit').length;
  const regMati = d.chickenRegister.filter((c) => c.status === 'mati').length;
  const regTerjual = d.chickenRegister.filter((c) => c.status === 'terjual').length;
  const regHidup = regAktif + regSakit;
  const hasRegister = d.chickenRegister.length > 0;

  const chickSorted = [...d.chickens].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
  const chickFirst = chickSorted[0];
  const chickLast = chickSorted[chickSorted.length - 1];
  const prevChick = d.prevChickens[0];
  const latestChick = d.latestChickens[0] ?? null;

  // Catatan populasi agregat untuk bulan terpilih.
  const monthPopEnd = d.chickens.length ? chickLast.total_chickens : null;
  const popStartApprox = d.chickens.length > 0 && !prevChick;
  const monthPopStart = d.chickens.length
    ? prevChick
      ? prevChick.total_chickens
      : chickFirst.total_chickens
    : null;
  const chickNew = sum(d.chickens.map((c) => c.new_chickens));
  const chickDead = sum(d.chickens.map((c) => c.dead_chickens));
  const monthChickSick = chickLast ? chickLast.sick_chickens : null;
  const monthChickHealthy = chickLast ? chickLast.healthy_chickens : null;

  // Sumber populasi untuk KPI: register → catatan bulan terpilih → catatan terakhir s.d. bulan itu.
  let chickSource: 'register' | 'latest' | 'monthly' | null = null;
  let popNow: number | null = null;
  let popNowHealthy: number | null = null;
  let popNowSick: number | null = null;
  if (hasRegister) {
    chickSource = 'register';
    popNow = regHidup;
    popNowHealthy = regAktif;
    popNowSick = regSakit;
  } else if (monthPopEnd != null) {
    chickSource = 'monthly';
    popNow = monthPopEnd;
    popNowHealthy = monthChickHealthy;
    popNowSick = monthChickSick;
  } else if (latestChick) {
    chickSource = 'latest';
    popNow = latestChick.total_chickens;
    popNowHealthy = latestChick.healthy_chickens;
    popNowSick = latestChick.sick_chickens;
  }
  const latestChickLabel = latestChick ? fmtDate(latestChick.date) : null;

  // Pakan
  const feedCosts = d.costs.filter((c) => c.category === 'pakan');
  const feedBoughtKg = sum(feedCosts.map((c) => c.quantity_kg ?? 0));
  const feedBoughtAmount = sum(feedCosts.map((c) => c.amount));
  const feedUsedKg = sum(d.feedings.map((f) => f.quantity_kg));

  // Penjualan telur
  const salesTotal = sum(d.sales.map((s) => s.total_price));
  const unitRows = ['butir', 'kg'].map((unit) => {
    const rows = d.sales.filter((s) => s.unit === unit);
    const qty = sum(rows.map((r) => r.quantity));
    const total = sum(rows.map((r) => r.total_price));
    return { unit, count: rows.length, qty, total, avg: qty > 0 ? total / qty : 0 };
  });

  // Biaya & kas
  const costsTotal = sum(d.costs.map((c) => c.amount));
  const costGroups = groupSum(
    d.costs,
    (c) => {
      const base = COST_LABELS[c.category] ?? c.category;
      return c.subcategory ? `${base} • ${c.subcategory}` : base;
    },
    (c) => c.amount,
  );
  const cashInRows = d.cash.filter((c) => c.direction === 'masuk');
  const cashOutRows = d.cash.filter((c) => c.direction !== 'masuk');
  const cashInTotal = sum(cashInRows.map((c) => c.amount));
  const cashOutTotal = sum(cashOutRows.map((c) => c.amount));
  const cashInGroups = groupSum(cashInRows, (c) => c.category, (c) => c.amount);
  const cashOutGroups = groupSum(cashOutRows, (c) => c.category, (c) => c.amount);

  const income = salesTotal + cashInTotal;
  const expense = costsTotal + cashOutTotal;
  const balance = income - expense;

  // Mingguan (M1 = tanggal 1–7, dst.)
  const weekCount = Math.ceil(daysInMonth / 7);
  const weeks = Array.from({ length: weekCount }, (_, i) => ({
    label: `M${i + 1}`,
    from: i * 7 + 1,
    to: Math.min(daysInMonth, i * 7 + 7),
    masuk: 0,
    keluar: 0,
    good: 0,
  }));
  const weekIdx = (day: number) => Math.min(weekCount - 1, Math.floor((day - 1) / 7));
  for (const s of d.sales) weeks[weekIdx(localDayOf(s.date, daysInMonth))].masuk += s.total_price;
  for (const c of d.costs) weeks[weekIdx(localDayOf(c.date, daysInMonth))].keluar += c.amount;
  for (const c of d.cash) {
    const w = weeks[weekIdx(localDayOf(c.date, daysInMonth))];
    if (c.direction === 'masuk') w.masuk += c.amount;
    else w.keluar += c.amount;
  }
  for (const p of d.productions) {
    weeks[weekIdx(localDayOf(p.date, daysInMonth))].good += p.good_eggs;
  }
  const maxWeek = Math.max(1, ...weeks.flatMap((w) => [w.masuk, w.keluar]));

  const pemodalRows = [...d.capital.by_pemodal].sort((a, b) => b.total - a.total);

  return {
    year,
    mon,
    daysInMonth,
    monthName,
    periodLabel,
    periodRange,
    monthShort,
    totalEggs,
    goodEggs,
    badEggs,
    avgWeight,
    prodDays,
    avgDailyGood,
    dailyGood,
    maxDaily,
    maxDailyRaw,
    monthPopStart,
    monthPopEnd,
    popStartApprox,
    chickNew,
    chickDead,
    monthChickSick,
    monthChickHealthy,
    regAktif,
    regSakit,
    regMati,
    regTerjual,
    regHidup,
    regTotal: d.chickenRegister.length,
    hasRegister,
    chickSource,
    popNow,
    popNowHealthy,
    popNowSick,
    latestChickLabel,
    feedBoughtKg,
    feedBoughtAmount,
    feedUsedKg,
    salesTotal,
    unitRows,
    costsTotal,
    costGroups,
    cashInTotal,
    cashOutTotal,
    cashInGroups,
    cashOutGroups,
    income,
    expense,
    balance,
    weeks,
    maxWeek,
    pemodalRows,
    productions: d.productions,
    feedings: d.feedings,
    sales: d.sales,
    costs: d.costs,
    cash: d.cash,
    capital: d.capital,
  };
}

// ===== Komponen kecil untuk lembar laporan =====

function ReportHeader({
  period,
  printedAt,
  username,
  role,
  page,
}: {
  period: string;
  printedAt: string;
  username: string;
  role: string;
  page: number;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b-2 border-gray-900 pb-2.5">
      <div>
        <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-gray-500">
          Endog · Peternakan Ayam
        </p>
        <h1 className="mt-0.5 text-[22px] font-bold leading-7 text-gray-900">Laporan Bulanan</h1>
        <p className="text-[12px] font-semibold text-gray-700">{period}</p>
      </div>
      <div className="text-right text-[9px] leading-4 text-gray-500">
        <p>Dicetak: {printedAt}</p>
        <p>Oleh: {username} · {role}</p>
        <p>Halaman {page} dari 2</p>
      </div>
    </div>
  );
}

function ReportFooter({ left }: { left?: string }) {
  return (
    <div className="mt-3 flex items-end justify-between gap-4 border-t border-gray-300 pt-1.5 text-[8.5px] leading-3 text-gray-500">
      <span>{left ?? 'Endog — Laporan Bulanan'}</span>
      <span className="shrink-0">Dokumen internal · dicetak dari web Endog</span>
    </div>
  );
}

function Kpi({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone?: 'green' | 'red';
}) {
  const box =
    tone === 'green'
      ? 'border-green-300 bg-green-50'
      : tone === 'red'
        ? 'border-red-300 bg-red-50'
        : 'border-gray-200 bg-white';
  const val =
    tone === 'green' ? 'text-green-700' : tone === 'red' ? 'text-red-600' : 'text-gray-900';
  return (
    <div className={`rounded-lg border p-2.5 ${box}`}>
      <p className="text-[9.5px] font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p className={`mt-0.5 text-[15px] font-bold leading-5 tabular-nums ${val}`}>{value}</p>
      <p className="mt-0.5 text-[9.5px] leading-[14px] text-gray-500">{sub}</p>
    </div>
  );
}

function Row({
  label,
  value,
  strong,
}: {
  label: ReactNode;
  value: ReactNode;
  strong?: boolean;
}) {
  return (
    <tr className="border-t border-gray-100 first:border-t-0">
      <td className="px-2.5 py-1 text-gray-600">{label}</td>
      <td
        className={`px-2.5 py-1 text-right tabular-nums ${
          strong ? 'font-bold text-gray-900' : 'text-gray-800'
        }`}
      >
        {value}
      </td>
    </tr>
  );
}

function Lembar({
  children,
  page,
}: {
  children: ReactNode;
  page: 1 | 2;
}) {
  return (
    <section
      id={`laporan-halaman-${page}`}
      className="report-sheet flex flex-col shadow-xl ring-1 ring-black/5"
    >
      {children}
    </section>
  );
}

// ===== Halaman =====

export default function Laporan() {
  const { user } = useAuth();
  const allowed = user?.role === 'admin' || user?.role === 'investor';
  const currentMonth = monthKeyOf(new Date());

  const [month, setMonth] = useState(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 1); // default: bulan lalu
    return monthKeyOf(d);
  });
  const [data, setData] = useState<ReportData | null>(null);
  const [predInput, setPredInput] = useState<PaybackInput | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Judul dokumen = nama file default saat "Save as PDF".
  useEffect(() => {
    const prev = document.title;
    document.title = `Laporan-Bulanan-Endog-${month}`;
    return () => {
      document.title = prev;
    };
  }, [month]);

  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    setLoading(true);
    setError(null);
    setData(null);

    const [y, m] = month.split('-').map(Number);
    const start = `${month}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const end = `${month}-${pad2(lastDay)}`;
    const prevEnd = toISODate(new Date(y, m - 1, 0)); // hari terakhir bulan sebelumnya
    const q = `?start_date=${start}&end_date=${end}&limit=1000`;

    (async () => {
      try {
        const [
          productions,
          chickens,
          prevChickens,
          latestChickens,
          chickenRegister,
          feedings,
          costs,
          sales,
          cash,
          capital,
        ] = await Promise.all([
          list<Production>(`/egg-productions/${q}`),
          list<ChickenMgmt>(`/chicken-managements/${q}`),
          list<ChickenMgmt>(`/chicken-managements/?end_date=${prevEnd}&limit=1`),
          list<ChickenMgmt>(`/chicken-managements/?end_date=${end}&limit=1`),
          list<ChickenReg>('/chickens/?limit=2000'),
          list<Feeding>(`/feedings/${q}`),
          list<Cost>(`/cost-records/${q}`),
          list<Sale>(`/egg-sales/${q}`),
          list<Cash>(`/cash-transactions/${q}`),
          getOne<CapitalSummary>(
            `/capital-injections/summary?start_date=${start}&end_date=${end}`,
          ),
        ]);
        if (alive) {
          setData({
            productions,
            chickens,
            prevChickens,
            latestChickens,
            chickenRegister,
            feedings,
            costs,
            sales,
            cash,
            capital,
          });
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Gagal memuat laporan');
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [month, allowed]);

  const r = useMemo(() => (data ? buildReport(month, data) : null), [data, month]);

  // Data semua waktu untuk prediksi titik balik modal (tidak terikat bulan laporan;
  // mengikuti data terkini saat laporan dicetak).
  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    (async () => {
      try {
        const [allSales, allCosts, allCash, allCapSummary, capList] = await Promise.all([
          list<Sale>('/egg-sales/?limit=1000'),
          list<Cost>('/cost-records/?limit=1000'),
          list<Cash>('/cash-transactions/?limit=1000'),
          getOne<CapitalSummary>('/capital-injections/summary'),
          list<CapitalItem>('/capital-injections/?limit=1000'),
        ]);
        if (alive) {
          setPredInput({
            sales: allSales,
            costs: allCosts,
            cash: allCash,
            capitalTotal: allCapSummary.total,
            capitalList: capList,
          });
        }
      } catch {
        if (alive) setPredInput(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [allowed]);

  const prediction = useMemo(
    () => (predInput ? buildPaybackPrediction(predInput) : null),
    [predInput],
  );
  const predView = useMemo(
    () => (prediction ? summarizePayback(prediction) : null),
    [prediction],
  );

  async function onPrint() {
    try {
      await document.fonts?.ready;
    } catch {
      /* lanjut cetak */
    }
    window.print();
  }

  if (!allowed) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center shadow">
        <p className="text-lg font-semibold">🔒 Khusus admin & investor</p>
        <p className="mt-1 text-sm text-gray-500">
          Laporan bulanan perusahaan hanya untuk role admin & investor.
        </p>
      </div>
    );
  }

  const printedAt = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="space-y-4">
      <div className="space-y-3 print:hidden">
        <PageHead title="📄 Laporan Bulanan" />
        <FilterBar>
          <Field label="Bulan laporan">
            <input
              type="month"
              value={month}
              max={currentMonth}
              onChange={(e) => {
                if (e.target.value) setMonth(e.target.value);
              }}
              className={inputCls}
            />
          </Field>
          <Btn kind="primary" onClick={onPrint} disabled={loading || !r}>
            🖨️ Unduh PDF (A4)
          </Btn>
        </FilterBar>
        <p className="text-xs text-gray-500">
          Pratinjau 2 halaman A4. Klik <b>Unduh PDF (A4)</b> → pada dialog cetak pilih tujuan{' '}
          <b>“Save as PDF” / “Simpan sebagai PDF”</b> dan kertas <b>A4</b>. Nama file default:{' '}
          <b>Laporan-Bulanan-Endog-{month}.pdf</b>.
        </p>
        <ErrorBox msg={error} />
      </div>

      {loading && (
        <p className="py-10 text-center text-sm text-gray-500 print:hidden">Memuat laporan…</p>
      )}

      {r && user && (
        <div className="report-outer overflow-x-auto pb-2 print:overflow-visible print:p-0">
          <div className="report-stack">
            {/* ================= HALAMAN 1 — RINGKASAN KEUANGAN ================= */}
            <Lembar page={1}>
              <div className="flex-1">
                <ReportHeader
                  period={`${r.periodLabel} · ${r.periodRange}`}
                  printedAt={printedAt}
                  username={user.username}
                  role={user.role}
                  page={1}
                />

                <div className="mt-3 grid grid-cols-4 gap-2">
                  <Kpi
                    label="Produksi telur"
                    value={`${fmtNum(r.goodEggs)} butir`}
                    sub={`Total ${fmtNum(r.totalEggs)} butir · rusak ${fmtNum(r.badEggs)}`}
                  />
                  <Kpi
                    label="Rata-rata / hari"
                    value={`${fmtQty(r.avgDailyGood)} butir`}
                    sub={`${r.prodDays} hari tercatat`}
                  />
                  <Kpi
                    label="Populasi ayam"
                    value={r.popNow == null ? '—' : `${fmtNum(r.popNow)} ekor`}
                    sub={
                      r.chickSource === 'register'
                        ? `Aktif ${fmtNum(r.regAktif)} · sakit ${fmtNum(r.regSakit)} (register ayam)`
                        : r.chickSource === 'latest'
                          ? `Catatan terakhir ${r.latestChickLabel ?? ''}`
                          : r.chickSource === 'monthly'
                            ? `Sehat ${fmtNum(r.popNowHealthy ?? 0)} · sakit ${fmtNum(r.popNowSick ?? 0)}`
                            : 'Belum ada data ayam'
                    }
                  />
                  <Kpi
                    label="Penjualan telur"
                    value={fmtRp(r.salesTotal)}
                    sub={`${r.sales.length} transaksi`}
                  />
                  <Kpi
                    label="Total biaya"
                    value={fmtRp(r.costsTotal)}
                    sub={`${r.costs.length} entri`}
                  />
                  <Kpi
                    label="Kas masuk lain"
                    value={fmtRp(r.cashInTotal)}
                    sub="Di luar penjualan telur"
                  />
                  <Kpi
                    label="Modal disetor"
                    value={fmtRp(r.capital.total)}
                    sub={`${r.capital.count}× setor (termasuk kas masuk)`}
                  />
                  <Kpi
                    label="Saldo bulan"
                    value={fmtRp(r.balance)}
                    sub={`Masuk ${fmtShort(r.income)} · keluar ${fmtShort(r.expense)}`}
                    tone={r.balance >= 0 ? 'green' : 'red'}
                  />
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-gray-200">
                    <h2 className="rounded-t-lg bg-green-50 px-2.5 py-1.5 text-[11px] font-bold text-green-800">
                      Rincian Pemasukan
                    </h2>
                    <table className="w-full text-[11px] leading-4">
                      <tbody>
                        <Row label="Penjualan telur" value={fmtRp(r.salesTotal)} />
                        {r.cashInGroups.map(([label, v]) => (
                          <Row key={`in-${label}`} label={`Kas: ${label}`} value={fmtRp(v)} />
                        ))}
                        {r.cashInGroups.length === 0 && (
                          <Row label="Kas masuk lain" value={fmtRp(0)} />
                        )}
                        <tr className="border-t border-gray-300 bg-gray-50 font-bold">
                          <td className="px-2.5 py-1.5">Total pemasukan</td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums text-green-700">
                            {fmtRp(r.income)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div className="rounded-lg border border-gray-200">
                    <h2 className="rounded-t-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-red-800">
                      Rincian Pengeluaran
                    </h2>
                    <table className="w-full text-[11px] leading-4">
                      <tbody>
                        {r.costGroups.map(([label, v]) => (
                          <Row key={`cost-${label}`} label={`Biaya ${label}`} value={fmtRp(v)} />
                        ))}
                        {r.cashOutGroups.map(([label, v]) => (
                          <Row key={`out-${label}`} label={`Kas: ${label}`} value={fmtRp(v)} />
                        ))}
                        {r.costGroups.length === 0 && r.cashOutGroups.length === 0 && (
                          <Row label="Belum ada pengeluaran" value={fmtRp(0)} />
                        )}
                        <tr className="border-t border-gray-300 bg-gray-50 font-bold">
                          <td className="px-2.5 py-1.5">Total pengeluaran</td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums text-red-600">
                            {fmtRp(r.expense)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div
                  className={`mt-2 flex items-center justify-between rounded-lg px-3 py-2 text-[12px] font-bold text-white ${
                    r.balance >= 0 ? 'bg-green-600' : 'bg-red-600'
                  }`}
                >
                  <span>Saldo bulan {r.periodLabel} = pemasukan − pengeluaran</span>
                  <span className="text-[15px] tabular-nums">{fmtRp(r.balance)}</span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-gray-200 p-2.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-[11px] font-bold text-gray-800">Arus Kas per Minggu</h2>
                      <div className="flex items-center gap-2 text-[8.5px] text-gray-600">
                        <span className="flex items-center gap-1">
                          <i className="inline-block h-2 w-2 rounded-sm bg-green-600" />
                          Masuk
                        </span>
                        <span className="flex items-center gap-1">
                          <i className="inline-block h-2 w-2 rounded-sm bg-red-500" />
                          Keluar
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 flex h-[128px] items-end gap-2 border-b border-gray-300 px-1">
                      {r.weeks.map((w) => (
                        <div key={w.label} className="flex h-full flex-1 flex-col items-center justify-end">
                          <div className="flex h-[96px] items-end justify-center gap-1">
                            <div
                              className="w-4 rounded-t bg-green-600"
                              style={{
                                height: `${
                                  w.masuk > 0 ? Math.max(3, (w.masuk / r.maxWeek) * 100) : 0
                                }%`,
                              }}
                              title={`${w.label}: Masuk ${fmtRp(w.masuk)}`}
                            />
                            <div
                              className="w-4 rounded-t bg-red-500"
                              style={{
                                height: `${
                                  w.keluar > 0 ? Math.max(3, (w.keluar / r.maxWeek) * 100) : 0
                                }%`,
                              }}
                              title={`${w.label}: Keluar ${fmtRp(w.keluar)}`}
                            />
                          </div>
                          <span className="mt-1 text-[9px] font-semibold leading-3 text-gray-600">
                            {w.label}
                          </span>
                          <span className="text-[8px] leading-3 text-gray-400">
                            {w.from}–{w.to}
                          </span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-1 text-[8.5px] text-gray-500">
                      Minggu tertinggi: masuk {fmtShort(Math.max(0, ...r.weeks.map((w) => w.masuk)))}{' '}
                      · keluar {fmtShort(Math.max(0, ...r.weeks.map((w) => w.keluar)))}
                    </p>
                  </div>

                  <div className="rounded-lg border border-gray-200 p-2.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-[11px] font-bold text-gray-800">
                        Produksi Telur Harian (butir baik)
                      </h2>
                      <span className="text-[8.5px] text-gray-500">
                        Maks {fmtNum(r.maxDailyRaw)} / hari
                      </span>
                    </div>
                    <div className="mt-2 flex h-[104px] items-end gap-[2px] border-b border-gray-300 px-0.5">
                      {r.dailyGood.map((v, i) => (
                        <div
                          key={i}
                          className="flex-1 rounded-t bg-amber-400"
                          style={{
                            height: `${v > 0 ? Math.max(3, (v / r.maxDaily) * 100) : 0}%`,
                          }}
                          title={`Tanggal ${i + 1}: ${fmtNum(v)} butir`}
                        />
                      ))}
                    </div>
                    <div className="mt-1 flex justify-between text-[8px] text-gray-400">
                      {[1, 5, 10, 15, 20, 25, r.daysInMonth]
                        .filter((v, i, a) => a.indexOf(v) === i)
                        .map((day) => (
                          <span key={day}>{day}</span>
                        ))}
                    </div>
                    <p className="mt-1 text-[8.5px] text-gray-500">
                      Total {fmtNum(r.goodEggs)} butir baik · rata-rata {fmtQty(r.avgDailyGood)}{' '}
                      butir/hari
                    </p>
                  </div>
                </div>

                <div className="mt-3 overflow-hidden rounded-lg border border-gray-200">
                  <table className="w-full text-[10.5px] leading-4">
                    <thead className="bg-gray-50 text-left text-gray-500">
                      <tr>
                        <th className="px-2.5 py-1 font-semibold">Minggu</th>
                        <th className="px-2.5 py-1 font-semibold">Tanggal</th>
                        <th className="px-2.5 py-1 text-right font-semibold">Masuk</th>
                        <th className="px-2.5 py-1 text-right font-semibold">Keluar</th>
                        <th className="px-2.5 py-1 text-right font-semibold">Selisih</th>
                        <th className="px-2.5 py-1 text-right font-semibold">
                          Produksi baik (butir)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.weeks.map((w) => {
                        const diff = w.masuk - w.keluar;
                        return (
                          <tr key={w.label} className="border-t border-gray-100">
                            <td className="px-2.5 py-1 font-semibold text-gray-700">{w.label}</td>
                            <td className="px-2.5 py-1 text-gray-500">
                              {w.from}–{w.to} {r.monthShort}
                            </td>
                            <td className="px-2.5 py-1 text-right tabular-nums text-green-700">
                              {fmtRp(w.masuk)}
                            </td>
                            <td className="px-2.5 py-1 text-right tabular-nums text-red-600">
                              {fmtRp(w.keluar)}
                            </td>
                            <td
                              className={`px-2.5 py-1 text-right tabular-nums ${
                                diff >= 0 ? 'text-gray-800' : 'text-red-600'
                              }`}
                            >
                              {fmtRp(diff)}
                            </td>
                            <td className="px-2.5 py-1 text-right tabular-nums">
                              {fmtNum(w.good)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <ReportFooter left="Pemasukan = penjualan telur + kas masuk · Pengeluaran = semua Biaya + kas keluar · Setoran modal sudah termasuk kas masuk" />
            </Lembar>

            {/* ================= HALAMAN 2 — AKTIVITAS & RINCIAN ================= */}
            <Lembar page={2}>
              <div className="flex-1">
                <ReportHeader
                  period={`${r.periodLabel} · ${r.periodRange}`}
                  printedAt={printedAt}
                  username={user.username}
                  role={user.role}
                  page={2}
                />

                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg border border-gray-200">
                      <h2 className="rounded-t-lg bg-gray-50 px-2.5 py-1.5 text-[11px] font-bold text-gray-800">
                        Produksi Telur
                      </h2>
                      <table className="w-full text-[11px] leading-4">
                        <tbody>
                          <Row label="Total telur" value={`${fmtNum(r.totalEggs)} butir`} />
                          <Row label="Telur baik" value={`${fmtNum(r.goodEggs)} butir`} />
                          <Row label="Telur rusak" value={`${fmtNum(r.badEggs)} butir`} />
                          <Row
                            label="Berat rata-rata"
                            value={r.avgWeight == null ? '—' : `${fmtQty(r.avgWeight)} gram`}
                          />
                          <Row label="Hari tercatat" value={`${r.prodDays} hari`} />
                          <Row
                            label="Rata-rata telur baik / hari"
                            value={`${fmtQty(r.avgDailyGood)} butir`}
                            strong
                          />
                        </tbody>
                      </table>
                    </div>

                    <div className="rounded-lg border border-gray-200">
                      <h2 className="rounded-t-lg bg-gray-50 px-2.5 py-1.5 text-[11px] font-bold text-gray-800">
                        Populasi Ayam
                      </h2>
                      {r.chickSource === 'register' ? (
                        <>
                          <table className="w-full text-[11px] leading-4">
                            <tbody>
                              <Row label="Aktif" value={`${fmtNum(r.regAktif)} ekor`} />
                              <Row label="Sakit" value={`${fmtNum(r.regSakit)} ekor`} />
                              <Row
                                label="Populasi hidup (aktif + sakit)"
                                value={`${fmtNum(r.popNow ?? 0)} ekor`}
                                strong
                              />
                              <Row label="Mati (tercatat)" value={`${fmtNum(r.regMati)} ekor`} />
                              <Row label="Terjual (tercatat)" value={`${fmtNum(r.regTerjual)} ekor`} />
                            </tbody>
                          </table>
                          <p className="border-t border-gray-100 px-2.5 py-1.5 text-[9px] leading-3 text-gray-500">
                            Sumber: register ayam ({fmtNum(r.regTotal)} terdaftar), posisi saat
                            laporan dicetak.
                            {r.monthPopEnd != null && (
                              <>
                                {' '}Catatan bulan ini: awal {fmtNum(r.monthPopStart ?? 0)} → akhir{' '}
                                {fmtNum(r.monthPopEnd)} ekor · baru +{fmtNum(r.chickNew)} · mati{' '}
                                {fmtNum(r.chickDead)}.
                              </>
                            )}
                          </p>
                        </>
                      ) : r.chickSource === 'latest' ? (
                        <>
                          <table className="w-full text-[11px] leading-4">
                            <tbody>
                              <Row
                                label="Total ayam (catatan terakhir)"
                                value={`${fmtNum(r.popNow ?? 0)} ekor`}
                                strong
                              />
                              <Row label="Sehat" value={`${fmtNum(r.popNowHealthy ?? 0)} ekor`} />
                              <Row label="Sakit" value={`${fmtNum(r.popNowSick ?? 0)} ekor`} />
                            </tbody>
                          </table>
                          <p className="border-t border-gray-100 px-2.5 py-1.5 text-[9px] leading-3 text-gray-500">
                            Sumber: catatan populasi terakhir ({r.latestChickLabel ?? '—'}); register
                            ayam belum berisi data.
                          </p>
                        </>
                      ) : r.monthPopEnd != null ? (
                        <table className="w-full text-[11px] leading-4">
                          <tbody>
                            <Row
                              label={r.popStartApprox ? 'Populasi awal bulan*' : 'Populasi awal bulan'}
                              value={`${fmtNum(r.monthPopStart ?? 0)} ekor`}
                            />
                            <Row label="Ayam baru" value={`+${fmtNum(r.chickNew)} ekor`} />
                            <Row label="Ayam mati" value={`${fmtNum(r.chickDead)} ekor`} />
                            <Row
                              label="Populasi akhir bulan"
                              value={`${fmtNum(r.monthPopEnd)} ekor`}
                              strong
                            />
                            <Row
                              label="Sehat / sakit (akhir bulan)"
                              value={`${fmtNum(r.monthChickHealthy ?? 0)} / ${fmtNum(r.monthChickSick ?? 0)} ekor`}
                            />
                          </tbody>
                        </table>
                      ) : (
                        <p className="px-2.5 py-2 text-[11px] text-gray-400">
                          Belum ada data populasi ayam (register ayam maupun catatan bulanan kosong).
                        </p>
                      )}
                    </div>
                  </div>
                  {r.chickSource === 'monthly' && r.popStartApprox && (
                    <p className="-mt-1 text-[9px] leading-3 text-gray-500">
                      * Populasi awal diambil dari catatan populasi terakhir sebelum bulan ini; bila
                      belum ada, dari catatan pertama bulan ini.
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg border border-gray-200">
                      <h2 className="rounded-t-lg bg-gray-50 px-2.5 py-1.5 text-[11px] font-bold text-gray-800">
                        Pakan
                      </h2>
                      <table className="w-full text-[11px] leading-4">
                        <tbody>
                          <Row
                            label="Pembelian pakan (Biaya)"
                            value={`${fmtQty(r.feedBoughtKg)} kg`}
                          />
                          <Row
                            label="Nilai pembelian pakan"
                            value={fmtRp(r.feedBoughtAmount)}
                          />
                          <Row
                            label="Pemberian pakan"
                            value={`${fmtQty(r.feedUsedKg)} kg`}
                          />
                          <Row
                            label="Jumlah transaksi pemberian"
                            value={`${fmtNum(r.feedings.length)}×`}
                          />
                        </tbody>
                      </table>
                    </div>

                    <div className="rounded-lg border border-gray-200">
                      <h2 className="rounded-t-lg bg-gray-50 px-2.5 py-1.5 text-[11px] font-bold text-gray-800">
                        Penjualan Telur
                      </h2>
                      {r.sales.length === 0 ? (
                        <p className="px-2.5 py-2 text-[11px] text-gray-400">
                          Belum ada penjualan telur pada bulan ini.
                        </p>
                      ) : (
                        <table className="w-full text-[11px] leading-4">
                          <thead className="text-[9px] uppercase text-gray-500">
                            <tr className="border-b border-gray-200">
                              <th className="px-2.5 py-1 text-left font-semibold">Satuan</th>
                              <th className="px-2.5 py-1 text-right font-semibold">Jumlah</th>
                              <th className="px-2.5 py-1 text-right font-semibold">Harga rata²</th>
                              <th className="px-2.5 py-1 text-right font-semibold">Total</th>
                            </tr>
                          </thead>
                          <tbody>
                            {r.unitRows
                              .filter((u) => u.count > 0)
                              .map((u) => (
                                <tr key={u.unit} className="border-b border-gray-100">
                                  <td className="px-2.5 py-1 capitalize">{u.unit}</td>
                                  <td className="px-2.5 py-1 text-right tabular-nums">
                                    {fmtQty(u.qty)}
                                  </td>
                                  <td className="px-2.5 py-1 text-right tabular-nums">
                                    {fmtRp(u.avg)}
                                  </td>
                                  <td className="px-2.5 py-1 text-right font-medium tabular-nums">
                                    {fmtRp(u.total)}
                                  </td>
                                </tr>
                              ))}
                            <tr className="bg-gray-50 font-bold">
                              <td className="px-2.5 py-1.5" colSpan={3}>
                                Total penjualan ({fmtNum(r.sales.length)} transaksi)
                              </td>
                              <td className="px-2.5 py-1.5 text-right tabular-nums text-green-700">
                                {fmtRp(r.salesTotal)}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-gray-200">
                    <h2 className="rounded-t-lg bg-gray-50 px-2.5 py-1.5 text-[11px] font-bold text-gray-800">
                      Pemodalan (Modal Disetor)
                    </h2>
                    {r.pemodalRows.length === 0 ? (
                      <p className="px-2.5 py-2 text-[11px] text-gray-400">
                        Belum ada setoran modal pada bulan ini.
                      </p>
                    ) : (
                      <table className="w-full text-[11px] leading-4">
                        <thead className="text-[9px] uppercase text-gray-500">
                          <tr className="border-b border-gray-200">
                            <th className="px-2.5 py-1 text-left font-semibold">Pemodal</th>
                            <th className="px-2.5 py-1 text-right font-semibold">Setoran</th>
                            <th className="px-2.5 py-1 text-right font-semibold">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {r.pemodalRows.map((p) => (
                            <tr key={p.pemodal} className="border-b border-gray-100">
                              <td className="px-2.5 py-1 text-gray-800">{p.pemodal}</td>
                              <td className="px-2.5 py-1 text-right tabular-nums">{p.count}×</td>
                              <td className="px-2.5 py-1 text-right font-medium tabular-nums">
                                {fmtRp(p.total)}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-gray-50 font-bold">
                            <td className="px-2.5 py-1.5" colSpan={2}>
                              Total modal disetor
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums text-green-700">
                              {fmtRp(r.capital.total)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    )}
                  </div>

                  <div className="rounded-lg border border-gray-200">
                    <div className="flex items-center justify-between rounded-t-lg bg-gray-50 px-2.5 py-1.5">
                      <h2 className="text-[11px] font-bold text-gray-800">
                        Prediksi Titik Balik Modal (Payback)
                      </h2>
                      {predView && (
                        <span className="rounded-full bg-gray-200 px-1.5 py-0.5 text-[8px] font-semibold text-gray-600">
                          {predView.confLabel}
                        </span>
                      )}
                    </div>
                    {!prediction || !predView ? (
                      <p className="px-2.5 py-2 text-[10px] text-gray-400">
                        Data prediksi belum tersedia.
                      </p>
                    ) : prediction.status === 'no_capital' ? (
                      <p className="px-2.5 py-2 text-[10.5px] text-gray-500">
                        Belum ada setoran modal tercatat — prediksi titik balik modal belum bisa
                        dihitung.
                      </p>
                    ) : prediction.status === 'no_sales' ? (
                      <p className="px-2.5 py-2 text-[10.5px] text-gray-500">
                        Belum ada data penjualan telur untuk memproyeksikan titik balik modal.
                      </p>
                    ) : prediction.status === 'already_paid' ? (
                      <p className="px-2.5 py-2 text-[10.5px] text-gray-700">
                        <b className="text-green-700">Modal sudah tertutup penjualan telur.</b>{' '}
                        Total penjualan {fmtRp(prediction.salesTotal)} melampaui modal disetor{' '}
                        {fmtRp(prediction.modalTotal)} sebesar {fmtRp(prediction.surplus)}.
                      </p>
                    ) : (
                      <div className="p-2.5">
                        <div className="grid grid-cols-3 gap-2">
                          <div className="rounded border border-amber-200 bg-amber-50 px-2 py-1.5">
                            <p className="text-[8.5px] font-semibold uppercase tracking-wide text-gray-500">
                              Gap saat ini
                            </p>
                            <p className="text-[13px] font-bold leading-5 tabular-nums text-amber-700">
                              {fmtRp(prediction.gap)}
                            </p>
                            <p className="text-[8.5px] leading-3 text-gray-500">
                              Modal {fmtRp(prediction.modalTotal)} − penjualan{' '}
                              {fmtRp(prediction.salesTotal)}
                            </p>
                          </div>
                          <div className="rounded border border-gray-300 bg-gray-50 px-2 py-1.5">
                            <p className="text-[8.5px] font-semibold uppercase tracking-wide text-gray-500">
                              Perkiraan balik modal{' '}
                              {predView.useTrend ? '(tren OLS)' : '(rata-rata)'}
                            </p>
                            {predView.main && predView.main.months != null ? (
                              <>
                                <p className="text-[13px] font-bold leading-5 tabular-nums text-gray-900">
                                  {fmtDurasi(predView.main.months, predView.main.days)}
                                </p>
                                <p className="text-[8.5px] leading-3 text-gray-500">
                                  sekitar {fmtBulanTahun(predView.main.date)}
                                </p>
                              </>
                            ) : (
                              <>
                                <p className="text-[13px] font-bold leading-5 text-red-600">
                                  &gt; 5 tahun
                                </p>
                                <p className="text-[8.5px] leading-3 text-gray-500">
                                  proyeksi {fmtRp(predView.main?.monthlySales ?? 0)}/bln
                                </p>
                              </>
                            )}
                          </div>
                          <div className="rounded border border-gray-200 bg-white px-2 py-1.5">
                            <p className="text-[8.5px] font-semibold uppercase tracking-wide text-gray-500">
                              {predView.alt
                                ? `Pembanding: rata-rata ${prediction.monthsUsed} bln`
                                : 'Proyeksi penjualan'}
                            </p>
                            {predView.alt ? (
                              predView.alt.months != null ? (
                                <>
                                  <p className="text-[13px] font-bold leading-5 tabular-nums text-gray-900">
                                    {fmtDurasi(predView.alt.months, predView.alt.days)}
                                  </p>
                                  <p className="text-[8.5px] leading-3 text-gray-500">
                                    {fmtRp(predView.alt.monthlySales)}/bln
                                  </p>
                                </>
                              ) : (
                                <>
                                  <p className="text-[13px] font-bold leading-5 text-red-600">
                                    &gt; 5 tahun
                                  </p>
                                  <p className="text-[8.5px] leading-3 text-gray-500">
                                    rata-rata {fmtRp(predView.alt.monthlySales)}/bln
                                  </p>
                                </>
                              )
                            ) : (
                              <>
                                <p className="text-[13px] font-bold leading-5 tabular-nums text-gray-900">
                                  {fmtRp(predView.main?.monthlySales ?? 0)}/bln
                                </p>
                                <p className="text-[8.5px] leading-3 text-gray-500">
                                  dasar {predView.basisLabel}
                                </p>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[9.5px] text-gray-600">
                          <span>
                            Proyeksi penjualan:{' '}
                            <b className="text-gray-900">
                              {fmtRp(predView.main?.monthlySales ?? 0)}/bln
                            </b>
                          </span>
                          <span>
                            Pengeluaran:{' '}
                            <b className="text-gray-900">
                              {fmtRp(predView.monthlyExpense ?? 0)}/bln
                            </b>
                          </span>
                          <span>
                            Operasional:{' '}
                            <b
                              className={
                                (predView.operational ?? 0) >= 0
                                  ? 'text-green-700'
                                  : 'text-red-600'
                              }
                            >
                              {(predView.operational ?? 0) >= 0 ? '+' : '−'}
                              {fmtRp(Math.abs(predView.operational ?? 0))}/bln
                            </b>{' '}
                            ({(predView.operational ?? 0) >= 0 ? 'surplus' : 'defisit, masih membakar modal'})
                          </span>
                        </div>

                        <p className="mt-1 text-[8.5px] leading-3 text-gray-500">
                          Teknik: regresi linear kuadrat terkecil (OLS) + simulasi kumulatif; dasar{' '}
                          {predView.basisLabel}, memakai seluruh data s.d. laporan dicetak (tidak
                          terikat bulan laporan). Balik modal = kumulatif penjualan telur ≥ modal
                          disetor. Estimasi matematis, bukan jaminan.
                        </p>
                      </div>
                    )}
                  </div>

                  <div>
                    <h2 className="text-[11px] font-bold text-gray-800">
                      Aktivitas Tercatat Bulan Ini
                    </h2>
                    <div className="mt-1.5 grid grid-cols-6 gap-2">
                      {(
                        [
                          ['Produksi telur', r.productions.length],
                          ['Pemberian pakan', r.feedings.length],
                          ['Penjualan telur', r.sales.length],
                          ['Biaya', r.costs.length],
                          ['Transaksi kas', r.cash.length],
                          ['Setoran modal', r.capital.count],
                        ] as [string, number][]
                      ).map(([label, n]) => (
                        <div
                          key={label}
                          className="rounded-lg border border-gray-200 bg-gray-50 px-2 py-1.5 text-center"
                        >
                          <p className="text-[14px] font-bold leading-5 tabular-nums text-gray-900">
                            {fmtNum(n)}
                          </p>
                          <p className="text-[8.5px] leading-3 text-gray-500">{label} (entri)</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-lg bg-gray-50 p-2.5 text-[9.5px] leading-4 text-gray-500">
                    <p className="font-bold text-gray-600">Catatan</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      <li>
                        Data dihitung dari catatan aplikasi Endog untuk periode {r.periodRange};
                        rumus mengikuti halaman Keuangan.
                      </li>
                      <li>
                        Pemberian pakan hanya mengatur stok dan tidak memengaruhi kas; pembelian
                        pakan tercatat di Biaya kategori Pakan.
                      </li>
                      <li>
                        Setoran modal sudah termasuk dalam kas masuk (“Setoran modal”) dan
                        ditampilkan terpisah agar tidak dihitung dua kali.
                      </li>
                      <li>
                        Populasi ayam diambil dari <b>register ayam</b> (status aktif + sakit) — posisi
                        saat laporan dicetak; catatan populasi harian (bila ada) menjadi pelengkap.
                      </li>
                      <li>
                        Prediksi titik balik modal memakai regresi linear (OLS) atas penjualan
                        &amp; pengeluaran bulanan + simulasi kumulatif terhadap seluruh data
                        terkini; bersifat estimasi matematis, bukan jaminan.
                      </li>
                      <li>
                        Laporan berisi data perusahaan (semua pengguna) dan hanya tersedia untuk
                        role admin &amp; investor.
                      </li>
                    </ul>
                  </div>
                </div>
              </div>

              <ReportFooter left={`Endog — Laporan Bulanan ${r.periodLabel} · ${r.periodRange}`} />
            </Lembar>
          </div>
        </div>
      )}
    </div>
  );
}
