import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { API_URL } from '../api/client';
import type {
  ArcadeCompleteResultDto,
  ArcadeGameType,
  GameDifficulty,
  TargetLang,
  VocabularyDto,
} from '../api/types';
import { GameShell } from './GameShell';
import type { ArcadeWord } from './types';

const VALID_GAMES = new Set<string>([
  'Runner3D',
  'Meteor3D',
  'Tower3D',
  'BossBattle2D',
  'BubbleRush2D',
  'SentenceBridge2D',
  'SpellingBlitz2D',
  'MemoryFlip2D',
]);
const VALID_LANGS = new Set<string>(['EN', 'DE', 'FR', 'RU', 'AR', 'ES']);
const VALID_DIFFICULTIES = new Set<string>(['Easy', 'Normal', 'Hard']);

function postMobileBridge(payload: Record<string, unknown>) {
  const msg = JSON.stringify(payload);
  const w = window as unknown as {
    LinguaMobileBridge?: { postMessage: (m: string) => void };
    ReactNativeWebView?: { postMessage: (m: string) => void };
  };
  try {
    w.LinguaMobileBridge?.postMessage(msg);
  } catch {
    // ignore bridge errors
  }
  try {
    w.ReactNativeWebView?.postMessage(msg);
  } catch {
    // ignore bridge errors
  }
}

function toArcadeWords(list: VocabularyDto[], lang: TargetLang): ArcadeWord[] {
  const seen = new Set<string>();
  const out: ArcadeWord[] = [];
  for (const v of list) {
    if (seen.has(v.id)) continue;
    seen.add(v.id);
    out.push({
      id: v.id,
      word: v.word,
      meaningTr: v.meaningTr,
      exampleSentence: v.exampleSentence,
      grammarTag: v.grammarTag,
      isRtl: v.isRtl || lang === 'AR',
    });
  }
  return out;
}

export function EmbedGamePage() {
  const { gameType: rawType } = useParams();
  const [searchParams] = useSearchParams();

  const gameType = rawType && VALID_GAMES.has(rawType) ? (rawType as ArcadeGameType) : null;
  const langParam = (searchParams.get('lang') ?? 'EN').toUpperCase();
  const language: TargetLang = VALID_LANGS.has(langParam) ? (langParam as TargetLang) : 'EN';
  const level = (searchParams.get('level') ?? 'A1').trim() || 'A1';
  const rawUnit = (searchParams.get('unit') ?? '').trim().toLowerCase();
  const unitNo = rawUnit === '' ? 1 : rawUnit === 'all' || rawUnit === '0' ? 0 : Math.max(1, Number(rawUnit) || 1);
  const diffParam = (searchParams.get('difficulty') ?? 'Normal').trim();
  const difficulty: GameDifficulty = VALID_DIFFICULTIES.has(diffParam) ? (diffParam as GameDifficulty) : 'Normal';
  const rawPersonalized = (searchParams.get('personalized') ?? '').trim().toLowerCase();
  const personalized = rawPersonalized === 'true' || rawPersonalized === '1';
  const wordSetId = searchParams.get('wordSetId') || null;
  const classId = searchParams.get('classId') || null;
  const assignmentId = searchParams.get('assignmentId') || null;
  const queryToken = searchParams.get('token');

  const [token, setToken] = useState<string | null>(queryToken);
  const [words, setWords] = useState<ArcadeWord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (queryToken) setToken(queryToken);
  }, [queryToken]);

  // Listen for AUTH_TOKEN postMessage from Flutter/RN WebView
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data && typeof data === 'object' && data.type === 'AUTH_TOKEN' && typeof data.token === 'string' && data.token.trim()) {
          setToken(data.token.trim());
        }
      } catch {
        // ignore non-JSON messages
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Grace timer if token is missing
  useEffect(() => {
    if (token) return;
    const id = window.setTimeout(() => {
      setError('Oturum bilgisi (token) alınamadı. Lütfen uygulamadan tekrar açın.');
      setLoading(false);
    }, 1800);
    return () => window.clearTimeout(id);
  }, [token]);

  // Load vocabulary
  useEffect(() => {
    if (!gameType) {
      setError('Geçersiz oyun türü.');
      setLoading(false);
      return;
    }
    if (!token) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    const headers = { Authorization: `Bearer ${token}` };

    async function load() {
      try {
        let pool: VocabularyDto[] = [];

        if (personalized) {
          try {
            const rp = await axios.get<VocabularyDto[]>(`${API_URL}/api/v1/games/personalized-deck`, {
              headers,
              params: { languageCode: language, count: 15 },
            });
            if (Array.isArray(rp.data)) pool = rp.data;
          } catch {
            // Fall back to regular vocabulary endpoint below
          }
        }

        if (pool.length < 4) {
          const primaryParams: Record<string, string | number> = { language };
          if (wordSetId) {
            primaryParams.wordSetId = wordSetId;
          } else {
            primaryParams.level = level;
            if (unitNo > 0) primaryParams.unitNo = unitNo;
            if (classId) primaryParams.classId = classId;
          }

          const r1 = await axios.get<VocabularyDto[]>(`${API_URL}/api/v1/games/vocabulary`, {
            headers,
            params: primaryParams,
          });
          pool = [...pool, ...r1.data];
        }

        if (pool.length < 4) {
          const r2 = await axios.get<VocabularyDto[]>(`${API_URL}/api/v1/games/vocabulary`, {
            headers,
            params: { language, level },
          });
          pool = [...pool, ...r2.data];
        }

        if (pool.length < 4) {
          const r3 = await axios.get<VocabularyDto[]>(`${API_URL}/api/v1/games/vocabulary`, {
            headers,
            params: { language },
          });
          pool = [...pool, ...r3.data];
        }

        const mapped = toArcadeWords(pool, language);
        if (cancelled) return;
        if (mapped.length < 2) {
          setError('Bu filtre için oynanacak yeterli kelime bulunamadı.');
        } else {
          setWords(mapped);
        }
      } catch {
        if (!cancelled) {
          setError('Kelime havuzu yüklenemedi. Oturumunuzun geçerli olduğundan emin olun.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [classId, gameType, language, level, personalized, token, unitNo, wordSetId]);

  const handleExit = useCallback(() => {
    postMobileBridge({ type: 'GAME_EXIT' });
  }, []);

  const handleCompleted = useCallback(
    (res: ArcadeCompleteResultDto) => {
      if (!gameType) return;
      postMobileBridge({
        type: 'GAME_COMPLETED',
        xp: res.xp,
        stars: res.stars,
        score: res.score,
        gameType,
      });
    },
    [gameType],
  );

  const errorView = useMemo(
    () => (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-slate-950 p-6 text-center text-white">
        <div className="max-w-sm rounded-3xl border border-white/15 bg-slate-900 p-6 shadow-2xl">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-3 text-lg font-bold">Oyun Başlatılamadı</h1>
          <p className="mt-1.5 text-sm text-slate-300">{error}</p>
          <button
            type="button"
            onClick={handleExit}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
          >
            <ArrowLeft className="h-4 w-4" /> Geri Dön
          </button>
        </div>
      </div>
    ),
    [error, handleExit],
  );

  if (loading) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-slate-950 text-white">
        <div className="h-10 w-10 animate-spin rounded-full border-3 border-indigo-400 border-t-transparent" />
        <p className="text-sm font-medium text-slate-300">Oyun hazırlanıyor...</p>
      </div>
    );
  }

  if (error || !gameType) return errorView;

  return (
    <GameShell
      gameType={gameType}
      words={words}
      language={language}
      level={level}
      unitNo={personalized ? 0 : unitNo}
      difficulty={difficulty}
      classId={classId}
      assignmentId={assignmentId}
      embedded
      authToken={token}
      onExit={handleExit}
      onCompleted={handleCompleted}
    />
  );
}
