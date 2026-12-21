import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';
import {
  checkRequired, createOne, deleteOne, fileUrl, fromLocalInput, getOne,
  isAdmin, nowLocalInput, toLocalInput, updateOne, uploadPhoto,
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
  evidence_path?: string | null;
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
  // Tulis hanya admin; menu sendiri hanya tampil untuk admin & investor.
  const writable = isAdmin(user);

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
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [removeEvidence, setRemoveEvidence] = useState(false);
  // Pop-up bukti setor (tombol "Lihat bukti setor" di tiap kartu).
  const [preview, setPreview] = useState<Capital | null>(null);
  const [previewBroken, setPreviewBroken] = useState(false);

  function openPreview(c: Capital) {
    setPreviewBroken(false);
    setPreview(c);
  }

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setFormErr(null);
    setEvidenceFile(null);
    setRemoveEvidence(false);
    setShowForm(true);
  }

  function openEdit(c: Capital) {
    setEditing(c);
    setForm({
      date: toLocalInput(c.date), pemodal: c.pemodal,
      amount: String(c.amount), notes: c.notes ?? '',
    });
    setFormErr(null);
    setEvidenceFile(null);
    setRemoveEvidence(false);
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
      let savedId = editing?.id;
      if (editing) {
        await updateOne(`/capital-injections/${editing.id}`, body);
      } else {
        const created = await createOne<Capital>('/capital-injections/', body);
        savedId = created.id;
      }

      // Bukti transfer diproses setelah data tersimpan (butuh id catatan).
      if (savedId) {
        try {
          if (evidenceFile) {
            await uploadPhoto(`/capital-injections/${savedId}/evidence`, evidenceFile, 'evidence');
          } else if (editing && removeEvidence) {
            await deleteOne(`/capital-injections/${savedId}/evidence`);
          }
        } catch (e) {
          // Data sudah tersimpan: jangan ulangi create (bisa dobel).
          if (!editing) {
            const createdRow = await getOne<Capital>(`/capital-injections/${savedId}`)
              .catch(() => null);
            if (createdRow) setEditing(createdRow);
          }
          await refreshAll();
          setFormErr(
            `Data tersimpan, tetapi bukti gagal diproses: ${
              e instanceof Error ? e.message : 'gagal mengunggah'
            }`,
          );
          return;
        }
      }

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

  // Menu Pemodalan tidak tersedia untuk pegawai (juga saat URL dibuka langsung).
  if (user?.role === 'pegawai') {
    return (
      <div className="rounded-2xl bg-white p-8 text-center shadow">
        <p className="text-lg font-semibold">🔒 Khusus admin & investor</p>
        <p className="mt-1 text-sm text-gray-500">
          Menu Pemodalan tidak tersedia untuk role pegawai.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHead
        title="🏦 Pemodalan"
        action={writable && <Btn kind="primary" onClick={openCreate}>+ Catat modal</Btn>}
      />

      <div className="rounded-2xl bg-brand-100 p-4 text-sm text-brand-800">
        {writable ? (
          <>
            Catat <b>siapa pemodal</b>, <b>jumlah modal disetor</b>, dan <b>kapan disetor</b>.
            Setiap setoran otomatis masuk Kas sebagai pemasukan <b>“Setoran modal”</b>,
            jadi saldo Keuangan langsung ikut — ubah/hapus di sini ikut menyesuaikan kas.
            Lampirkan juga <b>gambar bukti transfer</b> (JPG/PNG/WebP, maks 5 MB) saat mencatat atau mengubah.
          </>
        ) : (
          <>
            Hanya <b>admin</b> yang dapat mencatat atau mengubah pemodalan. Anda tetap bisa
            melihat daftar setoran, rekap per pemodal, dan <b>bukti transfer</b> (tombol
            “Lihat bukti setor”).
          </>
        )}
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
              {(writable || c.evidence_path) && (
                <div className="flex flex-wrap gap-2">
                  {c.evidence_path && (
                    <Btn onClick={() => openPreview(c)}>🧾 Lihat bukti setor</Btn>
                  )}
                  {writable && (
                    <>
                      <Btn onClick={() => openEdit(c)}>Ubah</Btn>
                      <Btn kind="danger" onClick={() => void onDelete(c)}>Hapus</Btn>
                    </>
                  )}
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
            <Field label="Bukti transfer — gambar, opsional (JPG/PNG/WebP, maks 5 MB)">
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = '';
                  setEvidenceFile(f);
                  if (f) setRemoveEvidence(false);
                }}
                className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-600 file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-brand-700"
              />
            </Field>
            {evidenceFile ? (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-gray-100 px-3 py-2 text-xs text-gray-700">
                <span className="truncate">
                  {evidenceFile.name} · {(evidenceFile.size / 1024 / 1024).toFixed(2)} MB
                </span>
                <button type="button" className="font-semibold text-red-600" onClick={() => setEvidenceFile(null)}>
                  Batal
                </button>
              </div>
            ) : editing?.evidence_path && !removeEvidence ? (
              <div className="space-y-2">
                <img
                  src={fileUrl(editing.evidence_path)!}
                  alt="Bukti transfer"
                  className="max-h-44 rounded-lg border object-contain"
                />
                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-500">Bukti transfer tersimpan</span>
                  <button type="button" className="font-semibold text-red-600" onClick={() => setRemoveEvidence(true)}>
                    Hapus bukti
                  </button>
                </div>
              </div>
            ) : editing?.evidence_path && removeEvidence ? (
              <div className="flex items-center justify-between rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                <span>Bukti akan dihapus saat disimpan</span>
                <button type="button" className="font-semibold" onClick={() => setRemoveEvidence(false)}>
                  Urungkan
                </button>
              </div>
            ) : (
              <p className="text-xs text-gray-500">
                Belum ada bukti transfer. Pilih gambar bukti transfer (foto/screenshot struk bank).
              </p>
            )}
            <p className="rounded-lg bg-gray-100 px-3 py-1.5 text-xs text-gray-600">
              Otomatis membuat Kas masuk kategori “Setoran modal” sebesar jumlah di atas.
            </p>
            <Btn kind="primary" className="w-full" disabled={saving} onClick={() => void onSave()}>
              {saving ? 'Menyimpan…' : 'Simpan'}
            </Btn>
          </div>
        </Modal>
      )}

      {preview && preview.evidence_path && (
        <Modal
          title={`🧾 Bukti setoran — ${preview.pemodal}`}
          onClose={() => { setPreview(null); setPreviewBroken(false); }}
        >
          <div className="space-y-3">
            <p className="text-xs text-gray-600">
              Disetor {fmtDate(preview.date)} · <b className="text-green-700">+{fmtRp(preview.amount)}</b>
            </p>
            {previewBroken ? (
              <p className="rounded-lg bg-red-50 px-3 py-4 text-center text-sm text-red-600">
                Gambar bukti tidak bisa dimuat. Coba buka di tab baru di bawah.
              </p>
            ) : (
              <img
                src={fileUrl(preview.evidence_path)!}
                alt={`Bukti transfer ${preview.pemodal}`}
                className="mx-auto max-h-[70vh] w-auto max-w-full rounded-lg border object-contain"
                onError={() => setPreviewBroken(true)}
              />
            )}
            <div className="flex items-center justify-between gap-2">
              <a
                href={fileUrl(preview.evidence_path)!}
                target="_blank"
                rel="noreferrer"
                className="text-sm font-medium text-brand-700 underline"
              >
                Buka di tab baru
              </a>
              <Btn onClick={() => { setPreview(null); setPreviewBroken(false); }}>Tutup</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
