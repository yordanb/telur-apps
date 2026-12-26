// Riwayat kesehatan ayam berbasis event (kontrak: backend/app/routers/chicken_health.py).
// Dipakai halaman Ayam (tab Kesehatan), Statistik (penanda tren harian), Laporan.

export const HEALTH_EVENTS = ['sakit', 'pengobatan', 'pulih', 'mati'] as const;
export type HealthEventType = (typeof HEALTH_EVENTS)[number];

export interface HealthRecord {
  id: number;
  user_id: number;
  chicken_id: number | null;
  chicken_code: string | null;
  chicken_name: string | null;
  date: string;
  event_type: HealthEventType | string;
  symptoms: string | null;
  treatment: string | null;
  notes: string | null;
  created_at: string;
  updated_at?: string | null;
}

export const HEALTH_EVENT_LABEL: Record<string, string> = {
  sakit: 'Sakit',
  pengobatan: 'Pengobatan',
  pulih: 'Pulih',
  mati: 'Mati',
};

export const HEALTH_EVENT_ICON: Record<string, string> = {
  sakit: '🤒',
  pengobatan: '💊',
  pulih: '💚',
  mati: '🕯️',
};

export const HEALTH_EVENT_BADGE: Record<string, string> = {
  sakit: 'bg-red-100 text-red-700',
  pengobatan: 'bg-blue-100 text-blue-700',
  pulih: 'bg-green-100 text-green-700',
  mati: 'bg-gray-200 text-gray-700',
};

/** Status ayam di Register setelah event (hanya sakit/pulih/mati). */
export const HEALTH_EVENT_STATUS: Record<string, string> = {
  sakit: 'sakit',
  pulih: 'aktif',
  mati: 'mati',
};

/** Label ayam pada satu catatan: kode + nama (snapshot) atau label kandang. */
export function healthChickenLabel(h: Pick<HealthRecord, 'chicken_code' | 'chicken_name'>): string {
  const code = (h.chicken_code ?? '').trim();
  const name = (h.chicken_name ?? '').trim();
  if (code && name) return `${code} · ${name}`;
  if (code) return code;
  if (name) return name;
  return 'Kandang / umum';
}

/** Tanggal + jam singkat (mis. "26 Des 2026 09:15"). */
export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const date = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  return `${date} ${time}`;
}
