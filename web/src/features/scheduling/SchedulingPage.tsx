import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import {
  CalendarDays,
  CheckCircle2,
  DoorOpen,
  FileDown,
  Plus,
  RefreshCw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { api, downloadAuthenticatedFile, getErrorMessage } from '../../api/client';
import type {
  AbsenceCandidateDto,
  ClassDto,
  ClassStudentDto,
  DayOfWeek,
  MakeupLessonDto,
  MakeupStatus,
  RoomDto,
  ScheduleSlotDto,
  UserDto,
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
  formatDateTime,
  inputClass,
  labelClass,
} from '../../components/Ui';

const DAYS: { value: DayOfWeek; label: string; short: string }[] = [
  { value: 'Monday', label: 'Pazartesi', short: 'Pzt' },
  { value: 'Tuesday', label: 'Salı', short: 'Sal' },
  { value: 'Wednesday', label: 'Çarşamba', short: 'Çar' },
  { value: 'Thursday', label: 'Perşembe', short: 'Per' },
  { value: 'Friday', label: 'Cuma', short: 'Cum' },
  { value: 'Saturday', label: 'Cumartesi', short: 'Cmt' },
  { value: 'Sunday', label: 'Pazar', short: 'Paz' },
];

const START_HOUR = 8;
const END_HOUR = 22;
const HOUR_HEIGHT = 56;
const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);

const CLASS_PALETTE = [
  {
    bg: 'bg-indigo-50/95 hover:bg-indigo-100/90',
    border: 'border-indigo-200 border-l-indigo-500',
    title: 'text-indigo-950',
    time: 'text-indigo-700',
    sub: 'text-indigo-900/75',
    badge: 'bg-indigo-100 text-indigo-800',
  },
  {
    bg: 'bg-emerald-50/95 hover:bg-emerald-100/90',
    border: 'border-emerald-200 border-l-emerald-500',
    title: 'text-emerald-950',
    time: 'text-emerald-700',
    sub: 'text-emerald-900/75',
    badge: 'bg-emerald-100 text-emerald-800',
  },
  {
    bg: 'bg-amber-50/95 hover:bg-amber-100/90',
    border: 'border-amber-200 border-l-amber-500',
    title: 'text-amber-950',
    time: 'text-amber-700',
    sub: 'text-amber-900/75',
    badge: 'bg-amber-100 text-amber-800',
  },
  {
    bg: 'bg-rose-50/95 hover:bg-rose-100/90',
    border: 'border-rose-200 border-l-rose-500',
    title: 'text-rose-950',
    time: 'text-rose-700',
    sub: 'text-rose-900/75',
    badge: 'bg-rose-100 text-rose-800',
  },
  {
    bg: 'bg-sky-50/95 hover:bg-sky-100/90',
    border: 'border-sky-200 border-l-sky-500',
    title: 'text-sky-950',
    time: 'text-sky-700',
    sub: 'text-sky-900/75',
    badge: 'bg-sky-100 text-sky-800',
  },
  {
    bg: 'bg-violet-50/95 hover:bg-violet-100/90',
    border: 'border-violet-200 border-l-violet-500',
    title: 'text-violet-950',
    time: 'text-violet-700',
    sub: 'text-violet-900/75',
    badge: 'bg-violet-100 text-violet-800',
  },
  {
    bg: 'bg-teal-50/95 hover:bg-teal-100/90',
    border: 'border-teal-200 border-l-teal-500',
    title: 'text-teal-950',
    time: 'text-teal-700',
    sub: 'text-teal-900/75',
    badge: 'bg-teal-100 text-teal-800',
  },
  {
    bg: 'bg-orange-50/95 hover:bg-orange-100/90',
    border: 'border-orange-200 border-l-orange-500',
    title: 'text-orange-950',
    time: 'text-orange-700',
    sub: 'text-orange-900/75',
    badge: 'bg-orange-100 text-orange-800',
  },
] as const;

function colorForClass(classId: string) {
  let hash = 0;
  for (let i = 0; i < classId.length; i += 1) {
    hash = (hash * 31 + classId.charCodeAt(i)) >>> 0;
  }
  return CLASS_PALETTE[hash % CLASS_PALETTE.length];
}

function toMinutes(t: string): number {
  const [hStr, mStr] = t.split(':');
  const h = Number(hStr) || 0;
  const m = Number(mStr) || 0;
  return h * 60 + m;
}

interface PositionedSlot {
  slot: ScheduleSlotDto;
  top: number;
  height: number;
  col: number;
  totalCols: number;
}

function layoutDaySlots(daySlots: ScheduleSlotDto[]): PositionedSlot[] {
  const minMin = START_HOUR * 60;
  const maxMin = END_HOUR * 60;
  const items = daySlots
    .map((slot) => {
      const start = Math.max(minMin, Math.min(maxMin, toMinutes(slot.startTime)));
      const end = Math.max(start + 30, Math.min(maxMin, toMinutes(slot.endTime)));
      return { slot, start, end };
    })
    .filter((it) => it.end > minMin && it.start < maxMin)
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const result: PositionedSlot[] = [];
  let cluster: typeof items = [];
  let clusterEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const colEnds: number[] = [];
    const assigned = cluster.map((it) => {
      let col = colEnds.findIndex((end) => end <= it.start);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(it.end);
      } else {
        colEnds[col] = it.end;
      }
      return { ...it, col };
    });
    const totalCols = colEnds.length;
    for (const it of assigned) {
      result.push({
        slot: it.slot,
        top: ((it.start - minMin) / 60) * HOUR_HEIGHT,
        height: Math.max(28, ((it.end - it.start) / 60) * HOUR_HEIGHT - 2),
        col: it.col,
        totalCols,
      });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const it of items) {
    if (cluster.length > 0 && it.start >= clusterEnd) {
      flushCluster();
    }
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  flushCluster();
  return result;
}

const MAKEUP_META: Record<
  MakeupStatus,
  { label: string; tone: 'indigo' | 'emerald' | 'slate' }
> = {
  Scheduled: { label: 'Planlandı', tone: 'indigo' },
  Completed: { label: 'Tamamlandı', tone: 'emerald' },
  Cancelled: { label: 'İptal', tone: 'slate' },
};

function shortTime(t: string): string {
  return t.length >= 5 ? t.slice(0, 5) : t;
}

function defaultDateTimeLocal(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  return `${y}-${m}-${day}T${h}:00`;
}

export function SchedulingPage() {
  const role = useAuthStore((s) => s.user?.role);
  const isDirector = role === 'Director';
  const isStaff = role === 'Director' || role === 'Teacher';

  const [tab, setTab] = useState<'weekly' | 'rooms' | 'makeups'>('weekly');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [slots, setSlots] = useState<ScheduleSlotDto[]>([]);
  const [rooms, setRooms] = useState<RoomDto[]>([]);
  const [makeups, setMakeups] = useState<MakeupLessonDto[]>([]);
  const [absences, setAbsences] = useState<AbsenceCandidateDto[]>([]);
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [teachers, setTeachers] = useState<UserDto[]>([]);

  // Slot filters (staff)
  const [filterClassId, setFilterClassId] = useState('');
  const [filterTeacherId, setFilterTeacherId] = useState('');
  const [filterRoomId, setFilterRoomId] = useState('');

  // Create / Edit slot drawer (Director)
  const [slotOpen, setSlotOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<ScheduleSlotDto | null>(null);
  const [sClassId, setSClassId] = useState('');
  const [sTeacherId, setSTeacherId] = useState('');
  const [sRoomId, setSRoomId] = useState('');
  const [sDays, setSDays] = useState<DayOfWeek[]>(['Monday']);
  const [sStart, setSStart] = useState('09:00');
  const [sEnd, setSEnd] = useState('10:00');

  // Create room modal (Director)
  const [roomOpen, setRoomOpen] = useState(false);
  const [rName, setRName] = useState('');
  const [rCapacity, setRCapacity] = useState(12);

  // Create makeup modal (staff)
  const [makeupOpen, setMakeupOpen] = useState(false);
  const [mClassId, setMClassId] = useState('');
  const [mStudentId, setMStudentId] = useState('');
  const [mStudentLabel, setMStudentLabel] = useState<string | null>(null);
  const [mTeacherId, setMTeacherId] = useState('');
  const [mRoomId, setMRoomId] = useState('');
  const [mAttendanceRecordId, setMAttendanceRecordId] = useState<string | null>(null);
  const [mScheduledAt, setMScheduledAt] = useState(defaultDateTimeLocal);
  const [mDuration, setMDuration] = useState(45);
  const [mTopic, setMTopic] = useState('');
  const [mNote, setMNote] = useState('');
  const [classStudents, setClassStudents] = useState<ClassStudentDto[]>([]);

  const [saving, setSaving] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadSlots = useCallback(async (cid: string, tid: string, rid: string) => {
    const params = new URLSearchParams();
    if (cid) params.set('classId', cid);
    if (tid) params.set('teacherId', tid);
    if (rid) params.set('roomId', rid);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await api.get<ScheduleSlotDto[]>(`/scheduling/slots${qs}`);
    setSlots(res.data);
  }, []);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const tasks: Promise<unknown>[] = [
        loadSlots(filterClassId, filterTeacherId, filterRoomId),
        api.get<MakeupLessonDto[]>('/scheduling/makeups').then((r) => setMakeups(r.data)),
      ];
      if (isStaff) {
        tasks.push(
          api.get<RoomDto[]>('/scheduling/rooms').then((r) => setRooms(r.data)),
          api.get<AbsenceCandidateDto[]>('/scheduling/absences').then((r) => setAbsences(r.data)),
          api
            .get<ClassDto[]>('/classes')
            .then((r) => setClasses(r.data))
            .catch(() => undefined),
        );
      }
      if (isDirector) {
        tasks.push(
          api
            .get<UserDto[]>('/users')
            .then((r) => setTeachers(r.data.filter((u) => u.role === 'Teacher')))
            .catch(() => undefined),
        );
      }
      await Promise.all(tasks);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filterClassId, filterTeacherId, filterRoomId, isDirector, isStaff, loadSlots]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!makeupOpen || !mClassId) {
      setClassStudents([]);
      return;
    }
    api
      .get<ClassStudentDto[]>(`/classes/${mClassId}/students`)
      .then((res) => setClassStudents(res.data))
      .catch(() => setClassStudents([]));
  }, [makeupOpen, mClassId]);

  function openCreateSlotDrawer(day: DayOfWeek = 'Monday', hour = 9) {
    setFormError(null);
    setEditingSlot(null);
    const firstClass = classes[0];
    setSClassId(filterClassId || firstClass?.id || '');
    setSTeacherId(filterTeacherId || firstClass?.teacherId || teachers[0]?.id || '');
    setSRoomId(filterRoomId || rooms[0]?.id || '');
    setSDays([day]);
    const clampedStart = Math.max(START_HOUR, Math.min(END_HOUR - 1, hour));
    const endHour = Math.min(END_HOUR, clampedStart + 1);
    setSStart(`${String(clampedStart).padStart(2, '0')}:00`);
    setSEnd(`${String(endHour).padStart(2, '0')}:00`);
    setSlotOpen(true);
  }

  function openEditSlotDrawer(slot: ScheduleSlotDto) {
    setFormError(null);
    setEditingSlot(slot);
    setSClassId(slot.classId);
    setSTeacherId(slot.teacherId);
    setSRoomId(slot.roomId);
    setSDays([slot.dayOfWeek]);
    setSStart(shortTime(slot.startTime));
    setSEnd(shortTime(slot.endTime));
    setSlotOpen(true);
  }

  function toggleDay(day: DayOfWeek) {
    if (editingSlot) {
      setSDays([day]);
      return;
    }
    setSDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  }

  async function handleSaveSlot(e: React.FormEvent) {
    e.preventDefault();
    if (sDays.length === 0) {
      setFormError('Lütfen en az bir gün seçin.');
      return;
    }
    if (toMinutes(sEnd) <= toMinutes(sStart)) {
      setFormError('Bitiş saati başlangıç saatinden sonra olmalıdır.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (editingSlot) {
        await api.put(`/scheduling/slots/${editingSlot.id}`, {
          classId: sClassId,
          teacherId: sTeacherId,
          roomId: sRoomId,
          dayOfWeek: sDays[0],
          startTime: sStart,
          endTime: sEnd,
        });
      } else if (sDays.length > 1) {
        await api.post('/scheduling/slots/bulk', {
          classId: sClassId,
          teacherId: sTeacherId,
          roomId: sRoomId,
          days: sDays,
          startTime: sStart,
          endTime: sEnd,
        });
      } else {
        await api.post('/scheduling/slots', {
          classId: sClassId,
          teacherId: sTeacherId,
          roomId: sRoomId,
          dayOfWeek: sDays[0],
          startTime: sStart,
          endTime: sEnd,
        });
      }
      setSlotOpen(false);
      setEditingSlot(null);
      await loadSlots(filterClassId, filterTeacherId, filterRoomId);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        setFormError(
          getErrorMessage(
            err,
            'Çakışma tespit edildi: Seçilen gün ve saatte sınıf, öğretmen veya derslik zaten dolu.',
          ),
        );
      } else {
        setFormError(getErrorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSlot(id: string) {
    setFormError(null);
    setSaving(true);
    try {
      await api.delete(`/scheduling/slots/${id}`);
      setSlots((prev) => prev.filter((s) => s.id !== id));
      setSlotOpen(false);
      setEditingSlot(null);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/scheduling/rooms', {
        name: rName.trim(),
        capacity: Number(rCapacity),
      });
      setRoomOpen(false);
      setRName('');
      setRCapacity(12);
      const res = await api.get<RoomDto[]>('/scheduling/rooms');
      setRooms(res.data);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRoom(id: string) {
    setError(null);
    try {
      await api.delete(`/scheduling/rooms/${id}`);
      setRooms((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function openMakeupModal(absence?: AbsenceCandidateDto) {
    setFormError(null);
    if (absence) {
      setMClassId(absence.classId);
      setMStudentId(absence.studentId);
      setMStudentLabel(absence.studentName);
      setMAttendanceRecordId(absence.attendanceRecordId);
    } else {
      setMClassId(classes[0]?.id ?? '');
      setMStudentId('');
      setMStudentLabel(null);
      setMAttendanceRecordId(null);
    }
    setMTeacherId('');
    setMRoomId('');
    setMScheduledAt(defaultDateTimeLocal());
    setMDuration(45);
    setMTopic('');
    setMNote('');
    setMakeupOpen(true);
  }

  async function handleCreateMakeup(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/scheduling/makeups', {
        studentId: mStudentId,
        classId: mClassId,
        teacherId: mTeacherId || null,
        roomId: mRoomId || null,
        attendanceRecordId: mAttendanceRecordId || null,
        scheduledAt: new Date(mScheduledAt).toISOString(),
        durationMinutes: Number(mDuration),
        topic: mTopic.trim() || null,
        note: mNote.trim() || null,
      });
      setMakeupOpen(false);
      const [mRes, aRes] = await Promise.all([
        api.get<MakeupLessonDto[]>('/scheduling/makeups'),
        api.get<AbsenceCandidateDto[]>('/scheduling/absences'),
      ]);
      setMakeups(mRes.data);
      setAbsences(aRes.data);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleMakeupAction(id: string, action: 'complete' | 'cancel') {
    setError(null);
    try {
      await api.post(`/scheduling/makeups/${id}/${action}`);
      const res = await api.get<MakeupLessonDto[]>('/scheduling/makeups');
      setMakeups(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleExportPdf() {
    setDownloadingPdf(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filterClassId) params.set('classId', filterClassId);
      if (filterTeacherId) params.set('teacherId', filterTeacherId);
      if (filterRoomId) params.set('roomId', filterRoomId);
      const qs = params.toString() ? `?${params.toString()}` : '';
      await downloadAuthenticatedFile(`/schedule/export.pdf${qs}`, 'ders-programi.pdf');
    } catch (err) {
      setError(getErrorMessage(err, 'Ders programı PDF indirilemedi.'));
    } finally {
      setDownloadingPdf(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Ders Programı"
        subtitle="Haftalık ders programı, derslikler ve telafi derslerini takip edin"
        actions={
          <>
            {tab === 'weekly' && (
              <Button variant="secondary" loading={downloadingPdf} onClick={() => void handleExportPdf()}>
                <FileDown className="h-4 w-4" /> PDF İndir
              </Button>
            )}
            {tab === 'weekly' && isDirector && (
              <Button onClick={() => openCreateSlotDrawer()}>
                <Plus className="h-4 w-4" /> Ders Ekle
              </Button>
            )}
            {tab === 'rooms' && isDirector && (
              <Button
                onClick={() => {
                  setFormError(null);
                  setRName('');
                  setRCapacity(12);
                  setRoomOpen(true);
                }}
              >
                <Plus className="h-4 w-4" /> Yeni Derslik
              </Button>
            )}
            {tab === 'makeups' && isStaff && (
              <Button onClick={() => openMakeupModal()}>
                <Plus className="h-4 w-4" /> Telafi Ekle
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1">
        <button
          type="button"
          onClick={() => setTab('weekly')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'weekly' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <CalendarDays className="h-3.5 w-3.5" /> Haftalık Program
        </button>
        {isDirector && (
          <button
            type="button"
            onClick={() => setTab('rooms')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'rooms' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <DoorOpen className="h-3.5 w-3.5" /> Derslikler
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('makeups')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'makeups' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <RefreshCw className="h-3.5 w-3.5" /> Telafi Dersleri
        </button>
      </div>

      {error && <Alert className="mb-4">{error}</Alert>}

      {loading ? (
        <Spinner />
      ) : tab === 'weekly' ? (
        <>
          {isStaff && (
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                className={inputClass}
                value={filterClassId}
                onChange={(e) => setFilterClassId(e.target.value)}
              >
                <option value="">Tüm Sınıflar</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {isDirector && (
                <select
                  className={inputClass}
                  value={filterTeacherId}
                  onChange={(e) => setFilterTeacherId(e.target.value)}
                >
                  <option value="">Tüm Öğretmenler</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                    </option>
                  ))}
                </select>
              )}
              <select
                className={inputClass}
                value={filterRoomId}
                onChange={(e) => setFilterRoomId(e.target.value)}
              >
                <option value="">Tüm Derslikler</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isDirector && (
            <p className="mb-2 text-xs text-slate-500">
              Boş bir saat hücresine tıklayarak yeni ders ekleyebilir, mevcut bir ders kartına tıklayarak düzenleyebilirsiniz.
            </p>
          )}

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <div className="min-w-[980px]">
                {/* Header row */}
                <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] border-b border-slate-200 bg-slate-50">
                  <div className="border-r border-slate-200 px-2 py-2.5 text-center text-[11px] font-semibold text-slate-500">
                    Saat
                  </div>
                  {DAYS.map((day) => {
                    const count = slots.filter((s) => s.dayOfWeek === day.value).length;
                    return (
                      <div
                        key={day.value}
                        className="flex items-center justify-center gap-1.5 border-r border-slate-200 px-2 py-2.5 text-xs font-semibold text-slate-800 last:border-r-0"
                      >
                        <span>{day.label}</span>
                        {count > 0 && (
                          <span className="rounded-full bg-indigo-100 px-1.5 py-0.2 text-[10px] font-bold text-indigo-700">
                            {count}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Body grid */}
                <div
                  className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))]"
                  style={{ height: `${HOURS.length * HOUR_HEIGHT}px` }}
                >
                  {/* Time gutter */}
                  <div className="relative border-r border-slate-200 bg-slate-50/60">
                    {HOURS.map((hour) => (
                      <div
                        key={hour}
                        className="border-b border-slate-200/80 pr-2 text-right text-[11px] font-medium text-slate-500 last:border-b-0"
                        style={{ height: `${HOUR_HEIGHT}px`, paddingTop: '4px' }}
                      >
                        {String(hour).padStart(2, '0')}:00
                      </div>
                    ))}
                  </div>

                  {/* Day columns */}
                  {DAYS.map((day) => {
                    const positioned = layoutDaySlots(
                      slots.filter((s) => s.dayOfWeek === day.value),
                    );
                    return (
                      <div
                        key={day.value}
                        className="relative border-r border-slate-200 bg-white last:border-r-0"
                      >
                        {/* Hourly clickable cells */}
                        {HOURS.map((hour) =>
                          isDirector ? (
                            <button
                              key={hour}
                              type="button"
                              onClick={() => openCreateSlotDrawer(day.value, hour)}
                              title={`${day.label} ${String(hour).padStart(2, '0')}:00 — Ders ekle`}
                              className="group block w-full border-b border-slate-100 text-left transition-colors last:border-b-0 hover:bg-indigo-50/40"
                              style={{ height: `${HOUR_HEIGHT}px` }}
                            >
                              <span className="hidden px-1.5 pt-1 text-[10px] font-medium text-indigo-500 group-hover:inline-block">
                                + Ekle
                              </span>
                            </button>
                          ) : (
                            <div
                              key={hour}
                              className="border-b border-slate-100 last:border-b-0"
                              style={{ height: `${HOUR_HEIGHT}px` }}
                            />
                          ),
                        )}

                        {/* Positioned lesson blocks */}
                        {positioned.map(({ slot, top, height, col, totalCols }) => {
                          const c = colorForClass(slot.classId);
                          const widthPct = 100 / totalCols;
                          const leftPct = col * widthPct;
                          const compact = height < 50;
                          return (
                            <button
                              key={slot.id}
                              type="button"
                              disabled={!isDirector}
                              onClick={() => isDirector && openEditSlotDrawer(slot)}
                              style={{
                                top: `${top + 1}px`,
                                height: `${height}px`,
                                left: `calc(${leftPct}% + 3px)`,
                                width: `calc(${widthPct}% - 6px)`,
                              }}
                              className={`absolute z-10 flex flex-col overflow-hidden rounded-lg border border-l-[3px] px-2 py-1 text-left shadow-2xs transition-all ${c.bg} ${c.border} ${
                                isDirector ? 'cursor-pointer hover:z-20 hover:shadow-sm' : 'cursor-default'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className={`truncate text-[11px] leading-tight font-bold ${c.title}`}>
                                  {slot.className}
                                </span>
                              </div>
                              <span className={`text-[10px] leading-tight font-semibold ${c.time}`}>
                                {shortTime(slot.startTime)}–{shortTime(slot.endTime)}
                              </span>
                              {!compact && (
                                <>
                                  <span className={`mt-0.5 truncate text-[10px] leading-tight ${c.sub}`}>
                                    {slot.teacherName}
                                  </span>
                                  <span
                                    className={`mt-auto inline-flex w-fit max-w-full truncate rounded px-1.5 py-0.2 text-[9px] font-semibold ${c.badge}`}
                                  >
                                    {slot.roomName}
                                  </span>
                                </>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </Card>
        </>
      ) : tab === 'rooms' && isDirector ? (
        rooms.length === 0 ? (
          <EmptyState
            title="Henüz derslik yok"
            description="Ders programı oluşturabilmek için önce derslik ekleyin."
            icon={<DoorOpen className="h-8 w-8" />}
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Derslik Adı</th>
                    <th className="px-4 py-3">Kapasite</th>
                    <th className="px-4 py-3 text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rooms.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-medium text-slate-900">{r.name}</td>
                      <td className="px-4 py-3 text-slate-600">{r.capacity} kişi</td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => void handleDeleteRoom(r.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Sil
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      ) : (
        <div className="space-y-6">
          {isStaff && (
            <Card className="overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Devamsızlıktan Telafi Planla
                </h2>
                <p className="text-xs text-slate-500">
                  Yoklamada devamsız işaretlenen öğrenciler için tek tıkla telafi dersi oluşturun
                </p>
              </div>
              {absences.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-slate-500">
                  Bekleyen devamsızlık kaydı bulunmuyor.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Öğrenci</th>
                        <th className="px-4 py-2.5">Sınıf</th>
                        <th className="px-4 py-2.5">Kaçırılan Ders</th>
                        <th className="px-4 py-2.5">Durum</th>
                        <th className="px-4 py-2.5 text-right">İşlem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {absences.map((ab) => (
                        <tr key={ab.attendanceRecordId} className="hover:bg-slate-50/60">
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {ab.studentName}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{ab.className}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-500">
                            {formatDateTime(ab.lessonAtUtc)}
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge tone={ab.hasMakeup ? 'emerald' : 'amber'}>
                              {ab.hasMakeup ? 'Telafi Planlandı' : 'Bekliyor'}
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Button
                              size="sm"
                              variant={ab.hasMakeup ? 'secondary' : 'primary'}
                              onClick={() => openMakeupModal(ab)}
                            >
                              Telafi Planla
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {makeups.length === 0 ? (
            <EmptyState
              title="Telafi dersi yok"
              description="Planlanmış telafi dersi bulunmuyor."
              icon={<RefreshCw className="h-8 w-8" />}
            />
          ) : (
            <Card className="overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                <h2 className="text-sm font-semibold text-slate-900">Planlanan Telafi Dersleri</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">Öğrenci</th>
                      <th className="px-4 py-2.5">Sınıf</th>
                      <th className="px-4 py-2.5">Öğretmen</th>
                      <th className="px-4 py-2.5">Derslik</th>
                      <th className="px-4 py-2.5">Tarih & Süre</th>
                      <th className="px-4 py-2.5">Konu</th>
                      <th className="px-4 py-2.5">Durum</th>
                      {isStaff && <th className="px-4 py-2.5 text-right">İşlemler</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {makeups.map((mk) => {
                      const meta = MAKEUP_META[mk.status];
                      return (
                        <tr key={mk.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {mk.studentName}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{mk.className}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">{mk.teacherName}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">
                            {mk.roomName || '—'}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">
                            <p>{formatDateTime(mk.scheduledAtUtc)}</p>
                            <p className="text-[11px] text-slate-400">{mk.durationMinutes} dk</p>
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">
                            {mk.topic || '—'}
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge tone={meta.tone}>{meta.label}</Badge>
                          </td>
                          {isStaff && (
                            <td className="px-4 py-2.5 text-right">
                              {mk.status === 'Scheduled' ? (
                                <div className="inline-flex gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => void handleMakeupAction(mk.id, 'complete')}
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />{' '}
                                    Tamamla
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    onClick={() => void handleMakeupAction(mk.id, 'cancel')}
                                  >
                                    <XCircle className="h-3.5 w-3.5" /> İptal
                                  </Button>
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {slotOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
          onClick={() => setSlotOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {editingSlot ? 'Dersi Düzenle' : 'Haftalık Programa Ders Ekle'}
                </h3>
                <p className="text-xs text-slate-500">
                  {editingSlot
                    ? 'Saat, gün, öğretmen veya dersliği güncelleyin.'
                    : 'Birden fazla gün seçerek toplu ders ekleyebilirsiniz.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSlotOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSlot} className="flex flex-1 flex-col justify-between overflow-y-auto p-5">
              <div className="space-y-4">
                {formError && <Alert>{formError}</Alert>}
                <div>
                  <label className={labelClass}>Sınıf</label>
                  <select
                    className={inputClass}
                    required
                    value={sClassId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setSClassId(cid);
                      const found = classes.find((c) => c.id === cid);
                      if (found?.teacherId) setSTeacherId(found.teacherId);
                    }}
                  >
                    <option value="">Seçiniz</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Öğretmen</label>
                    <select
                      className={inputClass}
                      required
                      value={sTeacherId}
                      onChange={(e) => setSTeacherId(e.target.value)}
                    >
                      <option value="">Seçiniz</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Derslik</label>
                    <select
                      className={inputClass}
                      required
                      value={sRoomId}
                      onChange={(e) => setSRoomId(e.target.value)}
                    >
                      <option value="">Seçiniz</option>
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className={labelClass}>
                    {editingSlot ? 'Gün' : `Günler (${sDays.length} seçili)`}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {DAYS.map((d) => {
                      const active = sDays.includes(d.value);
                      return (
                        <button
                          key={d.value}
                          type="button"
                          onClick={() => toggleDay(d.value)}
                          className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/50'
                          }`}
                        >
                          {d.short}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Başlangıç</label>
                    <input
                      type="time"
                      required
                      className={inputClass}
                      value={sStart}
                      onChange={(e) => setSStart(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Bitiş</label>
                    <input
                      type="time"
                      required
                      className={inputClass}
                      value={sEnd}
                      onChange={(e) => setSEnd(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between gap-2 border-t border-slate-100 pt-4">
                {editingSlot ? (
                  <Button
                    variant="danger"
                    loading={saving}
                    onClick={() => void handleDeleteSlot(editingSlot.id)}
                  >
                    <Trash2 className="h-4 w-4" /> Sil
                  </Button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <Button variant="secondary" onClick={() => setSlotOpen(false)}>
                    İptal
                  </Button>
                  <Button type="submit" loading={saving}>
                    {editingSlot
                      ? 'Kaydet'
                      : sDays.length > 1
                        ? `${sDays.length} Gün Ekle`
                        : 'Ekle'}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <Modal open={roomOpen} onClose={() => setRoomOpen(false)} title="Yeni Derslik">
        <form onSubmit={handleCreateRoom} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          <div>
            <label className={labelClass}>Derslik Adı</label>
            <input
              className={inputClass}
              required
              placeholder="Örn. A-101 / Oxford"
              value={rName}
              onChange={(e) => setRName(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Kapasite</label>
            <input
              type="number"
              min={1}
              required
              className={inputClass}
              value={rCapacity}
              onChange={(e) => setRCapacity(Number(e.target.value))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setRoomOpen(false)}>
              İptal
            </Button>
            <Button type="submit" loading={saving}>
              Oluştur
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={makeupOpen} onClose={() => setMakeupOpen(false)} title="Telafi Dersi Planla">
        <form onSubmit={handleCreateMakeup} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Sınıf</label>
              <select
                className={inputClass}
                required
                disabled={Boolean(mAttendanceRecordId)}
                value={mClassId}
                onChange={(e) => {
                  setMClassId(e.target.value);
                  setMStudentId('');
                }}
              >
                <option value="">Seçiniz</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Öğrenci</label>
              {mAttendanceRecordId && mStudentLabel ? (
                <input className={inputClass} disabled value={mStudentLabel} />
              ) : (
                <select
                  className={inputClass}
                  required
                  value={mStudentId}
                  onChange={(e) => setMStudentId(e.target.value)}
                >
                  <option value="">Seçiniz</option>
                  {classStudents.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.fullName}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {isDirector && (
              <div>
                <label className={labelClass}>Öğretmen (İsteğe bağlı)</label>
                <select
                  className={inputClass}
                  value={mTeacherId}
                  onChange={(e) => setMTeacherId(e.target.value)}
                >
                  <option value="">Sınıf öğretmeni / Varsayılan</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className={labelClass}>Derslik (İsteğe bağlı)</label>
              <select
                className={inputClass}
                value={mRoomId}
                onChange={(e) => setMRoomId(e.target.value)}
              >
                <option value="">Seçilmedi</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Tarih & Saat</label>
              <input
                type="datetime-local"
                required
                className={inputClass}
                value={mScheduledAt}
                onChange={(e) => setMScheduledAt(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass}>Süre (dk)</label>
              <input
                type="number"
                min={15}
                step={5}
                required
                className={inputClass}
                value={mDuration}
                onChange={(e) => setMDuration(Number(e.target.value))}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>Konu (İsteğe bağlı)</label>
            <input
              className={inputClass}
              placeholder="Örn. Unit 3 - Past Continuous"
              value={mTopic}
              onChange={(e) => setMTopic(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Not (İsteğe bağlı)</label>
            <textarea
              rows={2}
              className={inputClass}
              value={mNote}
              onChange={(e) => setMNote(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setMakeupOpen(false)}>
              İptal
            </Button>
            <Button type="submit" loading={saving}>
              Planla
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
