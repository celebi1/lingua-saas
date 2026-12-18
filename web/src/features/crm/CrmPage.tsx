import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileQuestion,
  Kanban,
  Pencil,
  Phone,
  Plus,
  QrCode,
  Table2,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { api, downloadAuthenticatedFile, getErrorMessage } from '../../api/client';
import {
  TARGET_LANGS,
  type ClassDto,
  type LeadDto,
  type LeadStatus,
  type PlacementTestDto,
  type TargetLang,
} from '../../api/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  Spinner,
  formatDate,
  inputClass,
  labelClass,
} from '../../components/Ui';
import { DirectionalText } from '../../components/DirectionalText';

type CrmTab = 'leads' | 'sts';
type LeadsView = 'kanban' | 'table';
type BadgeTone = 'slate' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky';

const LEAD_STATUSES: LeadStatus[] = ['New', 'Contacted', 'TrialScheduled', 'Enrolled', 'Lost'];

const LEAD_STATUS_META: Record<LeadStatus, { label: string; tone: BadgeTone; headerBg: string }> = {
  New: { label: 'Yeni', tone: 'indigo', headerBg: 'bg-indigo-50/80 border-indigo-200' },
  Contacted: { label: 'İletişimde', tone: 'sky', headerBg: 'bg-sky-50/80 border-sky-200' },
  TrialScheduled: { label: 'Deneme Dersi', tone: 'amber', headerBg: 'bg-amber-50/80 border-amber-200' },
  Enrolled: { label: 'Kayıt Oldu', tone: 'emerald', headerBg: 'bg-emerald-50/80 border-emerald-200' },
  Lost: { label: 'Kayıp', tone: 'rose', headerBg: 'bg-rose-50/80 border-rose-200' },
};

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'] as const;

function langLabel(code: TargetLang): string {
  return TARGET_LANGS.find((l) => l.code === code)?.label ?? code;
}

export function CrmPage() {
  const [tab, setTab] = useState<CrmTab>('leads');

  return (
    <div>
      <PageHeader
        title="Aday CRM & STS"
        subtitle="Aday öğrencileri takip edin, online seviye tespit sınavları ve QR kodları yönetin"
      />

      <div className="mb-6 inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
        <button
          type="button"
          onClick={() => setTab('leads')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            tab === 'leads' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="h-4 w-4" /> Aday CRM
        </button>
        <button
          type="button"
          onClick={() => setTab('sts')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            tab === 'sts' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileQuestion className="h-4 w-4" /> Seviye Tespit Sınavları (STS)
        </button>
      </div>

      {tab === 'leads' ? <LeadsSection /> : <StsSection />}
    </div>
  );
}

/* ============================================================================
 * LEADS SECTION
 * ========================================================================== */

function LeadsSection() {
  const [leads, setLeads] = useState<LeadDto[]>([]);
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [view, setView] = useState<LeadsView>('kanban');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [search, setSearch] = useState('');

  // Create manual lead
  const [createOpen, setCreateOpen] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newParentPhone, setNewParentPhone] = useState('');
  const [newLang, setNewLang] = useState<TargetLang>('EN');
  const [newNotes, setNewNotes] = useState('');

  // Edit status / notes modal
  const [editingLead, setEditingLead] = useState<LeadDto | null>(null);
  const [editStatus, setEditStatus] = useState<LeadStatus>('New');
  const [editNotes, setEditNotes] = useState('');

  // Convert lead modal
  const [convertingLead, setConvertingLead] = useState<LeadDto | null>(null);
  const [convEmail, setConvEmail] = useState('');
  const [convPassword, setConvPassword] = useState('');
  const [convClassId, setConvClassId] = useState('');
  const [convCreateContract, setConvCreateContract] = useState(false);
  const [convTotal, setConvTotal] = useState(0);
  const [convDiscount, setConvDiscount] = useState(0);
  const [convDownPayment, setConvDownPayment] = useState(0);
  const [convInstallments, setConvInstallments] = useState(1);
  const [convFirstDue, setConvFirstDue] = useState('');

  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [lRes, cRes] = await Promise.all([
        api.get<LeadDto[]>('/crm/leads'),
        api.get<ClassDto[]>('/classes').catch(() => ({ data: [] as ClassDto[] })),
      ]);
      setLeads(lRes.data);
      setClasses(cRes.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleQuickStatus(lead: LeadDto, status: LeadStatus) {
    setError(null);
    try {
      await api.put(`/crm/leads/${lead.id}`, { status, notes: lead.notes });
      setLeads((prev) => prev.map((x) => (x.id === lead.id ? { ...x, status } : x)));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function openEdit(lead: LeadDto) {
    setEditingLead(lead);
    setEditStatus(lead.status);
    setEditNotes(lead.notes ?? '');
    setModalError(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingLead) return;
    setSaving(true);
    setModalError(null);
    try {
      await api.put(`/crm/leads/${editingLead.id}`, {
        status: editStatus,
        notes: editNotes.trim() || null,
      });
      setLeads((prev) =>
        prev.map((x) =>
          x.id === editingLead.id ? { ...x, status: editStatus, notes: editNotes.trim() || null } : x,
        ),
      );
      setEditingLead(null);
    } catch (err) {
      setModalError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateLead(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      await api.post('/crm/leads', {
        fullName: newFullName.trim(),
        phone: newPhone.trim(),
        email: newEmail.trim() || null,
        parentPhone: newParentPhone.trim() || null,
        targetLanguage: newLang,
        notes: newNotes.trim() || null,
      });
      setCreateOpen(false);
      setNewFullName('');
      setNewPhone('');
      setNewEmail('');
      setNewParentPhone('');
      setNewLang('EN');
      setNewNotes('');
      await load();
    } catch (err) {
      setModalError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function openConvert(lead: LeadDto) {
    setConvertingLead(lead);
    setConvEmail(lead.email ?? '');
    setConvPassword('');
    setConvClassId('');
    setConvCreateContract(false);
    setConvTotal(0);
    setConvDiscount(0);
    setConvDownPayment(0);
    setConvInstallments(1);
    setConvFirstDue('');
    setModalError(null);
  }

  async function handleConvert(e: React.FormEvent) {
    e.preventDefault();
    if (!convertingLead) return;
    setSaving(true);
    setModalError(null);
    try {
      await api.post(`/crm/leads/${convertingLead.id}/convert`, {
        email: convEmail.trim(),
        password: convPassword,
        classId: convClassId || null,
        createContract: convCreateContract,
        totalAmount: convCreateContract ? Number(convTotal) : 0,
        discountAmount: convCreateContract ? Number(convDiscount) : 0,
        downPayment: convCreateContract ? Number(convDownPayment) : 0,
        installmentCount: convCreateContract ? Math.max(1, Number(convInstallments)) : 1,
        firstDueDate: convCreateContract && convFirstDue ? new Date(convFirstDue).toISOString() : null,
      });
      setConvertingLead(null);
      setSuccess(`${convertingLead.fullName} başarıyla öğrenciye dönüştürüldü.`);
      await load();
    } catch (err) {
      setModalError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const q = search.trim().toLowerCase();
  const filteredLeads = leads.filter((l) => {
    if (view === 'table' && statusFilter && l.status !== statusFilter) return false;
    if (!q) return true;
    return (
      l.fullName.toLowerCase().includes(q) ||
      l.phone.toLowerCase().includes(q) ||
      (l.email ?? '').toLowerCase().includes(q) ||
      (l.recommendedLevel ?? '').toLowerCase().includes(q)
    );
  });

  const netAmount = Math.max(0, Number(convTotal) - Number(convDiscount));

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`${inputClass} w-60`}
            placeholder="Aday ara (ad, telefon, e-posta)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {view === 'table' && (
            <select
              className={`${inputClass} w-44`}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Tüm Durumlar</option>
              {LEAD_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {LEAD_STATUS_META[st].label}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setView('kanban')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                view === 'kanban' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" /> Kanban
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                view === 'table' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" /> Tablo
            </button>
          </div>

          <Button
            onClick={() => {
              setModalError(null);
              setCreateOpen(true);
            }}
          >
            <UserPlus className="h-4 w-4" /> Manuel Aday
          </Button>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}
      {success && <Alert tone="emerald">{success}</Alert>}

      {loading ? (
        <Spinner />
      ) : leads.length === 0 ? (
        <EmptyState
          title="Henüz aday kaydı yok"
          description="Manuel aday ekleyebilir veya STS bağlantısını paylaşarak otomatik aday toplayabilirsiniz."
          icon={<Users className="h-8 w-8" />}
        />
      ) : view === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-3">
          {LEAD_STATUSES.map((st) => {
            const meta = LEAD_STATUS_META[st];
            const colLeads = filteredLeads.filter((l) => l.status === st);
            return (
              <div
                key={st}
                className="flex min-w-[260px] flex-1 flex-col rounded-xl border border-slate-200 bg-slate-100/60"
              >
                <div className={`flex items-center justify-between rounded-t-xl border-b px-3 py-2.5 ${meta.headerBg}`}>
                  <span className="text-xs font-bold text-slate-800">{meta.label}</span>
                  <Badge tone={meta.tone}>{colLeads.length}</Badge>
                </div>
                <div className="flex-1 space-y-2.5 p-2.5">
                  {colLeads.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-400">Kayıt yok</p>
                  ) : (
                    colLeads.map((lead) => (
                      <Card key={lead.id} className="p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">{lead.fullName}</p>
                            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                              <Phone className="h-3 w-3 shrink-0" /> {lead.phone}
                            </p>
                          </div>
                          <Badge tone="indigo">{lead.targetLanguage}</Badge>
                        </div>

                        {lead.recommendedLevel && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <Badge tone="emerald">
                              STS: {lead.recommendedLevel}
                              {lead.scorePercent !== null ? ` (%${Math.round(lead.scorePercent)})` : ''}
                            </Badge>
                          </div>
                        )}

                        {lead.notes && (
                          <p className="mt-2 line-clamp-2 rounded-md bg-slate-50 px-2 py-1 text-[11px] text-slate-600">
                            {lead.notes}
                          </p>
                        )}

                        <p className="mt-2 text-[10px] text-slate-400">{formatDate(lead.createdAtUtc)}</p>

                        <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2">
                          <select
                            className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
                            value={lead.status}
                            onChange={(e) => void handleQuickStatus(lead, e.target.value as LeadStatus)}
                          >
                            {LEAD_STATUSES.map((opt) => (
                              <option key={opt} value={opt}>
                                {LEAD_STATUS_META[opt].label}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              className="flex-1"
                              onClick={() => openEdit(lead)}
                            >
                              <Pencil className="h-3 w-3" /> Not
                            </Button>
                            {!lead.convertedStudentId ? (
                              <Button
                                size="sm"
                                className="flex-1"
                                onClick={() => openConvert(lead)}
                              >
                                <UserCheck className="h-3 w-3" /> Dönüştür
                              </Button>
                            ) : (
                              <Badge tone="emerald" className="flex-1 justify-center py-1">
                                Öğrenci
                              </Badge>
                            )}
                          </div>
                        </div>
                      </Card>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Aday</th>
                  <th className="px-4 py-3">İletişim</th>
                  <th className="px-4 py-3">Dil</th>
                  <th className="px-4 py-3">STS Sonucu</th>
                  <th className="px-4 py-3">Durum</th>
                  <th className="px-4 py-3">Not</th>
                  <th className="px-4 py-3">Tarih</th>
                  <th className="px-4 py-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeads.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      Filtreye uygun aday bulunamadı.
                    </td>
                  </tr>
                ) : (
                  filteredLeads.map((lead) => (
                    <tr key={lead.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{lead.fullName}</p>
                        {lead.placementTestTitle && (
                          <p className="text-[11px] text-slate-400">{lead.placementTestTitle}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <p>{lead.phone}</p>
                        {lead.email && <p className="text-slate-400">{lead.email}</p>}
                        {lead.parentPhone && <p className="text-slate-400">Veli: {lead.parentPhone}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="indigo">{langLabel(lead.targetLanguage)}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        {lead.recommendedLevel ? (
                          <Badge tone="emerald">
                            {lead.recommendedLevel}
                            {lead.scorePercent !== null ? ` (%${Math.round(lead.scorePercent)})` : ''}
                          </Badge>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                          value={lead.status}
                          onChange={(e) => void handleQuickStatus(lead, e.target.value as LeadStatus)}
                        >
                          {LEAD_STATUSES.map((opt) => (
                            <option key={opt} value={opt}>
                              {LEAD_STATUS_META[opt].label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="max-w-[200px] truncate px-4 py-3 text-xs text-slate-500">
                        {lead.notes || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">{formatDate(lead.createdAtUtc)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => openEdit(lead)}>
                            <Pencil className="h-3.5 w-3.5" /> Düzenle
                          </Button>
                          {!lead.convertedStudentId ? (
                            <Button size="sm" onClick={() => openConvert(lead)}>
                              <UserCheck className="h-3.5 w-3.5" /> Öğrenciye Dönüştür
                            </Button>
                          ) : (
                            <Badge tone="emerald">Kayıtlı</Badge>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Create Manual Lead Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Manuel Aday Ekle">
        <form onSubmit={handleCreateLead} className="space-y-3">
          {modalError && <Alert>{modalError}</Alert>}
          <div>
            <label className={labelClass}>Ad Soyad *</label>
            <input className={inputClass} required value={newFullName} onChange={(e) => setNewFullName(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Telefon *</label>
              <input className={inputClass} required value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Hedef Dil</label>
              <select
                className={inputClass}
                value={newLang}
                onChange={(e) => setNewLang(e.target.value as TargetLang)}
              >
                {TARGET_LANGS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} ({l.code})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>E-posta (isteğe bağlı)</label>
              <input type="email" className={inputClass} value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Veli Telefonu (isteğe bağlı)</label>
              <input className={inputClass} value={newParentPhone} onChange={(e) => setNewParentPhone(e.target.value)} />
            </div>
          </div>
          <div>
            <label className={labelClass}>Notlar</label>
            <textarea rows={3} className={inputClass} value={newNotes} onChange={(e) => setNewNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>İptal</Button>
            <Button type="submit" loading={saving}>Kaydet</Button>
          </div>
        </form>
      </Modal>

      {/* Edit Lead Status & Notes Modal */}
      <Modal
        open={Boolean(editingLead)}
        onClose={() => setEditingLead(null)}
        title={`Adayı Düzenle — ${editingLead?.fullName ?? ''}`}
      >
        <form onSubmit={handleSaveEdit} className="space-y-3">
          {modalError && <Alert>{modalError}</Alert>}
          <div>
            <label className={labelClass}>Durum</label>
            <select
              className={inputClass}
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as LeadStatus)}
            >
              {LEAD_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {LEAD_STATUS_META[st].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Notlar</label>
            <textarea
              rows={4}
              className={inputClass}
              placeholder="Görüşme notları, deneme dersi tarihi..."
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditingLead(null)}>İptal</Button>
            <Button type="submit" loading={saving}>Güncelle</Button>
          </div>
        </form>
      </Modal>

      {/* Convert Lead to Student Modal */}
      <Modal
        open={Boolean(convertingLead)}
        onClose={() => setConvertingLead(null)}
        title={`Öğrenciye Dönüştür — ${convertingLead?.fullName ?? ''}`}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleConvert} className="space-y-3">
          {modalError && <Alert>{modalError}</Alert>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Öğrenci E-posta *</label>
              <input
                type="email"
                className={inputClass}
                required
                value={convEmail}
                onChange={(e) => setConvEmail(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass}>Geçici Şifre *</label>
              <input
                type="password"
                className={inputClass}
                required
                minLength={6}
                placeholder="En az 6 karakter"
                value={convPassword}
                onChange={(e) => setConvPassword(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Sınıf Ataması (isteğe bağlı)</label>
            <select
              className={inputClass}
              value={convClassId}
              onChange={(e) => setConvClassId(e.target.value)}
            >
              <option value="">Şimdi sınıf atama</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              checked={convCreateContract}
              onChange={(e) => setConvCreateContract(e.target.checked)}
            />
            Sözleşme de oluştur
          </label>

          {convCreateContract && (
            <div className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/30 p-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className={labelClass}>Toplam Tutar (₺)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    className={inputClass}
                    required
                    value={convTotal}
                    onChange={(e) => setConvTotal(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className={labelClass}>İndirim (₺)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    className={inputClass}
                    value={convDiscount}
                    onChange={(e) => setConvDiscount(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className={labelClass}>Peşinat (₺)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    className={inputClass}
                    value={convDownPayment}
                    onChange={(e) => setConvDownPayment(Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>Taksit Sayısı</label>
                  <input
                    type="number"
                    min={1}
                    max={36}
                    className={inputClass}
                    required
                    value={convInstallments}
                    onChange={(e) => setConvInstallments(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className={labelClass}>İlk Vade Tarihi (isteğe bağlı)</label>
                  <input
                    type="date"
                    className={inputClass}
                    value={convFirstDue}
                    onChange={(e) => setConvFirstDue(e.target.value)}
                  />
                </div>
              </div>
              <p className="text-xs font-medium text-indigo-800">
                Net Tutar: {netAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setConvertingLead(null)}>İptal</Button>
            <Button type="submit" loading={saving}>Öğrenciye Dönüştür</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ============================================================================
 * STS (PLACEMENT TESTS) SECTION
 * ========================================================================== */

function StsSection() {
  const [tests, setTests] = useState<PlacementTestDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Create test modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<TargetLang>('EN');
  const [publicSlug, setPublicSlug] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(20);
  const [modalError, setModalError] = useState<string | null>(null);

  // Add question form (scoped to expanded test)
  const [qText, setQText] = useState('');
  const [qOptions, setQOptions] = useState<string[]>(['', '', '', '']);
  const [qCorrectIndex, setQCorrectIndex] = useState(0);
  const [qPoints, setQPoints] = useState(10);

  // QR modal
  const [qrTest, setQrTest] = useState<PlacementTestDto | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<PlacementTestDto[]>('/crm/placement-tests');
      setTests(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!qrTest) {
      setQrUrl(null);
      setQrError(null);
      setCopied(false);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    setQrLoading(true);
    setQrError(null);
    api
      .get<Blob>(`/crm/placement-tests/${qrTest.id}/qr.png`, { responseType: 'blob' })
      .then((res) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(res.data);
        setQrUrl(objectUrl);
      })
      .catch((err) => {
        if (active) setQrError(getErrorMessage(err, 'QR kod yüklenemedi.'));
      })
      .finally(() => {
        if (active) setQrLoading(false);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [qrTest]);

  async function handleCreateTest(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      const res = await api.post<PlacementTestDto>('/crm/placement-tests', {
        title: title.trim(),
        language,
        publicSlug: publicSlug.trim() || null,
        durationMinutes: Math.max(1, Number(durationMinutes)),
      });
      setCreateOpen(false);
      setTitle('');
      setLanguage('EN');
      setPublicSlug('');
      setDurationMinutes(20);
      await load();
      setExpandedId(res.data.id);
    } catch (err) {
      setModalError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(test: PlacementTestDto) {
    setError(null);
    try {
      const res = await api.put<PlacementTestDto>(`/crm/placement-tests/${test.id}/toggle`);
      setTests((prev) => prev.map((t) => (t.id === test.id ? res.data : t)));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleAddQuestion(e: React.FormEvent, testId: string) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post(`/crm/placement-tests/${testId}/questions`, {
        text: qText.trim(),
        options: qOptions.map((o) => o.trim()),
        correctIndex: qCorrectIndex,
        points: Math.max(1, Number(qPoints)),
      });
      setQText('');
      setQOptions(['', '', '', '']);
      setQCorrectIndex(0);
      setQPoints(10);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteQuestion(questionId: string) {
    setError(null);
    try {
      await api.delete(`/crm/placement-tests/questions/${questionId}`);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function copyPublicLink(slug: string) {
    const url = `${window.location.origin}/sts/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleDownloadQr(test: PlacementTestDto) {
    try {
      await downloadAuthenticatedFile(
        `/crm/placement-tests/${test.id}/qr.png`,
        `sts-${test.publicSlug}-qr.png`,
      );
    } catch (err) {
      setQrError(getErrorMessage(err, 'QR kod indirilemedi.'));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button
          onClick={() => {
            setModalError(null);
            setCreateOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> Yeni STS Oluştur
        </Button>
      </div>

      {error && <Alert>{error}</Alert>}

      {loading ? (
        <Spinner />
      ) : tests.length === 0 ? (
        <EmptyState
          title="Henüz seviye tespit sınavı yok"
          description="İlk STS sınavınızı oluşturun, sorularınızı ekleyin ve QR kodunu broşür veya web sitenizde paylaşın."
          icon={<FileQuestion className="h-8 w-8" />}
        />
      ) : (
        <div className="space-y-4">
          {tests.map((test) => {
            const expanded = expandedId === test.id;
            const sortedQuestions = [...test.questions].sort((a, b) => a.orderNo - b.orderNo);
            return (
              <Card key={test.id} className="overflow-hidden">
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">{test.title}</h3>
                      <Badge tone="indigo">{langLabel(test.language)}</Badge>
                      <Badge tone={test.isActive ? 'emerald' : 'slate'}>
                        {test.isActive ? 'Aktif' : 'Pasif'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Slug: <span className="font-mono text-slate-700">/sts/{test.publicSlug}</span> •{' '}
                      {test.durationMinutes} dk • {test.questions.length} soru • {formatDate(test.createdAtUtc)}
                    </p>
                    {test.levelBands.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {test.levelBands.map((b, i) => (
                          <span
                            key={i}
                            className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                          >
                            {b.minScore}–{b.maxScore}%: {b.levelName}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setQrTest(test)}>
                      <QrCode className="h-4 w-4" /> QR & Link
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => void handleToggle(test)}>
                      {test.isActive ? 'Pasif Yap' : 'Aktif Yap'}
                    </Button>
                    <Button
                      size="sm"
                      variant={expanded ? 'primary' : 'secondary'}
                      onClick={() => {
                        setExpandedId(expanded ? null : test.id);
                        setQText('');
                        setQOptions(['', '', '', '']);
                        setQCorrectIndex(0);
                        setQPoints(10);
                      }}
                    >
                      Sorular ({test.questions.length})
                      {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>

                {expanded && (
                  <div className="space-y-4 border-t border-slate-100 bg-slate-50/50 p-4">
                    {/* Add question form */}
                    <form
                      onSubmit={(e) => void handleAddQuestion(e, test.id)}
                      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
                    >
                      <h4 className="text-sm font-semibold text-slate-900">Yeni Soru Ekle</h4>
                      <div>
                        <label className={labelClass}>Soru Metni *</label>
                        <textarea
                          rows={2}
                          className={inputClass}
                          required
                          value={qText}
                          onChange={(e) => setQText(e.target.value)}
                          dir={test.language === 'AR' ? 'rtl' : undefined}
                        />
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-medium text-slate-700">Şıklar (2–5)</label>
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={qOptions.length <= 2}
                              onClick={() => {
                                const nextLen = qOptions.length - 1;
                                setQOptions((p) => p.slice(0, -1));
                                if (qCorrectIndex >= nextLen) setQCorrectIndex(0);
                              }}
                            >
                              - Şık
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={qOptions.length >= 5}
                              onClick={() => setQOptions((p) => [...p, ''])}
                            >
                              + Şık
                            </Button>
                          </div>
                        </div>
                        {qOptions.map((val, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <span className="w-6 text-center text-xs font-bold text-slate-600">
                              {OPTION_KEYS[idx]}
                            </span>
                            <input
                              className={inputClass}
                              required
                              placeholder={`${OPTION_KEYS[idx]} şıkkı`}
                              value={val}
                              dir={test.language === 'AR' ? 'rtl' : undefined}
                              onChange={(e) =>
                                setQOptions((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))
                              }
                            />
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className={labelClass}>Doğru Şık</label>
                          <select
                            className={inputClass}
                            value={qCorrectIndex}
                            onChange={(e) => setQCorrectIndex(Number(e.target.value))}
                          >
                            {qOptions.map((_, idx) => (
                              <option key={idx} value={idx}>
                                {OPTION_KEYS[idx]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={labelClass}>Puan</label>
                          <input
                            type="number"
                            min={1}
                            className={inputClass}
                            required
                            value={qPoints}
                            onChange={(e) => setQPoints(Number(e.target.value))}
                          />
                        </div>
                      </div>

                      <Button type="submit" size="sm" loading={saving}>
                        <Plus className="h-4 w-4" /> Soruyu Ekle
                      </Button>
                    </form>

                    {/* Existing questions */}
                    {sortedQuestions.length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-500">
                        Henüz soru eklenmemiş.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {sortedQuestions.map((q, idx) => (
                          <div
                            key={q.id}
                            className="rounded-xl border border-slate-200 bg-white p-3.5"
                          >
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Badge tone="indigo">Soru {idx + 1}</Badge>
                                <span className="text-xs text-slate-400">{q.points} puan</span>
                              </div>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                onClick={() => void handleDeleteQuestion(q.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Sil
                              </Button>
                            </div>
                            <DirectionalText
                              lang={test.language}
                              as="p"
                              className="text-sm font-medium text-slate-900"
                            >
                              {q.text}
                            </DirectionalText>
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {q.options.map((opt, optIdx) => {
                                const isCorrect = q.correctIndex === optIdx;
                                return (
                                  <span
                                    key={optIdx}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs ${
                                      isCorrect
                                        ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-800'
                                        : 'border-slate-200 bg-slate-50 text-slate-700'
                                    }`}
                                  >
                                    <span>{OPTION_KEYS[optIdx]})</span>
                                    <DirectionalText lang={test.language}>{opt}</DirectionalText>
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Create STS Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Yeni Seviye Tespit Sınavı">
        <form onSubmit={handleCreateTest} className="space-y-3">
          {modalError && <Alert>{modalError}</Alert>}
          <div>
            <label className={labelClass}>Sınav Başlığı *</label>
            <input
              className={inputClass}
              required
              placeholder="Örn. İngilizce Genel STS"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Dil</label>
              <select
                className={inputClass}
                value={language}
                onChange={(e) => setLanguage(e.target.value as TargetLang)}
              >
                {TARGET_LANGS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} ({l.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Süre (dakika) *</label>
              <input
                type="number"
                min={1}
                max={180}
                className={inputClass}
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>Özel Bağlantı (slug, isteğe bağlı)</label>
            <input
              className={inputClass}
              placeholder="ingilizce-sts-2026"
              value={publicSlug}
              onChange={(e) => setPublicSlug(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Boş bırakırsanız otomatik oluşturulur.
            </p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>İptal</Button>
            <Button type="submit" loading={saving}>Oluştur</Button>
          </div>
        </form>
      </Modal>

      {/* QR & Link Modal */}
      <Modal
        open={Boolean(qrTest)}
        onClose={() => setQrTest(null)}
        title={`QR & Paylaşım — ${qrTest?.title ?? ''}`}
        maxWidth="max-w-md"
      >
        {qrTest && (
          <div className="space-y-4">
            {qrError && <Alert>{qrError}</Alert>}
            <div className="flex justify-center rounded-xl border border-slate-200 bg-slate-50 p-6">
              {qrLoading ? (
                <Spinner className="py-12" />
              ) : qrUrl ? (
                <img
                  src={qrUrl}
                  alt={`${qrTest.title} QR`}
                  className="h-56 w-56 rounded-lg border border-slate-200 bg-white p-2 object-contain"
                />
              ) : (
                <p className="py-8 text-xs text-slate-400">QR görseli gösterilemiyor.</p>
              )}
            </div>

            <div>
              <label className={labelClass}>Herkese Açık Sınav Bağlantısı</label>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  className={`${inputClass} font-mono text-xs`}
                  value={`${window.location.origin}/sts/${qrTest.publicSlug}`}
                  onFocus={(e) => e.target.select()}
                />
                <Button size="sm" variant="secondary" onClick={() => void copyPublicLink(qrTest.publicSlug)}>
                  {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Kopyalandı' : 'Kopyala'}
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <a
                href={`/sts/${qrTest.publicSlug}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Yeni sekmede aç
              </a>
              <Button size="sm" onClick={() => void handleDownloadQr(qrTest)}>
                <Download className="h-4 w-4" /> QR İndir
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
