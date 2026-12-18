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

const STAR_COUNT = 720;
const ASTEROID_SPAWN_Z = -28;
const ASTEROID_IMPACT_Z = 5.5;
const ASTEROID_DANGER_Z = -4.5;
const BASE_SPEED = 4.2;
const MAX_SPEED = 7.8;
const LASER_DURATION = 0.18;
const RESPAWN_DELAY = 0.48;
const MAX_LIVES = 3;
const PARTICLE_COUNT = 38;
const UP_VEC = new THREE.Vector3(0, 1, 0);
const LASER_ORIGIN = new THREE.Vector3(0, -2.8, 5);

interface ExplosionParticle {
  mesh: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
  maxLife: number;
}

interface FeedbackToast {
  id: number;
  text: string;
  ok: boolean;
}

interface LiveState {
  queue: ArcadeWord[];
  waveIdx: number;
  options: ArcadeWord[];
  asteroidActive: boolean;
  respawnTimer: number;
  laserTimer: number;
  flashLightTimer: number;
  spinX: number;
  spinY: number;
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

function createRockyAsteroidGeometry(radius: number): THREE.IcosahedronGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 0);
  const pos = geo.attributes.position;
  const scaleByVertex = new Map<string, number>();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
    let factor = scaleByVertex.get(key);
    if (factor === undefined) {
      // Deterministic rocky perturbation so shared vertices remain watertight
      const hash = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
      const frac = hash - Math.floor(hash);
      factor = 0.78 + frac * 0.42;
      scaleByVertex.set(key, factor);
    }
    pos.setXYZ(i, x * factor, y * factor, z * factor);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function disposeSceneResources(
  scene: THREE.Scene,
  extraGeometries: THREE.BufferGeometry[],
  extraMaterials: THREE.Material[],
): void {
  const geometries = new Set<THREE.BufferGeometry>(extraGeometries);
  const materials = new Set<THREE.Material>(extraMaterials);
  const textures = new Set<THREE.Texture>();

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

export function Meteor3DGame(props: ArcadeGameProps) {
  const { words, language, paused, difficulty, onHudChange, onFinish } = props;
  const [webglFailed, setWebglFailed] = useState<boolean>(() => !isWebGLAvailable());
  const [currentWord, setCurrentWord] = useState<ArcadeWord | null>(null);
  const [options, setOptions] = useState<ArcadeWord[]>([]);
  const [buttonsLocked, setButtonsLocked] = useState(false);
  const [wrongBtnId, setWrongBtnId] = useState<string | null>(null);
  const [hitBtnId, setHitBtnId] = useState<string | null>(null);
  const [flash, setFlash] = useState<'ok' | 'bad' | null>(null);
  const [toast, setToast] = useState<FeedbackToast | null>(null);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLDivElement | null>(null);
  const dangerBarRef = useRef<HTMLDivElement | null>(null);

  const pausedRef = useRef(paused);
  const speedMultRef = useRef(speedMultiplier(difficulty));
  const wordsRef = useRef(words);
  const onHudChangeRef = useRef(onHudChange);
  const onFinishRef = useRef(onFinish);
  const answerHandlerRef = useRef<((optionIndex: number) => void) | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const btnTimerRef = useRef<number | null>(null);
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
    renderer.toneMappingExposure = 1.15;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040714);

    const camera = new THREE.PerspectiveCamera(58, initial.w / initial.h, 0.1, 200);
    camera.position.set(0, 0, 8);
    camera.lookAt(0, 0, -20);

    // Lighting
    const ambient = new THREE.AmbientLight(0x475569, 0.75);
    scene.add(ambient);
    const dirLight = new THREE.DirectionalLight(0xfef08a, 1.15);
    dirLight.position.set(8, 10, 10);
    scene.add(dirLight);
    const warmLight = new THREE.PointLight(0xf97316, 4.8, 50);
    warmLight.position.set(-10, -4, 4);
    scene.add(warmLight);
    const cyanLight = new THREE.PointLight(0x22d3ee, 4.8, 50);
    cyanLight.position.set(10, 6, 4);
    scene.add(cyanLight);
    const flashLight = new THREE.PointLight(0x34d399, 0, 35);
    scene.add(flashLight);

    // Starfield
    const starPositions = new Float32Array(STAR_COUNT * 3);
    const starColors = new Float32Array(STAR_COUNT * 3);
    const starTintA = new THREE.Color(0xffffff);
    const starTintB = new THREE.Color(0xbae6fd);
    const starTintC = new THREE.Color(0xfde68a);
    for (let i = 0; i < STAR_COUNT; i++) {
      starPositions[i * 3] = (Math.random() * 2 - 1) * 48;
      starPositions[i * 3 + 1] = (Math.random() * 2 - 1) * 32;
      starPositions[i * 3 + 2] = -110 + Math.random() * 120;
      const r = Math.random();
      const c = r < 0.7 ? starTintA : r < 0.88 ? starTintB : starTintC;
      starColors[i * 3] = c.r;
      starColors[i * 3 + 1] = c.g;
      starColors[i * 3 + 2] = c.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.22,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      sizeAttenuation: true,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Asteroid group
    const asteroidGroup = new THREE.Group();
    scene.add(asteroidGroup);

    const asteroidGeo = createRockyAsteroidGeometry(1.15);
    const asteroidMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.78,
      metalness: 0.28,
      flatShading: true,
      emissive: 0x1e293b,
      emissiveIntensity: 0.4,
    });
    const asteroidMesh = new THREE.Mesh(asteroidGeo, asteroidMat);
    asteroidGroup.add(asteroidMesh);

    // Subtle target lock ring around active asteroid
    const ringGeo = new THREE.TorusGeometry(1.68, 0.04, 8, 40);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.65,
    });
    const targetRing = new THREE.Mesh(ringGeo, ringMat);
    asteroidGroup.add(targetRing);

    // Laser beam (core + outer glow)
    const laserGroup = new THREE.Group();
    laserGroup.visible = false;
    scene.add(laserGroup);

    const laserCoreGeo = new THREE.CylinderGeometry(0.055, 0.13, 1, 8);
    const laserCoreMat = new THREE.MeshBasicMaterial({
      color: 0x6ee7b7,
      transparent: true,
      opacity: 0.95,
    });
    const laserCore = new THREE.Mesh(laserCoreGeo, laserCoreMat);
    laserGroup.add(laserCore);

    const laserGlowGeo = new THREE.CylinderGeometry(0.16, 0.28, 1, 8);
    const laserGlowMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.35,
    });
    const laserGlow = new THREE.Mesh(laserGlowGeo, laserGlowMat);
    laserGroup.add(laserGlow);

    // Explosion particle pool
    const particleGeo = new THREE.IcosahedronGeometry(0.16, 0);
    const particles: ExplosionParticle[] = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(particleGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      particles.push({ mesh, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, life: 0, maxLife: 0.55 });
    }

    const spawnExplosion = (pos: THREE.Vector3, isPlayerKill: boolean) => {
      const palette = isPlayerKill
        ? [0x34d399, 0x22d3ee, 0xfbbf24, 0xf97316, 0x94a3b8]
        : [0xf43f5e, 0xf97316, 0xfef08a, 0xfb7185];
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.mesh.visible = true;
        p.mesh.position.copy(pos);
        p.mesh.scale.setScalar(0.65 + Math.random() * 1.1);
        p.mesh.material.color.setHex(palette[i % palette.length]);
        p.mesh.material.opacity = 1;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const speed = 3.2 + Math.random() * 9.5;
        p.vx = Math.sin(phi) * Math.cos(theta) * speed;
        p.vy = Math.sin(phi) * Math.sin(theta) * speed;
        p.vz = Math.cos(phi) * speed;
        p.rx = (Math.random() - 0.5) * 14;
        p.ry = (Math.random() - 0.5) * 14;
        p.maxLife = 0.42 + Math.random() * 0.3;
        p.life = p.maxLife;
      }
      flashLight.position.copy(pos);
      flashLight.color.setHex(isPlayerKill ? 0x34d399 : 0xf43f5e);
      flashLight.intensity = 18;
      state.flashLightTimer = 0.22;
    };

    const fireLaser = (targetPos: THREE.Vector3) => {
      const mid = new THREE.Vector3().addVectors(LASER_ORIGIN, targetPos).multiplyScalar(0.5);
      const dir = new THREE.Vector3().subVectors(targetPos, LASER_ORIGIN);
      const dist = dir.length();
      laserGroup.position.copy(mid);
      laserGroup.scale.set(1, dist, 1);
      laserGroup.quaternion.setFromUnitVectors(UP_VEC, dir.normalize());
      laserGroup.visible = true;
      laserCoreMat.opacity = 0.95;
      laserGlowMat.opacity = 0.38;
      state.laserTimer = LASER_DURATION;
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
      flashTimerRef.current = window.setTimeout(() => setFlash(null), 250);
    };

    const setLabelVisible = (visible: boolean) => {
      const el = labelRef.current;
      if (el) el.style.opacity = visible ? '1' : '0';
    };

    const state: LiveState = {
      queue,
      waveIdx: 0,
      options: [],
      asteroidActive: false,
      respawnTimer: 0,
      laserTimer: 0,
      flashLightTimer: 0,
      spinX: 0.7,
      spinY: 1.1,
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
    };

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

    const finishGame = () => {
      if (state.finished) return;
      state.finished = true;
      state.asteroidActive = false;
      asteroidGroup.visible = false;
      setLabelVisible(false);
      setButtonsLocked(true);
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

    const spawnWave = (idx: number) => {
      const target = state.queue[idx];
      if (!target) return;
      const picked = pickOptions(pool, target, 4);
      state.options = picked;
      state.asteroidActive = true;
      state.spinX = (Math.random() > 0.5 ? 1 : -1) * (0.55 + Math.random() * 0.8);
      state.spinY = (Math.random() > 0.5 ? 1 : -1) * (0.7 + Math.random() * 1.0);

      asteroidGroup.position.set(
        (Math.random() * 2 - 1) * 3.2,
        0.6 + Math.random() * 2.2,
        ASTEROID_SPAWN_Z,
      );
      asteroidGroup.visible = true;
      ringMat.color.setHex(0x22d3ee);
      asteroidMat.emissive.setHex(0x1e293b);
      setLabelVisible(true);

      setCurrentWord(target);
      setOptions(picked);
      setButtonsLocked(false);
      setWrongBtnId(null);
      setHitBtnId(null);
      pushHud(false);
    };

    const recordWrongWord = (word: ArcadeWord) => {
      if (!state.wrongWords.some((w) => w.id === word.id)) {
        state.wrongWords.push(word);
      }
    };

    const handleAsteroidImpact = () => {
      const target = state.queue[state.waveIdx];
      if (!target) return;
      state.asteroidActive = false;
      asteroidGroup.visible = false;
      setLabelVisible(false);
      setButtonsLocked(true);

      spawnExplosion(asteroidGroup.position, false);
      soundEngine.explosion();
      soundEngine.hit();
      triggerFlash('bad');
      showToast(`Çarpma! (${target.meaningTr})`, false);

      state.combo = 0;
      state.lives = Math.max(0, state.lives - 1);
      recordWrongWord(target);
      state.shakeTimer = 0.34;
      state.shakeIntensity = 0.36;

      if (state.lives <= 0 || state.waveIdx + 1 >= state.queue.length) {
        finishGame();
        return;
      }

      state.waveIdx += 1;
      state.respawnTimer = RESPAWN_DELAY;
      pushHud(false);
    };

    const handleAnswer = (optionIndex: number) => {
      if (pausedRef.current || state.finished || !state.asteroidActive) return;
      const target = state.queue[state.waveIdx];
      const chosen = state.options[optionIndex];
      if (!target || !chosen) return;

      if (chosen.id === target.id) {
        // Correct! Fire laser & destroy asteroid
        state.asteroidActive = false;
        setButtonsLocked(true);
        setHitBtnId(chosen.id);
        setLabelVisible(false);

        const pos = asteroidGroup.position.clone();
        fireLaser(pos);
        spawnExplosion(pos, true);
        asteroidGroup.visible = false;

        soundEngine.laser();
        soundEngine.explosion();

        state.combo += 1;
        state.maxCombo = Math.max(state.maxCombo, state.combo);
        const mult = state.combo >= 5 ? 3 : state.combo >= 3 ? 2 : 1;
        const pts = 100 * mult;
        state.score += pts;
        state.correctIds.push(target.id);
        state.shakeTimer = 0.16;
        state.shakeIntensity = 0.14;

        triggerFlash('ok');
        showToast(mult > 1 ? `+${pts}  x${mult}` : `+${pts}`, true);

        if (state.waveIdx + 1 >= state.queue.length) {
          finishGame();
          return;
        }

        state.waveIdx += 1;
        state.respawnTimer = RESPAWN_DELAY;
        pushHud(false);
      } else {
        // Wrong button press
        soundEngine.wrong();
        triggerFlash('bad');
        setWrongBtnId(chosen.id);
        if (btnTimerRef.current !== null) window.clearTimeout(btnTimerRef.current);
        btnTimerRef.current = window.setTimeout(() => setWrongBtnId(null), 350);

        state.combo = 0;
        state.lives = Math.max(0, state.lives - 1);
        recordWrongWord(target);
        state.shakeTimer = 0.24;
        state.shakeIntensity = 0.24;
        showToast('Yanlış!', false);

        // Nudge asteroid slightly closer (keep just short of instant double-hit)
        asteroidGroup.position.z = Math.min(ASTEROID_IMPACT_Z - 0.35, asteroidGroup.position.z + 2.1);

        if (state.lives <= 0) {
          spawnExplosion(asteroidGroup.position, false);
          finishGame();
          return;
        }
        pushHud(false);
      }
    };

    answerHandlerRef.current = handleAnswer;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < state.options.length) {
          e.preventDefault();
          handleAnswer(idx);
        }
      }
    };

    let viewW = initial.w;
    let viewH = initial.h;
    const onResize = () => {
      const { w, h } = getSize();
      viewW = w;
      viewH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);

    // Start wave 0
    spawnWave(0);

    const projVec = new THREE.Vector3();
    let rafId = 0;
    let lastTime = performance.now();

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (!pausedRef.current) {
        // Drift starfield slowly
        const posAttr = starGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < STAR_COUNT; i++) {
          let z = posAttr.getZ(i) + 2.8 * dt;
          if (z > 10) z -= 120;
          posAttr.setZ(i, z);
        }
        posAttr.needsUpdate = true;

        if (!state.finished) {
          state.elapsed += dt;
          const sec = Math.floor(state.elapsed);
          if (sec !== state.lastReportedSec) {
            state.lastReportedSec = sec;
            onHudChangeRef.current({ elapsedSec: sec });
          }

          if (state.asteroidActive) {
            const waveRatio = state.queue.length > 1 ? state.waveIdx / (state.queue.length - 1) : 0;
            const speed = (BASE_SPEED + waveRatio * (MAX_SPEED - BASE_SPEED)) * speedMultRef.current;
            asteroidGroup.position.z += speed * dt;
            asteroidMesh.rotation.x += state.spinX * dt;
            asteroidMesh.rotation.y += state.spinY * dt;

            // Keep target ring facing camera
            targetRing.quaternion.copy(camera.quaternion);
            const isDanger = asteroidGroup.position.z >= ASTEROID_DANGER_Z;
            const pulse = 1 + Math.sin(state.elapsed * (isDanger ? 14 : 4.5)) * (isDanger ? 0.1 : 0.04);
            targetRing.scale.setScalar(pulse);
            ringMat.color.setHex(isDanger ? 0xf43f5e : 0x22d3ee);
            asteroidMat.emissive.setHex(isDanger ? 0x7f1d1d : 0x1e293b);

            // Project 3D asteroid label to 2D screen space via direct DOM ref
            const labelEl = labelRef.current;
            if (labelEl) {
              projVec.copy(asteroidGroup.position);
              projVec.y += 1.65;
              projVec.project(camera);
              const rawX = (projVec.x * 0.5 + 0.5) * viewW;
              const rawY = (-projVec.y * 0.5 + 0.5) * viewH;
              const padX = Math.min(115, viewW * 0.28);
              const px = THREE.MathUtils.clamp(rawX, padX, viewW - padX);
              const py = THREE.MathUtils.clamp(rawY, 72, Math.max(120, viewH - 195));
              labelEl.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -100%)`;
              labelEl.dataset.danger = isDanger ? '1' : '0';
              labelEl.style.opacity = '1';
            }

            const barEl = dangerBarRef.current;
            if (barEl) {
              const distProgress = THREE.MathUtils.clamp(
                (asteroidGroup.position.z - ASTEROID_SPAWN_Z) / (ASTEROID_IMPACT_Z - ASTEROID_SPAWN_Z),
                0,
                1,
              );
              barEl.style.transform = `scaleX(${distProgress.toFixed(3)})`;
            }

            if (asteroidGroup.position.z >= ASTEROID_IMPACT_Z) {
              handleAsteroidImpact();
            }
          } else if (state.respawnTimer > 0) {
            state.respawnTimer -= dt;
            if (state.respawnTimer <= 0 && !state.finished) {
              spawnWave(state.waveIdx);
            }
          }
        }

        // Laser fade
        if (state.laserTimer > 0) {
          state.laserTimer -= dt;
          if (state.laserTimer <= 0) {
            laserGroup.visible = false;
          } else {
            const ratio = state.laserTimer / LASER_DURATION;
            laserCoreMat.opacity = ratio * 0.95;
            laserGlowMat.opacity = ratio * 0.38;
          }
        }

        // Explosion flash light fade
        if (state.flashLightTimer > 0) {
          state.flashLightTimer = Math.max(0, state.flashLightTimer - dt);
          flashLight.intensity = 18 * (state.flashLightTimer / 0.22);
        }

        // Explosion particles
        for (const p of particles) {
          if (p.life <= 0) continue;
          p.life -= dt;
          if (p.life <= 0) {
            p.mesh.visible = false;
            continue;
          }
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          p.mesh.rotation.x += p.rx * dt;
          p.mesh.rotation.y += p.ry * dt;
          const ratio = p.life / p.maxLife;
          p.mesh.material.opacity = ratio;
          p.mesh.scale.setScalar(0.2 + ratio * 0.95);
        }

        // Camera shake
        if (state.shakeTimer > 0) {
          state.shakeTimer = Math.max(0, state.shakeTimer - dt);
          const mag = state.shakeIntensity * (state.shakeTimer / 0.34);
          camera.position.set(
            (Math.random() * 2 - 1) * mag,
            (Math.random() * 2 - 1) * mag,
            8,
          );
        } else {
          camera.position.set(0, 0, 8);
        }
      }

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      answerHandlerRef.current = null;
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      if (btnTimerRef.current !== null) window.clearTimeout(btnTimerRef.current);

      disposeSceneResources(
        scene,
        [starGeo, asteroidGeo, ringGeo, laserCoreGeo, laserGlowGeo, particleGeo],
        [starMat, asteroidMat, ringMat, laserCoreMat, laserGlowMat],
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

  return (
    <div
      ref={wrapperRef}
      className="relative h-full w-full overflow-hidden select-none touch-none bg-slate-950"
    >
      <div ref={canvasHostRef} className="absolute inset-0" />

      {/* Screen flash vignette */}
      <div
        className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${
          flash === 'ok'
            ? 'opacity-100 shadow-[inset_0_0_90px_rgba(52,211,153,0.5)]'
            : flash === 'bad'
              ? 'opacity-100 bg-rose-600/25 shadow-[inset_0_0_120px_rgba(244,63,94,0.85)]'
              : 'opacity-0'
        }`}
      />

      {/* Top feedback toast */}
      {toast && (
        <div className="pointer-events-none absolute inset-x-0 top-4 z-20 flex justify-center px-3">
          <div
            key={toast.id}
            className={`rounded-full border px-4 py-1.5 text-sm font-extrabold tracking-wide shadow-lg backdrop-blur ${
              toast.ok
                ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                : 'border-rose-400/60 bg-rose-500/35 text-rose-100'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      {/* Projected 3D asteroid label (updated via direct DOM ref at 60 FPS) */}
      <div
        ref={labelRef}
        data-danger="0"
        style={{ opacity: 0, willChange: 'transform' }}
        className="pointer-events-none absolute left-0 top-0 z-10 min-w-[140px] max-w-[260px] overflow-hidden rounded-2xl border-2 border-cyan-400/70 bg-slate-950/82 px-4 py-2.5 text-center shadow-[0_0_24px_rgba(34,211,238,0.28)] backdrop-blur-md transition-[border-color,background-color,box-shadow] duration-150 data-[danger=1]:border-rose-400 data-[danger=1]:bg-rose-950/88 data-[danger=1]:shadow-[0_0_30px_rgba(244,63,94,0.55)]"
      >
        {currentWord?.grammarTag && (
          <span className="mb-1 inline-block rounded-full bg-cyan-500/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-200">
            {currentWord.grammarTag}
          </span>
        )}
        {currentWord && (
          <DirectionalText
            lang={language}
            isRtl={currentWord.isRtl}
            as="div"
            className="text-xl font-extrabold leading-tight tracking-tight text-white sm:text-2xl"
          >
            {currentWord.word}
          </DirectionalText>
        )}
        {/* Proximity bar */}
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/15">
          <div
            ref={dangerBarRef}
            style={{ transform: 'scaleX(0)', transformOrigin: 'left center' }}
            className="h-full w-full bg-gradient-to-r from-cyan-400 via-amber-400 to-rose-500"
          />
        </div>
      </div>

      {/* Bottom 4 responsive answer buttons */}
      <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-slate-950/95 via-slate-950/65 to-transparent px-3 pb-4 pt-8 sm:px-6 sm:pb-6">
        <div className="mx-auto grid max-w-4xl grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          {options.map((opt, idx) => {
            const isWrong = wrongBtnId === opt.id;
            const isHit = hitBtnId === opt.id;
            const btnStyle = isHit
              ? 'border-emerald-400 bg-emerald-500/35 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.45)]'
              : isWrong
                ? 'border-rose-400 bg-rose-600/45 text-rose-100 shadow-[0_0_20px_rgba(244,63,94,0.45)]'
                : 'border-white/20 bg-slate-900/80 text-white hover:border-cyan-400/70 hover:bg-slate-800/90 active:scale-[0.98]';
            return (
              <button
                key={opt.id}
                type="button"
                disabled={buttonsLocked || paused}
                onClick={() => answerHandlerRef.current?.(idx)}
                className={`group relative flex min-h-[58px] items-center justify-center rounded-xl border px-3 py-3 text-center text-sm font-bold backdrop-blur-md transition sm:min-h-[64px] sm:text-base ${btnStyle} disabled:opacity-60`}
              >
                <span className="absolute left-2 top-2 hidden h-5 w-5 items-center justify-center rounded border border-white/20 bg-white/10 text-[11px] font-extrabold text-cyan-200 sm:flex">
                  {idx + 1}
                </span>
                <span className="px-2 leading-snug sm:pl-5">{opt.meaningTr}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default Meteor3DGame;
