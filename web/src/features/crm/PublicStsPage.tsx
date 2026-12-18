import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { Award, CheckCircle2, Clock, FileQuestion, Loader2, Send } from 'lucide-react';
import { API_URL, getErrorMessage, mediaUrl } from '../../api/client';
import { TARGET_LANGS, type PlacementResultDto, type PublicPlacementTestDto } from '../../api/types';
import { Alert, Badge, Card, inputClass, labelClass } from '../../components/Ui';
import { DirectionalText } from '../../components/DirectionalText';

type Step = 'intro' | 'exam' | 'result';
const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'] as const;

function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PublicStsPage() {
  const { slug } = useParams<{ slug: string }>();

  const [test, setTest] = useState<PublicPlacementTestDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [step, setStep] = useState<Step>('intro');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [parentPhone, setParentPhone] = useState('');

  const [answers, setAnswers] = useState<Record<string, number>>({});
  const answersRef = useRef<Record<string, number>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<PlacementResultDto | null>(null);
  const submittedRef = useRef(false);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    if (!slug) {
      setLoadError('Geçersiz sınav bağlantısı.');
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setLoadError(null);
    axios
      .get<PublicPlacementTestDto>(`${API_URL}/api/v1/public/placement/${encodeURIComponent(slug)}`)
      .then((res) => {
        if (!active) return;
        const sorted = [...res.data.questions].sort((a, b) => a.orderNo - b.orderNo);
        setTest({ ...res.data, questions: sorted });
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(getErrorMessage(err, 'Seviye tespit sınavı bulunamadı veya şu anda aktif değil.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const submitTest = useCallback(async () => {
    if (!test || !slug || submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const currentAnswers = answersRef.current;
      const payload = {
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        parentPhone: parentPhone.trim() || null,
        answers: test.questions
          .filter((q) => currentAnswers[q.id] !== undefined)
          .map((q) => ({ questionId: q.id, selectedIndex: currentAnswers[q.id] })),
      };
      const res = await axios.post<PlacementResultDto>(
        `${API_URL}/api/v1/public/placement/${encodeURIComponent(slug)}/submit`,
        payload,
      );
      setResult(res.data);
      setStep('result');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      submittedRef.current = false;
      setSubmitError(getErrorMessage(err, 'Sınav gönderilirken bir hata oluştu. Lütfen tekrar deneyin.'));
    } finally {
      setSubmitting(false);
    }
  }, [email, fullName, parentPhone, phone, slug, test]);

  useEffect(() => {
    if (step !== 'exam') return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void submitTest();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [step, submitTest]);

  function handleStart(e: React.FormEvent) {
    e.preventDefault();
    if (!test || test.questions.length === 0) return;
    submittedRef.current = false;
    setAnswers({});
    answersRef.current = {};
    setSubmitError(null);
    setSecondsLeft(Math.max(1, test.durationMinutes) * 60);
    setStep('exam');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const primary = test?.primaryColorHex || '#4F46E5';
  const langLabel = TARGET_LANGS.find((l) => l.code === test?.language)?.label ?? test?.language ?? '';
  const answeredCount = Object.keys(answers).length;
  const totalQuestions = test?.questions.length ?? 0;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
          <p className="text-sm">Sınav yükleniyor...</p>
        </div>
      </div>
    );
  }

  if (loadError || !test) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <Card className="w-full max-w-md p-6 text-center">
          <Alert>{loadError ?? 'Sınav bulunamadı.'}</Alert>
        </Card>
      </div>
    );
  }

  const brandHeader = (
    <div className="flex flex-col items-center text-center">
      {test.tenantLogoUrl ? (
        <img
          src={mediaUrl(test.tenantLogoUrl)}
          alt={test.tenantName}
          className="mb-3 h-14 w-14 rounded-2xl border border-slate-200 bg-white object-contain p-1 shadow-xs"
        />
      ) : (
        <div
          className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-bold text-white shadow-xs"
          style={{ backgroundColor: primary }}
        >
          {test.tenantName.charAt(0).toUpperCase()}
        </div>
      )}
      <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{test.tenantName}</p>
      <h1 className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">{test.title}</h1>
    </div>
  );

  if (step === 'intro') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
        <Card className="w-full max-w-lg overflow-hidden">
          <div className="h-1.5 w-full" style={{ backgroundColor: primary }} />
          <div className="p-6 sm:p-8">
            {brandHeader}

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <Badge tone="indigo">{langLabel}</Badge>
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                <Clock className="h-3.5 w-3.5" /> {test.durationMinutes} dakika
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                <FileQuestion className="h-3.5 w-3.5" /> {totalQuestions} soru
              </span>
            </div>

            {totalQuestions === 0 ? (
              <Alert tone="amber" className="mt-6 text-center">
                Bu sınavda henüz soru bulunmuyor. Lütfen kurumla iletişime geçin.
              </Alert>
            ) : (
              <form onSubmit={handleStart} className="mt-6 space-y-4">
                <div>
                  <label className={labelClass}>Ad Soyad *</label>
                  <input
                    className={inputClass}
                    required
                    placeholder="Örn. Ayşe Yılmaz"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>Telefon *</label>
                  <input
                    type="tel"
                    className={inputClass}
                    required
                    placeholder="05XX XXX XX XX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>E-posta (isteğe bağlı)</label>
                    <input
                      type="email"
                      className={inputClass}
                      placeholder="ornek@mail.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Veli Telefonu (isteğe bağlı)</label>
                    <input
                      type="tel"
                      className={inputClass}
                      placeholder="05XX XXX XX XX"
                      value={parentPhone}
                      onChange={(e) => setParentPhone(e.target.value)}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white shadow-xs transition-opacity hover:opacity-95"
                  style={{ backgroundColor: primary }}
                >
                  Sınava Başla
                </button>
              </form>
            )}
          </div>
        </Card>
      </div>
    );
  }

  if (step === 'result' && result) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
        <Card className="w-full max-w-lg overflow-hidden">
          <div className="h-1.5 w-full" style={{ backgroundColor: primary }} />
          <div className="p-6 text-center sm:p-8">
            {brandHeader}

            <div className="mt-6 flex justify-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
                <CheckCircle2 className="h-8 w-8" />
              </div>
            </div>

            <p className="mt-4 text-sm font-medium text-slate-600">
              Tebrikler, {fullName}! Sınavınız tamamlandı.
            </p>

            <div
              className="mt-5 rounded-2xl border p-5"
              style={{ borderColor: `${primary}33`, backgroundColor: `${primary}0D` }}
            >
              <p className="flex items-center justify-center gap-1.5 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                <Award className="h-4 w-4" style={{ color: primary }} /> Önerilen Seviyeniz
              </p>
              <p className="mt-1 text-4xl font-extrabold tracking-tight" style={{ color: primary }}>
                {result.recommendedLevel}
              </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-xs text-slate-500">Başarı Oranı</p>
                <p className="mt-0.5 text-2xl font-bold text-slate-900">%{Math.round(result.scorePercent)}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-xs text-slate-500">Doğru Sayısı</p>
                <p className="mt-0.5 text-2xl font-bold text-slate-900">
                  {result.correctCount} / {result.totalQuestions}
                </p>
              </div>
            </div>

            <Alert tone="emerald" className="mt-6 text-left">
              Sonucunuz <strong>{result.tenantName || test.tenantName}</strong> eğitim danışmanlarımıza
              iletildi. Size en uygun sınıf ve program için en kısa sürede dönüş yapılacaktır.
            </Alert>
          </div>
        </Card>
      </div>
    );
  }

  const isLowTime = secondsLeft <= 60;
  const progressPct = totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">{test.title}</p>
            <p className="text-xs text-slate-500">
              {answeredCount} / {totalQuestions} soru yanıtlandı
            </p>
          </div>
          <div
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-bold tabular-nums ${
              isLowTime
                ? 'animate-pulse border-rose-300 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-slate-50 text-slate-800'
            }`}
          >
            <Clock className="h-4 w-4" />
            {formatCountdown(secondsLeft)}
          </div>
        </div>
        <div className="h-1 w-full bg-slate-100">
          <div
            className="h-full transition-all duration-300"
            style={{ width: `${progressPct}%`, backgroundColor: primary }}
          />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 pt-6">
        {submitError && <Alert>{submitError}</Alert>}

        {test.questions.map((q, idx) => (
          <Card key={q.id} className="p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold text-white"
                style={{ backgroundColor: primary }}
              >
                Soru {idx + 1}
              </span>
              <span className="text-xs text-slate-400">{q.points} puan</span>
            </div>

            <DirectionalText
              lang={test.language}
              as="p"
              className="mb-4 text-base font-medium text-slate-900"
            >
              {q.text}
            </DirectionalText>

            <div className="grid grid-cols-1 gap-2">
              {q.options.map((opt, optIdx) => {
                const selected = answers[q.id] === optIdx;
                const letter = OPTION_KEYS[optIdx] ?? String(optIdx + 1);
                return (
                  <button
                    key={optIdx}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors ${
                      selected ? 'font-semibold shadow-2xs' : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                    style={
                      selected
                        ? {
                            borderColor: primary,
                            backgroundColor: `${primary}12`,
                            color: '#0f172a',
                          }
                        : undefined
                    }
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        selected ? 'text-white' : 'bg-slate-100 text-slate-700'
                      }`}
                      style={selected ? { backgroundColor: primary } : undefined}
                    >
                      {letter}
                    </span>
                    <DirectionalText lang={test.language} className="flex-1">
                      {opt}
                    </DirectionalText>
                  </button>
                );
              })}
            </div>
          </Card>
        ))}

        <div className="pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void submitTest()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-semibold text-white shadow-xs transition-opacity hover:opacity-95 disabled:opacity-60"
            style={{ backgroundColor: primary }}
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Testi Tamamla ({answeredCount}/{totalQuestions})
          </button>
        </div>
      </main>
    </div>
  );
}
