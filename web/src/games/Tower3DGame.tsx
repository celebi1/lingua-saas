import { useEffect, useRef, useState } from 'react';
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

const MAX_LIVES = 3;
const BLOCK_W = 3.1;
const BLOCK_H = 0.72;
const BLOCK_D = 3.1;
const HOVER_GAP = 2.65;
const SWAY_AMPLITUDE = 1.55;
const DROP_DURATION = 0.28;
const TUMBLE_DURATION = 0.65;
const BETWEEN_DELAY = 0.18;
const BASE_ROUND_SEC = 14;
const STAR_COUNT = 520;
const SPARK_COUNT = 34;

type ActivePhase = 'hover' | 'dropping' | 'tumbling' | 'waiting';

interface BlockEntry {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  edgeMat: THREE.LineBasicMaterial;
  bounce: number;
}

interface SparkParticle {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
  maxLife: number;
}

interface ToastState {
  id: number;
  text: string;
  ok: boolean;
}

interface LiveState {
  queue: ArcadeWord[];
  queueIdx: number;
  targetFloors: number;
  floor: number;
  current: ArcadeWord | null;
  options: ArcadeWord[];
  phase: ActivePhase;
  phaseTimer: number;
  swayTime: number;
  roundTimeLeft: number;
  roundDuration: number;
  dropStartX: number;
  dropStartY: number;
  dropStartRotZ: number;
  dropTargetY: number;
  tumbleVx: number;
  tumbleVy: number;
  tumbleVz: number;
  tumbleRx: number;
  tumbleRy: number;
  tumbleRz: number;
  wobbleTimer: number;
  camShakeTimer: number;
  lives: number;
  score: number;
  combo: number;
  maxCombo: number;
  correctIds: string[];
  wrongWords: ArcadeWord[];
  elapsed: number;
  lastReportedSec: number;
  finished: boolean;
}

function buildQueue(words: ArcadeWord[], minCount: number): ArcadeWord[] {
  if (words.length === 0) return [];
  const out: ArcadeWord[] = [];
  while (out.length < minCount) {
    out.push(...shuffle(words));
  }
  return out;
}

function createSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, '#07091a');
    grad.addColorStop(0.32, '#11153b');
    grad.addColorStop(0.62, '#221f5e');
    grad.addColorStop(0.84, '#3b1d6a');
    grad.addColorStop(1.0, '#171033');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBlockColor(floor: number): { main: THREE.Color; emissive: THREE.Color; edge: THREE.Color } {
  const hue = (0.56 + floor * 0.068) % 1;
  const main = new THREE.Color().setHSL(hue, 0.78, 0.52);
  const emissive = new THREE.Color().setHSL(hue, 0.9, 0.24);
  const edge = new THREE.Color().setHSL((hue + 0.03) % 1, 1.0, 0.76);
  return { main, emissive, edge };
}

function disposeMaterial(mat: THREE.Material, textures: Set<THREE.Texture>, materials: Set<THREE.Material>): void {
  materials.add(mat);
  const rec = mat as unknown as Record<string, unknown>;
  for (const key of ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'bumpMap']) {
    const val = rec[key];
    if (val instanceof THREE.Texture) {
      textures.add(val);
    }
  }
}

function disposeAllResources(
  scene: THREE.Scene,
  extraGeos: THREE.BufferGeometry[],
  extraMats: THREE.Material[],
  extraTextures: THREE.Texture[],
): void {
  const geometries = new Set<THREE.BufferGeometry>(extraGeos);
  const materials = new Set<THREE.Material>(extraMats);
  const textures = new Set<THREE.Texture>(extraTextures);

  if (scene.background instanceof THREE.Texture) {
    textures.add(scene.background);
  }

  scene.traverse((obj) => {
    const meshLike = obj as unknown as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (meshLike.geometry instanceof THREE.BufferGeometry) {
      geometries.add(meshLike.geometry);
    }
    if (Array.isArray(meshLike.material)) {
      for (const m of meshLike.material) {
        disposeMaterial(m, textures, materials);
      }
    } else if (meshLike.material instanceof THREE.Material) {
      disposeMaterial(meshLike.material, textures, materials);
    }
  });

  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
  geometries.forEach((g) => g.dispose());
}

export function Tower3DGame(props: ArcadeGameProps) {
  const { words, language, paused, difficulty = 'Normal', onHudChange, onFinish } = props;

  const [webglFailed, setWebglFailed] = useState<boolean>(() => !isWebGLAvailable());
  const [currentWord, setCurrentWord] = useState<ArcadeWord | null>(null);
  const [options, setOptions] = useState<ArcadeWord[]>([]);
  const [floor, setFloor] = useState(0);
  const [targetFloors] = useState<number>(() => (words.length === 0 ? 0 : Math.max(8, Math.min(14, words.length))));
  const [buttonsLocked, setButtonsLocked] = useState(false);
  const [pickedBtn, setPickedBtn] = useState<{ id: string; ok: boolean } | null>(null);
  const [flash, setFlash] = useState<'ok' | 'bad' | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const timerBarRef = useRef<HTMLDivElement | null>(null);
  const answerRef = useRef<((idx: number) => void) | null>(null);

  const pausedRef = useRef(paused);
  const onHudRef = useRef(onHudChange);
  const onFinishRef = useRef(onFinish);
  const wordsRef = useRef(words);
  const difficultyRef = useRef(difficulty);

  const toastTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);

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
    if (webglFailed || wordsRef.current.length === 0) return;
    const host = canvasHostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setWebglFailed(true);
      return;
    }

    const mult = speedMultiplier(difficultyRef.current);
    const roundDuration = BASE_ROUND_SEC / mult;
    const initialWords = wordsRef.current;
    const totalFloors = Math.max(8, Math.min(14, initialWords.length));

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const initW = Math.max(1, host.clientWidth);
    const initH = Math.max(1, host.clientHeight);
    renderer.setSize(initW, initH);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x16143b, 0.018);

    const skyTex = createSkyTexture();
    const skyGeo = new THREE.SphereGeometry(95, 24, 18);
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false, fog: false });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    const camera = new THREE.PerspectiveCamera(48, initW / initH, 0.1, 180);
    camera.position.set(6.2, 4.6, 8.8);
    camera.lookAt(0, 1.5, 0);

    // Lighting
    const ambient = new THREE.AmbientLight(0x8b93d6, 0.72);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xa5b4fc, 0x311042, 0.85);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xfff7ed, 1.45);
    dirLight.position.set(8, 16, 10);
    scene.add(dirLight);

    const cyanLight = new THREE.PointLight(0x22d3ee, 22, 26, 1.4);
    cyanLight.position.set(-5.5, 3.5, 4.5);
    scene.add(cyanLight);

    const violetLight = new THREE.PointLight(0xc084fc, 22, 26, 1.4);
    violetLight.position.set(5.5, 4.5, -4.0);
    scene.add(violetLight);

    // Twinkling starfield
    const starPositions = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const r = 24 + Math.random() * 52;
      const theta = Math.random() * Math.PI * 2;
      const y = -8 + Math.random() * 68;
      starPositions[i * 3] = Math.cos(theta) * r;
      starPositions[i * 3 + 1] = y;
      starPositions[i * 3 + 2] = Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xe0e7ff,
      size: 0.24,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
      fog: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Ambient floating guide rings at different heights for altitude feel
    const guideRings: THREE.Mesh[] = [];
    const guideRingGeo = new THREE.TorusGeometry(6.8, 0.03, 8, 64);
    const guideRingMat = new THREE.MeshBasicMaterial({
      color: 0x6366f1,
      transparent: true,
      opacity: 0.18,
    });
    for (let i = 0; i < 6; i++) {
      const ring = new THREE.Mesh(guideRingGeo, guideRingMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = i * 2.8 + 0.2;
      scene.add(ring);
      guideRings.push(ring);
    }

    // Tower container (wobbles on wrong answer)
    const towerGroup = new THREE.Group();
    scene.add(towerGroup);

    // Glowing floating base platform at y = 0 (top surface at y = 0)
    const baseGeo = new THREE.CylinderGeometry(2.85, 2.35, 0.65, 8);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x1e1b4b,
      emissive: 0x312e81,
      emissiveIntensity: 0.6,
      metalness: 0.65,
      roughness: 0.28,
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.325;
    baseMesh.rotation.y = Math.PI / 8;
    towerGroup.add(baseMesh);

    const baseRimGeo = new THREE.TorusGeometry(2.9, 0.07, 12, 8);
    const baseRimMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const baseRim = new THREE.Mesh(baseRimGeo, baseRimMat);
    baseRim.rotation.x = Math.PI / 2;
    baseRim.rotation.z = Math.PI / 8;
    baseRim.position.y = -0.02;
    towerGroup.add(baseRim);

    const basePadGeo = new THREE.BoxGeometry(BLOCK_W + 0.18, 0.08, BLOCK_D + 0.18);
    const basePadMat = new THREE.MeshBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.45 });
    const basePad = new THREE.Mesh(basePadGeo, basePadMat);
    basePad.position.y = 0.01;
    towerGroup.add(basePad);

    const thrusterGeo = new THREE.RingGeometry(0.8, 1.9, 24);
    const thrusterMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
    });
    const thruster = new THREE.Mesh(thrusterGeo, thrusterMat);
    thruster.rotation.x = Math.PI / 2;
    thruster.position.y = -0.68;
    towerGroup.add(thruster);

    // Shared block & spark geometries
    const blockGeo = new THREE.BoxGeometry(BLOCK_W, BLOCK_H, BLOCK_D);
    const blockEdgesGeo = new THREE.EdgesGeometry(blockGeo);
    const sparkGeo = new THREE.OctahedronGeometry(0.11, 0);

    const stackedBlocks: BlockEntry[] = [];
    const sparks: SparkParticle[] = [];
    let activeBlock: THREE.Group | null = null;
    let activeBodyMat: THREE.MeshStandardMaterial | null = null;
    let activeEdgeMat: THREE.LineBasicMaterial | null = null;

    const createBlockMesh = (floorIndex: number): { group: THREE.Group; bodyMat: THREE.MeshStandardMaterial; edgeMat: THREE.LineBasicMaterial } => {
      const { main, emissive, edge } = createBlockColor(floorIndex);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: main,
        emissive,
        emissiveIntensity: 0.85,
        metalness: 0.25,
        roughness: 0.22,
      });
      const mesh = new THREE.Mesh(blockGeo, bodyMat);
      const edgeMat = new THREE.LineBasicMaterial({ color: edge, transparent: true, opacity: 0.95 });
      const edges = new THREE.LineSegments(blockEdgesGeo, edgeMat);
      edges.scale.setScalar(1.003);
      const group = new THREE.Group();
      group.add(mesh);
      group.add(edges);
      return { group, bodyMat, edgeMat };
    };

    const spawnSparks = (y: number, hueColor: THREE.Color, count = SPARK_COUNT) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const speed = 2.2 + Math.random() * 4.4;
        const mat = new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? 0xffffff : hueColor.clone(),
          transparent: true,
          opacity: 1,
        });
        const mesh = new THREE.Mesh(sparkGeo, mat);
        mesh.position.set(
          Math.cos(angle) * (BLOCK_W * 0.36 * Math.random() + 0.3),
          y,
          Math.sin(angle) * (BLOCK_D * 0.36 * Math.random() + 0.3),
        );
        scene.add(mesh);
        sparks.push({
          mesh,
          vx: Math.cos(angle) * speed,
          vy: 1.8 + Math.random() * 4.2,
          vz: Math.sin(angle) * speed,
          rx: (Math.random() - 0.5) * 10,
          ry: (Math.random() - 0.5) * 10,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.35,
        });
      }
    };

    const state: LiveState = {
      queue: buildQueue(initialWords, totalFloors + 10),
      queueIdx: 0,
      targetFloors: totalFloors,
      floor: 0,
      current: null,
      options: [],
      phase: 'hover',
      phaseTimer: 0,
      swayTime: 0,
      roundTimeLeft: roundDuration,
      roundDuration,
      dropStartX: 0,
      dropStartY: 0,
      dropStartRotZ: 0,
      dropTargetY: 0,
      tumbleVx: 0,
      tumbleVy: 0,
      tumbleVz: 0,
      tumbleRx: 0,
      tumbleRy: 0,
      tumbleRz: 0,
      wobbleTimer: 0,
      camShakeTimer: 0,
      lives: MAX_LIVES,
      score: 0,
      combo: 0,
      maxCombo: 0,
      correctIds: [],
      wrongWords: [],
      elapsed: 0,
      lastReportedSec: -1,
      finished: false,
    };

    let toastCounter = 0;
    const showToast = (text: string, ok: boolean) => {
      toastCounter += 1;
      setToast({ id: toastCounter, text, ok });
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), 900);
    };

    const triggerFlash = (kind: 'ok' | 'bad') => {
      setFlash(kind);
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => setFlash(null), 260);
    };

    const syncHud = () => {
      onHudRef.current({
        lives: state.lives,
        maxLives: MAX_LIVES,
        score: state.score,
        combo: state.combo,
        maxCombo: state.maxCombo,
        elapsedSec: Math.floor(state.elapsed),
        progressLabel: `${state.floor} / ${state.targetFloors} kat`,
      });
    };

    const finishGame = (victory: boolean) => {
      if (state.finished) return;
      state.finished = true;
      setButtonsLocked(true);
      if (victory) soundEngine.victory();
      syncHud();
      onFinishRef.current({
        score: state.score,
        maxCombo: state.maxCombo,
        stars: computeStars(state.correctIds.length, state.correctIds.length + state.wrongWords.length, state.lives),
        correctWordIds: state.correctIds,
        wrongWords: state.wrongWords,
        durationSeconds: Math.round(state.elapsed),
        victory,
      });
    };

    const removeActiveBlock = (disposeMats: boolean) => {
      if (activeBlock) {
        scene.remove(activeBlock);
        activeBlock = null;
      }
      if (disposeMats) {
        activeBodyMat?.dispose();
        activeEdgeMat?.dispose();
      }
      activeBodyMat = null;
      activeEdgeMat = null;
    };

    const spawnNextRound = () => {
      if (state.finished) return;
      if (state.queueIdx >= state.queue.length) {
        state.queue.push(...shuffle(initialWords));
      }
      const nextWord = state.queue[state.queueIdx];
      state.queueIdx += 1;
      const opts = pickOptions(initialWords, nextWord, 4);
      state.current = nextWord;
      state.options = opts;
      state.phase = 'hover';
      state.phaseTimer = 0;
      state.roundTimeLeft = state.roundDuration;
      state.swayTime = Math.random() * Math.PI * 2;

      removeActiveBlock(true);
      const created = createBlockMesh(state.floor);
      activeBlock = created.group;
      activeBodyMat = created.bodyMat;
      activeEdgeMat = created.edgeMat;
      const hoverY = state.floor * BLOCK_H + HOVER_GAP;
      activeBlock.position.set(0, hoverY, 0);
      scene.add(activeBlock);

      setCurrentWord(nextWord);
      setOptions(opts);
      setPickedBtn(null);
      setButtonsLocked(false);
      syncHud();
    };

    const failCurrentRound = (reason: string) => {
      if (!activeBlock || !state.current || state.phase !== 'hover' || state.finished) return;
      state.phase = 'tumbling';
      state.phaseTimer = 0;
      const dir = activeBlock.position.x >= 0 ? 1 : -1;
      state.tumbleVx = dir * (4.2 + Math.random() * 1.8);
      state.tumbleVy = 1.4;
      state.tumbleVz = (Math.random() - 0.5) * 2.4;
      state.tumbleRx = (Math.random() - 0.5) * 6;
      state.tumbleRy = (Math.random() - 0.5) * 5;
      state.tumbleRz = -dir * (4.5 + Math.random() * 2.5);
      state.wobbleTimer = 0.48;
      state.camShakeTimer = 0.3;

      if (activeBodyMat) {
        activeBodyMat.color.setHex(0xf43f5e);
        activeBodyMat.emissive.setHex(0xbe123c);
      }
      if (activeEdgeMat) {
        activeEdgeMat.color.setHex(0xfda4af);
      }

      state.lives = Math.max(0, state.lives - 1);
      state.combo = 0;
      const missed = state.current;
      state.wrongWords = [...state.wrongWords.filter((w) => w.id !== missed.id), missed];

      soundEngine.wrong();
      soundEngine.hit();
      triggerFlash('bad');
      showToast(reason, false);
      setButtonsLocked(true);
      syncHud();
    };

    const handleAnswer = (idx: number) => {
      if (pausedRef.current || state.finished || state.phase !== 'hover' || !state.current || !activeBlock) return;
      const chosen = state.options[idx];
      if (!chosen) return;

      const ok = chosen.id === state.current.id;
      setPickedBtn({ id: chosen.id, ok });

      if (ok) {
        state.phase = 'dropping';
        state.phaseTimer = 0;
        state.dropStartX = activeBlock.position.x;
        state.dropStartY = activeBlock.position.y;
        state.dropStartRotZ = activeBlock.rotation.z;
        state.dropTargetY = state.floor * BLOCK_H + BLOCK_H * 0.5;

        state.combo += 1;
        state.maxCombo = Math.max(state.maxCombo, state.combo);
        const comboMult = state.combo >= 5 ? 3 : state.combo >= 3 ? 2 : 1;
        const speedBonus = Math.round((state.roundTimeLeft / state.roundDuration) * 35);
        const gained = 100 * comboMult + speedBonus;
        state.score += gained;
        state.correctIds.push(state.current.id);

        if (state.combo >= 3) soundEngine.combo(comboMult);
        else soundEngine.correct();

        triggerFlash('ok');
        showToast(state.combo >= 3 ? `SÜPER x${state.combo}! +${gained}` : `+${gained} Kat Yükseldi!`, true);
        setButtonsLocked(true);
        syncHud();
      } else {
        failCurrentRound(`Doğrusu: ${state.current.meaningTr}`);
      }
    };

    answerRef.current = handleAnswer;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '1') handleAnswer(0);
      else if (e.key === '2') handleAnswer(1);
      else if (e.key === '3') handleAnswer(2);
      else if (e.key === '4') handleAnswer(3);
    };
    window.addEventListener('keydown', onKeyDown);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(host);

    spawnNextRound();

    let rafId = 0;
    let lastTs = performance.now();
    let camCurrentY = 4.6;
    let lookCurrentY = 1.5;
    let orbitTime = 0;

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      const dt = Math.min(rawDt, 0.05);

      if (!pausedRef.current && !state.finished) {
        state.elapsed += dt;
        orbitTime += dt;

        const wholeSec = Math.floor(state.elapsed);
        if (wholeSec !== state.lastReportedSec) {
          state.lastReportedSec = wholeSec;
          onHudRef.current({ elapsedSec: wholeSec });
        }

        // Hovering block sway & countdown
        if (state.phase === 'hover' && activeBlock) {
          state.swayTime += dt * 2.05 * mult;
          const hoverBaseY = state.floor * BLOCK_H + HOVER_GAP;
          const x = Math.sin(state.swayTime) * SWAY_AMPLITUDE;
          const vx = Math.cos(state.swayTime) * SWAY_AMPLITUDE;
          const bob = Math.sin(state.swayTime * 1.9) * 0.09;
          activeBlock.position.set(x, hoverBaseY + bob, 0);
          activeBlock.rotation.z = -vx * 0.055;

          state.roundTimeLeft -= dt;
          if (timerBarRef.current) {
            const ratio = Math.max(0, Math.min(1, state.roundTimeLeft / state.roundDuration));
            timerBarRef.current.style.transform = `scaleX(${ratio})`;
            timerBarRef.current.dataset.urgent = ratio < 0.28 ? '1' : '0';
          }
          if (state.roundTimeLeft <= 0) {
            failCurrentRound(`Süre Doldu! ${state.current?.meaningTr ?? ''}`);
          }
        } else if (state.phase === 'dropping' && activeBlock && activeBodyMat && activeEdgeMat) {
          state.phaseTimer += dt;
          const t = Math.min(1, state.phaseTimer / DROP_DURATION);
          const easeIn = t * t * t;
          const easeOut = 1 - Math.pow(1 - t, 3);
          activeBlock.position.x = THREE.MathUtils.lerp(state.dropStartX, 0, easeOut);
          activeBlock.position.y = THREE.MathUtils.lerp(state.dropStartY, state.dropTargetY, easeIn);
          activeBlock.rotation.z = THREE.MathUtils.lerp(state.dropStartRotZ, 0, easeOut);

          if (t >= 1) {
            const landedGroup = activeBlock;
            const landedBody = activeBodyMat;
            const landedEdge = activeEdgeMat;
            scene.remove(landedGroup);
            landedGroup.position.set(0, state.dropTargetY, 0);
            landedGroup.rotation.set(0, 0, 0);
            towerGroup.add(landedGroup);
            stackedBlocks.push({ group: landedGroup, bodyMat: landedBody, edgeMat: landedEdge, bounce: 1 });
            activeBlock = null;
            activeBodyMat = null;
            activeEdgeMat = null;

            spawnSparks(state.dropTargetY - BLOCK_H * 0.35, landedEdge.color);

            state.floor += 1;
            setFloor(state.floor);
            state.phase = 'waiting';
            state.phaseTimer = 0;
            syncHud();
          }
        } else if (state.phase === 'tumbling' && activeBlock) {
          state.phaseTimer += dt;
          state.tumbleVy -= 19.5 * dt;
          activeBlock.position.x += state.tumbleVx * dt;
          activeBlock.position.y += state.tumbleVy * dt;
          activeBlock.position.z += state.tumbleVz * dt;
          activeBlock.rotation.x += state.tumbleRx * dt;
          activeBlock.rotation.y += state.tumbleRy * dt;
          activeBlock.rotation.z += state.tumbleRz * dt;

          if (state.phaseTimer >= TUMBLE_DURATION) {
            removeActiveBlock(true);
            if (state.lives <= 0) {
              finishGame(false);
            } else {
              spawnNextRound();
            }
          }
        } else if (state.phase === 'waiting') {
          state.phaseTimer += dt;
          if (state.phaseTimer >= BETWEEN_DELAY) {
            if (state.floor >= state.targetFloors) {
              finishGame(true);
            } else {
              spawnNextRound();
            }
          }
        }

        // Squash-and-stretch settle on newly landed blocks
        for (const entry of stackedBlocks) {
          if (entry.bounce > 0.001) {
            entry.bounce = Math.max(0, entry.bounce - dt * 4.5);
            const s = Math.sin(entry.bounce * Math.PI) * 0.1;
            entry.group.scale.set(1 + s * 0.7, 1 - s * 1.1, 1 + s * 0.7);
          } else if (entry.group.scale.y !== 1) {
            entry.group.scale.set(1, 1, 1);
          }
        }

        // Tower wobble on wrong answer
        if (state.wobbleTimer > 0) {
          state.wobbleTimer = Math.max(0, state.wobbleTimer - dt);
          const intensity = state.wobbleTimer / 0.48;
          towerGroup.rotation.z = Math.sin(state.wobbleTimer * 44) * 0.065 * intensity;
          towerGroup.rotation.x = Math.cos(state.wobbleTimer * 36) * 0.03 * intensity;
        } else if (towerGroup.rotation.z !== 0 || towerGroup.rotation.x !== 0) {
          towerGroup.rotation.set(0, 0, 0);
        }

        // Spark particles
        for (let i = sparks.length - 1; i >= 0; i--) {
          const p = sparks[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            scene.remove(p.mesh);
            p.mesh.material.dispose();
            sparks.splice(i, 1);
            continue;
          }
          p.vy -= 10.5 * dt;
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          p.mesh.rotation.x += p.rx * dt;
          p.mesh.rotation.y += p.ry * dt;
          const fade = 1 - p.life / p.maxLife;
          p.mesh.material.opacity = fade;
          p.mesh.scale.setScalar(0.4 + fade * 0.9);
        }

        // Recycle guide rings upward as tower climbs
        const topY = state.floor * BLOCK_H;
        for (const ring of guideRings) {
          ring.rotation.z += dt * 0.12;
          if (ring.position.y < topY - 4) {
            ring.position.y += guideRings.length * 2.8;
          }
        }

        // Pulse base thruster
        thruster.scale.setScalar(0.92 + Math.sin(orbitTime * 5.2) * 0.1);
        stars.rotation.y += dt * 0.014;
      }

      // Smooth camera climb & subtle orbit
      const targetCamY = 4.5 + state.floor * BLOCK_H;
      const targetLookY = 1.65 + state.floor * BLOCK_H;
      const lerpFactor = 1 - Math.exp(-dt * 4.2);
      camCurrentY = THREE.MathUtils.lerp(camCurrentY, targetCamY, lerpFactor);
      lookCurrentY = THREE.MathUtils.lerp(lookCurrentY, targetLookY, lerpFactor);

      const angle = 0.62 + Math.sin(orbitTime * 0.28) * 0.18;
      const radius = 10.6;
      let camX = Math.sin(angle) * radius;
      let camZ = Math.cos(angle) * radius;
      let camY = camCurrentY;

      if (state.camShakeTimer > 0 && !pausedRef.current) {
        state.camShakeTimer = Math.max(0, state.camShakeTimer - dt);
        const mag = (state.camShakeTimer / 0.3) * 0.28;
        camX += (Math.random() - 0.5) * mag;
        camY += (Math.random() - 0.5) * mag;
        camZ += (Math.random() - 0.5) * mag;
      }

      camera.position.set(camX, camY, camZ);
      camera.lookAt(0, lookCurrentY, 0);

      // Follow tower with sky dome & accent lights
      skyDome.position.y = camCurrentY * 0.5;
      cyanLight.position.y = camCurrentY + 0.6;
      violetLight.position.y = camCurrentY + 1.4;

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      answerRef.current = null;
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);

      removeActiveBlock(true);
      disposeAllResources(
        scene,
        [skyGeo, starGeo, guideRingGeo, baseGeo, baseRimGeo, basePadGeo, thrusterGeo, blockGeo, blockEdgesGeo, sparkGeo],
        [skyMat, starMat, guideRingMat, baseMat, baseRimMat, basePadMat, thrusterMat],
        [skyTex],
      );
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [webglFailed]);

  if (webglFailed) {
    return <Fallback2DQuiz {...props} />;
  }

  if (words.length === 0) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-950 p-6 text-center text-slate-300">
        Bu ünitede oynanacak kelime bulunamadı.
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden select-none touch-none bg-slate-950">
      <div ref={canvasHostRef} className="absolute inset-0" />

      {/* Screen flash vignette */}
      <div
        className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${
          flash === 'ok'
            ? 'opacity-100 shadow-[inset_0_0_95px_rgba(34,211,238,0.5)]'
            : flash === 'bad'
              ? 'opacity-100 bg-rose-600/20 shadow-[inset_0_0_120px_rgba(244,63,94,0.8)]'
              : 'opacity-0'
        }`}
      />

      {/* Top target word overlay (below GameShell HUD) */}
      <div className="pointer-events-none absolute inset-x-0 top-14 z-10 flex flex-col items-center gap-2 px-3 sm:top-16">
        <div className="w-full max-w-md overflow-hidden rounded-2xl border border-indigo-400/40 bg-slate-950/75 px-5 py-3 text-center shadow-[0_0_32px_rgba(99,102,241,0.3)] backdrop-blur-md">
          <div className="mb-1 flex items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-wider">
            <span className="rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-cyan-200">
              Kat {floor} / {targetFloors}
            </span>
            {currentWord?.grammarTag && (
              <span className="rounded-full bg-violet-500/25 px-2.5 py-0.5 text-violet-200">
                {currentWord.grammarTag}
              </span>
            )}
          </div>
          {currentWord && (
            <DirectionalText
              lang={language}
              isRtl={currentWord.isRtl}
              as="div"
              className="text-2xl font-black tracking-tight text-white sm:text-3xl"
            >
              {currentWord.word}
            </DirectionalText>
          )}
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              ref={timerBarRef}
              data-urgent="0"
              style={{ transform: 'scaleX(1)', transformOrigin: 'left center' }}
              className="h-full w-full bg-gradient-to-r from-cyan-400 via-indigo-400 to-violet-400 transition-colors data-[urgent=1]:from-rose-500 data-[urgent=1]:via-orange-500 data-[urgent=1]:to-amber-400"
            />
          </div>
        </div>

        {toast && (
          <div
            key={toast.id}
            className={`rounded-full border px-4 py-1 text-xs font-extrabold tracking-wide shadow-lg backdrop-blur-md sm:text-sm ${
              toast.ok
                ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-100'
                : 'border-rose-400/60 bg-rose-600/35 text-rose-100'
            }`}
          >
            {toast.text}
          </div>
        )}
      </div>

      {/* Bottom 4 answer buttons */}
      <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-slate-950/95 via-slate-950/65 to-transparent px-3 pb-4 pt-8 sm:px-6 sm:pb-6">
        <div className="mx-auto grid max-w-4xl grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          {options.map((opt, idx) => {
            const isPicked = pickedBtn?.id === opt.id;
            const revealCorrect = Boolean(pickedBtn && !pickedBtn.ok && currentWord && opt.id === currentWord.id);
            const cls = isPicked
              ? pickedBtn.ok
                ? 'border-emerald-400 bg-emerald-500/35 text-emerald-100 shadow-[0_0_22px_rgba(16,185,129,0.5)]'
                : 'border-rose-400 bg-rose-600/45 text-rose-100 shadow-[0_0_22px_rgba(244,63,94,0.5)]'
              : revealCorrect
                ? 'border-emerald-400/80 bg-emerald-500/25 text-emerald-100'
                : 'border-white/20 bg-slate-900/80 text-white hover:border-cyan-400/70 hover:bg-slate-800/90 active:scale-[0.98]';
            return (
              <button
                key={opt.id}
                type="button"
                disabled={buttonsLocked || paused}
                onClick={() => answerRef.current?.(idx)}
                className={`relative flex min-h-[58px] items-center justify-center rounded-xl border px-3 py-3 text-center text-sm font-bold backdrop-blur-md transition sm:min-h-[64px] sm:text-base ${cls} disabled:opacity-65`}
              >
                <span className="absolute left-2 top-2 hidden h-5 w-5 items-center justify-center rounded border border-white/20 bg-white/10 text-[11px] font-extrabold text-cyan-200 sm:flex">
                  {idx + 1}
                </span>
                <span className="px-1.5 leading-snug sm:pl-5">{opt.meaningTr}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default Tower3DGame;
