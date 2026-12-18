import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, RotateCcw, Trophy, Volume2, XCircle } from 'lucide-react';
import { api, getErrorMessage, mediaUrl } from '../../api/client';
import type { GameSessionDto, SessionResultDto } from '../../api/types';
import { DirectionalText } from '../../components/DirectionalText';
import { Alert, Badge, Button, Card } from '../../components/Ui';

interface AnswerPayload {
  itemId: string;
  answer?: string;
  rating?: number;
  timeMs?: number;
}

const TTS_LANG: Record<string, string> = {
  EN: 'en-US',
  DE: 'de-DE',
  FR: 'fr-FR',
  RU: 'ru-RU',
  AR: 'ar-SA',
  ES: 'es-ES',
};

export function GamePlayer({
  session,
  onExit,
}: {
  session: GameSessionDto;
  onExit: (completed: boolean) => void;
}) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<AnswerPayload[]>([]);
  const [result, setResult] = useState<SessionResultDto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mode-specific state
  const [flipped, setFlipped] = useState(false);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [elapsedSec, setElapsedSec] = useState(0);
  const qStartRef = useRef<number>(Date.now());
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const q = session.questions[index];

  useEffect(() => {
    qStartRef.current = Date.now();
    setFlipped(false);
    setSelectedIndices([]);
  }, [index]);

  useEffect(() => {
    if (result || session.mode !== 'MatchBlitz') return;
    const t = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [result, session.mode]);

  function playAudio() {
    if (!q) return;
    if (q.audioUrl) {
      if (!audioRef.current) audioRef.current = new Audio();
      audioRef.current.src = mediaUrl(q.audioUrl);
      void audioRef.current.play().catch(() => speakFallback());
    } else {
      speakFallback();
    }
  }

  function speakFallback() {
    const text = q?.ttsText ?? q?.prompt;
    if (!text || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = TTS_LANG[session.language] ?? 'en-US';
    window.speechSynthesis.speak(u);
  }

  async function recordAndNext(entry: Omit<AnswerPayload, 'itemId' | 'timeMs'>) {
    if (!q) return;
    const timeMs = Math.max(0, Date.now() - qStartRef.current);
    const nextAnswers = [...answers, { itemId: q.itemId, timeMs, ...entry }];
    setAnswers(nextAnswers);

    if (index + 1 < session.questions.length) {
      setIndex(index + 1);
    } else {
      setSubmitting(true);
      setError(null);
      try {
        const res = await api.post<SessionResultDto>(`/games/sessions/${session.sessionId}/complete`, {
          answers: nextAnswers,
        });
        setResult(res.data);
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setSubmitting(false);
      }
    }
  }

  if (result) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <Card className="p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Trophy className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">Oturum Tamamlandı!</h2>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Badge tone="indigo">%{result.successPercent} Başarı</Badge>
            <Badge tone="emerald">+{result.xp} XP</Badge>
            <Badge tone="slate">{result.correctCount}/{result.itemCount} Doğru</Badge>
            {result.passed !== null && (
              <Badge tone={result.passed ? 'emerald' : 'rose'}>
                {result.passed ? 'Görev Geçildi' : `Gerekli: %${result.requiredPercent}`}
              </Badge>
            )}
          </div>
          <Button className="mt-5" onClick={() => onExit(true)}>Oyunlara Dön</Button>
        </Card>

        <Card className="divide-y divide-slate-100">
          {result.items.map((it) => (
            <div key={it.orderNo} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
              <div className="flex items-start gap-2.5">
                {it.isCorrect ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                )}
                <div>
                  <p className="font-medium text-slate-900">
                    <DirectionalText lang={session.language}>{it.correctAnswer}</DirectionalText>
                  </p>
                  {!it.isCorrect && it.yourAnswer && (
                    <p className="text-xs text-rose-600">Cevabın: {it.yourAnswer}</p>
                  )}
                  {it.explanation && <p className="mt-0.5 text-xs text-slate-500">{it.explanation}</p>}
                </div>
              </div>
              <span className="text-xs text-slate-400">#{it.orderNo}</span>
            </div>
          ))}
        </Card>
      </div>
    );
  }

  if (!q) return null;

  const progress = Math.round(((index + 1) / session.questions.length) * 100);
  const tokens = q.tokens ?? [];
  const builtTokens = selectedIndices.map((i) => tokens[i]);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Button size="sm" variant="secondary" onClick={() => onExit(false)}>
          <ArrowLeft className="h-4 w-4" /> Çık
        </Button>
        <div className="flex-1">
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
        <span className="text-xs font-semibold text-slate-600">
          {index + 1} / {session.questions.length}
          {session.mode === 'MatchBlitz' ? ` · ${elapsedSec}s` : ''}
        </span>
      </div>

      {error && <Alert>{error}</Alert>}

      <Card className="p-6">
        {session.mode === 'Flashcards' && (
          <div className="space-y-5 text-center">
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="flex min-h-48 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/30 p-6 transition-colors hover:bg-indigo-50/60"
            >
              {!flipped ? (
                <>
                  <DirectionalText lang={session.language} isRtl={q.isRtl} as="p" className="text-3xl font-bold text-slate-900">
                    {q.prompt}
                  </DirectionalText>
                  {q.grammarTag && <Badge tone="indigo" className="mt-2">{q.grammarTag}</Badge>}
                  <span className="mt-4 inline-flex items-center gap-1 text-xs text-slate-400">
                    <RotateCcw className="h-3.5 w-3.5" /> Çevirmek için dokun
                  </span>
                </>
              ) : (
                <>
                  <p className="text-2xl font-bold text-indigo-700">{q.back}</p>
                  {q.hint && (
                    <DirectionalText lang={session.language} isRtl={q.isRtl} as="p" className="mt-3 text-sm text-slate-600">
                      {q.hint}
                    </DirectionalText>
                  )}
                </>
              )}
            </button>

            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Bilmedim', rating: 1, cls: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100' },
                { label: 'Zor', rating: 2, cls: 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100' },
                { label: 'İyi', rating: 4, cls: 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100' },
                { label: 'Kolay', rating: 5, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100' },
              ].map((btn) => (
                <button
                  key={btn.rating}
                  type="button"
                  disabled={submitting}
                  onClick={() => void recordAndNext({ rating: btn.rating })}
                  className={`rounded-xl border py-2.5 text-xs font-semibold transition-colors ${btn.cls}`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {session.mode === 'MatchBlitz' && (
          <div className="space-y-5">
            <div className="text-center">
              <p className="text-xs text-slate-500">Doğru Türkçe anlamı seç</p>
              <DirectionalText lang={session.language} isRtl={q.isRtl} as="p" className="mt-2 text-3xl font-bold text-slate-900">
                {q.prompt}
              </DirectionalText>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(q.options ?? []).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  disabled={submitting}
                  onClick={() => void recordAndNext({ answer: opt })}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 hover:border-indigo-400 hover:bg-indigo-50/50"
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        )}

        {session.mode === 'SentenceBuilder' && (
          <div className="space-y-5">
            {q.translationTr && <p className="text-center text-sm text-slate-600">{q.translationTr}</p>}

            <DirectionalText
              lang={session.language}
              isRtl={q.isRtl}
              as="div"
              className="flex min-h-20 flex-wrap items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 p-3"
            >
              {selectedIndices.length === 0 ? (
                <span className="text-xs text-slate-400">Bloklara dokunarak cümleyi kur</span>
              ) : (
                selectedIndices.map((tokIdx, pos) => (
                  <button
                    key={`${tokIdx}-${pos}`}
                    type="button"
                    onClick={() => setSelectedIndices((prev) => prev.filter((_, i) => i !== pos))}
                    className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-sm font-semibold text-indigo-800"
                  >
                    {tokens[tokIdx]}
                  </button>
                ))
              )}
            </DirectionalText>

            <DirectionalText lang={session.language} isRtl={q.isRtl} as="div" className="flex flex-wrap justify-center gap-2">
              {tokens.map((tok, i) => {
                const used = selectedIndices.includes(i);
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={used}
                    onClick={() => setSelectedIndices((prev) => [...prev, i])}
                    className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${
                      used
                        ? 'border-slate-100 bg-slate-100 text-slate-300'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-400 hover:bg-indigo-50/40'
                    }`}
                  >
                    {tok}
                  </button>
                );
              })}
            </DirectionalText>

            <div className="flex justify-center">
              <Button
                loading={submitting}
                disabled={builtTokens.length === 0}
                onClick={() => void recordAndNext({ answer: builtTokens.join(' ') })}
              >
                Kontrol Et & Devam
              </Button>
            </div>
          </div>
        )}

        {session.mode === 'Cloze' && (
          <div className="space-y-5">
            {q.translationTr && <p className="text-center text-xs text-slate-500">{q.translationTr}</p>}
            <DirectionalText lang={session.language} isRtl={q.isRtl} as="p" className="text-center text-xl font-semibold text-slate-900">
              {tokens.join(' ')}
            </DirectionalText>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(q.options ?? []).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  disabled={submitting}
                  onClick={() => void recordAndNext({ answer: opt })}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 hover:border-indigo-400 hover:bg-indigo-50/50"
                >
                  <DirectionalText lang={session.language} isRtl={q.isRtl}>{opt}</DirectionalText>
                </button>
              ))}
            </div>
          </div>
        )}

        {session.mode === 'Listening' && (
          <div className="space-y-5 text-center">
            <p className="text-xs text-slate-500">Dinle ve doğru kelimeyi seç</p>
            <Button size="lg" onClick={playAudio} className="mx-auto">
              <Volume2 className="h-5 w-5" /> Sesi Çal
            </Button>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(q.options ?? []).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  disabled={submitting}
                  onClick={() => void recordAndNext({ answer: opt })}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 hover:border-indigo-400 hover:bg-indigo-50/50"
                >
                  <DirectionalText lang={session.language} isRtl={q.isRtl}>{opt}</DirectionalText>
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
