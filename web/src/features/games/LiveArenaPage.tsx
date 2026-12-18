import { useCallback, useEffect, useRef, useState } from 'react';
import type { HubConnection } from '@microsoft/signalr';
import {
  CheckCircle2,
  Crown,
  Flame,
  Maximize2,
  Minimize2,
  Moon,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Sun,
  Trophy,
  Users,
  XCircle,
  Zap,
  Eye,
  ArrowRight,
  LogOut,
} from 'lucide-react';
import { api, createArenaConnection, getErrorMessage } from '../../api/client';
import {
  TARGET_LANGS,
  type ArenaAnswerAck,
  type ArenaFinishedPayload,
  type ArenaParticipantDto,
  type ArenaQuestionEndedPayload,
  type ArenaQuestionPayload,
  type ArenaSessionDto,
  type ArenaSourceType,
  type ClassDto,
  type JoinArenaResult,
  type TargetLang,
  type WordSetDto,
} from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import { DirectionalText } from '../../components/DirectionalText';
import {
  Alert,
  Badge,
  Button,
  Card,
  PageHeader,
  Spinner,
  inputClass,
  labelClass,
} from '../../components/Ui';

type HostPhase = 'setup' | 'lobby' | 'question' | 'revealed' | 'finished';
type StudentPhase = 'join' | 'lobby' | 'question' | 'revealed' | 'finished';

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const OPTION_STYLES = [
  {
    key: 'A',
    shape: '▲',
    bg: 'bg-rose-600 hover:bg-rose-500 active:bg-rose-700',
    solid: 'bg-rose-500',
    ring: 'ring-rose-300',
    border: 'border-rose-400/50',
  },
  {
    key: 'B',
    shape: '◆',
    bg: 'bg-blue-600 hover:bg-blue-500 active:bg-blue-700',
    solid: 'bg-blue-500',
    ring: 'ring-blue-300',
    border: 'border-blue-400/50',
  },
  {
    key: 'C',
    shape: '●',
    bg: 'bg-amber-500 hover:bg-amber-400 active:bg-amber-600',
    solid: 'bg-amber-400',
    ring: 'ring-amber-200',
    border: 'border-amber-300/50',
  },
  {
    key: 'D',
    shape: '■',
    bg: 'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700',
    solid: 'bg-emerald-500',
    ring: 'ring-emerald-300',
    border: 'border-emerald-400/50',
  },
] as const;

function formatPin(pin: string): string {
  const digits = pin.replace(/\D/g, '');
  if (digits.length === 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return pin;
}

function getLangLabel(code: TargetLang): string {
  return TARGET_LANGS.find((l) => l.code === code)?.label ?? code;
}

function Podium({
  podium,
  dark,
  myId,
}: {
  podium: ArenaParticipantDto[];
  dark?: boolean;
  myId?: string;
}) {
  const first = podium[0];
  const second = podium[1];
  const third = podium[2];

  const slots = [
    {
      entry: second,
      place: 2,
      height: 'h-32 sm:h-40',
      pillar: 'bg-gradient-to-t from-slate-400 to-slate-200 text-slate-900',
      badge: 'bg-slate-200 text-slate-800',
      delay: 'animate-bounce [animation-duration:2.6s]',
    },
    {
      entry: first,
      place: 1,
      height: 'h-44 sm:h-52',
      pillar: 'bg-gradient-to-t from-amber-500 to-yellow-300 text-amber-950 shadow-xl shadow-amber-500/30',
      badge: 'bg-amber-300 text-amber-950',
      delay: 'animate-bounce [animation-duration:2.1s]',
    },
    {
      entry: third,
      place: 3,
      height: 'h-24 sm:h-32',
      pillar: 'bg-gradient-to-t from-orange-700 to-amber-600 text-orange-50',
      badge: 'bg-orange-600 text-white',
      delay: 'animate-bounce [animation-duration:3s]',
    },
  ];

  if (!first) {
    return (
      <p className={`py-8 text-center text-sm ${dark ? 'text-indigo-200' : 'text-slate-500'}`}>
        Podyuma çıkacak katılımcı bulunamadı.
      </p>
    );
  }

  return (
    <div className="mx-auto grid max-w-2xl grid-cols-3 items-end gap-3 pt-6 sm:gap-5">
      {slots.map(({ entry, place, height, pillar, badge, delay }) => (
        <div key={place} className="flex flex-col items-center">
          {entry ? (
            <>
              <div className={`mb-2 flex flex-col items-center text-center ${place === 1 ? delay : ''}`}>
                {place === 1 && <Crown className="mb-1 h-7 w-7 text-amber-400 drop-shadow" />}
                <p
                  className={`line-clamp-2 text-sm font-bold sm:text-base ${
                    dark ? 'text-white' : 'text-slate-900'
                  } ${myId && entry.studentId === myId ? 'underline decoration-amber-400 underline-offset-4' : ''}`}
                >
                  {entry.displayName}
                </p>
                <span className={`mt-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold ${badge}`}>
                  {entry.totalScore.toLocaleString('tr-TR')} puan
                </span>
              </div>
              <div
                className={`flex w-full flex-col items-center justify-center rounded-t-2xl font-black transition-all duration-500 ${height} ${pillar}`}
              >
                <span className="text-3xl sm:text-5xl">{place}.</span>
                <span className="mt-1 text-xs font-semibold opacity-80">
                  {entry.correctCount} doğru
                </span>
              </div>
            </>
          ) : (
            <div
              className={`w-full rounded-t-2xl border border-dashed opacity-30 ${height} ${
                dark ? 'border-indigo-400/50 bg-indigo-900/30' : 'border-slate-300 bg-slate-100'
              }`}
            />
          )}
        </div>
      ))}
    </div>
  );
}

function CircularTimer({
  remaining,
  total,
  dark,
}: {
  remaining: number;
  total: number;
  dark: boolean;
}) {
  const safeTotal = Math.max(1, total);
  const clamped = Math.max(0, Math.min(safeTotal, remaining));
  const pct = clamped / safeTotal;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - pct);
  const urgent = clamped <= 5;

  return (
    <div className="relative flex h-20 w-20 items-center justify-center">
      <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80">
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke={dark ? 'rgba(255,255,255,0.15)' : '#e2e8f0'}
          strokeWidth="7"
        />
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke={urgent ? '#f43f5e' : '#a855f7'}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-200 ease-linear"
        />
      </svg>
      <span
        className={`absolute text-2xl font-black tabular-nums ${
          urgent ? 'text-rose-400' : dark ? 'text-white' : 'text-slate-900'
        }`}
      >
        {Math.ceil(clamped)}
      </span>
    </div>
  );
}

function ArenaHostView() {
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Setup form
  const [classId, setClassId] = useState('');
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<TargetLang>('EN');
  const [level, setLevel] = useState('A1');
  const [unitNo, setUnitNo] = useState(1);
  const [questionCount, setQuestionCount] = useState(10);
  const [secondsPerQuestion, setSecondsPerQuestion] = useState(15);
  const [sourceType, setSourceType] = useState<ArenaSourceType>('Global');
  const [wordSetId, setWordSetId] = useState('');
  const [wordSets, setWordSets] = useState<WordSetDto[]>([]);

  // Stage appearance
  const [darkStage, setDarkStage] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));

  // Session state
  const [phase, setPhase] = useState<HostPhase>('setup');
  const [session, setSession] = useState<ArenaSessionDto | null>(null);
  const [participants, setParticipants] = useState<ArenaParticipantDto[]>([]);
  const [question, setQuestion] = useState<ArenaQuestionPayload | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [answerCount, setAnswerCount] = useState({ answered: 0, total: 0 });
  const [reveal, setReveal] = useState<ArenaQuestionEndedPayload | null>(null);
  const [finished, setFinished] = useState<ArenaFinishedPayload | null>(null);

  const connRef = useRef<HubConnection | null>(null);
  const sessionRef = useRef<ArenaSessionDto | null>(null);
  const participantsLenRef = useRef(0);
  const revealedIndexRef = useRef<number | null>(null);
  const deadlineRef = useRef<number>(0);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    participantsLenRef.current = participants.length;
  }, [participants]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    api
      .get<ClassDto[]>('/classes')
      .then((res) => {
        setClasses(res.data);
        if (res.data.length > 0) setClassId(res.data[0].id);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoadingClasses(false));
  }, []);

  useEffect(() => {
    api
      .get<WordSetDto[]>(`/games/word-sets?language=${language}`)
      .then((res) => {
        setWordSets(res.data);
        setWordSetId((prev) => (res.data.some((ws) => ws.id === prev) ? prev : ''));
      })
      .catch(() => setWordSets([]));
  }, [language]);

  const stopConnection = useCallback(async () => {
    const conn = connRef.current;
    connRef.current = null;
    if (conn) {
      try {
        await conn.stop();
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      void stopConnection();
    };
  }, [stopConnection]);

  const invokeReveal = useCallback(async (questionIndex: number) => {
    const conn = connRef.current;
    const sess = sessionRef.current;
    if (!conn || !sess) return;
    if (revealedIndexRef.current === questionIndex) return;
    revealedIndexRef.current = questionIndex;
    try {
      await conn.invoke('RevealAnswer', sess.id);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, []);

  // Countdown timer
  useEffect(() => {
    if (phase !== 'question' || !question) return;
    deadlineRef.current = Date.now() + question.seconds * 1000;
    setRemaining(question.seconds);

    const timer = window.setInterval(() => {
      const left = Math.max(0, (deadlineRef.current - Date.now()) / 1000);
      setRemaining(left);
      if (left <= 0) {
        window.clearInterval(timer);
        void invokeReveal(question.index);
      }
    }, 200);

    return () => window.clearInterval(timer);
  }, [phase, question, invokeReveal]);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore unsupported fullscreen errors
    }
  }

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    if (!classId) return;
    setBusy(true);
    setError(null);
    await stopConnection();
    try {
      const res = await api.post<ArenaSessionDto>('/live-arena/sessions', {
        classId,
        title: title.trim() || undefined,
        language,
        level,
        unitNo: Number(unitNo),
        questionCount: Number(questionCount),
        secondsPerQuestion: Number(secondsPerQuestion),
        sourceType,
        wordSetId: sourceType === 'Global' ? null : (wordSetId || null),
      });
      const created = res.data;
      setSession(created);
      setParticipants(created.participants ?? []);
      setQuestion(null);
      setReveal(null);
      setFinished(null);
      revealedIndexRef.current = null;

      const conn = createArenaConnection();
      conn.on('LobbyUpdated', (list: ArenaParticipantDto[]) => {
        setParticipants(list);
      });
      conn.on('QuestionStarted', (q: ArenaQuestionPayload) => {
        revealedIndexRef.current = null;
        setReveal(null);
        setQuestion(q);
        setAnswerCount({ answered: 0, total: participantsLenRef.current });
        setPhase('question');
      });
      conn.on('AnswerCountUpdated', (payload: { answered: number; total: number }) => {
        setAnswerCount(payload);
      });
      conn.on('QuestionEnded', (payload: ArenaQuestionEndedPayload) => {
        revealedIndexRef.current = payload.index;
        setReveal(payload);
        setPhase('revealed');
      });
      conn.on('GameFinished', (payload: ArenaFinishedPayload) => {
        setFinished(payload);
        setPhase('finished');
      });

      await conn.start();
      await conn.invoke('HostJoin', created.id);
      connRef.current = conn;
      setPhase('lobby');
    } catch (err) {
      setError(getErrorMessage(err));
      await stopConnection();
    } finally {
      setBusy(false);
    }
  }

  async function handleStartGame() {
    if (!connRef.current || !session) return;
    setBusy(true);
    setError(null);
    try {
      await connRef.current.invoke('StartGame', session.id);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleNextQuestion() {
    if (!connRef.current || !session) return;
    setBusy(true);
    setError(null);
    try {
      await connRef.current.invoke('NextQuestion', session.id);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleEndGame() {
    if (!connRef.current || !session) return;
    setBusy(true);
    setError(null);
    try {
      await connRef.current.invoke('EndGame', session.id);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    await stopConnection();
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
    }
    setSession(null);
    setParticipants([]);
    setQuestion(null);
    setReveal(null);
    setFinished(null);
    setError(null);
    revealedIndexRef.current = null;
    setPhase('setup');
  }

  if (loadingClasses) return <Spinner />;

  if (phase === 'setup') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Canlı Arena"
          subtitle="Akıllı tahta uyumlu gerçek zamanlı sınıf yarışması başlatın"
        />
        {error && <Alert>{error}</Alert>}

        <Card className="mx-auto max-w-2xl p-6">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white shadow-sm">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Yeni Yarışma Odası</h2>
              <p className="text-xs text-slate-500">
                Öğrenciler 6 haneli PIN kodu ile kendi cihazlarından katılır.
              </p>
            </div>
          </div>

          <form onSubmit={handleCreateSession} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Sınıf</label>
                <select
                  className={inputClass}
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  required
                >
                  {classes.length === 0 ? (
                    <option value="">Sınıf bulunamadı</option>
                  ) : (
                    classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className={labelClass}>Yarışma Başlığı (Opsiyonel)</label>
                <input
                  className={inputClass}
                  placeholder="Örn: Ünite 1 Kelime Yarışması"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={100}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className={labelClass}>Dil</label>
                <select
                  className={inputClass}
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as TargetLang)}
                >
                  {TARGET_LANGS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label} ({l.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Seviye</label>
                <select
                  className={inputClass}
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                >
                  {LEVELS.map((lv) => (
                    <option key={lv} value={lv}>
                      {lv}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Ünite No</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  className={inputClass}
                  value={unitNo}
                  onChange={(e) => setUnitNo(Number(e.target.value))}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Soru Kaynağı</label>
                <select
                  className={inputClass}
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as ArenaSourceType)}
                >
                  <option value="Global">Global Havuz</option>
                  <option value="TenantSet">Kurum Kelime Seti</option>
                  <option value="Mixed">Karma (Global + Kurum)</option>
                </select>
              </div>
              {(sourceType === 'TenantSet' || sourceType === 'Mixed') && (
                <div>
                  <label className={labelClass}>
                    Kelime Seti {sourceType === 'TenantSet' ? '(gerekli)' : '(opsiyonel)'}
                  </label>
                  <select
                    className={inputClass}
                    required={sourceType === 'TenantSet'}
                    value={wordSetId}
                    onChange={(e) => setWordSetId(e.target.value)}
                  >
                    <option value="">
                      {wordSets.length === 0 ? 'Bu dilde set bulunamadı' : 'Set seçiniz...'}
                    </option>
                    {wordSets.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {ws.name} ({ws.level} • Ü{ws.unitNo} • {ws.wordCount} kelime)
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Soru Sayısı</label>
                <input
                  type="number"
                  min={3}
                  max={50}
                  className={inputClass}
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  required
                />
              </div>
              <div>
                <label className={labelClass}>Soru Başına Süre (sn)</label>
                <input
                  type="number"
                  min={5}
                  max={120}
                  className={inputClass}
                  value={secondsPerQuestion}
                  onChange={(e) => setSecondsPerQuestion(Number(e.target.value))}
                  required
                />
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-4">
              <Button type="submit" size="lg" loading={busy} disabled={!classId}>
                <Zap className="h-4 w-4" /> Oda Oluştur
              </Button>
            </div>
          </form>
        </Card>
      </div>
    );
  }

  const stageTheme = darkStage
    ? 'bg-gradient-to-br from-slate-950 via-indigo-950 to-purple-950 text-white'
    : 'bg-gradient-to-br from-slate-50 via-indigo-50/70 to-white text-slate-900';

  const stageShell = isFullscreen
    ? `fixed inset-0 z-50 flex flex-col overflow-y-auto p-6 sm:p-10 ${stageTheme}`
    : `flex min-h-[calc(100vh-8rem)] flex-col rounded-2xl border p-5 shadow-lg sm:p-8 ${stageTheme} ${
        darkStage ? 'border-indigo-800/60' : 'border-slate-200'
      }`;

  const topBtnClass = darkStage
    ? 'inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-xs hover:bg-white/20'
    : 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50';

  const maxCount = reveal ? Math.max(1, ...reveal.optionCounts) : 1;
  const isLastQuestion = question ? question.index + 1 >= question.total : false;

  return (
    <div className={stageShell}>
      {/* Top toolbar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 px-3 py-1 text-xs font-bold tracking-wide text-indigo-300 ring-1 ring-indigo-400/30">
            <Zap className="h-3.5 w-3.5" /> CANLI ARENA
          </span>
          {session && (
            <span className={`text-sm font-semibold ${darkStage ? 'text-indigo-100' : 'text-slate-700'}`}>
              {session.title} · {session.className}
            </span>
          )}
          {session && phase !== 'lobby' && (
            <span
              className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold ${
                darkStage ? 'bg-white/10 text-indigo-200' : 'bg-slate-200 text-slate-700'
              }`}
            >
              PIN: {formatPin(session.joinPin)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDarkStage((v) => !v)}
            className={topBtnClass}
            title="Tema değiştir"
          >
            {darkStage ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{darkStage ? 'Açık Tema' : 'Koyu Tema'}</span>
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className={topBtnClass}
            title="Tam ekran"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Küçült' : 'Tam Ekran'}</span>
          </button>
          {phase !== 'finished' && (
            <button
              type="button"
              onClick={() => void handleEndGame()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-50"
            >
              <Square className="h-3 w-3 fill-current" /> Bitir
            </button>
          )}
        </div>
      </div>

      {error && (
        <Alert className="mb-4" tone="rose">
          {error}
        </Alert>
      )}

      {/* LOBBY */}
      {phase === 'lobby' && session && (
        <div className="flex flex-1 flex-col items-center justify-between gap-8 py-4">
          <div className="text-center">
            <p
              className={`text-sm font-semibold uppercase tracking-widest ${
                darkStage ? 'text-indigo-300' : 'text-indigo-600'
              }`}
            >
              Katılım PIN Kodu
            </p>
            <div
              className={`mt-3 inline-block rounded-3xl px-10 py-6 font-mono text-6xl font-black tracking-[0.18em] shadow-2xl sm:px-16 sm:py-8 sm:text-8xl ${
                darkStage
                  ? 'bg-white text-indigo-950 shadow-indigo-500/30'
                  : 'bg-indigo-600 text-white shadow-indigo-300'
              }`}
            >
              {formatPin(session.joinPin)}
            </div>
            <p className={`mt-4 text-sm ${darkStage ? 'text-indigo-200' : 'text-slate-600'}`}>
              {getLangLabel(session.language)} · {session.level} · Ünite {session.unitNo} ·{' '}
              {session.questionCount} soru · {session.secondsPerQuestion} sn
            </p>
          </div>

          <div className="w-full max-w-4xl">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-lg font-bold">
                <Users className="h-5 w-5 text-indigo-400" />
                <span>{participants.length} Oyuncu Katıldı</span>
              </div>
              <Button
                size="lg"
                onClick={() => void handleStartGame()}
                loading={busy}
                disabled={participants.length === 0}
                className="bg-emerald-500 px-7 py-3 text-base font-bold text-white shadow-lg shadow-emerald-500/30 hover:bg-emerald-400 disabled:bg-emerald-500/40"
              >
                <Play className="h-5 w-5 fill-current" /> Yarışmayı Başlat
              </Button>
            </div>

            <div
              className={`min-h-40 rounded-2xl border p-5 ${
                darkStage
                  ? 'border-white/10 bg-white/5 backdrop-blur-xs'
                  : 'border-slate-200 bg-white/80'
              }`}
            >
              {participants.length === 0 ? (
                <div className="flex h-32 items-center justify-center text-sm opacity-75">
                  Öğrencilerin PIN kodunu girerek katılması bekleniyor...
                </div>
              ) : (
                <div className="flex flex-wrap gap-2.5">
                  {participants.map((p) => (
                    <span
                      key={p.studentId}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold shadow-xs transition-all ${
                        darkStage
                          ? 'bg-indigo-500/30 text-white ring-1 ring-indigo-400/40'
                          : 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200'
                      }`}
                    >
                      <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      {p.displayName}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* QUESTION */}
      {phase === 'question' && question && (
        <div className="flex flex-1 flex-col justify-between gap-6">
          <div className="flex items-center justify-between gap-4">
            <div
              className={`rounded-xl px-4 py-2 text-lg font-extrabold ${
                darkStage ? 'bg-white/10 text-white' : 'bg-white text-slate-900 shadow-xs'
              }`}
            >
              {question.index + 1} / {question.total}
            </div>

            <CircularTimer remaining={remaining} total={question.seconds} dark={darkStage} />

            <div className="flex items-center gap-3">
              <div
                className={`rounded-xl px-4 py-2 text-center ${
                  darkStage ? 'bg-white/10' : 'bg-white shadow-xs'
                }`}
              >
                <p className="text-xl font-black tabular-nums">
                  {answerCount.answered} / {answerCount.total || participants.length}
                </p>
                <p className="text-[11px] opacity-75">Cevap</p>
              </div>
              <Button
                variant="secondary"
                onClick={() => void invokeReveal(question.index)}
                className={
                  darkStage
                    ? 'border-white/20 bg-white/15 text-white hover:bg-white/25'
                    : ''
                }
              >
                <Eye className="h-4 w-4" /> Cevabı Göster
              </Button>
            </div>
          </div>

          <div className="mx-auto my-auto flex max-w-4xl flex-col items-center text-center">
            {question.grammarTag && (
              <span className="mb-3 rounded-full bg-purple-500/25 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-purple-200 ring-1 ring-purple-400/40">
                {question.grammarTag}
              </span>
            )}
            <DirectionalText
              as="div"
              isRtl={question.isRtl}
              lang={session?.language}
              className="text-3xl font-black leading-tight tracking-tight sm:text-5xl lg:text-6xl"
            >
              {question.prompt}
            </DirectionalText>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
            {question.options.map((opt, idx) => {
              const style = OPTION_STYLES[idx % OPTION_STYLES.length];
              return (
                <div
                  key={idx}
                  className={`flex min-h-24 items-center gap-4 rounded-2xl px-6 py-5 text-white shadow-lg sm:min-h-28 ${style.solid}`}
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/20 text-xl font-black">
                    {style.shape}
                  </span>
                  <DirectionalText
                    as="span"
                    isRtl={false}
                    className="text-xl font-bold leading-snug sm:text-2xl"
                  >
                    {opt}
                  </DirectionalText>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* REVEALED */}
      {phase === 'revealed' && question && reveal && (
        <div className="flex flex-1 flex-col justify-between gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider opacity-70">
                Soru {question.index + 1} / {question.total} · Sonuçlar
              </p>
              <DirectionalText
                as="div"
                isRtl={question.isRtl}
                lang={session?.language}
                className="mt-1 text-2xl font-extrabold sm:text-3xl"
              >
                {question.prompt}
              </DirectionalText>
            </div>
            <Button
              size="lg"
              onClick={() => void handleNextQuestion()}
              loading={busy}
              className="bg-indigo-500 px-6 font-bold text-white shadow-lg hover:bg-indigo-400"
            >
              {isLastQuestion ? 'Yarışmayı Bitir' : 'Sonraki Soru'}{' '}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
            {/* Bar chart + options */}
            <div className="flex flex-col justify-between gap-5 lg:col-span-3">
              <div
                className={`rounded-2xl border p-6 ${
                  darkStage ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="grid h-48 grid-cols-4 items-end gap-4 sm:gap-6">
                  {question.options.map((_, idx) => {
                    const count = reveal.optionCounts[idx] ?? 0;
                    const pct = Math.max(8, Math.round((count / maxCount) * 100));
                    const isCorrect = idx === reveal.correctIndex;
                    const style = OPTION_STYLES[idx % OPTION_STYLES.length];
                    return (
                      <div key={idx} className="flex h-full flex-col items-center justify-end gap-2">
                        <span className="flex items-center gap-1 text-lg font-black tabular-nums">
                          {isCorrect && <CheckCircle2 className="h-5 w-5 text-emerald-400" />}
                          {count}
                        </span>
                        <div className="flex w-full flex-1 items-end">
                          <div
                            className={`w-full rounded-t-xl transition-all duration-500 ${style.solid} ${
                              isCorrect ? 'ring-4 ring-white/80' : 'opacity-50'
                            }`}
                            style={{ height: `${count === 0 ? 6 : pct}%` }}
                          />
                        </div>
                        <span className="text-sm font-bold opacity-80">{style.shape}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {question.options.map((opt, idx) => {
                  const isCorrect = idx === reveal.correctIndex;
                  const style = OPTION_STYLES[idx % OPTION_STYLES.length];
                  return (
                    <div
                      key={idx}
                      className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3.5 text-white transition-all ${style.solid} ${
                        isCorrect ? 'scale-[1.01] ring-4 ring-emerald-300 shadow-lg' : 'opacity-40'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="font-black">{style.shape}</span>
                        <span className="font-bold">{opt}</span>
                      </div>
                      {isCorrect && <CheckCircle2 className="h-5 w-5 shrink-0" />}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top 5 leaderboard */}
            <div
              className={`rounded-2xl border p-5 lg:col-span-2 ${
                darkStage ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-white'
              }`}
            >
              <h3 className="mb-3 flex items-center gap-2 text-base font-bold">
                <Trophy className="h-4 w-4 text-amber-400" /> İlk 5 Sıralama
              </h3>
              {reveal.leaderboard.length === 0 ? (
                <p className="text-sm opacity-70">Henüz puan alan yok.</p>
              ) : (
                <div className="space-y-2">
                  {reveal.leaderboard.slice(0, 5).map((p, i) => (
                    <div
                      key={p.studentId}
                      className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 ${
                        darkStage ? 'bg-white/10' : 'bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 text-center text-sm font-black opacity-75">
                          #{p.rank || i + 1}
                        </span>
                        <span className="truncate font-semibold">{p.displayName}</span>
                        {p.streak >= 2 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-500/20 px-1.5 py-0.5 text-[11px] font-bold text-orange-300">
                            <Flame className="h-3 w-3" /> {p.streak}
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 font-mono text-sm font-extrabold">
                        {p.totalScore.toLocaleString('tr-TR')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* FINISHED */}
      {phase === 'finished' && finished && (
        <div className="flex flex-1 flex-col gap-8">
          <div className="text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-4 py-1 text-xs font-bold uppercase tracking-widest text-amber-300">
              <Sparkles className="h-3.5 w-3.5" /> Yarışma Tamamlandı
            </span>
            <h2 className="mt-2 text-3xl font-black sm:text-4xl">Kazananlar Podyumu</h2>
          </div>

          <Podium podium={finished.podium} dark={darkStage} />

          <div
            className={`mx-auto w-full max-w-3xl rounded-2xl border p-5 ${
              darkStage ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-white'
            }`}
          >
            <h3 className="mb-3 text-sm font-bold uppercase tracking-wider opacity-75">
              Tüm Sıralama ({finished.leaderboard.length})
            </h3>
            <div className="divide-y divide-white/10">
              {finished.leaderboard.map((p, i) => (
                <div key={p.studentId} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="flex items-center gap-3">
                    <span className="w-7 text-center font-black opacity-70">#{p.rank || i + 1}</span>
                    <span className="font-semibold">{p.displayName}</span>
                    <span className="text-xs opacity-65">{p.correctCount} doğru</span>
                  </div>
                  <span className="font-mono font-extrabold">
                    {p.totalScore.toLocaleString('tr-TR')} puan
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-center pb-2">
            <Button size="lg" onClick={() => void handleReset()}>
              <RotateCcw className="h-4 w-4" /> Yeni Yarışma
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ArenaStudentView() {
  const user = useAuthStore((s) => s.user);
  const [phase, setPhase] = useState<StudentPhase>('join');
  const [pin, setPin] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [joined, setJoined] = useState<JoinArenaResult | null>(null);
  const [playerCount, setPlayerCount] = useState(1);
  const [question, setQuestion] = useState<ArenaQuestionPayload | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [ack, setAck] = useState<ArenaAnswerAck | null>(null);
  const [reveal, setReveal] = useState<ArenaQuestionEndedPayload | null>(null);
  const [finished, setFinished] = useState<ArenaFinishedPayload | null>(null);

  const connRef = useRef<HubConnection | null>(null);
  const deadlineRef = useRef(0);

  const stopConnection = useCallback(async () => {
    const conn = connRef.current;
    connRef.current = null;
    if (conn) {
      try {
        await conn.stop();
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      void stopConnection();
    };
  }, [stopConnection]);

  useEffect(() => {
    if (phase !== 'question' || !question) return;
    deadlineRef.current = Date.now() + question.seconds * 1000;
    setRemaining(question.seconds);

    const timer = window.setInterval(() => {
      const left = Math.max(0, (deadlineRef.current - Date.now()) / 1000);
      setRemaining(left);
      if (left <= 0) window.clearInterval(timer);
    }, 150);

    return () => window.clearInterval(timer);
  }, [phase, question]);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    const cleanPin = pin.replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      setError('Lütfen 6 haneli PIN kodunu girin.');
      return;
    }
    setJoining(true);
    setError(null);
    await stopConnection();
    try {
      const conn = createArenaConnection();
      conn.on('LobbyUpdated', (list: ArenaParticipantDto[]) => {
        setPlayerCount(list.length);
      });
      conn.on('QuestionStarted', (q: ArenaQuestionPayload) => {
        setQuestion(q);
        setSelectedIndex(null);
        setAck(null);
        setReveal(null);
        setPhase('question');
      });
      conn.on('QuestionEnded', (payload: ArenaQuestionEndedPayload) => {
        setReveal(payload);
        setPhase('revealed');
      });
      conn.on('GameFinished', (payload: ArenaFinishedPayload) => {
        setFinished(payload);
        setPhase('finished');
      });

      await conn.start();
      const result = await conn.invoke<JoinArenaResult>('JoinByPin', cleanPin);
      connRef.current = conn;
      setJoined(result);
      setPhase('lobby');
    } catch (err) {
      setError(getErrorMessage(err, 'Odaya katılınamadı. PIN kodunu kontrol edin.'));
      await stopConnection();
    } finally {
      setJoining(false);
    }
  }

  async function handleAnswer(idx: number) {
    if (!connRef.current || !joined || !question) return;
    if (selectedIndex !== null || submitting || remaining <= 0) return;
    setSelectedIndex(idx);
    setSubmitting(true);
    setError(null);
    try {
      const res = await connRef.current.invoke<ArenaAnswerAck>(
        'SubmitAnswer',
        joined.sessionId,
        question.index,
        idx,
      );
      setAck(res);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLeave() {
    await stopConnection();
    setJoined(null);
    setQuestion(null);
    setAck(null);
    setReveal(null);
    setFinished(null);
    setSelectedIndex(null);
    setPin('');
    setError(null);
    setPhase('join');
  }

  const myReveal = reveal?.leaderboard.find((p) => p.studentId === user?.id);
  const myFinal = finished?.leaderboard.find((p) => p.studentId === user?.id);

  if (phase === 'join') {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-11rem)] max-w-md flex-col items-center justify-center">
        <Card className="w-full p-7 text-center shadow-md">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white shadow-md">
            <Zap className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-black text-slate-900">Canlı Arena</h1>
          <p className="mt-1 text-sm text-slate-500">
            Tahtadaki 6 haneli PIN kodunu girerek yarışmaya katıl
          </p>

          {error && <Alert className="mt-4 text-left">{error}</Alert>}

          <form onSubmit={handleJoin} className="mt-6 space-y-4">
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              placeholder="000 000"
              value={pin}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                setPin(digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits);
              }}
              className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-4 text-center font-mono text-3xl font-black tracking-[0.25em] text-slate-900 placeholder:text-slate-300 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/15"
            />
            <Button type="submit" size="lg" loading={joining} className="w-full py-3.5 text-base font-bold">
              Katıl
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-10rem)] max-w-2xl flex-col gap-5">
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Zap className="h-4 w-4 shrink-0 text-indigo-600" />
          <span className="truncate text-sm font-bold text-slate-900">
            {joined?.title || 'Canlı Arena'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void handleLeave()}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-600"
        >
          <LogOut className="h-3.5 w-3.5" /> Ayrıl
        </button>
      </div>

      {error && <Alert>{error}</Alert>}

      {phase === 'lobby' && (
        <Card className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/60">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Katıldın! Öğretmenin başlatmasını bekle...
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            {joined?.className} · {joined?.questionCount} soru
          </p>
          <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-4 py-2 text-sm font-bold text-indigo-700">
            <Users className="h-4 w-4" /> {playerCount} oyuncu odada
          </div>
        </Card>
      )}

      {phase === 'question' && question && (
        <div className="flex flex-1 flex-col gap-5">
          {/* Countdown bar */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-600">
              <span>
                Soru {question.index + 1} / {question.total}
              </span>
              <span className={remaining <= 5 ? 'text-rose-600' : ''}>
                {Math.ceil(remaining)} sn
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full transition-[width] duration-150 ease-linear ${
                  remaining <= 5 ? 'bg-rose-500' : 'bg-indigo-600'
                }`}
                style={{
                  width: `${Math.max(0, Math.min(100, (remaining / Math.max(1, question.seconds)) * 100))}%`,
                }}
              />
            </div>
          </div>

          <Card className="p-6 text-center">
            {question.grammarTag && (
              <Badge tone="indigo" className="mb-2">
                {question.grammarTag}
              </Badge>
            )}
            <DirectionalText
              as="div"
              isRtl={question.isRtl}
              lang={joined?.language}
              className="text-2xl font-black text-slate-900 sm:text-3xl"
            >
              {question.prompt}
            </DirectionalText>
          </Card>

          {selectedIndex !== null ? (
            <Card className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              {submitting || !ack ? (
                <>
                  <Spinner className="py-2" />
                  <p className="mt-2 text-sm font-semibold text-slate-600">Cevabın gönderildi...</p>
                </>
              ) : ack.isCorrect ? (
                <>
                  <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                    <CheckCircle2 className="h-10 w-10" />
                  </div>
                  <p className="text-2xl font-black text-emerald-700">
                    Doğru! +{ack.points} puan
                  </p>
                  {ack.streak >= 2 && (
                    <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-orange-100 px-3 py-1 text-sm font-bold text-orange-700">
                      <Flame className="h-4 w-4" /> {ack.streak} seri!
                    </span>
                  )}
                  <p className="mt-3 text-sm text-slate-500">
                    Toplam puanın: <strong className="text-slate-800">{ack.totalScore}</strong>
                  </p>
                </>
              ) : (
                <>
                  <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                    <XCircle className="h-10 w-10" />
                  </div>
                  <p className="text-2xl font-black text-rose-700">Yanlış</p>
                  <p className="mt-2 text-sm text-slate-500">
                    Bir sonraki soruda yakalayabilirsin!
                  </p>
                </>
              )}
            </Card>
          ) : (
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
              {question.options.map((opt, idx) => {
                const style = OPTION_STYLES[idx % OPTION_STYLES.length];
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={remaining <= 0}
                    onClick={() => void handleAnswer(idx)}
                    className={`flex min-h-24 items-center gap-3.5 rounded-2xl px-5 py-5 text-left text-white shadow-md transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${style.bg}`}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/20 text-lg font-black">
                      {style.shape}
                    </span>
                    <span className="text-lg font-bold leading-snug">{opt}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {phase === 'revealed' && reveal && (
        <Card className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <Trophy className="mb-3 h-12 w-12 text-amber-500" />
          <h2 className="text-xl font-extrabold text-slate-900">
            {myReveal ? `${myReveal.rank}. sıradasın!` : 'Tur tamamlandı'}
          </h2>
          {myReveal && (
            <p className="mt-1 text-3xl font-black text-indigo-600">
              {myReveal.totalScore.toLocaleString('tr-TR')} puan
            </p>
          )}
          {question && question.options[reveal.correctIndex] !== undefined && (
            <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
              Doğru cevap: <strong>{question.options[reveal.correctIndex]}</strong>
            </div>
          )}
          <p className="mt-5 text-xs font-medium text-slate-500">
            Sonraki soru için öğretmenin bekleniyor...
          </p>
        </Card>
      )}

      {phase === 'finished' && finished && (
        <div className="space-y-5">
          <Card className="bg-gradient-to-br from-indigo-600 to-purple-600 p-7 text-center text-white shadow-lg">
            <Sparkles className="mx-auto mb-2 h-8 w-8 text-amber-300" />
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-100">
              Yarışma Bitti
            </p>
            <h2 className="mt-1 text-3xl font-black">
              {myFinal ? `${myFinal.rank}. oldun!` : 'Tebrikler!'}
            </h2>
            {myFinal && (
              <p className="mt-2 text-lg font-bold text-amber-200">
                {myFinal.totalScore.toLocaleString('tr-TR')} puan · {myFinal.correctCount} doğru
              </p>
            )}
            <p className="mt-3 text-xs text-indigo-100">
              Kazandığın XP ve günlük serin otomatik olarak profiline işlendi.
            </p>
          </Card>

          <Card className="p-6">
            <h3 className="text-center text-sm font-bold uppercase tracking-wider text-slate-500">
              İlk 3 Podyum
            </h3>
            <Podium podium={finished.podium} myId={user?.id} />
          </Card>

          <div className="flex justify-center">
            <Button variant="secondary" onClick={() => void handleLeave()}>
              <RotateCcw className="h-4 w-4" /> Başka Odaya Katıl
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function LiveArenaPage() {
  const role = useAuthStore((s) => s.user?.role);
  const isHost = role === 'Teacher' || role === 'Director';
  return isHost ? <ArenaHostView /> : <ArenaStudentView />;
}
