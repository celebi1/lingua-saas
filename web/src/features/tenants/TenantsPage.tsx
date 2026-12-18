import { useEffect, useState } from 'react';
import { Building2, MessageSquareText, Package, Pencil, Plus } from 'lucide-react';
import { api, getErrorMessage } from '../../api/client';
import type { TenantDto } from '../../api/types';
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

export function TenantsPage() {
  const [tenants, setTenants] = useState<TenantDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [editTenant, setEditTenant] = useState<TenantDto | null>(null);
  const [smsTenant, setSmsTenant] = useState<TenantDto | null>(null);
  const [planTenant, setPlanTenant] = useState<TenantDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [initialSmsCredit, setInitialSmsCredit] = useState(100);
  const [directorEmail, setDirectorEmail] = useState('');
  const [directorPassword, setDirectorPassword] = useState('');
  const [directorFullName, setDirectorFullName] = useState('');

  const [editName, setEditName] = useState('');
  const [editActive, setEditActive] = useState(true);

  const [smsCredit, setSmsCredit] = useState(0);
  const [smsSettingsJson, setSmsSettingsJson] = useState('');

  const [planName, setPlanName] = useState('Starter');
  const [maxStudents, setMaxStudents] = useState(100);
  const [maxTeachers, setMaxTeachers] = useState(15);
  const [monthlySmsQuota, setMonthlySmsQuota] = useState(500);
  const [subscriptionEndsAt, setSubscriptionEndsAt] = useState('');

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<TenantDto[]>('/tenants');
      setTenants(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/tenants', {
        name,
        slug,
        initialSmsCredit: Number(initialSmsCredit),
        directorEmail: directorEmail.trim() || undefined,
        directorPassword: directorPassword.trim() || undefined,
        directorFullName: directorFullName.trim() || undefined,
      });
      setCreateOpen(false);
      setName('');
      setSlug('');
      setInitialSmsCredit(100);
      setDirectorEmail('');
      setDirectorPassword('');
      setDirectorFullName('');
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTenant) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.put(`/tenants/${editTenant.id}`, { name: editName, isActive: editActive });
      setEditTenant(null);
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleSms(e: React.FormEvent) {
    e.preventDefault();
    if (!smsTenant) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.put(`/tenants/${smsTenant.id}/sms`, {
        smsCredit: Number(smsCredit),
        smsSettingsJson: smsSettingsJson.trim() || null,
      });
      setSmsTenant(null);
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handlePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!planTenant) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.put(`/tenants/${planTenant.id}/plan`, {
        planName: planName.trim(),
        maxStudents: Number(maxStudents),
        maxTeachers: Number(maxTeachers),
        monthlySmsQuota: Number(monthlySmsQuota),
        subscriptionEndsAt: subscriptionEndsAt ? new Date(`${subscriptionEndsAt}T23:59:59Z`).toISOString() : null,
      });
      setPlanTenant(null);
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
        title="Kurumlar"
        subtitle="Platformdaki tüm dil kurslarını ve SMS kredilerini yönetin"
        actions={
          <Button
            onClick={() => {
              setFormError(null);
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Yeni Kurum
          </Button>
        }
      />

      {error && <Alert className="mb-4">{error}</Alert>}

      {loading ? (
        <Spinner />
      ) : tenants.length === 0 ? (
        <EmptyState
          title="Henüz kurum yok"
          description="İlk dil kursunu oluşturarak başlayın."
          icon={<Building2 className="h-8 w-8" />}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Kurum</th>
                  <th className="px-4 py-3">Durum / Paket</th>
                  <th className="px-4 py-3">Öğrenci / Öğretmen</th>
                  <th className="px-4 py-3">Aylık SMS</th>
                  <th className="px-4 py-3">Abonelik Bitiş</th>
                  <th className="px-4 py-3 text-right">İşlemler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tenants.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{t.name}</p>
                      <p className="font-mono text-xs text-slate-500">{t.slug}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={t.isActive ? 'emerald' : 'rose'}>
                          {t.isActive ? 'Aktif' : 'Pasif'}
                        </Badge>
                        <Badge tone="indigo">{t.planName || 'Standart'}</Badge>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <p>
                        Öğrenci: <span className="font-semibold">{t.studentCount}</span> / {t.maxStudents}
                      </p>
                      <p className="text-slate-500">
                        Öğretmen: <span className="font-semibold text-slate-700">{t.teacherCount}</span> / {t.maxTeachers}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <p>
                        <span className="font-semibold">{t.usedSmsThisMonth}</span> / {t.monthlySmsQuota}
                      </p>
                      <p className="text-slate-400">Kredi: {t.smsCredit}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      <p>{formatDate(t.subscriptionEndsAtUtc)}</p>
                      <p className="text-[11px] text-slate-400">Kayıt: {formatDate(t.createdAtUtc)}</p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setFormError(null);
                            setPlanTenant(t);
                            setPlanName(t.planName || 'Starter');
                            setMaxStudents(t.maxStudents);
                            setMaxTeachers(t.maxTeachers);
                            setMonthlySmsQuota(t.monthlySmsQuota);
                            setSubscriptionEndsAt(
                              t.subscriptionEndsAtUtc ? t.subscriptionEndsAtUtc.slice(0, 10) : '',
                            );
                          }}
                        >
                          <Package className="h-3.5 w-3.5" /> Paket / Kota
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setFormError(null);
                            setEditTenant(t);
                            setEditName(t.name);
                            setEditActive(t.isActive);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" /> Düzenle
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setFormError(null);
                            setSmsTenant(t);
                            setSmsCredit(t.smsCredit);
                            setSmsSettingsJson(t.smsSettingsJson ?? '');
                          }}
                        >
                          <MessageSquareText className="h-3.5 w-3.5" /> SMS
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Yeni Kurum Oluştur">
        <form onSubmit={handleCreate} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          <div>
            <label className={labelClass}>Kurum Adı</label>
            <input className={inputClass} required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Slug</label>
              <input className={inputClass} required placeholder="ornek-kurs" value={slug} onChange={(e) => setSlug(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Başlangıç SMS Kredisi</label>
              <input type="number" min={0} className={inputClass} value={initialSmsCredit} onChange={(e) => setInitialSmsCredit(Number(e.target.value))} />
            </div>
          </div>
          <div className="border-t border-slate-100 pt-3">
            <p className="mb-2 text-xs font-semibold text-slate-600">İlk Kurum Müdürü (İsteğe bağlı)</p>
            <div className="space-y-2.5">
              <input className={inputClass} placeholder="Ad Soyad" value={directorFullName} onChange={(e) => setDirectorFullName(e.target.value)} />
              <input type="email" className={inputClass} placeholder="E-posta" value={directorEmail} onChange={(e) => setDirectorEmail(e.target.value)} />
              <input type="password" className={inputClass} placeholder="Şifre" value={directorPassword} onChange={(e) => setDirectorPassword(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>İptal</Button>
            <Button type="submit" loading={saving}>Oluştur</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editTenant)} onClose={() => setEditTenant(null)} title="Kurumu Düzenle">
        <form onSubmit={handleEdit} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          <div>
            <label className={labelClass}>Kurum Adı</label>
            <input className={inputClass} required value={editName} onChange={(e) => setEditName(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={editActive} onChange={(e) => setEditActive(e.target.checked)} />
            Aktif
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditTenant(null)}>İptal</Button>
            <Button type="submit" loading={saving}>Kaydet</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(smsTenant)} onClose={() => setSmsTenant(null)} title={`SMS Ayarları — ${smsTenant?.name ?? ''}`}>
        <form onSubmit={handleSms} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          <div>
            <label className={labelClass}>SMS Kredisi</label>
            <input type="number" min={0} className={inputClass} required value={smsCredit} onChange={(e) => setSmsCredit(Number(e.target.value))} />
          </div>
          <div>
            <label className={labelClass}>SMS Sağlayıcı JSON Ayarları</label>
            <textarea
              rows={5}
              className={`${inputClass} font-mono text-xs`}
              placeholder='{"provider":"netgsm","user":"..."}'
              value={smsSettingsJson}
              onChange={(e) => setSmsSettingsJson(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setSmsTenant(null)}>İptal</Button>
            <Button type="submit" loading={saving}>Güncelle</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(planTenant)} onClose={() => setPlanTenant(null)} title={`Paket & Kota — ${planTenant?.name ?? ''}`}>
        <form onSubmit={handlePlan} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          <div>
            <label className={labelClass}>Paket Adı</label>
            <input
              className={inputClass}
              required
              placeholder="Starter / Pro / Enterprise"
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Maks. Öğrenci</label>
              <input
                type="number"
                min={0}
                className={inputClass}
                required
                value={maxStudents}
                onChange={(e) => setMaxStudents(Number(e.target.value))}
              />
            </div>
            <div>
              <label className={labelClass}>Maks. Öğretmen</label>
              <input
                type="number"
                min={0}
                className={inputClass}
                required
                value={maxTeachers}
                onChange={(e) => setMaxTeachers(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Aylık SMS Kotası</label>
              <input
                type="number"
                min={0}
                className={inputClass}
                required
                value={monthlySmsQuota}
                onChange={(e) => setMonthlySmsQuota(Number(e.target.value))}
              />
            </div>
            <div>
              <label className={labelClass}>Abonelik Bitiş Tarihi</label>
              <input
                type="date"
                className={inputClass}
                value={subscriptionEndsAt}
                onChange={(e) => setSubscriptionEndsAt(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setPlanTenant(null)}>İptal</Button>
            <Button type="submit" loading={saving}>Kaydet</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
