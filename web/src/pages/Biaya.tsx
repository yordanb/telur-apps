import { useState } from 'react';
import { useAuth } from '../lib/auth';
import {
  COST_CATEGORIES, OP_SUBCATEGORIES, canWrite, checkRequired, createOne, deleteOne,
  fileUrl, fromLocalInput, getOne, nowLocalInput, toLocalInput, updateOne, uploadPhoto,
} from '../lib/crud';
import { fmtDate, fmtRp, toISODate } from '../lib/api';
import { useList } from '../hooks/useList';
import { Btn, ErrorBox, Field, FilterBar, Modal, PageHead, Pager, inputCls } from '../components/ui';

interface Cost {
  id: number;
  date: string;
  category: string;
  subcategory?: string | null;
  description: string;
  amount: number;
  feed_type?: string | null;
  quantity_kg?: number | null;
  price_per_kg?: number | null;
  notes?: string | null;
  evidence_path?: string | null;
}

const emptyForm = () => ({
  date: nowLocalInput(), category: 'pakan', subcategory: OP_SUBCATEGORIES[0],
  description: '', amount: '', feed_type: '', quantity_kg: '', price_per_kg: '', notes: '',
});

export default function Biaya() {
  const { user } = useAuth();
  const writable = canWrite(user);
  const today = new Date();
  const ago = new Date();
  ago.setDate(today.getDate() - 29);
  const [start, setStart] = useState(toISODate(ago));
  const [end, setEnd] = useState(toISODate(today));
  const [catF, setCatF] = useState('');

  const { rows, loading, loadingMore, error, hasMore, reload, loadMore } =
    useList<Cost>('/cost-records/', {
      start_date: start || undefined,
      end_date: end || undefined,
      category: catF || undefined,
    });

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Cost | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [formErr, setFormErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [removeEvidence, setRemoveEvidence] = useState(false);
  const [preview, setPreview] = useState<Cost | null>(null);
  const [previewBroken, setPreviewBroken] = useState(false);

  function openPreview(c: Cost) {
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

  function openEdit(c: Cost) {
    setEditing(c);
    setForm({
      date: toLocalInput(c.date), category: c.category,
      subcategory: c.subcategory ?? OP_SUBCATEGORIES[0],
      description: c.description, amount: String(c.amount),
      feed_type: c.feed_type ?? '',
      quantity_kg: c.quantity_kg != null ? String(c.quantity_kg) : '',
      price_per_kg: c.price_per_kg != null ? String(c.price_per_kg) : '',
      notes: c.notes ?? '',
    });
    setFormErr(null);
    setEvidenceFile(null);
    setRemoveEvidence(false);
    setShowForm(true);
  }

  const isPakan = form.category === 'pakan';
  const isOp = form.category === 'operasional';
  const calcAmount = (Number(form.quantity_kg) || 0) * (Number(form.price_per_kg) || 0);

  async function onSave() {
    setSaving(true);
    setFormErr(null);
    const missing = checkRequired([
      [form.description, 'Deskripsi'],
      ...(isPakan ? [[form.feed_type, 'Jenis pakan'] as [string, string]] : []),
    ]);
    const qty = Number(form.quantity_kg) || 0;
    const price = Number(form.price_per_kg) || 0;
    const amount = Number(form.amount) || 0;
    const invalid =
      missing ??
      (isPakan
        ? qty <= 0
          ? 'Jumlah (kg) harus lebih dari 0'
          : price <= 0
            ? 'Harga/kg harus lebih dari 0'
            : null
        : amount <= 0
          ? 'Jumlah (Rp) harus lebih dari 0'
          : null);
    if (invalid) {
      setFormErr(invalid);
      setSaving(false);
      return;
    }
    try {
      const body = {
        date: fromLocalInput(form.date),
        category: form.category,
        subcategory: isOp ? form.subcategory : null,
        description: form.description.trim(),
        amount: isPakan ? calcAmount : Number(form.amount) || 0,
        feed_type: isPakan ? form.feed_type.trim() || null : null,
        quantity_kg: isPakan ? Number(form.quantity_kg) || 0 : null,
        price_per_kg: isPakan ? Number(form.price_per_kg) || 0 : null,
        notes: form.notes || null,
      };
      let savedId = editing?.id;
      if (editing) {
        await updateOne(`/cost-records/${editing.id}`, body);
      } else {
        const created = await createOne<Cost>('/cost-records/', body);
        savedId = created.id;
      }

      // Bukti belanja diproses setelah data tersimpan (butuh id transaksi).
      if (savedId) {
        try {
          if (evidenceFile) {
            await uploadPhoto(`/cost-records/${savedId}/evidence`, evidenceFile, 'evidence');
          } else if (editing && removeEvidence) {
            await deleteOne(`/cost-records/${savedId}/evidence`);
          }
        } catch (e) {
          // Data sudah tersimpan: jangan ulangi create (bisa dobel).
          if (!editing) {
            const createdRow = await getOne<Cost>(`/cost-records/${savedId}`).catch(() => null);
            if (createdRow) setEditing(createdRow);
          }
          await reload();
          setFormErr(
            `Data tersimpan, tetapi bukti gagal diproses: ${
              e instanceof Error ? e.message : 'gagal mengunggah'
            }`,
          );
          return;
        }
      }

      setShowForm(false);
      await reload();
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(c: Cost) {
    if (!window.confirm(`Hapus biaya "${c.description}" (${fmtRp(c.amount)})?`)) return;
    try {
      await deleteOne(`/cost-records/${c.id}`);
      await reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Gagal menghapus');
    }
  }

  return (
    <div className="space-y-4">
      <PageHead
        title="🧾 Biaya"
        action={writable && <Btn kind="primary" onClick={openCreate}>+ Catat biaya</Btn>}
      />
      <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Catat <b>semua uang keluar</b> di sini — termasuk <b>pembelian ayam</b> dan
        <b> kandang/peralatan</b> (pilih kategori <b>operasional</b> lalu subkategori
        “Pembelian ayam (DOC/pullet)” atau “Pembelian kandang &amp; peralatan”).
        Modal yang disetor di menu Pemodalan hanya tercatat sebagai uang masuk,
        jadi pengeluaran pembeliannya dicatat di Biaya agar saldo Keuangan akurat.
      </p>
      <FilterBar>
        <Field label="Dari">
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Sampai">
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Kategori">
          <select value={catF} onChange={(e) => setCatF(e.target.value)} className={inputCls}>
            <option value="">Semua</option>
            {COST_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
      </FilterBar>

      <ErrorBox msg={error} />
      {loading ? (
        <p className="py-6 text-center text-gray-500">Memuat…</p>
      ) : (
        <div className="space-y-2">
          {rows.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-4 shadow">
              <div>
                <p className="font-semibold">
                  {fmtDate(c.date)} · <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs">{c.category}</span>
                </p>
                <p className="text-sm text-gray-600">
                  {c.description}
                  {c.subcategory ? ` (${c.subcategory})` : ''}
                  {c.category === 'pakan' && c.feed_type ? ` · ${c.feed_type} ${c.quantity_kg} kg` : ''}
                </p>
                <p className="text-sm font-bold text-gray-900">{fmtRp(c.amount)}</p>
              </div>
              {(writable || c.evidence_path) && (
                <div className="flex flex-wrap gap-2">
                  {c.evidence_path && (
                    <Btn onClick={() => openPreview(c)}>🧾 Lihat bukti belanja</Btn>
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
        <Modal title={editing ? 'Ubah biaya' : 'Catat biaya'} onClose={() => setShowForm(false)}>
          <div className="space-y-3">
            <ErrorBox msg={formErr} />
            <Field label="Tanggal & jam">
              <input type="datetime-local" value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Kategori">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
                {COST_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            {isOp && (
              <Field label="Subkategori operasional">
                <select value={form.subcategory} onChange={(e) => setForm({ ...form, subcategory: e.target.value })} className={inputCls}>
                  {OP_SUBCATEGORIES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
            )}
            <Field label="Deskripsi">
              <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
            </Field>
            {isPakan ? (
              <>
                <Field label="Jenis pakan">
                  <input value={form.feed_type} onChange={(e) => setForm({ ...form, feed_type: e.target.value })} className={inputCls} />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Jumlah (kg)">
                    <input type="number" min={0} step="any" value={form.quantity_kg}
                      onChange={(e) => setForm({ ...form, quantity_kg: e.target.value })} className={inputCls} />
                  </Field>
                  <Field label="Harga/kg (Rp)">
                    <input type="number" min={0} step="any" value={form.price_per_kg}
                      onChange={(e) => setForm({ ...form, price_per_kg: e.target.value })} className={inputCls} />
                  </Field>
                </div>
                <p className="text-sm text-gray-600">Total otomatis: <b>{fmtRp(calcAmount)}</b></p>
              </>
            ) : (
              <Field label="Jumlah (Rp)">
                <input type="number" min={0} step="any" value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputCls} />
              </Field>
            )}
            <Field label="Catatan (opsional)">
              <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Bukti belanja — gambar, opsional (JPG/PNG/WebP, maks 5 MB)">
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
                  alt="Bukti belanja"
                  className="max-h-44 rounded-lg border object-contain"
                />
                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-500">Bukti belanja tersimpan</span>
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
                Belum ada bukti belanja. Pilih gambar (foto nota/struk/barang yang dibeli).
              </p>
            )}
            <Btn kind="primary" className="w-full" disabled={saving} onClick={() => void onSave()}>
              {saving ? 'Menyimpan…' : 'Simpan'}
            </Btn>
          </div>
        </Modal>
      )}

      {preview && preview.evidence_path && (
        <Modal
          title={`🧾 Bukti belanja — ${preview.description}`}
          onClose={() => { setPreview(null); setPreviewBroken(false); }}
        >
          <div className="space-y-3">
            <p className="text-xs text-gray-600">
              {fmtDate(preview.date)} · <b className="text-red-600">−{fmtRp(preview.amount)}</b>
              {preview.category ? ` · ${preview.category}` : ''}
            </p>
            {previewBroken ? (
              <p className="rounded-lg bg-red-50 px-3 py-4 text-center text-sm text-red-600">
                Gambar bukti tidak bisa dimuat. Coba buka di tab baru di bawah.
              </p>
            ) : (
              <img
                src={fileUrl(preview.evidence_path)!}
                alt={`Bukti belanja ${preview.description}`}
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
