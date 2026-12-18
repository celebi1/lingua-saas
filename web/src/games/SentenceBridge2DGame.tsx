import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameDifficulty, TargetLang } from '../api/types';
import { DirectionalText } from '../components/DirectionalText';
import { soundEngine } from './soundEngine';
import {
  computeStars,
  shuffle,
  type ArcadeGameProps,
  type ArcadeWord,
} from './types';

const MAX_LIVES = 3;
const MAX_ROUNDS = 10;

interface SentenceToken {
  raw: string;
  leading: string;
  core: string;
  trailing: string;
}

interface PillOption {
  id: string;
  text: string;
  used: boolean;
}

interface RoundData {
  word: ArcadeWord;
  tokens: SentenceToken[];
  gapIndices: number[]; // ordered sequentially in reading order
  filled: Record<number, string>;
  pills: PillOption[];
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface CanvasState {
  plankCount: number;
  filledPlanks: boolean[];
  plankBounce: number[];
  activePlankIdx: number;
  heroPos: number; // 0 = left cliff, 1..plankCount = plank centers, plankCount+1 = right cliff
  heroTarget: number;
  walkCycle: number;
  shakeTimer: number;
  celebrateTimer: number;
  time: number;
  particles: Particle[];
}

function splitToken(raw: string): SentenceToken {
  const match = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u.exec(raw);
  if (!match) return { raw, leading: '', core: raw, trailing: '' };
  return { raw, leading: match[1] ?? '', core: match[2] ?? raw, trailing: match[3] ?? '' };
}

function normalizeToken(s: string): string {
  return s.trim().toLocaleLowerCase();
}

function buildFallbackSentence(word: ArcadeWord, lang: TargetLang): string[] {
  const shortMeaning = word.meaningTr.split(/[,;/]/)[0]?.trim() || word.meaningTr;
  const tag = word.grammarTag?.trim();
  if (tag) {
    return [word.word, '·', `(${tag})`, '→', shortMeaning];
  }
  const labelByLang: Record<TargetLang, string> = {
    EN: 'Word:',
    DE: 'Wort:',
    FR: 'Mot :',
    RU: 'Слово:',
    AR: 'الكلمة:',
    ES: 'Palabra:',
  };
  return [labelByLang[lang] || '•', word.word, '→', shortMeaning];
}

function buildRound(word: ArcadeWord, allWords: ArcadeWord[], difficulty: GameDifficulty, lang: TargetLang): RoundData {
  const rawSentence = (word.exampleSentence ?? '').trim();
  const rawParts = rawSentence ? rawSentence.split(/\s+/).filter(Boolean) : [];
  const candidateTokens = rawParts.map(splitToken);
  const realWordIndices = candidateTokens
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.core.length >= 1 && /[\p{L}\p{N}]/u.test(t.core))
    .map(({ i }) => i);

  let tokens: SentenceToken[];
  let gapIndices: number[];

  if (realWordIndices.length >= 2) {
    tokens = candidateTokens;
    let desiredGaps = 2;
    if (realWordIndices.length === 2) desiredGaps = 1;
    else if (difficulty === 'Hard' && realWordIndices.length >= 5) desiredGaps = 3;
    desiredGaps = Math.min(desiredGaps, Math.max(1, realWordIndices.length - 1));

    const targetCore = normalizeToken(word.word.split(/\s+/)[0] ?? word.word);
    const chosen = new Set<number>();

    // Prefer blanking the target vocabulary word first if present
    const matchingIdx = realWordIndices.find((i) => normalizeToken(tokens[i].core) === targetCore);
    if (matchingIdx !== undefined) {
      chosen.add(matchingIdx);
    }

    // Prefer longer words first for remaining blanks
    const remaining = shuffle(realWordIndices.filter((i) => !chosen.has(i))).sort(
      (a, b) => tokens[b].core.length - tokens[a].core.length,
    );
    for (const idx of remaining) {
      if (chosen.size >= desiredGaps) break;
      chosen.add(idx);
    }
    gapIndices = Array.from(chosen).sort((a, b) => a - b);
  } else {
    const fallbackParts = buildFallbackSentence(word, lang);
    tokens = fallbackParts.map(splitToken);
    const wordIdx = tokens.findIndex((t) => normalizeToken(t.core) === normalizeToken(word.word));
    gapIndices = [wordIdx >= 0 ? wordIdx : Math.min(1, tokens.length - 1)];
  }

  const missingTexts = gapIndices.map((i) => tokens[i].core);
  const missingSet = new Set(missingTexts.map(normalizeToken));

  const distractorPool: string[] = [];
  for (const other of shuffle(allWords)) {
    if (other.id === word.id) continue;
    const firstWord = splitToken(other.word.trim().split(/\s+/)[0] ?? other.word).core;
    if (firstWord && !missingSet.has(normalizeToken(firstWord)) && !distractorPool.includes(firstWord)) {
      distractorPool.push(firstWord);
    }
    if (other.exampleSentence) {
      for (const part of other.exampleSentence.split(/\s+/)) {
        const c = splitToken(part).core;
        if (c.length >= 2 && !missingSet.has(normalizeToken(c)) && !distractorPool.includes(c)) {
          distractorPool.push(c);
          break;
        }
      }
    }
    if (distractorPool.length >= 6) break;
  }

  const distractorCount = difficulty === 'Easy' ? 1 : 2;
  const distractors = distractorPool.slice(0, distractorCount);
  const pills: PillOption[] = shuffle([...missingTexts, ...distractors]).map((text, idx) => ({
    id: `${word.id}-p-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    text,
    used: false,
  }));

  return { word, tokens, gapIndices, filled: {}, pills };
}

function buildQueue(words: ArcadeWord[]): ArcadeWord[] {
  if (words.length === 0) return [];
  const total = Math.min(MAX_ROUNDS, words.length);
  const withSentences = shuffle(words.filter((w) => (w.exampleSentence ?? '').trim().split(/\s+/).length >= 2));
  const withoutSentences = shuffle(words.filter((w) => (w.exampleSentence ?? '').trim().split(/\s+/).length < 2));
  return [...withSentences, ...withoutSentences].slice(0, total);
}

export function SentenceBridge2DGame({
  words,
  language,
  paused,
  difficulty = 'Normal',
  onHudChange,
  onFinish,
}: ArcadeGameProps) {
  const [queue] = useState<ArcadeWord[]>(() => buildQueue(words));
  const [roundIdx, setRoundIdx] = useState(0);
  const [round, setRound] = useState<RoundData | null>(() =>
    queue[0] ? buildRound(queue[0], words, difficulty, language) : null,
  );
  const [lives, setLives] = useState(MAX_LIVES);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [locked, setLocked] = useState(false);
  const [wrongPillId, setWrongPillId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(paused);
  const onHudRef = useRef(onHudChange);
  const onFinishRef = useRef(onFinish);
  const finishedRef = useRef(false);
  const elapsedRef = useRef(0);
  const maxComboRef = useRef(0);
  const correctIdsRef = useRef<string[]>([]);
  const wrongWordsRef = useRef<ArcadeWord[]>([]);
  const advanceTimerRef = useRef<number | null>(null);
  const wrongTimerRef = useRef<number | null>(null);

  const canvasStateRef = useRef<CanvasState>({
    plankCount: 1,
    filledPlanks: [],
    plankBounce: [],
    activePlankIdx: 0,
    heroPos: 0,
    heroTarget: 0,
    walkCycle: 0,
    shakeTimer: 0,
    celebrateTimer: 0,
    time: 0,
    particles: [],
  });

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    onHudRef.current = onHudChange;
  }, [onHudChange]);

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  // Sync HUD state
  useEffect(() => {
    onHudRef.current({
      lives,
      maxLives: MAX_LIVES,
      score,
      combo,
      maxCombo: maxComboRef.current,
      progressLabel: `${Math.min(roundIdx + 1, queue.length)} / ${queue.length} köprü`,
    });
  }, [lives, score, combo, roundIdx, queue.length]);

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

  const initCanvasRound = useCallback((r: RoundData) => {
    const count = Math.max(1, r.tokens.length);
    const gapSet = new Set(r.gapIndices);
    const filledPlanks = Array.from({ length: count }, (_, i) => !gapSet.has(i));
    const firstGap = r.gapIndices[0] ?? 0;
    const cs = canvasStateRef.current;
    cs.plankCount = count;
    cs.filledPlanks = filledPlanks;
    cs.plankBounce = Array.from({ length: count }, () => 0);
    cs.activePlankIdx = firstGap;
    cs.heroPos = 0;
    cs.heroTarget = firstGap;
    cs.celebrateTimer = 0;
  }, []);

  // Initialize canvas bridge planks once on mount for the initial round
  const initialRoundRef = useRef<RoundData | null>(round);
  useEffect(() => {
    if (initialRoundRef.current) {
      initCanvasRound(initialRoundRef.current);
    }
  }, [initCanvasRound]);

  // Cleanup pending timers
  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
      if (wrongTimerRef.current !== null) window.clearTimeout(wrongTimerRef.current);
    };
  }, []);

  const spawnCanvasBurst = useCallback((normX: number, normY: number, colors: string[], count = 20) => {
    const cs = canvasStateRef.current;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 190;
      cs.particles.push({
        x: normX,
        y: normY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 65,
        size: 2.5 + Math.random() * 3.8,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 0.45 + Math.random() * 0.4,
      });
    }
  }, []);

  // 60 FPS Canvas 2D loop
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

    const drawHero = (x: number, y: number, walkPhase: number, moving: boolean, celebrating: boolean) => {
      ctx.save();
      const bob = celebrating ? -Math.abs(Math.sin(walkPhase * 1.8)) * 12 : moving ? -Math.abs(Math.sin(walkPhase)) * 5 : Math.sin(walkPhase * 0.35) * 1.5;
      ctx.translate(x, y + bob);

      // Glow aura
      const aura = ctx.createRadialGradient(0, -18, 2, 0, -18, 28);
      aura.addColorStop(0, 'rgba(253, 224, 71, 0.35)');
      aura.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -18, 28, 0, Math.PI * 2);
      ctx.fill();

      // Legs
      const swing = moving ? Math.sin(walkPhase) * 6 : 0;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, -10);
      ctx.lineTo(-4 + swing, 0);
      ctx.moveTo(4, -10);
      ctx.lineTo(4 - swing, 0);
      ctx.stroke();

      // Flowing cape
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.moveTo(-6, -24);
      ctx.lineTo(-15 - (moving ? 5 : Math.sin(walkPhase * 0.4) * 2), -8);
      ctx.lineTo(-2, -10);
      ctx.closePath();
      ctx.fill();

      // Tunic body
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.roundRect(-8, -26, 16, 17, 5);
      ctx.fill();

      // Head
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(0, -33, 8.5, 0, Math.PI * 2);
      ctx.fill();

      // Eye (facing right)
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(3.2, -33.5, 1.5, 0, Math.PI * 2);
      ctx.fill();

      // Adventurer hat / scarf band
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.roundRect(-9.5, -40, 19, 4, 2);
      ctx.fill();
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.moveTo(-7, -40);
      ctx.lineTo(0, -49);
      ctx.lineTo(7, -40);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    };

    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      const cs = canvasStateRef.current;
      if (!pausedRef.current) {
        cs.time += dt;
        const diff = cs.heroTarget - cs.heroPos;
        if (Math.abs(diff) > 0.01) {
          const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * 3.4);
          cs.heroPos += step;
          cs.walkCycle += dt * 15;
        } else {
          cs.heroPos = cs.heroTarget;
          cs.walkCycle += dt * 6;
        }
        if (cs.shakeTimer > 0) cs.shakeTimer = Math.max(0, cs.shakeTimer - dt);
        if (cs.celebrateTimer > 0) cs.celebrateTimer = Math.max(0, cs.celebrateTimer - dt);
        for (let i = 0; i < cs.plankBounce.length; i++) {
          if (cs.plankBounce[i] > 0) cs.plankBounce[i] = Math.max(0, cs.plankBounce[i] - dt * 4);
        }
        for (let i = cs.particles.length - 1; i >= 0; i--) {
          const p = cs.particles[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            cs.particles.splice(i, 1);
            continue;
          }
          p.vy += 320 * dt;
          p.x += (p.vx * dt) / width;
          p.y += (p.vy * dt) / height;
        }
      }

      // Sky gradient (twilight amber/rose/indigo)
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0.0, '#13112e');
      sky.addColorStop(0.42, '#2d1b4e');
      sky.addColorStop(0.72, '#7c2d52');
      sky.addColorStop(0.92, '#ea580c');
      sky.addColorStop(1.0, '#431407');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      // Glowing sun/moon behind canyon
      const sunX = width * 0.5;
      const sunY = height * 0.56;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, Math.min(width, height) * 0.34);
      sunGlow.addColorStop(0, 'rgba(254, 215, 170, 0.72)');
      sunGlow.addColorStop(0.4, 'rgba(251, 146, 60, 0.25)');
      sunGlow.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(sunX, sunY, Math.min(width, height) * 0.34, 0, Math.PI * 2);
      ctx.fill();

      // Subtle stars in upper sky
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      for (let i = 0; i < 36; i++) {
        const sx = ((i * 197.3) % 1) * width;
        const sy = ((i * 73.1) % 0.44) * height;
        const alpha = 0.25 + 0.55 * Math.abs(Math.sin(cs.time * 1.4 + i));
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(sx, sy, (i % 3 === 0 ? 1.8 : 1.1), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Distant canyon ridges
      ctx.fillStyle = '#3b1544';
      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(0, height * 0.66);
      ctx.lineTo(width * 0.22, height * 0.54);
      ctx.lineTo(width * 0.42, height * 0.7);
      ctx.lineTo(width * 0.64, height * 0.56);
      ctx.lineTo(width * 0.85, height * 0.64);
      ctx.lineTo(width, height * 0.55);
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();

      // Glowing river at canyon floor
      const riverY = height * 0.8;
      const riverGrad = ctx.createLinearGradient(0, riverY, 0, height);
      riverGrad.addColorStop(0, '#0ea5e9');
      riverGrad.addColorStop(0.45, '#0369a1');
      riverGrad.addColorStop(1, '#0c4a6e');
      ctx.fillStyle = riverGrad;
      ctx.fillRect(0, riverY, width, height - riverY);

      // Animated water shimmer
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const ry = riverY + 10 + i * 11;
        const rx = ((cs.time * (28 + i * 5) + i * 95) % (width + 120)) - 60;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + 42 + (i % 3) * 20, ry);
        ctx.stroke();
      }

      // Bridge geometry
      const bridgeY = height * 0.6;
      const leftEdge = Math.max(58, width * 0.14);
      const rightEdge = width - Math.max(58, width * 0.14);
      const span = Math.max(80, rightEdge - leftEdge);
      const shakeY = cs.shakeTimer > 0 ? Math.sin(cs.shakeTimer * 60) * 6 * (cs.shakeTimer / 0.4) : 0;

      // Left cliff
      const cliffGradL = ctx.createLinearGradient(0, bridgeY, 0, height);
      cliffGradL.addColorStop(0, '#451a2b');
      cliffGradL.addColorStop(1, '#1c0a14');
      ctx.fillStyle = cliffGradL;
      ctx.beginPath();
      ctx.moveTo(0, bridgeY);
      ctx.lineTo(leftEdge, bridgeY);
      ctx.lineTo(leftEdge - 18, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#10b981';
      ctx.fillRect(0, bridgeY - 4, leftEdge, 6);

      // Right cliff
      ctx.fillStyle = cliffGradL;
      ctx.beginPath();
      ctx.moveTo(rightEdge, bridgeY);
      ctx.lineTo(width, bridgeY);
      ctx.lineTo(width, height);
      ctx.lineTo(rightEdge + 18, height);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#10b981';
      ctx.fillRect(rightEdge, bridgeY - 4, width - rightEdge, 6);

      // Victory turret / waving flag on right cliff
      const flagX = rightEdge + Math.min(34, (width - rightEdge) * 0.45);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(flagX, bridgeY - 4);
      ctx.lineTo(flagX, bridgeY - 56);
      ctx.stroke();
      const wave = Math.sin(cs.time * 5) * 4;
      ctx.fillStyle = cs.celebrateTimer > 0 ? '#34d399' : '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(flagX + 1, bridgeY - 54);
      ctx.quadraticCurveTo(flagX + 16, bridgeY - 58 + wave, flagX + 30, bridgeY - 47);
      ctx.quadraticCurveTo(flagX + 16, bridgeY - 41 + wave, flagX + 1, bridgeY - 38);
      ctx.closePath();
      ctx.fill();

      // Bridge wooden/energy anchor posts
      ctx.fillStyle = '#78350f';
      ctx.fillRect(leftEdge - 10, bridgeY - 44, 10, 44);
      ctx.fillRect(rightEdge, bridgeY - 44, 10, 44);

      // Glowing suspension cables
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(leftEdge - 5, bridgeY - 40);
      ctx.quadraticCurveTo(width * 0.5, bridgeY - 2 + shakeY, rightEdge + 5, bridgeY - 40);
      ctx.stroke();

      // Planks
      const n = Math.max(1, cs.plankCount);
      const slotW = span / n;
      const plankW = Math.max(16, slotW - 8);

      for (let i = 0; i < n; i++) {
        const cx = leftEdge + slotW * (i + 0.5);
        const isFilled = Boolean(cs.filledPlanks[i]);
        const isActive = i === cs.activePlankIdx && !isFilled;
        const bounceOffset = Math.sin((cs.plankBounce[i] ?? 0) * Math.PI) * -10;
        const py = bridgeY + shakeY + bounceOffset;

        // Vertical hanger rope
        const t = (i + 0.5) / n;
        const cableY = (1 - t) * (1 - t) * (bridgeY - 40) + 2 * (1 - t) * t * (bridgeY - 2 + shakeY) + t * t * (bridgeY - 40);
        ctx.strokeStyle = 'rgba(253, 230, 138, 0.28)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, cableY);
        ctx.lineTo(cx, py);
        ctx.stroke();

        if (isFilled) {
          ctx.fillStyle = '#d97706';
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(cx - plankW / 2, py - 5, plankW, 11, 4);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.save();
          ctx.setLineDash([5, 4]);
          const pulse = isActive ? 0.55 + 0.45 * Math.sin(cs.time * 6) : 0.3;
          ctx.strokeStyle = isActive ? `rgba(56, 189, 248, ${pulse})` : `rgba(255, 255, 255, ${pulse})`;
          ctx.fillStyle = isActive ? `rgba(56, 189, 248, ${pulse * 0.2})` : 'rgba(255,255,255,0.04)';
          ctx.lineWidth = isActive ? 2.2 : 1.4;
          ctx.beginPath();
          ctx.roundRect(cx - plankW / 2, py - 5, plankW, 11, 4);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Compute hero X position from heroPos (0 = left cliff, 1..n = plank, n+1 = right cliff)
      let heroX: number;
      if (cs.heroPos <= 0) {
        heroX = leftEdge - 28;
      } else if (cs.heroPos >= n + 1) {
        heroX = rightEdge + 18;
      } else if (cs.heroPos <= 1) {
        const startX = leftEdge - 28;
        const firstPlankX = leftEdge + slotW * 0.5;
        heroX = startX + (firstPlankX - startX) * cs.heroPos;
      } else if (cs.heroPos >= n) {
        const lastPlankX = leftEdge + slotW * (n - 0.5);
        const endX = rightEdge + 18;
        heroX = lastPlankX + (endX - lastPlankX) * (cs.heroPos - n);
      } else {
        heroX = leftEdge + slotW * (cs.heroPos - 0.5);
      }

      const moving = Math.abs(cs.heroTarget - cs.heroPos) > 0.02;
      drawHero(heroX, bridgeY - 5 + shakeY, cs.walkCycle, moving, cs.celebrateTimer > 0);

      // Particles
      for (const p of cs.particles) {
        const alpha = 1 - p.life / p.maxLife;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x * width, p.y * height, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const triggerFinish = useCallback((finalScore: number, finalLives: number, victory: boolean) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setLocked(true);
    if (victory) soundEngine.victory();
    onFinishRef.current({
      score: finalScore,
      maxCombo: maxComboRef.current,
      stars: computeStars(correctIdsRef.current.length, correctIdsRef.current.length + wrongWordsRef.current.length, finalLives),
      correctWordIds: correctIdsRef.current,
      wrongWords: wrongWordsRef.current,
      durationSeconds: elapsedRef.current,
      victory,
    });
  }, []);

  const handlePickPill = useCallback(
    (pill: PillOption) => {
      if (!round || pill.used || locked || paused || finishedRef.current) return;

      const nextGapOrderIdx = round.gapIndices.findIndex((gi) => !(gi in round.filled));
      if (nextGapOrderIdx === -1) return;
      const targetTokenIdx = round.gapIndices[nextGapOrderIdx];
      const expected = round.tokens[targetTokenIdx].core;
      const ok = normalizeToken(pill.text) === normalizeToken(expected);

      const cs = canvasStateRef.current;
      const plankNormX = 0.14 + ((targetTokenIdx + 0.5) / Math.max(1, cs.plankCount)) * 0.72;

      if (ok) {
        const nextFilled = { ...round.filled, [targetTokenIdx]: pill.text };
        const nextPills = round.pills.map((p) => (p.id === pill.id ? { ...p, used: true } : p));
        setRound({ ...round, filled: nextFilled, pills: nextPills });

        cs.filledPlanks[targetTokenIdx] = true;
        cs.plankBounce[targetTokenIdx] = 1;
        spawnCanvasBurst(plankNormX, 0.58, ['#fde047', '#34d399', '#38bdf8', '#ffffff'], 22);

        const remainingGapIdx = round.gapIndices.find((gi) => !(gi in nextFilled));
        if (remainingGapIdx !== undefined) {
          cs.activePlankIdx = remainingGapIdx;
          cs.heroTarget = remainingGapIdx;
          soundEngine.correct();
          setFeedback({ text: 'Tahta yerleşti!', ok: true });
        } else {
          // Completed the bridge!
          cs.activePlankIdx = -1;
          cs.heroTarget = cs.plankCount + 1;
          cs.celebrateTimer = 1.1;
          spawnCanvasBurst(0.88, 0.48, ['#34d399', '#fbbf24', '#f472b6', '#38bdf8'], 32);

          const nextCombo = combo + 1;
          maxComboRef.current = Math.max(maxComboRef.current, nextCombo);
          const mult = nextCombo >= 5 ? 3 : nextCombo >= 3 ? 2 : 1;
          const gained = (100 + round.gapIndices.length * 25) * mult;
          const nextScore = score + gained;
          setCombo(nextCombo);
          setScore(nextScore);
          correctIdsRef.current.push(round.word.id);

          if (nextCombo >= 3) soundEngine.combo(mult);
          else soundEngine.correct();

          setFeedback({ text: `Köprü Tamamlandı! +${gained}`, ok: true });
          setLocked(true);

          if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
          advanceTimerRef.current = window.setTimeout(() => {
            setFeedback(null);
            const nextIdx = roundIdx + 1;
            if (nextIdx >= queue.length) {
              triggerFinish(nextScore, lives, true);
            } else {
              const nextRound = buildRound(queue[nextIdx], words, difficulty, language);
              setRoundIdx(nextIdx);
              setRound(nextRound);
              initCanvasRound(nextRound);
              setLocked(false);
            }
          }, 820);
        }
      } else {
        cs.shakeTimer = 0.4;
        spawnCanvasBurst(plankNormX, 0.58, ['#f43f5e', '#fb7185', '#fca5a5'], 18);
        soundEngine.wrong();

        const nextLives = Math.max(0, lives - 1);
        setLives(nextLives);
        setCombo(0);
        wrongWordsRef.current = [...wrongWordsRef.current.filter((w) => w.id !== round.word.id), round.word];
        setWrongPillId(pill.id);
        setFeedback({ text: 'Yanlış kelime! Köprü sallandı.', ok: false });

        if (wrongTimerRef.current !== null) window.clearTimeout(wrongTimerRef.current);
        wrongTimerRef.current = window.setTimeout(() => {
          setWrongPillId(null);
        }, 420);

        if (nextLives <= 0) {
          setLocked(true);
          if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
          advanceTimerRef.current = window.setTimeout(() => {
            triggerFinish(score, 0, false);
          }, 520);
        }
      }
    },
    [combo, difficulty, initCanvasRound, language, lives, locked, paused, queue, round, roundIdx, score, spawnCanvasBurst, triggerFinish, words],
  );

  // Keyboard 1-6 shortcuts for pills
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !round) return;
      const num = Number(e.key);
      if (num >= 1 && num <= round.pills.length) {
        const pill = round.pills[num - 1];
        if (pill && !pill.used) handlePickPill(pill);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePickPill, round]);

  if (!round || words.length === 0) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-950 p-6 text-center text-slate-300">
        Bu ünitede oynanacak kelime bulunamadı.
      </div>
    );
  }

  const activeGapTokenIdx = round.gapIndices.find((gi) => !(gi in round.filled));
  const isRtl = round.word.isRtl || language === 'AR';

  return (
    <div ref={stageRef} className="relative h-full w-full overflow-hidden select-none bg-slate-950">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* Top Hint & Sentence Card (below GameShell HUD) */}
      <div className="pointer-events-none absolute inset-x-0 top-14 z-10 flex flex-col items-center gap-2 px-3 sm:top-16 sm:px-6">
        <div className="w-full max-w-2xl rounded-2xl border border-amber-300/35 bg-slate-950/78 px-4 py-3 text-center shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-md sm:px-6 sm:py-4">
          <div className="mb-1 flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-wider">
            <span className="rounded-full bg-amber-500/25 px-2.5 py-0.5 text-amber-200">
              Köprü {roundIdx + 1} / {queue.length}
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-slate-200">
              İpucu: {round.word.meaningTr}
            </span>
          </div>

          <DirectionalText
            lang={language}
            isRtl={isRtl}
            as="div"
            className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-2 text-lg font-extrabold leading-relaxed text-white sm:text-2xl"
          >
            {round.tokens.map((tok, i) => {
              const gapOrder = round.gapIndices.indexOf(i);
              if (gapOrder === -1) {
                return (
                  <span key={i} className="text-white/95">
                    {tok.raw}
                  </span>
                );
              }
              const filledVal = round.filled[i];
              const isCurrentGap = i === activeGapTokenIdx;
              return (
                <span key={i} className="inline-flex items-baseline">
                  {tok.leading && <span>{tok.leading}</span>}
                  {filledVal ? (
                    <span className="inline-flex items-center rounded-xl border-2 border-emerald-400 bg-emerald-500/25 px-3 py-0.5 text-emerald-100 shadow-[0_0_14px_rgba(52,211,153,0.4)]">
                      {filledVal}
                    </span>
                  ) : (
                    <span
                      className={`inline-flex min-w-[68px] items-center justify-center gap-1 rounded-xl border-2 border-dashed px-3 py-0.5 text-sm font-black transition sm:min-w-[84px] sm:text-base ${
                        isCurrentGap
                          ? 'animate-pulse border-sky-400 bg-sky-500/25 text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.45)]'
                          : 'border-white/35 bg-white/5 text-white/50'
                      }`}
                    >
                      {gapOrder + 1}
                    </span>
                  )}
                  {tok.trailing && <span>{tok.trailing}</span>}
                </span>
              );
            })}
          </DirectionalText>
        </div>

        {feedback && (
          <div
            className={`rounded-full border px-4 py-1 text-xs font-extrabold tracking-wide shadow-lg backdrop-blur-md sm:text-sm ${
              feedback.ok
                ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-100'
                : 'border-rose-400/60 bg-rose-600/35 text-rose-100'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Bottom Pill Tray */}
      <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-slate-950/95 via-slate-950/70 to-transparent px-3 pb-5 pt-8 sm:px-6 sm:pb-7">
        <p className="mb-2.5 text-center text-xs font-semibold text-amber-100/80">
          Eksik kelimeleri sırayla seçip köprüyü tamamla
        </p>
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-2.5 sm:gap-3">
          {round.pills.map((pill, idx) => {
            const isWrong = wrongPillId === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                disabled={pill.used || locked || paused}
                onClick={() => handlePickPill(pill)}
                className={`relative flex min-h-[48px] items-center gap-2 rounded-2xl border px-4 py-2.5 text-sm font-extrabold shadow-lg backdrop-blur-md transition sm:min-h-[54px] sm:px-5 sm:text-base ${
                  pill.used
                    ? 'scale-90 border-white/10 bg-white/5 text-white/25 opacity-35'
                    : isWrong
                      ? 'border-rose-400 bg-rose-600/50 text-rose-100 shadow-[0_0_18px_rgba(244,63,94,0.6)]'
                      : 'border-amber-300/45 bg-slate-900/85 text-white hover:-translate-y-0.5 hover:border-sky-400 hover:bg-slate-800/95 active:scale-95'
                }`}
              >
                <span className="hidden h-5 w-5 items-center justify-center rounded border border-white/20 bg-white/10 text-[11px] font-bold text-amber-200 sm:inline-flex">
                  {idx + 1}
                </span>
                <DirectionalText lang={language} isRtl={isRtl}>
                  {pill.text}
                </DirectionalText>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default SentenceBridge2DGame;
