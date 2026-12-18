import { useEffect, useState } from 'react';
import { CheckCheck, ClipboardCheck, FileDown } from 'lucide-react';
import { api, downloadAuthenticatedFile, getErrorMessage } from '../../api/client';
import type {
  AttendanceSessionDto,
  AttendanceStatus,
  ChildDto,
  ClassDto,
  ClassStudentDto,
  NotificationDto,
  StudentAttendanceDto,
} from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Spinner,
  formatDateTime,
  inputClass,
} from '../../components/Ui';

const STATUS_META: Record<AttendanceStatus, { label: string; tone: 'emerald' | 'rose' | 'amber' | 'sky'; activeCls: string }> = {
  Present: { label: 'Var', tone: 'emerald', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
  Absent: { label: 'Yok', tone: 'rose', activeCls: 'bg-rose-600 text-white border-rose-600' },
  Late: { label: 'Geç', tone: 'amber', activeCls: 'bg-amber-500 text-white border-amber-500' },
  Excused: { label: 'İzinli', tone: 'sky', activeCls: 'bg-sky-600 text-white border-sky-600' },
};

const STATUSES: AttendanceStatus[] = ['Present', 'Absent', 'Late', 'Excused'];

export function AttendancePage() {
  const role = useAuthStore((s) => s.user?.role);
  if (role === 'Parent') return <ParentAttendanceView />;
  return <StaffAttendanceView />;
}

function StaffAttendanceView() {
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [classId, setClassId] = useState('');
  const [students, setStudents] = useState<ClassStudentDto[]>([]);
  const [sessions, setSessions] = useState<AttendanceSessionDto[]>([]);
  const [records, setRecords] = useState<Record<string, { status: AttendanceStatus; note: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    api.get<ClassDto[]>('/classes')
      .then((res) => {
        setClasses(res.data);
        if (res.data.length > 0) setClassId(res.data[0].id);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  async function loadClassData(cid: string) {
    if (!cid) return;
    setError(null);
    try {
      const [sRes, aRes] = await Promise.all([
        api.get<ClassStudentDto[]>(`/classes/${cid}/students`),
        api.get<AttendanceSessionDto[]>(`/classes/${cid}/attendance`),
      ]);
      setStudents(sRes.data);
      setSessions(aRes.data);
      const init: Record<string, { status: AttendanceStatus; note: string }> = {};
      sRes.data.forEach((st) => {
        init[st.id] = { status: 'Present', note: '' };
      });
      setRecords(init);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => {
    if (classId) void loadClassData(classId);
  }, [classId]);

  async function handleDownloadKarne(studentId: string) {
    setDownloadingId(studentId);
    setError(null);
    try {
      await downloadAuthenticatedFile(`/reports/students/${studentId}/report-card.pdf`, 'karne.pdf');
    } catch (err) {
      setError(getErrorMessage(err, 'PDF karne indirilemedi.'));
    } finally {
      setDownloadingId(null);
    }
  }

  function markAllPresent() {
    setRecords((prev) => {
      const next = { ...prev };
      students.forEach((s) => {
        next[s.id] = { status: 'Present', note: prev[s.id]?.note ?? '' };
      });
      return next;
    });
  }

  async function handleSubmit() {
    if (!classId || students.length === 0) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await api.post(`/classes/${classId}/attendance`, {
        lessonAt: new Date().toISOString(),
        records: students.map((s) => ({
          studentId: s.id,
          status: records[s.id]?.status ?? 'Present',
          note: records[s.id]?.note?.trim() || null,
        })),
      });
      setSuccess('Yoklama kaydedildi. Devamsız/geç öğrencilerin velilerine bildirim kuyruğa alındı.');
      await loadClassData(classId);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Yoklama"
        subtitle="Hızlı tek tık yoklama alın ve geçmiş oturumları inceleyin"
        actions={
          <select className={`${inputClass} w-56`} value={classId} onChange={(e) => setClassId(e.target.value)}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        }
      />

      {error && <Alert>{error}</Alert>}
      {success && <Alert tone="emerald">{success}</Alert>}

      {classes.length === 0 ? (
        <EmptyState title="Sınıf bulunamadı" icon={<ClipboardCheck className="h-8 w-8" />} />
      ) : (
        <>
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Yeni Yoklama ({students.length} öğrenci)</h2>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={markAllPresent} disabled={students.length === 0}>
                  <CheckCheck className="h-4 w-4" /> Herkesi Var Yap
                </Button>
                <Button size="sm" onClick={() => void handleSubmit()} loading={saving} disabled={students.length === 0}>
                  Yoklamayı Kaydet
                </Button>
              </div>
            </div>

            {students.length === 0 ? (
              <p className="text-sm text-slate-500">Bu sınıfta kayıtlı öğrenci yok.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {students.map((s) => {
                  const rec = records[s.id] ?? { status: 'Present' as AttendanceStatus, note: '' };
                  return (
                    <div key={s.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-medium text-slate-900">{s.fullName}</p>
                        <p className="text-xs text-slate-500">{s.email}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex gap-1">
                          {STATUSES.map((st) => {
                            const active = rec.status === st;
                            return (
                              <button
                                key={st}
                                type="button"
                                onClick={() =>
                                  setRecords((prev) => ({ ...prev, [s.id]: { ...rec, status: st } }))
                                }
                                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                                  active
                                    ? STATUS_META[st].activeCls
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                {STATUS_META[st].label}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          className={`${inputClass} w-40 py-1 text-xs`}
                          placeholder="Not (isteğe bağlı)"
                          value={rec.note}
                          onChange={(e) =>
                            setRecords((prev) => ({ ...prev, [s.id]: { ...rec, note: e.target.value } }))
                          }
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={downloadingId === s.id}
                          onClick={() => void handleDownloadKarne(s.id)}
                          title="PDF Karne İndir"
                        >
                          <FileDown className="h-3.5 w-3.5" /> Karne
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-base font-semibold">Son Yoklama Oturumları</h2>
            {sessions.length === 0 ? (
              <p className="text-sm text-slate-500">Henüz yoklama alınmamış.</p>
            ) : (
              <div className="space-y-2.5">
                {sessions.map((ses) => (
                  <div key={ses.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm">
                    <span className="font-medium text-slate-800">{formatDateTime(ses.lessonAtUtc)}</span>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone="emerald">Var: {ses.present}</Badge>
                      <Badge tone="rose">Yok: {ses.absent}</Badge>
                      <Badge tone="amber">Geç: {ses.late}</Badge>
                      <Badge tone="sky">İzinli: {ses.excused}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function ParentAttendanceView() {
  const [children, setChildren] = useState<ChildDto[]>([]);
  const [childId, setChildId] = useState('');
  const [att, setAtt] = useState<StudentAttendanceDto | null>(null);
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingKarne, setDownloadingKarne] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.get<ChildDto[]>('/users/my-children'),
      api.get<NotificationDto[]>('/notifications/mine'),
    ])
      .then(([cRes, nRes]) => {
        setChildren(cRes.data);
        setNotifications(nRes.data);
        if (cRes.data.length > 0) setChildId(cRes.data[0].id);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!childId) return;
    api.get<StudentAttendanceDto>(`/attendance/students/${childId}`)
      .then((res) => setAtt(res.data))
      .catch((err) => setError(getErrorMessage(err)));
  }, [childId]);

  async function markRead(id: string) {
    try {
      await api.post(`/notifications/${id}/read`);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, readAtUtc: new Date().toISOString() } : n)));
    } catch {
      // ignore
    }
  }

  async function handleDownloadKarne() {
    if (!childId) return;
    setDownloadingKarne(true);
    setError(null);
    try {
      await downloadAuthenticatedFile(`/reports/students/${childId}/report-card.pdf`, 'karne.pdf');
    } catch (err) {
      setError(getErrorMessage(err, 'PDF karne indirilemedi.'));
    } finally {
      setDownloadingKarne(false);
    }
  }

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Yoklama & Bildirimler"
        subtitle="Öğrencinizin devam durumu ve gelen bildirimler"
        actions={
          children.length > 0 ? (
            <>
              <select className={`${inputClass} w-56`} value={childId} onChange={(e) => setChildId(e.target.value)}>
                {children.map((ch) => (
                  <option key={ch.id} value={ch.id}>{ch.fullName}</option>
                ))}
              </select>
              <Button size="sm" variant="secondary" loading={downloadingKarne} onClick={() => void handleDownloadKarne()}>
                <FileDown className="h-4 w-4" /> PDF Karne
              </Button>
            </>
          ) : undefined
        }
      />
      {error && <Alert>{error}</Alert>}

      {att && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Card className="p-3 text-center"><p className="text-xs text-slate-500">Devam %</p><p className="text-xl font-bold text-indigo-700">%{att.attendancePercent}</p></Card>
            <Card className="p-3 text-center"><p className="text-xs text-slate-500">Var</p><p className="text-xl font-bold text-emerald-700">{att.present}</p></Card>
            <Card className="p-3 text-center"><p className="text-xs text-slate-500">Yok</p><p className="text-xl font-bold text-rose-700">{att.absent}</p></Card>
            <Card className="p-3 text-center"><p className="text-xs text-slate-500">Geç</p><p className="text-xl font-bold text-amber-700">{att.late}</p></Card>
            <Card className="p-3 text-center"><p className="text-xs text-slate-500">İzinli</p><p className="text-xl font-bold text-sky-700">{att.excused}</p></Card>
          </div>

          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3">
              <h2 className="text-sm font-semibold">Yoklama Geçmişi</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Tarih</th>
                    <th className="px-4 py-2.5">Sınıf</th>
                    <th className="px-4 py-2.5">Durum</th>
                    <th className="px-4 py-2.5">Not</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {att.items.length === 0 ? (
                    <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-500">Kayıt yok.</td></tr>
                  ) : (
                    att.items.map((item) => (
                      <tr key={item.sessionId}>
                        <td className="px-4 py-2.5">{formatDateTime(item.lessonAtUtc)}</td>
                        <td className="px-4 py-2.5">{item.className}</td>
                        <td className="px-4 py-2.5">
                          <Badge tone={STATUS_META[item.status].tone}>{STATUS_META[item.status].label}</Badge>
                        </td>
                        <td className="px-4 py-2.5 text-slate-500">{item.note ?? '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <Card className="p-5">
        <h2 className="mb-3 text-base font-semibold">Bildirimler</h2>
        {notifications.length === 0 ? (
          <p className="text-sm text-slate-500">Bildirim bulunmuyor.</p>
        ) : (
          <div className="space-y-2">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`flex items-start justify-between gap-3 rounded-lg border p-3 ${
                  n.readAtUtc ? 'border-slate-200 bg-white' : 'border-indigo-200 bg-indigo-50/40'
                }`}
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{n.body}</p>
                  <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(n.createdAtUtc)}</p>
                </div>
                {!n.readAtUtc && (
                  <Button size="sm" variant="secondary" onClick={() => void markRead(n.id)}>
                    Okundu
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
