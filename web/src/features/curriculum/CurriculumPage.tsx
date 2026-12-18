import { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, FileText, Pencil, Plus, Users } from 'lucide-react';
import { api, getErrorMessage, mediaUrl } from '../../api/client';
import {
  TARGET_LANGS,
  type ClassDto,
  type ClassReadinessDto,
  type HomeworkDto,
  type LanguageDto,
  type LessonPageDto,
  type LevelDto,
  type SubmissionDto,
  type TargetLang,
  type UnitDto,
} from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import { DirectionalText } from '../../components/DirectionalText';
import { TtsAudio } from '../../components/TtsAudio';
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

export function CurriculumPage() {
  const user = useAuthStore((s) => s.user);
  const isStaff = user?.role === 'Director' || user?.role === 'Teacher';
  const isDirector = user?.role === 'Director';

  const [tab, setTab] = useState<'pages' | 'readiness' | 'homework'>('pages');
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [classId, setClassId] = useState('');

  const [languages, setLanguages] = useState<LanguageDto[]>([]);
  const [langId, setLangId] = useState('');
  const [levels, setLevels] = useState<LevelDto[]>([]);
  const [levelId, setLevelId] = useState('');
  const [units, setUnits] = useState<UnitDto[]>([]);
  const [unitId, setUnitId] = useState('');
  const [pages, setPages] = useState<LessonPageDto[]>([]);
  const [activePage, setActivePage] = useState<LessonPageDto | null>(null);

  const [readiness, setReadiness] = useState<ClassReadinessDto | null>(null);
  const [homeworks, setHomeworks] = useState<HomeworkDto[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionDto[]>([]);
  const [viewingHw, setViewingHw] = useState<HomeworkDto | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Create modals
  const [langModal, setLangModal] = useState(false);
  const [newLangCode, setNewLangCode] = useState<TargetLang>('EN');
  const [newLangName, setNewLangName] = useState('');

  const [levelModal, setLevelModal] = useState(false);
  const [newLevelName, setNewLevelName] = useState('');
  const [newLevelOrder, setNewLevelOrder] = useState(1);

  const [unitModal, setUnitModal] = useState(false);
  const [newUnitTitle, setNewUnitTitle] = useState('');
  const [newUnitOrder, setNewUnitOrder] = useState(1);

  const [pageModal, setPageModal] = useState(false);
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pNo, setPNo] = useState(1);
  const [pMarkdown, setPMarkdown] = useState('');
  const [pExamples, setPExamples] = useState('');
  const [pAttachments, setPAttachments] = useState('');
  const [pAudio, setPAudio] = useState('');
  const [pPreClass, setPPreClass] = useState(false);

  // Homework create / submit / grade
  const [hwModal, setHwModal] = useState(false);
  const [hwTitle, setHwTitle] = useState('');
  const [hwDesc, setHwDesc] = useState('');
  const [hwDue, setHwDue] = useState('');
  const [hwMax, setHwMax] = useState(100);

  const [submitHw, setSubmitHw] = useState<HomeworkDto | null>(null);
  const [subContent, setSubContent] = useState('');
  const [subAttach, setSubAttach] = useState('');

  const [gradeSub, setGradeSub] = useState<SubmissionDto | null>(null);
  const [gradeScore, setGradeScore] = useState(0);
  const [gradeFeedback, setGradeFeedback] = useState('');

  useEffect(() => {
    Promise.all([
      api.get<ClassDto[]>('/classes').catch(() => ({ data: [] as ClassDto[] })),
      api.get<LanguageDto[]>('/curriculum/languages').catch(() => ({ data: [] as LanguageDto[] })),
    ])
      .then(([cRes, lRes]) => {
        setClasses(cRes.data);
        setLanguages(lRes.data);
        if (cRes.data.length > 0) {
          setClassId(cRes.data[0].id);
          setLangId(cRes.data[0].languageId);
        } else if (lRes.data.length > 0) {
          setLangId(lRes.data[0].id);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!langId) { setLevels([]); setLevelId(''); return; }
    api.get<LevelDto[]>(`/curriculum/languages/${langId}/levels`).then((r) => {
      setLevels(r.data);
      const cls = classes.find((c) => c.id === classId);
      if (cls?.levelId && r.data.some((x) => x.id === cls.levelId)) {
        setLevelId(cls.levelId);
      } else {
        setLevelId(r.data[0]?.id ?? '');
      }
    }).catch(() => setLevels([]));
  }, [langId, classId, classes]);

  useEffect(() => {
    if (!levelId) { setUnits([]); setUnitId(''); return; }
    api.get<UnitDto[]>(`/curriculum/levels/${levelId}/units`).then((r) => {
      setUnits(r.data);
      setUnitId(r.data[0]?.id ?? '');
    }).catch(() => setUnits([]));
  }, [levelId]);

  async function loadPages(uid: string) {
    if (!uid) { setPages([]); setActivePage(null); return; }
    try {
      const r = await api.get<LessonPageDto[]>(`/curriculum/units/${uid}/pages`);
      setPages(r.data);
      setActivePage((prev) => r.data.find((p) => p.id === prev?.id) ?? r.data[0] ?? null);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => {
    void loadPages(unitId);
  }, [unitId]);

  useEffect(() => {
    if (!classId) return;
    if (tab === 'readiness' && isStaff) {
      const qs = unitId ? `?unitId=${unitId}` : '';
      api.get<ClassReadinessDto>(`/classes/${classId}/readiness${qs}`)
        .then((r) => setReadiness(r.data))
        .catch(() => setReadiness(null));
    }
    if (tab === 'homework') {
      api.get<HomeworkDto[]>(`/classes/${classId}/homework`)
        .then((r) => setHomeworks(r.data))
        .catch(() => setHomeworks([]));
    }
  }, [tab, classId, unitId, isStaff]);

  const currentLang = languages.find((l) => l.id === langId);

  function openNewPage() {
    setEditingPageId(null);
    setPTitle('');
    setPNo(pages.length + 1);
    setPMarkdown('');
    setPExamples('');
    setPAttachments('');
    setPAudio('');
    setPPreClass(false);
    setPageModal(true);
  }

  function openEditPage(p: LessonPageDto) {
    setEditingPageId(p.id);
    setPTitle(p.title);
    setPNo(p.pageNo);
    setPMarkdown(p.contentMarkdown);
    setPExamples(p.exampleSentences.join('\n'));
    setPAttachments(p.attachmentUrls.join('\n'));
    setPAudio(p.audioUrl ?? '');
    setPPreClass(p.isPreClassRequired);
    setPageModal(true);
  }

  async function savePage(e: React.FormEvent) {
    e.preventDefault();
    if (!unitId) return;
    setSaving(true);
    setError(null);
    const payload = {
      pageNo: Number(pNo),
      title: pTitle,
      contentMarkdown: pMarkdown,
      exampleSentences: pExamples.split('\n').map((s) => s.trim()).filter(Boolean),
      attachmentUrls: pAttachments.split('\n').map((s) => s.trim()).filter(Boolean),
      audioUrl: pAudio.trim() || null,
      isPreClassRequired: pPreClass,
    };
    try {
      if (editingPageId) {
        await api.put(`/curriculum/pages/${editingPageId}`, payload);
      } else {
        await api.post(`/curriculum/units/${unitId}/pages`, payload);
      }
      setPageModal(false);
      await loadPages(unitId);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function completePage(pageId: string) {
    try {
      await api.post(`/curriculum/pages/${pageId}/complete`);
      setPages((prev) => prev.map((p) => (p.id === pageId ? { ...p, isCompletedByMe: true } : p)));
      setActivePage((prev) => (prev?.id === pageId ? { ...prev, isCompletedByMe: true } : prev));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function createLanguage(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await api.post<LanguageDto>('/curriculum/languages', { code: newLangCode, name: newLangName });
      setLanguages((prev) => [...prev, r.data]);
      setLangId(r.data.id);
      setLangModal(false);
      setNewLangName('');
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setSaving(false); }
  }

  async function createLevel(e: React.FormEvent) {
    e.preventDefault();
    if (!langId) return;
    setSaving(true);
    try {
      const r = await api.post<LevelDto>(`/curriculum/languages/${langId}/levels`, { name: newLevelName, orderNo: Number(newLevelOrder) });
      setLevels((prev) => [...prev, r.data]);
      setLevelId(r.data.id);
      setLevelModal(false);
      setNewLevelName('');
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setSaving(false); }
  }

  async function createUnit(e: React.FormEvent) {
    e.preventDefault();
    if (!levelId) return;
    setSaving(true);
    try {
      const r = await api.post<UnitDto>(`/curriculum/levels/${levelId}/units`, { title: newUnitTitle, orderNo: Number(newUnitOrder) });
      setUnits((prev) => [...prev, r.data]);
      setUnitId(r.data.id);
      setUnitModal(false);
      setNewUnitTitle('');
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setSaving(false); }
  }

  async function createHomework(e: React.FormEvent) {
    e.preventDefault();
    if (!classId) return;
    setSaving(true);
    try {
      await api.post(`/classes/${classId}/homework`, {
        title: hwTitle,
        description: hwDesc,
        dueAt: new Date(hwDue).toISOString(),
        unitId: unitId || null,
        lessonPageId: activePage?.id ?? null,
        maxScore: Number(hwMax),
      });
      setHwModal(false);
      setHwTitle('');
      setHwDesc('');
      const r = await api.get<HomeworkDto[]>(`/classes/${classId}/homework`);
      setHomeworks(r.data);
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setSaving(false); }
  }

  async function handleSubmitHomework(e: React.FormEvent) {
    e.preventDefault();
    if (!submitHw) return;
    setSaving(true);
    try {
      await api.post(`/homework/${submitHw.id}/submit`, {
        content: subContent,
        attachmentUrl: subAttach.trim() || null,
      });
      setSubmitHw(null);
      setSubContent('');
      setSubAttach('');
      const r = await api.get<HomeworkDto[]>(`/classes/${classId}/homework`);
      setHomeworks(r.data);
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setSaving(false); }
  }

  async function openSubmissions(hw: HomeworkDto) {
    setViewingHw(hw);
    try {
      const r = await api.get<SubmissionDto[]>(`/homework/${hw.id}/submissions`);
      setSubmissions(r.data);
    } catch (err) { setError(getErrorMessage(err)); }
  }

  async function handleGrade(e: React.FormEvent) {
    e.preventDefault();
    if (!gradeSub || !viewingHw) return;
    setSaving(true);
    try {
      await api.put(`/homework/submissions/${gradeSub.id}/grade`, {
        score: Number(gradeScore),
        feedback: gradeFeedback.trim() || null,
      });
      setGradeSub(null);
      await openSubmissions(viewingHw);
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setSaving(false); }
  }

  if (loading) return <Spinner />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={isStaff ? 'Müfredat & Ödev' : 'Ön Çalışma & Ödev'}
        subtitle={isStaff ? 'Dil, seviye, ünite, ders sayfaları ve sınıf ödevlerini yönetin' : 'Ders sayfalarını inceleyin ve ödevlerinizi teslim edin'}
        actions={
          classes.length > 0 ? (
            <select
              className={`${inputClass} w-52`}
              value={classId}
              onChange={(e) => {
                const cid = e.target.value;
                setClassId(cid);
                const cls = classes.find((c) => c.id === cid);
                if (cls) setLangId(cls.languageId);
              }}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          ) : undefined
        }
      />

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={tab === 'pages' ? 'primary' : 'secondary'} onClick={() => setTab('pages')}>
          <BookOpen className="h-4 w-4" /> Ders Sayfaları
        </Button>
        {isStaff && (
          <Button size="sm" variant={tab === 'readiness' ? 'primary' : 'secondary'} onClick={() => setTab('readiness')}>
            <Users className="h-4 w-4" /> Hazırlık Durumu
          </Button>
        )}
        <Button size="sm" variant={tab === 'homework' ? 'primary' : 'secondary'} onClick={() => setTab('homework')}>
          <FileText className="h-4 w-4" /> Ödevler
        </Button>
      </div>

      {error && <Alert>{error}</Alert>}

      {tab === 'pages' && (
        <>
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">Dil</label>
                  {isDirector && (
                    <button type="button" onClick={() => setLangModal(true)} className="text-xs text-indigo-600 hover:underline">+ Ekle</button>
                  )}
                </div>
                <select className={inputClass} value={langId} onChange={(e) => setLangId(e.target.value)}>
                  {languages.map((l) => (
                    <option key={l.id} value={l.id}>{l.name} ({l.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">Seviye</label>
                  {isStaff && langId && (
                    <button type="button" onClick={() => { setNewLevelOrder(levels.length + 1); setLevelModal(true); }} className="text-xs text-indigo-600 hover:underline">+ Ekle</button>
                  )}
                </div>
                <select className={inputClass} value={levelId} onChange={(e) => setLevelId(e.target.value)}>
                  {levels.map((lv) => (
                    <option key={lv.id} value={lv.id}>{lv.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">Ünite</label>
                  {isStaff && levelId && (
                    <button type="button" onClick={() => { setNewUnitOrder(units.length + 1); setUnitModal(true); }} className="text-xs text-indigo-600 hover:underline">+ Ekle</button>
                  )}
                </div>
                <select className={inputClass} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>{u.orderNo}. {u.title}</option>
                  ))}
                </select>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Sayfalar ({pages.length})</h2>
                {isStaff && unitId && (
                  <Button size="sm" onClick={openNewPage}><Plus className="h-3.5 w-3.5" /> Sayfa</Button>
                )}
              </div>
              {pages.length === 0 ? (
                <p className="text-xs text-slate-500">Bu ünitede sayfa yok.</p>
              ) : (
                <div className="space-y-1.5">
                  {pages.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setActivePage(p)}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm ${
                        activePage?.id === p.id
                          ? 'border-indigo-500 bg-indigo-50/60 text-indigo-900'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate font-medium">{p.pageNo}. {p.title}</span>
                      <div className="flex shrink-0 items-center gap-1">
                        {p.isPreClassRequired && <Badge tone="amber">Ön çalışma</Badge>}
                        {p.isCompletedByMe && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5 lg:col-span-2">
              {!activePage ? (
                <EmptyState title="Sayfa seçin" description="İçeriği görüntülemek için soldan bir sayfa seçin." />
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">{activePage.pageNo}. {activePage.title}</h2>
                      <div className="mt-1 flex gap-1.5">
                        {activePage.isPreClassRequired && <Badge tone="amber">Ders öncesi zorunlu</Badge>}
                        {activePage.isCompletedByMe && <Badge tone="emerald">Tamamlandı</Badge>}
                      </div>
                    </div>
                    {isStaff ? (
                      <Button size="sm" variant="secondary" onClick={() => openEditPage(activePage)}>
                        <Pencil className="h-3.5 w-3.5" /> Düzenle
                      </Button>
                    ) : !activePage.isCompletedByMe ? (
                      <Button size="sm" onClick={() => void completePage(activePage.id)}>
                        <CheckCircle2 className="h-4 w-4" /> Tamamladım
                      </Button>
                    ) : null}
                  </div>

                  <TtsAudio
                    audioUrl={activePage.audioUrl}
                    text={`${activePage.title}. ${activePage.contentMarkdown}`}
                    lang={currentLang?.code}
                    label="Ders Sesini Dinle (TTS)"
                  />

                  <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                    {activePage.contentMarkdown}
                  </div>

                  {activePage.exampleSentences.length > 0 && (
                    <div className="rounded-xl bg-slate-50 p-4">
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Örnek Cümleler</h3>
                      <ul className="space-y-1.5">
                        {activePage.exampleSentences.map((s, i) => (
                          <li key={i} className="text-sm text-slate-800">
                            <DirectionalText lang={currentLang?.code} as="p">{s}</DirectionalText>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activePage.attachmentUrls.length > 0 && (
                    <div>
                      <h3 className="mb-1.5 text-xs font-semibold text-slate-500">Ekler</h3>
                      <ul className="space-y-1">
                        {activePage.attachmentUrls.map((url, i) => (
                          <li key={i}>
                            <a href={mediaUrl(url)} target="_blank" rel="noreferrer" className="text-xs text-indigo-600 hover:underline">
                              {url}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>
        </>
      )}

      {tab === 'readiness' && isStaff && (
        <Card className="p-5">
          {!readiness ? (
            <EmptyState title="Hazırlık verisi yok" />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Sınıf Ön Çalışma Hazırlığı</h2>
                <Badge tone="indigo">
                  {readiness.readyStudents} / {readiness.totalStudents} hazır (Zorunlu sayfa: {readiness.requiredPages})
                </Badge>
              </div>
              <div className="divide-y divide-slate-100">
                {readiness.students.map((st) => (
                  <div key={st.studentId} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="font-medium text-slate-800">{st.fullName}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500">{st.completedPages} / {st.requiredPages}</span>
                      <Badge tone={st.isReady ? 'emerald' : 'amber'}>{st.isReady ? 'Hazır' : 'Eksik'}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {tab === 'homework' && (
        <div className="space-y-4">
          {isStaff && classId && (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setHwModal(true)}><Plus className="h-4 w-4" /> Yeni Ödev</Button>
            </div>
          )}
          {homeworks.length === 0 ? (
            <EmptyState title="Ödev bulunmuyor" icon={<FileText className="h-8 w-8" />} />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {homeworks.map((hw) => (
                <Card key={hw.id} className="flex flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-slate-900">{hw.title}</h3>
                      <Badge tone="slate">Max {hw.maxScore}</Badge>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{hw.description}</p>
                    <p className="mt-2 text-xs text-slate-400">Son teslim: {formatDateTime(hw.dueAtUtc)}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    {isStaff ? (
                      <Button size="sm" variant="secondary" onClick={() => void openSubmissions(hw)}>
                        Teslimleri Gör
                      </Button>
                    ) : hw.mySubmission ? (
                      <div className="flex items-center gap-2 text-xs">
                        <Badge tone="emerald">Teslim edildi</Badge>
                        {hw.mySubmission.score !== null && (
                          <Badge tone="indigo">Not: {hw.mySubmission.score}/{hw.maxScore}</Badge>
                        )}
                      </div>
                    ) : (
                      <Button size="sm" onClick={() => { setSubmitHw(hw); setSubContent(''); setSubAttach(''); }}>
                        Teslim Et
                      </Button>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      <Modal open={langModal} onClose={() => setLangModal(false)} title="Yeni Dil Ekle">
        <form onSubmit={createLanguage} className="space-y-3">
          <div>
            <label className={labelClass}>Dil Kodu</label>
            <select className={inputClass} value={newLangCode} onChange={(e) => setNewLangCode(e.target.value as TargetLang)}>
              {TARGET_LANGS.map((l) => <option key={l.code} value={l.code}>{l.code} — {l.label}</option>)}
            </select>
          </div>
          <div>
            <label className={labelClass}>Dil Adı</label>
            <input className={inputClass} required value={newLangName} onChange={(e) => setNewLangName(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setLangModal(false)}>İptal</Button><Button type="submit" loading={saving}>Ekle</Button></div>
        </form>
      </Modal>

      <Modal open={levelModal} onClose={() => setLevelModal(false)} title="Yeni Seviye Ekle">
        <form onSubmit={createLevel} className="space-y-3">
          <div><label className={labelClass}>Seviye Adı (örn. A1)</label><input className={inputClass} required value={newLevelName} onChange={(e) => setNewLevelName(e.target.value)} /></div>
          <div><label className={labelClass}>Sıra No</label><input type="number" min={1} className={inputClass} value={newLevelOrder} onChange={(e) => setNewLevelOrder(Number(e.target.value))} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setLevelModal(false)}>İptal</Button><Button type="submit" loading={saving}>Ekle</Button></div>
        </form>
      </Modal>

      <Modal open={unitModal} onClose={() => setUnitModal(false)} title="Yeni Ünite Ekle">
        <form onSubmit={createUnit} className="space-y-3">
          <div><label className={labelClass}>Ünite Başlığı</label><input className={inputClass} required value={newUnitTitle} onChange={(e) => setNewUnitTitle(e.target.value)} /></div>
          <div><label className={labelClass}>Sıra No</label><input type="number" min={1} className={inputClass} value={newUnitOrder} onChange={(e) => setNewUnitOrder(Number(e.target.value))} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setUnitModal(false)}>İptal</Button><Button type="submit" loading={saving}>Ekle</Button></div>
        </form>
      </Modal>

      <Modal open={pageModal} onClose={() => setPageModal(false)} title={editingPageId ? 'Sayfayı Düzenle' : 'Yeni Ders Sayfası'} maxWidth="max-w-2xl">
        <form onSubmit={savePage} className="space-y-3">
          <div className="grid grid-cols-4 gap-3">
            <div className="col-span-3"><label className={labelClass}>Başlık</label><input className={inputClass} required value={pTitle} onChange={(e) => setPTitle(e.target.value)} /></div>
            <div><label className={labelClass}>Sayfa No</label><input type="number" min={1} className={inputClass} required value={pNo} onChange={(e) => setPNo(Number(e.target.value))} /></div>
          </div>
          <div><label className={labelClass}>İçerik (Markdown / Özet)</label><textarea rows={5} className={inputClass} required value={pMarkdown} onChange={(e) => setPMarkdown(e.target.value)} /></div>
          <div><label className={labelClass}>Örnek Cümleler (her satıra bir tane)</label><textarea rows={3} className={inputClass} dir={currentLang?.code === 'AR' ? 'rtl' : 'ltr'} value={pExamples} onChange={(e) => setPExamples(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelClass}>Ses URL</label><input className={inputClass} value={pAudio} onChange={(e) => setPAudio(e.target.value)} /></div>
            <div><label className={labelClass}>Ek URL'ler (her satıra bir tane)</label><textarea rows={2} className={inputClass} value={pAttachments} onChange={(e) => setPAttachments(e.target.value)} /></div>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={pPreClass} onChange={(e) => setPPreClass(e.target.checked)} />
            Ders öncesi ön çalışma olarak zorunlu
          </label>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setPageModal(false)}>İptal</Button><Button type="submit" loading={saving}>Kaydet</Button></div>
        </form>
      </Modal>

      <Modal open={hwModal} onClose={() => setHwModal(false)} title="Yeni Ödev Oluştur">
        <form onSubmit={createHomework} className="space-y-3">
          <div><label className={labelClass}>Başlık</label><input className={inputClass} required value={hwTitle} onChange={(e) => setHwTitle(e.target.value)} /></div>
          <div><label className={labelClass}>Açıklama</label><textarea rows={3} className={inputClass} required value={hwDesc} onChange={(e) => setHwDesc(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelClass}>Son Teslim</label><input type="datetime-local" className={inputClass} required value={hwDue} onChange={(e) => setHwDue(e.target.value)} /></div>
            <div><label className={labelClass}>Maks. Puan</label><input type="number" min={1} className={inputClass} required value={hwMax} onChange={(e) => setHwMax(Number(e.target.value))} /></div>
          </div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setHwModal(false)}>İptal</Button><Button type="submit" loading={saving}>Oluştur</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(submitHw)} onClose={() => setSubmitHw(null)} title={`Ödev Teslimi — ${submitHw?.title ?? ''}`}>
        <form onSubmit={handleSubmitHomework} className="space-y-3">
          <div><label className={labelClass}>Yanıtınız</label><textarea rows={4} className={inputClass} required value={subContent} onChange={(e) => setSubContent(e.target.value)} /></div>
          <div><label className={labelClass}>Ek Link (isteğe bağlı)</label><input className={inputClass} value={subAttach} onChange={(e) => setSubAttach(e.target.value)} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setSubmitHw(null)}>İptal</Button><Button type="submit" loading={saving}>Gönder</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(viewingHw)} onClose={() => setViewingHw(null)} title={`Teslimler — ${viewingHw?.title ?? ''}`} maxWidth="max-w-2xl">
        {submissions.length === 0 ? (
          <p className="text-sm text-slate-500">Henüz teslim yok.</p>
        ) : (
          <div className="space-y-3">
            {submissions.map((s) => (
              <div key={s.id} className="rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">{s.studentName ?? 'Öğrenci'}</p>
                  <div className="flex items-center gap-2">
                    {s.isLate && <Badge tone="rose">Geç</Badge>}
                    {s.score !== null && <Badge tone="emerald">{s.score}/{viewingHw?.maxScore}</Badge>}
                    <Button size="sm" variant="secondary" onClick={() => { setGradeSub(s); setGradeScore(s.score ?? 0); setGradeFeedback(s.feedback ?? ''); }}>
                      Notlandır
                    </Button>
                  </div>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">{s.content}</p>
                {s.feedback && <p className="mt-1 text-xs text-indigo-700">Geri bildirim: {s.feedback}</p>}
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(gradeSub)} onClose={() => setGradeSub(null)} title="Ödevi Notlandır">
        <form onSubmit={handleGrade} className="space-y-3">
          <div><label className={labelClass}>Puan</label><input type="number" min={0} className={inputClass} required value={gradeScore} onChange={(e) => setGradeScore(Number(e.target.value))} /></div>
          <div><label className={labelClass}>Geri Bildirim</label><textarea rows={3} className={inputClass} value={gradeFeedback} onChange={(e) => setGradeFeedback(e.target.value)} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setGradeSub(null)}>İptal</Button><Button type="submit" loading={saving}>Kaydet</Button></div>
        </form>
      </Modal>
    </div>
  );
}
