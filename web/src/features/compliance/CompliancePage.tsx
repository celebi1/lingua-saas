import { useEffect, useState } from 'react';
import { Eye, FileSearch, ShieldAlert, UserCheck, UserX } from 'lucide-react';
import { api, getErrorMessage } from '../../api/client';
import {
  ROLE_LABELS,
  type AuditLogDto,
  type Role,
  type UserConsentSummaryDto,
  type UserDto,
} from '../../api/types';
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
  formatDateTime,
  inputClass,
  labelClass,
} from '../../components/Ui';

type ComplianceTab = 'audit' | 'consents';

const AUDIT_ENTITIES = [
  'AttendanceRecord',
  'ExamAttempt',
  'Installment',
  'PaymentTransaction',
  'User',
  'ClassChatSettings',
] as const;

const ANONYMIZABLE_ROLES = new Set(['Student', 'Parent', 'Teacher']);

function actionBadgeTone(action: string): 'emerald' | 'amber' | 'rose' | 'slate' {
  if (action === 'Added') return 'emerald';
  if (action === 'Modified') return 'amber';
  if (action === 'Deleted') return 'rose';
  return 'slate';
}

function actionLabel(action: string): string {
  if (action === 'Added') return 'Eklendi';
  if (action === 'Modified') return 'Güncellendi';
  if (action === 'Deleted') return 'Silindi';
  return action;
}

function roleLabel(role: string | null | undefined): string {
  if (!role) return '—';
  return ROLE_LABELS[role as Role] ?? role;
}

function parseJsonObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return null;
  }
}

function formatDiffValue(val: unknown): string {
  if (val === undefined) return '—';
  if (val === null) return 'null';
  if (typeof val === 'string') return val;
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') return String(val);
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val);
  }
}

function DiffModal({ log, onClose }: { log: AuditLogDto | null; onClose: () => void }) {
  if (!log) return null;
  const oldObj = parseJsonObject(log.oldValuesJson);
  const newObj = parseJsonObject(log.newValuesJson);
  const keys = Array.from(
    new Set([...Object.keys(oldObj ?? {}), ...Object.keys(newObj ?? {})]),
  ).sort();

  const canRenderTable = keys.length > 0;

  return (
    <Modal
      open={Boolean(log)}
      onClose={onClose}
      title="Eski / Yeni Değer Fark Görünümü"
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <Badge tone={actionBadgeTone(log.action)}>{actionLabel(log.action)}</Badge>
          <span className="font-semibold text-slate-900">{log.entityName}</span>
          <span className="font-mono text-[11px] text-slate-500">#{log.entityId}</span>
          <span className="ml-auto text-slate-500">{formatDateTime(log.createdAtUtc)}</span>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          <span>
            Kullanıcı: <strong>{log.userName ?? 'Sistem'}</strong> ({roleLabel(log.userRole)})
          </span>
          {log.ipAddress && (
            <span>
              IP: <span className="font-mono">{log.ipAddress}</span>
            </span>
          )}
        </div>

        {canRenderTable ? (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="w-40 px-3 py-2">Alan</th>
                  <th className="px-3 py-2">Eski Değer</th>
                  <th className="px-3 py-2">Yeni Değer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                {keys.map((k) => {
                  const hasOld = oldObj !== null && k in oldObj;
                  const hasNew = newObj !== null && k in newObj;
                  const oldStr = hasOld ? formatDiffValue(oldObj[k]) : '—';
                  const newStr = hasNew ? formatDiffValue(newObj[k]) : '—';
                  const changed = JSON.stringify(oldObj?.[k]) !== JSON.stringify(newObj?.[k]);
                  return (
                    <tr key={k} className={changed ? 'bg-amber-50/30' : 'bg-white'}>
                      <td className="px-3 py-2 font-sans font-medium text-slate-800">{k}</td>
                      <td
                        className={`px-3 py-2 whitespace-pre-wrap break-all ${
                          changed && hasOld
                            ? 'bg-rose-50 text-rose-800'
                            : 'text-slate-500'
                        }`}
                      >
                        {oldStr}
                      </td>
                      <td
                        className={`px-3 py-2 whitespace-pre-wrap break-all ${
                          changed && hasNew
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'text-slate-500'
                        }`}
                      >
                        {newStr}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-semibold text-slate-700">Eski Değer (Ham)</p>
              <pre className="max-h-64 overflow-auto rounded-lg border border-rose-200 bg-rose-50 p-3 text-[11px] text-rose-900">
                {log.oldValuesJson ?? '—'}
              </pre>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold text-slate-700">Yeni Değer (Ham)</p>
              <pre className="max-h-64 overflow-auto rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-900">
                {log.newValuesJson ?? '—'}
              </pre>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function CompliancePage() {
  const user = useAuthStore((s) => s.user);
  const isDirector = user?.role === 'Director';

  const [tab, setTab] = useState<ComplianceTab>('audit');

  // Audit log state
  const [entityName, setEntityName] = useState('');
  const [userId, setUserId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [users, setUsers] = useState<UserDto[]>([]);
  const [logs, setLogs] = useState<AuditLogDto[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<AuditLogDto | null>(null);

  // Consents state (Director only)
  const [consents, setConsents] = useState<UserConsentSummaryDto[]>([]);
  const [loadingConsents, setLoadingConsents] = useState(false);
  const [consentsError, setConsentsError] = useState<string | null>(null);
  const [anonymizingId, setAnonymizingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .get<UserDto[]>('/users')
      .then((res) => {
        if (active) setUsers(res.data);
      })
      .catch(() => {
        if (active) setUsers([]);
      });
    return () => {
      active = false;
    };
  }, []);

  async function loadAuditLogs() {
    setLoadingLogs(true);
    setLogsError(null);
    try {
      const params = new URLSearchParams();
      params.set('limit', '100');
      if (userId) params.set('userId', userId);
      if (entityName) params.set('entityName', entityName);
      if (fromDate) params.set('from', new Date(`${fromDate}T00:00:00`).toISOString());
      if (toDate) params.set('to', new Date(`${toDate}T23:59:59.999`).toISOString());
      const res = await api.get<AuditLogDto[]>(`/compliance/audit-logs?${params.toString()}`);
      setLogs(res.data);
    } catch (err) {
      setLogsError(getErrorMessage(err, 'Denetim kayıtları yüklenemedi.'));
    } finally {
      setLoadingLogs(false);
    }
  }

  async function loadConsents() {
    if (!isDirector) return;
    setLoadingConsents(true);
    setConsentsError(null);
    try {
      const res = await api.get<UserConsentSummaryDto[]>('/compliance/consents');
      setConsents(res.data);
    } catch (err) {
      setConsentsError(getErrorMessage(err, 'KVKK onay durumları yüklenemedi.'));
    } finally {
      setLoadingConsents(false);
    }
  }

  useEffect(() => {
    if (tab === 'audit') {
      void loadAuditLogs();
    } else if (tab === 'consents' && isDirector) {
      void loadConsents();
    }
  }, [tab, entityName, userId, fromDate, toDate, isDirector]);

  async function handleAnonymize(target: UserConsentSummaryDto) {
    const ok = window.confirm(
      `"${target.fullName}" (${target.email}) kullanıcısının kişisel verileri KVKK kapsamında kalıcı olarak anonimleştirilecek ve hesabı pasife alınacaktır. Devam etmek istiyor musunuz?`,
    );
    if (!ok) return;

    setAnonymizingId(target.userId);
    setConsentsError(null);
    try {
      await api.post(`/users/${target.userId}/anonymize`);
      await loadConsents();
    } catch (err) {
      setConsentsError(getErrorMessage(err, 'Anonimleştirme işlemi başarısız oldu.'));
    } finally {
      setAnonymizingId(null);
    }
  }

  // Fallback user options derived from loaded logs if /users is empty (e.g. SuperAdmin view)
  const userOptions =
    users.length > 0
      ? users.map((u) => ({ id: u.id, label: `${u.fullName} (${roleLabel(u.role)})` }))
      : Array.from(
          new Map(
            logs
              .filter((l) => l.userId && l.userName)
              .map((l) => [l.userId!, `${l.userName} (${roleLabel(l.userRole)})`]),
          ).entries(),
        ).map(([id, label]) => ({ id, label }));

  if (!user) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Denetim Kayıtları & KVKK"
        subtitle="Sistem değişiklik geçmişini inceleyin ve kullanıcı KVKK onay durumlarını yönetin."
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
            tab === 'audit'
              ? 'bg-indigo-600 text-white'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
          }`}
        >
          <FileSearch className="h-4 w-4" />
          Denetim Kayıtları (Audit Log)
        </button>

        {isDirector && (
          <button
            type="button"
            onClick={() => setTab('consents')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
              tab === 'consents'
                ? 'bg-indigo-600 text-white'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            <UserCheck className="h-4 w-4" />
            KVKK Onay Durumu
          </button>
        )}
      </div>

      {/* Audit Log Tab */}
      {tab === 'audit' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
              <div>
                <label className={labelClass}>Kayıt Türü (Entity)</label>
                <select
                  value={entityName}
                  onChange={(e) => setEntityName(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Tümü</option>
                  {AUDIT_ENTITIES.map((ent) => (
                    <option key={ent} value={ent}>
                      {ent}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>Kullanıcı</label>
                <select
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Tümü</option>
                  {userOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>Başlangıç Tarihi</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Bitiş Tarihi</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => {
                    setEntityName('');
                    setUserId('');
                    setFromDate('');
                    setToDate('');
                  }}
                >
                  Filtreleri Temizle
                </Button>
              </div>
            </div>
          </Card>

          {logsError && <Alert tone="rose">{logsError}</Alert>}

          {loadingLogs ? (
            <Spinner />
          ) : logs.length === 0 ? (
            <EmptyState
              icon={<FileSearch className="h-8 w-8" />}
              title="Denetim kaydı bulunamadı"
              description="Seçili filtrelere uyan bir işlem kaydı yok."
            />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                    <tr>
                      <th className="px-4 py-3">Tarih / Saat</th>
                      <th className="px-4 py-3">Kullanıcı &amp; Rol</th>
                      <th className="px-4 py-3">Kayıt &amp; İşlem</th>
                      <th className="px-4 py-3">IP Adresi</th>
                      <th className="w-28 px-4 py-3 text-right">Detay</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {logs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                          {formatDateTime(log.createdAtUtc)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">
                            {log.userName ?? 'Sistem'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {roleLabel(log.userRole)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-slate-800">{log.entityName}</span>
                            <Badge tone={actionBadgeTone(log.action)}>
                              {actionLabel(log.action)}
                            </Badge>
                          </div>
                          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                            {log.entityId}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                          {log.ipAddress ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setSelectedLog(log)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Fark
                          </Button>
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

      {/* KVKK Consents Tab (Director) */}
      {tab === 'consents' && isDirector && (
        <div className="space-y-4">
          {consentsError && <Alert tone="rose">{consentsError}</Alert>}

          {loadingConsents ? (
            <Spinner />
          ) : consents.length === 0 ? (
            <EmptyState
              icon={<ShieldAlert className="h-8 w-8" />}
              title="Kullanıcı bulunamadı"
              description="Kurumunuza kayıtlı kullanıcı bulunmamaktadır."
            />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                    <tr>
                      <th className="px-4 py-3">Ad Soyad / E-posta</th>
                      <th className="px-4 py-3">Rol</th>
                      <th className="px-4 py-3">KVKK Onayı</th>
                      <th className="px-4 py-3">İletişim İzni</th>
                      <th className="px-4 py-3">Durum</th>
                      <th className="w-36 px-4 py-3 text-right">İşlem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {consents.map((c) => {
                      const canAnonymize =
                        !c.isAnonymized && ANONYMIZABLE_ROLES.has(c.role);
                      return (
                        <tr key={c.userId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{c.fullName}</p>
                            <p className="text-[11px] text-slate-500">{c.email}</p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone="indigo">{roleLabel(c.role)}</Badge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-col gap-0.5">
                              <div className="flex items-center gap-1.5">
                                <Badge tone={c.kvkkAccepted ? 'emerald' : 'amber'}>
                                  {c.kvkkAccepted ? 'Onaylandı' : 'Bekliyor'}
                                </Badge>
                                {c.kvkkVersion && (
                                  <span className="text-[11px] text-slate-500">
                                    v{c.kvkkVersion}
                                  </span>
                                )}
                              </div>
                              {c.kvkkAcceptedAtUtc && (
                                <span className="text-[10px] text-slate-400">
                                  {formatDateTime(c.kvkkAcceptedAtUtc)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={c.marketingAccepted ? 'sky' : 'slate'}>
                              {c.marketingAccepted ? 'İzinli' : 'Yok'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            {c.isAnonymized ? (
                              <Badge tone="rose">Anonim</Badge>
                            ) : (
                              <Badge tone="slate">Aktif</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {canAnonymize ? (
                              <Button
                                size="sm"
                                variant="danger"
                                loading={anonymizingId === c.userId}
                                onClick={() => void handleAnonymize(c)}
                              >
                                <UserX className="h-3.5 w-3.5" />
                                Anonimleştir
                              </Button>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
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
      )}

      <DiffModal log={selectedLog} onClose={() => setSelectedLog(null)} />
    </div>
  );
}
