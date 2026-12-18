import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  FileText,
  Flame,
  Gamepad2,
  MessageSquare,
  School,
  Snowflake,
  Trophy,
  Users,
} from 'lucide-react';
import { api } from '../../api/client';
import type {
  AppointmentDto,
  ChatRoomDto,
  ChildDto,
  ClassDto,
  GameAssignmentDto,
  HomeworkDto,
  NotificationDto,
  StreakDto,
  StudentAttendanceDto,
  StudentExamSummaryDto,
} from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import { Badge, Card, PageHeader, Spinner, formatDate, formatDateTime } from '../../components/Ui';

function StatCard({
  label,
  value,
  icon,
  to,
}: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  to?: string;
}) {
  const inner = (
    <Card className="p-4 transition-colors hover:border-indigo-200">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
          {icon}
        </div>
      </div>
    </Card>
  );
  return to ? <Link to={to}>{inner}</Link> : inner;
}

export function TeacherDashboard() {
  const user = useAuthStore((s) => s.user);
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [rooms, setRooms] = useState<ChatRoomDto[]>([]);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<ClassDto[]>('/classes').catch(() => ({ data: [] as ClassDto[] })),
      api.get<AppointmentDto[]>('/appointments?status=Requested').catch(() => ({ data: [] as AppointmentDto[] })),
      api.get<ChatRoomDto[]>('/chat/rooms').catch(() => ({ data: [] as ChatRoomDto[] })),
    ]).then(([c, a, r]) => {
      if (!active) return;
      setClasses(c.data);
      setAppointments(a.data);
      setRooms(r.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <Spinner />;

  return (
    <div>
      <PageHeader
        title={`Hoş geldiniz, ${user?.fullName}`}
        subtitle="Sınıflarınızın güncel durumu ve hızlı işlemler"
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Sınıflarım" value={classes.length} icon={<School className="h-5 w-5" />} to="/attendance" />
        <StatCard label="Bekleyen Randevu" value={appointments.length} icon={<CalendarClock className="h-5 w-5" />} to="/appointments" />
        <StatCard label="Aktif Sohbet Odası" value={rooms.length} icon={<MessageSquare className="h-5 w-5" />} to="/chat" />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Sınıflarım</h2>
            <Link to="/attendance" className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline">
              Yoklama al <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {classes.length === 0 ? (
            <p className="text-sm text-slate-500">Henüz atanmış sınıfınız yok.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {classes.map((c) => (
                <div key={c.id} className="flex items-center justify-between py-2.5">
                  <span className="text-sm font-medium text-slate-800">{c.name}</span>
                  <div className="flex gap-2">
                    <Link to="/curriculum" className="text-xs text-slate-600 hover:text-indigo-600">Müfredat</Link>
                    <Link to="/exams" className="text-xs text-slate-600 hover:text-indigo-600">Sınavlar</Link>
                    <Link to="/games" className="text-xs text-slate-600 hover:text-indigo-600">Oyunlar</Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Hızlı Erişim</h2>
          <div className="grid grid-cols-2 gap-3">
            {[
              { to: '/attendance', label: 'Yoklama Al', icon: <ClipboardCheck className="h-4 w-4" /> },
              { to: '/curriculum', label: 'Müfredat & Ödev', icon: <BookOpen className="h-4 w-4" /> },
              { to: '/exams', label: 'Sınav Oluştur', icon: <FileText className="h-4 w-4" /> },
              { to: '/games', label: 'Oyun Görevi Ver', icon: <Gamepad2 className="h-4 w-4" /> },
              { to: '/chat', label: 'Sınıf Sohbeti', icon: <MessageSquare className="h-4 w-4" /> },
              { to: '/appointments', label: 'Randevu Yönet', icon: <CalendarClock className="h-4 w-4" /> },
            ].map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40 hover:text-indigo-700"
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function StudentDashboard() {
  const user = useAuthStore((s) => s.user);
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [exams, setExams] = useState<StudentExamSummaryDto[]>([]);
  const [homeworks, setHomeworks] = useState<HomeworkDto[]>([]);
  const [gameTasks, setGameTasks] = useState<GameAssignmentDto[]>([]);
  const [streak, setStreak] = useState<StreakDto | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    async function load() {
      const [cRes, eRes, sRes] = await Promise.all([
        api.get<ClassDto[]>('/classes').catch(() => ({ data: [] as ClassDto[] })),
        api.get<StudentExamSummaryDto[]>(`/exams/students/${user!.id}`).catch(() => ({ data: [] as StudentExamSummaryDto[] })),
        api.get<StreakDto>('/streaks/mine').catch(() => ({ data: null as StreakDto | null })),
      ]);
      const cls = cRes.data;
      let hw: HomeworkDto[] = [];
      let gt: GameAssignmentDto[] = [];
      if (cls.length > 0) {
        const [hRes, gRes] = await Promise.all([
          api.get<HomeworkDto[]>(`/classes/${cls[0].id}/homework`).catch(() => ({ data: [] as HomeworkDto[] })),
          api.get<GameAssignmentDto[]>(`/classes/${cls[0].id}/game-assignments`).catch(() => ({ data: [] as GameAssignmentDto[] })),
        ]);
        hw = hRes.data;
        gt = gRes.data;
      }
      if (!active) return;
      setClasses(cls);
      setExams(eRes.data);
      setStreak(sRes.data);
      setHomeworks(hw);
      setGameTasks(gt);
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [user]);

  if (loading) return <Spinner />;

  const pendingExams = exams.filter((e) => !e.isSubmitted);
  const pendingHw = homeworks.filter((h) => !h.mySubmission);
  const pendingGames = gameTasks.filter((g) => !g.myProgress?.completed);

  return (
    <div>
      <PageHeader
        title={`Merhaba, ${user?.fullName}`}
        subtitle="Bekleyen ödevlerin, sınavların ve oyun görevlerin"
      />
      {streak && (() => {
        const safeGoal = Math.max(1, streak.weeklyGoal || 1);
        const pct = Math.min(100, Math.round((streak.weeklySessions / safeGoal) * 100));
        return (
          <Card className="mb-6 border-orange-200/80 bg-gradient-to-r from-amber-50 via-orange-50/70 to-rose-50/50 p-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-rose-500 text-white shadow-md shadow-orange-500/25">
                  <Flame className="h-8 w-8 fill-amber-200/40" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-orange-700">
                      Günlük Seri
                    </h2>
                    {streak.completedToday ? (
                      <Badge tone="emerald">Bugün tamamlandı</Badge>
                    ) : (
                      <Badge tone="amber">Bugün 1 aktivite yap!</Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-3xl font-black text-slate-900">
                    {streak.currentStreakDays} <span className="text-base font-bold text-slate-600">gün</span>
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Trophy className="h-3.5 w-3.5 text-amber-500" />
                      En uzun: {streak.longestStreakDays} gün
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Snowflake className="h-3.5 w-3.5 text-sky-500" />
                      {streak.freezeCount} dondurma hakkı
                    </span>
                  </div>
                </div>
              </div>

              <div className="w-full md:max-w-xs">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">
                    Haftalık Hedef: {streak.weeklySessions} / {streak.weeklyGoal}
                  </span>
                  <span className="font-bold text-orange-700">{streak.weeklyXp} XP</span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-white/90 ring-1 ring-orange-200/70">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-600 transition-all duration-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </div>
          </Card>
        );
      })()}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <StatCard label="Sınıflarım" value={classes.length} icon={<School className="h-5 w-5" />} />
        <StatCard label="Bekleyen Ödev" value={pendingHw.length} icon={<BookOpen className="h-5 w-5" />} to="/curriculum" />
        <StatCard label="Çözülecek Sınav" value={pendingExams.length} icon={<FileText className="h-5 w-5" />} to="/exams" />
        <StatCard label="Oyun Görevi" value={pendingGames.length} icon={<Gamepad2 className="h-5 w-5" />} to="/games" />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Yaklaşan Ödevler</h2>
            <Link to="/curriculum" className="text-xs font-medium text-indigo-600 hover:underline">Tümü</Link>
          </div>
          {pendingHw.length === 0 ? (
            <p className="text-sm text-slate-500">Bekleyen ödevin yok.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingHw.slice(0, 5).map((h) => (
                <div key={h.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="font-medium text-slate-800">{h.title}</span>
                  <Badge tone="amber">Son: {formatDate(h.dueAtUtc)}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Sınavlarım</h2>
            <Link to="/exams" className="text-xs font-medium text-indigo-600 hover:underline">Tümü</Link>
          </div>
          {exams.length === 0 ? (
            <p className="text-sm text-slate-500">Yayınlanmış sınav bulunmuyor.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {exams.slice(0, 5).map((e) => (
                <div key={e.examId} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <p className="font-medium text-slate-800">{e.title}</p>
                    <p className="text-xs text-slate-500">{e.className}</p>
                  </div>
                  {e.isSubmitted ? (
                    <Badge tone="emerald">%{e.percent ?? 0}</Badge>
                  ) : (
                    <Badge tone="indigo">Çözülmedi</Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export function ParentDashboard() {
  const user = useAuthStore((s) => s.user);
  const [loading, setLoading] = useState(true);
  const [children, setChildren] = useState<ChildDto[]>([]);
  const [attendance, setAttendance] = useState<Record<string, StudentAttendanceDto>>({});
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      const [chRes, nRes, aRes] = await Promise.all([
        api.get<ChildDto[]>('/users/my-children').catch(() => ({ data: [] as ChildDto[] })),
        api.get<NotificationDto[]>('/notifications/mine').catch(() => ({ data: [] as NotificationDto[] })),
        api.get<AppointmentDto[]>('/appointments').catch(() => ({ data: [] as AppointmentDto[] })),
      ]);
      const attMap: Record<string, StudentAttendanceDto> = {};
      await Promise.all(
        chRes.data.map(async (child) => {
          try {
            const res = await api.get<StudentAttendanceDto>(`/attendance/students/${child.id}`);
            attMap[child.id] = res.data;
          } catch {
            // ignore
          }
        }),
      );
      if (!active) return;
      setChildren(chRes.data);
      setAttendance(attMap);
      setNotifications(nRes.data);
      setAppointments(aRes.data);
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <Spinner />;

  const unread = notifications.filter((n) => !n.readAtUtc).length;

  return (
    <div>
      <PageHeader
        title={`Hoş geldiniz, ${user?.fullName}`}
        subtitle="Öğrencilerinizin devam, sınav ve randevu özeti"
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Kayıtlı Öğrenci" value={children.length} icon={<Users className="h-5 w-5" />} />
        <StatCard label="Okunmamış Bildirim" value={unread} icon={<Bell className="h-5 w-5" />} to="/attendance" />
        <StatCard label="Randevularım" value={appointments.length} icon={<CalendarClock className="h-5 w-5" />} to="/appointments" />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Öğrencilerim</h2>
          {children.length === 0 ? (
            <p className="text-sm text-slate-500">Hesabınıza bağlı öğrenci bulunmuyor.</p>
          ) : (
            <div className="space-y-3">
              {children.map((ch) => {
                const att = attendance[ch.id];
                return (
                  <div key={ch.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{ch.fullName}</p>
                      <p className="text-xs text-slate-500">{ch.email}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {att && <Badge tone="emerald">Devam %{att.attendancePercent}</Badge>}
                      <Link to="/exams" className="text-xs font-medium text-indigo-600 hover:underline">
                        Sınavlar
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Son Bildirimler</h2>
            <Link to="/attendance" className="text-xs font-medium text-indigo-600 hover:underline">Tümü</Link>
          </div>
          {notifications.length === 0 ? (
            <p className="text-sm text-slate-500">Bildirim bulunmuyor.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {notifications.slice(0, 5).map((n) => (
                <div key={n.id} className="py-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-slate-800">{n.title}</p>
                    <span className="text-[11px] text-slate-400">{formatDateTime(n.createdAtUtc)}</span>
                  </div>
                  <p className="text-xs text-slate-500">{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
