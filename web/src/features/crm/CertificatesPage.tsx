import { useEffect, useState } from 'react';
import { Award, Check, Copy, Download, ExternalLink, Plus } from 'lucide-react';
import { api, downloadAuthenticatedFile, getErrorMessage } from '../../api/client';
import { TARGET_LANGS, type CertificateDto, type TargetLang, type UserDto } from '../../api/types';
import { useAuthStore } from '../../store/authStore';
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

const LEVEL_SUGGESTIONS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function langLabel(code: TargetLang): string {
  return TARGET_LANGS.find((l) => l.code === code)?.label ?? code;
}

export function CertificatesPage() {
  const user = useAuthStore((s) => s.user);
  const isDirector = user?.role === 'Director';

  const [certificates, setCertificates] = useState<CertificateDto[]>([]);
  const [students, setStudents] = useState<UserDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [language, setLanguage] = useState<TargetLang>('EN');
  const [completedLevel, setCompletedLevel] = useState('A1');
  const [completedAt, setCompletedAt] = useState(todayIsoDate);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [cRes, sRes] = await Promise.all([
        api.get<CertificateDto[]>('/reports/certificates'),
        isDirector ? api.get<UserDto[]>('/users?role=Student') : Promise.resolve({ data: [] as UserDto[] }),
      ]);
      setCertificates(cRes.data);
      setStudents(sRes.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [isDirector]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!studentId) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/reports/certificates', {
        studentId,
        language,
        completedLevel: completedLevel.trim(),
        completedAt: completedAt ? new Date(completedAt).toISOString() : null,
        note: note.trim() || null,
      });
      setCreateOpen(false);
      setStudentId('');
      setLanguage('EN');
      setCompletedLevel('A1');
      setCompletedAt(todayIsoDate());
      setNote('');
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDownload(cert: CertificateDto) {
    setDownloadingId(cert.id);
    setError(null);
    try {
      await downloadAuthenticatedFile(
        `/reports/certificates/${cert.id}/download.pdf`,
        `sertifika-${cert.verificationCode}.pdf`,
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Sertifika PDF indirilemedi.'));
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleCopyVerify(cert: CertificateDto) {
    const url = `${window.location.origin}/verify/${cert.verificationCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(cert.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === cert.id ? null : prev)), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <div>
      <PageHeader
        title="Sertifikalar"
        subtitle={
          isDirector
            ? 'Öğrencilere başarı sertifikası kesin, PDF indirin ve doğrulama bağlantılarını paylaşın'
            : 'Kazanılan başarı sertifikalarını indirin ve doğrulama bağlantılarını paylaşın'
        }
        actions={
          isDirector ? (
            <Button
              onClick={() => {
                setFormError(null);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Sertifika Kes
            </Button>
          ) : undefined
        }
      />

      {error && <Alert className="mb-4">{error}</Alert>}

      {loading ? (
        <Spinner />
      ) : certificates.length === 0 ? (
        <EmptyState
          title="Henüz sertifika yok"
          description={
            isDirector
              ? 'İlk sertifikayı oluşturmak için "Sertifika Kes" butonunu kullanın.'
              : 'Kurumunuz tarafından düzenlenen sertifikalar burada listelenir.'
          }
          icon={<Award className="h-8 w-8" />}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {certificates.map((cert) => (
            <Card key={cert.id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200">
                      <Award className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-slate-900">
                        {cert.studentName}
                      </h3>
                      <p className="text-xs text-slate-500">{formatDate(cert.completedAtUtc)}</p>
                    </div>
                  </div>
                  <Badge tone="emerald">{cert.completedLevel}</Badge>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Badge tone="indigo">{langLabel(cert.language)}</Badge>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                    {cert.verificationCode}
                  </span>
                </div>

                {cert.note && (
                  <p className="mt-3 rounded-lg bg-slate-50 px-2.5 py-2 text-xs text-slate-600">
                    {cert.note}
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <Button
                  size="sm"
                  className="flex-1"
                  loading={downloadingId === cert.id}
                  onClick={() => void handleDownload(cert)}
                >
                  <Download className="h-3.5 w-3.5" /> PDF İndir
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleCopyVerify(cert)}
                  title="Doğrulama linkini kopyala"
                >
                  {copiedId === cert.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedId === cert.id ? 'Kopyalandı' : 'Link'}
                </Button>
                <a
                  href={`/verify/${cert.verificationCode}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Doğrulama sayfasını aç"
                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </Card>
          ))}
        </div>
      )}

      {isDirector && (
        <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Yeni Sertifika Kes">
          <form onSubmit={handleCreate} className="space-y-3">
            {formError && <Alert>{formError}</Alert>}
            <div>
              <label className={labelClass}>Öğrenci *</label>
              <select
                className={inputClass}
                required
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
              >
                <option value="">Öğrenci seçin...</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.email})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Dil *</label>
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
                <label className={labelClass}>Tamamlanan Seviye *</label>
                <input
                  className={inputClass}
                  list="cert-level-suggestions"
                  required
                  placeholder="A1, B2..."
                  value={completedLevel}
                  onChange={(e) => setCompletedLevel(e.target.value)}
                />
                <datalist id="cert-level-suggestions">
                  {LEVEL_SUGGESTIONS.map((lv) => (
                    <option key={lv} value={lv} />
                  ))}
                </datalist>
              </div>
            </div>
            <div>
              <label className={labelClass}>Tamamlanma Tarihi</label>
              <input
                type="date"
                className={inputClass}
                value={completedAt}
                onChange={(e) => setCompletedAt(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass}>Not (isteğe bağlı)</label>
              <textarea
                rows={2}
                className={inputClass}
                placeholder="Örn. Üstün başarı ile tamamladı"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setCreateOpen(false)}>İptal</Button>
              <Button type="submit" loading={saving}>Sertifika Oluştur</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
