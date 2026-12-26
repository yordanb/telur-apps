import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceDot,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  MONTH_NAMES, fmtDate, fmtNum, fmtRp, getDailyStats, getMonthlyStats, toISODate,
} from '../lib/api';
import type { DailyStat, MonthlyStat } from '../lib/api';
import { list } from '../lib/crud';
import { HEALTH_EVENT_LABEL, healthChickenLabel } from '../lib/health';
import type { HealthRecord } from '../lib/health';

/** Daftar tanggal YYYY-MM-DD dari start s.d. end (inklusif, kalender lokal). */
function dateRange(startISO: string, endISO: string): string[] {
  const sp = startISO.split('-').map(Number);
  const ep = endISO.split('-').map(Number);
  if (sp.length !== 3 || ep.length !== 3) return [];
  const [sy, sm, sd] = sp;
  const [ey, em, ed] = ep;
  if (![sy, sm, sd, ey, em, ed].every(Number.isFinite)) return [];
  const d = new Date(sy, sm - 1, sd);
  const endD = new Date(ey, em - 1, ed);
  if (Number.isNaN(d.getTime()) || Number.isNaN(endD.getTime()) || d > endD) return [];
  const out: string[] = [];
  while (d <= endD && out.length < 4000) {
    out.push(toISODate(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'numeric' });

const fullLabel = (iso: string) => fmtDate(`${iso}T00:00:00`);

export default function Statistik() {
  const today = new Date();
  const ago30 = new Date();
  ago30.setDate(today.getDate() - 29);

  const [start, setStart] = useState(toISODate(ago30));
  const [end, setEnd] = useState(toISODate(today));
  const [year, setYear] = useState(today.getFullYear());
  const [daily, setDaily] = useState<DailyStat[]>([]);
  const [monthly, setMonthly] = useState<MonthlyStat[]>([]);
  const [health, setHealth] = useState<HealthRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [d, m, h] = await Promise.all([
        getDailyStats(start, end),
        getMonthlyStats(year),
        // Catatan kesehatan bersifat pelengkap: gagal dimuat tidak
        // menggagalkan grafik produksi.
        list<HealthRecord>(`/chicken-health/?start_date=${start}&end_date=${end}&limit=1000`)
          .catch(() => [] as HealthRecord[]),
      ]);
      setDaily([...d].reverse());
      setMonthly([...m].sort((a, b) => a.month - b.month));
      setHealth(h);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat');
    } finally {
      setLoading(false);
    }
  }, [start, end, year]);

  useEffect(() => {
    void load();
  }, [load]);

  const t = (pick: (r: DailyStat) => number) => daily.reduce((a, r) => a + pick(r), 0);

  // Grafik tren harian: lengkapi tanggal dalam rentang yang tidak punya catatan
  // produksi dengan 0, agar hari kosong tetap terlihat pada sumbu tanggal.
  // (Tabel harian di bawah tetap hanya menampilkan tanggal yang ada catatannya.)
  const trend = useMemo(() => {
    // Peta catatan kesehatan per tanggal (YYYY-MM-DD, sama dengan kunci
    // tanggal grafik harian) untuk penanda hari ayam sakit/mati.
    const healthByDate = new Map<string, HealthRecord[]>();
    for (const h of health) {
      const key = String(h.date).slice(0, 10);
      const arr = healthByDate.get(key);
      if (arr) arr.push(h);
      else healthByDate.set(key, [h]);
    }
    const withHealth = (iso: string) => healthByDate.get(iso) ?? [];

    const dates = dateRange(start, end);
    const makePoint = (iso: string, r: DailyStat | undefined) => {
      const hs = withHealth(iso);
      return {
        t: dayLabel(iso),
        full: fullLabel(iso),
        telur: r ? r.total_eggs : 0,
        pendapatan: r ? r.sales_revenue : 0,
        ada: Boolean(r),
        health: hs,
        sickFlag: hs.some((h) => h.event_type === 'sakit' || h.event_type === 'mati') ? 1 : 0,
      };
    };

    if (dates.length === 0) {
      const points = daily.map((r) => makePoint(String(r.date).slice(0, 10), r));
      return {
        points,
        missingDays: 0,
        filled: false,
        sickDays: points.filter((p) => p.sickFlag > 0).length,
        healthEvents: points.reduce((a, p) => a + p.health.length, 0),
      };
    }
    const byDate = new Map(daily.map((r) => [String(r.date).slice(0, 10), r]));
    let missing = 0;
    const points = dates.map((iso) => {
      const r = byDate.get(iso);
      if (!r) missing++;
      return makePoint(iso, r);
    });
    return {
      points,
      missingDays: missing,
      filled: true,
      sickDays: points.filter((p) => p.sickFlag > 0).length,
      healthEvents: points.reduce((a, p) => a + p.health.length, 0),
    };
  }, [daily, start, end, health]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">📊 Statistik</h1>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl bg-white p-4 shadow">
        <label className="text-sm">
          <span className="mb-1 block text-xs text-gray-500">Dari</span>
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-1.5" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs text-gray-500">Sampai</span>
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-1.5" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs text-gray-500">Tahun (bulanan)</span>
          <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))}
            className="w-28 rounded-lg border border-gray-300 px-3 py-1.5" />
        </label>
        <button onClick={() => void load()}
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
          Tampilkan
        </button>
      </div>

      {error && <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      {loading ? (
        <p className="py-6 text-center text-gray-500">Memuat…</p>
      ) : (
        <>
          <div className="rounded-2xl bg-white p-5 shadow">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold text-gray-900">Tren harian</h2>
              <div className="text-right">
                {trend.filled && (
                  <p className="text-xs text-gray-500">
                    Semua tanggal dalam rentang ditampilkan; hari tanpa catatan produksi = 0
                    {trend.missingDays > 0 ? ` (${trend.missingDays} hari kosong)` : ''}.
                  </p>
                )}
                {trend.sickDays > 0 && (
                  <p className="text-xs font-medium text-red-600">
                    🔴 Titik merah = hari ada catatan ayam sakit/mati ({trend.sickDays} hari).
                  </p>
                )}
              </div>
            </div>
            {trend.points.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">Tidak ada data.</p>
            ) : (
              <>
              <div className="mt-4 h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trend.points} margin={{ top: 4, right: 0, bottom: 0, left: -8 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="t"
                      tick={{ fontSize: 11 }}
                      interval={trend.points.length <= 12 ? 0 : 'preserveStartEnd'}
                    />
                    <YAxis yAxisId="telur" orientation="left" tick={{ fontSize: 11 }} allowDecimals={false} />
                    <YAxis
                      yAxisId="rp"
                      orientation="right"
                      tick={{ fontSize: 11 }}
                      tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}rb` : `${v}`)}
                    />
                    <YAxis yAxisId="flag" hide domain={[0, 1]} />
                    <Tooltip
                      labelFormatter={(_, payload) => {
                        const p = payload?.[0]?.payload as
                          | { full?: string; ada?: boolean; health?: HealthRecord[] }
                          | undefined;
                        if (!p?.full) return '';
                        const base = p.ada ? p.full : `${p.full} · tidak ada catatan produksi`;
                        if (!p.health || p.health.length === 0) return base;
                        const lines = p.health.map(
                          (h) =>
                            `${HEALTH_EVENT_LABEL[h.event_type] ?? h.event_type}: ${healthChickenLabel(h)}${
                              h.symptoms ? ` — ${h.symptoms}` : ''
                            }`,
                        );
                        return (
                          <span>
                            {base}
                            <br />
                            <span className="text-red-600">Kesehatan: {lines.join('; ')}</span>
                          </span>
                        );
                      }}
                      formatter={(v, name) => [
                        name === 'Telur' ? `${fmtNum(Number(v))} butir` : fmtRp(Number(v)),
                        name,
                      ]}
                    />
                    <Legend />
                    <Bar yAxisId="telur" dataKey="telur" name="Telur" fill="rgb(var(--brand-600))" radius={[4, 4, 0, 0]} />
                    <Line yAxisId="rp" type="monotone" dataKey="pendapatan" name="Pendapatan" stroke="#16a34a" strokeWidth={2} dot={false} />
                    {trend.points
                      .filter((p) => p.sickFlag > 0)
                      .map((p) => (
                        <ReferenceDot
                          key={`sick-${p.t}`}
                          x={p.t}
                          y={0.98}
                          yAxisId="flag"
                          r={4}
                          fill="#dc2626"
                          stroke="#fff"
                          strokeWidth={1}
                        />
                      ))}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              {trend.healthEvents > 0 && (
                <p className="mt-2 text-xs text-gray-500">
                  Catatan kesehatan dalam rentang: <b>{trend.healthEvents} event</b> pada{' '}
                  {trend.points.filter((p) => p.health.length > 0).length} hari — kelola di
                  halaman Data Ayam → tab 🩺 Kesehatan.
                </p>
              )}
              </>
            )}
          </div>

          <div className="overflow-x-auto rounded-2xl bg-white shadow">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs text-gray-500">
                  <th className="px-4 py-2">Tanggal</th>
                  <th className="px-4 py-2 text-right">Telur</th>
                  <th className="px-4 py-2 text-right">Baik</th>
                  <th className="px-4 py-2 text-right">Rusak</th>
                  <th className="px-4 py-2 text-right">Biaya pakan</th>
                  <th className="px-4 py-2 text-right">Biaya lain</th>
                  <th className="px-4 py-2 text-right">Pendapatan</th>
                </tr>
              </thead>
              <tbody>
                {daily.map((r) => (
                  <tr key={r.date} className="border-t">
                    <td className="px-4 py-2">{fmtDate(r.date)}</td>
                    <td className="px-4 py-2 text-right">{fmtNum(r.total_eggs)}</td>
                    <td className="px-4 py-2 text-right">{fmtNum(r.good_eggs)}</td>
                    <td className="px-4 py-2 text-right">{fmtNum(r.bad_eggs)}</td>
                    <td className="px-4 py-2 text-right">{fmtRp(r.feed_cost)}</td>
                    <td className="px-4 py-2 text-right">{fmtRp(r.other_cost)}</td>
                    <td className="px-4 py-2 text-right">{fmtRp(r.sales_revenue)}</td>
                  </tr>
                ))}
                {daily.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-4 text-center text-gray-400">Tidak ada data.</td></tr>
                )}
              </tbody>
              {daily.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 bg-gray-50 font-semibold">
                    <td className="px-4 py-2">Total</td>
                    <td className="px-4 py-2 text-right">{fmtNum(t((r) => r.total_eggs))}</td>
                    <td className="px-4 py-2 text-right">{fmtNum(t((r) => r.good_eggs))}</td>
                    <td className="px-4 py-2 text-right">{fmtNum(t((r) => r.bad_eggs))}</td>
                    <td className="px-4 py-2 text-right">{fmtRp(t((r) => r.feed_cost))}</td>
                    <td className="px-4 py-2 text-right">{fmtRp(t((r) => r.other_cost))}</td>
                    <td className="px-4 py-2 text-right">{fmtRp(t((r) => r.sales_revenue))}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <div className="overflow-x-auto rounded-2xl bg-white shadow">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs text-gray-500">
                  <th className="px-4 py-2">Bulan {year}</th>
                  <th className="px-4 py-2 text-right">Telur</th>
                  <th className="px-4 py-2 text-right">Rata2/hari</th>
                  <th className="px-4 py-2 text-right">Pakan</th>
                  <th className="px-4 py-2 text-right">Lain</th>
                  <th className="px-4 py-2 text-right">Penjualan</th>
                  <th className="px-4 py-2 text-right">Kas +/−</th>
                </tr>
              </thead>
              <tbody>
                {monthly.map((m) => (
                  <tr key={`${m.year}-${m.month}`} className="border-t">
                    <td className="px-4 py-2">{MONTH_NAMES[m.month - 1]}</td>
                    <td className="px-4 py-2 text-right">{fmtNum(m.total_eggs)}</td>
                    <td className="px-4 py-2 text-right">{m.avg_daily_eggs}</td>
                    <td className="px-4 py-2 text-right">{fmtRp(m.total_feed_cost)}</td>
                    <td className="px-4 py-2 text-right">{fmtRp(m.total_other_cost)}</td>
                    <td className="px-4 py-2 text-right">{fmtRp(m.total_sales_revenue)}</td>
                    <td className="px-4 py-2 text-right">
                      +{fmtRp(m.total_other_income)} / −{fmtRp(m.total_other_expense)}
                    </td>
                  </tr>
                ))}
                {monthly.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-4 text-center text-gray-400">Tidak ada data.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
