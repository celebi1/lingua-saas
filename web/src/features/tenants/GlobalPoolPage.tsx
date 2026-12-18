import { useEffect, useState } from 'react';
import { Globe2, Plus } from 'lucide-react';
import { api, getErrorMessage } from '../../api/client';
import {
  TARGET_LANGS,
  type GrammarDto,
  type GrammarKind,
  type TargetLang,
  type VocabularyDto,
} from '../../api/types';
import { DirectionalText } from '../../components/DirectionalText';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  Spinner,
  inputClass,
  labelClass,
} from '../../components/Ui';

export function GlobalPoolPage() {
  const [tab, setTab] = useState<'vocab' | 'grammar'>('vocab');
  const [language, setLanguage] = useState<TargetLang>('EN');
  const [level, setLevel] = useState('A1');
  const [unitNo, setUnitNo] = useState('1');
  const [grammarKindFilter, setGrammarKindFilter] = useState<string>('');

  const [vocab, setVocab] = useState<VocabularyDto[]>([]);
  const [grammar, setGrammar] = useState<GrammarDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Vocab form
  const [word, setWord] = useState('');
  const [meaningTr, setMeaningTr] = useState('');
  const [exampleSentence, setExampleSentence] = useState('');
  const [grammarTag, setGrammarTag] = useState('');
  const [audioUrl, setAudioUrl] = useState('');

  // Grammar form
  const [gKind, setGKind] = useState<GrammarKind>('Cloze');
  const [tokensStr, setTokensStr] = useState('');
  const [blankIndex, setBlankIndex] = useState('0');
  const [optionsStr, setOptionsStr] = useState('');
  const [correctAnswer, setCorrectAnswer] = useState('');
  const [explanation, setExplanation] = useState('');
  const [translationTr, setTranslationTr] = useState('');

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (language) params.set('language', language);
      if (level.trim()) params.set('level', level.trim());
      if (unitNo.trim()) params.set('unitNo', unitNo.trim());
      if (tab === 'vocab') {
        const res = await api.get<VocabularyDto[]>(`/games/vocabulary?${params.toString()}`);
        setVocab(res.data);
      } else {
        if (grammarKindFilter) params.set('kind', grammarKindFilter);
        const res = await api.get<GrammarDto[]>(`/games/grammar?${params.toString()}`);
        setGrammar(res.data);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [tab, language, level, unitNo, grammarKindFilter]);

  async function handleCreateVocab(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/games/vocabulary', {
        language,
        level: level.trim() || 'A1',
        unitNo: Number(unitNo) || 1,
        word,
        meaningTr,
        exampleSentence,
        grammarTag: grammarTag.trim() || null,
        audioUrl: audioUrl.trim() || null,
        isGlobal: true,
        classId: null,
      });
      setModalOpen(false);
      setWord('');
      setMeaningTr('');
      setExampleSentence('');
      setGrammarTag('');
      setAudioUrl('');
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateGrammar(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const tokens = tokensStr.split(',').map((s) => s.trim()).filter(Boolean);
      const options = optionsStr.split(',').map((s) => s.trim()).filter(Boolean);
      await api.post('/games/grammar', {
        language,
        level: level.trim() || 'A1',
        unitNo: Number(unitNo) || 1,
        kind: gKind,
        payload: {
          tokens,
          blankIndex: gKind === 'Cloze' ? Number(blankIndex) : null,
          options,
          correctAnswer: correctAnswer.trim(),
          explanation: explanation.trim() || null,
          translationTr: translationTr.trim() || null,
        },
        isGlobal: true,
        classId: null,
      });
      setModalOpen(false);
      setTokensStr('');
      setOptionsStr('');
      setCorrectAnswer('');
      setExplanation('');
      setTranslationTr('');
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Global Oyun Havuzu"
        subtitle="6 dil için ortak kelime ve gramer içeriklerini yönetin"
        actions={
          <Button onClick={() => { setFormError(null); setModalOpen(true); }}>
            <Plus className="h-4 w-4" /> {tab === 'vocab' ? 'Kelime Ekle' : 'Gramer Ekle'}
          </Button>
        }
      />

      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setTab('vocab')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'vocab' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'}`}
            >
              Kelimeler
            </button>
            <button
              type="button"
              onClick={() => setTab('grammar')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'grammar' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'}`}
            >
              Gramer
            </button>
          </div>

          <div className="w-36">
            <label className={labelClass}>Dil</label>
            <select className={inputClass} value={language} onChange={(e) => setLanguage(e.target.value as TargetLang)}>
              {TARGET_LANGS.map((l) => (
                <option key={l.code} value={l.code}>{l.code} — {l.label}</option>
              ))}
            </select>
          </div>
          <div className="w-24">
            <label className={labelClass}>Seviye</label>
            <input className={inputClass} value={level} onChange={(e) => setLevel(e.target.value)} placeholder="A1" />
          </div>
          <div className="w-24">
            <label className={labelClass}>Ünite</label>
            <input type="number" min={1} className={inputClass} value={unitNo} onChange={(e) => setUnitNo(e.target.value)} />
          </div>
          {tab === 'grammar' && (
            <div className="w-40">
              <label className={labelClass}>Tür</label>
              <select className={inputClass} value={grammarKindFilter} onChange={(e) => setGrammarKindFilter(e.target.value)}>
                <option value="">Tümü</option>
                <option value="Cloze">Boşluk Doldurma</option>
                <option value="SentenceBuilder">Cümle Kurma</option>
              </select>
            </div>
          )}
        </div>
      </Card>

      {error && <Alert className="mb-4">{error}</Alert>}

      {loading ? (
        <Spinner />
      ) : tab === 'vocab' ? (
        vocab.length === 0 ? (
          <EmptyState title="Kelime bulunamadı" icon={<Globe2 className="h-8 w-8" />} />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Kelime</th>
                    <th className="px-4 py-3">Türkçe Anlamı</th>
                    <th className="px-4 py-3">Örnek Cümle</th>
                    <th className="px-4 py-3">Etiket</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {vocab.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        <DirectionalText lang={v.language} isRtl={v.isRtl}>{v.word}</DirectionalText>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{v.meaningTr}</td>
                      <td className="px-4 py-3 text-slate-600">
                        <DirectionalText lang={v.language} isRtl={v.isRtl}>{v.exampleSentence}</DirectionalText>
                      </td>
                      <td className="px-4 py-3">
                        {v.grammarTag ? <Badge tone="indigo">{v.grammarTag}</Badge> : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      ) : grammar.length === 0 ? (
        <EmptyState title="Gramer içeriği bulunamadı" icon={<Globe2 className="h-8 w-8" />} />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {grammar.map((g) => (
            <Card key={g.id} className="p-4">
              <div className="mb-2 flex items-center justify-between">
                <Badge tone="indigo">{g.kind === 'Cloze' ? 'Boşluk Doldurma' : 'Cümle Kurma'}</Badge>
                <span className="text-xs text-slate-400">{g.language} · {g.level} · Ü{g.unitNo}</span>
              </div>
              <DirectionalText lang={g.language} isRtl={g.isRtl} as="p" className="text-sm font-medium text-slate-900">
                {g.payload.tokens.map((t, i) => (g.kind === 'Cloze' && i === g.payload.blankIndex ? '___' : t)).join(' ')}
              </DirectionalText>
              <p className="mt-1 text-xs text-emerald-700">
                Doğru cevap:{' '}
                <DirectionalText lang={g.language} isRtl={g.isRtl} className="font-semibold">
                  {g.payload.correctAnswer}
                </DirectionalText>
              </p>
              {g.payload.translationTr && (
                <p className="mt-0.5 text-xs text-slate-500">Çeviri: {g.payload.translationTr}</p>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={tab === 'vocab' ? `Global Kelime Ekle (${language} ${level} Ü${unitNo})` : `Global Gramer Ekle (${language} ${level} Ü${unitNo})`}
      >
        {tab === 'vocab' ? (
          <form onSubmit={handleCreateVocab} className="space-y-3">
            {formError && <Alert>{formError}</Alert>}
            <div>
              <label className={labelClass}>Kelime</label>
              <input className={inputClass} dir={language === 'AR' ? 'rtl' : 'ltr'} required value={word} onChange={(e) => setWord(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Türkçe Anlamı</label>
              <input className={inputClass} required value={meaningTr} onChange={(e) => setMeaningTr(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Örnek Cümle</label>
              <input className={inputClass} dir={language === 'AR' ? 'rtl' : 'ltr'} required value={exampleSentence} onChange={(e) => setExampleSentence(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Gramer Etiketi</label>
                <input className={inputClass} placeholder="noun, verb..." value={grammarTag} onChange={(e) => setGrammarTag(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Ses URL</label>
                <input className={inputClass} placeholder="https://..." value={audioUrl} onChange={(e) => setAudioUrl(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>İptal</Button>
              <Button type="submit" loading={saving}>Ekle</Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCreateGrammar} className="space-y-3">
            {formError && <Alert>{formError}</Alert>}
            <div>
              <label className={labelClass}>Tür</label>
              <select className={inputClass} value={gKind} onChange={(e) => setGKind(e.target.value as GrammarKind)}>
                <option value="Cloze">Boşluk Doldurma (Cloze)</option>
                <option value="SentenceBuilder">Cümle Kurma (SentenceBuilder)</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Tokenlar (virgülle ayırın)</label>
              <input className={inputClass} dir={language === 'AR' ? 'rtl' : 'ltr'} required placeholder="I, am, a, student" value={tokensStr} onChange={(e) => setTokensStr(e.target.value)} />
            </div>
            {gKind === 'Cloze' && (
              <div>
                <label className={labelClass}>Boşluk İndeksi (0 tabanlı)</label>
                <input type="number" min={0} className={inputClass} value={blankIndex} onChange={(e) => setBlankIndex(e.target.value)} />
              </div>
            )}
            <div>
              <label className={labelClass}>
                {gKind === 'Cloze' ? 'Seçenekler (virgülle ayırın)' : 'Çeldirici Bloklar (isteğe bağlı, virgülle)'}
              </label>
              <input className={inputClass} dir={language === 'AR' ? 'rtl' : 'ltr'} placeholder="am, is, are" value={optionsStr} onChange={(e) => setOptionsStr(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Doğru Cevap</label>
              <input className={inputClass} dir={language === 'AR' ? 'rtl' : 'ltr'} required placeholder={gKind === 'Cloze' ? 'am' : 'I am a student'} value={correctAnswer} onChange={(e) => setCorrectAnswer(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Türkçe Çeviri</label>
              <input className={inputClass} value={translationTr} onChange={(e) => setTranslationTr(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Açıklama</label>
              <input className={inputClass} value={explanation} onChange={(e) => setExplanation(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>İptal</Button>
              <Button type="submit" loading={saving}>Ekle</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
