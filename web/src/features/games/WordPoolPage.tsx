import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  FolderPlus,
  Globe2,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { api, getErrorMessage } from '../../api/client';
import {
  TARGET_LANGS,
  type TargetLang,
  type VocabularyDto,
  type WordSetDto,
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

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export function WordPoolPage() {
  const [tab, setTab] = useState<'tenant' | 'global'>('tenant');
  const [error, setError] = useState<string | null>(null);

  // Tenant state
  const [wordSets, setWordSets] = useState<WordSetDto[]>([]);
  const [selectedSetId, setSelectedSetId] = useState<string | null>(null); // null = all tenant words
  const [tenantVocab, setTenantVocab] = useState<VocabularyDto[]>([]);
  const [tenantLangFilter, setTenantLangFilter] = useState<string>('');
  const [tenantSearch, setTenantSearch] = useState('');
  const [loadingSets, setLoadingSets] = useState(true);
  const [loadingTenantVocab, setLoadingTenantVocab] = useState(true);

  // Global state
  const [globalVocab, setGlobalVocab] = useState<VocabularyDto[]>([]);
  const [globalLang, setGlobalLang] = useState<string>('EN');
  const [globalLevel, setGlobalLevel] = useState<string>('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [loadingGlobal, setLoadingGlobal] = useState(false);

  // WordSet modal
  const [setModalOpen, setSetModalOpen] = useState(false);
  const [editingSet, setEditingSet] = useState<WordSetDto | null>(null);
  const [wsName, setWsName] = useState('');
  const [wsDesc, setWsDesc] = useState('');
  const [wsLang, setWsLang] = useState<TargetLang>('EN');
  const [wsLevel, setWsLevel] = useState('A1');
  const [wsUnitNo, setWsUnitNo] = useState(1);

  // Vocab modal
  const [vocabModalOpen, setVocabModalOpen] = useState(false);
  const [editingVocab, setEditingVocab] = useState<VocabularyDto | null>(null);
  const [vWordSetId, setVWordSetId] = useState<string>('');
  const [vLang, setVLang] = useState<TargetLang>('EN');
  const [vLevel, setVLevel] = useState('A1');
  const [vUnitNo, setVUnitNo] = useState(1);
  const [vWord, setVWord] = useState('');
  const [vMeaningTr, setVMeaningTr] = useState('');
  const [vExample, setVExample] = useState('');
  const [vGrammarTag, setVGrammarTag] = useState('');

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadWordSets = useCallback(async () => {
    setLoadingSets(true);
    try {
      const res = await api.get<WordSetDto[]>('/games/word-sets');
      setWordSets(res.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Kelime setleri yüklenemedi.'));
    } finally {
      setLoadingSets(false);
    }
  }, []);

  const loadTenantVocab = useCallback(async () => {
    setLoadingTenantVocab(true);
    setError(null);
    try {
      const params = new URLSearchParams({ scope: 'Tenant' });
      if (selectedSetId) params.set('wordSetId', selectedSetId);
      if (tenantLangFilter) params.set('language', tenantLangFilter);
      const res = await api.get<VocabularyDto[]>(`/games/vocabulary?${params.toString()}`);
      setTenantVocab(res.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Kurum kelimeleri yüklenemedi.'));
    } finally {
      setLoadingTenantVocab(false);
    }
  }, [selectedSetId, tenantLangFilter]);

  const loadGlobalVocab = useCallback(async () => {
    setLoadingGlobal(true);
    setError(null);
    try {
      const params = new URLSearchParams({ scope: 'Global' });
      if (globalLang) params.set('language', globalLang);
      if (globalLevel) params.set('level', globalLevel);
      const res = await api.get<VocabularyDto[]>(`/games/vocabulary?${params.toString()}`);
      setGlobalVocab(res.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Global havuz yüklenemedi.'));
    } finally {
      setLoadingGlobal(false);
    }
  }, [globalLang, globalLevel]);

  useEffect(() => {
    void loadWordSets();
  }, [loadWordSets]);

  useEffect(() => {
    if (tab === 'tenant') {
      void loadTenantVocab();
    } else {
      void loadGlobalVocab();
    }
  }, [tab, loadTenantVocab, loadGlobalVocab]);

  const wordSetMap = useMemo(() => {
    const m = new Map<string, WordSetDto>();
    for (const ws of wordSets) m.set(ws.id, ws);
    return m;
  }, [wordSets]);

  const selectedSet = selectedSetId ? wordSetMap.get(selectedSetId) ?? null : null;

  const filteredTenantVocab = useMemo(() => {
    const q = tenantSearch.trim().toLowerCase();
    if (!q) return tenantVocab;
    return tenantVocab.filter(
      (v) =>
        v.word.toLowerCase().includes(q) ||
        v.meaningTr.toLowerCase().includes(q) ||
        v.exampleSentence.toLowerCase().includes(q),
    );
  }, [tenantVocab, tenantSearch]);

  const filteredGlobalVocab = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return globalVocab;
    return globalVocab.filter(
      (v) =>
        v.word.toLowerCase().includes(q) ||
        v.meaningTr.toLowerCase().includes(q) ||
        v.exampleSentence.toLowerCase().includes(q),
    );
  }, [globalVocab, globalSearch]);

  // WordSet handlers
  function openCreateSet() {
    setFormError(null);
    setEditingSet(null);
    setWsName('');
    setWsDesc('');
    setWsLang((tenantLangFilter as TargetLang) || 'EN');
    setWsLevel('A1');
    setWsUnitNo(1);
    setSetModalOpen(true);
  }

  function openEditSet(ws: WordSetDto) {
    setFormError(null);
    setEditingSet(ws);
    setWsName(ws.name);
    setWsDesc(ws.description ?? '');
    setWsLang(ws.language);
    setWsLevel(ws.level);
    setWsUnitNo(ws.unitNo);
    setSetModalOpen(true);
  }

  async function handleSaveSet(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        name: wsName.trim(),
        description: wsDesc.trim() || null,
        language: wsLang,
        level: wsLevel,
        unitNo: Number(wsUnitNo) || 1,
      };
      if (editingSet) {
        await api.put(`/games/word-sets/${editingSet.id}`, payload);
      } else {
        const res = await api.post<WordSetDto>('/games/word-sets', payload);
        setSelectedSetId(res.data.id);
      }
      setSetModalOpen(false);
      await loadWordSets();
    } catch (err) {
      setFormError(getErrorMessage(err, 'Set kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSet(ws: WordSetDto) {
    if (!window.confirm(`"${ws.name}" setini silmek istediğinize emin misiniz?`)) return;
    setError(null);
    try {
      await api.delete(`/games/word-sets/${ws.id}`);
      if (selectedSetId === ws.id) setSelectedSetId(null);
      await Promise.all([loadWordSets(), loadTenantVocab()]);
    } catch (err) {
      setError(getErrorMessage(err, 'Set silinemedi.'));
    }
  }

  // Vocab handlers
  function openCreateVocab() {
    setFormError(null);
    setEditingVocab(null);
    setVWordSetId(selectedSetId ?? '');
    setVLang(selectedSet?.language ?? (tenantLangFilter as TargetLang) ?? 'EN');
    setVLevel(selectedSet?.level ?? 'A1');
    setVUnitNo(selectedSet?.unitNo ?? 1);
    setVWord('');
    setVMeaningTr('');
    setVExample('');
    setVGrammarTag('');
    setVocabModalOpen(true);
  }

  function openEditVocab(v: VocabularyDto) {
    setFormError(null);
    setEditingVocab(v);
    setVWordSetId(v.wordSetId ?? '');
    setVLang(v.language);
    setVLevel(v.level);
    setVUnitNo(v.unitNo);
    setVWord(v.word);
    setVMeaningTr(v.meaningTr);
    setVExample(v.exampleSentence);
    setVGrammarTag(v.grammarTag ?? '');
    setVocabModalOpen(true);
  }

  async function handleSaveVocab(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        language: vLang,
        level: vLevel,
        unitNo: Number(vUnitNo) || 1,
        word: vWord.trim(),
        meaningTr: vMeaningTr.trim(),
        exampleSentence: vExample.trim(),
        grammarTag: vGrammarTag.trim() || null,
        audioUrl: editingVocab?.audioUrl ?? null,
        isGlobal: false,
        classId: editingVocab?.classId ?? null,
        wordSetId: vWordSetId || null,
      };
      if (editingVocab) {
        await api.put(`/games/vocabulary/${editingVocab.id}`, payload);
      } else {
        await api.post('/games/vocabulary', payload);
      }
      setVocabModalOpen(false);
      await Promise.all([loadTenantVocab(), loadWordSets()]);
    } catch (err) {
      setFormError(getErrorMessage(err, 'Kelime kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteVocab(v: VocabularyDto) {
    if (!window.confirm(`"${v.word}" kelimesini silmek istediğinize emin misiniz?`)) return;
    setError(null);
    try {
      await api.delete(`/games/vocabulary/${v.id}`);
      await Promise.all([loadTenantVocab(), loadWordSets()]);
    } catch (err) {
      setError(getErrorMessage(err, 'Kelime silinemedi.'));
    }
  }

  return (
    <div>
      <PageHeader
        title="Kelime Havuzu"
        subtitle="Kurumunuza özel kelime setleri oluşturun, yönetin ve global havuzu inceleyin"
        actions={
          tab === 'tenant' ? (
            <>
              <Button variant="secondary" onClick={openCreateSet}>
                <FolderPlus className="h-4 w-4" /> Yeni Set
              </Button>
              <Button onClick={openCreateVocab}>
                <Plus className="h-4 w-4" /> Kelime Ekle
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="mb-5 inline-flex rounded-lg border border-slate-200 bg-white p-1">
        <button
          type="button"
          onClick={() => setTab('tenant')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'tenant' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <BookMarked className="h-3.5 w-3.5" /> Kurum Kelimelerim / Setler
        </button>
        <button
          type="button"
          onClick={() => setTab('global')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'global' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Globe2 className="h-3.5 w-3.5" /> Global Havuz
        </button>
      </div>

      {error && <Alert className="mb-4">{error}</Alert>}

      {tab === 'tenant' ? (
        <div className="flex flex-col gap-5 lg:flex-row">
          {/* Left pane: Word Sets */}
          <div className="w-full shrink-0 space-y-2.5 lg:w-72 xl:w-80">
            <button
              type="button"
              onClick={() => setSelectedSetId(null)}
              className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                selectedSetId === null
                  ? 'border-indigo-500 bg-indigo-50/70 text-indigo-950 shadow-2xs'
                  : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Layers className="h-4 w-4 text-indigo-600" />
                <div>
                  <p className="text-sm font-semibold">Tüm Kurum Kelimeleri</p>
                  <p className="text-[11px] text-slate-500">{wordSets.length} set</p>
                </div>
              </div>
            </button>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Kelime Setleri
              </span>
              <button
                type="button"
                onClick={openCreateSet}
                className="text-xs font-medium text-indigo-600 hover:underline"
              >
                + Yeni Set
              </button>
            </div>

            {loadingSets ? (
              <Spinner className="py-6" />
            ) : wordSets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
                Henüz kelime seti oluşturmadınız.
              </div>
            ) : (
              <div className="space-y-2">
                {wordSets.map((ws) => {
                  const active = selectedSetId === ws.id;
                  return (
                    <div
                      key={ws.id}
                      onClick={() => setSelectedSetId(ws.id)}
                      className={`group cursor-pointer rounded-xl border p-3.5 transition-colors ${
                        active
                          ? 'border-indigo-500 bg-indigo-50/60 shadow-2xs'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">{ws.name}</p>
                        <div
                          className="flex shrink-0 items-center gap-0.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => openEditSet(ws)}
                            title="Seti düzenle"
                            className="rounded p-1 text-slate-400 hover:bg-white hover:text-indigo-600"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSet(ws)}
                            title="Seti sil"
                            className="rounded p-1 text-slate-400 hover:bg-white hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      {ws.description && (
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                          {ws.description}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Badge tone="indigo">{ws.language}</Badge>
                        <Badge tone="slate">{ws.level} • Ü{ws.unitNo}</Badge>
                        <span className="ml-auto text-[11px] font-semibold text-slate-600">
                          {ws.wordCount} kelime
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right pane: Vocabulary list */}
          <div className="min-w-0 flex-1 space-y-4">
            <Card className="p-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    className={`${inputClass} pl-9`}
                    placeholder="Kelime, anlam veya örnek cümle ara..."
                    value={tenantSearch}
                    onChange={(e) => setTenantSearch(e.target.value)}
                  />
                </div>
                <select
                  className={`${inputClass} w-40`}
                  value={tenantLangFilter}
                  onChange={(e) => setTenantLangFilter(e.target.value)}
                >
                  <option value="">Tüm Diller</option>
                  {TARGET_LANGS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code} — {l.label}
                    </option>
                  ))}
                </select>
                <span className="text-xs font-medium text-slate-500">
                  {filteredTenantVocab.length} kayıt
                </span>
              </div>
            </Card>

            {selectedSet && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/40 px-4 py-2.5 text-xs">
                <div>
                  <span className="font-semibold text-indigo-950">{selectedSet.name}</span>
                  {selectedSet.description && (
                    <span className="ml-2 text-slate-600">{selectedSet.description}</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge tone="indigo">{selectedSet.language}</Badge>
                  <Badge tone="slate">{selectedSet.level} • Ü{selectedSet.unitNo}</Badge>
                </div>
              </div>
            )}

            {loadingTenantVocab ? (
              <Spinner />
            ) : filteredTenantVocab.length === 0 ? (
              <EmptyState
                title="Kelime bulunamadı"
                description={
                  selectedSet
                    ? 'Bu sete henüz kelime eklenmemiş.'
                    : 'Kurum havuzunuza yeni kelime ekleyerek başlayın.'
                }
                icon={<BookMarked className="h-8 w-8" />}
                action={
                  <Button size="sm" onClick={openCreateVocab}>
                    <Plus className="h-4 w-4" /> Kelime Ekle
                  </Button>
                }
              />
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Kelime</th>
                        <th className="px-4 py-3">Türkçe Anlamı</th>
                        <th className="px-4 py-3">Örnek Cümle</th>
                        <th className="px-4 py-3">Konum</th>
                        {!selectedSetId && <th className="px-4 py-3">Set</th>}
                        <th className="px-4 py-3 text-right">İşlem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredTenantVocab.map((v) => {
                        const ws = v.wordSetId ? wordSetMap.get(v.wordSetId) : undefined;
                        return (
                          <tr key={v.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">
                                <DirectionalText lang={v.language} isRtl={v.isRtl}>
                                  {v.word}
                                </DirectionalText>
                              </p>
                              {v.grammarTag && (
                                <Badge tone="indigo" className="mt-1">
                                  {v.grammarTag}
                                </Badge>
                              )}
                            </td>
                            <td className="px-4 py-3 text-slate-700">{v.meaningTr}</td>
                            <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                              <DirectionalText lang={v.language} isRtl={v.isRtl}>
                                {v.exampleSentence}
                              </DirectionalText>
                            </td>
                            <td className="px-4 py-3 text-xs whitespace-nowrap">
                              <Badge tone="slate">
                                {v.language} • {v.level} • Ü{v.unitNo}
                              </Badge>
                            </td>
                            {!selectedSetId && (
                              <td className="px-4 py-3 text-xs">
                                {ws ? (
                                  <Badge tone="emerald">{ws.name}</Badge>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                            )}
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openEditVocab(v)}
                                  title="Düzenle"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                  onClick={() => void handleDeleteVocab(v)}
                                  title="Sil"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        </div>
      ) : (
        /* Global Pool (read-only) */
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-44">
                <label className={labelClass}>Dil</label>
                <select
                  className={inputClass}
                  value={globalLang}
                  onChange={(e) => setGlobalLang(e.target.value)}
                >
                  <option value="">Tüm Diller</option>
                  {TARGET_LANGS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code} — {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-32">
                <label className={labelClass}>Seviye</label>
                <select
                  className={inputClass}
                  value={globalLevel}
                  onChange={(e) => setGlobalLevel(e.target.value)}
                >
                  <option value="">Tümü</option>
                  {LEVELS.map((lv) => (
                    <option key={lv} value={lv}>
                      {lv}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-[220px] flex-1">
                <label className={labelClass}>Ara</label>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    className={`${inputClass} pl-9`}
                    placeholder="Kelime veya anlam ara..."
                    value={globalSearch}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                  />
                </div>
              </div>
              <span className="pb-2 text-xs font-medium text-slate-500">
                {filteredGlobalVocab.length} kayıt
              </span>
            </div>
          </Card>

          {loadingGlobal ? (
            <Spinner />
          ) : filteredGlobalVocab.length === 0 ? (
            <EmptyState
              title="Global havuzda kelime bulunamadı"
              description="Filtreleri değiştirerek tekrar deneyin."
              icon={<Globe2 className="h-8 w-8" />}
            />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Kelime</th>
                      <th className="px-4 py-3">Türkçe Anlamı</th>
                      <th className="px-4 py-3">Örnek Cümle</th>
                      <th className="px-4 py-3">Konum</th>
                      <th className="px-4 py-3">Kaynak</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredGlobalVocab.map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">
                            <DirectionalText lang={v.language} isRtl={v.isRtl}>
                              {v.word}
                            </DirectionalText>
                          </p>
                          {v.grammarTag && (
                            <Badge tone="indigo" className="mt-1">
                              {v.grammarTag}
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{v.meaningTr}</td>
                        <td className="max-w-md px-4 py-3 text-xs text-slate-600">
                          <DirectionalText lang={v.language} isRtl={v.isRtl}>
                            {v.exampleSentence}
                          </DirectionalText>
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <Badge tone="slate">
                            {v.language} • {v.level} • Ü{v.unitNo}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone="sky">Global</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Create / Edit Word Set Modal */}
      <Modal
        open={setModalOpen}
        onClose={() => setSetModalOpen(false)}
        title={editingSet ? 'Kelime Setini Düzenle' : 'Yeni Kelime Seti'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveSet} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          <div>
            <label className={labelClass}>Set Adı</label>
            <input
              className={inputClass}
              required
              placeholder="Örn. YDS Akademik Fiiller"
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Açıklama (isteğe bağlı)</label>
            <textarea
              rows={2}
              className={inputClass}
              placeholder="Kısa açıklama..."
              value={wsDesc}
              onChange={(e) => setWsDesc(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Dil</label>
              <select
                className={inputClass}
                value={wsLang}
                onChange={(e) => setWsLang(e.target.value as TargetLang)}
              >
                {TARGET_LANGS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Seviye</label>
              <select
                className={inputClass}
                value={wsLevel}
                onChange={(e) => setWsLevel(e.target.value)}
              >
                {LEVELS.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Ünite No</label>
              <input
                type="number"
                min={1}
                required
                className={inputClass}
                value={wsUnitNo}
                onChange={(e) => setWsUnitNo(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setSetModalOpen(false)}>
              İptal
            </Button>
            <Button type="submit" loading={saving}>
              {editingSet ? 'Kaydet' : 'Oluştur'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Vocabulary Modal */}
      <Modal
        open={vocabModalOpen}
        onClose={() => setVocabModalOpen(false)}
        title={editingVocab ? 'Kelimeyi Düzenle' : 'Yeni Kelime Ekle'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveVocab} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          <div>
            <label className={labelClass}>Kelime Seti (isteğe bağlı)</label>
            <select
              className={inputClass}
              value={vWordSetId}
              onChange={(e) => {
                const id = e.target.value;
                setVWordSetId(id);
                const ws = wordSetMap.get(id);
                if (ws) {
                  setVLang(ws.language);
                  setVLevel(ws.level);
                  setVUnitNo(ws.unitNo);
                }
              }}
            >
              <option value="">Set seçilmedi (genel kurum havuzu)</option>
              {wordSets.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.language} • {ws.level} • Ü{ws.unitNo})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Dil</label>
              <select
                className={inputClass}
                value={vLang}
                onChange={(e) => setVLang(e.target.value as TargetLang)}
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
              <select
                className={inputClass}
                value={vLevel}
                onChange={(e) => setVLevel(e.target.value)}
              >
                {LEVELS.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Ünite No</label>
              <input
                type="number"
                min={1}
                required
                className={inputClass}
                value={vUnitNo}
                onChange={(e) => setVUnitNo(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Kelime</label>
              <input
                className={inputClass}
                dir={vLang === 'AR' ? 'rtl' : 'ltr'}
                required
                value={vWord}
                onChange={(e) => setVWord(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass}>Türkçe Anlamı</label>
              <input
                className={inputClass}
                required
                value={vMeaningTr}
                onChange={(e) => setVMeaningTr(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>Örnek Cümle</label>
            <textarea
              rows={2}
              className={inputClass}
              dir={vLang === 'AR' ? 'rtl' : 'ltr'}
              required
              value={vExample}
              onChange={(e) => setVExample(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Gramer / Etiket (isteğe bağlı)</label>
            <input
              className={inputClass}
              placeholder="Örn. verb, der/die/das, noun"
              value={vGrammarTag}
              onChange={(e) => setVGrammarTag(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setVocabModalOpen(false)}>
              İptal
            </Button>
            <Button type="submit" loading={saving}>
              {editingVocab ? 'Kaydet' : 'Ekle'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
