import { useEffect, useState } from 'react';
import { CalendarClock, Check, Plus, Trash2, X } from 'lucide-react';
import { api, getErrorMessage } from '../../api/client';
import {
  ROLE_LABELS,
  type AppointmentDto,
  type AppointmentOwnerDto,
  type AppointmentStatus,
  type ChildDto,
  type Role,
  type SlotDto,
} from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  Spinner,
  formatDate,
  formatDateTime,
  formatTime,
  inputClass,
  labelClass,
} from '../../components/Ui';

const STATUS_META: Record<AppointmentStatus, { label: string; tone: 'amber' | 'emerald' | 'rose' | 'slate' }> = {
  Requested: { label: 'Bekliyor', tone: 'amber' },
  Approved: { label: 'Onaylandı', tone: 'emerald' },
  Rejected: { label: 'Reddedildi', tone: 'rose' },
  Cancelled: { label: 'İptal', tone: 'slate' },
};

const DAYS = [
  { value: 'Monday', label: 'Pazartesi' },
  { value: 'Tuesday', label: 'Salı' },
  { value: 'Wednesday', label: 'Çarşamba' },
  { value: 'Thursday', label: 'Perşembe' },
  { value: 'Friday', label: 'Cuma' },
  { value: 'Saturday', label: 'Cumartesi' },
  { value: 'Sunday', label: 'Pazar' },
];

export function AppointmentsPage() {
  const role = useAuthStore((s) => s.user?.role);
  if (role === 'Parent') return <ParentAppointmentsView />;
  return <StaffAppointmentsView />;
}

function StaffAppointmentsView() {
  const [slots, setSlots] = useState<SlotDto[]>([]);
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [fromDate, setFromDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [weeks, setWeeks] = useState(2);
  const [slotMinutes, setSlotMinutes] = useState(30);
  const [windows, setWindows] = useState<Array<{ day: string; start: string; end: string }>>([
    { day: 'Monday', start: '09:00', end: '12:00' },
  ]);

  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  async function load() {
    setLoading(true);
    try {
      const [sRes, aRes] = await Promise.all([
        api.get<SlotDto[]>('/appointments/availability/mine'),
        api.get<AppointmentDto[]>('/appointments'),
      ]);
      setSlots(sRes.data);
      setAppointments(aRes.data);
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function createAvailability(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post('/appointments/availability', {
        fromDate,
        weeks: Number(weeks),
        slotMinutes: Number(slotMinutes),
        utcOffsetMinutes: -new Date().getTimezoneOffset(),
        windows,
      });
      await load();
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setSaving(false); }
  }

  async function deleteSlot(id: string) {
    try {
      await api.delete(`/appointments/availability/${id}`);
      setSlots((prev) => prev.filter((s) => s.id !== id));
    } catch (err) { setError(getErrorMessage(err)); }
  }

  async function approve(id: string) {
    try {
      await api.post(`/appointments/${id}/approve`);
      await load();
    } catch (err) { setError(getErrorMessage(err)); }
  }

  async function reject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectId) return;
    setSaving(true);
    try {
      await api.post(`/appointments/${rejectId}/reject`, { note: rejectNote.trim() || null });
      setRejectId(null);
      setRejectNote('');
      await load();
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setSaving(false); }
  }

  async function cancel(id: string) {
    try {
      await api.post(`/appointments/${id}/cancel`);
      await load();
    } catch (err) { setError(getErrorMessage(err)); }
  }

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6">
      <PageHeader title="Randevular & Müsaitlik" subtitle="Haftalık görüşme slotlarınızı tanımlayın ve veli taleplerini yönetin" />
      {error && <Alert>{error}</Alert>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 text-base font-semibold">Müsaitlik Tanımla</h2>
          <form onSubmit={createAvailability} className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className={labelClass}>Başlangıç</label>
                <input type="date" className={inputClass} required value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Hafta</label>
                <input type="number" min={1} max={12} className={inputClass} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} />
              </div>
              <div>
                <label className={labelClass}>Süre (dk)</label>
                <select className={inputClass} value={slotMinutes} onChange={(e) => setSlotMinutes(Number(e.target.value))}>
                  {[15, 30, 45, 60].map((m) => <option key={m} value={m}>{m} dk</option>)}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700">Haftalık Zaman Aralıkları (yerel saat)</label>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setWindows((w) => [...w, { day: 'Wednesday', start: '14:00', end: '16:00' }])}
                >
                  <Plus className="h-3.5 w-3.5" /> Gün Ekle
                </Button>
              </div>
              {windows.map((win, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    className={inputClass}
                    value={win.day}
                    onChange={(e) => setWindows((w) => w.map((x, i) => (i === idx ? { ...x, day: e.target.value } : x)))}
                  >
                    {DAYS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                  </select>
                  <input
                    type="time"
                    className={`${inputClass} w-28`}
                    value={win.start}
                    onChange={(e) => setWindows((w) => w.map((x, i) => (i === idx ? { ...x, start: e.target.value } : x)))}
                  />
                  <input
                    type="time"
                    className={`${inputClass} w-28`}
                    value={win.end}
                    onChange={(e) => setWindows((w) => w.map((x, i) => (i === idx ? { ...x, end: e.target.value } : x)))}
                  />
                  {windows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setWindows((w) => w.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <Button type="submit" loading={saving}>Slotları Oluştur</Button>
          </form>
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 text-base font-semibold">Açık Slotlarım ({slots.length})</h2>
          {slots.length === 0 ? (
            <p className="text-sm text-slate-500">Tanımlı slot yok.</p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {slots.map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs">
                  <div>
                    <span className="font-medium text-slate-800">{formatDate(s.startsAtUtc)}</span>{' '}
                    <span className="text-slate-600">{formatTime(s.startsAtUtc)} - {formatTime(s.endsAtUtc)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={s.isBooked ? 'amber' : 'emerald'}>{s.isBooked ? 'Dolu' : 'Müsait'}</Badge>
                    {!s.isBooked && (
                      <button type="button" onClick={() => void deleteSlot(s.id)} className="text-slate-400 hover:text-rose-600">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="mb-3 text-base font-semibold">Randevu Talepleri</h2>
        {appointments.length === 0 ? (
          <EmptyState title="Randevu bulunmuyor" icon={<CalendarClock className="h-7 w-7" />} />
        ) : (
          <div className="space-y-2.5">
            {appointments.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{a.parentName}</span>
                    <span className="text-xs text-slate-500">(Öğrenci: {a.studentName})</span>
                    <Badge tone={STATUS_META[a.status].tone}>{STATUS_META[a.status].label}</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{formatDateTime(a.startsAtUtc)} - {formatTime(a.endsAtUtc)}</p>
                  {a.note && <p className="mt-0.5 text-xs text-slate-500">Not: {a.note}</p>}
                </div>
                <div className="flex gap-1.5">
                  {a.status === 'Requested' && (
                    <>
                      <Button size="sm" onClick={() => void approve(a.id)}><Check className="h-3.5 w-3.5" /> Onayla</Button>
                      <Button size="sm" variant="danger" onClick={() => { setRejectId(a.id); setRejectNote(''); }}><X className="h-3.5 w-3.5" /> Reddet</Button>
                    </>
                  )}
                  {(a.status === 'Requested' || a.status === 'Approved') && (
                    <Button size="sm" variant="secondary" onClick={() => void cancel(a.id)}>İptal</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={Boolean(rejectId)} onClose={() => setRejectId(null)} title="Randevuyu Reddet">
        <form onSubmit={reject} className="space-y-3">
          <div>
            <label className={labelClass}>Red Nedeni (isteğe bağlı)</label>
            <textarea rows={3} className={inputClass} value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRejectId(null)}>Vazgeç</Button>
            <Button type="submit" variant="danger" loading={saving}>Reddet</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function formatOwnerLabel(o: AppointmentOwnerDto): string {
  const roleText = ROLE_LABELS[o.role as Role] ?? o.role;
  const trimmed = o.fullName.trim();
  const hasRoleAlready =
    trimmed.toLowerCase().includes(`(${roleText.toLowerCase()})`) ||
    (o.role === 'Director' && trimmed.toLowerCase().includes('(müdür)'));
  const base = hasRoleAlready ? trimmed : `${trimmed} (${roleText})`;
  const count = o.availableSlotCount ?? 0;
  return count > 0 ? `${base} — ${count} müsait slot` : `${base} — müsait slot yok`;
}

function groupSlotsByDate(slots: SlotDto[]): Array<{ dateKey: string; dateLabel: string; items: SlotDto[] }> {
  const map = new Map<string, { dateKey: string; dateLabel: string; items: SlotDto[] }>();
  for (const s of slots) {
    const label = formatDate(s.startsAtUtc);
    const key = new Date(s.startsAtUtc).toLocaleDateString('en-CA'); // YYYY-MM-DD in local TZ
    const bucket = map.get(key);
    if (bucket) bucket.items.push(s);
    else map.set(key, { dateKey: key, dateLabel: label, items: [s] });
  }
  return Array.from(map.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

function ParentAppointmentsView() {
  const [children, setChildren] = useState<ChildDto[]>([]);
  const [owners, setOwners] = useState<AppointmentOwnerDto[]>([]);
  const [childId, setChildId] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [slots, setSlots] = useState<SlotDto[]>([]);
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadSlotsFor(targetOwnerId: string) {
    if (!targetOwnerId) {
      setSlots([]);
      setSelectedSlotId('');
      return;
    }
    setSlotsLoading(true);
    setSelectedSlotId('');
    try {
      const r = await api.get<SlotDto[]>(`/appointments/owners/${targetOwnerId}/availability`);
      setSlots(r.data.filter((s) => !s.isBooked));
    } catch (err) {
      setSlots([]);
      setError(getErrorMessage(err));
    } finally {
      setSlotsLoading(false);
    }
  }

  async function load(keepOwnerId?: string) {
    setLoading(true);
    setError(null);
    try {
      const [cRes, oRes, aRes] = await Promise.all([
        api.get<ChildDto[]>('/users/my-children'),
        api.get<AppointmentOwnerDto[]>('/appointments/owners'),
        api.get<AppointmentDto[]>('/appointments'),
      ]);
      setChildren(cRes.data);
      // Backend already sorts owners with open slots first; preserve that order.
      setOwners(oRes.data);
      setAppointments(aRes.data);
      setChildId((prev) => (prev && cRes.data.some((c) => c.id === prev) ? prev : (cRes.data[0]?.id ?? '')));
      const preferred = keepOwnerId ?? ownerId;
      const nextOwner = preferred && oRes.data.some((o) => o.id === preferred)
        ? preferred
        : (oRes.data[0]?.id ?? '');
      setOwnerId(nextOwner);
      await loadSlotsFor(nextOwner);
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  function onOwnerChange(nextId: string) {
    setOwnerId(nextId);
    setNotice(null);
    setError(null);
    void loadSlotsFor(nextId);
  }

  async function book(slotId: string) {
    if (!childId || !slotId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await api.post('/appointments', { slotId, studentId: childId, note: note.trim() || null });
      setNote('');
      setSelectedSlotId('');
      setNotice('Randevu talebiniz başarıyla gönderildi.');
      await load(ownerId);
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setSaving(false); }
  }

  async function cancel(id: string) {
    setError(null);
    try {
      await api.post(`/appointments/${id}/cancel`);
      await load(ownerId);
    } catch (err) { setError(getErrorMessage(err)); }
  }

  if (loading) return <Spinner />;

  const grouped = groupSlotsByDate(slots);
  const selectedSlot = slots.find((s) => s.id === selectedSlotId) ?? null;

  return (
    <div className="space-y-6">
      <PageHeader title="Randevular" subtitle="Öğretmen veya kurum müdüründen görüşme randevusu alın" />
      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="emerald">{notice}</Alert>}

      <Card className="p-5">
        <h2 className="mb-3 text-base font-semibold">Yeni Randevu Al</h2>
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className={labelClass}>Öğrenci</label>
            <select className={inputClass} value={childId} onChange={(e) => setChildId(e.target.value)}>
              {children.map((ch) => <option key={ch.id} value={ch.id}>{ch.fullName}</option>)}
            </select>
          </div>
          <div>
            <label className={labelClass}>Görüşülecek Kişi</label>
            <select className={inputClass} value={ownerId} onChange={(e) => onOwnerChange(e.target.value)}>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>{formatOwnerLabel(o)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Not (isteğe bağlı)</label>
            <input className={inputClass} placeholder="Görüşme konusu" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>

        {slotsLoading ? (
          <div className="py-6"><Spinner /></div>
        ) : grouped.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">
            Seçili kişi için önümüzdeki 60 günde müsait slot bulunmuyor.
          </p>
        ) : (
          <div className="space-y-4">
            {grouped.map((g) => (
              <div key={g.dateKey} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  {g.dateLabel} · {g.items.length} açık slot
                </p>
                <div className="flex flex-wrap gap-2">
                  {g.items.map((s) => {
                    const active = s.id === selectedSlotId;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedSlotId(active ? '' : s.id)}
                        className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                          active
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60'
                        }`}
                      >
                        {formatTime(s.startsAtUtc)}–{formatTime(s.endsAtUtc)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-3">
              <div className="text-xs text-slate-700">
                {selectedSlot ? (
                  <span>
                    Seçilen saat:{' '}
                    <strong className="text-indigo-700">
                      {formatDate(selectedSlot.startsAtUtc)} — {formatTime(selectedSlot.startsAtUtc)}-{formatTime(selectedSlot.endsAtUtc)}
                    </strong>
                  </span>
                ) : (
                  <span>Yukarıdan uygun bir saat dilimi seçin.</span>
                )}
              </div>
              <Button
                disabled={!selectedSlot || !childId || saving}
                loading={saving}
                onClick={() => selectedSlot && void book(selectedSlot.id)}
              >
                Randevu Talep Et
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="mb-3 text-base font-semibold">Randevularım</h2>
        {appointments.length === 0 ? (
          <EmptyState title="Henüz randevunuz yok" icon={<CalendarClock className="h-7 w-7" />} />
        ) : (
          <div className="space-y-2.5">
            {appointments.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{a.ownerName}</span>
                    <span className="text-xs text-slate-500">· {a.studentName}</span>
                    <Badge tone={STATUS_META[a.status].tone}>{STATUS_META[a.status].label}</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{formatDateTime(a.startsAtUtc)} - {formatTime(a.endsAtUtc)}</p>
                  {a.responseNote && <p className="mt-0.5 text-xs text-rose-600">Yanıt: {a.responseNote}</p>}
                </div>
                {(a.status === 'Requested' || a.status === 'Approved') && (
                  <Button size="sm" variant="secondary" onClick={() => void cancel(a.id)}>İptal Et</Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
