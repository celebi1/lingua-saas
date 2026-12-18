import { useEffect, useState } from 'react';
import { DirectionalText } from '../components/DirectionalText';
import { soundEngine } from './soundEngine';
import { computeStars, pickOptions, shuffle, type ArcadeGameProps, type ArcadeWord } from './types';

/** Lightweight 2D fallback used automatically when a device/WebView lacks WebGL support. */
export function Fallback2DQuiz({ words, language, paused, onHudChange, onFinish }: ArcadeGameProps) {
  const [queue] = useState<ArcadeWord[]>(() => shuffle(words).slice(0, Math.min(12, words.length)));
  const [idx, setIdx] = useState(0);
  const [options, setOptions] = useState<ArcadeWord[]>(() => (queue[0] ? pickOptions(words, queue[0], 4) : []));
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctIds, setCorrectIds] = useState<string[]>([]);
  const [wrongWords, setWrongWords] = useState<ArcadeWord[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [feedback, setFeedback] = useState<{ id: string; ok: boolean } | null>(null);

  const current = queue[idx];

  useEffect(() => {
    if (paused) return;
    const t = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [paused]);

  useEffect(() => {
    onHudChange({ lives, maxLives: 3, score, combo, maxCombo, elapsedSec: elapsed, progressLabel: `${Math.min(idx + 1, queue.length)} / ${queue.length}` });
  }, [lives, score, combo, maxCombo, elapsed, idx, queue.length, onHudChange]);

  function finish(nextLives: number, nextScore: number, nextMaxCombo: number, nextCorrect: string[], nextWrong: ArcadeWord[]) {
    const victory = nextLives > 0;
    if (victory) soundEngine.victory();
    onFinish({
      score: nextScore,
      maxCombo: nextMaxCombo,
      stars: computeStars(nextCorrect.length, nextCorrect.length + nextWrong.length, nextLives),
      correctWordIds: nextCorrect,
      wrongWords: nextWrong,
      durationSeconds: elapsed,
      victory,
    });
  }

  function pick(opt: ArcadeWord) {
    if (!current || paused || feedback) return;
    const ok = opt.id === current.id;
    setFeedback({ id: opt.id, ok });
    const nextCombo = ok ? combo + 1 : 0;
    const nextMaxCombo = Math.max(maxCombo, nextCombo);
    const mult = nextCombo >= 5 ? 3 : nextCombo >= 3 ? 2 : 1;
    const nextScore = ok ? score + 100 * mult : score;
    const nextLives = ok ? lives : lives - 1;
    const nextCorrect = ok ? [...correctIds, current.id] : correctIds;
    const nextWrong = ok ? wrongWords : [...wrongWords.filter((w) => w.id !== current.id), current];

    if (ok) {
      if (nextCombo >= 3) soundEngine.combo(mult);
      else soundEngine.correct();
    } else {
      soundEngine.wrong();
    }

    setScore(nextScore);
    setCombo(nextCombo);
    setMaxCombo(nextMaxCombo);
    setLives(nextLives);
    setCorrectIds(nextCorrect);
    setWrongWords(nextWrong);

    window.setTimeout(() => {
      setFeedback(null);
      if (nextLives <= 0 || idx + 1 >= queue.length) {
        finish(nextLives, nextScore, nextMaxCombo, nextCorrect, nextWrong);
      } else {
        const nextIdx = idx + 1;
        setIdx(nextIdx);
        setOptions(pickOptions(words, queue[nextIdx], 4));
      }
    }, 450);
  }

  if (!current) return null;

  return (
    <div className="flex h-full flex-col items-center justify-center bg-gradient-to-b from-slate-900 to-indigo-950 p-6 text-white">
      <p className="mb-3 rounded-full bg-white/10 px-3 py-1 text-xs text-indigo-200">
        WebGL desteklenmediği için 2D güvenli modda çalışıyor
      </p>
      <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-white/10 p-6 text-center backdrop-blur">
        {current.grammarTag && (
          <span className="mb-2 inline-block rounded bg-indigo-500/40 px-2 py-0.5 text-xs">{current.grammarTag}</span>
        )}
        <DirectionalText lang={language} isRtl={current.isRtl} as="div" className="text-3xl font-extrabold tracking-tight">
          {current.word}
        </DirectionalText>
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {options.map((opt) => {
            const isPicked = feedback?.id === opt.id;
            const cls = isPicked
              ? feedback.ok
                ? 'border-emerald-400 bg-emerald-600'
                : 'border-rose-400 bg-rose-600'
              : feedback && opt.id === current.id
                ? 'border-emerald-400 bg-emerald-600/70'
                : 'border-white/20 bg-white/10 hover:bg-white/20';
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => pick(opt)}
                className={`rounded-xl border px-4 py-3 text-base font-semibold transition ${cls}`}
              >
                {opt.meaningTr}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
