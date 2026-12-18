import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { Eye, EyeOff, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { API_URL, getErrorMessage, mediaUrl } from '../../api/client';
import { TARGET_LANGS, type VerifyCertificateDto } from '../../api/types';
import { Alert, Badge, Card, formatDate } from '../../components/Ui';

export function VerifyCertificatePage() {
  const { code } = useParams<{ code: string }>();
  const [data, setData] = useState<VerifyCertificateDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFullName, setShowFullName] = useState(false);

  useEffect(() => {
    if (!code) {
      setError('Doğrulama kodu belirtilmedi.');
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    axios
      .get<VerifyCertificateDto>(`${API_URL}/api/v1/public/certificates/verify/${encodeURIComponent(code)}`)
      .then((res) => {
        if (active) setData(res.data);
      })
      .catch((err) => {
        if (active) {
          setData(null);
          setError(getErrorMessage(err, 'Sertifika doğrulanamadı veya geçersiz kod.'));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
          <p className="text-sm">Sertifika doğrulanıyor...</p>
        </div>
      </div>
    );
  }

  if (error || !data || !data.isValid) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <Card className="w-full max-w-md overflow-hidden">
          <div className="h-1.5 w-full bg-rose-500" />
          <div className="p-6 text-center sm:p-8">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-600 ring-1 ring-rose-200">
              <ShieldAlert className="h-8 w-8" />
            </div>
            <h1 className="mt-4 text-xl font-bold text-slate-900">Sertifika Bulunamadı</h1>
            <Alert tone="rose" className="mt-4 text-left">
              {error ?? 'Girilen doğrulama koduna ait geçerli bir sertifika kaydı bulunamadı.'}
            </Alert>
            {code && (
              <p className="mt-4 font-mono text-xs text-slate-500">
                Sorgulanan kod: {code}
              </p>
            )}
          </div>
        </Card>
      </div>
    );
  }

  const primary = data.primaryColorHex || '#4F46E5';
  const langLabel = TARGET_LANGS.find((l) => l.code === data.language)?.label ?? data.language ?? '—';
  const canToggleName = Boolean(data.studentFullName && data.studentFullName !== data.studentMaskedName);
  const displayedName =
    showFullName && data.studentFullName
      ? data.studentFullName
      : (data.studentMaskedName ?? data.studentFullName ?? '—');

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <Card className="w-full max-w-lg overflow-hidden">
        <div className="h-1.5 w-full" style={{ backgroundColor: primary }} />
        <div className="p-6 sm:p-8">
          <div className="flex flex-col items-center text-center">
            {data.tenantLogoUrl ? (
              <img
                src={mediaUrl(data.tenantLogoUrl)}
                alt={data.tenantName ?? 'Kurum'}
                className="mb-3 h-14 w-14 rounded-2xl border border-slate-200 bg-white object-contain p-1 shadow-xs"
              />
            ) : (
              <div
                className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-bold text-white shadow-xs"
                style={{ backgroundColor: primary }}
              >
                {(data.tenantName ?? 'L').charAt(0).toUpperCase()}
              </div>
            )}
            <p className="text-sm font-semibold text-slate-700">{data.tenantName ?? 'Dil Kurumu'}</p>

            <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-700">
              <ShieldCheck className="h-4 w-4" />
              Doğrulanmış Sertifika
            </div>

            <h1 className="mt-3 text-2xl font-bold text-slate-900">Başarı Sertifikası</h1>
          </div>

          <div className="mt-6 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50 text-sm">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-xs font-medium text-slate-500">Öğrenci</span>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900">{displayedName}</span>
                {canToggleName && (
                  <button
                    type="button"
                    onClick={() => setShowFullName((v) => !v)}
                    title={showFullName ? 'Adı maskele' : 'Tam adı göster'}
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                  >
                    {showFullName ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-xs font-medium text-slate-500">Dil</span>
              <Badge tone="indigo">{langLabel}</Badge>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-xs font-medium text-slate-500">Tamamlanan Seviye</span>
              <span className="font-bold" style={{ color: primary }}>
                {data.completedLevel ?? '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-xs font-medium text-slate-500">Tamamlanma Tarihi</span>
              <span className="font-medium text-slate-800">{formatDate(data.completedAtUtc)}</span>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-xs font-medium text-slate-500">Doğrulama Kodu</span>
              <span className="font-mono text-xs font-semibold text-slate-700">{data.verificationCode}</span>
            </div>
          </div>

          <p className="mt-5 text-center text-xs text-slate-400">
            Bu sertifika elektronik olarak doğrulanmıştır.
          </p>
        </div>
      </Card>
    </div>
  );
}
