import { Fragment, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { api, downloadAuthenticatedFile, getErrorMessage } from '../../api/client';
import {
  TARGET_LANGS,
  type ClassDto,
  type ClozeDraftDto,
  type CommitVocabularyResult,
  type ExamExtractResponse,
  type ExamQuestionDraftDto,
  type ExamSummaryDto,
  type TargetLang,
  type VocabularyDraftDto,
  type VocabularyExtractResponse,
} from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import {
  Alert,
  Badge,
  Button,
  Card,
  PageHeader,
  inputClass,
  labelClass,
} from '../../components/Ui';

type WizardTab = 'vocab-image' | 'vocab-excel' | 'exam-image';

interface EditableVocabRow {
  key: string;
  selected: boolean;
  draft: VocabularyDraftDto;
}

interface EditableQuestionRow {
  key: string;
  question: ExamQuestionDraftDto;
}

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'] as const;
const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;

let rowSeq = 1;
function nextKey(prefix: string): string {
  rowSeq += 1;
  return `${prefix}-${Date.now()}-${rowSeq}`;
}

function createEmptyVocabRow(): EditableVocabRow {
  return {
    key: nextKey('v'),
    selected: true,
    draft: {
      word: '',
      translationTr: '',
      articleOrGender: null,
      exampleSentence: '',
      clozeQuestion: null,
    },
  };
}

function createEmptyQuestionRow(): EditableQuestionRow {
  return {
    key: nextKey('q'),
    question: {
      text: '',
      options: ['', '', '', ''],
      correctIndex: 0,
      topicTag: null,
      points: 1,
    },
  };
}

export function AiImportPage() {
  const user = useAuthStore((s) => s.user);
  const isSuperAdmin = user?.role === 'SuperAdmin';
  const canImportExam = user?.role === 'Director' || user?.role === 'Teacher';

  const [tab, setTab] = useState<WizardTab>('vocab-image');

  // Shared vocabulary extraction inputs & state
  const [extractLang, setExtractLang] = useState<TargetLang>('EN');
  const [extractLevel, setExtractLevel] = useState('A1');
  const [vocabImageFile, setVocabImageFile] = useState<File | null>(null);
  const [excelFile, setExcelFile] = useState<File | null>(null);

  const [vocabLoading, setVocabLoading] = useState(false);
  const [vocabError, setVocabError] = useState<string | null>(null);
  const [vocabWarnings, setVocabWarnings] = useState<string[]>([]);
  const [vocabSource, setVocabSource] = useState<string | null>(null);
  const [downloadingTpl, setDownloadingTpl] = useState(false);

  const [rows, setRows] = useState<EditableVocabRow[]>([]);
  const [expandedClozeKey, setExpandedClozeKey] = useState<string | null>(null);

  // Commit bar state
  const [commitLang, setCommitLang] = useState<TargetLang>('EN');
  const [commitLevel, setCommitLevel] = useState('A1');
  const [unitNo, setUnitNo] = useState('1');
  const [isGlobal, setIsGlobal] = useState(Boolean(isSuperAdmin));
  const [classId, setClassId] = useState('');
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [committingVocab, setCommittingVocab] = useState(false);
  const [commitResult, setCommitResult] = useState<CommitVocabularyResult | null>(null);

  // Exam import state
  const [examClassId, setExamClassId] = useState('');
  const [exams, setExams] = useState<ExamSummaryDto[]>([]);
  const [loadingExams, setLoadingExams] = useState(false);
  const [examId, setExamId] = useState('');
  const [examImageFile, setExamImageFile] = useState<File | null>(null);
  const [examLoading, setExamLoading] = useState(false);
  const [examError, setExamError] = useState<string | null>(null);
  const [examWarnings, setExamWarnings] = useState<string[]>([]);
  const [examSource, setExamSource] = useState<string | null>(null);
  const [questionRows, setQuestionRows] = useState<EditableQuestionRow[]>([]);
  const [committingExam, setCommittingExam] = useState(false);
  const [examCommitAdded, setExamCommitAdded] = useState<number | null>(null);

  useEffect(() => {
    setIsGlobal(Boolean(isSuperAdmin));
  }, [isSuperAdmin]);

  useEffect(() => {
    if (!canImportExam) return;
    let active = true;
    api
      .get<ClassDto[]>('/classes')
      .then((res) => {
        if (!active) return;
        setClasses(res.data);
        if (res.data.length > 0) {
          setExamClassId(res.data[0].id);
        }
      })
      .catch(() => {
        if (active) setClasses([]);
      });
    return () => {
      active = false;
    };
  }, [canImportExam]);

  useEffect(() => {
    if (!canImportExam || !examClassId) {
      setExams([]);
      setExamId('');
      return;
    }
    let active = true;
    setLoadingExams(true);
    api
      .get<ExamSummaryDto[]>(`/classes/${examClassId}/exams`)
      .then((res) => {
        if (!active) return;
        const draftsOnly = res.data.filter((e) => !e.isPublished);
        setExams(draftsOnly);
        setExamId(draftsOnly.length > 0 ? draftsOnly[0].id : '');
      })
      .catch(() => {
        if (active) {
          setExams([]);
          setExamId('');
        }
      })
      .finally(() => {
        if (active) setLoadingExams(false);
      });
    return () => {
      active = false;
    };
  }, [canImportExam, examClassId]);

  const isRtl = commitLang === 'AR';
  const selectedCount = rows.filter((r) => r.selected).length;
  const allSelected = rows.length > 0 && selectedCount === rows.length;

  async function handleExtractVocabFromImage() {
    if (!vocabImageFile) {
      setVocabError('Lütfen bir ders kitabı sayfası görseli seçin.');
      return;
    }
    setVocabLoading(true);
    setVocabError(null);
    setVocabWarnings([]);
    setCommitResult(null);
    try {
      const fd = new FormData();
      fd.append('Image', vocabImageFile);
      fd.append('Language', extractLang);
      fd.append('Level', extractLevel.trim() || 'A1');

      const res = await api.post<VocabularyExtractResponse>('/ai-import/vocabulary/from-image', fd);
      setVocabSource(res.data.source);
      setVocabWarnings(res.data.warnings ?? []);
      setRows(
        (res.data.drafts ?? []).map((draft) => ({
          key: nextKey('v'),
          selected: true,
          draft,
        })),
      );
      setCommitLang(extractLang);
      setCommitLevel(extractLevel.trim() || 'A1');
      setExpandedClozeKey(null);
    } catch (err) {
      setVocabError(getErrorMessage(err, 'AI servisinden kelime çıkarılamadı.'));
    } finally {
      setVocabLoading(false);
    }
  }

  async function handleDownloadTemplate() {
    setDownloadingTpl(true);
    setVocabError(null);
    try {
      await downloadAuthenticatedFile(
        '/ai-import/vocabulary/template.xlsx',
        'lingua-kelime-sablonu.xlsx',
      );
    } catch (err) {
      setVocabError(getErrorMessage(err, 'Şablon indirilemedi.'));
    } finally {
      setDownloadingTpl(false);
    }
  }

  async function handleExtractVocabFromExcel() {
    if (!excelFile) {
      setVocabError('Lütfen bir .xlsx veya .csv dosyası seçin.');
      return;
    }
    setVocabLoading(true);
    setVocabError(null);
    setVocabWarnings([]);
    setCommitResult(null);
    try {
      const fd = new FormData();
      fd.append('file', excelFile);

      const res = await api.post<VocabularyExtractResponse>('/ai-import/vocabulary/from-excel', fd);
      setVocabSource(res.data.source);
      setVocabWarnings(res.data.warnings ?? []);
      setRows(
        (res.data.drafts ?? []).map((draft) => ({
          key: nextKey('v'),
          selected: true,
          draft,
        })),
      );
      setExpandedClozeKey(null);
    } catch (err) {
      setVocabError(getErrorMessage(err, 'Dosya okunamadı.'));
    } finally {
      setVocabLoading(false);
    }
  }

  function updateDraft(key: string, patch: Partial<VocabularyDraftDto>) {
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, draft: { ...r.draft, ...patch } } : r)),
    );
  }

  function updateCloze(key: string, patch: Partial<ClozeDraftDto>) {
    setRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) return r;
        const current: ClozeDraftDto = r.draft.clozeQuestion ?? {
          sentence: '',
          correctAnswer: r.draft.word,
          options: [r.draft.word, '', ''],
          explanation: null,
        };
        return {
          ...r,
          draft: { ...r.draft, clozeQuestion: { ...current, ...patch } },
        };
      }),
    );
  }

  function removeVocabRow(key: string) {
    setRows((prev) => prev.filter((r) => r.key !== key));
    if (expandedClozeKey === key) setExpandedClozeKey(null);
  }

  function toggleAllRows(checked: boolean) {
    setRows((prev) => prev.map((r) => ({ ...r, selected: checked })));
  }

  async function handleCommitVocabulary() {
    const selectedDrafts = rows
      .filter((r) => r.selected)
      .map((r) => r.draft)
      .filter((d) => d.word.trim().length > 0 && d.translationTr.trim().length > 0)
      .map((d) => ({
        ...d,
        word: d.word.trim(),
        translationTr: d.translationTr.trim(),
        articleOrGender: d.articleOrGender?.trim() || null,
        exampleSentence: d.exampleSentence.trim() || d.word.trim(),
        clozeQuestion:
          d.clozeQuestion &&
          d.clozeQuestion.sentence.trim() &&
          d.clozeQuestion.correctAnswer.trim()
            ? {
                sentence: d.clozeQuestion.sentence.trim(),
                correctAnswer: d.clozeQuestion.correctAnswer.trim(),
                options: d.clozeQuestion.options.map((o) => o.trim()).filter(Boolean),
                explanation: d.clozeQuestion.explanation?.trim() || null,
              }
            : null,
      }));

    if (selectedDrafts.length === 0) {
      setVocabError('Kaydetmek için kelime ve Türkçe anlamı dolu en az bir satır seçin.');
      return;
    }

    const parsedUnit = Math.max(1, Number(unitNo) || 1);
    setCommittingVocab(true);
    setVocabError(null);
    setCommitResult(null);
    try {
      const effectiveGlobal = Boolean(isSuperAdmin && isGlobal);
      const res = await api.post<CommitVocabularyResult>('/ai-import/vocabulary/commit', {
        language: commitLang,
        level: commitLevel.trim() || 'A1',
        unitNo: parsedUnit,
        isGlobal: effectiveGlobal,
        classId: !effectiveGlobal && classId ? classId : null,
        drafts: selectedDrafts,
      });
      setCommitResult(res.data);
      setRows((prev) => prev.filter((r) => !r.selected));
      setExpandedClozeKey(null);
    } catch (err) {
      setVocabError(getErrorMessage(err, 'Kelimeler kaydedilemedi.'));
    } finally {
      setCommittingVocab(false);
    }
  }

  async function handleExtractExam() {
    if (!examImageFile) {
      setExamError('Lütfen bir sınav sayfası görseli seçin.');
      return;
    }
    setExamLoading(true);
    setExamError(null);
    setExamWarnings([]);
    setExamCommitAdded(null);
    try {
      const fd = new FormData();
      fd.append('image', examImageFile);
      const res = await api.post<ExamExtractResponse>('/ai-import/exam/from-image', fd);
      setExamSource(res.data.source);
      setExamWarnings(res.data.warnings ?? []);
      setQuestionRows(
        (res.data.questions ?? []).map((q) => ({
          key: nextKey('q'),
          question: {
            text: q.text ?? '',
            options: q.options && q.options.length >= 2 ? q.options.slice(0, 5) : ['', '', '', ''],
            correctIndex: q.correctIndex ?? 0,
            topicTag: q.topicTag ?? null,
            points: q.points > 0 ? q.points : 1,
          },
        })),
      );
    } catch (err) {
      setExamError(getErrorMessage(err, 'Sınav soruları çıkarılamadı.'));
    } finally {
      setExamLoading(false);
    }
  }

  function updateQuestion(key: string, patch: Partial<ExamQuestionDraftDto>) {
    setQuestionRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, question: { ...r.question, ...patch } } : r)),
    );
  }

  function updateQuestionOption(key: string, idx: number, value: string) {
    setQuestionRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) return r;
        const nextOpts = [...r.question.options];
        nextOpts[idx] = value;
        return { ...r, question: { ...r.question, options: nextOpts } };
      }),
    );
  }

  function addQuestionOption(key: string) {
    setQuestionRows((prev) =>
      prev.map((r) => {
        if (r.key !== key || r.question.options.length >= 5) return r;
        return { ...r, question: { ...r.question, options: [...r.question.options, ''] } };
      }),
    );
  }

  function removeQuestionOption(key: string, idx: number) {
    setQuestionRows((prev) =>
      prev.map((r) => {
        if (r.key !== key || r.question.options.length <= 2) return r;
        const nextOpts = r.question.options.filter((_, i) => i !== idx);
        const nextCorrect =
          r.question.correctIndex >= nextOpts.length
            ? nextOpts.length - 1
            : r.question.correctIndex > idx
              ? r.question.correctIndex - 1
              : r.question.correctIndex;
        return {
          ...r,
          question: { ...r.question, options: nextOpts, correctIndex: nextCorrect },
        };
      }),
    );
  }

  async function handleCommitExam() {
    if (!examId) {
      setExamError('Lütfen soruların ekleneceği taslak (yayınlanmamış) bir sınav seçin.');
      return;
    }
    const validQuestions = questionRows
      .map((r) => {
        const opts = r.question.options.map((o) => o.trim()).filter(Boolean).slice(0, 5);
        return {
          text: r.question.text.trim(),
          options: opts,
          correctIndex: Math.min(Math.max(0, r.question.correctIndex), Math.max(0, opts.length - 1)),
          topicTag: r.question.topicTag?.trim() || null,
          points: r.question.points > 0 ? r.question.points : 1,
        };
      })
      .filter((q) => q.text.length > 0 && q.options.length >= 2);

    if (validQuestions.length === 0) {
      setExamError('Kaydetmek için metni ve en az 2 şıkkı dolu bir soru olmalıdır.');
      return;
    }

    setCommittingExam(true);
    setExamError(null);
    setExamCommitAdded(null);
    try {
      const res = await api.post<{ added: number }>('/ai-import/exam/commit', {
        examId,
        questions: validQuestions,
      });
      setExamCommitAdded(res.data.added);
      setQuestionRows([]);
      // Refresh draft exam question counts
      if (examClassId) {
        const listRes = await api.get<ExamSummaryDto[]>(`/classes/${examClassId}/exams`);
        setExams(listRes.data.filter((e) => !e.isPublished));
      }
    } catch (err) {
      setExamError(getErrorMessage(err, 'Sorular sınava kaydedilemedi.'));
    } finally {
      setCommittingExam(false);
    }
  }

  if (!user) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI / Excel Toplu İçerik Aktarımı"
        subtitle="Ders kitabı fotoğraflarından veya Excel/CSV dosyalarından kelime ve sınav sorusu aktarın."
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab('vocab-image')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
            tab === 'vocab-image'
              ? 'bg-indigo-600 text-white'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
          }`}
        >
          <ImageIcon className="h-4 w-4" />
          Fotoğraftan Kelime (AI)
        </button>

        <button
          type="button"
          onClick={() => setTab('vocab-excel')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
            tab === 'vocab-excel'
              ? 'bg-indigo-600 text-white'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
          }`}
        >
          <FileSpreadsheet className="h-4 w-4" />
          Excel / CSV&apos;den Kelime
        </button>

        {canImportExam && (
          <button
            type="button"
            onClick={() => setTab('exam-image')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
              tab === 'exam-image'
                ? 'bg-indigo-600 text-white'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            <FileText className="h-4 w-4" />
            Fotoğraftan Sınav Sorusu (AI)
          </button>
        )}
      </div>

      {/* Tab 1: Vocabulary from Image */}
      {tab === 'vocab-image' && (
        <Card className="p-5">
          <h2 className="mb-1 text-base font-semibold text-slate-900">
            Ders Kitabı Fotoğrafından Kelime Çıkar
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            Bir sayfa fotoğrafı yükleyin (maks. 8 MB). Yapay zeka kelimeleri, Türkçe anlamlarını,
            örnek cümleleri ve boşluk doldurma sorularını taslak olarak hazırlar.
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className={labelClass}>Hedef Dil</label>
              <select
                value={extractLang}
                onChange={(e) => setExtractLang(e.target.value as TargetLang)}
                className={inputClass}
              >
                {TARGET_LANGS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.code} — {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Seviye</label>
              <input
                type="text"
                list="cefr-levels-list"
                value={extractLevel}
                onChange={(e) => setExtractLevel(e.target.value)}
                placeholder="A1"
                maxLength={10}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>Görsel Dosyası</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setVocabImageFile(e.target.files?.[0] ?? null)}
                className={`${inputClass} file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-indigo-700 hover:file:bg-indigo-100`}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              onClick={() => void handleExtractVocabFromImage()}
              loading={vocabLoading}
              disabled={!vocabImageFile}
            >
              <Sparkles className="h-4 w-4" />
              AI ile Çıkar
            </Button>
            {rows.length === 0 && (
              <Button
                variant="secondary"
                onClick={() => setRows([createEmptyVocabRow()])}
              >
                <Plus className="h-4 w-4" />
                Manuel Satır Ekle
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* Tab 2: Vocabulary from Excel/CSV */}
      {tab === 'vocab-excel' && (
        <Card className="p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Excel / CSV Dosyasından Kelime Aktar
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Örnek şablonu indirip doldurun, ardından `.xlsx` veya `.csv` dosyasını yükleyin
                (maks. 5 MB).
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              loading={downloadingTpl}
              onClick={() => void handleDownloadTemplate()}
            >
              <Download className="h-4 w-4" />
              Örnek Excel Şablonu İndir
            </Button>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className={labelClass}>Excel / CSV Dosyası</label>
              <input
                type="file"
                accept=".xlsx,.csv"
                onChange={(e) => setExcelFile(e.target.files?.[0] ?? null)}
                className={`${inputClass} file:mr-3 file:rounded-md file:border-0 file:bg-emerald-50 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-emerald-700 hover:file:bg-emerald-100`}
              />
            </div>
            <Button
              onClick={() => void handleExtractVocabFromExcel()}
              loading={vocabLoading}
              disabled={!excelFile}
            >
              <Upload className="h-4 w-4" />
              Taslakları Oku
            </Button>
          </div>
        </Card>
      )}

      {/* Shared Vocabulary Alerts & Editable Drafts Table */}
      {(tab === 'vocab-image' || tab === 'vocab-excel') && (
        <>
          {vocabError && <Alert tone="rose">{vocabError}</Alert>}

          {vocabWarnings.length > 0 && (
            <Alert tone="amber">
              <ul className="list-disc space-y-0.5 pl-4 text-xs">
                {vocabWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </Alert>
          )}

          {commitResult && (
            <Alert tone="emerald">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Kelimeler havuza kaydedildi.</p>
                  <p className="mt-0.5 text-xs">
                    Oluşturulan kelime: <strong>{commitResult.vocabularyCreated}</strong> · Atlanan
                    (mevcut): <strong>{commitResult.vocabularySkipped}</strong> · Gramer/Cloze:{' '}
                    <strong>{commitResult.grammarCreated}</strong> · Kuyruğa alınan TTS:{' '}
                    <strong>{commitResult.ttsJobsQueued}</strong>
                  </p>
                </div>
              </div>
            </Alert>
          )}

          {rows.length > 0 && (
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Düzenlenebilir Kelime Taslakları
                  </h3>
                  <Badge tone="indigo">{selectedCount} / {rows.length} seçili</Badge>
                  {vocabSource && <Badge tone="slate">Kaynak: {vocabSource}</Badge>}
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setRows((prev) => [...prev, createEmptyVocabRow()])}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Boş Satır Ekle
                </Button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 uppercase">
                    <tr>
                      <th className="w-10 px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={(e) => toggleAllRows(e.target.checked)}
                          aria-label="Tümünü seç"
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                      </th>
                      <th className="px-3 py-2.5">Kelime ({commitLang})</th>
                      <th className="px-3 py-2.5">Türkçe Anlamı</th>
                      <th className="w-32 px-3 py-2.5">Artikel / Tür</th>
                      <th className="px-3 py-2.5">Örnek Cümle</th>
                      <th className="w-28 px-3 py-2.5 text-center">Cloze</th>
                      <th className="w-12 px-3 py-2.5 text-center">Sil</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((row) => {
                      const hasCloze = Boolean(row.draft.clozeQuestion);
                      const clozeExpanded = expandedClozeKey === row.key;
                      return (
                        <Fragment key={row.key}>
                          <tr className={row.selected ? 'bg-white' : 'bg-slate-50/70 opacity-65'}>
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={row.selected}
                                onChange={(e) =>
                                  setRows((prev) =>
                                    prev.map((r) =>
                                      r.key === row.key ? { ...r, selected: e.target.checked } : r,
                                    ),
                                  )
                                }
                                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                dir={isRtl ? 'rtl' : 'ltr'}
                                lang={isRtl ? 'ar' : undefined}
                                value={row.draft.word}
                                onChange={(e) => updateDraft(row.key, { word: e.target.value })}
                                placeholder="word"
                                className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                value={row.draft.translationTr}
                                onChange={(e) =>
                                  updateDraft(row.key, { translationTr: e.target.value })
                                }
                                placeholder="Türkçe"
                                className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                value={row.draft.articleOrGender ?? ''}
                                onChange={(e) =>
                                  updateDraft(row.key, {
                                    articleOrGender: e.target.value || null,
                                  })
                                }
                                placeholder="der / noun"
                                className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                dir={isRtl ? 'rtl' : 'ltr'}
                                lang={isRtl ? 'ar' : undefined}
                                value={row.draft.exampleSentence}
                                onChange={(e) =>
                                  updateDraft(row.key, { exampleSentence: e.target.value })
                                }
                                placeholder="Örnek cümle"
                                className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedClozeKey(clozeExpanded ? null : row.key)
                                }
                                className="inline-flex items-center justify-center"
                              >
                                <Badge tone={hasCloze ? 'emerald' : 'slate'}>
                                  {hasCloze ? (clozeExpanded ? 'Kapat' : 'Var') : '+ Ekle'}
                                </Badge>
                              </button>
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <button
                                type="button"
                                onClick={() => removeVocabRow(row.key)}
                                title="Satırı sil"
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>

                          {clozeExpanded && (
                            <tr className="bg-indigo-50/30">
                              <td colSpan={7} className="px-4 py-3">
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                  <div className="sm:col-span-2">
                                    <label className={labelClass}>
                                      Cloze Cümlesi (boşluk için ___ kullanın)
                                    </label>
                                    <input
                                      type="text"
                                      dir={isRtl ? 'rtl' : 'ltr'}
                                      value={row.draft.clozeQuestion?.sentence ?? ''}
                                      onChange={(e) =>
                                        updateCloze(row.key, { sentence: e.target.value })
                                      }
                                      placeholder="I eat an ___."
                                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                                    />
                                  </div>
                                  <div>
                                    <label className={labelClass}>Doğru Cevap</label>
                                    <input
                                      type="text"
                                      dir={isRtl ? 'rtl' : 'ltr'}
                                      value={row.draft.clozeQuestion?.correctAnswer ?? ''}
                                      onChange={(e) =>
                                        updateCloze(row.key, { correctAnswer: e.target.value })
                                      }
                                      placeholder="apple"
                                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                                    />
                                  </div>
                                  <div>
                                    <label className={labelClass}>
                                      Seçenekler (noktalı virgül ile ayırın)
                                    </label>
                                    <input
                                      type="text"
                                      value={(row.draft.clozeQuestion?.options ?? []).join('; ')}
                                      onChange={(e) =>
                                        updateCloze(row.key, {
                                          options: e.target.value.split(';').map((s) => s.trim()),
                                        })
                                      }
                                      placeholder="apple; book; water"
                                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                                    />
                                  </div>
                                  <div className="sm:col-span-2 flex items-end gap-2">
                                    <div className="flex-1">
                                      <label className={labelClass}>Açıklama (isteğe bağlı)</label>
                                      <input
                                        type="text"
                                        value={row.draft.clozeQuestion?.explanation ?? ''}
                                        onChange={(e) =>
                                          updateCloze(row.key, {
                                            explanation: e.target.value || null,
                                          })
                                        }
                                        placeholder="Kısa gramer notu"
                                        className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                                      />
                                    </div>
                                    {hasCloze && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => {
                                          updateDraft(row.key, { clozeQuestion: null });
                                          setExpandedClozeKey(null);
                                        }}
                                      >
                                        Cloze Temizle
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Commit Bar */}
              <div className="border-t border-slate-200 bg-slate-50 px-5 py-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
                  <div>
                    <label className={labelClass}>Hedef Dil</label>
                    <select
                      value={commitLang}
                      onChange={(e) => setCommitLang(e.target.value as TargetLang)}
                      className={inputClass}
                    >
                      {TARGET_LANGS.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.code} — {l.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={labelClass}>Seviye</label>
                    <input
                      type="text"
                      list="cefr-levels-list"
                      value={commitLevel}
                      onChange={(e) => setCommitLevel(e.target.value)}
                      maxLength={10}
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Ünite No</label>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={unitNo}
                      onChange={(e) => setUnitNo(e.target.value)}
                      className={inputClass}
                    />
                  </div>

                  {isSuperAdmin ? (
                    <div className="flex items-center pb-2">
                      <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={isGlobal}
                          onChange={(e) => setIsGlobal(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        Global Havuz
                      </label>
                    </div>
                  ) : (
                    <div>
                      <label className={labelClass}>Sınıf (İsteğe bağlı)</label>
                      <select
                        value={classId}
                        onChange={(e) => setClassId(e.target.value)}
                        className={inputClass}
                      >
                        <option value="">Tüm Kurum</option>
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <Button
                      className="w-full"
                      loading={committingVocab}
                      disabled={selectedCount === 0}
                      onClick={() => void handleCommitVocabulary()}
                    >
                      <Save className="h-4 w-4" />
                      Seçilileri Havuza Kaydet &amp; TTS Başlat
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          )}
        </>
      )}

      {/* Tab 3: Exam Questions from Image */}
      {tab === 'exam-image' && canImportExam && (
        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="mb-1 text-base font-semibold text-slate-900">
              Fotoğraftan Sınav Sorusu Çıkar (AI)
            </h2>
            <p className="mb-4 text-xs text-slate-500">
              Soruların ekleneceği sınıfı ve henüz yayınlanmamış (taslak) bir sınavı seçin,
              ardından sınav sayfası fotoğrafını yükleyin.
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className={labelClass}>Sınıf</label>
                <select
                  value={examClassId}
                  onChange={(e) => setExamClassId(e.target.value)}
                  className={inputClass}
                >
                  {classes.length === 0 ? (
                    <option value="">Sınıf bulunamadı</option>
                  ) : (
                    classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className={labelClass}>Taslak Sınav (Yayınlanmamış)</label>
                <select
                  value={examId}
                  onChange={(e) => setExamId(e.target.value)}
                  disabled={loadingExams || exams.length === 0}
                  className={inputClass}
                >
                  {loadingExams ? (
                    <option value="">Yükleniyor...</option>
                  ) : exams.length === 0 ? (
                    <option value="">Taslak sınav yok</option>
                  ) : (
                    exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.title} ({ex.questionCount} soru)
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className={labelClass}>Sınav Sayfası Fotoğrafı</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setExamImageFile(e.target.files?.[0] ?? null)}
                  className={`${inputClass} file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-indigo-700 hover:file:bg-indigo-100`}
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                onClick={() => void handleExtractExam()}
                loading={examLoading}
                disabled={!examImageFile}
              >
                <Sparkles className="h-4 w-4" />
                Soruları Çıkar
              </Button>
              {questionRows.length === 0 && (
                <Button
                  variant="secondary"
                  onClick={() => setQuestionRows([createEmptyQuestionRow()])}
                >
                  <Plus className="h-4 w-4" />
                  Manuel Soru Ekle
                </Button>
              )}
            </div>
          </Card>

          {examError && <Alert tone="rose">{examError}</Alert>}

          {examWarnings.length > 0 && (
            <Alert tone="amber">
              <ul className="list-disc space-y-0.5 pl-4 text-xs">
                {examWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </Alert>
          )}

          {examCommitAdded !== null && (
            <Alert tone="emerald">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  <strong>{examCommitAdded}</strong> soru seçili sınava başarıyla eklendi.
                </span>
              </div>
            </Alert>
          )}

          {questionRows.length > 0 && (
            <Card className="p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Çıkarılan Sınav Soruları
                  </h3>
                  <Badge tone="indigo">{questionRows.length} soru</Badge>
                  {examSource && <Badge tone="slate">Kaynak: {examSource}</Badge>}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setQuestionRows((prev) => [...prev, createEmptyQuestionRow()])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Boş Soru Ekle
                  </Button>
                  <Button
                    size="sm"
                    loading={committingExam}
                    disabled={!examId}
                    onClick={() => void handleCommitExam()}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Sınava Kaydet
                  </Button>
                </div>
              </div>

              <div className="space-y-4">
                {questionRows.map((row, qIdx) => (
                  <div
                    key={row.key}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                  >
                    <div className="mb-3 flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Badge tone="slate">Soru {qIdx + 1}</Badge>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 text-xs text-slate-600">
                          Puan:
                          <input
                            type="number"
                            min={0.5}
                            step={0.5}
                            value={row.question.points}
                            onChange={(e) =>
                              updateQuestion(row.key, {
                                points: Number(e.target.value) || 1,
                              })
                            }
                            className="w-16 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setQuestionRows((prev) => prev.filter((r) => r.key !== row.key))
                          }
                          title="Soruyu sil"
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={row.question.text}
                      onChange={(e) => updateQuestion(row.key, { text: e.target.value })}
                      placeholder="Soru metni..."
                      className={`${inputClass} mb-3 text-xs`}
                    />

                    <div className="space-y-2">
                      {row.question.options.map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`correct-${row.key}`}
                            checked={row.question.correctIndex === optIdx}
                            onChange={() =>
                              updateQuestion(row.key, { correctIndex: optIdx })
                            }
                            title="Doğru şık olarak işaretle"
                            className="h-4 w-4 border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span className="w-5 text-xs font-semibold text-slate-600">
                            {OPTION_KEYS[optIdx] ?? optIdx + 1})
                          </span>
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) =>
                              updateQuestionOption(row.key, optIdx, e.target.value)
                            }
                            placeholder={`${OPTION_KEYS[optIdx] ?? ''} şıkkı`}
                            className="flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                          />
                          {row.question.options.length > 2 && (
                            <button
                              type="button"
                              onClick={() => removeQuestionOption(row.key, optIdx)}
                              className="text-xs text-slate-400 hover:text-rose-600"
                              title="Şıkkı kaldır"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      ))}

                      {row.question.options.length < 5 && (
                        <button
                          type="button"
                          onClick={() => addQuestionOption(row.key)}
                          className="mt-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
                        >
                          + Şık Ekle
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      <datalist id="cefr-levels-list">
        {CEFR_LEVELS.map((lvl) => (
          <option key={lvl} value={lvl} />
        ))}
      </datalist>
    </div>
  );
}
