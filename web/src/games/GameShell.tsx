import { Suspense, lazy, useCallback, useRef, useState } from 'react';
import axios from 'axios';
import { ArrowLeft, Award, Flame, Heart, Pause, Play, RotateCcw, Sparkles, Star, Trophy, Volume2, VolumeX } from 'lucide-react';
import { API_URL, api } from '../api/client';
import type { ArcadeCompleteResultDto, ArcadeGameType, GameDifficulty, TargetLang } from '../api/types';
import { DirectionalText } from '../components/DirectionalText';
import { BossBattle2DGame } from './BossBattle2DGame';
import { BubbleRush2DGame } from './BubbleRush2DGame';
import { soundEngine } from './soundEngine';
import { ARCADE_TITLES, type ArcadeFinishPayload, type ArcadeHudState, type ArcadeWord } from './types';

const Runner3DGame = lazy(() => import('./Runner3DGame').then((m) => ({ default: m.Runner3DGame })));
const Meteor3DGame = lazy(() => import('./Meteor3DGame').then((m) => ({ default: m.Meteor3DGame })));
const Tower3DGame = lazy(() => import('./Tower3DGame').then((m) => ({ default: m.Tower3DGame })));
const SentenceBridge2DGame = lazy(() =>
  import('./SentenceBridge2DGame').then((m) => ({ default: m.SentenceBridge2DGame })),
);
const SpellingBlitz2DGame = lazy(() =>
  import('./SpellingBlitz2DGame').then((m) => ({ default: m.SpellingBlitz2DGame })),
);
const MemoryFlip2DGame = lazy(() =>
  import('./MemoryFlip2DGame').then((m) => ({ default: m.MemoryFlip2DGame })),
);

const DIFFICULTY_META: Record<GameDifficulty, { label: string; cls: string }> = {
  Easy: { label: 'Rahat', cls: 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200' },
  Normal: { label: 'Standart', cls: 'border-white/15 bg-white/10 text-slate-200' },
  Hard: { label: 'Uzman', cls: 'border-rose-400/45 bg-rose-500/25 text-rose-200' },
};

export interface GameShellProps {
  gameType: ArcadeGameType;
  words: ArcadeWord[];
  language: TargetLang;
  level: string;
  unitNo: number;
  difficulty?: GameDifficulty;
  classId?: string | null;
  assignmentId?: string | null;
  embedded?: boolean;
  authToken?: string | null;
  onExit?: () => void;
  onCompleted?: (result: ArcadeCompleteResultDto) => void;
}

const INITIAL_HUD: ArcadeHudState = {
  lives: 3,
  maxLives: 3,
  score: 0,
  combo: 0,
  maxCombo: 0,
  elapsedSec: 0,
  paused: false,
  finished: false,
};

function formatTimer(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function GameShell({
  gameType,
  words,
  language,
  level,
  unitNo,
  difficulty = 'Normal',
  classId,
  assignmentId,
  embedded = false,
  authToken,
  onExit,
  onCompleted,
}: GameShellProps) {
  const [runKey, setRunKey] = useState(0);
  const [hud, setHud] = useState<ArcadeHudState>(INITIAL_HUD);
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const [finishPayload, setFinishPayload] = useState<ArcadeFinishPayload | null>(null);
  const [apiResult, setApiResult] = useState<ArcadeCompleteResultDto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitNote, setSubmitNote] = useState<string | null>(null);

  const submittedRunRef = useRef(-1);

  const handleHudChange = useCallback((patch: Partial<ArcadeHudState>) => {
    setHud((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleMute = () => {
    setMuted(soundEngine.toggleMute());
  };

  const handleTogglePause = () => {
    if (finishPayload) return;
    setHud((prev) => ({ ...prev, paused: !prev.paused }));
  };

  const handleReplay = () => {
    setFinishPayload(null);
    setApiResult(null);
    setSubmitNote(null);
    setSubmitting(false);
    setHud(INITIAL_HUD);
    setRunKey((k) => k + 1);
  };

  const handleFinish = useCallback(
    async (payload: ArcadeFinishPayload) => {
      if (submittedRunRef.current === runKey) return;
      submittedRunRef.current = runKey;

      setFinishPayload(payload);
      setHud((prev) => ({
        ...prev,
        score: payload.score,
        maxCombo: payload.maxCombo,
        finished: true,
        paused: false,
      }));

      setSubmitting(true);
      setSubmitNote(null);
      const body = {
        gameType,
        language,
        level,
        unitNo,
        classId: classId ?? null,
        assignmentId: assignmentId ?? null,
        score: Math.max(0, Math.round(payload.score)),
        maxCombo: Math.max(0, Math.round(payload.maxCombo)),
        stars: Math.max(0, Math.min(3, Math.round(payload.stars))),
        correctWordIds: Array.from(new Set(payload.correctWordIds)),
        wrongWordIds: Array.from(new Set(payload.wrongWords.map((w) => w.id))),
        durationSeconds: Math.max(0, Math.round(payload.durationSeconds)),
      };

      try {
        const res = authToken
          ? await axios.post<ArcadeCompleteResultDto>(`${API_URL}/api/v1/games/complete`, body, {
              headers: { Authorization: `Bearer ${authToken}` },
            })
          : await api.post<ArcadeCompleteResultDto>('/games/complete', body);
        setApiResult(res.data);
        onCompleted?.(res.data);
      } catch {
        setSubmitNote('Önizleme veya çevrimdışı mod — skor sunucuya kaydedilmedi.');
      } finally {
        setSubmitting(false);
      }
    },
    [assignmentId, authToken, classId, gameType, language, level, onCompleted, runKey, unitNo],
  );

  const isNewRecord = Boolean(apiResult && apiResult.score > 0 && apiResult.score >= apiResult.bestScore);
  const stars = apiResult ? apiResult.stars : (finishPayload?.stars ?? 0);

  const gameProps = {
    words,
    language,
    difficulty,
    paused: hud.paused || Boolean(finishPayload),
    onHudChange: handleHudChange,
    onFinish: (p: ArcadeFinishPayload) => {
      void handleFinish(p);
    },
  };

  return (
    <div
      className={`${embedded ? 'relative h-screen w-screen' : 'fixed inset-0 z-50'} flex flex-col overflow-hidden bg-slate-950 text-white`}
    >
      {/* Top Glass HUD */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 bg-gradient-to-b from-slate-950/85 via-slate-950/55 to-transparent px-3 py-2.5 sm:px-5">
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-3">
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              aria-label="Çıkış"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white backdrop-blur-md transition hover:bg-white/20"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="hidden sm:block">
            <div className="flex items-center gap-1.5">
              <p className="text-xs font-bold tracking-wide text-white/95">{ARCADE_TITLES[gameType]}</p>
              {difficulty !== 'Normal' && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold backdrop-blur-md ${DIFFICULTY_META[difficulty].cls}`}
                >
                  {DIFFICULTY_META[difficulty].label}
                </span>
              )}
            </div>
            <p className="text-[10px] text-slate-300">
              {language} · {level}
              {unitNo > 0 ? ` · Ünite ${unitNo}` : ' · Karma'}
            </p>
          </div>
          {/* Lives */}
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/35 px-2.5 py-1.5 backdrop-blur-md">
            {Array.from({ length: hud.maxLives }).map((_, i) => (
              <Heart
                key={i}
                className={`h-4 w-4 transition-transform ${
                  i < hud.lives ? 'scale-100 fill-rose-500 text-rose-500' : 'scale-90 text-slate-600'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Center Stats */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2.5">
          <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/40 px-3 py-1.5 text-sm font-extrabold tabular-nums backdrop-blur-md">
            <Trophy className="h-3.5 w-3.5 text-amber-400" />
            {hud.score}
          </div>

          {hud.combo >= 2 && (
            <div className="flex animate-bounce items-center gap-1 rounded-xl border border-amber-400/50 bg-amber-500/25 px-2.5 py-1 text-xs font-black text-amber-200 backdrop-blur-md">
              <Flame className="h-3.5 w-3.5 fill-amber-400 text-amber-300" />
              x{hud.combo}
            </div>
          )}

          {hud.progressLabel && (
            <div className="hidden rounded-xl border border-white/10 bg-black/35 px-2.5 py-1.5 text-xs font-semibold text-slate-200 backdrop-blur-md md:block">
              {hud.progressLabel}
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-black/35 px-2.5 py-1.5 text-xs font-semibold tabular-nums text-slate-200 backdrop-blur-md">
            {formatTimer(hud.elapsedSec)}
          </div>
        </div>

        {/* Right Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Sesi Aç' : 'Sesi Kapat'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white backdrop-blur-md transition hover:bg-white/20"
          >
            {muted ? <VolumeX className="h-4 w-4 text-rose-300" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleTogglePause}
            disabled={Boolean(finishPayload)}
            aria-label={hud.paused ? 'Devam Et' : 'Duraklat'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white backdrop-blur-md transition hover:bg-white/20 disabled:opacity-40"
          >
            {hud.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Active Game Viewport */}
      <main className="relative min-h-0 flex-1">
        <Suspense
          fallback={
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-slate-950 text-slate-300">
              <div className="h-9 w-9 animate-spin rounded-full border-3 border-indigo-400 border-t-transparent" />
              <p className="text-sm font-medium">
                {gameType.endsWith('3D') ? '3D sahne yükleniyor...' : 'Oyun yükleniyor...'}
              </p>
            </div>
          }
        >
          {gameType === 'Runner3D' && <Runner3DGame key={runKey} {...gameProps} />}
          {gameType === 'Meteor3D' && <Meteor3DGame key={runKey} {...gameProps} />}
          {gameType === 'Tower3D' && <Tower3DGame key={runKey} {...gameProps} />}
          {gameType === 'BossBattle2D' && <BossBattle2DGame key={runKey} {...gameProps} />}
          {gameType === 'BubbleRush2D' && <BubbleRush2DGame key={runKey} {...gameProps} />}
          {gameType === 'SentenceBridge2D' && <SentenceBridge2DGame key={runKey} {...gameProps} />}
          {gameType === 'SpellingBlitz2D' && <SpellingBlitz2DGame key={runKey} {...gameProps} />}
          {gameType === 'MemoryFlip2D' && <MemoryFlip2DGame key={runKey} {...gameProps} />}
        </Suspense>
      </main>

      {/* Pause Overlay */}
      {hud.paused && !finishPayload && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
          <div className="w-full max-w-xs rounded-2xl border border-white/15 bg-slate-900/95 p-6 text-center shadow-2xl">
            <h2 className="text-xl font-extrabold">Duraklatıldı</h2>
            <p className="mt-1 text-xs text-slate-400">{ARCADE_TITLES[gameType]}</p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleTogglePause}
                className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-500"
              >
                <Play className="h-4 w-4" /> Devam Et
              </button>
              <button
                type="button"
                onClick={handleReplay}
                className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/10"
              >
                <RotateCcw className="h-4 w-4" /> Yeniden Başla
              </button>
              {onExit && (
                <button
                  type="button"
                  onClick={onExit}
                  className="flex items-center justify-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-slate-300 transition hover:bg-white/10"
                >
                  <ArrowLeft className="h-4 w-4" /> Çıkış
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Result Screen */}
      {finishPayload && (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/85 p-4 backdrop-blur-md">
          <div className="my-auto w-full max-w-md rounded-3xl border border-white/15 bg-slate-900/95 p-6 text-center shadow-2xl">
            <div className="mb-2 flex flex-wrap items-center justify-center gap-2">
              {isNewRecord && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-3 py-0.5 text-xs font-bold text-amber-300 ring-1 ring-amber-400/40">
                  <Sparkles className="h-3.5 w-3.5" /> Yeni Rekor!
                </span>
              )}
              {apiResult?.passed === true && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-3 py-0.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-400/40">
                  <Award className="h-3.5 w-3.5" /> Görev Tamamlandı
                </span>
              )}
            </div>

            <h2 className="text-2xl font-black tracking-tight">
              {finishPayload.victory ? 'Tebrikler! Zafer!' : 'Oyun Bitti'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">{ARCADE_TITLES[gameType]}</p>

            {/* Stars */}
            <div className="my-4 flex items-center justify-center gap-2">
              {[1, 2, 3].map((n) => (
                <Star
                  key={n}
                  className={`h-10 w-10 transition-all duration-300 ${
                    n <= stars
                      ? 'scale-110 fill-amber-400 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.7)]'
                      : 'scale-95 text-slate-700'
                  }`}
                />
              ))}
            </div>

            {/* Metrics */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <p className="text-[11px] text-slate-400">Skor</p>
                <p className="mt-0.5 text-lg font-extrabold tabular-nums">{finishPayload.score}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <p className="text-[11px] text-slate-400">Maks Kombo</p>
                <p className="mt-0.5 text-lg font-extrabold tabular-nums text-amber-300">x{finishPayload.maxCombo}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <p className="text-[11px] text-slate-400">Kazanılan XP</p>
                <p className="mt-0.5 text-lg font-extrabold tabular-nums text-emerald-300">
                  {submitting ? '...' : apiResult ? `+${apiResult.xp}` : '—'}
                </p>
              </div>
            </div>

            {submitNote && <p className="mt-2.5 text-[11px] text-slate-400">{submitNote}</p>}

            {/* Wrong Words */}
            {finishPayload.wrongWords.length > 0 && (
              <div className="mt-4 rounded-2xl border border-rose-500/20 bg-rose-950/20 p-3 text-left">
                <p className="mb-2 text-xs font-bold text-rose-300">
                  Yanlış Yapılan Kelimeler ({finishPayload.wrongWords.length})
                </p>
                <div className="max-h-36 divide-y divide-white/10 overflow-y-auto pr-1 text-xs">
                  {finishPayload.wrongWords.map((w) => (
                    <div key={w.id} className="flex items-center justify-between gap-2 py-1.5">
                      <DirectionalText lang={language} isRtl={w.isRtl} className="font-bold text-white">
                        {w.word}
                      </DirectionalText>
                      <span className="text-right text-slate-300">{w.meaningTr}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={handleReplay}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-indigo-500"
              >
                <RotateCcw className="h-4 w-4" /> Tekrar Oyna
              </button>
              {onExit && (
                <button
                  type="button"
                  onClick={onExit}
                  className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10"
                >
                  Çıkış
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
