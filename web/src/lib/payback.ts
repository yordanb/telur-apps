// Prediksi titik balik modal (payback) dari histori penjualan & pengeluaran bulanan.
//
// Teknik:
// 1. Agregasi bulanan (bulan kelengkapan kalender lokal) atas penjualan telur, biaya,
//    kas keluar, kas masuk non-modal, dan setoran modal.
// 2. Proyeksi penjualan & pengeluaran bulan berikutnya dengan **regresi linear
//    sederhana (OLS / kuadrat terkecil)** atas maks. 6 bulan lengkap terakhir.
//    Bila bulan lengkap < 3 (data terlalu sedikit untuk tren), dipakai rata-rata
//    (tren dianggap datar).
// 3. Pembanding konservatif: rata-rata penjualan bulanan (tanpa tren).
// 4. Titik balik modal = **simulasi kumulatif**: gap (modal − penjualan terkumpul)
//    dikurangi proyeksi penjualan tiap bulan sampai habis (maks. 5 tahun).
//
// Gap & rumus mengikuti kartu "Gap keuangan" di halaman Keuangan:
// - Modal = setoran modal yang masuk sebagai kas (min(total pemodalan, kas masuk)).
// - Balik modal = kumulatif penjualan telur >= modal disetor.
// - Pengeluaran = semua Biaya + kas keluar (dipakai untuk proyeksi impas operasional).

export interface PaybackSale {
  date: string;
  total_price: number;
}

export interface PaybackCost {
  date: string;
  amount: number;
}

export interface PaybackCash {
  date: string;
  direction: string;
  amount: number;
}

export interface PaybackCapital {
  date: string;
  amount: number;
}

export interface PaybackInput {
  sales: PaybackSale[];
  costs: PaybackCost[];
  cash: PaybackCash[];
  /** Total setoran modal tercatat (semua waktu), dari /capital-injections/summary. */
  capitalTotal: number;
  capitalList: PaybackCapital[];
}

export interface PaybackMonthPoint {
  key: string;
  label: string;
  sales: number;
  otherIn: number;
  expense: number;
  net: number;
}

export interface PaybackScenario {
  /** Proyeksi penjualan bulan depan (Rp). */
  monthlySales: number;
  /** Perubahan penjualan per bulan menurut tren (Rp); 0 untuk metode rata-rata. */
  slope: number;
  /** Perkiraan bulan menuju balik modal (bisa pecahan); null = tidak tercapai <= 5 tahun. */
  months: number | null;
  /** Perkiraan dalam hari (pendekatan bulan x 30). */
  days: number | null;
  /** Perkiraan tanggal balik modal. */
  date: Date | null;
}

export type PaybackStatus = 'no_capital' | 'no_sales' | 'already_paid' | 'ok';

export interface PaybackPrediction {
  status: PaybackStatus;
  modalTotal: number;
  salesTotal: number;
  /** Sisa gap modal yang belum tertutup penjualan (0 bila sudah lunas). */
  gap: number;
  /** Kelebihan penjualan atas modal (bila sudah balik modal). */
  surplus: number;
  /** Riwayat bulan lengkap yang dipakai sebagai dasar prediksi (maks. 6). */
  history: PaybackMonthPoint[];
  monthsUsed: number;
  confidence: 'low' | 'medium' | 'high';
  /** true bila belum ada bulan lengkap → estimasi memakai laju bulan berjalan. */
  usedPartialMonth: boolean;
  elapsedDays: number;
  salesThisMonth: number;
  trend: PaybackScenario | null;
  average: PaybackScenario | null;
  monthlyExpenseTrend: number | null;
  monthlyExpenseAvg: number | null;
  monthlyOtherInAvg: number;
  operationalSurplusTrend: number | null;
  operationalSurplusAvg: number | null;
}

const WINDOW = 6;
const HORIZON = 60; // maksimal proyeksi 5 tahun ke depan
const DAYS_PER_MONTH = 30;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Tanggal "YYYY-MM-DD" dibaca sebagai tanggal lokal (bukan UTC tengah malam). */
function toLocalDate(iso: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(iso);
}

const monthKeyOfIso = (iso: string) => {
  const d = toLocalDate(iso);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
};

const monthKeyOfDate = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;

function labelOfKey(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return `${MONTH_SHORT[m - 1] ?? m} ${y}`;
}

function addTo(map: Map<string, number>, key: string, value: number): void {
  map.set(key, (map.get(key) ?? 0) + value);
}

function linearRegression(values: number[]): { slope: number; intercept: number } {
  const n = values.length;
  let sx = 0;
  let sy = 0;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sx += i;
    sy += values[i];
    sxy += i * values[i];
    sxx += i * i;
  }
  const denom = n * sxx - sx * sx;
  const slope = denom === 0 ? 0 : (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  return { slope, intercept };
}

interface Projection {
  /** Proyeksi untuk bulan ke-k ke depan (k >= 1). */
  at: (k: number) => number;
  next: number;
  slope: number;
}

/**
 * Proyeksi bulanan.
 * - mode 'average': rata-rata datar (tidak terpengaruh fluktuasi/tren).
 * - mode 'trend': OLS minimal 3 titik; bila < 3 titik jatuh ke rata-rata.
 */
function project(values: number[], mode: 'trend' | 'average'): Projection | null {
  const n = values.length;
  if (n === 0) return null;
  if (mode === 'average' || n < 3) {
    const avg = values.reduce((a, b) => a + b, 0) / n;
    const v = Math.max(0, avg);
    return { at: () => v, next: v, slope: 0 };
  }
  const { slope, intercept } = linearRegression(values);
  const at = (k: number) => Math.max(0, intercept + slope * (n - 1 + k));
  return { at, next: at(1), slope };
}

function addMonths(base: Date, months: number): Date {
  const whole = Math.floor(months);
  const fracDays = Math.round((months - whole) * DAYS_PER_MONTH);
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setMonth(d.getMonth() + whole);
  d.setDate(d.getDate() + fracDays);
  return d;
}

function simulatePayback(
  gap: number,
  proj: Projection,
  now: Date,
): { months: number | null; days: number | null; date: Date | null } {
  if (gap <= 0) return { months: 0, days: 0, date: new Date(now) };
  let remaining = gap;
  for (let k = 1; k <= HORIZON; k++) {
    const s = proj.at(k);
    if (s <= 0) {
      // Proyeksi nol dan tren tidak naik → tidak akan pernah tertutup.
      if (proj.slope <= 0) return { months: null, days: null, date: null };
      continue;
    }
    if (remaining <= s) {
      const months = k - 1 + remaining / s;
      return {
        months,
        days: Math.round(months * DAYS_PER_MONTH),
        date: addMonths(now, months),
      };
    }
    remaining -= s;
  }
  return { months: null, days: null, date: null };
}

export function buildPaybackPrediction(
  input: PaybackInput,
  now: Date = new Date(),
): PaybackPrediction {
  const salesByMonth = new Map<string, number>();
  const costsByMonth = new Map<string, number>();
  const cashInByMonth = new Map<string, number>();
  const cashOutByMonth = new Map<string, number>();
  const capitalByMonth = new Map<string, number>();
  const dataMonths = new Set<string>();

  let salesTotal = 0;
  let cashInTotal = 0;

  for (const s of input.sales) {
    const k = monthKeyOfIso(s.date);
    addTo(salesByMonth, k, s.total_price);
    dataMonths.add(k);
    salesTotal += s.total_price;
  }
  for (const c of input.costs) {
    const k = monthKeyOfIso(c.date);
    addTo(costsByMonth, k, c.amount);
    dataMonths.add(k);
  }
  for (const t of input.cash) {
    const k = monthKeyOfIso(t.date);
    if (t.direction === 'masuk') {
      addTo(cashInByMonth, k, t.amount);
      cashInTotal += t.amount;
    } else {
      addTo(cashOutByMonth, k, t.amount);
    }
    dataMonths.add(k);
  }
  for (const ci of input.capitalList) {
    const k = monthKeyOfIso(ci.date);
    addTo(capitalByMonth, k, ci.amount);
    dataMonths.add(k);
  }

  // Kas masuk non-modal per bulan = kas masuk − setoran modal bulan itu.
  const otherInByMonth = new Map<string, number>();
  for (const [k, v] of cashInByMonth) {
    otherInByMonth.set(k, Math.max(0, v - (capitalByMonth.get(k) ?? 0)));
  }
  const expenseOf = (k: string) => (costsByMonth.get(k) ?? 0) + (cashOutByMonth.get(k) ?? 0);

  const modalTotal = Math.min(Math.max(0, input.capitalTotal), Math.max(0, cashInTotal));
  const gapRaw = modalTotal - salesTotal;

  const currentKey = monthKeyOfDate(now);
  const completeKeys = [...dataMonths].filter((k) => k < currentKey).sort();
  const windowKeys = completeKeys.slice(-WINDOW);

  const history: PaybackMonthPoint[] = windowKeys.map((k) => {
    const sales = salesByMonth.get(k) ?? 0;
    const otherIn = otherInByMonth.get(k) ?? 0;
    const expense = expenseOf(k);
    return {
      key: k,
      label: labelOfKey(k),
      sales,
      otherIn,
      expense,
      net: sales + otherIn - expense,
    };
  });

  const elapsedDays = Math.max(1, now.getDate());
  const salesThisMonth = salesByMonth.get(currentKey) ?? 0;
  const usedPartialMonth = history.length === 0;
  const monthsUsed = history.length;

  let salesSeries: number[];
  let expenseSeries: number[];
  let otherInAvg: number;

  if (!usedPartialMonth) {
    salesSeries = history.map((h) => h.sales);
    expenseSeries = history.map((h) => h.expense);
    otherInAvg = history.reduce((a, h) => a + h.otherIn, 0) / monthsUsed;
  } else {
    // Belum ada bulan lengkap: pakai laju harian bulan berjalan (diproyeksikan 30 hari).
    const scale = DAYS_PER_MONTH / elapsedDays;
    salesSeries = [salesThisMonth * scale];
    expenseSeries = [expenseOf(currentKey) * scale];
    otherInAvg = (otherInByMonth.get(currentKey) ?? 0) * scale;
  }

  const expTrendProj = project(expenseSeries, 'trend');
  const expAvgProj = project(expenseSeries, 'average');
  const otherInAvgOut = Math.max(0, otherInAvg);

  const base = {
    modalTotal,
    salesTotal,
    gap: Math.max(0, gapRaw),
    surplus: Math.max(0, -gapRaw),
    history,
    monthsUsed,
    confidence: (monthsUsed >= 6 ? 'high' : monthsUsed >= 3 ? 'medium' : 'low') as
      | 'low'
      | 'medium'
      | 'high',
    usedPartialMonth,
    elapsedDays,
    salesThisMonth,
    monthlyExpenseTrend: expTrendProj ? expTrendProj.next : null,
    monthlyExpenseAvg: expAvgProj ? expAvgProj.next : null,
    monthlyOtherInAvg: otherInAvgOut,
  };

  if (modalTotal <= 0) {
    return {
      ...base,
      status: 'no_capital',
      trend: null,
      average: null,
      operationalSurplusTrend: null,
      operationalSurplusAvg: null,
    };
  }

  if (gapRaw <= 0) {
    return {
      ...base,
      status: 'already_paid',
      trend: null,
      average: null,
      operationalSurplusTrend: null,
      operationalSurplusAvg: null,
    };
  }

  const salesTrendProj = project(salesSeries, 'trend');
  const salesAvgProj = project(salesSeries, 'average');

  const hasSalesSignal = salesSeries.some((v) => v > 0);
  const toScenario = (proj: Projection | null): PaybackScenario | null => {
    if (!proj) return null;
    const sim = simulatePayback(Math.max(0, gapRaw), proj, now);
    return {
      monthlySales: proj.next,
      slope: proj.slope,
      months: sim.months,
      days: sim.days,
      date: sim.date,
    };
  };

  const trend = toScenario(salesTrendProj);
  const average = toScenario(salesAvgProj);

  const operationalSurplusTrend =
    salesTrendProj && expTrendProj
      ? salesTrendProj.next + otherInAvgOut - expTrendProj.next
      : null;
  const operationalSurplusAvg =
    salesAvgProj && expAvgProj ? salesAvgProj.next + otherInAvgOut - expAvgProj.next : null;

  return {
    ...base,
    status: hasSalesSignal ? 'ok' : 'no_sales',
    trend,
    average,
    operationalSurplusTrend,
    operationalSurplusAvg,
  };
}

// ===== Ringkasan tampilan (dipakai halaman Keuangan & Laporan PDF) =====

export interface PaybackView {
  /** true bila tren OLS dipakai (>= 3 bulan lengkap); false → rata-rata/laju bulan berjalan. */
  useTrend: boolean;
  /** Skenario utama (tren bila cukup data, selain itu rata-rata). */
  main: PaybackScenario | null;
  /** Pembanding konservatif (rata-rata) — hanya ada bila tren dipakai. */
  alt: PaybackScenario | null;
  monthlyExpense: number | null;
  operational: number | null;
  confLabel: string;
  /** Teks dasar perhitungan, mis. "4 bulan lengkap (Agu 2026–Nov 2026)". */
  basisLabel: string;
}

export function summarizePayback(p: PaybackPrediction): PaybackView {
  const useTrend = p.monthsUsed >= 3 && !p.usedPartialMonth;
  const main = useTrend ? p.trend ?? p.average : p.average ?? p.trend;
  const alt = useTrend ? p.average : null;
  const monthlyExpense = useTrend ? p.monthlyExpenseTrend : p.monthlyExpenseAvg;
  const operational = useTrend ? p.operationalSurplusTrend : p.operationalSurplusAvg;
  const confLabel = p.usedPartialMonth
    ? 'data bulan berjalan'
    : p.confidence === 'high'
      ? `kepercayaan tinggi · ${p.monthsUsed} bln`
      : p.confidence === 'medium'
        ? `kepercayaan sedang · ${p.monthsUsed} bln`
        : `kepercayaan rendah · ${p.monthsUsed} bln`;
  const rangeLabel =
    p.history.length > 0 ? `${p.history[0].label}–${p.history[p.history.length - 1].label}` : null;
  const basisLabel = p.usedPartialMonth
    ? `laju bulan berjalan (s.d. tgl ${p.elapsedDays})`
    : `${p.monthsUsed} bulan lengkap${rangeLabel ? ` (${rangeLabel})` : ''}`;
  return {
    useTrend,
    main,
    alt,
    monthlyExpense,
    operational,
    confLabel,
    basisLabel,
  };
}
