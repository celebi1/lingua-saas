import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, LogOut } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import { useAuthStore } from '../store/authStore';
import { useBrandingStore } from '../store/brandingStore';
import { Alert, Button, inputClass, labelClass } from './Ui';

export function ForceChangePasswordGate() {
  const user = useAuthStore((s) => s.user);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const logout = useAuthStore((s) => s.logout);
  const resetBranding = useBrandingStore((s) => s.reset);
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = Boolean(user?.mustChangePassword);

  useEffect(() => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrent(false);
    setShowNew(false);
    setError(null);
  }, [user?.id, open]);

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

  if (!open || !user) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError(null);
    if (!currentPassword.trim()) {
      setError('Mevcut şifrenizi girin.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Yeni şifre en az 6 karakter olmalıdır.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Yeni şifre ve tekrar alanı eşleşmiyor.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      useAuthStore.getState().setUser({ ...user, mustChangePassword: false });
    } catch (err) {
      setError(getErrorMessage(err, 'Şifre değiştirilemedi. Mevcut şifrenizi kontrol edin.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    try {
      if (refreshToken) {
        await api.post('/auth/logout', { refreshToken });
      }
    } catch {
      // ignore
    } finally {
      logout();
      resetBranding();
      navigate('/login', { replace: true });
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="force-pwd-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h2 id="force-pwd-title" className="text-base font-semibold text-slate-900">
              Zorunlu Şifre Değişikliği
            </h2>
            <p className="text-xs text-slate-500">
              Devam etmek için yeni şifrenizi belirleyin
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <Alert tone="amber">
            Güvenliğiniz için hesabınıza giriş yapmadan önce yeni bir şifre belirlemeniz gerekiyor.
          </Alert>
          {error && <Alert tone="rose">{error}</Alert>}

          <div>
            <label className={labelClass} htmlFor="fcp-current">
              Mevcut Şifre
            </label>
            <div className="relative">
              <input
                id="fcp-current"
                type={showCurrent ? 'text' : 'password'}
                autoComplete="current-password"
                required
                placeholder="Geçici şifreniz veya e-posta adresiniz"
                className={`${inputClass} pr-9`}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowCurrent((v) => !v)}
                className="absolute top-2.5 right-2.5 text-slate-400 hover:text-slate-600"
                aria-label={showCurrent ? 'Şifreyi gizle' : 'Şifreyi göster'}
              >
                {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Yöneticinizin verdiği geçici şifre veya e-posta adresiniz.
            </p>
          </div>

          <div>
            <label className={labelClass} htmlFor="fcp-new">
              Yeni Şifre
            </label>
            <div className="relative">
              <input
                id="fcp-new"
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={6}
                placeholder="En az 6 karakter"
                className={`${inputClass} pr-9`}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowNew((v) => !v)}
                className="absolute top-2.5 right-2.5 text-slate-400 hover:text-slate-600"
                aria-label={showNew ? 'Şifreyi gizle' : 'Şifreyi göster'}
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className={labelClass} htmlFor="fcp-confirm">
              Yeni Şifre (Tekrar)
            </label>
            <input
              id="fcp-confirm"
              type={showNew ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={6}
              placeholder="Yeni şifrenizi tekrar girin"
              className={inputClass}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <Button
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => void handleLogout()}
            >
              <LogOut className="h-3.5 w-3.5" /> Çıkış Yap
            </Button>
            <Button type="submit" loading={saving}>
              Şifreyi Güncelle
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
