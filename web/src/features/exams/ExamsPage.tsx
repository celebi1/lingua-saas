import { useEffect, useState } from 'react';
import { ArrowLeft, BarChart3, CheckCircle2, FileDown, FileText, Image as ImageIcon, Plus, Send, Sparkles } from 'lucide-react';
import { api, downloadAuthenticatedFile, getErrorMessage, mediaUrl } from '../../api/client';
import {
  TARGET_LANGS,
  type ArenaSourceType,
  type ChildDto,
  type ClassDto,
  type ExamAnalyticsDto,
  type ExamDto,
  type ExamSummaryDto,
  type QuestionMode,
  type StudentExamSummaryDto,
  type TargetLang,
  type VocabQuestionType,
  type WordSetDto,
} from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  Spinner,
  formatDateTime,
  inputClass,
  labelClass,
} from '../../components/Ui';

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'] as const;

export function ExamsPage() {
  const user = useAuthStore((s) => s.user);
  if (!user) return null;
  if (user.role === 'Director' || user.role === 'Teacher') return <StaffExamsView />;
  if (user.role === 'Parent') return <ParentExamsView />;
  return <StudentExamsView studentId={user.id} />;
}

function AnalyticsView({ data, onBack }: { data: ExamAnalyticsDto; onBack: () => void }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Button size="sm" variant="secondary" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> Geri
        </Button>
        <div>
          <h2 className="text-lg font-bold text-slate-900">{data.examTitle} — Analiz Raporu</h2>
          <p className="text-xs text-slate-500">Teslim: {formatDateTime(data.submittedAtUtc)}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Card className="p-3 text-center"><p className="text-xs text-slate-500">Başarı</p><p className="text-xl font-bold text-indigo-700">%{data.percent}</p></Card>
        <Card className="p-3 text-center"><p className="text-xs text-slate-500">Puan</p><p className="text-xl font-bold">{data.score}/{data.maxScore}</p></Card>
        <Card className="p-3 text-center"><p className="text-xs text-slate-500">Doğru</p><p className="text-xl font-bold text-emerald-700">{data.correct}</p></Card>
        <Card className="p-3 text-center"><p className="text-xs text-slate-500">Yanlış</p><p className="text-xl font-bold text-rose-700">{data.wrong}</p></Card>
        <Card className="p-3 text-center"><p className="text-xs text-slate-500">Boş</p><p className="text-xl font-bold text-slate-600">{data.unanswered}</p></Card>
      </div>

      {data.units.length > 0 && (
        <Card className="p-5">
          <h3 className="mb-3 text-sm font-semibold">Ünite Bazlı Başarı</h3>
          <div className="space-y-3">
            {data.units.map((u, idx) => (
              <div key={u.unitId ?? idx}>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="font-medium text-slate-800">{u.unitTitle}</span>
                  <span className="text-slate-600">{u.correct}/{u.total} doğru (%{u.successPercent})</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${u.successPercent >= 70 ? 'bg-emerald-500' : u.successPercent >= 40 ? 'bg-amber-500' : 'bg-rose-500'}`}
                    style={{ width: `${Math.min(100, u.successPercent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {data.topics.length > 0 && (
        <Card className="p-5">
          <h3 className="mb-3 text-sm font-semibold">Konu Bazlı Başarı</h3>
          <div className="space-y-2.5">
            {data.topics.map((t) => (
              <div key={t.topic} className="flex items-center justify-between text-sm">
                <span className="font-medium text-slate-700">{t.topic}</span>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-emerald-700">{t.correct}D</span>
                  <span className="text-rose-700">{t.wrong}Y</span>
                  <span className="text-slate-500">{t.unanswered}B</span>
                  <Badge tone={t.successPercent >= 70 ? 'emerald' : 'amber'}>%{t.successPercent}</Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="p-5">
        <h3 className="mb-3 text-sm font-semibold">Soru Bazlı Sonuçlar</h3>
        <div className="flex flex-wrap gap-2">
          {data.questions.map((q) => (
            <div
              key={q.questionId}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                q.isCorrect
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              <span>S{q.orderNo}:</span>
              <span>{q.selectedOptionKey ?? '—'}</span>
              {!q.isCorrect && <span className="text-[11px] opacity-80">(Doğru: {q.correctOptionKey})</span>}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function StaffExamsView() {
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [classId, setClassId] = useState('');
  const [exams, setExams] = useState<ExamSummaryDto[]>([]);
  const [activeExam, setActiveExam] = useState<ExamDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');

  // Generate from vocab modal
  const [genOpen, setGenOpen] = useState(false);
  const [genTitle, setGenTitle] = useState('');
  const [genSourceType, setGenSourceType] = useState<ArenaSourceType>('Global');
  const [genWordSetId, setGenWordSetId] = useState('');
  const [genLanguage, setGenLanguage] = useState<TargetLang>('EN');
  const [genLevel, setGenLevel] = useState('A1');
  const [genUnitNo, setGenUnitNo] = useState('');
  const [genQuestionCount, setGenQuestionCount] = useState(10);
  const [genQuestionType, setGenQuestionType] = useState<VocabQuestionType>('TargetToTr');
  const [genOptionCount, setGenOptionCount] = useState(4);
  const [genPoints, setGenPoints] = useState(10);
  const [genPublish, setGenPublish] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [wordSets, setWordSets] = useState<WordSetDto[]>([]);

  // Question builder
  const [qMode, setQMode] = useState<QuestionMode>('Text');
  const [qText, setQText] = useState('');
  const [qImage, setQImage] = useState<File | null>(null);
  const [qOptionTexts, setQOptionTexts] = useState<string[]>(['', '', '', '']);
  const [qOptionCount, setQOptionCount] = useState(4);
  const [qCorrect, setQCorrect] = useState('A');
  const [qPoints, setQPoints] = useState(10);
  const [qTopicTag, setQTopicTag] = useState('');

  useEffect(() => {
    api.get<ClassDto[]>('/classes')
      .then((r) => {
        setClasses(r.data);
        if (r.data.length > 0) setClassId(r.data[0].id);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  async function loadExams(cid: string) {
    if (!cid) return;
    try {
      const r = await api.get<ExamSummaryDto[]>(`/classes/${cid}/exams`);
      setExams(r.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => {
    if (classId) {
      setActiveExam(null);
      void loadExams(classId);
    }
  }, [classId]);

  async function openExam(examId: string) {
    try {
      const r = await api.get<ExamDto>(`/exams/${examId}`);
      setActiveExam(r.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => {
    if (!genOpen) return;
    api
      .get<WordSetDto[]>(`/games/word-sets?language=${genLanguage}`)
      .then((r) => {
        setWordSets(r.data);
        setGenWordSetId((prev) => (r.data.some((ws) => ws.id === prev) ? prev : ''));
      })
      .catch(() => setWordSets([]));
  }, [genOpen, genLanguage]);

  async function handleGenerateFromVocab(e: React.FormEvent) {
    e.preventDefault();
    if (!classId) return;
    setSaving(true);
    setGenError(null);
    try {
      const r = await api.post<ExamDto>('/exams/generate-from-vocab', {
        classId,
        title: genTitle.trim() || undefined,
        sourceType: genSourceType,
        wordSetId: genSourceType === 'Global' ? null : (genWordSetId || null),
        language: genLanguage,
        level: genLevel,
        unitNo: genUnitNo.trim() ? Number(genUnitNo) : null,
        questionCount: genQuestionCount,
        questionType: genQuestionType,
        optionCount: genOptionCount,
        pointsPerQuestion: genPoints,
        publish: genPublish,
      });
      setGenOpen(false);
      setGenTitle('');
      await loadExams(classId);
      setActiveExam(r.data);
    } catch (err) {
      setGenError(getErrorMessage(err, 'Sınav üretilemedi.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateExam(e: React.FormEvent) {
    e.preventDefault();
    if (!classId) return;
    setSaving(true);
    setError(null);
    try {
      const r = await api.post<ExamDto>(`/classes/${classId}/exams`, {
        title,
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        endsAt: endsAt ? new Date(endsAt).toISOString() : null,
      });
      setCreateOpen(false);
      setTitle('');
      setStartsAt('');
      setEndsAt('');
      await loadExams(classId);
      setActiveExam(r.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleAddQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!activeExam) return;
    setSaving(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('Mode', qMode);
      fd.append('CorrectOptionKey', qCorrect);
      fd.append('Points', String(qPoints));
      if (qTopicTag.trim()) fd.append('TopicTag', qTopicTag.trim());
      if (qMode === 'Text') {
        fd.append('Text', qText);
        qOptionTexts.forEach((opt) => fd.append('OptionTexts', opt));
      } else {
        if (!qImage) {
          setError('Fotoğraf sorusu için görsel seçin.');
          setSaving(false);
          return;
        }
        fd.append('Image', qImage);
        fd.append('OptionCount', String(qOptionCount));
      }
      await api.post(`/exams/${activeExam.id}/questions`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setQText('');
      setQImage(null);
      setQOptionTexts(['', '', '', '']);
      setQTopicTag('');
      await openExam(activeExam.id);
      await loadExams(classId);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish(examId: string) {
    setSaving(true);
    setError(null);
    try {
      await api.post(`/exams/${examId}/publish`);
      await openExam(examId);
      await loadExams(classId);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Spinner />;

  const availableKeys = OPTION_KEYS.slice(0, qMode === 'Text' ? qOptionTexts.length : qOptionCount);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sınavlar"
        subtitle="Metin veya fotoğraf tabanlı hibrit sınavlar oluşturun ve yayınlayın"
        actions={
          <>
            <select className={`${inputClass} w-52`} value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <Button
              variant="secondary"
              onClick={() => {
                setGenError(null);
                setGenOpen(true);
              }}
              disabled={!classId}
            >
              <Sparkles className="h-4 w-4" /> + Kelime Havuzundan Sınav Üret
            </Button>
            <Button onClick={() => setCreateOpen(true)} disabled={!classId}>
              <Plus className="h-4 w-4" /> Yeni Sınav
            </Button>
          </>
        }
      />

      {error && <Alert>{error}</Alert>}

      {activeExam ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button size="sm" variant="secondary" onClick={() => setActiveExam(null)}>
                <ArrowLeft className="h-4 w-4" /> Listeye Dön
              </Button>
              <h2 className="text-lg font-bold text-slate-900">{activeExam.title}</h2>
              <Badge tone={activeExam.isPublished ? 'emerald' : 'amber'}>
                {activeExam.isPublished ? 'Yayında' : 'Taslak'}
              </Badge>
            </div>
            {!activeExam.isPublished && (
              <Button size="sm" loading={saving} disabled={activeExam.questions.length === 0} onClick={() => void handlePublish(activeExam.id)}>
                <Send className="h-4 w-4" /> Sınavı Yayınla
              </Button>
            )}
          </div>

          {!activeExam.isPublished && (
            <Card className="p-5">
              <h3 className="mb-3 text-base font-semibold">Hibrit Soru Ekle</h3>
              <form onSubmit={handleAddQuestion} className="space-y-4">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => { setQMode('Text'); if (!OPTION_KEYS.slice(0, qOptionTexts.length).includes(qCorrect as 'A')) setQCorrect('A'); }}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${qMode === 'Text' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'}`}
                  >
                    <FileText className="h-3.5 w-3.5" /> Metin Sorusu
                  </button>
                  <button
                    type="button"
                    onClick={() => { setQMode('Photo'); if (!OPTION_KEYS.slice(0, qOptionCount).includes(qCorrect as 'A')) setQCorrect('A'); }}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${qMode === 'Photo' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'}`}
                  >
                    <ImageIcon className="h-3.5 w-3.5" /> Fotoğraf Sorusu
                  </button>
                </div>

                {qMode === 'Text' ? (
                  <>
                    <div>
                      <label className={labelClass}>Soru Metni</label>
                      <textarea rows={2} className={inputClass} required value={qText} onChange={(e) => setQText(e.target.value)} />
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-medium text-slate-700">Şıklar (2-5)</label>
                        <div className="flex gap-1.5">
                          <Button size="sm" variant="secondary" disabled={qOptionTexts.length <= 2} onClick={() => setQOptionTexts((p) => p.slice(0, -1))}>- Şık</Button>
                          <Button size="sm" variant="secondary" disabled={qOptionTexts.length >= 5} onClick={() => setQOptionTexts((p) => [...p, ''])}>+ Şık</Button>
                        </div>
                      </div>
                      {qOptionTexts.map((val, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <span className="w-6 text-center text-xs font-bold text-slate-600">{OPTION_KEYS[idx]}</span>
                          <input
                            className={inputClass}
                            required
                            placeholder={`${OPTION_KEYS[idx]} şıkkı`}
                            value={val}
                            onChange={(e) =>
                              setQOptionTexts((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>Soru Görseli</label>
                      <input
                        type="file"
                        accept="image/*"
                        className={inputClass}
                        required
                        onChange={(e) => setQImage(e.target.files?.[0] ?? null)}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Optik Şık Sayısı</label>
                      <select
                        className={inputClass}
                        value={qOptionCount}
                        onChange={(e) => {
                          const cnt = Number(e.target.value);
                          setQOptionCount(cnt);
                          if (!OPTION_KEYS.slice(0, cnt).includes(qCorrect as 'A')) setQCorrect('A');
                        }}
                      >
                        {[2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>{n} Şık ({OPTION_KEYS.slice(0, n).join('-')})</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className={labelClass}>Doğru Cevap</label>
                    <select className={inputClass} value={qCorrect} onChange={(e) => setQCorrect(e.target.value)}>
                      {availableKeys.map((k) => <option key={k} value={k}>{k}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Puan</label>
                    <input type="number" min={1} className={inputClass} required value={qPoints} onChange={(e) => setQPoints(Number(e.target.value))} />
                  </div>
                  <div>
                    <label className={labelClass}>Konu Etiketi (isteğe bağlı)</label>
                    <input className={inputClass} placeholder="Present Simple" value={qTopicTag} onChange={(e) => setQTopicTag(e.target.value)} />
                  </div>
                </div>

                <Button type="submit" loading={saving}><Plus className="h-4 w-4" /> Soruyu Ekle</Button>
              </form>
            </Card>
          )}

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-700">Sorular ({activeExam.questions.length})</h3>
            {activeExam.questions.map((q) => (
              <Card key={q.id} className="p-4">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Badge tone="indigo">Soru {q.orderNo}</Badge>
                    <Badge tone="slate">{q.mode === 'Photo' ? 'Fotoğraf' : 'Metin'}</Badge>
                    {q.topicTag && <Badge tone="sky">{q.topicTag}</Badge>}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>{q.points} puan</span>
                    {q.correctOptionKey && <Badge tone="emerald">Doğru: {q.correctOptionKey}</Badge>}
                  </div>
                </div>
                {q.text && <p className="text-sm text-slate-900">{q.text}</p>}
                {q.imageUrl && (
                  <img src={mediaUrl(q.imageUrl)} alt={`Soru ${q.orderNo}`} className="mt-2 max-h-72 rounded-lg border border-slate-200 object-contain" />
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {q.options.map((o) => (
                    <span
                      key={o.key}
                      className={`rounded-lg border px-2.5 py-1 text-xs ${
                        o.key === q.correctOptionKey
                          ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-800'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {o.key}{o.text ? `) ${o.text}` : ''}
                    </span>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </div>
      ) : exams.length === 0 ? (
        <EmptyState title="Bu sınıfta henüz sınav yok" icon={<FileText className="h-8 w-8" />} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {exams.map((ex) => (
            <Card key={ex.id} className="flex flex-col justify-between p-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">{ex.title}</h3>
                  <Badge tone={ex.isPublished ? 'emerald' : 'amber'}>
                    {ex.isPublished ? 'Yayında' : 'Taslak'}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-slate-500">{ex.questionCount} soru</p>
                {ex.endsAtUtc && <p className="mt-1 text-xs text-slate-400">Bitiş: {formatDateTime(ex.endsAtUtc)}</p>}
              </div>
              <Button size="sm" variant="secondary" className="mt-4 w-full" onClick={() => void openExam(ex.id)}>
                {ex.isPublished ? 'İncele' : 'Soruları Düzenle'}
              </Button>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={genOpen}
        onClose={() => setGenOpen(false)}
        title="Kelime Havuzundan Sınav Üret"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleGenerateFromVocab} className="space-y-3.5">
          {genError && <Alert>{genError}</Alert>}
          <div>
            <label className={labelClass}>Sınav Başlığı (isteğe bağlı)</label>
            <input
              className={inputClass}
              placeholder="Boş bırakırsanız otomatik oluşturulur"
              value={genTitle}
              onChange={(e) => setGenTitle(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Soru Kaynağı</label>
              <select
                className={inputClass}
                value={genSourceType}
                onChange={(e) => setGenSourceType(e.target.value as ArenaSourceType)}
              >
                <option value="Global">Global Havuz</option>
                <option value="TenantSet">Kurum Kelime Seti</option>
                <option value="Mixed">Karma (Global + Kurum)</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Soru Türü</label>
              <select
                className={inputClass}
                value={genQuestionType}
                onChange={(e) => setGenQuestionType(e.target.value as VocabQuestionType)}
              >
                <option value="TargetToTr">Hedef Dil → Türkçe</option>
                <option value="TrToTarget">Türkçe → Hedef Dil</option>
                <option value="Cloze">Boşluk Doldurma</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Dil</label>
              <select
                className={inputClass}
                value={genLanguage}
                onChange={(e) => setGenLanguage(e.target.value as TargetLang)}
              >
                {TARGET_LANGS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} ({l.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Seviye</label>
              <select
                className={inputClass}
                value={genLevel}
                onChange={(e) => setGenLevel(e.target.value)}
              >
                {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Ünite (opsiyonel)</label>
              <input
                type="number"
                min={1}
                className={inputClass}
                placeholder="Tümü"
                value={genUnitNo}
                onChange={(e) => setGenUnitNo(e.target.value)}
              />
            </div>
          </div>

          {(genSourceType === 'TenantSet' || genSourceType === 'Mixed') && (
            <div>
              <label className={labelClass}>
                Kelime Seti {genSourceType === 'TenantSet' ? '(gerekli)' : '(isteğe bağlı)'}
              </label>
              <select
                className={inputClass}
                required={genSourceType === 'TenantSet'}
                value={genWordSetId}
                onChange={(e) => setGenWordSetId(e.target.value)}
              >
                <option value="">
                  {wordSets.length === 0 ? 'Bu dilde kurum seti bulunamadı' : 'Set seçin...'}
                </option>
                {wordSets.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ws.level} • Ü{ws.unitNo} • {ws.wordCount} kelime)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Soru Sayısı</label>
              <select
                className={inputClass}
                value={genQuestionCount}
                onChange={(e) => setGenQuestionCount(Number(e.target.value))}
              >
                {[5, 10, 15, 20].map((n) => (
                  <option key={n} value={n}>
                    {n} Soru
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Şık Sayısı</label>
              <select
                className={inputClass}
                value={genOptionCount}
                onChange={(e) => setGenOptionCount(Number(e.target.value))}
              >
                {[2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} Şık
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Soru Puanı</label>
              <input
                type="number"
                min={1}
                required
                className={inputClass}
                value={genPoints}
                onChange={(e) => setGenPoints(Number(e.target.value))}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 pt-1 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              checked={genPublish}
              onChange={(e) => setGenPublish(e.target.checked)}
            />
            Oluşturulur oluşturulmaz yayınla
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setGenOpen(false)}>
              İptal
            </Button>
            <Button type="submit" loading={saving}>
              <Sparkles className="h-4 w-4" /> Sınav Üret
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Yeni Sınav Oluştur">
        <form onSubmit={handleCreateExam} className="space-y-3">
          <div><label className={labelClass}>Sınav Başlığı</label><input className={inputClass} required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelClass}>Başlangıç (isteğe bağlı)</label><input type="datetime-local" className={inputClass} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></div>
            <div><label className={labelClass}>Bitiş (isteğe bağlı)</label><input type="datetime-local" className={inputClass} value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></div>
          </div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setCreateOpen(false)}>İptal</Button><Button type="submit" loading={saving}>Oluştur</Button></div>
        </form>
      </Modal>
    </div>
  );
}

function StudentExamsView({ studentId }: { studentId: string }) {
  const [exams, setExams] = useState<StudentExamSummaryDto[]>([]);
  const [solving, setSolving] = useState<ExamDto | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [analytics, setAnalytics] = useState<ExamAnalyticsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloadingKarne, setDownloadingKarne] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const r = await api.get<StudentExamSummaryDto[]>(`/exams/students/${studentId}`);
      setExams(r.data);
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, [studentId]);

  async function startExam(examId: string) {
    setError(null);
    try {
      const r = await api.get<ExamDto>(`/exams/${examId}`);
      setSolving(r.data);
      setAnswers({});
    } catch (err) { setError(getErrorMessage(err)); }
  }

  async function viewAnalytics(examId: string) {
    setError(null);
    try {
      const r = await api.get<ExamAnalyticsDto>(`/exams/${examId}/students/${studentId}/analytics`);
      setAnalytics(r.data);
    } catch (err) { setError(getErrorMessage(err)); }
  }

  async function submitExam() {
    if (!solving) return;
    setSaving(true);
    setError(null);
    try {
      const r = await api.post<ExamAnalyticsDto>(`/exams/${solving.id}/submit`, {
        answers: solving.questions.map((q) => ({
          questionId: q.id,
          selectedOptionKey: answers[q.id] ?? null,
        })),
      });
      setSolving(null);
      setAnalytics(r.data);
      await load();
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setSaving(false); }
  }

  if (loading) return <Spinner />;
  if (analytics) return <AnalyticsView data={analytics} onBack={() => setAnalytics(null)} />;

  if (solving) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Button size="sm" variant="secondary" onClick={() => setSolving(null)}><ArrowLeft className="h-4 w-4" /> Çık</Button>
            <h2 className="text-lg font-bold">{solving.title}</h2>
          </div>
          <Button onClick={() => void submitExam()} loading={saving}>
            <CheckCircle2 className="h-4 w-4" /> Sınavı Bitir ({Object.keys(answers).length}/{solving.questions.length})
          </Button>
        </div>
        {error && <Alert>{error}</Alert>}
        <div className="space-y-4">
          {solving.questions.map((q) => (
            <Card key={q.id} className="p-5">
              <div className="mb-2 flex items-center justify-between">
                <Badge tone="indigo">Soru {q.orderNo}</Badge>
                <span className="text-xs text-slate-400">{q.points} puan</span>
              </div>
              {q.text && <p className="mb-3 text-sm font-medium text-slate-900">{q.text}</p>}
              {q.imageUrl && (
                <img src={mediaUrl(q.imageUrl)} alt={`Soru ${q.orderNo}`} className="mb-3 max-h-80 rounded-lg border border-slate-200 object-contain" />
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {q.options.map((o) => {
                  const selected = answers[q.id] === o.key;
                  return (
                    <button
                      key={o.key}
                      type="button"
                      onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: o.key }))}
                      className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors ${
                        selected
                          ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-900'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}`}>
                        {o.key}
                      </span>
                      <span>{o.text || `${o.key} şıkkı`}</span>
                    </button>
                  );
                })}
              </div>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  async function handleDownloadKarne() {
    setDownloadingKarne(true);
    setError(null);
    try {
      await downloadAuthenticatedFile(`/reports/students/${studentId}/report-card.pdf`, 'karne.pdf');
    } catch (err) {
      setError(getErrorMessage(err, 'PDF karne indirilemedi.'));
    } finally {
      setDownloadingKarne(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Sınavlarım"
        subtitle="Yayınlanmış sınavları çözün ve sonuç analizlerinizi inceleyin"
        actions={
          <Button size="sm" variant="secondary" loading={downloadingKarne} onClick={() => void handleDownloadKarne()}>
            <FileDown className="h-4 w-4" /> PDF Karne
          </Button>
        }
      />
      {error && <Alert className="mb-4">{error}</Alert>}
      {exams.length === 0 ? (
        <EmptyState title="Henüz sınav yok" icon={<FileText className="h-8 w-8" />} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {exams.map((e) => (
            <Card key={e.examId} className="flex flex-col justify-between p-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-900">{e.title}</h3>
                    <p className="text-xs text-slate-500">{e.className}</p>
                  </div>
                  {e.isSubmitted ? (
                    <Badge tone="emerald">%{e.percent ?? 0}</Badge>
                  ) : (
                    <Badge tone="indigo">Bekliyor</Badge>
                  )}
                </div>
                {e.endsAtUtc && <p className="mt-2 text-xs text-slate-400">Bitiş: {formatDateTime(e.endsAtUtc)}</p>}
              </div>
              <div className="mt-4">
                {e.isSubmitted ? (
                  <Button size="sm" variant="secondary" className="w-full" onClick={() => void viewAnalytics(e.examId)}>
                    <BarChart3 className="h-4 w-4" /> Analizi Gör
                  </Button>
                ) : (
                  <Button size="sm" className="w-full" onClick={() => void startExam(e.examId)}>
                    Sınava Başla
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function ParentExamsView() {
  const [children, setChildren] = useState<ChildDto[]>([]);
  const [childId, setChildId] = useState('');
  const [exams, setExams] = useState<StudentExamSummaryDto[]>([]);
  const [analytics, setAnalytics] = useState<ExamAnalyticsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingKarne, setDownloadingKarne] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<ChildDto[]>('/users/my-children')
      .then((r) => {
        setChildren(r.data);
        if (r.data.length > 0) setChildId(r.data[0].id);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!childId) return;
    setAnalytics(null);
    api.get<StudentExamSummaryDto[]>(`/exams/students/${childId}`)
      .then((r) => setExams(r.data))
      .catch((err) => setError(getErrorMessage(err)));
  }, [childId]);

  async function viewAnalytics(examId: string) {
    try {
      const r = await api.get<ExamAnalyticsDto>(`/exams/${examId}/students/${childId}/analytics`);
      setAnalytics(r.data);
    } catch (err) { setError(getErrorMessage(err)); }
  }

  async function handleDownloadKarne() {
    if (!childId) return;
    setDownloadingKarne(true);
    setError(null);
    try {
      await downloadAuthenticatedFile(`/reports/students/${childId}/report-card.pdf`, 'karne.pdf');
    } catch (err) {
      setError(getErrorMessage(err, 'PDF karne indirilemedi.'));
    } finally {
      setDownloadingKarne(false);
    }
  }

  if (loading) return <Spinner />;
  if (analytics) return <AnalyticsView data={analytics} onBack={() => setAnalytics(null)} />;

  return (
    <div>
      <PageHeader
        title="Sınav Raporları"
        subtitle="Öğrencinizin ünite bazlı sınav sonuç analizleri"
        actions={
          children.length > 0 ? (
            <>
              <select className={`${inputClass} w-56`} value={childId} onChange={(e) => setChildId(e.target.value)}>
                {children.map((ch) => <option key={ch.id} value={ch.id}>{ch.fullName}</option>)}
              </select>
              <Button size="sm" variant="secondary" loading={downloadingKarne} onClick={() => void handleDownloadKarne()}>
                <FileDown className="h-4 w-4" /> PDF Karne
              </Button>
            </>
          ) : undefined
        }
      />
      {error && <Alert className="mb-4">{error}</Alert>}
      {exams.length === 0 ? (
        <EmptyState title="Sınav kaydı yok" icon={<FileText className="h-8 w-8" />} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {exams.map((e) => (
            <Card key={e.examId} className="flex items-center justify-between p-4">
              <div>
                <h3 className="font-semibold text-slate-900">{e.title}</h3>
                <p className="text-xs text-slate-500">{e.className}</p>
              </div>
              <div className="flex items-center gap-2">
                {e.isSubmitted ? (
                  <>
                    <Badge tone="emerald">%{e.percent ?? 0}</Badge>
                    <Button size="sm" variant="secondary" onClick={() => void viewAnalytics(e.examId)}>
                      <BarChart3 className="h-4 w-4" /> Rapor
                    </Button>
                  </>
                ) : (
                  <Badge tone="slate">Henüz çözülmedi</Badge>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
