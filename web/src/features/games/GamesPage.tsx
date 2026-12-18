import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  BarChart3,
  CheckCircle2,
  Compass,
  Gamepad2,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Star,
  Target,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { api, getErrorMessage } from '../../api/client';
import {
  ARCADE_GAMES,
  GAME_MODES,
  TARGET_LANGS,
  type ArcadeBestDto,
  type ArcadeGameType,
  type AssignmentProgressDto,
  type CatalogFiltersDto,
  type ClassDto,
  type GameAssignmentDto,
  type GameDifficulty,
  type GameMode,
  type GameSessionDto,
  type LanguageDto,
  type LeaderboardDto,
  type LevelDto,
  type PlacementMiniQuestionDto,
  type PlacementMiniResultDto,
  type PlacementMiniStartResponse,
  type StrugglingWordDto,
  type StudentLanguageProfileDto,
  type TargetLang,
  type VocabularyDto,
  type WordSetDto,
} from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import { DirectionalText } from '../../components/DirectionalText';
import { GameShell } from '../../games/GameShell';
import type { ArcadeWord } from '../../games/types';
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

const ARCADE_SET = new Set<string>(ARCADE_GAMES.map((g) => g.value));
const VALID_LANG_SET = new Set<string>(TARGET_LANGS.map((l) => l.code));
const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
const DIFFICULTY_OPTIONS: { value: GameDifficulty; label: string }[] = [
  { value: 'Easy', label: 'Rahat' },
  { value: 'Normal', label: 'Standart' },
  { value: 'Hard', label: 'Uzman' },
];

function defaultProfile(languageCode: TargetLang): StudentLanguageProfileDto {
  return {
    languageCode,
    currentLevel: 'A1',
    preferredDifficulty: 'Normal',
    placementCompletedAtUtc: null,
  };
}

function isArcadeMode(mode: GameMode | string): mode is ArcadeGameType {
  return ARCADE_SET.has(mode);
}

const CLASSIC_MODES = GAME_MODES.filter((m) => !isArcadeMode(m.value));

function mapVocabulary(list: VocabularyDto[], lang: TargetLang): ArcadeWord[] {
  const seen = new Set<string>();
  const out: ArcadeWord[] = [];
  for (const v of list) {
    if (seen.has(v.id)) continue;
    seen.add(v.id);
    out.push({
      id: v.id,
      word: v.word,
      meaningTr: v.meaningTr,
      exampleSentence: v.exampleSentence,
      grammarTag: v.grammarTag,
      isRtl: v.isRtl || lang === 'AR',
    });
  }
  return out;
}

async function fetchArcadeWords(opts: {
  language: TargetLang;
  level: string;
  unitNo?: number | null;
  classId?: string | null;
  wordSetId?: string | null;
}): Promise<ArcadeWord[]> {
  const primary: Record<string, string | number> = { language: opts.language };
  if (opts.wordSetId) {
    primary.wordSetId = opts.wordSetId;
  } else {
    primary.level = opts.level;
    if (opts.unitNo && opts.unitNo > 0) primary.unitNo = opts.unitNo;
    if (opts.classId) primary.classId = opts.classId;
  }

  const r1 = await api.get<VocabularyDto[]>('/games/vocabulary', { params: primary });
  let pool = r1.data;

  if (pool.length < 4) {
    const r2 = await api.get<VocabularyDto[]>('/games/vocabulary', {
      params: { language: opts.language, level: opts.level },
    });
    pool = [...pool, ...r2.data];
  }

  if (pool.length < 4) {
    const r3 = await api.get<VocabularyDto[]>('/games/vocabulary', {
      params: { language: opts.language },
    });
    pool = [...pool, ...r3.data];
  }

  return mapVocabulary(pool, opts.language);
}

interface ActiveArcadeRun {
  gameType: ArcadeGameType;
  words: ArcadeWord[];
  language: TargetLang;
  level: string;
  unitNo: number;
  difficulty: GameDifficulty;
  assignmentId?: string | null;
}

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
  const [minStars, setMinStars] = useState('');
  const [targetScore, setTargetScore] = useState('');
  const [wordSetId, setWordSetId] = useState('');
  const [wordSets, setWordSets] = useState<WordSetDto[]>([]);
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

  useEffect(() => {
    api.get<WordSetDto[]>('/games/word-sets', { params: { language } })
      .then((r) => setWordSets(r.data))
      .catch(() => setWordSets([]));
  }, [language]);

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
        minStars: minStars ? Number(minStars) : null,
        targetScore: targetScore ? Number(targetScore) : null,
        wordSetId: wordSetId || null,
      });
      setCreateOpen(false);
      setTitle('');
      setMinStars('');
      setTargetScore('');
      setWordSetId('');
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
                      {(a.minStars || a.targetScore) && (
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {a.minStars && <Badge tone="amber">Min {a.minStars} ★</Badge>}
                          {a.targetScore && <Badge tone="indigo">Hedef {a.targetScore} puan</Badge>}
                        </div>
                      )}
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

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Yeni Oyun Görevi Ata" maxWidth="max-w-lg">
        <form onSubmit={handleCreate} className="space-y-3">
          <div><label className={labelClass}>Görev Başlığı</label><input className={inputClass} required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className={labelClass}>Dil</label>
              <select
                className={inputClass}
                value={language}
                onChange={(e) => {
                  setLanguage(e.target.value as TargetLang);
                  setWordSetId('');
                }}
              >
                {TARGET_LANGS.map((l) => <option key={l.code} value={l.code}>{l.code}</option>)}
              </select>
            </div>
            <div><label className={labelClass}>Seviye</label><input className={inputClass} required value={level} onChange={(e) => setLevel(e.target.value)} /></div>
            <div><label className={labelClass}>Ünite</label><input type="number" min={1} className={inputClass} required value={unitNo} onChange={(e) => setUnitNo(Number(e.target.value))} /></div>
          </div>

          {wordSets.length > 0 && (
            <div>
              <label className={labelClass}>Özel Kelime Seti (Opsiyonel)</label>
              <select className={inputClass} value={wordSetId} onChange={(e) => setWordSetId(e.target.value)}>
                <option value="">— Ünite havuzunu kullan —</option>
                {wordSets.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ws.level} · {ws.wordCount} kelime)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className={labelClass}>Oyun Modları</label>
            <div className="grid grid-cols-2 gap-1.5">
              {GAME_MODES.map((m) => (
                <label key={m.value} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
                  <input type="checkbox" checked={modes.includes(m.value)} onChange={() => toggleMode(m.value)} />
                  <span className="truncate">{m.label}</span>
                  {isArcadeMode(m.value) && (
                    <span className="ml-auto rounded bg-indigo-100 px-1 py-0.5 text-[10px] font-bold text-indigo-700">
                      {m.value.endsWith('3D') ? '3D' : '2D'}
                    </span>
                  )}
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelClass}>Min. Başarı %</label><input type="number" min={1} max={100} className={inputClass} value={minSuccess} onChange={(e) => setMinSuccess(Number(e.target.value))} /></div>
            <div><label className={labelClass}>Son Tarih</label><input type="datetime-local" className={inputClass} required value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Min. Yıldız (1–3, Ops.)</label>
              <input
                type="number"
                min={1}
                max={3}
                placeholder="Örn: 2"
                className={inputClass}
                value={minStars}
                onChange={(e) => setMinStars(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass}>Hedef Skor (Ops.)</label>
              <input
                type="number"
                min={0}
                step={50}
                placeholder="Örn: 500"
                className={inputClass}
                value={targetScore}
                onChange={(e) => setTargetScore(e.target.value)}
              />
            </div>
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
                        {isArcadeMode(m.mode)
                          ? `${m.mode}: ${m.bestStars ?? 0}★ · ${m.bestScore ?? 0}p`
                          : `${m.mode}: %${m.bestPercent}`}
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
  const [curriculumLangs, setCurriculumLangs] = useState<LanguageDto[]>([]);
  const [classId, setClassId] = useState('');
  const [assignments, setAssignments] = useState<GameAssignmentDto[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardDto | null>(null);
  const [bests, setBests] = useState<Record<string, ArcadeBestDto>>({});
  const [wordSets, setWordSets] = useState<WordSetDto[]>([]);
  const [session, setSession] = useState<GameSessionDto | null>(null);
  const [arcadeRun, setArcadeRun] = useState<ActiveArcadeRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Dynamic catalog filters ('' means "Tüm Üniteler")
  const [pLang, setPLang] = useState<TargetLang>('EN');
  const [pLevel, setPLevel] = useState('A1');
  const [pUnit, setPUnit] = useState<number | ''>('');
  const [pWordSetId, setPWordSetId] = useState('');
  const [catalog, setCatalog] = useState<CatalogFiltersDto | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);

  // Student language profile & personalized hero card
  const [profile, setProfile] = useState<StudentLanguageProfileDto>(() => defaultProfile('EN'));
  const [savingProfile, setSavingProfile] = useState(false);
  const [personalizedGame, setPersonalizedGame] = useState<ArcadeGameType | 'RANDOM'>('RANDOM');

  // Level / placement mini-game modal
  const [levelModalOpen, setLevelModalOpen] = useState(false);
  const [modalView, setModalView] = useState<'manual' | 'quiz' | 'result'>('manual');
  const [placementQuestions, setPlacementQuestions] = useState<PlacementMiniQuestionDto[]>([]);
  const [placementIdx, setPlacementIdx] = useState(0);
  const [placementAnswers, setPlacementAnswers] = useState<{ itemId: string; selectedMeaning: string }[]>([]);
  const [placementResult, setPlacementResult] = useState<PlacementMiniResultDto | null>(null);
  const [placementLoading, setPlacementLoading] = useState(false);
  const [placementError, setPlacementError] = useState<string | null>(null);

  const levelsCacheRef = useRef<Record<string, LevelDto[]>>({});
  const pendingLevelRef = useRef<string | null>(null);
  const pLangRef = useRef<TargetLang>(pLang);
  const initialClassMatchedRef = useRef(false);
  const initialDefaultAppliedRef = useRef(false);

  useEffect(() => {
    pLangRef.current = pLang;
  }, [pLang]);

  const loadArcadeBests = useCallback(async () => {
    try {
      const r = await api.get<ArcadeBestDto[]>('/games/arcade-bests');
      const map: Record<string, ArcadeBestDto> = {};
      for (const b of r.data) map[b.gameType] = b;
      setBests(map);
    } catch {
      // ignore
    }
  }, []);

  const applyClassFilters = useCallback(
    async (cid: string, classList: ClassDto[], langs: LanguageDto[]) => {
      const cls = classList.find((c) => c.id === cid);
      if (!cls) return;
      const langObj = langs.find((l) => l.id === cls.languageId);
      if (!langObj || !VALID_LANG_SET.has(langObj.code)) return;

      initialClassMatchedRef.current = true;
      let levelName: string | null = null;
      if (cls.levelId) {
        let levels = levelsCacheRef.current[cls.languageId];
        if (!levels) {
          try {
            const res = await api.get<LevelDto[]>(`/curriculum/languages/${cls.languageId}/levels`);
            levels = res.data;
            levelsCacheRef.current[cls.languageId] = levels;
          } catch {
            levels = [];
          }
        }
        levelName = levels.find((lv) => lv.id === cls.levelId)?.name ?? null;
      }

      pendingLevelRef.current = levelName;
      setPWordSetId('');
      if (pLangRef.current === langObj.code) {
        if (levelName) {
          setPLevel(levelName);
          pendingLevelRef.current = null;
        }
        setPUnit('');
      } else {
        setPLang(langObj.code);
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get<ClassDto[]>('/classes').catch(() => ({ data: [] as ClassDto[] })),
      api.get<LanguageDto[]>('/curriculum/languages').catch(() => ({ data: [] as LanguageDto[] })),
      loadArcadeBests(),
    ])
      .then(([cRes, lRes]) => {
        if (cancelled) return;
        setClasses(cRes.data);
        setCurriculumLangs(lRes.data);
        if (cRes.data.length > 0) {
          const firstId = cRes.data[0].id;
          setClassId(firstId);
          void applyClassFilters(firstId, cRes.data, lRes.data);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyClassFilters, loadArcadeBests]);

  // Fetch catalog filters, student profile, and word sets whenever language changes
  useEffect(() => {
    let cancelled = false;
    setCatalogLoading(true);

    api
      .get<CatalogFiltersDto>('/games/catalog-filters', { params: { languageCode: pLang } })
      .then((r) => {
        if (cancelled) return;
        const data = r.data;
        setCatalog(data);

        if (
          !initialClassMatchedRef.current &&
          !initialDefaultAppliedRef.current &&
          data.defaultLanguage &&
          VALID_LANG_SET.has(data.defaultLanguage) &&
          data.defaultLanguage !== pLang
        ) {
          initialDefaultAppliedRef.current = true;
          pendingLevelRef.current = data.defaultLevel;
          setPLang(data.defaultLanguage);
          return;
        }
        initialDefaultAppliedRef.current = true;

        const validLevels = data.levels.map((l) => l.level);
        const pending = pendingLevelRef.current;
        pendingLevelRef.current = null;

        setPLevel((prev) => {
          if (pending && validLevels.includes(pending)) return pending;
          if (validLevels.includes(prev)) return prev;
          if (data.defaultLevel && validLevels.includes(data.defaultLevel)) return data.defaultLevel;
          return validLevels[0] ?? pending ?? prev ?? 'A1';
        });
        setPUnit('');
      })
      .catch(() => {
        if (!cancelled) setCatalog(null);
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });

    api
      .get<StudentLanguageProfileDto>('/games/my-profile', { params: { languageCode: pLang } })
      .then((r) => {
        if (!cancelled) setProfile(r.data);
      })
      .catch(() => {
        if (!cancelled) setProfile(defaultProfile(pLang));
      });

    api
      .get<WordSetDto[]>('/games/word-sets', { params: { language: pLang } })
      .then((r) => {
        if (!cancelled) setWordSets(r.data);
      })
      .catch(() => {
        if (!cancelled) setWordSets([]);
      });

    return () => {
      cancelled = true;
    };
  }, [pLang]);

  const loadClassData = useCallback(async (cid: string) => {
    if (!cid) return;
    try {
      const [aRes, lRes] = await Promise.all([
        api.get<GameAssignmentDto[]>(`/classes/${cid}/game-assignments`),
        api.get<LeaderboardDto>(`/classes/${cid}/games/leaderboard?weeksAgo=0`),
      ]);
      setAssignments(aRes.data);
      setLeaderboard(lRes.data);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (classId) void loadClassData(classId);
  }, [classId, loadClassData]);

  const catalogLevels = catalog?.levels ?? [];
  const selectedCatalogLevel = useMemo(
    () => catalogLevels.find((l) => l.level === pLevel) ?? null,
    [catalogLevels, pLevel],
  );
  const availableUnits = selectedCatalogLevel?.units ?? [];
  const totalLevelWords =
    selectedCatalogLevel?.wordCount ?? availableUnits.reduce((sum, u) => sum + u.wordCount, 0);

  async function handleDifficultyChange(diff: GameDifficulty) {
    if (savingProfile || profile.preferredDifficulty === diff) return;
    const prev = profile;
    setProfile({ ...prev, languageCode: pLang, preferredDifficulty: diff });
    setSavingProfile(true);
    try {
      const r = await api.put<StudentLanguageProfileDto>('/games/my-profile', {
        languageCode: pLang,
        currentLevel: prev.currentLevel || 'A1',
        preferredDifficulty: diff,
      });
      setProfile(r.data);
    } catch (err) {
      setProfile(prev);
      setError(getErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  }

  function openLevelModal() {
    setModalView('manual');
    setPlacementQuestions([]);
    setPlacementIdx(0);
    setPlacementAnswers([]);
    setPlacementResult(null);
    setPlacementError(null);
    setLevelModalOpen(true);
  }

  async function handleSaveManualLevel(lvl: string) {
    setPlacementLoading(true);
    setPlacementError(null);
    try {
      const r = await api.put<StudentLanguageProfileDto>('/games/my-profile', {
        languageCode: pLang,
        currentLevel: lvl,
        preferredDifficulty: profile.preferredDifficulty,
      });
      setProfile(r.data);
      if (catalogLevels.some((c) => c.level === lvl)) {
        setPLevel(lvl);
        setPUnit('');
      }
      setLevelModalOpen(false);
    } catch (err) {
      setPlacementError(getErrorMessage(err));
    } finally {
      setPlacementLoading(false);
    }
  }

  async function handleStartPlacement() {
    setPlacementLoading(true);
    setPlacementError(null);
    try {
      const r = await api.post<PlacementMiniStartResponse>('/games/placement/start', {
        languageCode: pLang,
      });
      if (!r.data.questions || r.data.questions.length === 0) {
        setPlacementError('Bu dil için seviye testi sorusu bulunamadı. Seviyeni manuel seçebilirsin.');
        return;
      }
      setPlacementQuestions(r.data.questions);
      setPlacementIdx(0);
      setPlacementAnswers([]);
      setPlacementResult(null);
      setModalView('quiz');
    } catch (err) {
      setPlacementError(getErrorMessage(err));
    } finally {
      setPlacementLoading(false);
    }
  }

  async function handleAnswerPlacement(selectedMeaning: string) {
    if (placementLoading) return;
    const current = placementQuestions[placementIdx];
    if (!current) return;

    const nextAnswers = [...placementAnswers, { itemId: current.itemId, selectedMeaning }];
    setPlacementAnswers(nextAnswers);

    if (placementIdx + 1 < placementQuestions.length) {
      setPlacementIdx(placementIdx + 1);
      return;
    }

    setPlacementLoading(true);
    setPlacementError(null);
    try {
      const r = await api.post<PlacementMiniResultDto>('/games/placement/submit', {
        languageCode: pLang,
        answers: nextAnswers,
      });
      setPlacementResult(r.data);
      setProfile(r.data.profile);
      if (catalogLevels.some((c) => c.level === r.data.assignedLevel)) {
        setPLevel(r.data.assignedLevel);
        setPUnit('');
      }
      setModalView('result');
    } catch (err) {
      setPlacementError(getErrorMessage(err));
    } finally {
      setPlacementLoading(false);
    }
  }

  async function startPersonalizedGame() {
    setStarting(true);
    setError(null);
    try {
      const chosenGame: ArcadeGameType =
        personalizedGame === 'RANDOM'
          ? ARCADE_GAMES[Math.floor(Math.random() * ARCADE_GAMES.length)].value
          : personalizedGame;

      let words: ArcadeWord[] = [];
      try {
        const r = await api.get<VocabularyDto[]>('/games/personalized-deck', {
          params: { languageCode: pLang, count: 15 },
        });
        words = mapVocabulary(r.data, pLang);
      } catch {
        words = [];
      }

      if (words.length < 2) {
        words = await fetchArcadeWords({
          language: pLang,
          level: profile.currentLevel || pLevel,
          unitNo: null,
          classId: classId || null,
        });
      }

      if (words.length < 2) {
        setError('Sana özel oyun için yeterli kelime bulunamadı.');
        return;
      }

      setArcadeRun({
        gameType: chosenGame,
        words,
        language: pLang,
        level: profile.currentLevel || pLevel,
        unitNo: 0,
        difficulty: profile.preferredDifficulty,
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setStarting(false);
    }
  }

  async function startArcade(opts: {
    gameType: ArcadeGameType;
    language: TargetLang;
    level: string;
    unitNo: number | null;
    wordSetId?: string | null;
    assignmentId?: string | null;
  }) {
    setStarting(true);
    setError(null);
    try {
      const words = await fetchArcadeWords({
        language: opts.language,
        level: opts.level,
        unitNo: opts.unitNo,
        classId: classId || null,
        wordSetId: opts.wordSetId ?? null,
      });
      if (words.length < 2) {
        setError('Bu filtre için oynanacak yeterli kelime bulunamadı.');
        return;
      }
      setArcadeRun({
        gameType: opts.gameType,
        words,
        language: opts.language,
        level: opts.level,
        unitNo: opts.unitNo ?? 0,
        difficulty: profile.preferredDifficulty,
        assignmentId: opts.assignmentId ?? null,
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setStarting(false);
    }
  }

  async function startSession(opts: {
    mode: GameMode;
    language: TargetLang;
    level: string;
    unitNo: number;
    assignmentId?: string;
    wordSetId?: string | null;
  }) {
    if (isArcadeMode(opts.mode)) {
      await startArcade({
        gameType: opts.mode,
        language: opts.language,
        level: opts.level,
        unitNo: opts.unitNo,
        assignmentId: opts.assignmentId ?? null,
        wordSetId: opts.wordSetId ?? null,
      });
      return;
    }

    setStarting(true);
    setError(null);
    try {
      const r = await api.post<GameSessionDto>('/games/sessions', {
        mode: opts.mode,
        language: opts.language,
        level: opts.level,
        unitNo: opts.unitNo,
        assignmentId: opts.assignmentId,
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

  if (arcadeRun) {
    return (
      <GameShell
        gameType={arcadeRun.gameType}
        words={arcadeRun.words}
        language={arcadeRun.language}
        level={arcadeRun.level}
        unitNo={arcadeRun.unitNo}
        difficulty={arcadeRun.difficulty}
        classId={classId || null}
        assignmentId={arcadeRun.assignmentId ?? null}
        onCompleted={() => {
          void loadArcadeBests();
          if (classId) void loadClassData(classId);
        }}
        onExit={() => setArcadeRun(null)}
      />
    );
  }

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

  const currentLangLabel = TARGET_LANGS.find((l) => l.code === pLang)?.label ?? pLang;
  const currentPlacementQ = placementQuestions[placementIdx];
  const classicUnitNo = pUnit === '' ? (availableUnits[0]?.unitNo ?? 1) : pUnit;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Arcade Oyun Merkezi"
        subtitle="Görevlerini tamamla, 2D & 3D arcade oyunlarda rekor kır ve XP kazan"
        actions={
          <>
            <Link
              to="/arena"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
            >
              <Zap className="h-4 w-4" /> Canlı Arena
            </Link>
            {classes.length > 0 && (
              <select
                className={`${inputClass} w-52`}
                value={classId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setClassId(nextId);
                  void applyClassFilters(nextId, classes, curriculumLangs);
                }}
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </>
        }
      />
      {error && <Alert>{error}</Alert>}

      {/* 0. Sana Özel Oyun Hero Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-5 text-white shadow-lg sm:p-6">
        <div className="pointer-events-none absolute -top-16 -right-16 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-cyan-300/15 blur-3xl" />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold tracking-wide backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Sana Özel Oyun · {currentLangLabel}
            </div>
            <div>
              <h2 className="text-xl font-black tracking-tight sm:text-2xl">
                Seviyene ve zorlandığın kelimelere özel akıllı deste
              </h2>
              <p className="mt-1 text-xs text-white/85 sm:text-sm">
                Sistem geçmiş cevaplarına göre 15 kelimelik karma bir set hazırlar. Zorluğu seç ve hemen başla!
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/15 px-3 py-1.5 text-xs font-extrabold backdrop-blur-sm">
                <Award className="h-3.5 w-3.5 text-amber-300" />
                Seviyem: {profile.currentLevel || 'A1'}
              </span>
              <button
                type="button"
                onClick={openLevelModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-slate-950/25 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-950/40"
              >
                <Compass className="h-3.5 w-3.5" />
                Seviyeni Belirle / Değiştir
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-white/20 bg-slate-950/20 p-4 backdrop-blur-md sm:min-w-[330px]">
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-white/85 uppercase">
                <SlidersHorizontal className="h-3 w-3" /> Tempo / Zorluk
              </p>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-black/20 p-1">
                {DIFFICULTY_OPTIONS.map((opt) => {
                  const active = profile.preferredDifficulty === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={savingProfile}
                      onClick={() => void handleDifficultyChange(opt.value)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                        active
                          ? 'bg-white text-indigo-700 shadow-sm'
                          : 'text-white/85 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                aria-label="Oyun Seçimi"
                value={personalizedGame}
                onChange={(e) => setPersonalizedGame(e.target.value as ArcadeGameType | 'RANDOM')}
                className="flex-1 rounded-xl border border-white/25 bg-white/95 px-3 py-2.5 text-xs font-bold text-slate-900 shadow-sm focus:ring-2 focus:ring-amber-300 focus:outline-none"
              >
                <option value="RANDOM">Rastgele Arcade</option>
                {ARCADE_GAMES.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label} ({g.badge})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={starting}
                onClick={() => void startPersonalizedGame()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black text-slate-950 shadow-md transition hover:bg-amber-300 active:scale-95 disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5 fill-slate-950" />
                {starting ? 'Hazırlanıyor...' : 'Sana Özel Başlat'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 1. Atanan Görevler + Liderlik */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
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
                          {a.language} · {a.level} · Ünite {a.unitNo} · Hedef %{a.minSuccessPercent} · Son:{' '}
                          {formatDate(a.dueAtUtc)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {a.minStars && (
                          <Badge tone="amber">
                            <span className="inline-flex items-center gap-1">
                              <Star className="h-3 w-3 fill-amber-500" /> Min {a.minStars}
                            </span>
                          </Badge>
                        )}
                        {a.targetScore && (
                          <Badge tone="indigo">
                            <span className="inline-flex items-center gap-1">
                              <Target className="h-3 w-3" /> {a.targetScore} puan
                            </span>
                          </Badge>
                        )}
                        {a.myProgress?.completed && <Badge tone="emerald">Tamamlandı</Badge>}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {a.modes.map((m) => {
                        const mp = a.myProgress?.modes.find((x) => x.mode === m);
                        const meta = GAME_MODES.find((x) => x.value === m);
                        const arcade = isArcadeMode(m);
                        return (
                          <Button
                            key={m}
                            size="sm"
                            variant={mp?.passed ? 'secondary' : 'primary'}
                            disabled={starting}
                            onClick={() =>
                              void startSession({
                                mode: m,
                                language: a.language,
                                level: a.level,
                                unitNo: a.unitNo,
                                assignmentId: a.id,
                                wordSetId: a.wordSetId ?? null,
                              })
                            }
                          >
                            <Play className="h-3.5 w-3.5" /> {meta?.label ?? m}
                            {arcade && mp && (mp.bestStars || mp.bestScore)
                              ? ` (${mp.bestStars ?? 0}★ · ${mp.bestScore ?? 0})`
                              : !arcade && mp
                                ? ` (%${mp.bestPercent})`
                                : ''}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <LeaderboardCard data={leaderboard} />
      </div>

      {/* 2. 2D & 3D Arcade Oyunlar (All 8) */}
      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold">2D & 3D Arcade Oyunlar</h2>
          </div>
          {catalogLoading && <span className="text-xs text-slate-400">Katalog güncelleniyor...</span>}
        </div>

        {/* Dynamic catalog filter bar (no manual text/number inputs) */}
        <div className="mb-4 flex flex-wrap gap-3">
          <div className="w-40">
            <label className={labelClass}>Dil</label>
            <select
              className={inputClass}
              value={pLang}
              onChange={(e) => {
                setPLang(e.target.value as TargetLang);
                setPWordSetId('');
              }}
            >
              {TARGET_LANGS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.code} — {l.label}
                </option>
              ))}
            </select>
          </div>
          <div className="w-40">
            <label className={labelClass}>Seviye</label>
            <select
              className={inputClass}
              value={pLevel}
              onChange={(e) => {
                setPLevel(e.target.value);
                setPUnit('');
              }}
            >
              {catalogLevels.length > 0 ? (
                catalogLevels.map((lvl) => (
                  <option key={lvl.level} value={lvl.level}>
                    {lvl.level} ({lvl.wordCount} kelime)
                  </option>
                ))
              ) : (
                CEFR_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="w-48">
            <label className={labelClass}>Ünite</label>
            <select
              className={inputClass}
              value={pUnit === '' ? '' : String(pUnit)}
              onChange={(e) => setPUnit(e.target.value === '' ? '' : Number(e.target.value))}
            >
              <option value="">
                Tüm Üniteler{totalLevelWords > 0 ? ` (${totalLevelWords} kelime)` : ''}
              </option>
              {availableUnits.map((u) => (
                <option key={u.unitNo} value={String(u.unitNo)}>
                  Ünite {u.unitNo} ({u.wordCount} kelime)
                </option>
              ))}
            </select>
          </div>
          {wordSets.length > 0 && (
            <div className="min-w-44 flex-1">
              <label className={labelClass}>Kelime Seti (Opsiyonel)</label>
              <select className={inputClass} value={pWordSetId} onChange={(e) => setPWordSetId(e.target.value)}>
                <option value="">Tümü (Ünite Havuzu)</option>
                {wordSets.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ws.wordCount})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* 8 Vibrant Gradient Cards */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {ARCADE_GAMES.map((g) => {
            const best = bests[g.value];
            const bestStars = best?.bestStars ?? 0;
            const bestScore = best?.bestScore ?? 0;
            return (
              <div
                key={g.value}
                className={`relative flex flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br ${g.gradient} p-4 text-white shadow-md transition hover:-translate-y-0.5 hover:shadow-lg`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg bg-white/20 px-2 py-0.5 text-[11px] font-black tracking-wider backdrop-blur-sm">
                      {g.badge}
                    </span>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3].map((n) => (
                        <Star
                          key={n}
                          className={`h-4 w-4 ${n <= bestStars ? 'fill-amber-300 text-amber-200' : 'text-white/30'}`}
                        />
                      ))}
                    </div>
                  </div>
                  <h3 className="mt-2.5 text-base font-extrabold">{g.label}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-white/85">{g.desc}</p>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold text-white/85">
                    {bestScore > 0 ? `Rekor: ${bestScore}` : 'Henüz oynanmadı'}
                  </div>
                  <button
                    type="button"
                    disabled={starting}
                    onClick={() =>
                      void startArcade({
                        gameType: g.value,
                        language: pLang,
                        level: pLevel,
                        unitNo: pUnit === '' ? null : pUnit,
                        wordSetId: pWordSetId || null,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold text-slate-900 shadow-sm transition hover:bg-white/90 active:scale-95 disabled:opacity-60"
                  >
                    <Play className="h-3.5 w-3.5 fill-slate-900" /> Oyna
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* 3. Klasik Pratikler */}
      <Card className="p-5">
        <h2 className="mb-3 text-base font-semibold">Klasik Pratikler (SRS, Dinleme vb.)</h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {CLASSIC_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              disabled={starting}
              onClick={() =>
                void startSession({
                  mode: m.value,
                  language: pLang,
                  level: pLevel,
                  unitNo: classicUnitNo,
                })
              }
              className="flex flex-col items-start rounded-xl border border-slate-200 p-3 text-left transition hover:border-indigo-400 hover:bg-indigo-50/40"
            >
              <span className="text-sm font-semibold text-slate-900">{m.label}</span>
              <span className="mt-0.5 text-xs text-slate-500">{m.desc}</span>
            </button>
          ))}
        </div>
      </Card>

      {/* Seviyeni Belirle / Değiştir Modal */}
      <Modal
        open={levelModalOpen}
        onClose={() => setLevelModalOpen(false)}
        title={`Seviyeni Belirle / Değiştir — ${currentLangLabel}`}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          {placementError && <Alert>{placementError}</Alert>}

          {modalView === 'manual' && (
            <>
              <div>
                <p className="mb-2 text-xs font-semibold text-slate-600">Seviyeni doğrudan seç:</p>
                <div className="grid grid-cols-3 gap-2">
                  {CEFR_LEVELS.map((lvl) => {
                    const active = profile.currentLevel === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        disabled={placementLoading}
                        onClick={() => void handleSaveManualLevel(lvl)}
                        className={`rounded-xl border px-3 py-2.5 text-sm font-extrabold transition ${
                          active
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                            : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-400 hover:bg-indigo-50'
                        }`}
                      >
                        {lvl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                    <Compass className="h-4 w-4" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-bold text-slate-900">Seviyenden emin değil misin?</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      10 soruluk hızlı seviye testiyle birkaç saniyede sana en uygun seviyeyi belirleyelim.
                    </p>
                    <Button
                      className="mt-3"
                      size="sm"
                      loading={placementLoading}
                      onClick={() => void handleStartPlacement()}
                    >
                      <Play className="h-3.5 w-3.5" /> 10 Soruluk Hızlı Testi Başlat
                    </Button>
                  </div>
                </div>
              </div>
            </>
          )}

          {modalView === 'quiz' && currentPlacementQ && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>
                  Soru {placementIdx + 1} / {placementQuestions.length}
                </span>
                <Badge tone="indigo">{currentPlacementQ.level}</Badge>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${((placementIdx + 1) / placementQuestions.length) * 100}%` }}
                />
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center">
                {currentPlacementQ.grammarTag && (
                  <p className="mb-1 text-[11px] font-semibold text-indigo-600 uppercase">
                    {currentPlacementQ.grammarTag}
                  </p>
                )}
                <DirectionalText
                  lang={pLang}
                  isRtl={currentPlacementQ.isRtl}
                  as="p"
                  className="text-2xl font-black text-slate-900"
                >
                  {currentPlacementQ.word}
                </DirectionalText>
                <p className="mt-1.5 text-xs text-slate-500">Doğru Türkçe anlamını seç:</p>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {currentPlacementQ.options.map((opt, idx) => (
                  <button
                    key={`${idx}-${opt}`}
                    type="button"
                    disabled={placementLoading}
                    onClick={() => void handleAnswerPlacement(opt)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-semibold text-slate-800 transition hover:border-indigo-500 hover:bg-indigo-50 active:scale-[0.98] disabled:opacity-60"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {modalView === 'result' && placementResult && (
            <div className="space-y-4 py-2 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase">Belirlenen Seviyen</p>
                <p className="mt-1 text-4xl font-black text-indigo-600">{placementResult.assignedLevel}</p>
                <p className="mt-1.5 text-sm text-slate-600">
                  {placementResult.correctCount} / {placementResult.totalQuestions} doğru (%{placementResult.percent})
                </p>
              </div>
              <div className="flex justify-center gap-2 pt-2">
                <Button variant="secondary" onClick={() => setModalView('manual')}>
                  Farklı Seviye Seç
                </Button>
                <Button onClick={() => setLevelModalOpen(false)}>Harika, Devam Et</Button>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
