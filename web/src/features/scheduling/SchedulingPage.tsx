import { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  DoorOpen,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api, getErrorMessage } from '../../api/client';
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

const DAYS: { value: DayOfWeek; label: string }[] = [
  { value: 'Monday', label: 'Pazartesi' },
  { value: 'Tuesday', label: 'Salı' },
  { value: 'Wednesday', label: 'Çarşamba' },
  { value: 'Thursday', label: 'Perşembe' },
  { value: 'Friday', label: 'Cuma' },
  { value: 'Saturday', label: 'Cumartesi' },
  { value: 'Sunday', label: 'Pazar' },
];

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

  // Create slot modal (Director)
  const [slotOpen, setSlotOpen] = useState(false);
  const [sClassId, setSClassId] = useState('');
  const [sTeacherId, setSTeacherId] = useState('');
  const [sRoomId, setSRoomId] = useState('');
  const [sDay, setSDay] = useState<DayOfWeek>('Monday');
  const [sStart, setSStart] = useState('09:00');
  const [sEnd, setSEnd] = useState('10:30');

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

  function openSlotModal() {
    setFormError(null);
    const firstClass = classes[0];
    setSClassId(firstClass?.id ?? '');
    setSTeacherId(firstClass?.teacherId ?? teachers[0]?.id ?? '');
    setSRoomId(rooms[0]?.id ?? '');
    setSDay('Monday');
    setSStart('09:00');
    setSEnd('10:30');
    setSlotOpen(true);
  }

  async function handleCreateSlot(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/scheduling/slots', {
        classId: sClassId,
        teacherId: sTeacherId,
        roomId: sRoomId,
        dayOfWeek: sDay,
        startTime: sStart,
        endTime: sEnd,
      });
      setSlotOpen(false);
      await loadSlots(filterClassId, filterTeacherId, filterRoomId);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSlot(id: string) {
    setError(null);
    try {
      await api.delete(`/scheduling/slots/${id}`);
      setSlots((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(getErrorMessage(err));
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

  return (
    <div>
      <PageHeader
        title="Ders Programı"
        subtitle="Haftalık ders programı, derslikler ve telafi derslerini takip edin"
        actions={
          <>
            {tab === 'weekly' && isDirector && (
              <Button onClick={openSlotModal}>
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

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {DAYS.map((day) => {
              const daySlots = slots
                .filter((s) => s.dayOfWeek === day.value)
                .sort((a, b) => a.startTime.localeCompare(b.startTime));
              return (
                <Card key={day.value} className="flex flex-col overflow-hidden">
                  <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-center text-xs font-semibold text-slate-700">
                    {day.label}
                  </div>
                  <div className="flex-1 space-y-2 p-2.5">
                    {daySlots.length === 0 ? (
                      <p className="py-6 text-center text-[11px] text-slate-400">Ders yok</p>
                    ) : (
                      daySlots.map((slot) => (
                        <div
                          key={slot.id}
                          className="group relative rounded-lg border border-slate-200 bg-indigo-50/40 p-2.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span className="font-semibold text-indigo-700">
                              {shortTime(slot.startTime)} - {shortTime(slot.endTime)}
                            </span>
                            {isDirector && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteSlot(slot.id)}
                                title="Sil"
                                className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          <p className="mt-1 font-semibold text-slate-900">{slot.className}</p>
                          <p className="truncate text-[11px] text-slate-600">{slot.teacherName}</p>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            {slot.roomName}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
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

      <Modal open={slotOpen} onClose={() => setSlotOpen(false)} title="Haftalık Programa Ders Ekle">
        <form onSubmit={handleCreateSlot} className="space-y-3">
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
          <div className="grid grid-cols-2 gap-3">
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
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Gün</label>
              <select
                className={inputClass}
                value={sDay}
                onChange={(e) => setSDay(e.target.value as DayOfWeek)}
              >
                {DAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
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
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setSlotOpen(false)}>
              İptal
            </Button>
            <Button type="submit" loading={saving}>
              Ekle
            </Button>
          </div>
        </form>
      </Modal>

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
