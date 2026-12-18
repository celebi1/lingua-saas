import { useCallback, useEffect, useRef, useState } from 'react';
import { DirectionalText } from '../components/DirectionalText';
import { soundEngine } from './soundEngine';
import { computeStars, pickOptions, shuffle, type ArcadeGameProps, type ArcadeWord } from './types';

const MAX_BOSS_HP = 100;
const MAX_LIVES = 3;
const FAST_WINDOW_SEC = 4;

interface Ember {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
  phase: number;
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

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

interface Projectile {
  from: 'hero' | 'boss';
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  t: number;
  duration: number;
  color: string;
  onImpact: () => void;
}

function drawRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function BossBattle2DGame({ words, language, paused, onHudChange, onFinish }: ArcadeGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const onHudRef = useRef(onHudChange);
  onHudRef.current = onHudChange;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const [bossHp, setBossHp] = useState(MAX_BOSS_HP);
  const [currentWord, setCurrentWord] = useState<ArcadeWord | null>(null);
  const [options, setOptions] = useState<ArcadeWord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [fastPct, setFastPct] = useState(100);

  const deckRef = useRef<ArcadeWord[]>([]);
  const deckIdxRef = useRef(0);
  const questionStartRef = useRef(performance.now());
  const pausedAccumRef = useRef(0);
  const pauseStartedAtRef = useRef<number | null>(null);

  const stateRef = useRef({
    bossHp: MAX_BOSS_HP,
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
    shakeTime: 0,
    shakeAmp: 0,
    heroLunge: 0,
    heroHitFlash: 0,
    bossLunge: 0,
    bossRecoil: 0,
    bossHitFlash: 0,
    bossDefeated: false,
    heroDefeated: false,
    time: 0,
  });

  const embersRef = useRef<Ember[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const floatsRef = useRef<FloatingText[]>([]);
  const projectilesRef = useRef<Projectile[]>([]);
  const sizeRef = useRef({ w: 800, h: 420 });

  const nextQuestion = useCallback(() => {
    if (words.length === 0) return;
    if (deckRef.current.length === 0 || deckIdxRef.current >= deckRef.current.length) {
      deckRef.current = shuffle(words);
      deckIdxRef.current = 0;
    }
    const target = deckRef.current[deckIdxRef.current++];
    setCurrentWord(target);
    setOptions(pickOptions(words, target, Math.min(4, words.length)));
    setSelectedId(null);
    setLocked(false);
    setFastPct(100);
    questionStartRef.current = performance.now();
    pausedAccumRef.current = 0;
  }, [words]);

  useEffect(() => {
    onHudRef.current({
      lives: MAX_LIVES,
      maxLives: MAX_LIVES,
      score: 0,
      combo: 0,
      maxCombo: 0,
      elapsedSec: 0,
      progressLabel: `Boss ${MAX_BOSS_HP}/${MAX_BOSS_HP} HP`,
    });
    nextQuestion();
  }, [nextQuestion]);

  useEffect(() => {
    if (paused) {
      pauseStartedAtRef.current = performance.now();
    } else if (pauseStartedAtRef.current !== null) {
      pausedAccumRef.current += performance.now() - pauseStartedAtRef.current;
      pauseStartedAtRef.current = null;
    }
  }, [paused]);

  const spawnBurst = useCallback((x: number, y: number, color: string, count = 24) => {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 230;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        r: 2.5 + Math.random() * 4.5,
        color,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.35,
      });
    }
  }, []);

  const spawnFloat = useCallback((x: number, y: number, text: string, color: string, scale = 1) => {
    floatsRef.current.push({
      x,
      y,
      vy: -62,
      text,
      color,
      scale,
      life: 0,
      maxLife: 1.05,
    });
  }, []);

  const triggerFinish = useCallback((victory: boolean) => {
    const s = stateRef.current;
    if (s.finished) return;
    s.finished = true;
    const stars = victory ? Math.max(1, computeStars(s.correctCount, s.attempts, s.lives)) : computeStars(s.correctCount, s.attempts, 0);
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
    }, victory ? 750 : 600);
  }, []);

  const handleAnswer = useCallback((chosen: ArcadeWord) => {
    const s = stateRef.current;
    if (pausedRef.current || locked || s.finished || !currentWord) return;
    setLocked(true);
    setSelectedId(chosen.id);
    s.attempts += 1;

    const { w, h } = sizeRef.current;
    const groundY = h * 0.74;
    const heroX = w * 0.22;
    const heroY = groundY - 46;
    const bossX = w * 0.78;
    const bossY = groundY - 62;

    const isCorrect = chosen.id === currentWord.id || chosen.meaningTr === currentWord.meaningTr;
    const qElapsed = (performance.now() - questionStartRef.current - pausedAccumRef.current) / 1000;

    if (isCorrect) {
      s.correctCount += 1;
      if (!s.correctIds.includes(currentWord.id)) s.correctIds.push(currentWord.id);
      s.combo += 1;
      if (s.combo > s.maxCombo) s.maxCombo = s.combo;

      const isFast = qElapsed < FAST_WINDOW_SEC;
      const baseDmg = 10 + (isFast ? 5 : 0);
      const mult = s.combo >= 4 ? 3 : s.combo >= 2 ? 2 : 1;
      const dmg = baseDmg * mult;
      s.score += dmg * 10;

      s.heroLunge = 1;
      if (s.combo >= 2) soundEngine.combo(s.combo);
      else soundEngine.correct();

      onHudRef.current({
        score: s.score,
        combo: s.combo,
        maxCombo: s.maxCombo,
      });

      projectilesRef.current.push({
        from: 'hero',
        startX: heroX + 26,
        startY: heroY - 6,
        endX: bossX - 24,
        endY: bossY,
        t: 0,
        duration: 0.34,
        color: '#fb923c',
        onImpact: () => {
          s.bossHp = Math.max(0, s.bossHp - dmg);
          setBossHp(s.bossHp);
          s.bossRecoil = 1;
          s.bossHitFlash = 1;
          s.shakeTime = 0.22;
          s.shakeAmp = mult >= 3 ? 11 : mult === 2 ? 8 : 5;
          soundEngine.explosion();
          spawnBurst(bossX - 10, bossY, '#fb923c', 20);
          spawnBurst(bossX - 10, bossY, '#fde047', 12);
          const label = `-${dmg}!${mult > 1 ? ` x${mult}` : ''}${isFast ? ' ⚡' : ''}`;
          spawnFloat(bossX, bossY - 56, label, mult > 1 ? '#fde047' : '#fdba74', mult > 1 ? 1.25 : 1.05);
          onHudRef.current({
            progressLabel: `Boss ${s.bossHp}/${MAX_BOSS_HP} HP`,
          });

          if (s.bossHp <= 0) {
            s.bossDefeated = true;
            soundEngine.victory();
            spawnBurst(bossX, bossY, '#f97316', 36);
            spawnBurst(bossX, bossY, '#fef08a', 26);
            spawnFloat(bossX, bossY - 82, 'ZAFER!', '#4ade80', 1.5);
            triggerFinish(true);
          } else {
            window.setTimeout(() => nextQuestion(), 420);
          }
        },
      });
    } else {
      s.combo = 0;
      s.wrongMap.set(currentWord.id, currentWord);
      s.bossLunge = 1;
      soundEngine.wrong();

      onHudRef.current({ combo: 0 });

      projectilesRef.current.push({
        from: 'boss',
        startX: bossX - 28,
        startY: bossY - 8,
        endX: heroX + 20,
        endY: heroY,
        t: 0,
        duration: 0.36,
        color: '#c084fc',
        onImpact: () => {
          s.lives = Math.max(0, s.lives - 1);
          s.heroHitFlash = 1;
          s.shakeTime = 0.28;
          s.shakeAmp = 10;
          soundEngine.hit();
          spawnBurst(heroX + 8, heroY, '#c084fc', 22);
          spawnBurst(heroX + 8, heroY, '#f43f5e', 14);
          spawnFloat(heroX, heroY - 52, '-1 ♥', '#fb7185', 1.25);
          onHudRef.current({ lives: s.lives });

          if (s.lives <= 0) {
            s.heroDefeated = true;
            spawnFloat(heroX, heroY - 80, 'YENİLDİN', '#f43f5e', 1.4);
            triggerFinish(false);
          } else {
            window.setTimeout(() => nextQuestion(), 580);
          }
        },
      });
    }
  }, [currentWord, locked, nextQuestion, spawnBurst, spawnFloat, triggerFinish]);

  // Keyboard shortcuts 1-4
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (pausedRef.current || locked || stateRef.current.finished) return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < options.length) {
        e.preventDefault();
        handleAnswer(options[idx]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleAnswer, locked, options]);

  // Fast-answer bonus bar updater
  useEffect(() => {
    const id = window.setInterval(() => {
      if (pausedRef.current || locked || stateRef.current.finished) return;
      const qElapsed = (performance.now() - questionStartRef.current - pausedAccumRef.current) / 1000;
      setFastPct(Math.max(0, Math.min(100, ((FAST_WINDOW_SEC - qElapsed) / FAST_WINDOW_SEC) * 100)));
    }, 60);
    return () => window.clearInterval(id);
  }, [locked]);

  // Main 60 FPS Canvas loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const initEmbers = (w: number, h: number) => {
      embersRef.current = Array.from({ length: 34 }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1 + Math.random() * 2.2,
        vy: 14 + Math.random() * 28,
        vx: (Math.random() - 0.5) * 16,
        alpha: 0.25 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
      }));
    };

    const resize = () => {
      const rect = stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(320, rect.width);
      const h = Math.max(220, rect.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sizeRef.current = { w, h };
      if (embersRef.current.length === 0) initEmbers(w, h);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stage);

    let rafId = 0;
    let lastTs = performance.now();
    let lastReportedSec = 0;

    const drawHero = (x: number, y: number, t: number, flash: number, defeated: boolean) => {
      ctx.save();
      ctx.translate(x, y);
      if (defeated) {
        ctx.globalAlpha = 0.35;
        ctx.rotate(-0.4);
      }

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 44, 30, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      // Aura
      const aura = ctx.createRadialGradient(0, 0, 10, 0, 0, 56);
      aura.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
      aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
      ctx.fill();

      // Cape
      const sway = Math.sin(t * 4) * 5;
      ctx.fillStyle = flash > 0.2 ? '#ef4444' : '#2563eb';
      ctx.beginPath();
      ctx.moveTo(-10, -14);
      ctx.lineTo(-34 - sway, 34);
      ctx.lineTo(-4, 28);
      ctx.closePath();
      ctx.fill();

      // Body armor
      ctx.fillStyle = flash > 0.2 ? '#fca5a5' : '#e2e8f0';
      drawRoundRect(ctx, -15, -14, 30, 42, 10);
      ctx.fill();
      ctx.fillStyle = '#0ea5e9';
      drawRoundRect(ctx, -8, -4, 16, 20, 5);
      ctx.fill();

      // Helmet / Head
      ctx.fillStyle = flash > 0.2 ? '#fecaca' : '#cbd5e1';
      ctx.beginPath();
      ctx.arc(0, -28, 17, 0, Math.PI * 2);
      ctx.fill();
      // Visor glow
      ctx.fillStyle = '#38bdf8';
      drawRoundRect(ctx, -4, -33, 16, 7, 3);
      ctx.fill();
      // Helmet crest
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(-6, -44);
      ctx.lineTo(4, -56);
      ctx.lineTo(10, -42);
      ctx.closePath();
      ctx.fill();

      // Glowing Shield
      ctx.save();
      ctx.translate(22, 6);
      ctx.fillStyle = 'rgba(14, 165, 233, 0.35)';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.quadraticCurveTo(18, -14, 14, 10);
      ctx.quadraticCurveTo(0, 24, -10, 14);
      ctx.quadraticCurveTo(-14, -8, 0, -22);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Staff / Sword tip
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-18, 12);
      ctx.lineTo(-28, -32);
      ctx.stroke();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(-28, -36, 7 + Math.sin(t * 7) * 1.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const drawBoss = (x: number, y: number, t: number, flash: number, hp: number, defeated: boolean) => {
      ctx.save();
      ctx.translate(x, y);
      if (defeated) {
        ctx.globalAlpha = 0.2;
        ctx.translate(0, 22);
        ctx.rotate(0.28);
      }

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath();
      ctx.ellipse(0, 62, 54, 13, 0, 0, Math.PI * 2);
      ctx.fill();

      // Dark Aura
      const aura = ctx.createRadialGradient(0, 0, 16, 0, 0, 88);
      aura.addColorStop(0, 'rgba(168, 85, 247, 0.32)');
      aura.addColorStop(0.6, 'rgba(225, 29, 72, 0.14)');
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 88, 0, Math.PI * 2);
      ctx.fill();

      // Wings
      const flap = Math.sin(t * 5) * 10;
      ctx.fillStyle = flash > 0.2 ? '#f87171' : '#3b0764';
      ctx.beginPath();
      ctx.moveTo(-26, -12);
      ctx.lineTo(-82, -48 + flap);
      ctx.lineTo(-68, 6 + flap * 0.5);
      ctx.lineTo(-30, 14);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(26, -12);
      ctx.lineTo(82, -48 + flap);
      ctx.lineTo(68, 6 + flap * 0.5);
      ctx.lineTo(30, 14);
      ctx.closePath();
      ctx.fill();

      // Horns
      ctx.fillStyle = flash > 0.2 ? '#fecaca' : '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(-24, -36);
      ctx.quadraticCurveTo(-48, -68, -28, -78);
      ctx.quadraticCurveTo(-22, -56, -10, -44);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(24, -36);
      ctx.quadraticCurveTo(48, -68, 28, -78);
      ctx.quadraticCurveTo(22, -56, 10, -44);
      ctx.closePath();
      ctx.fill();

      // Torso / Head
      const bodyGrad = ctx.createLinearGradient(0, -48, 0, 48);
      bodyGrad.addColorStop(0, flash > 0.2 ? '#fca5a5' : '#6b21a8');
      bodyGrad.addColorStop(1, flash > 0.2 ? '#ef4444' : '#1e1b4b');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 40, 48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Glowing Eyes
      ctx.fillStyle = '#fde047';
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(-20, -14);
      ctx.lineTo(-4, -8);
      ctx.lineTo(-16, -2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(20, -14);
      ctx.lineTo(4, -8);
      ctx.lineTo(16, -2);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;

      // Mouth / Fangs
      ctx.fillStyle = '#09090b';
      drawRoundRect(ctx, -18, 12, 36, 12, 6);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(-12, 12); ctx.lineTo(-8, 20); ctx.lineTo(-4, 12);
      ctx.moveTo(4, 12); ctx.lineTo(8, 20); ctx.lineTo(12, 12);
      ctx.fill();

      ctx.restore();

      // Boss HP bar above head
      const barW = 136;
      const barH = 12;
      const bx = x - barW / 2;
      const by = y - 102;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      drawRoundRect(ctx, bx - 2, by - 2, barW + 4, barH + 4, 7);
      ctx.fill();
      const pct = Math.max(0, hp / MAX_BOSS_HP);
      if (pct > 0) {
        const hpGrad = ctx.createLinearGradient(bx, by, bx + barW, by);
        hpGrad.addColorStop(0, '#f43f5e');
        hpGrad.addColorStop(1, '#fb923c');
        ctx.fillStyle = hpGrad;
        drawRoundRect(ctx, bx, by, barW * pct, barH, 5);
        ctx.fill();
      }
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`BOSS ${hp}/${MAX_BOSS_HP} HP`, x, by + barH / 2 + 0.5);
    };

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
            onHudRef.current({ elapsedSec: sec });
          }
        }

        s.shakeTime = Math.max(0, s.shakeTime - dt);
        s.heroLunge = Math.max(0, s.heroLunge - dt * 3.8);
        s.heroHitFlash = Math.max(0, s.heroHitFlash - dt * 3.2);
        s.bossLunge = Math.max(0, s.bossLunge - dt * 3.6);
        s.bossRecoil = Math.max(0, s.bossRecoil - dt * 4);
        s.bossHitFlash = Math.max(0, s.bossHitFlash - dt * 3.2);

        // Update embers
        for (const e of embersRef.current) {
          e.y -= e.vy * dt;
          e.x += (e.vx + Math.sin(s.time * 2 + e.phase) * 10) * dt;
          if (e.y < -10) {
            e.y = h + 10;
            e.x = Math.random() * w;
          }
        }

        // Update projectiles
        for (let i = projectilesRef.current.length - 1; i >= 0; i--) {
          const p = projectilesRef.current[i];
          p.t += dt / p.duration;
          const prog = Math.min(1, p.t);
          const arc = Math.sin(prog * Math.PI) * -58;
          const px = p.startX + (p.endX - p.startX) * prog;
          const py = p.startY + (p.endY - p.startY) * prog + arc;
          particlesRef.current.push({
            x: px + (Math.random() - 0.5) * 8,
            y: py + (Math.random() - 0.5) * 8,
            vx: (Math.random() - 0.5) * 30,
            vy: (Math.random() - 0.5) * 30,
            r: 2.5 + Math.random() * 3.5,
            color: p.color,
            life: 0,
            maxLife: 0.24,
          });
          if (p.t >= 1) {
            projectilesRef.current.splice(i, 1);
            p.onImpact();
          }
        }

        // Update particles
        for (let i = particlesRef.current.length - 1; i >= 0; i--) {
          const pt = particlesRef.current[i];
          pt.life += dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 260 * dt;
          if (pt.life >= pt.maxLife) particlesRef.current.splice(i, 1);
        }

        // Update floating text
        for (let i = floatsRef.current.length - 1; i >= 0; i--) {
          const ft = floatsRef.current[i];
          ft.life += dt;
          ft.y += ft.vy * dt;
          ft.vy *= 0.96;
          if (ft.life >= ft.maxLife) floatsRef.current.splice(i, 1);
        }
      }

      // Draw
      ctx.save();
      if (s.shakeTime > 0) {
        const sx = (Math.random() - 0.5) * 2 * s.shakeAmp;
        const sy = (Math.random() - 0.5) * 2 * s.shakeAmp;
        ctx.translate(sx, sy);
      }

      // Background gradient
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#090919');
      bg.addColorStop(0.55, '#1e1035');
      bg.addColorStop(0.82, '#3b1228');
      bg.addColorStop(1, '#18101c');
      ctx.fillStyle = bg;
      ctx.fillRect(-20, -20, w + 40, h + 40);

      // Arena moon / volcanic glow
      const glow = ctx.createRadialGradient(w * 0.5, h * 0.52, 10, w * 0.5, h * 0.52, Math.max(w, h) * 0.42);
      glow.addColorStop(0, 'rgba(249, 115, 22, 0.16)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      // Embers
      for (const e of embersRef.current) {
        ctx.fillStyle = `rgba(251, 146, 60, ${e.alpha})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Stone floor
      const groundY = h * 0.74;
      const floorGrad = ctx.createLinearGradient(0, groundY, 0, h);
      floorGrad.addColorStop(0, '#272038');
      floorGrad.addColorStop(1, '#0f0c18');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(-20, groundY, w + 40, h - groundY + 20);

      ctx.strokeStyle = 'rgba(244, 114, 182, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(w, groundY);
      ctx.stroke();

      // Subtle floor stone lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 10; i++) {
        const lx = (w / 10) * i;
        ctx.beginPath();
        ctx.moveTo(lx, groundY);
        ctx.lineTo(lx + (lx - w / 2) * 0.35, h);
        ctx.stroke();
      }

      // Characters
      const heroX = w * 0.22 + Math.sin(s.heroLunge * Math.PI) * 38;
      const heroY = groundY - 46 + Math.sin(s.time * 3.2) * 4;
      const bossX = w * 0.78 - Math.sin(s.bossLunge * Math.PI) * 40 + Math.sin(s.bossRecoil * Math.PI) * 26;
      const bossY = groundY - 62 + Math.sin(s.time * 2.5 + 1) * 9;

      drawHero(heroX, heroY, s.time, s.heroHitFlash, s.heroDefeated);
      drawBoss(bossX, bossY, s.time, s.bossHitFlash, s.bossHp, s.bossDefeated);

      // Projectiles
      for (const p of projectilesRef.current) {
        const prog = Math.min(1, p.t);
        const arc = Math.sin(prog * Math.PI) * -58;
        const px = p.startX + (p.endX - p.startX) * prog;
        const py = p.startY + (p.endY - p.startY) * prog + arc;
        ctx.save();
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 18;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, Math.PI * 2);
        ctx.globalAlpha = 0.65;
        ctx.fill();
        ctx.restore();
      }

      // Particles
      for (const pt of particlesRef.current) {
        const alpha = 1 - pt.life / pt.maxLife;
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r * alpha, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Floating texts
      for (const ft of floatsRef.current) {
        const alpha = 1 - ft.life / ft.maxLife;
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = `900 ${Math.round(22 * ft.scale)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.lineWidth = 4;
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="flex h-full w-full flex-col bg-[#090919] select-none">
      {/* Battle Canvas Stage */}
      <div ref={stageRef} className="relative min-h-0 flex-1 pt-14">
        <canvas ref={canvasRef} className="block h-full w-full" />
        {/* Compact boss status pill for mobile clarity */}
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-black/45 px-3 py-1 text-[11px] font-semibold text-amber-200 backdrop-blur-sm">
          {bossHp > 0 ? `Ünite Bossu · ${bossHp} HP` : 'Boss Yenildi!'}
        </div>
      </div>

      {/* Bottom Question Overlay */}
      <div className="border-t border-white/10 bg-slate-950/95 px-4 pt-3 pb-4 backdrop-blur-md sm:px-6">
        <div className="mx-auto max-w-2xl space-y-3">
          {/* Fast-answer bonus bar */}
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full transition-[width] duration-75 ${fastPct > 40 ? 'bg-amber-400' : 'bg-rose-500'}`}
                style={{ width: `${fastPct}%` }}
              />
            </div>
            <span className="text-[11px] font-semibold text-amber-300">
              {fastPct > 0 ? '⚡ Hızlı Bonus +5' : 'Normal Hasar'}
            </span>
          </div>

          {currentWord && (
            <>
              <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-indigo-400/25 bg-indigo-950/40 px-4 py-3 text-center">
                <DirectionalText
                  lang={language}
                  isRtl={currentWord.isRtl}
                  className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
                >
                  {currentWord.word}
                </DirectionalText>
                {currentWord.grammarTag && (
                  <span className="rounded-full bg-indigo-500/25 px-2.5 py-0.5 text-xs font-semibold text-indigo-200">
                    {currentWord.grammarTag}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {options.map((opt, idx) => {
                  const isCorrect = opt.id === currentWord.id || opt.meaningTr === currentWord.meaningTr;
                  const isSelected = selectedId === opt.id;
                  let cls = 'border-white/15 bg-white/5 text-slate-100 hover:border-amber-400/60 hover:bg-white/10';
                  if (locked) {
                    if (isCorrect) cls = 'border-emerald-400 bg-emerald-500/25 text-emerald-100';
                    else if (isSelected) cls = 'border-rose-400 bg-rose-500/25 text-rose-100';
                    else cls = 'border-white/10 bg-white/5 text-slate-400 opacity-60';
                  }
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={locked || paused}
                      onClick={() => handleAnswer(opt)}
                      className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm font-semibold transition active:scale-[0.99] sm:text-base ${cls}`}
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/10 text-xs font-bold text-slate-200">
                        {idx + 1}
                      </span>
                      <span className="line-clamp-2">{opt.meaningTr}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
