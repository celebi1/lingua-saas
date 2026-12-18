import { useCallback, useEffect, useRef } from 'react';
import { soundEngine } from './soundEngine';
import { computeStars, shuffle, type ArcadeGameProps, type ArcadeWord } from './types';

const MAX_LIVES = 3;
const TIME_LIMIT_SEC = 90;
const TOP_SAFE = 78;
const BOTTOM_SAFE = 52;
const SIDE_SAFE = 14;

type BubbleSide = 'word' | 'meaning';

interface Bubble {
  uid: string;
  wordId: string;
  side: BubbleSide;
  text: string;
  isRtl: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  shakeTimer: number;
  spawnScale: number;
}

interface AmbientDot {
  x: number;
  y: number;
  r: number;
  vy: number;
  alpha: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
}

interface Ring {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 3): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        const rest = words.slice(i).join(' ');
        current = rest;
        break;
      }
    }
  }
  lines.push(current);

  if (lines.length > maxLines) lines.length = maxLines;
  const lastIdx = lines.length - 1;
  while (lines[lastIdx].length > 3 && ctx.measureText(lines[lastIdx]).width > maxWidth) {
    lines[lastIdx] = `${lines[lastIdx].slice(0, -2)}…`;
  }
  return lines;
}

export function BubbleRush2DGame({ words, language, paused, onHudChange, onFinish }: ArcadeGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const onHudRef = useRef(onHudChange);
  onHudRef.current = onHudChange;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const bubblesRef = useRef<Bubble[]>([]);
  const ambientRef = useRef<AmbientDot[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const ringsRef = useRef<Ring[]>([]);
  const floatsRef = useRef<FloatingText[]>([]);
  const sizeRef = useRef({ w: 800, h: 560 });

  const wavesRef = useRef<ArcadeWord[][]>([]);
  const wordByIdRef = useRef<Map<string, ArcadeWord>>(new Map());

  const stateRef = useRef({
    waveIndex: 0,
    selectedUid: null as string | null,
    lives: MAX_LIVES,
    score: 0,
    combo: 0,
    maxCombo: 0,
    correctIds: [] as string[],
    wrongMap: new Map<string, ArcadeWord>(),
    attempts: 0,
    correctCount: 0,
    elapsedSec: 0,
    finished: false,
    time: 0,
    spawningNext: false,
  });

  const spawnBurst = useCallback((x: number, y: number, color: string) => {
    ringsRef.current.push({ x, y, r: 12, maxR: 68, color, life: 0, maxLife: 0.36 });
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 190;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 2.5 + Math.random() * 4,
        color,
        life: 0,
        maxLife: 0.38 + Math.random() * 0.25,
      });
    }
  }, []);

  const spawnWave = useCallback((waveIdx: number) => {
    const waveWords = wavesRef.current[waveIdx] ?? [];
    const { w, h } = sizeRef.current;
    const minDim = Math.min(w, h - TOP_SAFE - BOTTOM_SAFE);
    const baseR = Math.max(36, Math.min(54, minDim * 0.115));

    const items: Array<{ word: ArcadeWord; side: BubbleSide }> = [];
    for (const wd of waveWords) {
      items.push({ word: wd, side: 'word' });
      items.push({ word: wd, side: 'meaning' });
    }
    const shuffled = shuffle(items);

    const created: Bubble[] = [];
    const playW = Math.max(180, w - SIDE_SAFE * 2 - baseR * 2);
    const playH = Math.max(180, h - TOP_SAFE - BOTTOM_SAFE - baseR * 2);

    shuffled.forEach((item, idx) => {
      const text = item.side === 'word' ? item.word.word : item.word.meaningTr;
      const r = text.length > 14 ? baseR + 6 : text.length > 9 ? baseR + 2 : baseR;
      let x = SIDE_SAFE + r + Math.random() * Math.max(10, playW - (r - baseR) * 2);
      let y = TOP_SAFE + r + Math.random() * Math.max(10, playH - (r - baseR) * 2);

      // Try placing without heavy overlap
      for (let attempt = 0; attempt < 25; attempt++) {
        const overlaps = created.some((b) => Math.hypot(b.x - x, b.y - y) < b.r + r + 8);
        if (!overlaps) break;
        x = SIDE_SAFE + r + Math.random() * Math.max(10, w - SIDE_SAFE * 2 - r * 2);
        y = TOP_SAFE + r + Math.random() * Math.max(10, h - TOP_SAFE - BOTTOM_SAFE - r * 2);
      }

      const angle = Math.random() * Math.PI * 2;
      const speed = 28 + Math.random() * 26;
      created.push({
        uid: `${waveIdx}-${idx}-${item.side}-${item.word.id}`,
        wordId: item.word.id,
        side: item.side,
        text,
        isRtl: item.side === 'word' && (item.word.isRtl || language === 'AR'),
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r,
        phase: Math.random() * Math.PI * 2,
        shakeTimer: 0,
        spawnScale: 0.1,
      });
    });

    bubblesRef.current = created;
    stateRef.current.selectedUid = null;
    stateRef.current.spawningNext = false;
  }, [language]);

  const finishGame = useCallback((victory: boolean) => {
    const s = stateRef.current;
    if (s.finished) return;
    s.finished = true;
    if (victory) soundEngine.victory();
    const stars = victory
      ? Math.max(1, computeStars(s.correctCount, Math.max(1, s.attempts), s.lives))
      : computeStars(s.correctCount, Math.max(1, s.attempts), 0);
    window.setTimeout(() => {
      onFinishRef.current({
        score: s.score,
        maxCombo: s.maxCombo,
        stars,
        correctWordIds: s.correctIds,
        wrongWords: Array.from(s.wrongMap.values()),
        durationSeconds: Math.max(1, Math.round(s.elapsedSec)),
        victory,
      });
    }, 550);
  }, []);

  // Build waves on mount
  useEffect(() => {
    const map = new Map<string, ArcadeWord>();
    for (const w of words) map.set(w.id, w);
    wordByIdRef.current = map;

    const pool = shuffle(words);
    const waves: ArcadeWord[][] = [];
    if (pool.length <= 5) {
      if (pool.length > 0) waves.push(pool);
    } else {
      waves.push(pool.slice(0, 5));
      waves.push(pool.slice(5, 10));
    }
    wavesRef.current = waves;

    onHudRef.current({
      lives: MAX_LIVES,
      maxLives: MAX_LIVES,
      score: 0,
      combo: 0,
      maxCombo: 0,
      elapsedSec: 0,
      progressLabel: `Dalga 1/${Math.max(1, waves.length)} · ${TIME_LIMIT_SEC}s`,
    });

    if (waves.length > 0) {
      // Wait one tick so ResizeObserver has real dimensions
      window.requestAnimationFrame(() => spawnWave(0));
    }
  }, [spawnWave, words]);

  // Pointer interaction (works for mouse & touch)
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = stateRef.current;
    if (pausedRef.current || s.finished || s.spawningNext) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    // Hit test from topmost bubble
    const list = bubblesRef.current;
    let hit: Bubble | null = null;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      if (Math.hypot(px - b.x, py - b.y) <= b.r + 4) {
        hit = b;
        break;
      }
    }
    if (!hit) return;

    if (!s.selectedUid) {
      s.selectedUid = hit.uid;
      soundEngine.pop();
      return;
    }

    if (s.selectedUid === hit.uid) {
      s.selectedUid = null;
      return;
    }

    const first = list.find((b) => b.uid === s.selectedUid);
    if (!first) {
      s.selectedUid = hit.uid;
      return;
    }

    // Same side -> switch selection smoothly
    if (first.side === hit.side) {
      s.selectedUid = hit.uid;
      soundEngine.pop();
      return;
    }

    s.selectedUid = null;
    s.attempts += 1;

    if (first.wordId === hit.wordId) {
      // Match!
      s.correctCount += 1;
      if (!s.correctIds.includes(first.wordId)) s.correctIds.push(first.wordId);
      s.combo += 1;
      if (s.combo > s.maxCombo) s.maxCombo = s.combo;
      const mult = Math.min(4, s.combo);
      const pts = 100 * mult;
      s.score += pts;

      if (s.combo >= 2) soundEngine.combo(s.combo);
      else soundEngine.correct();

      spawnBurst(first.x, first.y, first.side === 'word' ? '#a78bfa' : '#2dd4bf');
      spawnBurst(hit.x, hit.y, hit.side === 'word' ? '#a78bfa' : '#2dd4bf');
      floatsRef.current.push({
        x: (first.x + hit.x) / 2,
        y: (first.y + hit.y) / 2,
        vy: -55,
        text: mult > 1 ? `+${pts} x${mult}` : `+${pts}`,
        color: mult > 1 ? '#fde047' : '#6ee7b7',
        life: 0,
        maxLife: 0.95,
      });

      bubblesRef.current = list.filter((b) => b.uid !== first.uid && b.uid !== hit.uid);

      onHudRef.current({
        score: s.score,
        combo: s.combo,
        maxCombo: s.maxCombo,
      });

      if (bubblesRef.current.length === 0) {
        if (s.waveIndex + 1 < wavesRef.current.length) {
          s.spawningNext = true;
          s.waveIndex += 1;
          const remaining = Math.max(0, Math.ceil(TIME_LIMIT_SEC - s.elapsedSec));
          onHudRef.current({
            progressLabel: `Dalga ${s.waveIndex + 1}/${wavesRef.current.length} · ${remaining}s`,
          });
          window.setTimeout(() => spawnWave(s.waveIndex), 480);
        } else {
          finishGame(true);
        }
      }
    } else {
      // Mismatch
      first.shakeTimer = 0.42;
      hit.shakeTimer = 0.42;
      s.combo = 0;
      s.lives = Math.max(0, s.lives - 1);
      const wordItem = wordByIdRef.current.get(first.side === 'word' ? first.wordId : hit.wordId);
      if (wordItem) s.wrongMap.set(wordItem.id, wordItem);
      soundEngine.wrong();

      floatsRef.current.push({
        x: (first.x + hit.x) / 2,
        y: (first.y + hit.y) / 2,
        vy: -42,
        text: '-1 ♥',
        color: '#fb7185',
        life: 0,
        maxLife: 0.85,
      });

      onHudRef.current({
        combo: 0,
        lives: s.lives,
      });

      if (s.lives <= 0) {
        finishGame(false);
      }
    }
  }, [finishGame, spawnBurst, spawnWave]);

  // 60 FPS Canvas loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const rect = stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(320, rect.width);
      const h = Math.max(320, rect.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sizeRef.current = { w, h };

      if (ambientRef.current.length === 0) {
        ambientRef.current = Array.from({ length: 28 }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 2 + Math.random() * 5,
          vy: 10 + Math.random() * 20,
          alpha: 0.08 + Math.random() * 0.14,
        }));
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stage);

    let rafId = 0;
    let lastTs = performance.now();
    let lastReportedSec = -1;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const s = stateRef.current;
      const { w, h } = sizeRef.current;

      if (!pausedRef.current) {
        s.time += dt;
        if (!s.finished) {
          s.elapsedSec += dt;
          const sec = Math.floor(s.elapsedSec);
          if (sec !== lastReportedSec) {
            lastReportedSec = sec;
            const remaining = Math.max(0, TIME_LIMIT_SEC - sec);
            onHudRef.current({
              elapsedSec: sec,
              progressLabel: `Dalga ${Math.min(s.waveIndex + 1, Math.max(1, wavesRef.current.length))}/${Math.max(1, wavesRef.current.length)} · ${remaining}s`,
            });
            if (remaining <= 0) {
              finishGame(false);
            }
          }
        }

        // Ambient rising dots
        for (const a of ambientRef.current) {
          a.y -= a.vy * dt;
          if (a.y < -12) {
            a.y = h + 12;
            a.x = Math.random() * w;
          }
        }

        // Bubble physics
        const list = bubblesRef.current;
        for (const b of list) {
          b.spawnScale = Math.min(1, b.spawnScale + dt * 4.2);
          b.shakeTimer = Math.max(0, b.shakeTimer - dt);
          b.x += (b.vx + Math.sin(s.time * 1.6 + b.phase) * 8) * dt;
          b.y += (b.vy + Math.cos(s.time * 1.4 + b.phase) * 8) * dt;

          // Wall bounce
          if (b.x - b.r < SIDE_SAFE) {
            b.x = SIDE_SAFE + b.r;
            b.vx = Math.abs(b.vx);
          } else if (b.x + b.r > w - SIDE_SAFE) {
            b.x = w - SIDE_SAFE - b.r;
            b.vx = -Math.abs(b.vx);
          }
          if (b.y - b.r < TOP_SAFE) {
            b.y = TOP_SAFE + b.r;
            b.vy = Math.abs(b.vy);
          } else if (b.y + b.r > h - BOTTOM_SAFE) {
            b.y = h - BOTTOM_SAFE - b.r;
            b.vy = -Math.abs(b.vy);
          }
        }

        // Gentle bubble-bubble collision
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            const a = list[i];
            const b = list[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            const minDist = a.r + b.r + 6;
            if (dist > 0.001 && dist < minDist) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = (minDist - dist) * 0.5;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;

              const dvx = b.vx - a.vx;
              const dvy = b.vy - a.vy;
              const rel = dvx * nx + dvy * ny;
              if (rel < 0) {
                const impulse = -rel * 0.85;
                a.vx -= impulse * nx;
                a.vy -= impulse * ny;
                b.vx += impulse * nx;
                b.vy += impulse * ny;
              }
            }
          }
        }

        // Particles & rings & floats
        for (let i = particlesRef.current.length - 1; i >= 0; i--) {
          const p = particlesRef.current[i];
          p.life += dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= 0.96;
          p.vy *= 0.96;
          if (p.life >= p.maxLife) particlesRef.current.splice(i, 1);
        }
        for (let i = ringsRef.current.length - 1; i >= 0; i--) {
          const r = ringsRef.current[i];
          r.life += dt;
          r.r = 12 + (r.maxR - 12) * (r.life / r.maxLife);
          if (r.life >= r.maxLife) ringsRef.current.splice(i, 1);
        }
        for (let i = floatsRef.current.length - 1; i >= 0; i--) {
          const ft = floatsRef.current[i];
          ft.life += dt;
          ft.y += ft.vy * dt;
          if (ft.life >= ft.maxLife) floatsRef.current.splice(i, 1);
        }
      }

      // Background vibrant underwater/sky gradient
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0c2444');
      bg.addColorStop(0.5, '#0e4166');
      bg.addColorStop(1, '#082032');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Soft light shafts
      ctx.save();
      ctx.globalAlpha = 0.06;
      ctx.fillStyle = '#bae6fd';
      for (let i = 0; i < 3; i++) {
        const sx = w * (0.2 + i * 0.3) + Math.sin(s.time * 0.4 + i) * 24;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx + 70, 0);
        ctx.lineTo(sx - 90, h);
        ctx.lineTo(sx - 180, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Ambient dots
      for (const a of ambientRef.current) {
        ctx.fillStyle = `rgba(186, 230, 253, ${a.alpha})`;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Expanding rings
      for (const r of ringsRef.current) {
        const alpha = 1 - r.life / r.maxLife;
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = Math.max(0, alpha * 0.85);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Bubbles
      for (const b of bubblesRef.current) {
        const isSelected = s.selectedUid === b.uid;
        const isShaking = b.shakeTimer > 0;
        const shakeX = isShaking ? Math.sin(b.shakeTimer * 65) * 6 : 0;

        ctx.save();
        ctx.translate(b.x + shakeX, b.y);
        const scale = b.spawnScale * (isSelected ? 1.07 : 1);
        ctx.scale(scale, scale);

        // Selection glow ring
        if (isSelected) {
          ctx.shadowColor = '#fde047';
          ctx.shadowBlur = 22;
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, b.r + 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        // Glossy body radial gradient
        const grad = ctx.createRadialGradient(-b.r * 0.3, -b.r * 0.3, b.r * 0.1, 0, 0, b.r);
        if (isShaking) {
          grad.addColorStop(0, 'rgba(254, 202, 202, 0.95)');
          grad.addColorStop(0.55, 'rgba(244, 63, 94, 0.85)');
          grad.addColorStop(1, 'rgba(136, 19, 55, 0.95)');
        } else if (b.side === 'word') {
          grad.addColorStop(0, 'rgba(196, 181, 253, 0.92)');
          grad.addColorStop(0.55, 'rgba(99, 102, 241, 0.82)');
          grad.addColorStop(1, 'rgba(67, 56, 202, 0.94)');
        } else {
          grad.addColorStop(0, 'rgba(153, 246, 228, 0.92)');
          grad.addColorStop(0.55, 'rgba(13, 148, 136, 0.82)');
          grad.addColorStop(1, 'rgba(15, 118, 110, 0.94)');
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, b.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = isShaking
          ? 'rgba(254, 205, 211, 0.95)'
          : b.side === 'word'
            ? 'rgba(221, 214, 254, 0.7)'
            : 'rgba(165, 243, 252, 0.7)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Specular highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
        ctx.beginPath();
        ctx.ellipse(-b.r * 0.32, -b.r * 0.34, b.r * 0.24, b.r * 0.13, -0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.beginPath();
        ctx.arc(-b.r * 0.46, -b.r * 0.16, b.r * 0.06, 0, Math.PI * 2);
        ctx.fill();

        // Text
        const fontSize = b.r >= 50 ? 14 : b.r >= 42 ? 12.5 : 11.5;
        ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = b.isRtl ? 'rtl' : 'ltr';
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 4;

        const lines = wrapText(ctx, b.text, b.r * 1.56, 3);
        const lineH = fontSize * 1.22;
        const startY = -((lines.length - 1) * lineH) / 2;
        lines.forEach((line, idx) => {
          ctx.fillText(line, 0, startY + idx * lineH);
        });
        ctx.direction = 'ltr';
        ctx.shadowBlur = 0;

        ctx.restore();
      }

      // Particles
      for (const p of particlesRef.current) {
        const alpha = 1 - p.life / p.maxLife;
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * alpha, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Floating texts
      for (const ft of floatsRef.current) {
        const alpha = 1 - ft.life / ft.maxLife;
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = '800 20px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(0,0,0,0.65)';
        ctx.lineWidth = 4;
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      ctx.globalAlpha = 1;

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [finishGame]);

  return (
    <div ref={stageRef} className="relative h-full w-full overflow-hidden bg-[#082032] select-none">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        className="block h-full w-full cursor-pointer touch-none"
      />
      <div className="pointer-events-none absolute right-0 bottom-3 left-0 flex justify-center px-3">
        <div className="flex items-center gap-3 rounded-full border border-white/15 bg-slate-950/60 px-4 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-md">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-400" /> Kelime
          </span>
          <span className="text-slate-500">↔</span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-teal-400" /> Türkçe Anlam
          </span>
        </div>
      </div>
    </div>
  );
}
