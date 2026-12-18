import { useCallback, useEffect, useRef, useState } from 'react';
import { Delete, Lightbulb } from 'lucide-react';
import type { GameDifficulty, TargetLang } from '../api/types';
import { DirectionalText } from '../components/DirectionalText';
import { soundEngine } from './soundEngine';
import {
  computeStars,
  shuffle,
  speedMultiplier,
  type ArcadeGameProps,
  type ArcadeWord,
} from './types';

const MAX_LIVES = 3;
const BASE_ROUND_SEC = 20;
const HINT_PENALTY = 25;

const ALPHABET_POOLS: Record<TargetLang, string[]> = {
  EN: Array.from('etaoinshrdlcumwfgypbvkjxqz'),
  DE: Array.from('enisratdhulcgmobwfzkpvüäößj'),
  FR: Array.from('esaitnrulodcmpévqfbghjàxèêç'),
  RU: Array.from('оеаинтсрвлкмдпуяыьгзбчйхжшюцщэ'),
  AR: Array.from('االموينيترسبكفعقحدجشصضطظغخثذز'),
  ES: Array.from('eaosrnidlctumpbgvyqhfzñáéíóú'),
};

interface LetterTile {
  id: string;
  char: string;
  used: boolean;
}

interface SlotItem {
  expected: string;
  isSpace: boolean;
  tileId: string | null;
  char: string | null;
  locked: boolean; // locked via hint
}

interface RoundState {
  word: ArcadeWord;
  cleanWord: string;
  slots: SlotItem[];
  tiles: LetterTile[];
  isRtl: boolean;
}

interface BgParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

function normalizeChar(ch: string, lang: TargetLang): string {
  const localeMap: Record<TargetLang, string> = {
    EN: 'en-US',
    DE: 'de-DE',
    FR: 'fr-FR',
    RU: 'ru-RU',
    AR: 'ar',
    ES: 'es-ES',
  };
  return ch.toLocaleLowerCase(localeMap[lang]);
}

function cleanTargetWord(raw: string, isRtl: boolean): string {
  let s = raw.trim().replace(/\s+/g, ' ');
  if (isRtl) {
    // Strip Arabic combining harakat so touch tiles & keyboard input match cleanly
    const stripped = s.replace(/[\u064B-\u065F\u0670]/g, '');
    if (stripped.length > 0) s = stripped;
  }
  return s;
}

function buildRound(word: ArcadeWord, lang: TargetLang, difficulty: GameDifficulty): RoundState {
  const isRtl = word.isRtl || lang === 'AR';
  const cleanWord = cleanTargetWord(word.word, isRtl);
  const chars = Array.from(cleanWord);
  const slots: SlotItem[] = chars.map((ch) => ({
    expected: ch,
    isSpace: ch === ' ',
    tileId: null,
    char: ch === ' ' ? ' ' : null,
    locked: ch === ' ',
  }));

  const targetLetters = chars.filter((ch) => ch !== ' ');
  const targetNormSet = new Set(targetLetters.map((c) => normalizeChar(c, lang)));
  const pool = shuffle(ALPHABET_POOLS[lang] ?? ALPHABET_POOLS.EN).filter((c) => !targetNormSet.has(normalizeChar(c, lang)));
  const distractorCount = difficulty === 'Easy' ? 2 : 3;
  const distractors = pool.slice(0, distractorCount);

  const tiles: LetterTile[] = shuffle([...targetLetters, ...distractors]).map((char, idx) => ({
    id: `${word.id}-t-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    char,
    used: false,
  }));

  return { word, cleanWord, slots, tiles, isRtl };
}

function buildQueue(words: ArcadeWord[]): ArcadeWord[] {
  if (words.length === 0) return [];
  const total = Math.max(8, Math.min(12, words.length));
  const out: ArcadeWord[] = [];
  while (out.length < total) {
    out.push(...shuffle(words));
  }
  return out.slice(0, total);
}

export function SpellingBlitz2DGame({
  words,
  language,
  paused,
  difficulty = 'Normal',
  onHudChange,
  onFinish,
}: ArcadeGameProps) {
  const roundDuration = BASE_ROUND_SEC / speedMultiplier(difficulty);

  const [queue] = useState<ArcadeWord[]>(() => buildQueue(words));
  const [roundIdx, setRoundIdx] = useState(0);
  const [round, setRound] = useState<RoundState | null>(() =>
    queue[0] ? buildRound(queue[0], language, difficulty) : null,
  );
  const [lives, setLives] = useState(MAX_LIVES);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [status, setStatus] = useState<'playing' | 'correct' | 'wrong'>('playing');
  const [revealWord, setRevealWord] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const timerBarRef = useRef<HTMLDivElement | null>(null);
  const particlesRef = useRef<BgParticle[]>([]);
  const pausedRef = useRef(paused);
  const onHudRef = useRef(onHudChange);
  const onFinishRef = useRef(onFinish);
  const finishedRef = useRef(false);
  const statusRef = useRef<'playing' | 'correct' | 'wrong'>('playing');
  const timeLeftRef = useRef(roundDuration);
  const elapsedRef = useRef(0);
  const lastSecRef = useRef(-1);
  const maxComboRef = useRef(0);
  const correctIdsRef = useRef<string[]>([]);
  const wrongWordsRef = useRef<ArcadeWord[]>([]);
  const advanceTimerRef = useRef<number | null>(null);
  const timeoutHandlerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    onHudRef.current = onHudChange;
  }, [onHudChange]);

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    onHudRef.current({
      lives,
      maxLives: MAX_LIVES,
      score,
      combo,
      maxCombo: maxComboRef.current,
      progressLabel: `${Math.min(roundIdx + 1, queue.length)} / ${queue.length}`,
    });
  }, [lives, score, combo, roundIdx, queue.length]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
    };
  }, []);

  const spawnBurst = useCallback((nx: number, ny: number, colors: string[], count = 20) => {
    const arr = particlesRef.current;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 260;
      arr.push({
        x: nx,
        y: ny,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 40,
        size: 2 + Math.random() * 3.8,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 0.4 + Math.random() * 0.45,
      });
    }
  }, []);

  const triggerFinish = useCallback((finalScore: number, finalLives: number, victory: boolean) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (victory) soundEngine.victory();
    onFinishRef.current({
      score: finalScore,
      maxCombo: maxComboRef.current,
      stars: computeStars(correctIdsRef.current.length, correctIdsRef.current.length + wrongWordsRef.current.length, finalLives),
      correctWordIds: correctIdsRef.current,
      wrongWords: wrongWordsRef.current,
      durationSeconds: Math.round(elapsedRef.current),
      victory,
    });
  }, []);

  const scheduleNext = useCallback(
    (delayMs: number, nextScore: number, nextLives: number) => {
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = window.setTimeout(() => {
        setToast(null);
        setRevealWord(null);
        if (nextLives <= 0) {
          triggerFinish(nextScore, 0, false);
          return;
        }
        const nextIdx = roundIdx + 1;
        if (nextIdx >= queue.length) {
          triggerFinish(nextScore, nextLives, true);
          return;
        }
        setRoundIdx(nextIdx);
        setRound(buildRound(queue[nextIdx], language, difficulty));
        timeLeftRef.current = roundDuration;
        if (timerBarRef.current) {
          timerBarRef.current.style.transform = 'scaleX(1)';
          timerBarRef.current.dataset.urgent = '0';
        }
        setStatus('playing');
      }, delayMs);
    },
    [difficulty, language, queue, roundDuration, roundIdx, triggerFinish],
  );

  const failRound = useCallback(
    (reason: string) => {
      if (!round || statusRef.current !== 'playing' || finishedRef.current) return;
      statusRef.current = 'wrong';
      setStatus('wrong');
      setRevealWord(round.word.word);
      setToast({ text: reason, ok: false });
      soundEngine.wrong();
      spawnBurst(0.5, 0.45, ['#f43f5e', '#fb7185', '#fda4af'], 26);

      const nextLives = Math.max(0, lives - 1);
      setLives(nextLives);
      setCombo(0);
      wrongWordsRef.current = [...wrongWordsRef.current.filter((w) => w.id !== round.word.id), round.word];
      scheduleNext(1150, score, nextLives);
    },
    [lives, round, scheduleNext, score, spawnBurst],
  );

  useEffect(() => {
    timeoutHandlerRef.current = () => failRound('Süre doldu!');
  }, [failRound]);

  const checkCompletion = useCallback(
    (nextSlots: SlotItem[], nextTiles: LetterTile[], r: RoundState) => {
      setRound({ ...r, slots: nextSlots, tiles: nextTiles });
      const allFilled = nextSlots.every((s) => s.isSpace || s.char !== null);
      if (!allFilled) return;

      const assembled = nextSlots.map((s) => s.char ?? '').join('');
      const ok = normalizeChar(assembled, language) === normalizeChar(r.cleanWord, language);
      if (ok) {
        statusRef.current = 'correct';
        setStatus('correct');
        const nextCombo = combo + 1;
        maxComboRef.current = Math.max(maxComboRef.current, nextCombo);
        const mult = nextCombo >= 5 ? 3 : nextCombo >= 3 ? 2 : 1;
        const timeBonus = Math.round((timeLeftRef.current / roundDuration) * 35);
        const gained = 120 * mult + timeBonus;
        const nextScore = score + gained;
        setCombo(nextCombo);
        setScore(nextScore);
        correctIdsRef.current.push(r.word.id);

        if (nextCombo >= 3) soundEngine.combo(mult);
        else soundEngine.correct();

        setToast({ text: nextCombo >= 3 ? `HARİKA x${nextCombo}! +${gained}` : `Doğru! +${gained}`, ok: true });
        spawnBurst(0.5, 0.44, ['#34d399', '#f472b6', '#38bdf8', '#fde047', '#ffffff'], 44);
        scheduleNext(680, nextScore, lives);
      } else {
        failRound('Yanlış yazılış!');
      }
    },
    [combo, failRound, language, lives, roundDuration, scheduleNext, score, spawnBurst],
  );

  const placeTile = useCallback(
    (tileId: string) => {
      if (!round || status !== 'playing' || paused || finishedRef.current) return;
      const tile = round.tiles.find((t) => t.id === tileId && !t.used);
      if (!tile) return;
      const emptyIdx = round.slots.findIndex((s) => !s.isSpace && s.char === null);
      if (emptyIdx === -1) return;

      const nextSlots = round.slots.map((s, i) =>
        i === emptyIdx ? { ...s, tileId: tile.id, char: tile.char } : s,
      );
      const nextTiles = round.tiles.map((t) => (t.id === tile.id ? { ...t, used: true } : t));
      soundEngine.pop();
      spawnBurst(0.5, 0.46, ['#f472b6', '#c084fc', '#38bdf8'], 8);
      checkCompletion(nextSlots, nextTiles, round);
    },
    [checkCompletion, paused, round, spawnBurst, status],
  );

  const removeSlot = useCallback(
    (slotIdx: number) => {
      if (!round || status !== 'playing' || paused || finishedRef.current) return;
      const slot = round.slots[slotIdx];
      if (!slot || slot.isSpace || slot.locked || !slot.tileId) return;
      const removedId = slot.tileId;
      const nextSlots = round.slots.map((s, i) => (i === slotIdx ? { ...s, tileId: null, char: null } : s));
      const nextTiles = round.tiles.map((t) => (t.id === removedId ? { ...t, used: false } : t));
      setRound({ ...round, slots: nextSlots, tiles: nextTiles });
    },
    [paused, round, status],
  );

  const handleBackspace = useCallback(() => {
    if (!round || status !== 'playing' || paused || finishedRef.current) return;
    for (let i = round.slots.length - 1; i >= 0; i--) {
      const s = round.slots[i];
      if (!s.isSpace && !s.locked && s.tileId) {
        removeSlot(i);
        return;
      }
    }
  }, [paused, removeSlot, round, status]);

  const handleHint = useCallback(() => {
    if (!round || status !== 'playing' || paused || finishedRef.current) return;
    const emptyIdx = round.slots.findIndex((s) => !s.isSpace && s.char === null);
    if (emptyIdx === -1) return;

    const needed = normalizeChar(round.slots[emptyIdx].expected, language);
    let nextSlots = [...round.slots];
    let nextTiles = [...round.tiles];

    // Prefer an unused matching tile; if none, reclaim one from an unlocked wrong slot
    let chosenTile = nextTiles.find((t) => !t.used && normalizeChar(t.char, language) === needed);
    if (!chosenTile) {
      const wrongSlotIdx = nextSlots.findIndex(
        (s) => !s.isSpace && !s.locked && s.tileId && normalizeChar(s.char ?? '', language) === needed,
      );
      if (wrongSlotIdx !== -1) {
        const reclaimedId = nextSlots[wrongSlotIdx].tileId;
        nextSlots[wrongSlotIdx] = { ...nextSlots[wrongSlotIdx], tileId: null, char: null };
        nextTiles = nextTiles.map((t) => (t.id === reclaimedId ? { ...t, used: false } : t));
        chosenTile = nextTiles.find((t) => t.id === reclaimedId);
      }
    }
    if (!chosenTile) return;

    const chosenId = chosenTile.id;
    const chosenChar = chosenTile.char;
    nextSlots = nextSlots.map((s, i) =>
      i === emptyIdx ? { ...s, tileId: chosenId, char: chosenChar, locked: true } : s,
    );
    nextTiles = nextTiles.map((t) => (t.id === chosenId ? { ...t, used: true } : t));

    setScore((prev) => Math.max(0, prev - HINT_PENALTY));
    soundEngine.pop();
    spawnBurst(0.5, 0.44, ['#38bdf8', '#fde047', '#ffffff'], 16);
    checkCompletion(nextSlots, nextTiles, round);
  }, [checkCompletion, language, paused, round, spawnBurst, status]);

  // Keyboard support (UTF-8 letters + Backspace)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!round || status !== 'playing' || paused || finishedRef.current) return;
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
        return;
      }
      const keyChars = Array.from(e.key);
      if (keyChars.length !== 1 || e.key === ' ') return;
      const targetNorm = normalizeChar(e.key, language);
      const match = round.tiles.find((t) => !t.used && normalizeChar(t.char, language) === targetNorm);
      if (match) {
        e.preventDefault();
        placeTile(match.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, language, paused, placeTile, round, status]);

  // 60 FPS Canvas 2D cyber-grid + stars + particle loop + round countdown
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = Math.max(1, stage.clientWidth);
    let height = Math.max(1, stage.clientHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = Math.max(1, stage.clientWidth);
      height = Math.max(1, stage.clientHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(stage);

    let rafId = 0;
    let lastTs = performance.now();
    let time = 0;

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      if (!pausedRef.current && !finishedRef.current) {
        time += dt;
        elapsedRef.current += dt;
        const wholeSec = Math.floor(elapsedRef.current);
        if (wholeSec !== lastSecRef.current) {
          lastSecRef.current = wholeSec;
          onHudRef.current({ elapsedSec: wholeSec });
        }

        if (statusRef.current === 'playing') {
          timeLeftRef.current -= dt;
          if (timerBarRef.current) {
            const ratio = Math.max(0, Math.min(1, timeLeftRef.current / roundDuration));
            timerBarRef.current.style.transform = `scaleX(${ratio})`;
            timerBarRef.current.dataset.urgent = ratio < 0.25 ? '1' : '0';
          }
          if (timeLeftRef.current <= 0) {
            timeoutHandlerRef.current?.();
          }
        }

        const arr = particlesRef.current;
        for (let i = arr.length - 1; i >= 0; i--) {
          const p = arr[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            arr.splice(i, 1);
            continue;
          }
          p.vy += 280 * dt;
          p.x += (p.vx * dt) / width;
          p.y += (p.vy * dt) / height;
        }
      }

      // Deep magenta-purple gradient sky
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0.0, '#120726');
      bg.addColorStop(0.5, '#2b0d47');
      bg.addColorStop(0.82, '#581266');
      bg.addColorStop(1.0, '#1b0726');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Perspective neon cyber-grid
      const horizonY = height * 0.54;
      ctx.save();
      ctx.strokeStyle = 'rgba(236, 72, 153, 0.24)';
      ctx.lineWidth = 1;

      const cols = 14;
      for (let i = -cols; i <= cols; i++) {
        const topX = width * 0.5 + i * (width * 0.035);
        const botX = width * 0.5 + i * (width * 0.14);
        ctx.beginPath();
        ctx.moveTo(topX, horizonY);
        ctx.lineTo(botX, height);
        ctx.stroke();
      }

      const rows = 10;
      const scroll = (time * 0.75) % 1;
      for (let r = 0; r < rows; r++) {
        const t = (r + scroll) / rows;
        const y = horizonY + Math.pow(t, 1.9) * (height - horizonY);
        ctx.globalAlpha = 0.12 + t * 0.35;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      ctx.restore();

      // Glowing horizon line
      const hGlow = ctx.createLinearGradient(0, horizonY - 24, 0, horizonY + 24);
      hGlow.addColorStop(0, 'rgba(244, 114, 182, 0)');
      hGlow.addColorStop(0.5, 'rgba(244, 114, 182, 0.32)');
      hGlow.addColorStop(1, 'rgba(244, 114, 182, 0)');
      ctx.fillStyle = hGlow;
      ctx.fillRect(0, horizonY - 24, width, 48);

      // Drifting glowing stars/bokeh
      for (let i = 0; i < 42; i++) {
        const sx = ((i * 151.7 + time * (4 + (i % 5) * 2)) % (width + 20)) - 10;
        const sy = ((i * 89.3) % 0.56) * height + Math.sin(time + i) * 4;
        const alpha = 0.2 + 0.6 * Math.abs(Math.sin(time * 1.6 + i * 0.7));
        ctx.fillStyle = i % 3 === 0 ? `rgba(56, 189, 248, ${alpha})` : `rgba(244, 180, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(sx, sy, i % 4 === 0 ? 2.2 : 1.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Burst particles
      for (const p of particlesRef.current) {
        const alpha = 1 - p.life / p.maxLife;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x * width, p.y * height, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    rafId = window.requestAnimationFrame(animate);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [roundDuration]);

  if (!round || words.length === 0) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-950 p-6 text-center text-slate-300">
        Bu ünitede oynanacak kelime bulunamadı.
      </div>
    );
  }

  const nextEmptyIdx = round.slots.findIndex((s) => !s.isSpace && s.char === null);
  const hasPlacedAny = round.slots.some((s) => !s.isSpace && !s.locked && s.tileId !== null);

  return (
    <div ref={stageRef} className="relative flex h-full w-full flex-col overflow-hidden select-none bg-slate-950">
      <style>{`
        @keyframes sbShake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-8px); }
          40% { transform: translateX(8px); }
          60% { transform: translateX(-5px); }
          80% { transform: translateX(5px); }
        }
        .sb-shake { animation: sbShake 0.36s ease-in-out; }
      `}</style>

      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      <div className="relative z-10 flex h-full w-full flex-col items-center justify-between px-3 pb-6 pt-16 sm:px-6 sm:pb-8 sm:pt-20">
        {/* Meaning Card + Timer Bar */}
        <div className="flex w-full max-w-xl flex-col items-center gap-2.5">
          <div className="w-full rounded-2xl border border-fuchsia-400/40 bg-slate-950/75 px-5 py-4 text-center shadow-[0_0_32px_rgba(217,70,239,0.28)] backdrop-blur-md">
            <div className="mb-1 flex items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-wider">
              <span className="rounded-full bg-fuchsia-500/25 px-2.5 py-0.5 text-fuchsia-200">
                Kelime {roundIdx + 1} / {queue.length}
              </span>
              {round.word.grammarTag && (
                <span className="rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-cyan-200">
                  {round.word.grammarTag}
                </span>
              )}
            </div>
            <p className="text-xs font-medium text-fuchsia-100/70">Türkçe anlamı yaz:</p>
            <div className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
              {round.word.meaningTr}
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                ref={timerBarRef}
                data-urgent="0"
                style={{ transform: 'scaleX(1)', transformOrigin: 'left center' }}
                className="h-full w-full bg-gradient-to-r from-pink-500 via-fuchsia-400 to-cyan-400 transition-colors data-[urgent=1]:from-rose-500 data-[urgent=1]:to-amber-400"
              />
            </div>
          </div>

          {toast && (
            <div
              className={`rounded-full border px-4 py-1 text-xs font-extrabold tracking-wide shadow-lg backdrop-blur-md sm:text-sm ${
                toast.ok
                  ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-100'
                  : 'border-rose-400/60 bg-rose-600/35 text-rose-100'
              }`}
            >
              {toast.text}
            </div>
          )}

          {revealWord && (
            <div className="rounded-xl border border-rose-300/50 bg-rose-950/80 px-4 py-1.5 text-sm font-bold text-rose-100 backdrop-blur">
              Doğru yazılış:{' '}
              <DirectionalText lang={language} isRtl={round.isRtl} className="text-base font-black text-white">
                {revealWord}
              </DirectionalText>
            </div>
          )}
        </div>

        {/* Assembled Answer Slot Row */}
        <div
          dir={round.isRtl ? 'rtl' : 'ltr'}
          style={round.isRtl ? { unicodeBidi: 'isolate' } : undefined}
          className={`flex max-w-full flex-wrap items-center justify-center gap-2 px-2 ${status === 'wrong' ? 'sb-shake' : ''}`}
        >
          {round.slots.map((slot, idx) => {
            if (slot.isSpace) {
              return <div key={idx} className="h-10 w-4 sm:w-6" aria-hidden="true" />;
            }
            const isActive = idx === nextEmptyIdx && status === 'playing';
            const cls =
              status === 'correct'
                ? 'border-emerald-400 bg-emerald-500/35 text-emerald-100 shadow-[0_0_18px_rgba(52,211,153,0.5)]'
                : status === 'wrong'
                  ? 'border-rose-400 bg-rose-600/40 text-rose-100'
                  : slot.locked
                    ? 'border-cyan-400/80 bg-cyan-500/25 text-cyan-100'
                    : slot.char !== null
                      ? 'border-fuchsia-400 bg-fuchsia-500/30 text-white hover:border-rose-300 hover:bg-rose-500/25'
                      : isActive
                        ? 'animate-pulse border-cyan-400 bg-cyan-500/15 text-transparent shadow-[0_0_16px_rgba(34,211,238,0.4)]'
                        : 'border-white/25 bg-white/5 text-transparent';
            return (
              <button
                key={idx}
                type="button"
                disabled={slot.locked || slot.char === null || status !== 'playing' || paused}
                onClick={() => removeSlot(idx)}
                className={`flex h-12 min-w-[42px] items-center justify-center rounded-xl border-2 px-2 text-xl font-black backdrop-blur-md transition sm:h-14 sm:min-w-[52px] sm:text-2xl ${cls}`}
              >
                {slot.char ?? '_'}
              </button>
            );
          })}
        </div>

        {/* Letter Tile Tray + Controls */}
        <div className="flex w-full max-w-2xl flex-col items-center gap-3">
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
            {round.tiles.map((tile) => (
              <button
                key={tile.id}
                type="button"
                disabled={tile.used || status !== 'playing' || paused}
                onClick={() => placeTile(tile.id)}
                className={`flex h-12 min-w-[46px] items-center justify-center rounded-xl border px-3 text-lg font-extrabold shadow-lg backdrop-blur-md transition sm:h-14 sm:min-w-[54px] sm:text-xl ${
                  tile.used
                    ? 'scale-90 border-white/10 bg-white/5 text-white/20 opacity-30'
                    : 'border-fuchsia-300/45 bg-slate-900/85 text-white hover:-translate-y-0.5 hover:border-cyan-400 hover:bg-slate-800 active:scale-95'
                }`}
              >
                {tile.char}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={!hasPlacedAny || status !== 'playing' || paused}
              onClick={handleBackspace}
              className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-bold text-slate-100 backdrop-blur transition hover:bg-white/20 disabled:opacity-40 sm:text-sm"
            >
              <Delete className="h-4 w-4" />
              Sil
            </button>
            <button
              type="button"
              disabled={nextEmptyIdx === -1 || status !== 'playing' || paused}
              onClick={handleHint}
              className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/20 px-3.5 py-2 text-xs font-bold text-amber-100 backdrop-blur transition hover:bg-amber-500/30 disabled:opacity-40 sm:text-sm"
            >
              <Lightbulb className="h-4 w-4 text-amber-300" />
              İpucu (-{HINT_PENALTY})
            </button>
          </div>
          <p className="hidden text-[11px] text-fuchsia-100/55 sm:block">
            Klavyeden doğrudan harf yazabilir veya Backspace ile silebilirsin
          </p>
        </div>
      </div>
    </div>
  );
}

export default SpellingBlitz2DGame;
