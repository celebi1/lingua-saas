import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import * as THREE from 'three';
import { DirectionalText } from '../components/DirectionalText';
import { Fallback2DQuiz } from './Fallback2DQuiz';
import { soundEngine } from './soundEngine';
import {
  computeStars,
  pickOptions,
  shuffle,
  speedMultiplier,
  type ArcadeGameProps,
  type ArcadeWord,
} from './types';
import { isWebGLAvailable } from './webglCheck';

const LANE_X = [-2.6, 0, 2.6] as const;
const LANE_ACCENTS = ['#22d3ee', '#a78bfa', '#f472b6'] as const;
const GATE_SPAWN_Z = -54;
const GATE_HIT_Z = -0.45;
const BASE_SPEED = 11;
const MAX_SPEED = 22;
const MAX_LIVES = 3;
const RESPAWN_DELAY = 0.48;
const PARTICLE_COUNT = 32;
const GRID_BAR_COUNT = 26;
const GRID_SPACING = 4;
const GRID_START_Z = 10;
const RAIL_POST_COUNT = 16;
const RAIL_POST_SPACING = 6.5;

interface Particle {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface GateLane {
  pillarMat: THREE.MeshStandardMaterial;
  panelMat: THREE.MeshBasicMaterial;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  texture: THREE.CanvasTexture;
  labelMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  group: THREE.Group;
}

interface FeedbackToast {
  id: number;
  text: string;
  ok: boolean;
}

interface LiveState {
  queue: ArcadeWord[];
  waveIdx: number;
  options: (ArcadeWord | null)[];
  targetLane: number;
  gateZ: number;
  gateActive: boolean;
  respawnTimer: number;
  lives: number;
  score: number;
  combo: number;
  maxCombo: number;
  correctIds: string[];
  wrongWords: ArcadeWord[];
  elapsed: number;
  lastReportedSec: number;
  shakeTimer: number;
  shakeIntensity: number;
  finished: boolean;
  touchStartX: number | null;
}

function buildWaveQueue(words: ArcadeWord[]): ArcadeWord[] {
  if (words.length === 0) return [];
  const total = Math.max(10, Math.min(15, words.length));
  const queue: ArcadeWord[] = [];
  while (queue.length < total) {
    queue.push(...shuffle(words));
  }
  return queue.slice(0, total);
}

function drawGateLabel(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D | null,
  text: string,
  accent: string,
  texture: THREE.CanvasTexture,
): void {
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Rounded dark neon card
  const pad = 12;
  const r = 28;
  ctx.beginPath();
  ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, r);
  ctx.fillStyle = 'rgba(11, 6, 28, 0.92)';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = accent;
  ctx.stroke();

  // Inner subtle highlight
  ctx.beginPath();
  ctx.roundRect(pad + 6, pad + 6, w - (pad + 6) * 2, (h - (pad + 6) * 2) * 0.42, r - 6);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fill();

  const clean = text.trim() || '—';
  const maxWidth = w - 68;
  const maxHeight = h - 64;
  let fontSize = 54;
  let lines: string[] = [clean];

  while (fontSize >= 24) {
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    lines = wrapText(ctx, clean, maxWidth);
    const lineHeight = fontSize * 1.18;
    const widest = lines.reduce((m, line) => Math.max(m, ctx.measureText(line).width), 0);
    if (lines.length <= 3 && lines.length * lineHeight <= maxHeight && widest <= maxWidth) {
      break;
    }
    fontSize -= 4;
  }

  ctx.font = `800 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = accent;
  ctx.shadowBlur = 12;

  const lineHeight = fontSize * 1.18;
  const startY = h / 2 - ((lines.length - 1) * lineHeight) / 2;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], w / 2, startY + i * lineHeight, maxWidth);
  }
  ctx.shadowBlur = 0;
  texture.needsUpdate = true;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['—'];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function disposeSceneResources(
  scene: THREE.Scene,
  extraTextures: THREE.Texture[],
  extraGeometries: THREE.BufferGeometry[],
  extraMaterials: THREE.Material[],
): void {
  const geometries = new Set<THREE.BufferGeometry>(extraGeometries);
  const materials = new Set<THREE.Material>(extraMaterials);
  const textures = new Set<THREE.Texture>(extraTextures);

  const collectMaterial = (mat: THREE.Material) => {
    materials.add(mat);
    const record = mat as unknown as Record<string, unknown>;
    for (const key of ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap']) {
      const val = record[key];
      if (val instanceof THREE.Texture) {
        textures.add(val);
      }
    }
  };

  scene.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Points ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.LineSegments ||
      obj instanceof THREE.Sprite
    ) {
      if (obj.geometry instanceof THREE.BufferGeometry) {
        geometries.add(obj.geometry);
      }
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) collectMaterial(m);
      } else if (obj.material) {
        collectMaterial(obj.material);
      }
    }
  });

  for (const tex of textures) tex.dispose();
  for (const mat of materials) mat.dispose();
  for (const geo of geometries) geo.dispose();
}

export function Runner3DGame(props: ArcadeGameProps) {
  const { words, language, paused, difficulty, onHudChange, onFinish } = props;
  const [webglFailed, setWebglFailed] = useState<boolean>(() => !isWebGLAvailable());
  const [currentWord, setCurrentWord] = useState<ArcadeWord | null>(null);
  const [waveNumber, setWaveNumber] = useState(1);
  const [toast, setToast] = useState<FeedbackToast | null>(null);
  const [flash, setFlash] = useState<'ok' | 'bad' | null>(null);
  const [activeLane, setActiveLane] = useState(1);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(paused);
  const speedMultRef = useRef(speedMultiplier(difficulty));
  const wordsRef = useRef(words);
  const onHudChangeRef = useRef(onHudChange);
  const onFinishRef = useRef(onFinish);
  const stateRef = useRef<LiveState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    speedMultRef.current = speedMultiplier(difficulty);
  }, [difficulty]);

  useEffect(() => {
    onHudChangeRef.current = onHudChange;
  }, [onHudChange]);

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  useEffect(() => {
    if (webglFailed) return;
    const host = canvasHostRef.current;
    const wrapper = wrapperRef.current;
    const pool = wordsRef.current;
    if (!host || !wrapper || pool.length === 0) return;

    const queue = buildWaveQueue(pool);
    if (queue.length === 0) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setWebglFailed(true);
      return;
    }

    const getSize = () => ({
      w: Math.max(1, host.clientWidth || wrapper.clientWidth || window.innerWidth),
      h: Math.max(1, host.clientHeight || wrapper.clientHeight || window.innerHeight),
    });

    const initial = getSize();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initial.w, initial.h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0618);
    scene.fog = new THREE.FogExp2(0x0b0618, 0.025);

    const camera = new THREE.PerspectiveCamera(60, initial.w / initial.h, 0.1, 150);
    const camBaseX = 0;
    const camBaseY = 4.5;
    const camBaseZ = 7.5;
    camera.position.set(camBaseX, camBaseY, camBaseZ);
    camera.lookAt(0, 1.2, -10);

    // Lighting
    const ambient = new THREE.AmbientLight(0x8b5cf6, 0.7);
    scene.add(ambient);
    const hemi = new THREE.HemisphereLight(0x38bdf8, 0x1e1b4b, 0.9);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.25);
    dir.position.set(6, 12, 8);
    scene.add(dir);
    const playerLight = new THREE.PointLight(0x22d3ee, 4.0, 18);
    playerLight.position.set(0, 2.2, 2.2);
    scene.add(playerLight);

    // Synthwave horizon glow disc
    const sunGeo = new THREE.CircleGeometry(14, 32);
    const sunMat = new THREE.MeshBasicMaterial({
      color: 0xc026d3,
      transparent: true,
      opacity: 0.22,
      fog: false,
    });
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    sunMesh.position.set(0, 10, -95);
    scene.add(sunMesh);

    // Track base
    const trackGeo = new THREE.PlaneGeometry(8.8, 130);
    const trackMat = new THREE.MeshStandardMaterial({
      color: 0x0f0a24,
      roughness: 0.45,
      metalness: 0.55,
    });
    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    trackMesh.rotation.x = -Math.PI / 2;
    trackMesh.position.set(0, 0, -48);
    scene.add(trackMesh);

    // Outer ground plane for depth
    const groundGeo = new THREE.PlaneGeometry(140, 140);
    const groundMat = new THREE.MeshBasicMaterial({ color: 0x070412 });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.set(0, -0.05, -50);
    scene.add(groundMesh);

    // Lane divider strips
    const dividerGeo = new THREE.BoxGeometry(0.07, 0.03, 130);
    const dividerMat = new THREE.MeshBasicMaterial({ color: 0x6366f1, transparent: true, opacity: 0.8 });
    for (const dx of [-1.3, 1.3]) {
      const strip = new THREE.Mesh(dividerGeo, dividerMat);
      strip.position.set(dx, 0.02, -48);
      scene.add(strip);
    }

    // Glowing side rails
    const railGeo = new THREE.BoxGeometry(0.14, 0.14, 130);
    const railMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const curbGeo = new THREE.BoxGeometry(0.28, 0.24, 130);
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x1e1b4b,
      emissive: 0x4f46e5,
      emissiveIntensity: 0.45,
      roughness: 0.4,
    });
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(side * 4.25, 0.55, -48);
      scene.add(rail);
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(side * 4.3, 0.12, -48);
      scene.add(curb);
    }

    // Scrolling side rail posts
    const postGeo = new THREE.BoxGeometry(0.12, 0.85, 0.12);
    const postMat = new THREE.MeshBasicMaterial({ color: 0xec4899 });
    const railPosts: THREE.Mesh[] = [];
    for (let i = 0; i < RAIL_POST_COUNT; i++) {
      const z = GRID_START_Z - i * RAIL_POST_SPACING;
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(side * 4.25, 0.42, z);
        scene.add(post);
        railPosts.push(post);
      }
    }

    // Scrolling horizontal grid bars
    const gridBarGeo = new THREE.BoxGeometry(8.3, 0.025, 0.08);
    const gridBarMat = new THREE.MeshBasicMaterial({
      color: 0x7c3aed,
      transparent: true,
      opacity: 0.5,
    });
    const gridBars: THREE.Mesh[] = [];
    for (let i = 0; i < GRID_BAR_COUNT; i++) {
      const bar = new THREE.Mesh(gridBarGeo, gridBarMat);
      bar.position.set(0, 0.015, GRID_START_Z - i * GRID_SPACING);
      scene.add(bar);
      gridBars.push(bar);
    }

    // Player hover-bot
    const playerGroup = new THREE.Group();
    playerGroup.position.set(0, 0.95, 0);
    scene.add(playerGroup);

    const bodyGeo = new THREE.BoxGeometry(0.95, 0.92, 0.95);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x0e7490,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.75,
    });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    playerGroup.add(bodyMesh);

    const visorGeo = new THREE.BoxGeometry(0.76, 0.26, 0.12);
    const visorMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
    const frontVisor = new THREE.Mesh(visorGeo, visorMat);
    frontVisor.position.set(0, 0.14, -0.46);
    playerGroup.add(frontVisor);

    const rearCoreGeo = new THREE.BoxGeometry(0.48, 0.32, 0.12);
    const rearCoreMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const rearCore = new THREE.Mesh(rearCoreGeo, rearCoreMat);
    rearCore.position.set(0, 0.04, 0.46);
    playerGroup.add(rearCore);

    const wingGeo = new THREE.BoxGeometry(0.16, 0.34, 0.56);
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0x6366f1,
      emissive: 0x4f46e5,
      emissiveIntensity: 0.6,
      roughness: 0.3,
    });
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(wingGeo, wingMat);
      wing.position.set(side * 0.62, -0.02, 0.08);
      playerGroup.add(wing);
    }

    const haloGeo = new THREE.TorusGeometry(0.62, 0.055, 8, 24);
    const haloMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85 });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.rotation.x = Math.PI / 2;
    haloMesh.position.set(0, -0.56, 0);
    playerGroup.add(haloMesh);

    // 3-lane answer gates
    const gatesGroup = new THREE.Group();
    scene.add(gatesGroup);

    const pillarGeo = new THREE.BoxGeometry(0.16, 2.75, 0.16);
    const topBarGeo = new THREE.BoxGeometry(2.26, 0.14, 0.16);
    const panelGeo = new THREE.PlaneGeometry(1.96, 2.52);
    const labelGeo = new THREE.PlaneGeometry(2.3, 1.15);

    const gateLanes: GateLane[] = LANE_X.map((lx, idx) => {
      const accentHex = LANE_ACCENTS[idx];
      const accentColor = new THREE.Color(accentHex);
      const group = new THREE.Group();
      group.position.set(lx, 0, 0);
      gatesGroup.add(group);

      const pillarMat = new THREE.MeshStandardMaterial({
        color: accentColor,
        emissive: accentColor,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      });
      const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
      leftPillar.position.set(-1.05, 1.37, 0);
      group.add(leftPillar);
      const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
      rightPillar.position.set(1.05, 1.37, 0);
      group.add(rightPillar);
      const topBar = new THREE.Mesh(topBarGeo, pillarMat);
      topBar.position.set(0, 2.72, 0);
      group.add(topBar);

      const panelMat = new THREE.MeshBasicMaterial({
        color: accentColor,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
      });
      const panel = new THREE.Mesh(panelGeo, panelMat);
      panel.position.set(0, 1.32, 0);
      group.add(panel);

      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());

      const labelMat = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      });
      const labelMesh = new THREE.Mesh(labelGeo, labelMat);
      labelMesh.position.set(0, 1.88, 0.14);
      group.add(labelMesh);

      return { pillarMat, panelMat, canvas, ctx, texture, labelMesh, group };
    });

    // Particle burst pool
    const particleGeo = new THREE.OctahedronGeometry(0.14, 0);
    const particles: Particle[] = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(particleGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.6 });
    }

    const spawnBurst = (x: number, y: number, z: number, ok: boolean) => {
      const palette = ok ? [0x34d399, 0x6ee7b7, 0x22d3ee] : [0xf43f5e, 0xfb7185, 0xf97316];
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.mesh.visible = true;
        p.mesh.position.set(x, y, z);
        p.mesh.scale.setScalar(0.8 + Math.random() * 0.9);
        p.mesh.material.color.setHex(palette[i % palette.length]);
        p.mesh.material.opacity = 1;
        const angle = Math.random() * Math.PI * 2;
        const speed = 3.5 + Math.random() * 7.5;
        p.vx = Math.cos(angle) * speed;
        p.vy = 2.0 + Math.random() * 6.5;
        p.vz = Math.sin(angle) * speed * 0.8 + 1.5;
        p.maxLife = 0.42 + Math.random() * 0.28;
        p.life = p.maxLife;
      }
    };

    const showToast = (text: string, ok: boolean) => {
      toastSeqRef.current += 1;
      setToast({ id: toastSeqRef.current, text, ok });
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), 780);
    };

    const triggerFlash = (kind: 'ok' | 'bad') => {
      setFlash(kind);
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => setFlash(null), 240);
    };

    const state: LiveState = {
      queue,
      waveIdx: 0,
      options: [null, null, null],
      targetLane: 1,
      gateZ: GATE_SPAWN_Z,
      gateActive: false,
      respawnTimer: 0,
      lives: MAX_LIVES,
      score: 0,
      combo: 0,
      maxCombo: 0,
      correctIds: [],
      wrongWords: [],
      elapsed: 0,
      lastReportedSec: 0,
      shakeTimer: 0,
      shakeIntensity: 0,
      finished: false,
      touchStartX: null,
    };
    stateRef.current = state;

    const pushHud = (finished = false) => {
      onHudChangeRef.current({
        lives: state.lives,
        maxLives: MAX_LIVES,
        score: state.score,
        combo: state.combo,
        maxCombo: state.maxCombo,
        elapsedSec: Math.floor(state.elapsed),
        finished,
        progressLabel: `${Math.min(state.waveIdx + 1, state.queue.length)} / ${state.queue.length}`,
      });
    };

    const spawnWave = (idx: number) => {
      const target = state.queue[idx];
      if (!target) return;
      const picked = pickOptions(pool, target, 3);
      const laneOptions: (ArcadeWord | null)[] = [picked[0] ?? null, picked[1] ?? null, picked[2] ?? null];
      state.options = laneOptions;
      state.gateZ = GATE_SPAWN_Z;
      state.gateActive = true;
      gatesGroup.visible = true;
      gatesGroup.position.z = GATE_SPAWN_Z;

      for (let i = 0; i < 3; i++) {
        const opt = laneOptions[i];
        const lane = gateLanes[i];
        if (opt) {
          lane.group.visible = true;
          drawGateLabel(lane.canvas, lane.ctx, opt.meaningTr, LANE_ACCENTS[i], lane.texture);
        } else {
          lane.group.visible = false;
        }
      }

      setCurrentWord(target);
      setWaveNumber(idx + 1);
      pushHud(false);
    };

    const finishGame = () => {
      if (state.finished) return;
      state.finished = true;
      state.gateActive = false;
      gatesGroup.visible = false;
      const victory = state.lives > 0;
      if (victory) soundEngine.victory();
      pushHud(true);
      onFinishRef.current({
        score: state.score,
        maxCombo: state.maxCombo,
        stars: computeStars(
          state.correctIds.length,
          state.correctIds.length + state.wrongWords.length,
          state.lives,
        ),
        correctWordIds: [...state.correctIds],
        wrongWords: [...state.wrongWords],
        durationSeconds: Math.floor(state.elapsed),
        victory,
      });
    };

    const handleGateCollision = () => {
      const target = state.queue[state.waveIdx];
      if (!target) return;
      const chosen = state.options[state.targetLane];
      const ok = Boolean(chosen && chosen.id === target.id);

      state.gateActive = false;
      gatesGroup.visible = false;
      spawnBurst(playerGroup.position.x, 1.15, -0.2, ok);

      if (ok) {
        state.combo += 1;
        state.maxCombo = Math.max(state.maxCombo, state.combo);
        const mult = state.combo >= 5 ? 3 : state.combo >= 3 ? 2 : 1;
        const pts = 100 * mult;
        state.score += pts;
        state.correctIds.push(target.id);
        state.shakeTimer = 0.14;
        state.shakeIntensity = 0.12;
        if (state.combo >= 3) {
          soundEngine.combo(mult);
          showToast(`+${pts}  x${mult}`, true);
        } else {
          soundEngine.correct();
          showToast(`+${pts}`, true);
        }
        triggerFlash('ok');
      } else {
        state.combo = 0;
        state.lives = Math.max(0, state.lives - 1);
        if (!state.wrongWords.some((w) => w.id === target.id)) {
          state.wrongWords.push(target);
        }
        state.shakeTimer = 0.28;
        state.shakeIntensity = 0.3;
        soundEngine.wrong();
        soundEngine.hit();
        showToast(chosen ? `Doğrusu: ${target.meaningTr}` : 'Kaçırdın!', false);
        triggerFlash('bad');
      }

      if (state.lives <= 0 || state.waveIdx + 1 >= state.queue.length) {
        finishGame();
        return;
      }

      state.waveIdx += 1;
      state.respawnTimer = RESPAWN_DELAY;
      pushHud(false);
    };

    const moveLane = (delta: number) => {
      if (pausedRef.current || state.finished) return;
      const next = Math.max(0, Math.min(2, state.targetLane + delta));
      if (next !== state.targetLane) {
        state.targetLane = next;
        setActiveLane(next);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        moveLane(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        moveLane(1);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 0) return;
      state.touchStartX = e.touches[0].clientX;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (state.touchStartX === null || e.changedTouches.length === 0) return;
      const deltaX = e.changedTouches[0].clientX - state.touchStartX;
      state.touchStartX = null;
      if (deltaX > 30) moveLane(1);
      else if (deltaX < -30) moveLane(-1);
    };

    const onResize = () => {
      const { w, h } = getSize();
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    wrapper.addEventListener('touchstart', onTouchStart, { passive: true });
    wrapper.addEventListener('touchend', onTouchEnd, { passive: true });

    // Start wave 0
    spawnWave(0);

    let rafId = 0;
    let lastTime = performance.now();
    const gridTotalLen = GRID_BAR_COUNT * GRID_SPACING;
    const postTotalLen = RAIL_POST_COUNT * RAIL_POST_SPACING;

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (!pausedRef.current && !state.finished) {
        state.elapsed += dt;
        const sec = Math.floor(state.elapsed);
        if (sec !== state.lastReportedSec) {
          state.lastReportedSec = sec;
          onHudChangeRef.current({ elapsedSec: sec });
        }

        const progress = state.queue.length > 1 ? state.waveIdx / (state.queue.length - 1) : 0;
        const speed = (BASE_SPEED + progress * (MAX_SPEED - BASE_SPEED)) * speedMultRef.current;

        // Scroll grid bars
        for (const bar of gridBars) {
          bar.position.z += speed * dt;
          if (bar.position.z > GRID_START_Z) {
            bar.position.z -= gridTotalLen;
          }
        }

        // Scroll side rail posts
        for (const post of railPosts) {
          post.position.z += speed * dt;
          if (post.position.z > GRID_START_Z) {
            post.position.z -= postTotalLen;
          }
        }

        // Player hover-bot motion
        const targetX = LANE_X[state.targetLane];
        const lerpAlpha = 1 - Math.exp(-14 * dt);
        playerGroup.position.x += (targetX - playerGroup.position.x) * lerpAlpha;
        playerGroup.position.y = 0.96 + Math.sin(state.elapsed * 5.2) * 0.11;
        playerGroup.rotation.z = THREE.MathUtils.clamp((playerGroup.position.x - targetX) * 0.22, -0.45, 0.45);
        haloMesh.rotation.z += dt * 2.5;
        playerLight.position.x = playerGroup.position.x;

        // Gates movement
        if (state.gateActive) {
          state.gateZ += speed * dt;
          gatesGroup.position.z = state.gateZ;
          if (state.gateZ >= GATE_HIT_Z) {
            handleGateCollision();
          }
        } else if (state.respawnTimer > 0) {
          state.respawnTimer -= dt;
          if (state.respawnTimer <= 0 && !state.finished) {
            spawnWave(state.waveIdx);
          }
        }
      }

      // Particles keep updating smoothly even right after hit (unless paused)
      if (!pausedRef.current) {
        for (const p of particles) {
          if (p.life <= 0) continue;
          p.life -= dt;
          if (p.life <= 0) {
            p.mesh.visible = false;
            continue;
          }
          p.vy -= 14 * dt;
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          p.mesh.rotation.x += dt * 7;
          p.mesh.rotation.y += dt * 5;
          const ratio = p.life / p.maxLife;
          p.mesh.material.opacity = ratio;
          p.mesh.scale.setScalar(0.3 + ratio * 0.9);
        }

        // Camera shake
        if (state.shakeTimer > 0) {
          state.shakeTimer = Math.max(0, state.shakeTimer - dt);
          const mag = state.shakeIntensity * (state.shakeTimer / 0.28);
          camera.position.set(
            camBaseX + (Math.random() * 2 - 1) * mag,
            camBaseY + (Math.random() * 2 - 1) * mag,
            camBaseZ,
          );
        } else {
          camera.position.set(camBaseX, camBaseY, camBaseZ);
        }
      }

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      wrapper.removeEventListener('touchstart', onTouchStart);
      wrapper.removeEventListener('touchend', onTouchEnd);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);

      disposeSceneResources(
        scene,
        gateLanes.map((g) => g.texture),
        [particleGeo, pillarGeo, topBarGeo, panelGeo, labelGeo],
        gateLanes.flatMap((g) => [g.pillarMat, g.panelMat]),
      );
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      stateRef.current = null;
    };
  }, [webglFailed]);

  if (webglFailed) {
    return <Fallback2DQuiz {...props} />;
  }

  const nudgeLane = (delta: number) => {
    const state = stateRef.current;
    if (!state || pausedRef.current || state.finished) return;
    const next = Math.max(0, Math.min(2, state.targetLane + delta));
    if (next !== state.targetLane) {
      state.targetLane = next;
      setActiveLane(next);
    }
  };

  return (
    <div
      ref={wrapperRef}
      className="relative h-full w-full overflow-hidden select-none touch-none bg-slate-950"
    >
      <div ref={canvasHostRef} className="absolute inset-0" />

      {/* Brief hit vignette flash */}
      <div
        className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${
          flash === 'ok'
            ? 'opacity-100 shadow-[inset_0_0_90px_rgba(16,185,129,0.55)]'
            : flash === 'bad'
              ? 'opacity-100 bg-rose-600/20 shadow-[inset_0_0_110px_rgba(244,63,94,0.75)]'
              : 'opacity-0'
        }`}
      />

      {/* Top target word overlay */}
      {currentWord && (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-col items-center px-3 sm:top-5">
          <div className="flex max-w-md flex-col items-center rounded-2xl border border-cyan-400/35 bg-slate-950/80 px-6 py-3 text-center shadow-[0_0_30px_rgba(34,211,238,0.18)] backdrop-blur-md">
            {currentWord.grammarTag && (
              <span className="mb-1 rounded-full bg-indigo-500/35 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-indigo-200">
                {currentWord.grammarTag}
              </span>
            )}
            <DirectionalText
              lang={language}
              isRtl={currentWord.isRtl}
              as="div"
              className="text-2xl font-extrabold tracking-tight text-white sm:text-4xl"
            >
              {currentWord.word}
            </DirectionalText>
            {waveNumber <= 2 && (
              <p className="mt-1 text-[11px] font-medium text-cyan-200/75">
                ← / → tuşları veya kaydırarak doğru şeride geç
              </p>
            )}
          </div>

          {toast && (
            <div
              key={toast.id}
              className={`mt-2.5 rounded-full border px-4 py-1 text-sm font-extrabold tracking-wide shadow-lg backdrop-blur ${
                toast.ok
                  ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                  : 'border-rose-400/60 bg-rose-500/30 text-rose-100'
              }`}
            >
              {toast.text}
            </div>
          )}
        </div>
      )}

      {/* Subtle bottom corner tap controls for touch / mobile */}
      <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex items-end justify-between px-4 sm:bottom-6 sm:px-6">
        <button
          type="button"
          aria-label="Sola geç"
          disabled={activeLane === 0}
          onPointerDown={() => nudgeLane(-1)}
          className="pointer-events-auto flex h-14 w-24 items-center justify-center gap-1 rounded-2xl border border-white/20 bg-slate-900/55 text-sm font-bold text-white/90 backdrop-blur-md transition active:scale-95 active:bg-cyan-500/35 disabled:opacity-35 sm:h-12 sm:w-22 sm:opacity-70 sm:hover:opacity-100"
        >
          <ChevronLeft className="h-5 w-5" />
          <span>Sol</span>
        </button>

        {/* Lane indicator dots */}
        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-slate-950/60 px-3 py-1.5 backdrop-blur">
          {[0, 1, 2].map((lane) => (
            <span
              key={lane}
              className={`h-2.5 rounded-full transition-all duration-150 ${
                activeLane === lane ? 'w-6 bg-cyan-400 shadow-[0_0_8px_#22d3ee]' : 'w-2.5 bg-white/25'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          aria-label="Sağa geç"
          disabled={activeLane === 2}
          onPointerDown={() => nudgeLane(1)}
          className="pointer-events-auto flex h-14 w-24 items-center justify-center gap-1 rounded-2xl border border-white/20 bg-slate-900/55 text-sm font-bold text-white/90 backdrop-blur-md transition active:scale-95 active:bg-cyan-500/35 disabled:opacity-35 sm:h-12 sm:w-22 sm:opacity-70 sm:hover:opacity-100"
        >
          <span>Sağ</span>
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

export default Runner3DGame;
