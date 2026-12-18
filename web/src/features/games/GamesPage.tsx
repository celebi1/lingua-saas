import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Gamepad2, Play, Plus, Trophy, Users, Zap } from 'lucide-react';
import { api, getErrorMessage } from '../../api/client';
import {
  GAME_MODES,
  TARGET_LANGS,
  type AssignmentProgressDto,
  type ClassDto,
  type GameAssignmentDto,
  type GameMode,
  type GameSessionDto,
  type LeaderboardDto,
  type StrugglingWordDto,
  type TargetLang,
} from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import { GamePlayer } from './GamePlayer';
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
  inputClass,
  labelClass,
} from '../../components/Ui';

export function GamesPage() {
  const role = useAuthStore((s) => s.user?.role);
  const isStaff = role === 'Director' || role === 'Teacher';
  return isStaff ? <StaffGamesView /> : <StudentGamesView />;
}

function LeaderboardCard({ data }: { data: LeaderboardDto | null }) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-2">
        <Trophy className="h-4 w-4 text-amber-500" />
        <h3 className="text-sm font-semibold">Haftalık Sınıf Liderlik Tablosu</h3>
      </div>
      {!data || data.entries.length === 0 ? (
        <p className="text-xs text-slate-500">Bu hafta henüz oyun kaydı yok.</p>
      ) : (
        <div className="divide-y divide-slate-100 text-sm">
          {data.entries.map((e) => (
            <div
              key={e.studentId}
              className={`flex items-center justify-between py-2 ${e.isMe ? 'font-semibold text-indigo-700' : ''}`}
            >
              <div className="flex items-center gap-2.5">
                <span className="w-6 text-center text-xs font-bold text-slate-400">#{e.rank}</span>
                <span>{e.fullName}</span>
              </div>
              <Badge tone={e.rank === 1 ? 'amber' : 'indigo'}>{e.xp} XP</Badge>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function StaffGamesView() {
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [classId, setClassId] = useState('');
  const [assignments, setAssignments] = useState<GameAssignmentDto[]>([]);
  const [struggling, setStruggling] = useState<StrugglingWordDto[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardDto | null>(null);
  const [progress, setProgress] = useState<{ title: string; data: AssignmentProgressDto } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<TargetLang>('EN');
  const [level, setLevel] = useState('A1');
  const [unitNo, setUnitNo] = useState(1);
  const [modes, setModes] = useState<GameMode[]>(['Flashcards', 'MatchBlitz']);
  const [minSuccess, setMinSuccess] = useState(70);
  const [dueAt, setDueAt] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get<ClassDto[]>('/classes')
      .then((r) => {
        setClasses(r.data);
        if (r.data.length > 0) setClassId(r.data[0].id);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  async function loadClassData(cid: string) {
    if (!cid) return;
    try {
      const [aRes, sRes, lRes] = await Promise.all([
        api.get<GameAssignmentDto[]>(`/classes/${cid}/game-assignments`),
        api.get<StrugglingWordDto[]>(`/classes/${cid}/games/struggling-words?days=30&top=20`),
        api.get<LeaderboardDto>(`/classes/${cid}/games/leaderboard?weeksAgo=0`),
      ]);
      setAssignments(aRes.data);
      setStruggling(sRes.data);
      setLeaderboard(lRes.data);
    } catch (err) { setError(getErrorMessage(err)); }
  }

  useEffect(() => { if (classId) void loadClassData(classId); }, [classId]);

  function toggleMode(m: GameMode) {
    setModes((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!classId || modes.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      await api.post(`/classes/${classId}/game-assignments`, {
        title,
        language,
        level,
        unitNo: Number(unitNo),
        modes,
        minSuccessPercent: Number(minSuccess),
        dueAt: new Date(dueAt).toISOString(),
      });
      setCreateOpen(false);
      setTitle('');
      await loadClassData(classId);
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setSaving(false); }
  }

  async function openProgress(a: GameAssignmentDto) {
    try {
      const r = await api.get<AssignmentProgressDto>(`/game-assignments/${a.id}/progress`);
      setProgress({ title: a.title, data: r.data });
    } catch (err) { setError(getErrorMessage(err)); }
  }

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Oyunlar & Analiz"
        subtitle="Ünite oyun görevleri atayın, zorlanılan kelimeleri ve liderlik tablosunu takip edin"
        actions={
          <>
            <select className={`${inputClass} w-52`} value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <Link
              to="/arena"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
            >
              <Zap className="h-4 w-4" /> Canlı Arena
            </Link>
            <Button onClick={() => setCreateOpen(true)} disabled={!classId}>
              <Plus className="h-4 w-4" /> Görev Ata
            </Button>
          </>
        }
      />
      {error && <Alert>{error}</Alert>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card className="p-5">
            <h2 className="mb-3 text-base font-semibold">Oyun Görevleri</h2>
            {assignments.length === 0 ? (
              <p className="text-sm text-slate-500">Henüz atanmış oyun görevi yok.</p>
            ) : (
              <div className="space-y-3">
                {assignments.map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
                    <div>
                      <p className="font-semibold text-slate-900">{a.title}</p>
                      <p className="text-xs text-slate-500">
                        {a.language} · {a.level} · Ünite {a.unitNo} · Min %{a.minSuccessPercent} · Son: {formatDate(a.dueAtUtc)}
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => void openProgress(a)}>
                      <Users className="h-3.5 w-3.5" /> İlerleme
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
              <BarChart3 className="h-4 w-4 text-rose-600" />
              <h2 className="text-sm font-semibold">En Çok Zorlanılan Kelimeler (Son 30 Gün)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2">Kelime</th>
                    <th className="px-4 py-2">Anlam</th>
                    <th className="px-4 py-2">Hata %</th>
                    <th className="px-4 py-2">Öğrenci</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {struggling.length === 0 ? (
                    <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-500">Henüz veri yok.</td></tr>
                  ) : (
                    struggling.map((w) => (
                      <tr key={w.itemId}>
                        <td className="px-4 py-2 font-medium">{w.word}</td>
                        <td className="px-4 py-2 text-slate-600">{w.meaningTr}</td>
                        <td className="px-4 py-2"><Badge tone="rose">%{w.wrongPercent}</Badge></td>
                        <td className="px-4 py-2">{w.studentsAffected}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <LeaderboardCard data={leaderboard} />
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Yeni Oyun Görevi Ata">
        <form onSubmit={handleCreate} className="space-y-3">
          <div><label className={labelClass}>Görev Başlığı</label><input className={inputClass} required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className={labelClass}>Dil</label>
              <select className={inputClass} value={language} onChange={(e) => setLanguage(e.target.value as TargetLang)}>
                {TARGET_LANGS.map((l) => <option key={l.code} value={l.code}>{l.code}</option>)}
              </select>
            </div>
            <div><label className={labelClass}>Seviye</label><input className={inputClass} required value={level} onChange={(e) => setLevel(e.target.value)} /></div>
            <div><label className={labelClass}>Ünite</label><input type="number" min={1} className={inputClass} required value={unitNo} onChange={(e) => setUnitNo(Number(e.target.value))} /></div>
          </div>
          <div>
            <label className={labelClass}>Oyun Modları</label>
            <div className="grid grid-cols-2 gap-1.5">
              {GAME_MODES.map((m) => (
                <label key={m.value} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
                  <input type="checkbox" checked={modes.includes(m.value)} onChange={() => toggleMode(m.value)} />
                  {m.label}
                </label>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelClass}>Min. Başarı %</label><input type="number" min={1} max={100} className={inputClass} value={minSuccess} onChange={(e) => setMinSuccess(Number(e.target.value))} /></div>
            <div><label className={labelClass}>Son Tarih</label><input type="datetime-local" className={inputClass} required value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></div>
          </div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setCreateOpen(false)}>İptal</Button><Button type="submit" loading={saving} disabled={modes.length === 0}>Ata</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(progress)} onClose={() => setProgress(null)} title={`İlerleme — ${progress?.title ?? ''}`} maxWidth="max-w-2xl">
        {progress && (
          <div className="space-y-3">
            <Badge tone="indigo">{progress.data.completedStudents} / {progress.data.totalStudents} öğrenci tamamladı</Badge>
            <div className="divide-y divide-slate-100">
              {progress.data.students.map((st) => (
                <div key={st.studentId} className="py-2.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{st.fullName}</span>
                    <Badge tone={st.completed ? 'emerald' : 'amber'}>{st.completed ? 'Tamamlandı' : 'Devam ediyor'}</Badge>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {st.modes.map((m) => (
                      <Badge key={m.mode} tone={m.passed ? 'emerald' : 'slate'}>
                        {m.mode}: %{m.bestPercent}
                      </Badge>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function StudentGamesView() {
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [classId, setClassId] = useState('');
  const [assignments, setAssignments] = useState<GameAssignmentDto[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardDto | null>(null);
  const [session, setSession] = useState<GameSessionDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Free practice
  const [pLang, setPLang] = useState<TargetLang>('EN');
  const [pLevel, setPLevel] = useState('A1');
  const [pUnit, setPUnit] = useState(1);

  useEffect(() => {
    api.get<ClassDto[]>('/classes')
      .then((r) => {
        setClasses(r.data);
        if (r.data.length > 0) setClassId(r.data[0].id);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  async function loadClassData(cid: string) {
    if (!cid) return;
    try {
      const [aRes, lRes] = await Promise.all([
        api.get<GameAssignmentDto[]>(`/classes/${cid}/game-assignments`),
        api.get<LeaderboardDto>(`/classes/${cid}/games/leaderboard?weeksAgo=0`),
      ]);
      setAssignments(aRes.data);
      setLeaderboard(lRes.data);
    } catch { /* ignore */ }
  }

  useEffect(() => { if (classId) void loadClassData(classId); }, [classId]);

  async function startSession(opts: { mode: GameMode; language: TargetLang; level: string; unitNo: number; assignmentId?: string }) {
    setStarting(true);
    setError(null);
    try {
      const r = await api.post<GameSessionDto>('/games/sessions', {
        ...opts,
        classId: classId || null,
        count: 10,
      });
      setSession(r.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setStarting(false);
    }
  }

  if (loading) return <Spinner />;
  if (session) {
    return (
      <GamePlayer
        session={session}
        onExit={(completed) => {
          setSession(null);
          if (completed && classId) void loadClassData(classId);
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Oyunlar"
        subtitle="Görevlerini tamamla veya serbest pratik ile XP kazan"
        actions={
          <>
            <Link
              to="/arena"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
            >
              <Zap className="h-4 w-4" /> Canlı Arena
            </Link>
            {classes.length > 0 && (
              <select className={`${inputClass} w-52`} value={classId} onChange={(e) => setClassId(e.target.value)}>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
          </>
        }
      />
      {error && <Alert>{error}</Alert>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            <h2 className="mb-3 text-base font-semibold">Atanan Görevler</h2>
            {assignments.length === 0 ? (
              <EmptyState title="Atanmış görev yok" icon={<Gamepad2 className="h-7 w-7" />} />
            ) : (
              <div className="space-y-3">
                {assignments.map((a) => (
                  <div key={a.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{a.title}</p>
                        <p className="text-xs text-slate-500">
                          {a.language} · {a.level} · Ünite {a.unitNo} · Hedef %{a.minSuccessPercent} · Son: {formatDate(a.dueAtUtc)}
                        </p>
                      </div>
                      {a.myProgress?.completed && <Badge tone="emerald">Tamamlandı</Badge>}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {a.modes.map((m) => {
                        const mp = a.myProgress?.modes.find((x) => x.mode === m);
                        const meta = GAME_MODES.find((x) => x.value === m);
                        return (
                          <Button
                            key={m}
                            size="sm"
                            variant={mp?.passed ? 'secondary' : 'primary'}
                            disabled={starting}
                            onClick={() => void startSession({ mode: m, language: a.language, level: a.level, unitNo: a.unitNo, assignmentId: a.id })}
                          >
                            <Play className="h-3.5 w-3.5" /> {meta?.label ?? m}
                            {mp ? ` (%${mp.bestPercent})` : ''}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-base font-semibold">Serbest Pratik</h2>
            <div className="mb-4 flex flex-wrap gap-3">
              <div className="w-36">
                <label className={labelClass}>Dil</label>
                <select className={inputClass} value={pLang} onChange={(e) => setPLang(e.target.value as TargetLang)}>
                  {TARGET_LANGS.map((l) => <option key={l.code} value={l.code}>{l.code} — {l.label}</option>)}
                </select>
              </div>
              <div className="w-24">
                <label className={labelClass}>Seviye</label>
                <input className={inputClass} value={pLevel} onChange={(e) => setPLevel(e.target.value)} />
              </div>
              <div className="w-24">
                <label className={labelClass}>Ünite</label>
                <input type="number" min={1} className={inputClass} value={pUnit} onChange={(e) => setPUnit(Number(e.target.value))} />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {GAME_MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  disabled={starting}
                  onClick={() => void startSession({ mode: m.value, language: pLang, level: pLevel, unitNo: pUnit })}
                  className="flex flex-col items-start rounded-xl border border-slate-200 p-3 text-left hover:border-indigo-400 hover:bg-indigo-50/40"
                >
                  <span className="text-sm font-semibold text-slate-900">{m.label}</span>
                  <span className="mt-0.5 text-xs text-slate-500">{m.desc}</span>
                </button>
              ))}
            </div>
          </Card>
        </div>

        <LeaderboardCard data={leaderboard} />
      </div>
    </div>
  );
}
