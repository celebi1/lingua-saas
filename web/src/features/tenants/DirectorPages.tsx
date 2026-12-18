import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightLeft, BarChart3, Check, Copy, FileDown, KeyRound, Link2, Pencil, Plus, RefreshCw, School, UserMinus, UserPlus, Users } from 'lucide-react';
import { api, downloadAuthenticatedFile, getErrorMessage } from '../../api/client';
import {
  ROLE_LABELS,
  type AdminResetPasswordResponseDto,
  type ClassAttendanceSummaryDto,
  type ClassDto,
  type ClassExamReportDto,
  type ClassStudentDto,
  type ClassStudentHistoryDto,
  type PendingResetCodeDto,
  type ResetPasswordMode,
  type Role,
  type TenantLanguageDto,
  type TenantLevelDto,
  type UserDto,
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
  formatDateTime,
  inputClass,
  labelClass,
} from '../../components/Ui';
import { formatTrPhone, normalizeTrPhoneOrEmpty } from '../../components/phoneMask';

export function DirectorDashboard() {
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserDto[]>([]);
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [attSummary, setAttSummary] = useState<ClassAttendanceSummaryDto[]>([]);
  const [examReport, setExamReport] = useState<ClassExamReportDto[]>([]);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<UserDto[]>('/users').catch(() => ({ data: [] as UserDto[] })),
      api.get<ClassDto[]>('/classes').catch(() => ({ data: [] as ClassDto[] })),
      api.get<ClassAttendanceSummaryDto[]>('/attendance/summary').catch(() => ({ data: [] as ClassAttendanceSummaryDto[] })),
      api.get<ClassExamReportDto[]>('/exams/report').catch(() => ({ data: [] as ClassExamReportDto[] })),
    ]).then(([u, c, a, e]) => {
      if (!active) return;
      setUsers(u.data);
      setClasses(c.data);
      setAttSummary(a.data);
      setExamReport(e.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <Spinner />;

  const teachers = users.filter((u) => u.role === 'Teacher').length;
  const students = users.filter((u) => u.role === 'Student').length;
  const avgAtt = attSummary.length
    ? Math.round(attSummary.reduce((s, x) => s + x.attendancePercent, 0) / attSummary.length)
    : 0;
  const avgExam = examReport.length
    ? Math.round(examReport.reduce((s, x) => s + x.averagePercent, 0) / examReport.length)
    : 0;

  return (
    <div>
      <PageHeader title="Kurum Özeti" subtitle="Kullanıcılar, sınıflar ve genel performans göstergeleri" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link to="/director/users">
          <Card className="p-4 hover:border-indigo-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500">Öğretmen / Öğrenci</p>
                <p className="mt-1 text-2xl font-bold">{teachers} / {students}</p>
              </div>
              <Users className="h-6 w-6 text-indigo-600" />
            </div>
          </Card>
        </Link>
        <Link to="/director/classes">
          <Card className="p-4 hover:border-indigo-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500">Aktif Sınıf</p>
                <p className="mt-1 text-2xl font-bold">{classes.length}</p>
              </div>
              <School className="h-6 w-6 text-indigo-600" />
            </div>
          </Card>
        </Link>
        <Link to="/director/reports">
          <Card className="p-4 hover:border-indigo-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500">Ort. Devam Oranı</p>
                <p className="mt-1 text-2xl font-bold">%{avgAtt}</p>
              </div>
              <BarChart3 className="h-6 w-6 text-emerald-600" />
            </div>
          </Card>
        </Link>
        <Link to="/director/reports">
          <Card className="p-4 hover:border-indigo-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500">Ort. Sınav Başarısı</p>
                <p className="mt-1 text-2xl font-bold">%{avgExam}</p>
              </div>
              <BarChart3 className="h-6 w-6 text-amber-600" />
            </div>
          </Card>
        </Link>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold">Sınıf Devam Özeti</h2>
            <Link to="/director/reports" className="text-xs font-medium text-indigo-600 hover:underline">Detay</Link>
          </div>
          {attSummary.length === 0 ? (
            <p className="text-sm text-slate-500">Henüz yoklama kaydı yok.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-sm">
              {attSummary.slice(0, 6).map((a) => (
                <div key={a.classId} className="flex items-center justify-between py-2">
                  <span className="font-medium text-slate-800">{a.className}</span>
                  <Badge tone={a.attendancePercent >= 80 ? 'emerald' : 'amber'}>%{a.attendancePercent}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold">Sınıf Sınav Ortalamaları</h2>
            <Link to="/director/reports" className="text-xs font-medium text-indigo-600 hover:underline">Detay</Link>
          </div>
          {examReport.length === 0 ? (
            <p className="text-sm text-slate-500">Henüz sınav raporu yok.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-sm">
              {examReport.slice(0, 6).map((e) => (
                <div key={e.classId} className="flex items-center justify-between py-2">
                  <span className="font-medium text-slate-800">{e.className}</span>
                  <Badge tone="indigo">%{e.averagePercent} ({e.attemptCount} katılım)</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function isAnonymizedUser(u: UserDto): boolean {
  const email = u.email.toLowerCase();
  const name = u.fullName.toLowerCase();
  return (
    email.endsWith('@anonymized.local') ||
    email.endsWith('@deleted.local') ||
    email.startsWith('anon-') ||
    email.startsWith('anonymized-') ||
    name.includes('anonim') ||
    name.includes('silinmiş')
  );
}

function generateTempPassword(length = 10): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const special = '!@#$%';
  const all = upper + lower + digits + special;
  const chars = [
    upper[Math.floor(Math.random() * upper.length)],
    lower[Math.floor(Math.random() * lower.length)],
    digits[Math.floor(Math.random() * digits.length)],
    special[Math.floor(Math.random() * special.length)],
  ];
  while (chars.length < length) {
    chars.push(all[Math.floor(Math.random() * all.length)]);
  }
  return chars.sort(() => Math.random() - 0.5).join('');
}

export function UsersPage() {
  const [users, setUsers] = useState<UserDto[]>([]);
  const [resetCodes, setResetCodes] = useState<PendingResetCodeDto[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Role>('Student');
  const [smsOptIn, setSmsOptIn] = useState(false);
  const [emailOptIn, setEmailOptIn] = useState(true);
  const [pushOptIn, setPushOptIn] = useState(true);

  // Edit user modal
  const [editingUser, setEditingUser] = useState<UserDto | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<Role>('Student');
  const [editIsActive, setEditIsActive] = useState(true);
  const [editSmsOptIn, setEditSmsOptIn] = useState(false);
  const [editEmailOptIn, setEditEmailOptIn] = useState(true);
  const [editPushOptIn, setEditPushOptIn] = useState(true);

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<UserDto | null>(null);
  const [resetMode, setResetMode] = useState<ResetPasswordMode>('TemporaryPassword');
  const [resetManualPwd, setResetManualPwd] = useState('');
  const [resetMustChange, setResetMustChange] = useState(true);
  const [resetResult, setResetResult] = useState<AdminResetPasswordResponseDto | null>(null);

  const [parentUserId, setParentUserId] = useState('');
  const [studentUserId, setStudentUserId] = useState('');
  const [linkMsg, setLinkMsg] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function loadResetCodes() {
    try {
      const res = await api.get<PendingResetCodeDto[]>('/users/reset-codes');
      setResetCodes(res.data);
    } catch {
      setResetCodes([]);
    }
  }

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const qs = roleFilter ? `?role=${roleFilter}` : '';
      const [res] = await Promise.all([
        api.get<UserDto[]>(`/users${qs}`),
        loadResetCodes(),
      ]);
      setUsers(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [roleFilter]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const normalizedPhone = normalizeTrPhoneOrEmpty(phone) ?? undefined;
      await api.post('/users', {
        fullName,
        email,
        password,
        phone: normalizedPhone,
        phoneNumber: normalizedPhone,
        role,
        smsOptIn,
        emailOptIn,
        pushOptIn,
      });
      setCreateOpen(false);
      setFullName('');
      setEmail('');
      setPassword('');
      setPhone('');
      setSmsOptIn(false);
      setEmailOptIn(true);
      setPushOptIn(true);
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDownloadReportCard(u: UserDto) {
    setDownloadingId(u.id);
    setError(null);
    try {
      await downloadAuthenticatedFile(`/reports/students/${u.id}/report-card.pdf`, 'karne.pdf');
    } catch (err) {
      setError(getErrorMessage(err, 'PDF karne indirilemedi.'));
    } finally {
      setDownloadingId(null);
    }
  }

  async function toggleActive(u: UserDto) {
    try {
      await api.patch(`/users/${u.id}/active`, { isActive: !u.isActive });
      setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, isActive: !u.isActive } : x)));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function openEditModal(u: UserDto) {
    setFormError(null);
    setEditingUser(u);
    setEditFullName(u.fullName);
    setEditEmail(u.email);
    setEditPhone(formatTrPhone(u.phoneNumber ?? u.phone ?? ''));
    setEditRole(u.role);
    setEditIsActive(u.isActive);
    setEditSmsOptIn(Boolean(u.smsOptIn));
    setEditEmailOptIn(u.emailOptIn ?? true);
    setEditPushOptIn(u.pushOptIn ?? true);
  }

  async function handleEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    setFormError(null);
    try {
      const normalizedPhone = normalizeTrPhoneOrEmpty(editPhone);
      const res = await api.put<UserDto>(`/users/${editingUser.id}`, {
        fullName: editFullName.trim(),
        email: editEmail.trim(),
        phone: normalizedPhone,
        phoneNumber: normalizedPhone,
        role: editRole,
        isActive: editIsActive,
        smsOptIn: editSmsOptIn,
        emailOptIn: editEmailOptIn,
        pushOptIn: editPushOptIn,
      });
      setUsers((prev) => prev.map((x) => (x.id === editingUser.id ? res.data : x)));
      setEditingUser(null);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function openResetModal(u: UserDto) {
    setFormError(null);
    setResetTarget(u);
    setResetMode('TemporaryPassword');
    setResetManualPwd('');
    setResetMustChange(true);
    setResetResult(null);
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetMode === 'TemporaryPassword' && resetManualPwd.trim() && resetManualPwd.trim().length < 6) {
      setFormError('Şifre en az 6 karakter olmalıdır.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const res = await api.post<AdminResetPasswordResponseDto>(
        `/users/${resetTarget.id}/reset-password`,
        {
          mode: resetMode,
          newPassword: resetMode === 'TemporaryPassword' ? resetManualPwd.trim() || null : null,
          mustChangePassword:
            resetMode === 'TemporaryPassword'
              ? resetMustChange
              : resetMode === 'ResetToUsername',
        },
      );
      setResetResult(res.data);
      void loadResetCodes();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleLink(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setLinkMsg(null);
    try {
      await api.post('/users/parent-student', { parentUserId, studentUserId });
      setLinkMsg('Veli-öğrenci eşleştirmesi kaydedildi.');
      setParentUserId('');
      setStudentUserId('');
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const parents = users.filter((u) => u.role === 'Parent');
  const students = users.filter((u) => u.role === 'Student');

  return (
    <div>
      <PageHeader
        title="Kullanıcılar"
        subtitle="Öğretmen, öğrenci ve veli hesaplarını yönetin"
        actions={
          <>
            <Button variant="secondary" onClick={() => { setRoleFilter(''); setFormError(null); setLinkMsg(null); setLinkOpen(true); }}>
              <Link2 className="h-4 w-4" /> Veli-Öğrenci Eşle
            </Button>
            <Button onClick={() => { setFormError(null); setCreateOpen(true); }}>
              <UserPlus className="h-4 w-4" /> Yeni Kullanıcı
            </Button>
          </>
        }
      />

      {resetCodes.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-amber-700" />
              <h3 className="text-sm font-semibold">
                Aktif Şifre Sıfırlama Kodları ({resetCodes.length})
              </h3>
            </div>
            <span className="text-[11px] text-amber-800">
              E-posta gönderimi kapalıyken kodu ilgili kullanıcıyla paylaşabilirsiniz.
            </span>
          </div>
          <div className="space-y-2">
            {resetCodes.map((rc) => {
              const key = `rc-${rc.userId}-${rc.code}`;
              return (
                <div
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-white/80 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900">{rc.fullName}</span>
                    <span className="ml-2 text-slate-500">{rc.email}</span>
                    <span className="ml-2 text-[11px] text-amber-800">
                      Son geçerlilik: {formatDateTime(rc.expiresAtUtc)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-amber-100 px-2.5 py-1 font-mono text-sm font-bold tracking-widest text-amber-950">
                      {rc.code}
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void copyText(rc.code, key)}
                    >
                      {copiedKey === key ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" /> Kopyalandı
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Kopyala
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {['', 'Teacher', 'Student', 'Parent'].map((r) => (
          <button
            key={r || 'all'}
            type="button"
            onClick={() => setRoleFilter(r)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
              roleFilter === r
                ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {r ? ROLE_LABELS[r as Role] : 'Tümü'}
          </button>
        ))}
      </div>

      {error && <Alert className="mb-4">{error}</Alert>}

      {loading ? (
        <Spinner />
      ) : users.length === 0 ? (
        <EmptyState title="Kullanıcı bulunamadı" icon={<Users className="h-8 w-8" />} />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Ad Soyad</th>
                  <th className="px-4 py-3">E-posta</th>
                  <th className="px-4 py-3">Telefon</th>
                  <th className="px-4 py-3">SMS</th>
                  <th className="px-4 py-3">Rol</th>
                  <th className="px-4 py-3">Durum</th>
                  <th className="px-4 py-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{u.fullName}</td>
                    <td className="px-4 py-3 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {formatTrPhone(u.phoneNumber ?? u.phone ?? '') || '—'}
                    </td>
                    <td className="px-4 py-3">
                      {u.role === 'Student' || u.role === 'Parent' ? (
                        <Badge tone={u.smsOptIn ? 'emerald' : 'slate'}>
                          {u.smsOptIn ? 'Açık' : 'Kapalı'}
                        </Badge>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3"><Badge tone="indigo">{ROLE_LABELS[u.role]}</Badge></td>
                    <td className="px-4 py-3">
                      <Badge tone={u.isActive ? 'emerald' : 'rose'}>
                        {u.isActive ? 'Aktif' : 'Pasif'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {u.role === 'Student' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={downloadingId === u.id}
                            onClick={() => void handleDownloadReportCard(u)}
                          >
                            <FileDown className="h-3.5 w-3.5" /> PDF Karne
                          </Button>
                        )}
                        {!isAnonymizedUser(u) && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openEditModal(u)}
                              title="Düzenle"
                            >
                              <Pencil className="h-3.5 w-3.5" /> Düzenle
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openResetModal(u)}
                              title="Şifre Sıfırla"
                            >
                              <KeyRound className="h-3.5 w-3.5" /> Şifre Sıfırla
                            </Button>
                          </>
                        )}
                        {u.role !== 'Director' && (
                          <Button size="sm" variant="secondary" onClick={() => void toggleActive(u)}>
                            {u.isActive ? 'Pasif Yap' : 'Aktif Yap'}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Yeni Kullanıcı Oluştur">
        <form onSubmit={handleCreate} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          <div>
            <label className={labelClass}>Rol</label>
            <select className={inputClass} value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="Teacher">Öğretmen</option>
              <option value="Student">Öğrenci</option>
              <option value="Parent">Veli</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Ad Soyad</label>
            <input className={inputClass} required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>E-posta</label>
            <input type="email" className={inputClass} required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>Şifre</label>
            <input type="password" className={inputClass} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>Telefon (isteğe bağlı)</label>
            <input
              type="tel"
              inputMode="tel"
              className={inputClass}
              placeholder="0 (5XX) XXX XX XX"
              value={phone}
              onChange={(e) => setPhone(formatTrPhone(e.target.value))}
            />
          </div>
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-xs font-medium text-slate-700">Bildirim İzinleri</p>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                checked={smsOptIn}
                onChange={(e) => setSmsOptIn(e.target.checked)}
              />
              SMS İzni
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                checked={emailOptIn}
                onChange={(e) => setEmailOptIn(e.target.checked)}
              />
              E-posta İzni
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                checked={pushOptIn}
                onChange={(e) => setPushOptIn(e.target.checked)}
              />
              Push Bildirim İzni
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>İptal</Button>
            <Button type="submit" loading={saving}>Oluştur</Button>
          </div>
        </form>
      </Modal>

      <Modal open={linkOpen} onClose={() => setLinkOpen(false)} title="Veli - Öğrenci Eşleştir">
        <form onSubmit={handleLink} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          {linkMsg && <Alert tone="emerald">{linkMsg}</Alert>}
          <div>
            <label className={labelClass}>Veli</label>
            <select className={inputClass} required value={parentUserId} onChange={(e) => setParentUserId(e.target.value)}>
              <option value="">Seçin...</option>
              {parents.map((p) => (
                <option key={p.id} value={p.id}>{p.fullName} ({p.email})</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Öğrenci</label>
            <select className={inputClass} required value={studentUserId} onChange={(e) => setStudentUserId(e.target.value)}>
              <option value="">Seçin...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.fullName} ({s.email})</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setLinkOpen(false)}>Kapat</Button>
            <Button type="submit" loading={saving}>Eşleştir</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title="Kullanıcı Düzenle"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleEdit} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          <div>
            <label className={labelClass}>Ad Soyad</label>
            <input
              className={inputClass}
              required
              value={editFullName}
              onChange={(e) => setEditFullName(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>E-posta</label>
            <input
              type="email"
              className={inputClass}
              required
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Telefon (isteğe bağlı)</label>
            <input
              type="tel"
              inputMode="tel"
              className={inputClass}
              placeholder="0 (5XX) XXX XX XX"
              value={editPhone}
              onChange={(e) => setEditPhone(formatTrPhone(e.target.value))}
            />
          </div>
          <div>
            <label className={labelClass}>Rol</label>
            <select
              className={inputClass}
              value={editRole}
              disabled={editingUser?.role === 'Director'}
              onChange={(e) => setEditRole(e.target.value as Role)}
            >
              {editingUser?.role === 'Director' && <option value="Director">Kurum Müdürü</option>}
              <option value="Teacher">Öğretmen</option>
              <option value="Student">Öğrenci</option>
              <option value="Parent">Veli</option>
            </select>
          </div>
          <label className="flex items-center gap-2 pt-1 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              checked={editIsActive}
              disabled={editingUser?.role === 'Director'}
              onChange={(e) => setEditIsActive(e.target.checked)}
            />
            Hesap aktif
          </label>
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-xs font-medium text-slate-700">Bildirim İzinleri</p>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                checked={editSmsOptIn}
                onChange={(e) => setEditSmsOptIn(e.target.checked)}
              />
              SMS İzni
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                checked={editEmailOptIn}
                onChange={(e) => setEditEmailOptIn(e.target.checked)}
              />
              E-posta İzni
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                checked={editPushOptIn}
                onChange={(e) => setEditPushOptIn(e.target.checked)}
              />
              Push Bildirim İzni
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditingUser(null)}>
              İptal
            </Button>
            <Button type="submit" loading={saving}>
              Kaydet
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Şifre Sıfırla — ${resetTarget?.fullName ?? ''}`}
        maxWidth="max-w-md"
      >
        {resetResult ? (
          <div className="space-y-4">
            <Alert tone="emerald">{resetResult.message}</Alert>
            {(resetResult.temporaryPassword || resetResult.resetCode) && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-600">
                  {resetResult.resetCode ? 'Tek Kullanımlık Sıfırlama Kodu' : 'Geçici Şifre'}
                </p>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <span className="font-mono text-lg font-bold tracking-wider text-slate-900 select-all">
                    {resetResult.resetCode ?? resetResult.temporaryPassword}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void copyText(
                        (resetResult.resetCode ?? resetResult.temporaryPassword)!,
                        'reset-secret',
                      )
                    }
                  >
                    {copiedKey === 'reset-secret' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" /> Kopyalandı
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Kopyala
                      </>
                    )}
                  </Button>
                </div>
                {resetResult.resetCode && resetResult.expiresAtUtc && (
                  <p className="text-[11px] text-amber-700">
                    Son geçerlilik: {formatDateTime(resetResult.expiresAtUtc)}
                  </p>
                )}
              </div>
            )}
            <div className="flex justify-end">
              <Button onClick={() => setResetTarget(null)}>Kapat</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleResetPassword} className="space-y-4">
            {formError && <Alert>{formError}</Alert>}
            <p className="text-xs text-slate-500">
              <span className="font-medium text-slate-700">{resetTarget?.email}</span> hesabı için sıfırlama yöntemini seçin.
            </p>

            <div className="space-y-2">
              {(
                [
                  {
                    value: 'TemporaryPassword',
                    title: 'Geçici Şifre Ata',
                    desc: 'Manuel şifre girin veya rastgele geçici şifre oluşturun.',
                  },
                  {
                    value: 'ResetToUsername',
                    title: 'E-postasına Sıfırla',
                    desc: 'Şifre, kullanıcının kendi e-posta adresi olarak atanır.',
                  },
                  {
                    value: 'GenerateResetCode',
                    title: '6 Haneli Kod Üret (30 dk)',
                    desc: '“Şifremi Unuttum” ekranında kullanılacak tek kullanımlık kod.',
                  },
                ] as const
              ).map((opt) => {
                const selected = resetMode === opt.value;
                return (
                  <label
                    key={opt.value}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                      selected
                        ? 'border-indigo-500 bg-indigo-50/60'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reset-mode"
                      value={opt.value}
                      checked={selected}
                      onChange={() => {
                        setResetMode(opt.value);
                        setFormError(null);
                      }}
                      className="mt-0.5 h-4 w-4 border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div>
                      <span className="block text-xs font-semibold text-slate-900">{opt.title}</span>
                      <span className="block text-[11px] text-slate-500">{opt.desc}</span>
                    </div>
                  </label>
                );
              })}
            </div>

            {resetMode === 'TemporaryPassword' && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700">
                      Yeni Şifre (isteğe bağlı)
                    </label>
                    <button
                      type="button"
                      onClick={() => setResetManualPwd(generateTempPassword(10))}
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
                    >
                      <RefreshCw className="h-3 w-3" /> Rastgele Şifre Üret
                    </button>
                  </div>
                  <input
                    type="text"
                    className={`${inputClass} font-mono`}
                    placeholder="Boş bırakırsanız otomatik üretilir"
                    value={resetManualPwd}
                    onChange={(e) => setResetManualPwd(e.target.value)}
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={resetMustChange}
                    onChange={(e) => setResetMustChange(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  İlk girişte şifre değiştirmeye zorla
                </label>
              </div>
            )}

            {resetMode === 'ResetToUsername' && (
              <Alert tone="indigo">
                Kullanıcı kendi e-posta adresi (<span className="font-mono font-semibold">{resetTarget?.email}</span>) ile şifre olarak giriş yapacak ve ilk girişte yeni şifre belirlemeye zorlanacaktır.
              </Alert>
            )}

            {resetMode === 'GenerateResetCode' && (
              <Alert tone="amber">
                Oluşturulan 6 haneli kod yalnızca bir kez kullanılabilir ve 30 dakika boyunca geçerlidir.
              </Alert>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setResetTarget(null)}>
                İptal
              </Button>
              <Button type="submit" loading={saving}>
                {resetMode === 'GenerateResetCode' ? 'Kod Üret' : 'Şifreyi Sıfırla'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function ClassesPage() {
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [languages, setLanguages] = useState<TenantLanguageDto[]>([]);
  const [levels, setLevels] = useState<TenantLevelDto[]>([]);
  const [levelsLoading, setLevelsLoading] = useState(false);
  const [teachers, setTeachers] = useState<UserDto[]>([]);
  const [allStudents, setAllStudents] = useState<UserDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedClass, setSelectedClass] = useState<ClassDto | null>(null);
  const [studentsTab, setStudentsTab] = useState<'active' | 'history'>('active');
  const [enrolled, setEnrolled] = useState<ClassStudentDto[]>([]);
  const [studentHistory, setStudentHistory] = useState<ClassStudentHistoryDto[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [addStudentId, setAddStudentId] = useState('');
  const [transferStudent, setTransferStudent] = useState<ClassStudentDto | null>(null);
  const [transferTargetClassId, setTransferTargetClassId] = useState('');
  const [transferReason, setTransferReason] = useState('');

  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassDto | null>(null);
  const [name, setName] = useState('');
  const [languageId, setLanguageId] = useState('');
  const [levelId, setLevelId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const [cRes, lRes, tRes, sRes] = await Promise.all([
        api.get<ClassDto[]>('/classes'),
        api.get<TenantLanguageDto[]>('/settings/languages?activeOnly=true'),
        api.get<UserDto[]>('/users?role=Teacher'),
        api.get<UserDto[]>('/users?role=Student'),
      ]);
      setClasses(cRes.data);
      setLanguages(lRes.data);
      setTeachers(tRes.data);
      setAllStudents(sRes.data);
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
    if (!classModalOpen || !languageId) {
      if (!languageId) setLevels([]);
      setLevelsLoading(false);
      return;
    }
    let active = true;
    setLevelsLoading(true);
    api
      .get<TenantLevelDto[]>(`/settings/languages/${languageId}/levels?activeOnly=true`)
      .then((r) => {
        if (!active) return;
        setLevels(r.data);
        setLevelId((prev) => (prev && r.data.some((lv) => lv.id === prev) ? prev : ''));
      })
      .catch(() => {
        if (active) setLevels([]);
      })
      .finally(() => {
        if (active) setLevelsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [classModalOpen, languageId]);

  function refreshActiveLanguages() {
    api
      .get<TenantLanguageDto[]>('/settings/languages?activeOnly=true')
      .then((r) => setLanguages(r.data))
      .catch(() => undefined);
  }

  function openCreateClass() {
    setEditingClass(null);
    setName('');
    setLanguageId('');
    setLevelId('');
    setLevels([]);
    setTeacherId('');
    setFormError(null);
    refreshActiveLanguages();
    setClassModalOpen(true);
  }

  function openEditClass(cls: ClassDto) {
    setEditingClass(cls);
    setName(cls.name);
    setLanguageId(cls.languageId);
    setLevelId(cls.levelId ?? '');
    setTeacherId(cls.teacherId ?? '');
    setFormError(null);
    refreshActiveLanguages();
    setClassModalOpen(true);
  }

  async function loadStudentHistory(classId: string) {
    setHistoryLoading(true);
    try {
      const res = await api.get<ClassStudentHistoryDto[]>(`/classes/${classId}/students/history`);
      setStudentHistory(res.data);
    } catch (err) {
      setFormError(getErrorMessage(err));
      setStudentHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function loadEnrolled(cls: ClassDto, resetTab = true) {
    setSelectedClass(cls);
    setAddStudentId('');
    setTransferStudent(null);
    setTransferTargetClassId('');
    setTransferReason('');
    if (resetTab) {
      setStudentsTab('active');
      setStudentHistory([]);
    }
    setFormError(null);
    try {
      const res = await api.get<ClassStudentDto[]>(`/classes/${cls.id}/students`);
      setEnrolled(res.data);
    } catch (err) {
      setFormError(getErrorMessage(err));
    }
  }

  async function handleSaveClass(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    const payload = {
      name: name.trim(),
      languageId,
      levelId: levelId || null,
      teacherId: teacherId || null,
    };
    try {
      if (editingClass) {
        await api.put<ClassDto>(`/classes/${editingClass.id}`, payload);
      } else {
        await api.post('/classes', payload);
      }
      setClassModalOpen(false);
      setEditingClass(null);
      setName('');
      setLanguageId('');
      setLevelId('');
      setTeacherId('');
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleAddStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClass || !addStudentId) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.post(`/classes/${selectedClass.id}/students`, { studentId: addStudentId });
      setAddStudentId('');
      await loadEnrolled(selectedClass, false);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleTransferStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClass || !transferStudent || !transferTargetClassId) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.post(
        `/classes/${selectedClass.id}/students/${transferStudent.id}/transfer`,
        {
          targetClassId: transferTargetClassId,
          reason: transferReason.trim() || null,
        },
      );
      setTransferStudent(null);
      setTransferTargetClassId('');
      setTransferReason('');
      await Promise.all([
        loadEnrolled(selectedClass, false),
        loadStudentHistory(selectedClass.id),
      ]);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveStudent(student: ClassStudentDto) {
    if (!selectedClass) return;
    if (
      !window.confirm(
        `"${student.fullName}" öğrencisini "${selectedClass.name}" sınıfından çıkarıp pasife almak istediğinize emin misiniz?`,
      )
    ) {
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await api.post(`/classes/${selectedClass.id}/students/${student.id}/remove`);
      if (transferStudent?.id === student.id) {
        setTransferStudent(null);
      }
      await Promise.all([
        loadEnrolled(selectedClass, false),
        loadStudentHistory(selectedClass.id),
      ]);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const langMap = new Map(languages.map((l) => [l.id, l]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const enrolledIds = new Set(enrolled.map((s) => s.id));

  return (
    <div>
      <PageHeader
        title="Sınıflar"
        subtitle="Sınıf oluşturun, öğretmen atayın ve öğrenci kaydedin"
        actions={
          <Button onClick={openCreateClass}>
            <Plus className="h-4 w-4" /> Yeni Sınıf
          </Button>
        }
      />

      {error && <Alert className="mb-4">{error}</Alert>}

      {loading ? (
        <Spinner />
      ) : classes.length === 0 ? (
        <EmptyState title="Henüz sınıf yok" icon={<School className="h-8 w-8" />} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {classes.map((c) => {
            const lang = langMap.get(c.languageId);
            const teacher = teacherMap.get(c.teacherId);
            return (
              <Card key={c.id} className="flex flex-col justify-between p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-slate-900">{c.name}</h3>
                    {lang && <Badge tone="indigo">{lang.code}</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Öğretmen: {teacher?.fullName ?? '—'}
                  </p>
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <Button size="sm" variant="secondary" className="flex-1" onClick={() => void loadEnrolled(c)}>
                    <Users className="h-3.5 w-3.5" /> Öğrencileri Yönet
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => openEditClass(c)}>
                    <Pencil className="h-3.5 w-3.5" /> Düzenle
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={classModalOpen}
        onClose={() => setClassModalOpen(false)}
        title={editingClass ? 'Sınıf Düzenle' : 'Yeni Sınıf Oluştur'}
      >
        <form onSubmit={handleSaveClass} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          <div>
            <label className={labelClass}>Sınıf Adı</label>
            <input className={inputClass} required placeholder="EN-A1 Sabah" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>Dil</label>
            <select className={inputClass} required value={languageId} onChange={(e) => { setLanguageId(e.target.value); setLevelId(''); }}>
              <option value="">Seçin...</option>
              {languages.map((l) => (
                <option key={l.id} value={l.id}>{l.name} ({l.code})</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Seviye (isteğe bağlı)</label>
            <select
              className={inputClass}
              disabled={!languageId || levelsLoading}
              value={levelId}
              onChange={(e) => setLevelId(e.target.value)}
            >
              <option value="">
                {!languageId ? 'Önce dil seçin' : levelsLoading ? 'Yükleniyor...' : 'Seçin...'}
              </option>
              {levels.map((lv) => (
                <option key={lv.id} value={lv.id}>
                  {lv.code && lv.code !== lv.name ? `${lv.code} — ${lv.name}` : lv.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Öğretmen</label>
            <select className={inputClass} required value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
              <option value="">Seçin...</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{t.fullName}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setClassModalOpen(false)}>İptal</Button>
            <Button type="submit" loading={saving}>{editingClass ? 'Kaydet' : 'Oluştur'}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(selectedClass)}
        onClose={() => {
          setSelectedClass(null);
          setTransferStudent(null);
        }}
        title={`Öğrenciler — ${selectedClass?.name ?? ''}`}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setStudentsTab('active')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                studentsTab === 'active'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Aktif Öğrenciler ({enrolled.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setStudentsTab('history');
                if (selectedClass) void loadStudentHistory(selectedClass.id);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                studentsTab === 'history'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Geçmiş / Ayrılan Öğrenciler
            </button>
          </div>

          {formError && <Alert>{formError}</Alert>}

          {studentsTab === 'active' ? (
            <>
              <form onSubmit={handleAddStudent} className="flex gap-2">
                <select className={inputClass} value={addStudentId} onChange={(e) => setAddStudentId(e.target.value)}>
                  <option value="">Öğrenci seçin...</option>
                  {allStudents
                    .filter((s) => !enrolledIds.has(s.id))
                    .map((s) => (
                      <option key={s.id} value={s.id}>{s.fullName} ({s.email})</option>
                    ))}
                </select>
                <Button type="submit" loading={saving} disabled={!addStudentId}>Ekle</Button>
              </form>

              {transferStudent && (
                <form
                  onSubmit={handleTransferStudent}
                  className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-indigo-950">
                      <ArrowRightLeft className="mr-1 inline h-3.5 w-3.5 text-indigo-600" />
                      {transferStudent.fullName} — Başka Sınıfa Transfer Et
                    </p>
                    <button
                      type="button"
                      onClick={() => setTransferStudent(null)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-800"
                    >
                      İptal
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>Hedef Sınıf</label>
                      <select
                        className={inputClass}
                        required
                        value={transferTargetClassId}
                        onChange={(e) => setTransferTargetClassId(e.target.value)}
                      >
                        <option value="">Sınıf seçin...</option>
                        {classes
                          .filter((c) => c.id !== selectedClass?.id)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Gerekçe (isteğe bağlı)</label>
                      <input
                        className={inputClass}
                        placeholder="Örn. Seviye değişikliği"
                        value={transferReason}
                        onChange={(e) => setTransferReason(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setTransferStudent(null)}>
                      Vazgeç
                    </Button>
                    <Button size="sm" type="submit" loading={saving} disabled={!transferTargetClassId}>
                      Transferi Onayla
                    </Button>
                  </div>
                </form>
              )}

              {enrolled.length === 0 ? (
                <p className="text-sm text-slate-500">Bu sınıfta henüz kayıtlı öğrenci yok.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {enrolled.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <span className="block truncate font-medium text-slate-800">{s.fullName}</span>
                        <span className="block truncate text-xs text-slate-500">{s.email}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={saving || classes.length <= 1}
                          onClick={() => {
                            setTransferStudent(s);
                            setTransferTargetClassId('');
                            setTransferReason('');
                            setFormError(null);
                          }}
                          title="Başka sınıfa transfer et"
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5" /> Transfer Et
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          disabled={saving}
                          onClick={() => void handleRemoveStudent(s)}
                          title="Sınıftan çıkar (pasife al)"
                        >
                          <UserMinus className="h-3.5 w-3.5" /> Sınıftan Çıkar
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : historyLoading ? (
            <Spinner />
          ) : studentHistory.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500">
              Geçmiş veya ayrılan öğrenci kaydı bulunmuyor.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Öğrenci</th>
                    <th className="px-3 py-2">Durum</th>
                    <th className="px-3 py-2">Kayıt / Ayrılış</th>
                    <th className="px-3 py-2">Gerekçe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {studentHistory.map((h) => (
                    <tr key={h.enrollmentId} className="align-top">
                      <td className="px-3 py-2">
                        <span className="block font-medium text-slate-800">{h.fullName}</span>
                        <span className="block text-[11px] text-slate-500">{h.email}</span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {h.status === 'Transferred' ? (
                          <Badge tone="sky">
                            Transfer Edildi{h.transferredToClassName ? ` → ${h.transferredToClassName}` : ''}
                          </Badge>
                        ) : h.status === 'Removed' ? (
                          <Badge tone="rose">Ayrıldı</Badge>
                        ) : (
                          <Badge tone="emerald">Aktif</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-600">
                        <span className="block">{formatDate(h.enrolledAtUtc)}</span>
                        <span className="block text-[11px] text-slate-400">
                          {h.leftAtUtc ? formatDate(h.leftAtUtc) : '—'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-600">
                        {h.transferReason || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}

export function ReportsPage() {
  const [attSummary, setAttSummary] = useState<ClassAttendanceSummaryDto[]>([]);
  const [examReport, setExamReport] = useState<ClassExamReportDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<ClassAttendanceSummaryDto[]>('/attendance/summary'),
      api.get<ClassExamReportDto[]>('/exams/report'),
    ])
      .then(([a, e]) => {
        if (!active) return;
        setAttSummary(a.data);
        setExamReport(e.data);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6">
      <PageHeader title="Yoklama & Sınav Raporları" subtitle="Sınıf bazlı devam ve sınav başarı istatistikleri" />
      {error && <Alert>{error}</Alert>}

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">Yoklama Özeti</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Sınıf</th>
                <th className="px-4 py-2.5">Oturum</th>
                <th className="px-4 py-2.5">Var</th>
                <th className="px-4 py-2.5">Yok</th>
                <th className="px-4 py-2.5">Geç</th>
                <th className="px-4 py-2.5">İzinli</th>
                <th className="px-4 py-2.5">Devam %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attSummary.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-500">Kayıt yok.</td></tr>
              ) : (
                attSummary.map((a) => (
                  <tr key={a.classId}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{a.className}</td>
                    <td className="px-4 py-2.5">{a.sessions}</td>
                    <td className="px-4 py-2.5 text-emerald-700">{a.present}</td>
                    <td className="px-4 py-2.5 text-rose-700">{a.absent}</td>
                    <td className="px-4 py-2.5 text-amber-700">{a.late}</td>
                    <td className="px-4 py-2.5 text-sky-700">{a.excused}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={a.attendancePercent >= 80 ? 'emerald' : 'amber'}>%{a.attendancePercent}</Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">Sınav Raporu</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Sınıf</th>
                <th className="px-4 py-2.5">Toplam Sınav</th>
                <th className="px-4 py-2.5">Yayında</th>
                <th className="px-4 py-2.5">Katılım</th>
                <th className="px-4 py-2.5">Ortalama Başarı</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {examReport.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">Kayıt yok.</td></tr>
              ) : (
                examReport.map((e) => (
                  <tr key={e.classId}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{e.className}</td>
                    <td className="px-4 py-2.5">{e.examCount}</td>
                    <td className="px-4 py-2.5">{e.publishedCount}</td>
                    <td className="px-4 py-2.5">{e.attemptCount}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={e.averagePercent >= 70 ? 'emerald' : 'amber'}>%{e.averagePercent}</Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
