import type { ArcadeGameType, GameDifficulty, TargetLang } from '../api/types';

export interface ArcadeWord {
  id: string;
  word: string;
  meaningTr: string;
  exampleSentence?: string;
  grammarTag?: string | null;
  isRtl: boolean;
}

export interface ArcadeHudState {
  lives: number;
  maxLives: number;
  score: number;
  combo: number;
  maxCombo: number;
  elapsedSec: number;
  paused: boolean;
  finished: boolean;
  progressLabel?: string;
}

export interface ArcadeFinishPayload {
  score: number;
  maxCombo: number;
  stars: number; // 0..3
  correctWordIds: string[];
  wrongWords: ArcadeWord[];
  durationSeconds: number;
  victory: boolean;
}

export interface ArcadeGameProps {
  words: ArcadeWord[];
  language: TargetLang;
  paused: boolean;
  difficulty?: GameDifficulty;
  onHudChange: (patch: Partial<ArcadeHudState>) => void;
  onFinish: (payload: ArcadeFinishPayload) => void;
}

export function speedMultiplier(difficulty: GameDifficulty = 'Normal'): number {
  if (difficulty === 'Easy') return 0.78;
  if (difficulty === 'Hard') return 1.28;
  return 1.0;
}

export const ARCADE_TITLES: Record<ArcadeGameType, string> = {
  Runner3D: '3D Kelime Koşucusu',
  Meteor3D: '3D Meteor Savunması',
  Tower3D: '3D Kelime Kulesi',
  BossBattle2D: 'Ünite Boss Savaşı',
  BubbleRush2D: 'Balon Patlatma',
  SentenceBridge2D: 'Cümle Köprüsü',
  SpellingBlitz2D: 'Harf Fırtınası',
  MemoryFlip2D: 'Hafıza Kartları',
};

export function shuffle<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function pickOptions(words: ArcadeWord[], target: ArcadeWord, count: number): ArcadeWord[] {
  const others = shuffle(words.filter((w) => w.id !== target.id && w.meaningTr !== target.meaningTr));
  const unique: ArcadeWord[] = [target];
  for (const o of others) {
    if (unique.length >= count) break;
    if (!unique.some((u) => u.meaningTr === o.meaningTr)) unique.push(o);
  }
  return shuffle(unique);
}

export function computeStars(correct: number, total: number, livesLeft: number): number {
  if (total <= 0) return livesLeft > 0 ? 1 : 0;
  const pct = (correct / total) * 100;
  if (pct >= 85 && livesLeft >= 2) return 3;
  if (pct >= 60 && livesLeft >= 1) return 2;
  if (correct >= 2 || pct >= 35) return 1;
  return 0;
}
