import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import type { MyConsentStatusDto } from '../api/types';
import { useAuthStore } from '../store/authStore';
import { useBrandingStore } from '../store/brandingStore';
import { Alert, Button } from './Ui';

export function KvkkConsentModal() {
  const user = useAuthStore((s) => s.user);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const logout = useAuthStore((s) => s.logout);
  const resetBranding = useBrandingStore((s) => s.reset);
  const navigate = useNavigate();

  const [status, setStatus] = useState<MyConsentStatusDto | null>(null);
  const [kvkkChecked, setKvkkChecked] = useState(false);
  const [marketingChecked, setMarketingChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shouldCheck = Boolean(user && user.role !== 'SuperAdmin');
  const open = Boolean(shouldCheck && status && !status.kvkkAccepted);

  useEffect(() => {
    if (!shouldCheck || !user) {
      setStatus(null);
      setKvkkChecked(false);
      setMarketingChecked(false);
      setError(null);
      return;
    }

    let active = true;
    api
      .get<MyConsentStatusDto>('/compliance/consents/mine')
      .then((res) => {
        if (!active) return;
        setStatus(res.data);
        setMarketingChecked(res.data.marketingAccepted);
        setKvkkChecked(res.data.kvkkAccepted);
      })
      .catch(() => {
        // Fail gracefully if offline or server unreachable so user is not permanently locked out.
        if (active) setStatus(null);
      });

    return () => {
      active = false;
    };
  }, [shouldCheck, user?.id]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open]);

  if (!open || !status) return null;

  async function handleAccept() {
    if (!status || !kvkkChecked) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.post<MyConsentStatusDto>('/compliance/consents', {
        version: status.requiredVersion,
        kvkkAccepted: true,
        marketingAccepted: marketingChecked,
      });
      setStatus(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeclineLogout() {
    try {
      if (refreshToken) {
        await api.post('/auth/logout', { refreshToken });
      }
    } catch {
      // ignore
    } finally {
      logout();
      resetBranding();
      setStatus(null);
      navigate('/login', { replace: true });
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kvkk-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 id="kvkk-modal-title" className="text-base font-semibold text-slate-900">
              KVKK Aydınlatma Metni ve Onay
            </h2>
            <p className="text-xs text-slate-500">
              Sürüm {status.requiredVersion} — Devam etmek için onayınız gerekmektedir.
            </p>
          </div>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 py-4 text-sm text-slate-600">
          <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
            <p className="font-semibold text-slate-800">
              6698 Sayılı Kişisel Verilerin Korunması Kanunu (KVKK) Özeti
            </p>
            <p>
              Ad-soyad, e-posta, telefon, devam-devamsızlık, sınav sonuçları, ödev ve ödeme
              kayıtlarınız; eğitim-öğretim faaliyetlerinin yürütülmesi, akademik gelişimin takibi,
              veli bilgilendirmesi ve yasal yükümlülüklerin yerine getirilmesi amaçlarıyla veri
              sorumlusu kurumunuz tarafından işlenmektedir.
            </p>
            <p>
              Verileriniz yalnızca yetkili kurum personeli ve yasal zorunluluk halinde yetkili kamu
              kurumları ile paylaşılır. KVKK&apos;nın 11. maddesi uyarınca verilerinize erişme,
              düzeltme, silme veya anonimleştirme talep etme hakkına sahipsiniz.
            </p>
          </div>

          {error && <Alert tone="rose">{error}</Alert>}

          <div className="space-y-3">
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-800">
              <input
                type="checkbox"
                checked={kvkkChecked}
                onChange={(e) => setKvkkChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                KVKK Aydınlatma Metnini okudum, onaylıyorum.{' '}
                <span className="font-semibold text-rose-600">*</span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={marketingChecked}
                onChange={(e) => setMarketingChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Eğitim ve duyuru iletişim izni veriyorum. (İsteğe bağlı)</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <button
            type="button"
            onClick={() => void handleDeclineLogout()}
            disabled={saving}
            className="text-xs font-medium text-slate-500 underline-offset-2 hover:text-rose-600 hover:underline disabled:opacity-50"
          >
            Onaylamıyorum, Çıkış Yap
          </button>
          <Button
            onClick={() => void handleAccept()}
            disabled={!kvkkChecked}
            loading={saving}
          >
            Onayla ve Devam Et
          </Button>
        </div>
      </div>
    </div>
  );
}
