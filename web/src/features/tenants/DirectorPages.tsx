import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, FileDown, Link2, Plus, School, UserPlus, Users } from 'lucide-react';
import { api, downloadAuthenticatedFile, getErrorMessage } from '../../api/client';
import {
  ROLE_LABELS,
  type ClassAttendanceSummaryDto,
  type ClassDto,
  type ClassExamReportDto,
  type ClassStudentDto,
  type LanguageDto,
  type LevelDto,
  type Role,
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
  inputClass,
  labelClass,
} from '../../components/Ui';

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

export function UsersPage() {
  const [users, setUsers] = useState<UserDto[]>([]);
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

  const [parentUserId, setParentUserId] = useState('');
  const [studentUserId, setStudentUserId] = useState('');
  const [linkMsg, setLinkMsg] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const qs = roleFilter ? `?role=${roleFilter}` : '';
      const res = await api.get<UserDto[]>(`/users${qs}`);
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
      await api.post('/users', {
        fullName,
        email,
        password,
        phone: phone.trim() || undefined,
        role,
      });
      setCreateOpen(false);
      setFullName('');
      setEmail('');
      setPassword('');
      setPhone('');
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
                    <td className="px-4 py-3 text-slate-500">{u.phone ?? '—'}</td>
                    <td className="px-4 py-3"><Badge tone="indigo">{ROLE_LABELS[u.role]}</Badge></td>
                    <td className="px-4 py-3">
                      <Badge tone={u.isActive ? 'emerald' : 'rose'}>
                        {u.isActive ? 'Aktif' : 'Pasif'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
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
            <input className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} />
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
    </div>
  );
}

export function ClassesPage() {
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [languages, setLanguages] = useState<LanguageDto[]>([]);
  const [levels, setLevels] = useState<LevelDto[]>([]);
  const [teachers, setTeachers] = useState<UserDto[]>([]);
  const [allStudents, setAllStudents] = useState<UserDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedClass, setSelectedClass] = useState<ClassDto | null>(null);
  const [enrolled, setEnrolled] = useState<ClassStudentDto[]>([]);
  const [addStudentId, setAddStudentId] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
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
        api.get<LanguageDto[]>('/curriculum/languages'),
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
    if (!languageId) {
      setLevels([]);
      return;
    }
    api.get<LevelDto[]>(`/curriculum/languages/${languageId}/levels`)
      .then((r) => setLevels(r.data))
      .catch(() => setLevels([]));
  }, [languageId]);

  async function loadEnrolled(cls: ClassDto) {
    setSelectedClass(cls);
    setAddStudentId('');
    setFormError(null);
    try {
      const res = await api.get<ClassStudentDto[]>(`/classes/${cls.id}/students`);
      setEnrolled(res.data);
    } catch (err) {
      setFormError(getErrorMessage(err));
    }
  }

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/classes', {
        name,
        languageId,
        levelId: levelId || null,
        teacherId: teacherId || null,
      });
      setCreateOpen(false);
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
      await loadEnrolled(selectedClass);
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
          <Button onClick={() => { setFormError(null); setCreateOpen(true); }}>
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
                <div className="mt-4">
                  <Button size="sm" variant="secondary" className="w-full" onClick={() => void loadEnrolled(c)}>
                    <Users className="h-3.5 w-3.5" /> Öğrencileri Yönet
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Yeni Sınıf Oluştur">
        <form onSubmit={handleCreateClass} className="space-y-3">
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
            <select className={inputClass} value={levelId} onChange={(e) => setLevelId(e.target.value)}>
              <option value="">Seçin...</option>
              {levels.map((lv) => (
                <option key={lv.id} value={lv.id}>{lv.name}</option>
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
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>İptal</Button>
            <Button type="submit" loading={saving}>Oluştur</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(selectedClass)} onClose={() => setSelectedClass(null)} title={`Öğrenciler — ${selectedClass?.name ?? ''}`}>
        <div className="space-y-4">
          {formError && <Alert>{formError}</Alert>}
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

          {enrolled.length === 0 ? (
            <p className="text-sm text-slate-500">Bu sınıfta henüz kayıtlı öğrenci yok.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {enrolled.map((s) => (
                <li key={s.id} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span className="font-medium text-slate-800">{s.fullName}</span>
                  <span className="text-xs text-slate-500">{s.email}</span>
                </li>
              ))}
            </ul>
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
