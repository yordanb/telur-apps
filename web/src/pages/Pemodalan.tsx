import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';
import {
  canWrite, checkRequired, createOne, deleteOne, fromLocalInput, getOne,
  nowLocalInput, toLocalInput, updateOne,
} from '../lib/crud';
import { fmtDate, fmtRp } from '../lib/api';
import { useList } from '../hooks/useList';
import { Btn, ErrorBox, Field, FilterBar, Modal, PageHead, Pager, inputCls } from '../components/ui';

interface Capital {
  id: number;
  date: string;
  pemodal: string;
  amount: number;
  notes?: string | null;
  cash_transaction_id?: number | null;
}

interface PemodalTotal {
  pemodal: string;
  total: number;
  count: number;
}

interface Summary {
  total: number;
  count: number;
  by_pemodal: PemodalTotal[];
}

const emptyForm = () => ({
  date: nowLocalInput(), pemodal: '', amount: '', notes: '',
});

export default function Pemodalan() {
  const { user } = useAuth();
  const writable = canWrite(user);

  // Default: semua periode (setoran modal jarang, jangan disembunyikan).
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');

  const { rows, loading, loadingMore, error, hasMore, reload, loadMore } =
    useList<Capital>('/capital-injections/', {
      start_date: start || undefined,
      end_date: end || undefined,
    });

  const [summary, setSummary] = useState<Summary | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    const q = new URLSearchParams();
    if (start) q.set('start_date', start);
    if (end) q.set('end_date', end);
    const qs = q.toString();
    getOne<Summary>(`/capital-injections/summary${qs ? `?${qs}` : ''}`)
      .then((s) => { if (alive) setSummary(s); })
      .catch(() => { if (alive) setSummary(null); });
    return () => { alive = false; };
  }, [start, end, tick]);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Capital | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [formErr, setFormErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setFormErr(null);
    setShowForm(true);
  }

  function openEdit(c: Capital) {
    setEditing(c);
    setForm({
      date: toLocalInput(c.date), pemodal: c.pemodal,
      amount: String(c.amount), notes: c.notes ?? '',
    });
    setFormErr(null);
    setShowForm(true);
  }

  async function refreshAll() {
    await reload();
    setTick((t) => t + 1);
  }

  async function onSave() {
    setSaving(true);
    setFormErr(null);
    const missing = checkRequired([[form.pemodal, 'Nama pemodal']]);
    if (missing || !(Number(form.amount) > 0)) {
      setFormErr(missing ?? 'Jumlah modal harus lebih dari 0');
      setSaving(false);
      return;
    }
    try {
      const body = {
        date: fromLocalInput(form.date),
        pemodal: form.pemodal.trim(),
        amount: Number(form.amount) || 0,
        notes: form.notes || null,
      };
      if (editing) await updateOne(`/capital-injections/${editing.id}`, body);
      else await createOne('/capital-injections/', body);
      setShowForm(false);
      await refreshAll();
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(c: Capital) {
    if (!window.confirm(
      `Hapus setoran ${c.pemodal} (${fmtRp(c.amount)})?\n` +
      'Kas masuk "Setoran modal" yang dibuat otomatis ikut terhapus.',
    )) return;
    try {
      await deleteOne(`/capital-injections/${c.id}`);
      await refreshAll();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Gagal menghapus');
    }
  }

  return (
    <div className="space-y-4">
      <PageHead
        title="🏦 Pemodalan"
        action={writable && <Btn kind="primary" onClick={openCreate}>+ Catat modal</Btn>}
      />

      <div className="rounded-2xl bg-brand-100 p-4 text-sm text-brand-800">
        Catat <b>siapa pemodal</b>, <b>jumlah modal disetor</b>, dan <b>kapan disetor</b>.
        Setiap setoran otomatis masuk Kas sebagai pemasukan <b>“Setoran modal”</b>,
        jadi saldo Keuangan langsung ikut — ubah/hapus di sini ikut menyesuaikan kas.
      </div>

      <FilterBar>
        <Field label="Disetor dari">
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Sampai">
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className={inputCls} />
        </Field>
        {(start || end) && (
          <Btn onClick={() => { setStart(''); setEnd(''); }}>Tampilkan semua</Btn>
        )}
      </FilterBar>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-green-600 p-4 text-white shadow">
          <p className="text-xs opacity-80">Total modal disetor</p>
          <p className="text-2xl font-bold">{fmtRp(summary?.total ?? 0)}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow">
          <p className="text-xs text-gray-500">Jumlah setoran</p>
          <p className="text-2xl font-bold text-gray-900">{summary?.count ?? 0}×</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow">
          <p className="text-xs text-gray-500">Jumlah pemodal</p>
          <p className="text-2xl font-bold text-gray-900">{summary?.by_pemodal.length ?? 0} orang</p>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-4 shadow">
        <h2 className="font-semibold text-gray-900">Rekap per pemodal</h2>
        {!summary || summary.by_pemodal.length === 0 ? (
          <p className="mt-2 text-sm text-gray-500">Belum ada setoran pada periode ini.</p>
        ) : (
          <ul className="mt-2 divide-y text-sm">
            {summary.by_pemodal.map((p) => (
              <li key={p.pemodal} className="flex items-center justify-between gap-2 py-2">
                <span className="font-medium text-gray-800">
                  {p.pemodal} <span className="text-xs font-normal text-gray-500">· {p.count}× setor</span>
                </span>
                <span className="font-bold text-green-700">{fmtRp(p.total)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ErrorBox msg={error} />
      {loading ? (
        <p className="py-6 text-center text-gray-500">Memuat…</p>
      ) : (
        <div className="space-y-2">
          {rows.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-4 shadow">
              <div>
                <p className="font-semibold">
                  {fmtDate(c.date)} · {c.pemodal}
                  {c.cash_transaction_id ? (
                    <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                      tercatat di Kas
                    </span>
                  ) : (
                    <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
                      kas terpisah
                    </span>
                  )}
                </p>
                <p className="text-sm font-bold text-green-700">+{fmtRp(c.amount)}</p>
                {c.notes && <p className="text-sm text-gray-600">{c.notes}</p>}
              </div>
              {writable && (
                <div className="flex gap-2">
                  <Btn onClick={() => openEdit(c)}>Ubah</Btn>
                  <Btn kind="danger" onClick={() => void onDelete(c)}>Hapus</Btn>
                </div>
              )}
            </div>
          ))}
          <Pager count={rows.length} hasMore={hasMore} loadingMore={loadingMore} onMore={loadMore} />
        </div>
      )}

      {showForm && (
        <Modal title={editing ? 'Ubah catatan modal' : 'Catat modal'} onClose={() => setShowForm(false)}>
          <div className="space-y-3">
            <ErrorBox msg={formErr} />
            <Field label="Nama pemodal (wajib)">
              <input value={form.pemodal} placeholder="cth: Pak Budi"
                onChange={(e) => setForm({ ...form, pemodal: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Kapan disetor">
              <input type="datetime-local" value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Jumlah modal disetor (Rp, > 0)">
              <input type="number" min={0} step="any" value={form.amount} placeholder="cth: 5000000"
                onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Catatan (opsional)">
              <input value={form.notes} placeholder="cth: setoran awal, transfer BCA"
                onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
            </Field>
            <p className="rounded-lg bg-gray-100 px-3 py-1.5 text-xs text-gray-600">
              Otomatis membuat Kas masuk kategori “Setoran modal” sebesar jumlah di atas.
            </p>
            <Btn kind="primary" className="w-full" disabled={saving} onClick={() => void onSave()}>
              {saving ? 'Menyimpan…' : 'Simpan'}
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
