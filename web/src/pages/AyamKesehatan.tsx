import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';
import {
  canWrite, checkRequired, createOne, deleteOne, fromLocalInput, isAdmin, list,
  nowLocalInput, toLocalInput, updateOne,
} from '../lib/crud';
import { fmtDate } from '../lib/api';
import { useList } from '../hooks/useList';
import { Btn, ErrorBox, Field, FilterBar, Modal, Pager, inputCls } from '../components/ui';
import {
  HEALTH_EVENTS, HEALTH_EVENT_BADGE, HEALTH_EVENT_ICON, HEALTH_EVENT_LABEL,
  HEALTH_EVENT_STATUS, fmtDateTime, healthChickenLabel,
} from '../lib/health';
import type { HealthRecord } from '../lib/health';

interface ChickenOption {
  id: number;
  code: string;
  name?: string | null;
  status: string;
}

const STATUS_AFTER_LABEL: Record<string, string> = {
  sakit: 'sakit',
  aktif: 'aktif',
  mati: 'mati',
};

const emptyForm = () => ({
  date: nowLocalInput(),
  event_type: 'sakit',
  chicken_id: '',
  chicken_name: '',
  symptoms: '',
  treatment: '',
  notes: '',
});

/** Tab Riwayat Kesehatan Ayam di halaman Data Ayam (event: sakit/pengobatan/pulih/mati). */
export function KesehatanTab() {
  const { user } = useAuth();
  const writable = canWrite(user);
  const admin = isAdmin(user);

  const [chickenF, setChickenF] = useState('');
  const [eventF, setEventF] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');

  const { rows, loading, loadingMore, error, hasMore, reload, loadMore } =
    useList<HealthRecord>('/chicken-health/', {
      chicken_id: chickenF || undefined,
      event_type: eventF || undefined,
      start_date: start || undefined,
      end_date: end || undefined,
    }, 50);

  const [chickens, setChickens] = useState<ChickenOption[]>([]);
  const loadChickens = useCallback(async () => {
    try {
      setChickens(await list<ChickenOption>('/chickens/?limit=2000'));
    } catch {
      setChickens([]);
    }
  }, []);

  useEffect(() => {
    void loadChickens();
  }, [loadChickens]);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<HealthRecord | null>(null);
  const [form, setForm] = useState(emptyForm());
  // Create bisa untuk beberapa ayam sekaligus (satu catatan per ayam).
  const [chickenIds, setChickenIds] = useState<number[]>([]);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const chickenById = (id: string) =>
    chickens.find((c) => String(c.id) === id) ?? null;
  const selectedChicken = chickenById(form.chicken_id);
  const selectedChickens = chickens.filter((c) => chickenIds.includes(c.id));
  const createSingle = selectedChickens.length === 1 ? selectedChickens[0] : null;
  const statusAfter = HEALTH_EVENT_STATUS[form.event_type];

  function toggleChicken(id: number) {
    setChickenIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setChickenIds([]);
    setFormErr(null);
    setNotice(null);
    setShowForm(true);
    void loadChickens();
  }

  function openEdit(h: HealthRecord) {
    setEditing(h);
    setChickenIds([]);
    setNotice(null);
    const linked = h.chicken_id != null ? String(h.chicken_id) : '';
    setForm({
      date: toLocalInput(h.date),
      event_type: h.event_type,
      chicken_id: linked,
      // Tanpa ayam tertaut → label bebas; ayam yang sudah dihapus tetap terbaca
      // lewat snapshot kode/nama sebagai label.
      chicken_name: linked
        ? ''
        : ([h.chicken_code, h.chicken_name].filter(Boolean).join(' · ') || ''),
      symptoms: h.symptoms ?? '',
      treatment: h.treatment ?? '',
      notes: h.notes ?? '',
    });
    setFormErr(null);
    setShowForm(true);
    void loadChickens();
  }

  async function onSave() {
    setFormErr(null);
    const missing = checkRequired([[form.date, 'Tanggal & jam']]);
    if (missing) {
      setFormErr(missing);
      return;
    }
    setSaving(true);
    try {
      const base = {
        date: fromLocalInput(form.date),
        event_type: form.event_type,
        symptoms: form.symptoms.trim() || null,
        treatment: form.treatment.trim() || null,
        notes: form.notes.trim() || null,
      };
      if (editing) {
        await updateOne<HealthRecord>(`/chicken-health/${editing.id}`, {
          ...base,
          chicken_id: form.chicken_id ? Number(form.chicken_id) : null,
          chicken_name: form.chicken_id ? null : (form.chicken_name.trim() || null),
        });
        setNotice('Catatan kesehatan diperbarui.');
      } else if (chickenIds.length > 1) {
        // Satu event yang sama untuk beberapa ayam → server membuat satu
        // catatan per ayam agar status register & riwayat tiap ekor akurat.
        await createOne<HealthRecord[]>('/chicken-health/bulk', {
          ...base,
          chicken_ids: chickenIds,
        });
        setNotice(
          `${chickenIds.length} catatan kesehatan dibuat (satu per ayam) dengan detail yang sama.`,
        );
      } else {
        const chickenId = chickenIds[0] ?? null;
        await createOne<HealthRecord>('/chicken-health/', {
          ...base,
          chicken_id: chickenId,
          chicken_name: chickenId ? null : (form.chicken_name.trim() || null),
        });
        setNotice('Catatan kesehatan disimpan.');
      }
      setShowForm(false);
      await reload();
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(h: HealthRecord) {
    if (!window.confirm(`Hapus catatan ${HEALTH_EVENT_LABEL[h.event_type] ?? h.event_type} ${healthChickenLabel(h)} (${fmtDate(h.date)})?`)) return;
    try {
      await deleteOne(`/chicken-health/${h.id}`);
      await reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Gagal menghapus');
    }
  }

  return (
    <div className="space-y-4">
      <FilterBar>
        <Field label="Ayam">
          <select value={chickenF} onChange={(e) => setChickenF(e.target.value)} className={inputCls}>
            <option value="">Semua ayam</option>
            {chickens.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}{c.name ? ` · ${c.name}` : ''}{c.status !== 'aktif' ? ` (${c.status})` : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Event">
          <select value={eventF} onChange={(e) => setEventF(e.target.value)} className={inputCls}>
            <option value="">Semua event</option>
            {HEALTH_EVENTS.map((ev) => (
              <option key={ev} value={ev}>{HEALTH_EVENT_LABEL[ev]}</option>
            ))}
          </select>
        </Field>
        <Field label="Dari">
          <input type="date" value={start} max={end || undefined}
            onChange={(e) => setStart(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Sampai">
          <input type="date" value={end} min={start || undefined}
            onChange={(e) => setEnd(e.target.value)} className={inputCls} />
        </Field>
        {writable && <Btn kind="primary" onClick={openCreate}>+ Catat event</Btn>}
      </FilterBar>

      <p className="text-xs text-gray-500">
        Riwayat disusun dari <b>data terakhir</b> (event terbaru di atas). Event
        <b> sakit/pulih/mati</b> yang terbaru untuk seekor ayam otomatis menyesuaikan status ayam
        di tab Register.
      </p>

      {notice && (
        <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>
      )}

      <ErrorBox msg={error} />
      {loading ? (
        <p className="py-6 text-center text-gray-500">Memuat…</p>
      ) : (
        <div className="space-y-2">
          {rows.map((h) => {
            const label = HEALTH_EVENT_LABEL[h.event_type] ?? h.event_type;
            const canDelete = admin || (user != null && h.user_id === user.id);
            return (
              <div key={h.id} className="rounded-2xl bg-white p-4 shadow">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-3">
                    <span className="text-2xl leading-7">{HEALTH_EVENT_ICON[h.event_type] ?? '🩺'}</span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${HEALTH_EVENT_BADGE[h.event_type] ?? 'bg-gray-200 text-gray-700'}`}>
                          {label}
                        </span>
                        <span className="font-semibold text-gray-900">{healthChickenLabel(h)}</span>
                        {h.chicken_id == null && (
                          <span className="text-xs text-gray-400">tanpa ayam tertentu</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-gray-500">{fmtDateTime(h.date)}</p>
                      {h.symptoms && (
                        <p className="mt-1 text-sm text-gray-700">
                          <span className="text-gray-500">Gejala:</span> {h.symptoms}
                        </p>
                      )}
                      {h.treatment && (
                        <p className="text-sm text-gray-700">
                          <span className="text-gray-500">Tindakan:</span> {h.treatment}
                        </p>
                      )}
                      {h.notes && <p className="mt-0.5 text-sm italic text-gray-500">{h.notes}</p>}
                    </div>
                  </div>
                  {writable && (
                    <div className="flex gap-2">
                      <Btn onClick={() => openEdit(h)}>Ubah</Btn>
                      {canDelete && <Btn kind="danger" onClick={() => void onDelete(h)}>Hapus</Btn>}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <Pager count={rows.length} hasMore={hasMore} loadingMore={loadingMore} onMore={loadMore} />
        </div>
      )}

      {showForm && (
        <Modal
          title={editing ? 'Ubah catatan kesehatan' : 'Catat riwayat kesehatan'}
          onClose={() => setShowForm(false)}
        >
          <div className="space-y-3">
            <ErrorBox msg={formErr} />
            <div className="grid grid-cols-2 gap-2">
              <Field label="Tanggal & jam">
                <input type="datetime-local" value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
              </Field>
              <Field label="Event">
                <select value={form.event_type}
                  onChange={(e) => setForm({ ...form, event_type: e.target.value })} className={inputCls}>
                  {HEALTH_EVENTS.map((ev) => (
                    <option key={ev} value={ev}>{HEALTH_EVENT_LABEL[ev]}</option>
                  ))}
                </select>
              </Field>
            </div>
            {editing ? (
              <>
                <Field label="Ayam (register)">
                  <select value={form.chicken_id}
                    onChange={(e) => setForm({ ...form, chicken_id: e.target.value })} className={inputCls}>
                    <option value="">— Kandang / umum (tanpa ayam tertentu) —</option>
                    {chickens.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code}{c.name ? ` · ${c.name}` : ''} (status: {c.status})
                      </option>
                    ))}
                  </select>
                </Field>
                {selectedChicken ? (
                  statusAfter ? (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Status <b>{selectedChicken.code}{selectedChicken.name ? ` · ${selectedChicken.name}` : ''}</b>{' '}
                      di Register otomatis menjadi <b>{STATUS_AFTER_LABEL[statusAfter] ?? statusAfter}</b>{' '}
                      bila event ini yang terbaru untuk ayam tersebut.
                    </p>
                  ) : (
                    <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
                      Event pengobatan tidak mengubah status ayam di Register.
                    </p>
                  )
                ) : (
                  <Field label="Keterangan ayam / kandang (opsional)">
                    <input value={form.chicken_name} placeholder="mis. 3 ekor di kandang B"
                      onChange={(e) => setForm({ ...form, chicken_name: e.target.value })} className={inputCls} />
                  </Field>
                )}
              </>
            ) : (
              <>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-medium text-gray-600">
                      Ayam register — bisa pilih lebih dari satu
                    </span>
                    <span className="text-xs text-gray-500">
                      {chickenIds.length > 0
                        ? `${chickenIds.length} ayam dipilih`
                        : 'tanpa ayam tertentu'}
                    </span>
                  </div>
                  <div className="max-h-48 overflow-y-auto rounded-lg border border-gray-200">
                    <label className="flex cursor-pointer items-start gap-2 border-b border-gray-100 px-3 py-2 text-sm hover:bg-gray-50">
                      <input type="checkbox" checked={chickenIds.length === 0}
                        onChange={() => setChickenIds([])} className="mt-0.5" />
                      <span>— Tanpa ayam tertentu (kandang / umum) —</span>
                    </label>
                    {chickens.map((c) => (
                      <label key={c.id}
                        className="flex cursor-pointer items-start gap-2 px-3 py-2 text-sm hover:bg-gray-50">
                        <input type="checkbox" checked={chickenIds.includes(c.id)}
                          onChange={() => toggleChicken(c.id)} className="mt-0.5" />
                        <span>
                          {c.code}{c.name ? ` · ${c.name}` : ''}{' '}
                          <span className="text-xs text-gray-400">(status: {c.status})</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  {selectedChickens.length === 0 && (
                    <p className="mt-1 text-xs text-gray-500">
                      Tidak ada ayam di register yang dipilih → catatan dicatat sebagai kandang /
                      umum dengan keterangan bebas di bawah.
                    </p>
                  )}
                </div>
                {selectedChickens.length > 1 ? (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <b>{selectedChickens.length} catatan</b> akan dibuat sekaligus (satu per ayam)
                    dengan tanggal & detail yang sama:{' '}
                    {selectedChickens.map((c) => c.code).join(', ')}.
                    {statusAfter
                      ? ` Status ${STATUS_AFTER_LABEL[statusAfter] ?? statusAfter} diterapkan ke tiap ayam bila event ini yang terbaru untuknya.`
                      : ' Event pengobatan tidak mengubah status ayam di Register.'}
                  </p>
                ) : createSingle ? (
                  statusAfter ? (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Status <b>{createSingle.code}{createSingle.name ? ` · ${createSingle.name}` : ''}</b>{' '}
                      di Register otomatis menjadi <b>{STATUS_AFTER_LABEL[statusAfter] ?? statusAfter}</b>{' '}
                      bila event ini yang terbaru untuk ayam tersebut.
                    </p>
                  ) : (
                    <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
                      Event pengobatan tidak mengubah status ayam di Register.
                    </p>
                  )
                ) : (
                  <Field label="Keterangan ayam / kandang (opsional)">
                    <input value={form.chicken_name} placeholder="mis. 3 ekor di kandang B"
                      onChange={(e) => setForm({ ...form, chicken_name: e.target.value })} className={inputCls} />
                  </Field>
                )}
              </>
            )}
            <Field label="Gejala / keluhan">
              <textarea rows={2} value={form.symptoms}
                placeholder="mis. lemas, nafsu makan turun, diare"
                onChange={(e) => setForm({ ...form, symptoms: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Tindakan / obat (opsional)">
              <input value={form.treatment} placeholder="mis. vitamin + antibiotik, dipisah kandang"
                onChange={(e) => setForm({ ...form, treatment: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Catatan (opsional)">
              <input value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
            </Field>
            <Btn kind="primary" className="w-full" disabled={saving} onClick={() => void onSave()}>
              {saving
                ? 'Menyimpan…'
                : !editing && chickenIds.length > 1
                  ? `Simpan ${chickenIds.length} catatan`
                  : 'Simpan'}
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
