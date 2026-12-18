import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Globe2,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { api, getErrorMessage } from '../../api/client';
import {
  TARGET_LANGS,
  type NotificationSettingsDto,
  type SmsLogDto,
  type SmsLogStatus,
  type TargetLang,
  type TenantLanguageDto,
  type TenantLevelDto,
  type TenantSmsProvider,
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
  formatDateTime,
  inputClass,
  labelClass,
} from '../../components/Ui';
import { BrandingPage } from '../tenants/BrandingPage';
import { formatTrPhone, normalizeTrPhoneOrEmpty } from '../../components/phoneMask';

type SettingsTab = 'languages' | 'notifications' | 'general';
type TemplateKey = 'absence' | 'payment' | 'exam';

const TEMPLATE_HINTS = ['{OgrenciAdi}', '{Tarih}', '{Sinif}', '{Tutar}', '{Puan}'];

const TR_CHAR_MAP: Record<string, string> = {
  ç: 'c',
  Ç: 'C',
  ğ: 'g',
  Ğ: 'G',
  ı: 'i',
  İ: 'I',
  ö: 'o',
  Ö: 'O',
  ş: 's',
  Ş: 'S',
  ü: 'u',
  Ü: 'U',
};

function stripTurkish(text: string): string {
  return text.replace(/[çÇğĞıİöÖşŞüÜ]/g, (ch) => TR_CHAR_MAP[ch] ?? ch);
}

function getSmsMetrics(text: string, stripTurkishChars: boolean) {
  const effectiveText = stripTurkishChars ? stripTurkish(text) : text;
  const length = effectiveText.length;
  const hasUnicode = /[^\x00-\x7F]/.test(effectiveText);
  const segments =
    length === 0
      ? 0
      : hasUnicode
        ? length <= 70
          ? 1
          : Math.ceil(length / 67)
        : length <= 160
          ? 1
          : Math.ceil(length / 153);
  const singleLimit = hasUnicode ? 70 : 155;
  return { length, hasUnicode, segments, singleLimit };
}

function SmsCounter({
  text,
  stripTurkishChars,
}: {
  text: string;
  stripTurkishChars: boolean;
}) {
  const { length, hasUnicode, segments, singleLimit } = getSmsMetrics(text, stripTurkishChars);
  const isUnicodeWarning = hasUnicode;
  return (
    <p
      className={`mt-1 text-[11px] ${
        isUnicodeWarning ? 'font-medium text-amber-700' : 'text-slate-500'
      }`}
    >
      {length} / {singleLimit} karakter · {segments} SMS
      {hasUnicode && !stripTurkishChars && ' — UCS-2 (Türkçe karakter)'}
      {hasUnicode && stripTurkishChars && ' — UCS-2 (özel karakter)'}
    </p>
  );
}

const SMS_STATUS_META: Record<
  SmsLogStatus,
  { label: string; tone: 'emerald' | 'rose' | 'amber' }
> = {
  Sent: { label: 'Gönderildi', tone: 'emerald' },
  Failed: { label: 'Başarısız', tone: 'rose' },
  SkippedOptOut: { label: 'İzin Yok (Opt-Out)', tone: 'amber' },
};

function ToggleSwitch({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-indigo-600' : 'bg-slate-200'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

function LanguagesAndLevelsTab() {
  const [languages, setLanguages] = useState<TenantLanguageDto[]>([]);
  const [selectedLangId, setSelectedLangId] = useState<string | null>(null);
  const [levels, setLevels] = useState<TenantLevelDto[]>([]);
  const [loadingLangs, setLoadingLangs] = useState(true);
  const [loadingLevels, setLoadingLevels] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Language modal
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [editingLang, setEditingLang] = useState<TenantLanguageDto | null>(null);
  const [langCode, setLangCode] = useState<TargetLang>('EN');
  const [langName, setLangName] = useState('İngilizce');
  const [langSortOrder, setLangSortOrder] = useState(1);
  const [langIsActive, setLangIsActive] = useState(true);
  const [savingLang, setSavingLang] = useState(false);
  const [langFormError, setLangFormError] = useState<string | null>(null);

  // Level modal
  const [levelModalOpen, setLevelModalOpen] = useState(false);
  const [editingLevel, setEditingLevel] = useState<TenantLevelDto | null>(null);
  const [levelCode, setLevelCode] = useState('');
  const [levelName, setLevelName] = useState('');
  const [levelSortOrder, setLevelSortOrder] = useState(1);
  const [levelIsActive, setLevelIsActive] = useState(true);
  const [savingLevel, setSavingLevel] = useState(false);
  const [levelFormError, setLevelFormError] = useState<string | null>(null);

  async function loadLanguages(preserveSelection = true) {
    setLoadingLangs(true);
    setError(null);
    try {
      const res = await api.get<TenantLanguageDto[]>('/settings/languages?activeOnly=false');
      const sorted = [...res.data].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'tr'),
      );
      setLanguages(sorted);
      setSelectedLangId((prev) => {
        if (preserveSelection && prev && sorted.some((l) => l.id === prev)) return prev;
        return sorted[0]?.id ?? null;
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoadingLangs(false);
    }
  }

  async function loadLevels(langId: string) {
    setLoadingLevels(true);
    setError(null);
    try {
      const res = await api.get<TenantLevelDto[]>(
        `/settings/languages/${langId}/levels?activeOnly=false`,
      );
      const sorted = [...res.data].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'tr'),
      );
      setLevels(sorted);
    } catch (err) {
      setError(getErrorMessage(err));
      setLevels([]);
    } finally {
      setLoadingLevels(false);
    }
  }

  useEffect(() => {
    void loadLanguages(false);
  }, []);

  useEffect(() => {
    if (!selectedLangId) {
      setLevels([]);
      return;
    }
    void loadLevels(selectedLangId);
  }, [selectedLangId]);

  const selectedLang = languages.find((l) => l.id === selectedLangId) ?? null;

  function openCreateLang() {
    setEditingLang(null);
    const usedCodes = new Set(languages.map((l) => l.code));
    const nextPreset = TARGET_LANGS.find((t) => !usedCodes.has(t.code)) ?? TARGET_LANGS[0];
    setLangCode(nextPreset.code);
    setLangName(nextPreset.label);
    setLangSortOrder(languages.length + 1);
    setLangIsActive(true);
    setLangFormError(null);
    setLangModalOpen(true);
  }

  function openEditLang(lang: TenantLanguageDto) {
    setEditingLang(lang);
    setLangCode(lang.code);
    setLangName(lang.name);
    setLangSortOrder(lang.sortOrder);
    setLangIsActive(lang.isActive);
    setLangFormError(null);
    setLangModalOpen(true);
  }

  function handleLangCodeChange(nextCode: TargetLang) {
    setLangCode(nextCode);
    if (!editingLang) {
      const preset = TARGET_LANGS.find((t) => t.code === nextCode);
      if (preset) setLangName(preset.label);
    }
  }

  async function handleSaveLang(e: React.FormEvent) {
    e.preventDefault();
    setSavingLang(true);
    setLangFormError(null);
    const payload = {
      code: langCode,
      name: langName.trim(),
      isActive: langIsActive,
      sortOrder: Number(langSortOrder) || 0,
    };
    try {
      if (editingLang) {
        await api.put(`/settings/languages/${editingLang.id}`, payload);
      } else {
        const res = await api.post<TenantLanguageDto>('/settings/languages', payload);
        if (res.data?.id) setSelectedLangId(res.data.id);
      }
      setLangModalOpen(false);
      await loadLanguages(true);
    } catch (err) {
      setLangFormError(getErrorMessage(err));
    } finally {
      setSavingLang(false);
    }
  }

  async function handleToggleLang(lang: TenantLanguageDto, next: boolean) {
    setError(null);
    try {
      await api.put(`/settings/languages/${lang.id}`, {
        code: lang.code,
        name: lang.name,
        isActive: next,
        sortOrder: lang.sortOrder,
      });
      setLanguages((prev) =>
        prev.map((l) => (l.id === lang.id ? { ...l, isActive: next } : l)),
      );
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDeleteLang(lang: TenantLanguageDto) {
    if (!window.confirm(`"${lang.name}" dilini ve bağlı seviyelerini silmek istediğinize emin misiniz?`)) {
      return;
    }
    setError(null);
    try {
      await api.delete(`/settings/languages/${lang.id}`);
      await loadLanguages(true);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function openCreateLevel() {
    if (!selectedLang) return;
    setEditingLevel(null);
    setLevelCode('');
    setLevelName('');
    setLevelSortOrder(levels.length + 1);
    setLevelIsActive(true);
    setLevelFormError(null);
    setLevelModalOpen(true);
  }

  function openEditLevel(lv: TenantLevelDto) {
    setEditingLevel(lv);
    setLevelCode(lv.code);
    setLevelName(lv.name);
    setLevelSortOrder(lv.sortOrder);
    setLevelIsActive(lv.isActive);
    setLevelFormError(null);
    setLevelModalOpen(true);
  }

  async function handleSaveLevel(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLang) return;
    setSavingLevel(true);
    setLevelFormError(null);
    const payload = {
      code: levelCode.trim(),
      name: levelName.trim(),
      sortOrder: Number(levelSortOrder) || 0,
      isActive: levelIsActive,
    };
    try {
      if (editingLevel) {
        await api.put(`/settings/languages/${selectedLang.id}/levels/${editingLevel.id}`, payload);
      } else {
        await api.post(`/settings/languages/${selectedLang.id}/levels`, payload);
      }
      setLevelModalOpen(false);
      await Promise.all([loadLevels(selectedLang.id), loadLanguages(true)]);
    } catch (err) {
      setLevelFormError(getErrorMessage(err));
    } finally {
      setSavingLevel(false);
    }
  }

  async function handleToggleLevel(lv: TenantLevelDto, next: boolean) {
    if (!selectedLang) return;
    setError(null);
    try {
      await api.put(`/settings/languages/${selectedLang.id}/levels/${lv.id}`, {
        code: lv.code,
        name: lv.name,
        sortOrder: lv.sortOrder,
        isActive: next,
      });
      setLevels((prev) =>
        prev.map((x) => (x.id === lv.id ? { ...x, isActive: next } : x)),
      );
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDeleteLevel(lv: TenantLevelDto) {
    if (!selectedLang) return;
    if (!window.confirm(`"${lv.name}" (${lv.code}) seviyesini silmek istediğinize emin misiniz?`)) {
      return;
    }
    setError(null);
    try {
      await api.delete(`/settings/languages/${selectedLang.id}/levels/${lv.id}`);
      await Promise.all([loadLevels(selectedLang.id), loadLanguages(true)]);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      {error && <Alert>{error}</Alert>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Pane: Languages */}
        <Card className="overflow-hidden lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Diller</h2>
              <p className="text-xs text-slate-500">Sınıflarda kullanılacak aktif diller</p>
            </div>
            <Button size="sm" onClick={openCreateLang}>
              <Plus className="h-3.5 w-3.5" /> Dil Ekle
            </Button>
          </div>

          {loadingLangs ? (
            <Spinner />
          ) : languages.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="Henüz dil eklenmedi"
                description="Kurumunuzda eğitim verdiğiniz dilleri ekleyin."
                icon={<Globe2 className="h-7 w-7" />}
                action={
                  <Button size="sm" onClick={openCreateLang}>
                    <Plus className="h-3.5 w-3.5" /> Dil Ekle
                  </Button>
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {languages.map((lang) => {
                const isSelected = lang.id === selectedLangId;
                return (
                  <li
                    key={lang.id}
                    onClick={() => setSelectedLangId(lang.id)}
                    className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors ${
                      isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900">
                          {lang.name}
                        </span>
                        <Badge tone="indigo">{lang.code}</Badge>
                        <Badge tone={lang.isActive ? 'emerald' : 'slate'}>
                          {lang.isActive ? 'Aktif' : 'Pasif'}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {lang.levelCount} seviye · Sıra: {lang.sortOrder}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <ToggleSwitch
                        checked={lang.isActive}
                        onChange={(next) => void handleToggleLang(lang, next)}
                        ariaLabel={`${lang.name} aktif/pasif`}
                      />
                      <button
                        type="button"
                        title="Düzenle"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditLang(lang);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Sil"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteLang(lang);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Right Pane: Levels */}
        <Card className="overflow-hidden lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {selectedLang ? `${selectedLang.name} Seviyeleri` : 'Seviyeler'}
              </h2>
              <p className="text-xs text-slate-500">
                {selectedLang
                  ? 'CEFR veya özel program seviyeleri (örn. A1, YDS, IELTS, Kids)'
                  : 'Seviyeleri görüntülemek için soldan bir dil seçin'}
              </p>
            </div>
            <Button size="sm" disabled={!selectedLang} onClick={openCreateLevel}>
              <Plus className="h-3.5 w-3.5" /> Seviye Ekle
            </Button>
          </div>

          {!selectedLang ? (
            <div className="p-4">
              <EmptyState
                title="Dil seçilmedi"
                description="Soldaki listeden bir dil seçerek seviyelerini yönetebilirsiniz."
              />
            </div>
          ) : loadingLevels ? (
            <Spinner />
          ) : levels.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="Bu dil için seviye yok"
                description="A1, A2, YDS, IELTS veya Kids gibi seviyeler ekleyebilirsiniz."
                action={
                  <Button size="sm" onClick={openCreateLevel}>
                    <Plus className="h-3.5 w-3.5" /> Seviye Ekle
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Kod</th>
                    <th className="px-4 py-2.5">Seviye Adı</th>
                    <th className="px-4 py-2.5">Sıra</th>
                    <th className="px-4 py-2.5">Durum</th>
                    <th className="px-4 py-2.5 text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {levels.map((lv) => (
                    <tr key={lv.id}>
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-800">
                        {lv.code}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{lv.name}</td>
                      <td className="px-4 py-2.5 text-slate-500">{lv.sortOrder}</td>
                      <td className="px-4 py-2.5">
                        <Badge tone={lv.isActive ? 'emerald' : 'slate'}>
                          {lv.isActive ? 'Aktif' : 'Pasif'}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <ToggleSwitch
                            checked={lv.isActive}
                            onChange={(next) => void handleToggleLevel(lv, next)}
                            ariaLabel={`${lv.name} aktif/pasif`}
                          />
                          <button
                            type="button"
                            title="Düzenle"
                            onClick={() => openEditLevel(lv)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Sil"
                            onClick={() => void handleDeleteLevel(lv)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Language Modal */}
      <Modal
        open={langModalOpen}
        onClose={() => setLangModalOpen(false)}
        title={editingLang ? 'Dili Düzenle' : 'Yeni Dil Ekle'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveLang} className="space-y-3.5">
          {langFormError && <Alert>{langFormError}</Alert>}
          <div>
            <label className={labelClass}>Dil Kodu</label>
            <select
              className={inputClass}
              value={langCode}
              onChange={(e) => handleLangCodeChange(e.target.value as TargetLang)}
            >
              {TARGET_LANGS.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.code} — {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Görünen Ad</label>
            <input
              className={inputClass}
              required
              placeholder="İngilizce"
              value={langName}
              onChange={(e) => setLangName(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Sıra No</label>
            <input
              type="number"
              className={inputClass}
              value={langSortOrder}
              onChange={(e) => setLangSortOrder(Number(e.target.value))}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={langIsActive}
              onChange={(e) => setLangIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Aktif (sınıf oluştururken listelensin)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setLangModalOpen(false)}>
              İptal
            </Button>
            <Button type="submit" loading={savingLang}>
              {editingLang ? 'Kaydet' : 'Ekle'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Level Modal */}
      <Modal
        open={levelModalOpen}
        onClose={() => setLevelModalOpen(false)}
        title={editingLevel ? 'Seviyeyi Düzenle' : `Yeni Seviye Ekle — ${selectedLang?.name ?? ''}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveLevel} className="space-y-3.5">
          {levelFormError && <Alert>{levelFormError}</Alert>}
          <div>
            <label className={labelClass}>Seviye Kodu</label>
            <input
              className={inputClass}
              required
              placeholder="YDS, IELTS, Kids, A1..."
              value={levelCode}
              onChange={(e) => setLevelCode(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Seviye Adı</label>
            <input
              className={inputClass}
              required
              placeholder="YDS Hazırlık"
              value={levelName}
              onChange={(e) => setLevelName(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Sıra No</label>
            <input
              type="number"
              className={inputClass}
              value={levelSortOrder}
              onChange={(e) => setLevelSortOrder(Number(e.target.value))}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={levelIsActive}
              onChange={(e) => setLevelIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Aktif
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setLevelModalOpen(false)}>
              İptal
            </Button>
            <Button type="submit" loading={savingLevel}>
              {editingLevel ? 'Kaydet' : 'Ekle'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function SmsAndNotificationsTab() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [smsProvider, setSmsProvider] = useState<TenantSmsProvider>('Mock');
  const [smsEnabled, setSmsEnabled] = useState(false);
  const [smsUsername, setSmsUsername] = useState('');
  const [smsPassword, setSmsPassword] = useState('');
  const [smsPasswordMasked, setSmsPasswordMasked] = useState<string | null>(null);
  const [hasPassword, setHasPassword] = useState(false);
  const [smsSenderHeader, setSmsSenderHeader] = useState('');

  const [quietHoursStart, setQuietHoursStart] = useState('09:00');
  const [quietHoursEnd, setQuietHoursEnd] = useState('21:00');
  const [paymentReminderDaysBefore, setPaymentReminderDaysBefore] = useState(3);
  const [stripTurkishChars, setStripTurkishChars] = useState(false);

  const [autoSmsOnAbsence, setAutoSmsOnAbsence] = useState(false);
  const [autoSmsOnPaymentDue, setAutoSmsOnPaymentDue] = useState(false);
  const [autoSmsOnExamResult, setAutoSmsOnExamResult] = useState(false);
  const [autoSmsOnMakeupLesson, setAutoSmsOnMakeupLesson] = useState(false);

  const [templateAbsence, setTemplateAbsence] = useState('');
  const [templatePayment, setTemplatePayment] = useState('');
  const [templateExam, setTemplateExam] = useState('');

  const lastFocusedTemplate = useRef<TemplateKey>('absence');
  const absenceRef = useRef<HTMLTextAreaElement | null>(null);
  const paymentRef = useRef<HTMLTextAreaElement | null>(null);
  const examRef = useRef<HTMLTextAreaElement | null>(null);

  // Test SMS
  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<{
    tone: 'emerald' | 'rose' | 'amber';
    text: string;
  } | null>(null);

  // SMS Logs
  const [logs, setLogs] = useState<SmsLogDto[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logStatusFilter, setLogStatusFilter] = useState<'ALL' | SmsLogStatus>('ALL');
  const [logSearch, setLogSearch] = useState('');

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((log) => {
      if (logStatusFilter !== 'ALL' && log.status !== logStatusFilter) return false;
      if (!q) return true;
      return (
        log.eventType.toLowerCase().includes(q) ||
        log.phoneNumber.toLowerCase().includes(q) ||
        (log.userName ?? '').toLowerCase().includes(q) ||
        log.messageBody.toLowerCase().includes(q)
      );
    });
  }, [logs, logStatusFilter, logSearch]);

  function insertTemplateVariable(variable: string) {
    const key = lastFocusedTemplate.current;
    const map: Record<
      TemplateKey,
      {
        value: string;
        set: (v: string) => void;
        ref: React.RefObject<HTMLTextAreaElement | null>;
      }
    > = {
      absence: { value: templateAbsence, set: setTemplateAbsence, ref: absenceRef },
      payment: { value: templatePayment, set: setTemplatePayment, ref: paymentRef },
      exam: { value: templateExam, set: setTemplateExam, ref: examRef },
    };
    const target = map[key];
    const el = target.ref.current;
    if (el && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = target.value.slice(0, start) + variable + target.value.slice(end);
      target.set(next);
      window.requestAnimationFrame(() => {
        el.focus();
        const caret = start + variable.length;
        el.setSelectionRange(caret, caret);
      });
    } else {
      const sep = target.value && !target.value.endsWith(' ') ? ' ' : '';
      target.set(target.value + sep + variable);
    }
  }

  async function loadLogs() {
    setLoadingLogs(true);
    try {
      const res = await api.get<SmsLogDto[]>('/settings/notifications/sms-logs?limit=100');
      setLogs(res.data);
    } catch {
      setLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  }

  function applySettings(d: NotificationSettingsDto) {
    setSmsProvider(d.smsProvider);
    setSmsEnabled(d.smsEnabled);
    setSmsUsername(d.smsUsername ?? '');
    setSmsPassword('');
    setSmsPasswordMasked(d.smsPasswordMasked ?? null);
    setHasPassword(d.hasPassword);
    setSmsSenderHeader(d.smsSenderHeader ?? '');
    setQuietHoursStart(d.quietHoursStart || '09:00');
    setQuietHoursEnd(d.quietHoursEnd || '21:00');
    setPaymentReminderDaysBefore(d.paymentReminderDaysBefore ?? 3);
    setStripTurkishChars(Boolean(d.stripTurkishChars));
    setAutoSmsOnAbsence(d.autoSmsOnAbsence);
    setAutoSmsOnPaymentDue(d.autoSmsOnPaymentDue);
    setAutoSmsOnExamResult(d.autoSmsOnExamResult);
    setAutoSmsOnMakeupLesson(d.autoSmsOnMakeupLesson);
    setTemplateAbsence(d.templateAbsence ?? '');
    setTemplatePayment(d.templatePayment ?? '');
    setTemplateExam(d.templateExam ?? '');
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<NotificationSettingsDto>('/settings/notifications'),
      api.get<SmsLogDto[]>('/settings/notifications/sms-logs?limit=100').catch(() => ({
        data: [] as SmsLogDto[],
      })),
    ])
      .then(([sRes, lRes]) => {
        if (!active) return;
        applySettings(sRes.data);
        setLogs(lRes.data);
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

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const trimmedPwd = smsPassword.trim();
      const shouldSendPassword = Boolean(trimmedPwd && trimmedPwd !== (smsPasswordMasked ?? ''));
      const payload = {
        smsProvider,
        smsUsername: smsUsername.trim() || null,
        ...(shouldSendPassword ? { smsPassword: trimmedPwd } : {}),
        smsSenderHeader: smsSenderHeader.trim() || null,
        smsEnabled,
        autoSmsOnAbsence,
        autoSmsOnPaymentDue,
        autoSmsOnExamResult,
        autoSmsOnMakeupLesson,
        templateAbsence,
        templatePayment,
        templateExam,
        quietHoursStart: quietHoursStart || '09:00',
        quietHoursEnd: quietHoursEnd || '21:00',
        paymentReminderDaysBefore: Math.max(0, Number(paymentReminderDaysBefore) || 0),
        stripTurkishChars,
      };
      const res = await api.put<NotificationSettingsDto>('/settings/notifications', payload);
      applySettings(res.data);
      setSuccess('SMS ve bildirim ayarları kaydedildi.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleSendTest(e: React.FormEvent) {
    e.preventDefault();
    if (!testPhone.trim()) return;
    setSendingTest(true);
    setTestResult(null);
    try {
      const res = await api.post<SmsLogDto>('/settings/notifications/test-sms', {
        phoneNumber: normalizeTrPhoneOrEmpty(testPhone) ?? testPhone.trim(),
        message: testMessage.trim() || undefined,
      });
      const log = res.data;
      const meta = SMS_STATUS_META[log.status] ?? { label: log.status, tone: 'amber' as const };
      setTestResult({
        tone: meta.tone,
        text: `${meta.label}${log.providerResponse ? ` — ${log.providerResponse}` : ''}`,
      });
      await loadLogs();
    } catch (err) {
      setTestResult({ tone: 'rose', text: getErrorMessage(err, 'Test SMS gönderilemedi.') });
    } finally {
      setSendingTest(false);
    }
  }

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6">
      {error && <Alert>{error}</Alert>}
      {success && <Alert tone="emerald">{success}</Alert>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Settings Form */}
        <Card className="p-5 lg:col-span-2">
          <form onSubmit={handleSave} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">SMS Sağlayıcı & Durum</h2>
                <p className="text-xs text-slate-500">
                  Otomatik bilgilendirme SMS&apos;leri için sağlayıcı bilgilerinizi girin
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-medium text-slate-700">
                  {smsEnabled ? 'SMS Aktif' : 'SMS Kapalı'}
                </span>
                <ToggleSwitch
                  checked={smsEnabled}
                  onChange={setSmsEnabled}
                  ariaLabel="SMS gönderimini etkinleştir"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Sağlayıcı</label>
                <select
                  className={inputClass}
                  value={smsProvider}
                  onChange={(e) => setSmsProvider(e.target.value as TenantSmsProvider)}
                >
                  <option value="Mock">Mock (Test / Log)</option>
                  <option value="Netgsm">Netgsm</option>
                  <option value="IletiMerkezi">İleti Merkezi</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>Gönderici Başlığı (Header)</label>
                <input
                  className={inputClass}
                  placeholder="KURUMADI"
                  value={smsSenderHeader}
                  onChange={(e) => setSmsSenderHeader(e.target.value)}
                />
              </div>
              <div>
                <label className={labelClass}>Kullanıcı Adı / API Key</label>
                <input
                  className={inputClass}
                  autoComplete="off"
                  value={smsUsername}
                  onChange={(e) => setSmsUsername(e.target.value)}
                />
              </div>
              <div>
                <label className={labelClass}>Şifre / API Secret</label>
                <input
                  type="password"
                  className={inputClass}
                  autoComplete="new-password"
                  placeholder={
                    hasPassword
                      ? smsPasswordMasked || 'Kayıtlı (değiştirmek için yazın)'
                      : 'API şifresi'
                  }
                  value={smsPassword}
                  onChange={(e) => setSmsPassword(e.target.value)}
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <h3 className="mb-3 text-sm font-semibold text-slate-900">Otomatik SMS Tetikleyicileri</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  {
                    label: 'Devamsızlıkta SMS',
                    desc: 'Öğrenci yok yazıldığında veliye/öğrenciye gönder',
                    checked: autoSmsOnAbsence,
                    set: setAutoSmsOnAbsence,
                  },
                  {
                    label: 'Taksit Hatırlatmada SMS',
                    desc: 'Vadesi yaklaşan veya geçen taksitlerde gönder',
                    checked: autoSmsOnPaymentDue,
                    set: setAutoSmsOnPaymentDue,
                  },
                  {
                    label: 'Sınav Sonucunda SMS',
                    desc: 'Sınav sonucu açıklandığında bilgilendir',
                    checked: autoSmsOnExamResult,
                    set: setAutoSmsOnExamResult,
                  },
                  {
                    label: 'Telafi Dersinde SMS',
                    desc: 'Telafi dersi planlandığında bilgilendir',
                    checked: autoSmsOnMakeupLesson,
                    set: setAutoSmsOnMakeupLesson,
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900">{item.label}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{item.desc}</p>
                    </div>
                    <ToggleSwitch
                      checked={item.checked}
                      onChange={item.set}
                      ariaLabel={item.label}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <h3 className="mb-3 text-sm font-semibold text-slate-900">Gönderim Kuralları</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className={labelClass}>Gönderim Saat Aralığı</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      className={inputClass}
                      value={quietHoursStart}
                      onChange={(e) => setQuietHoursStart(e.target.value)}
                    />
                    <span className="text-xs text-slate-400">–</span>
                    <input
                      type="time"
                      className={inputClass}
                      value={quietHoursEnd}
                      onChange={(e) => setQuietHoursEnd(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Taksit Hatırlatma Gün Sayısı</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    className={inputClass}
                    value={paymentReminderDaysBefore}
                    onChange={(e) => setPaymentReminderDaysBefore(Number(e.target.value))}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">
                      Türkçe karakterleri sadeleştir
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      ç, ğ, ı, ö, ş, ü → GSM-7 (daha az SMS)
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={stripTurkishChars}
                    onChange={setStripTurkishChars}
                    ariaLabel="Türkçe karakterleri sadeleştir"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3.5 border-t border-slate-100 pt-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Mesaj Şablonları</h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Değişkenler (eklemek için tıklayın):</span>
                  {TEMPLATE_HINTS.map((hint) => (
                    <button
                      key={hint}
                      type="button"
                      onClick={() => insertTemplateVariable(hint)}
                      className="inline-flex cursor-pointer items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-700 ring-1 ring-slate-200 transition-colors ring-inset hover:bg-indigo-50 hover:text-indigo-700 hover:ring-indigo-200"
                    >
                      {hint}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className={labelClass}>Devamsızlık Şablonu</label>
                <textarea
                  ref={absenceRef}
                  rows={2}
                  className={inputClass}
                  placeholder="Sayın veli, {OgrenciAdi} {Tarih} tarihli {Sinif} dersine katılmamıştır."
                  value={templateAbsence}
                  onFocus={() => { lastFocusedTemplate.current = 'absence'; }}
                  onChange={(e) => setTemplateAbsence(e.target.value)}
                />
                <SmsCounter text={templateAbsence} stripTurkishChars={stripTurkishChars} />
              </div>
              <div>
                <label className={labelClass}>Taksit Hatırlatma Şablonu</label>
                <textarea
                  ref={paymentRef}
                  rows={2}
                  className={inputClass}
                  placeholder="Sayın veli, {OgrenciAdi} için {Tarih} vadeli {Tutar} tutarında ödemeniz bulunmaktadır."
                  value={templatePayment}
                  onFocus={() => { lastFocusedTemplate.current = 'payment'; }}
                  onChange={(e) => setTemplatePayment(e.target.value)}
                />
                <SmsCounter text={templatePayment} stripTurkishChars={stripTurkishChars} />
              </div>
              <div>
                <label className={labelClass}>Sınav Sonucu Şablonu</label>
                <textarea
                  ref={examRef}
                  rows={2}
                  className={inputClass}
                  placeholder="Sayın veli, {OgrenciAdi} {Sinif} sınavından {Puan} puan almıştır."
                  value={templateExam}
                  onFocus={() => { lastFocusedTemplate.current = 'exam'; }}
                  onChange={(e) => setTemplateExam(e.target.value)}
                />
                <SmsCounter text={templateExam} stripTurkishChars={stripTurkishChars} />
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-4">
              <Button type="submit" loading={saving}>
                Ayarları Kaydet
              </Button>
            </div>
          </form>
        </Card>

        {/* Test SMS Card */}
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="text-base font-semibold text-slate-900">Test SMS Gönder</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Kayıtlı sağlayıcı ayarlarınızla anlık test mesajı gönderin.
            </p>
            <form onSubmit={handleSendTest} className="mt-4 space-y-3">
              {testResult && <Alert tone={testResult.tone}>{testResult.text}</Alert>}
              <div>
                <label className={labelClass}>Telefon Numarası</label>
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  className={inputClass}
                  placeholder="0 (5XX) XXX XX XX"
                  value={testPhone}
                  onChange={(e) => setTestPhone(formatTrPhone(e.target.value))}
                />
              </div>
              <div>
                <label className={labelClass}>Mesaj (isteğe bağlı)</label>
                <textarea
                  rows={3}
                  className={inputClass}
                  placeholder="Boş bırakırsanız varsayılan test mesajı gönderilir"
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                />
              </div>
              <Button type="submit" loading={sendingTest} className="w-full">
                <Send className="h-3.5 w-3.5" /> Gönder
              </Button>
            </form>
          </Card>
        </div>
      </div>

      {/* SMS Logs Table */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Son Gönderilen SMS Logları</h2>
            <p className="text-xs text-slate-500">
              {filteredLogs.length === logs.length
                ? `En fazla son 100 kayıt görüntülenir (${logs.length})`
                : `${logs.length} kayıttan ${filteredLogs.length} tanesi gösteriliyor`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              value={logStatusFilter}
              onChange={(e) => setLogStatusFilter(e.target.value as 'ALL' | SmsLogStatus)}
            >
              <option value="ALL">Durum: Tümü</option>
              <option value="Sent">Gönderildi</option>
              <option value="Failed">Başarısız</option>
              <option value="SkippedOptOut">İzin Yok</option>
            </select>
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Olay veya telefon ara..."
                className="w-48 rounded-lg border border-slate-200 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-700 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
              />
            </div>
            <Button size="sm" variant="secondary" loading={loadingLogs} onClick={() => void loadLogs()}>
              <RefreshCw className="h-3.5 w-3.5" /> Yenile
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Tarih</th>
                <th className="px-4 py-2.5">Olay</th>
                <th className="px-4 py-2.5">Telefon</th>
                <th className="px-4 py-2.5">Kullanıcı</th>
                <th className="px-4 py-2.5">Durum</th>
                <th className="px-4 py-2.5">Sağlayıcı Yanıtı</th>
                <th className="px-4 py-2.5">Mesaj</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                    {logs.length === 0 ? 'Henüz SMS kaydı bulunmuyor.' : 'Filtreye uygun SMS kaydı bulunamadı.'}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const meta = SMS_STATUS_META[log.status] ?? {
                    label: log.status,
                    tone: 'slate' as const,
                  };
                  return (
                    <tr key={log.id} className="align-top">
                      <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                        {formatDateTime(log.createdAtUtc)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-800">
                        {log.eventType}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-slate-700">
                        {log.phoneNumber}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                        {log.userName ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td className="max-w-xs truncate px-4 py-2.5 text-xs text-slate-500" title={log.providerResponse ?? ''}>
                        {log.providerResponse ?? '—'}
                      </td>
                      <td className="max-w-sm px-4 py-2.5 text-xs text-slate-700">
                        {log.messageBody}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function SettingsPage() {
  const [tab, setTab] = useState<SettingsTab>('languages');

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'languages', label: 'Diller & Seviyeler', icon: <Globe2 className="h-4 w-4" /> },
    { id: 'notifications', label: 'SMS & Bildirimler', icon: <BellRing className="h-4 w-4" /> },
    { id: 'general', label: 'Genel', icon: <Palette className="h-4 w-4" /> },
  ];

  return (
    <div>
      <PageHeader
        title="Kurum Ayarları"
        subtitle="Diller, seviyeler, SMS & bildirim ayarları ve genel kurum görünümünü yönetin"
      />

      <div className="mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'languages' && <LanguagesAndLevelsTab />}
      {tab === 'notifications' && <SmsAndNotificationsTab />}
      {tab === 'general' && <BrandingPage embedded />}
    </div>
  );
}
