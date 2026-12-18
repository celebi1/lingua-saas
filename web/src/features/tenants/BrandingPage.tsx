import { useEffect, useRef, useState } from 'react';
import { Check, Palette, Upload } from 'lucide-react';
import { api, getErrorMessage, mediaUrl } from '../../api/client';
import type { BrandingDto, UserDto } from '../../api/types';
import {
  DEFAULT_BRAND_COLOR,
  darkenHex,
  normalizeHex,
  useBrandingStore,
} from '../../store/brandingStore';
import {
  Alert,
  Badge,
  Button,
  Card,
  PageHeader,
  Spinner,
  formatDate,
  inputClass,
  labelClass,
} from '../../components/Ui';

const PRESET_COLORS = [
  '#4F46E5',
  '#2563EB',
  '#0891B2',
  '#059669',
  '#16A34A',
  '#D97706',
  '#EA580C',
  '#E11D48',
  '#9333EA',
  '#334155',
];

function QuotaBar({ label, used, max }: { label: string; used: number | null; max: number }) {
  const safeMax = Math.max(0, max);
  const pct = used !== null && safeMax > 0 ? Math.min(100, Math.round((used / safeMax) * 100)) : 0;
  const isNear = pct >= 85;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className={isNear ? 'font-semibold text-rose-600' : 'text-slate-600'}>
          {used !== null ? `${used} / ${safeMax}` : `Limit: ${safeMax}`}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all ${isNear ? 'bg-rose-500' : 'bg-indigo-600'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function BrandingPage({ embedded = false }: { embedded?: boolean }) {
  const { branding, fetchBranding, setBranding } = useBrandingStore();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [logoUrl, setLogoUrl] = useState('');
  const [primaryColorHex, setPrimaryColorHex] = useState(DEFAULT_BRAND_COLOR);
  const [weeklyDigestEnabled, setWeeklyDigestEnabled] = useState(false);
  const [studentCount, setStudentCount] = useState<number | null>(null);
  const [teacherCount, setTeacherCount] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchBranding(),
      api.get<UserDto[]>('/users').catch(() => null),
    ]).then(([b, usersRes]) => {
      if (!active) return;
      if (b) {
        setLogoUrl(b.logoUrl ?? '');
        setPrimaryColorHex(normalizeHex(b.primaryColorHex));
        setWeeklyDigestEnabled(Boolean(b.weeklyDigestEnabled));
      }
      if (usersRes?.data) {
        setStudentCount(usersRes.data.filter((u) => u.role === 'Student').length);
        setTeacherCount(usersRes.data.filter((u) => u.role === 'Teacher').length);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fetchBranding]);

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setSuccess(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await api.post<BrandingDto>('/tenants/current/logo', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setBranding(res.data);
      setLogoUrl(res.data.logoUrl ?? '');
      setSuccess('Logo başarıyla yüklendi.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    const normalized = normalizeHex(primaryColorHex);
    try {
      const res = await api.put<BrandingDto>('/tenants/current/branding', {
        logoUrl: logoUrl.trim() || null,
        primaryColorHex: normalized,
        weeklyDigestEnabled,
      });
      setBranding(res.data);
      setLogoUrl(res.data.logoUrl ?? '');
      setPrimaryColorHex(normalizeHex(res.data.primaryColorHex));
      setWeeklyDigestEnabled(Boolean(res.data.weeklyDigestEnabled));
      setSuccess('Marka ayarları kaydedildi.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Spinner />;

  const previewColor = normalizeHex(primaryColorHex);
  const previewHover = darkenHex(previewColor, 0.12);
  const previewName = branding?.name || 'Kurumunuz';

  return (
    <div>
      {!embedded && (
        <PageHeader
          title="Marka & Logo"
          subtitle="Kurum logonuzu, ana tema renginizi özelleştirin ve paket kullanımınızı görüntüleyin"
        />
      )}

      {error && <Alert className="mb-4">{error}</Alert>}
      {success && <Alert tone="emerald" className="mb-4">{success}</Alert>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-900">
            <Palette className="h-4 w-4 text-indigo-600" /> Görünüm Ayarları
          </h2>

          <form onSubmit={handleSave} className="space-y-5">
            <div>
              <label className={labelClass}>Kurum Logosu</label>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {logoUrl.trim() ? (
                    <img
                      src={mediaUrl(logoUrl.trim())}
                      alt={previewName}
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <span className="text-lg font-bold text-slate-400">
                      {previewName.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={uploading}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="h-3.5 w-3.5" /> Logo Yükle
                    </Button>
                    {logoUrl && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setLogoUrl('')}
                      >
                        Kaldır
                      </Button>
                    )}
                  </div>
                  <input
                    className={inputClass}
                    placeholder="veya logo URL yapıştırın (https://...)"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div>
              <label className={labelClass}>Ana Tema Rengi</label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={previewColor}
                  onChange={(e) => setPrimaryColorHex(e.target.value.toUpperCase())}
                  className="h-10 w-14 cursor-pointer rounded-lg border border-slate-200 bg-white p-1"
                />
                <input
                  className={`${inputClass} max-w-40 font-mono uppercase`}
                  value={primaryColorHex}
                  onChange={(e) => setPrimaryColorHex(e.target.value)}
                  placeholder="#4F46E5"
                />
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {PRESET_COLORS.map((hex) => {
                  const selected = previewColor === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setPrimaryColorHex(hex)}
                      title={hex}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 shadow-xs transition-transform hover:scale-105"
                      style={{ backgroundColor: hex }}
                    >
                      {selected && <Check className="h-4 w-4 text-white" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <label className="flex cursor-pointer items-start justify-between gap-3">
                <div>
                  <span className="block text-sm font-semibold text-slate-900">
                    Haftalık Veli Özeti
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    Pazar akşamı (19:00 TR) otomatik haftalık veli özeti gönder
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={weeklyDigestEnabled}
                  onChange={(e) => setWeeklyDigestEnabled(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
              </label>
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-4">
              <Button type="submit" loading={saving}>
                Değişiklikleri Kaydet
              </Button>
            </div>
          </form>
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-3 text-base font-semibold text-slate-900">Canlı Önizleme</h2>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2.5 border-b border-slate-200 bg-white px-4 py-3">
                {logoUrl.trim() ? (
                  <img
                    src={mediaUrl(logoUrl.trim())}
                    alt={previewName}
                    className="h-8 w-8 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
                  />
                ) : (
                  <div
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold text-white"
                    style={{ backgroundColor: previewColor }}
                  >
                    {previewName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900">{previewName}</p>
                  <p className="truncate text-[10px] text-slate-500">
                    {branding?.planName ? `${branding.planName} Plan` : 'Kurum Paneli'}
                  </p>
                </div>
              </div>
              <div className="space-y-3 p-4">
                <div
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                  style={{ backgroundColor: `${previewColor}14`, color: previewHover }}
                >
                  Aktif Menü Öğesi
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex rounded-lg px-3 py-1.5 text-xs font-medium text-white shadow-xs"
                    style={{ backgroundColor: previewColor }}
                  >
                    Birincil Buton
                  </span>
                  <span
                    className="inline-flex rounded-lg px-3 py-1.5 text-xs font-medium text-white"
                    style={{ backgroundColor: previewHover }}
                  >
                    Hover
                  </span>
                </div>
                <p className="text-xs font-medium" style={{ color: previewColor }}>
                  Vurgulu bağlantı metni
                </p>
              </div>
            </div>
          </Card>

          {branding && (
            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Paket & Kota</h2>
                <Badge tone="indigo">{branding.planName || 'Standart'}</Badge>
              </div>
              <div className="space-y-3.5">
                <QuotaBar label="Öğrenci Kotası" used={studentCount} max={branding.maxStudents} />
                <QuotaBar label="Öğretmen Kotası" used={teacherCount} max={branding.maxTeachers} />
                <QuotaBar
                  label="Aylık SMS Kullanımı"
                  used={branding.usedSmsThisMonth}
                  max={branding.monthlySmsQuota}
                />
              </div>
              <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                Abonelik Bitiş:{' '}
                <span className="font-medium text-slate-800">
                  {formatDate(branding.subscriptionEndsAtUtc)}
                </span>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
