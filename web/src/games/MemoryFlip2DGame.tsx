import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { GameDifficulty } from '../api/types';
import { DirectionalText } from '../components/DirectionalText';
import { soundEngine } from './soundEngine';
import {
  computeStars,
  shuffle,
  type ArcadeGameProps,
  type ArcadeWord,
} from './types';

interface MemoryCard {
  uid: string;
  wordId: string;
  side: 'word' | 'meaning';
  word: ArcadeWord;
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vrot: number;
  color: string;
  life: number;
  maxLife: number;
}

function getMaxLives(difficulty: GameDifficulty): number {
  if (difficulty === 'Easy') return 6;
  if (difficulty === 'Hard') return 4;
  return 5;
}

function getPairCount(difficulty: GameDifficulty, totalWords: number): number {
  const desired = difficulty === 'Hard' ? 8 : 6;
  return Math.max(1, Math.min(desired, totalWords));
}

function buildDeck(words: ArcadeWord[], difficulty: GameDifficulty): { cards: MemoryCard[]; pairCount: number } {
  if (words.length === 0) return { cards: [], pairCount: 0 };
  const pairCount = getPairCount(difficulty, words.length);
  const picked = shuffle(words).slice(0, pairCount);
  const raw: MemoryCard[] = [];
  for (const w of picked) {
    raw.push({ uid: `${w.id}-word`, wordId: w.id, side: 'word', word: w });
    raw.push({ uid: `${w.id}-meaning`, wordId: w.id, side: 'meaning', word: w });
  }
  return { cards: shuffle(raw), pairCount };
}

export function MemoryFlip2DGame({
  words,
  language,
  paused,
  difficulty = 'Normal',
  onHudChange,
  onFinish,
}: ArcadeGameProps) {
  const maxLives = getMaxLives(difficulty);
  const [{ cards, pairCount }] = useState(() => buildDeck(words, difficulty));

  const [flippedUids, setFlippedUids] = useState<string[]>([]);
  const [matchedWordIds, setMatchedWordIds] = useState<Set<string>>(() => new Set());
  const [mismatchUids, setMismatchUids] = useState<string[]>([]);
  const [locked, setLocked] = useState(false);
  const [moves, setMoves] = useState(0);
  const [lives, setLives] = useState(maxLives);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const confettiRef = useRef<ConfettiParticle[]>([]);
  const pausedRef = useRef(paused);
  const onHudRef = useRef(onHudChange);
  const onFinishRef = useRef(onFinish);
  const finishedRef = useRef(false);
  const elapsedRef = useRef(0);
  const maxComboRef = useRef(0);
  const wrongWordsRef = useRef<ArcadeWord[]>([]);
  const resolveTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    onHudRef.current = onHudChange;
  }, [onHudChange]);

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  // Sync HUD
  useEffect(() => {
    onHudRef.current({
      lives,
      maxLives,
      score,
      combo,
      maxCombo: maxComboRef.current,
      progressLabel: `${matchedWordIds.size} / ${pairCount} çift`,
    });
  }, [lives, maxLives, score, combo, matchedWordIds.size, pairCount]);

  // Elapsed timer
  useEffect(() => {
    if (paused || finishedRef.current) return;
    const id = window.setInterval(() => {
      if (pausedRef.current || finishedRef.current) return;
      elapsedRef.current += 1;
      onHudRef.current({ elapsedSec: elapsedRef.current });
    }, 1000);
    return () => window.clearInterval(id);
  }, [paused]);

  useEffect(() => {
    return () => {
      if (resolveTimerRef.current !== null) window.clearTimeout(resolveTimerRef.current);
      if (finishTimerRef.current !== null) window.clearTimeout(finishTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((text: string, ok: boolean) => {
    setToast({ text, ok });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 950);
  }, []);

  const spawnConfettiAt = useCallback((px: number, py: number, count = 24) => {
    const colors = ['#34d399', '#2dd4bf', '#fde047', '#818cf8', '#f472b6', '#ffffff'];
    const arr = confettiRef.current;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 280;
      arr.push({
        x: px,
        y: py,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 90,
        w: 5 + Math.random() * 5,
        h: 3 + Math.random() * 4,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 0.65 + Math.random() * 0.55,
      });
    }
  }, []);

  const burstCard = useCallback(
    (uid: string) => {
      const stage = stageRef.current;
      const el = cardRefs.current[uid];
      if (!stage || !el) return;
      const sr = stage.getBoundingClientRect();
      const cr = el.getBoundingClientRect();
      spawnConfettiAt(cr.left - sr.left + cr.width / 2, cr.top - sr.top + cr.height / 2, 22);
    },
    [spawnConfettiAt],
  );

  // Confetti & ambient firefly canvas loop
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
      ctx.clearRect(0, 0, width, height);

      if (!pausedRef.current) {
        time += dt;
        const arr = confettiRef.current;
        for (let i = arr.length - 1; i >= 0; i--) {
          const p = arr[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            arr.splice(i, 1);
            continue;
          }
          p.vy += 420 * dt;
          p.vx *= Math.pow(0.25, dt);
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.vrot * dt;
        }
      }

      // Subtle ambient emerald fireflies
      for (let i = 0; i < 20; i++) {
        const fx = ((i * 193.1 + Math.sin(time * 0.5 + i) * 35) % width + width) % width;
        const fy = ((i * 117.7 + Math.cos(time * 0.4 + i * 1.3) * 28) % height + height) % height;
        const alpha = 0.12 + 0.25 * Math.abs(Math.sin(time * 1.2 + i));
        ctx.fillStyle = i % 2 === 0 ? `rgba(52, 211, 153, ${alpha})` : `rgba(45, 212, 191, ${alpha})`;
        ctx.beginPath();
        ctx.arc(fx, fy, 1.8 + (i % 3) * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Confetti pieces
      for (const p of confettiRef.current) {
        const alpha = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
    };

    rafId = window.requestAnimationFrame(animate);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const triggerFinish = useCallback(
    (finalScore: number, finalLives: number, matchedIds: string[], victory: boolean) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      setLocked(true);
      onFinishRef.current({
        score: finalScore,
        maxCombo: maxComboRef.current,
        stars: computeStars(matchedIds.length, pairCount, Math.min(3, finalLives)),
        correctWordIds: matchedIds,
        wrongWords: wrongWordsRef.current,
        durationSeconds: elapsedRef.current,
        victory,
      });
    },
    [pairCount],
  );

  const handleFlip = (card: MemoryCard) => {
    if (paused || locked || finishedRef.current) return;
    if (matchedWordIds.has(card.wordId)) return;
    if (flippedUids.includes(card.uid)) return;
    if (flippedUids.length >= 2) return;

    soundEngine.pop();
    const nextFlipped = [...flippedUids, card.uid];
    setFlippedUids(nextFlipped);

    if (nextFlipped.length === 2) {
      const first = cards.find((c) => c.uid === nextFlipped[0]);
      if (!first) return;
      const nextMoves = moves + 1;
      setMoves(nextMoves);
      setLocked(true);

      const isMatch = first.wordId === card.wordId && first.side !== card.side;
      if (isMatch) {
        const nextMatched = new Set(matchedWordIds);
        nextMatched.add(card.wordId);
        const nextCombo = combo + 1;
        maxComboRef.current = Math.max(maxComboRef.current, nextCombo);
        const mult = nextCombo >= 5 ? 3 : nextCombo >= 3 ? 2 : 1;
        const gained = 120 * mult;
        const nextScore = score + gained;

        setMatchedWordIds(nextMatched);
        setCombo(nextCombo);
        setScore(nextScore);

        if (nextCombo >= 2) soundEngine.combo(mult);
        else soundEngine.correct();

        burstCard(first.uid);
        burstCard(card.uid);
        showToast(nextCombo >= 2 ? `Eşleşti x${nextCombo}! +${gained}` : `Eşleşti! +${gained}`, true);

        if (resolveTimerRef.current !== null) window.clearTimeout(resolveTimerRef.current);
        resolveTimerRef.current = window.setTimeout(() => {
          setFlippedUids([]);
          if (nextMatched.size >= pairCount) {
            const moveBonus = Math.max(0, (pairCount * 3 - nextMoves) * 25);
            const timeBonus = Math.max(0, (pairCount * 12 - elapsedRef.current) * 5);
            const totalScore = nextScore + moveBonus + timeBonus;
            setScore(totalScore);
            soundEngine.victory();
            showToast(`Tebrikler! +${moveBonus + timeBonus} Bonus`, true);
            const stage = stageRef.current;
            if (stage) {
              spawnConfettiAt(stage.clientWidth * 0.28, stage.clientHeight * 0.35, 36);
              spawnConfettiAt(stage.clientWidth * 0.72, stage.clientHeight * 0.35, 36);
              spawnConfettiAt(stage.clientWidth * 0.5, stage.clientHeight * 0.28, 42);
            }
            if (finishTimerRef.current !== null) window.clearTimeout(finishTimerRef.current);
            finishTimerRef.current = window.setTimeout(() => {
              triggerFinish(totalScore, lives, Array.from(nextMatched), true);
            }, 900);
          } else {
            setLocked(false);
          }
        }, 280);
      } else {
        setMismatchUids([first.uid, card.uid]);
        setCombo(0);
        const nextLives = Math.max(0, lives - 1);
        setLives(nextLives);
        soundEngine.wrong();

        const involved = [first.word, card.word];
        const existing = wrongWordsRef.current;
        const merged = [...existing];
        for (const w of involved) {
          if (!merged.some((x) => x.id === w.id)) merged.push(w);
        }
        wrongWordsRef.current = merged;

        if (resolveTimerRef.current !== null) window.clearTimeout(resolveTimerRef.current);
        resolveTimerRef.current = window.setTimeout(() => {
          setMismatchUids([]);
          setFlippedUids([]);
          if (nextLives <= 0) {
            triggerFinish(score, 0, Array.from(matchedWordIds), false);
          } else {
            setLocked(false);
          }
        }, 650);
      }
    }
  };

  if (words.length === 0) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-950 p-6 text-center text-slate-300">
        Bu ünitede oynanacak kelime bulunamadı.
      </div>
    );
  }

  const isHardGrid = pairCount > 6;

  return (
    <div
      ref={stageRef}
      className="relative flex h-full w-full flex-col items-center justify-between overflow-hidden select-none bg-gradient-to-b from-slate-950 via-emerald-950/90 to-teal-950 px-3 pb-4 pt-16 sm:px-6 sm:pb-6 sm:pt-20"
    >
      <style>{`
        @keyframes mfShake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-6px); }
          40% { transform: translateX(6px); }
          60% { transform: translateX(-4px); }
          80% { transform: translateX(4px); }
        }
        .mf-shake { animation: mfShake 0.4s ease-in-out; }
      `}</style>

      {/* Ambient fireflies + match confetti overlay */}
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 z-20 h-full w-full" />

      {/* Compact status bar */}
      <div className="relative z-10 flex w-full max-w-3xl items-center justify-between gap-2 text-xs font-bold text-emerald-100/90 sm:text-sm">
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 backdrop-blur">
            {matchedWordIds.size} / {pairCount} çift
          </span>
          <span className="rounded-full border border-white/15 bg-black/30 px-3 py-1 tabular-nums text-slate-200 backdrop-blur">
            Hamle: {moves}
          </span>
        </div>

        <div className="hidden items-center gap-2 text-[11px] sm:flex">
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/25 px-2.5 py-0.5 text-indigo-200">
            <span className="h-2 w-2 rounded-full bg-indigo-400" /> {language}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/25 px-2.5 py-0.5 text-teal-200">
            <span className="h-2 w-2 rounded-full bg-teal-400" /> TR
          </span>
        </div>
      </div>

      {/* Floating toast */}
      {toast && (
        <div className="pointer-events-none absolute inset-x-0 top-24 z-30 flex justify-center px-3 sm:top-28">
          <div
            className={`rounded-full border px-4 py-1 text-xs font-extrabold tracking-wide shadow-lg backdrop-blur-md sm:text-sm ${
              toast.ok
                ? 'border-emerald-400/60 bg-emerald-500/30 text-emerald-100'
                : 'border-rose-400/60 bg-rose-600/35 text-rose-100'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      {/* Card Grid */}
      <div className="relative z-10 flex w-full max-w-3xl flex-1 items-center justify-center py-3">
        <div
          className={`grid w-full gap-2.5 sm:gap-3.5 ${
            isHardGrid ? 'max-w-2xl grid-cols-4' : 'max-w-2xl grid-cols-3 sm:grid-cols-4'
          }`}
        >
          {cards.map((card) => {
            const isMatched = matchedWordIds.has(card.wordId);
            const isFlipped = flippedUids.includes(card.uid) || isMatched;
            const isMismatch = mismatchUids.includes(card.uid);
            const isWordSide = card.side === 'word';

            return (
              <div
                key={card.uid}
                className={`${isHardGrid ? 'h-[88px] sm:h-[116px]' : 'h-[104px] sm:h-[136px]'} ${isMismatch ? 'mf-shake' : ''}`}
                style={{ perspective: '1000px' }}
              >
                <button
                  ref={(el) => {
                    cardRefs.current[card.uid] = el;
                  }}
                  type="button"
                  disabled={paused || (locked && !isFlipped)}
                  onClick={() => handleFlip(card)}
                  aria-label={isFlipped ? (isWordSide ? card.word.word : card.word.meaningTr) : 'Kartı çevir'}
                  className="relative h-full w-full cursor-pointer text-center focus:outline-none"
                  style={{
                    transformStyle: 'preserve-3d',
                    transition: 'transform 0.38s cubic-bezier(0.22, 1, 0.36, 1)',
                    transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                  }}
                >
                  {/* Face-down (back of card) */}
                  <div
                    className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-emerald-400/35 bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 shadow-lg transition hover:border-emerald-300/75 hover:shadow-[0_0_20px_rgba(52,211,153,0.3)]"
                    style={{ backfaceVisibility: 'hidden' }}
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/10 text-emerald-300/80 sm:h-12 sm:w-12">
                      <Sparkles className="h-5 w-5 sm:h-6 sm:w-6" />
                    </div>
                  </div>

                  {/* Face-up (front of card) */}
                  <div
                    className={`absolute inset-0 flex flex-col items-center justify-center rounded-2xl border-2 px-2 py-2 shadow-xl transition ${
                      isMatched
                        ? 'border-emerald-400 bg-gradient-to-br from-emerald-900/95 to-teal-950/95 text-emerald-50 shadow-[0_0_22px_rgba(52,211,153,0.45)]'
                        : isMismatch
                          ? 'border-rose-400 bg-gradient-to-br from-rose-900/95 to-slate-950/95 text-rose-100 shadow-[0_0_20px_rgba(244,63,94,0.5)]'
                          : isWordSide
                            ? 'border-indigo-400/70 bg-gradient-to-br from-indigo-900/95 to-violet-950/95 text-white'
                            : 'border-teal-400/70 bg-gradient-to-br from-teal-900/95 to-cyan-950/95 text-white'
                    }`}
                    style={{
                      backfaceVisibility: 'hidden',
                      transform: 'rotateY(180deg)',
                    }}
                  >
                    <span
                      className={`mb-1 rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider sm:text-[10px] ${
                        isMatched
                          ? 'bg-emerald-500/30 text-emerald-200'
                          : isWordSide
                            ? 'bg-indigo-500/35 text-indigo-200'
                            : 'bg-teal-500/35 text-teal-200'
                      }`}
                    >
                      {isWordSide ? (card.word.grammarTag || language) : 'TR'}
                    </span>
                    {isWordSide ? (
                      <DirectionalText
                        lang={language}
                        isRtl={card.word.isRtl}
                        as="span"
                        className="line-clamp-3 break-words text-sm font-black leading-tight sm:text-lg"
                      >
                        {card.word.word}
                      </DirectionalText>
                    ) : (
                      <span className="line-clamp-3 break-words text-xs font-bold leading-snug sm:text-base">
                        {card.word.meaningTr}
                      </span>
                    )}
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default MemoryFlip2DGame;
