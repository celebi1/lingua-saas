import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ArrowLeft,
  BellRing,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Gamepad2,
  KeyRound,
  Languages,
  Lock,
  Mail,
} from 'lucide-react';
import { API_URL, api, getErrorMessage } from '../../api/client';
import type { AuthResponseDto } from '../../api/types';
import { defaultRouteForRole, useAuthStore } from '../../store/authStore';
import { Alert, Button, Card, inputClass, labelClass } from '../../components/Ui';

const REMEMBER_EMAIL_KEY = 'lingua-remember-email';

const loginSchema = z.object({
  email: z.string().email('Geçerli bir e-posta adresi girin.'),
  password: z.string().min(1, 'Şifre gereklidir.'),
});

type LoginValues = z.infer<typeof loginSchema>;
type AuthView = 'login' | 'forgot-email' | 'forgot-reset';

const DEMO_ACCOUNTS = [
  { label: 'Süper Admin', email: 'admin@lingua.dev' },
  { label: 'Kurum Müdürü', email: 'director@lingua.dev' },
  { label: 'Öğretmen', email: 'teacher@lingua.dev' },
  { label: 'Öğrenci', email: 'student@lingua.dev' },
  { label: 'Veli', email: 'parent@lingua.dev' },
];

const FEATURE_CARDS = [
  {
    icon: BookOpen,
    title: 'Çok Dilli Müfredat',
    desc: 'CEFR ve özel program seviyeleri, ders sayfaları, ödevler ve çevrimiçi sınavlarla uçtan uca eğitim yönetimi.',
  },
  {
    icon: Gamepad2,
    title: 'Canlı Arena & 3D Oyunlar',
    desc: 'Sınıf içi canlı bilgi yarışmaları, 3D kelime koşucusu ve aralıklı tekrar kartlarıyla yüksek öğrenci motivasyonu.',
  },
  {
    icon: BellRing,
    title: 'Akıllı Yoklama & Veli Bildirimi',
    desc: 'Anlık devamsızlık takibi, otomatik SMS/bildirim akışları, telafi planlama ve şeffaf finans yönetimi.',
  },
];

function readRememberedEmail(): string {
  try {
    return localStorage.getItem(REMEMBER_EMAIL_KEY) ?? '';
  } catch {
    return '';
  }
}

export function LoginPage() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const initialEmail = readRememberedEmail();

  const [view, setView] = useState<AuthView>('login');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(Boolean(initialEmail));
  const [showDemo, setShowDemo] = useState(false);

  // Forgot password state
  const [fpEmail, setFpEmail] = useState('');
  const [fpInfo, setFpInfo] = useState<{ message: string; sentViaEmail: boolean } | null>(null);
  const [fpCode, setFpCode] = useState('');
  const [fpNewPassword, setFpNewPassword] = useState('');
  const [fpConfirm, setFpConfirm] = useState('');
  const [fpBusy, setFpBusy] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: initialEmail, password: '' },
  });

  async function onSubmit(values: LoginValues) {
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api.post<AuthResponseDto>('/auth/login', values);
      const { accessToken, refreshToken, user, mustChangePassword } = res.data;
      try {
        if (rememberMe) {
          localStorage.setItem(REMEMBER_EMAIL_KEY, values.email.trim());
        } else {
          localStorage.removeItem(REMEMBER_EMAIL_KEY);
        }
      } catch {
        // ignore storage errors
      }
      const nextUser = {
        ...user,
        mustChangePassword: user.mustChangePassword ?? mustChangePassword ?? false,
      };
      setAuth(accessToken, refreshToken, nextUser);
      navigate(defaultRouteForRole(nextUser.role), { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Giriş başarısız. Bilgilerinizi kontrol edin.'));
    }
  }

  function openForgot() {
    setError(null);
    setSuccessMsg(null);
    setFpInfo(null);
    setFpCode('');
    setFpNewPassword('');
    setFpConfirm('');
    const currentEmail = getValues('email')?.trim() ?? '';
    if (currentEmail) setFpEmail(currentEmail);
    setView('forgot-email');
  }

  async function handleForgotSend(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFpBusy(true);
    try {
      const res = await axios.post<{ message: string; sentViaEmail: boolean }>(
        `${API_URL}/api/v1/auth/forgot-password`,
        { email: fpEmail.trim() },
      );
      setFpInfo(res.data);
      setView('forgot-reset');
    } catch (err) {
      setError(getErrorMessage(err, 'Sıfırlama kodu gönderilemedi.'));
    } finally {
      setFpBusy(false);
    }
  }

  async function handleForgotReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (fpCode.trim().length !== 6) {
      setError('Lütfen 6 haneli doğrulama kodunu girin.');
      return;
    }
    if (fpNewPassword.length < 6) {
      setError('Yeni şifre en az 6 karakter olmalıdır.');
      return;
    }
    if (fpNewPassword !== fpConfirm) {
      setError('Yeni şifre ve tekrar alanı eşleşmiyor.');
      return;
    }
    setFpBusy(true);
    try {
      await axios.post(`${API_URL}/api/v1/auth/reset-password`, {
        email: fpEmail.trim(),
        code: fpCode.trim(),
        newPassword: fpNewPassword,
      });
      setValue('email', fpEmail.trim(), { shouldValidate: true });
      setValue('password', '');
      setSuccessMsg('Şifreniz başarıyla sıfırlandı. Yeni şifrenizle giriş yapabilirsiniz.');
      setView('login');
    } catch (err) {
      setError(getErrorMessage(err, 'Şifre sıfırlanamadı. Kodu kontrol edin.'));
    } finally {
      setFpBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Left Brand Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-indigo-900 p-12 text-white lg:flex">
        <div className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 -bottom-24 h-96 w-96 rounded-full bg-sky-500/15 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/25 ring-1 ring-white/20 backdrop-blur-xs">
            <Languages className="h-6 w-6 text-indigo-200" />
          </div>
          <div>
            <span className="block text-xl font-bold tracking-tight">Lingua SaaS</span>
            <span className="block text-xs text-indigo-200/80">Dil Kursu Yönetim Platformu</span>
          </div>
        </div>

        <div className="relative z-10 my-auto max-w-lg py-10">
          <h1 className="text-3xl leading-tight font-bold tracking-tight xl:text-4xl">
            Dil kursunuzu tek panelden, modern ve akıllı şekilde yönetin.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-indigo-100/80">
            Kurum müdürleri, öğretmenler, öğrenciler ve veliler için tasarlanmış çok kiracılı
            öğrenme, yoklama, sınav, finans ve iletişim ekosistemi.
          </p>

          <div className="mt-8 space-y-3.5">
            {FEATURE_CARDS.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xs transition-colors hover:bg-white/[0.08]"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/25 text-indigo-200 ring-1 ring-white/15">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">{feat.title}</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-indigo-100/75">{feat.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 text-xs text-indigo-200/60">
          © {new Date().getFullYear()} Lingua SaaS · Güvenli, KVKK uyumlu altyapı
        </div>
      </div>

      {/* Right Auth Panel */}
      <div className="flex flex-col items-center justify-center bg-slate-50 px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          {/* Mobile Brand Header */}
          <div className="mb-6 flex flex-col items-center text-center lg:hidden">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-sm">
              <Languages className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Lingua SaaS</h1>
            <p className="mt-1 text-sm text-slate-500">
              Çok kiracılı dil kursu yönetim ve öğrenme platformu
            </p>
          </div>

          <Card className="p-6 sm:p-8">
            {view === 'login' ? (
              <>
                <div className="mb-6">
                  <h2 className="text-xl font-bold tracking-tight text-slate-900">
                    Tekrar hoş geldiniz
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Devam etmek için kurumsal hesap bilgilerinizle giriş yapın.
                  </p>
                </div>

                {error && <Alert className="mb-4">{error}</Alert>}
                {successMsg && <Alert tone="emerald" className="mb-4">{successMsg}</Alert>}

                <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                  <div>
                    <label className={labelClass} htmlFor="email">
                      E-posta
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                      <input
                        id="email"
                        type="email"
                        autoComplete="email"
                        placeholder="ornek@lingua.dev"
                        className={`${inputClass} pl-9`}
                        {...register('email')}
                      />
                    </div>
                    {errors.email && (
                      <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>
                    )}
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="block text-xs font-medium text-slate-700" htmlFor="password">
                        Şifre
                      </label>
                      <button
                        type="button"
                        onClick={openForgot}
                        className="text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
                      >
                        Şifremi Unuttum
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                      <input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="••••••••"
                        className={`${inputClass} pr-9 pl-9`}
                        {...register('password')}
                      />
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute top-2.5 right-2.5 text-slate-400 hover:text-slate-600"
                        aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {errors.password && (
                      <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>
                    )}
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Beni Hatırla</span>
                  </label>

                  <Button type="submit" loading={isSubmitting} className="w-full" size="lg">
                    Giriş Yap
                  </Button>
                </form>

                <div className="mt-6 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowDemo((v) => !v)}
                    className="flex w-full items-center justify-between text-xs font-medium text-slate-500 hover:text-indigo-600"
                  >
                    <span>Demo hesapları göster (Şifre: Demo123!)</span>
                    {showDemo ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                  {showDemo && (
                    <div className="mt-2.5 grid grid-cols-1 gap-1.5">
                      {DEMO_ACCOUNTS.map((acc) => (
                        <button
                          key={acc.email}
                          type="button"
                          onClick={() => {
                            setValue('email', acc.email, { shouldValidate: true });
                            setValue('password', 'Demo123!', { shouldValidate: true });
                          }}
                          className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-1.5 text-left text-xs hover:border-indigo-300 hover:bg-indigo-50/50"
                        >
                          <span className="font-medium text-slate-700">{acc.label}</span>
                          <span className="font-mono text-[11px] text-slate-500">{acc.email}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : view === 'forgot-email' ? (
              <>
                <button
                  type="button"
                  onClick={() => { setError(null); setView('login'); }}
                  className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Giriş ekranına dön
                </button>
                <h2 className="text-lg font-semibold text-slate-900">Şifremi Unuttum</h2>
                <p className="mt-1 mb-4 text-xs text-slate-500">
                  Hesabınıza kayıtlı e-posta adresini girin. 6 haneli sıfırlama kodu oluşturulacaktır.
                </p>
                {error && <Alert className="mb-4">{error}</Alert>}

                <form onSubmit={handleForgotSend} className="space-y-4">
                  <div>
                    <label className={labelClass} htmlFor="fp-email">
                      E-posta
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                      <input
                        id="fp-email"
                        type="email"
                        required
                        autoComplete="email"
                        placeholder="ornek@lingua.dev"
                        className={`${inputClass} pl-9`}
                        value={fpEmail}
                        onChange={(e) => setFpEmail(e.target.value)}
                      />
                    </div>
                  </div>
                  <Button type="submit" loading={fpBusy} className="w-full" size="lg">
                    Sıfırlama Kodu Gönder
                  </Button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!fpEmail.trim()) {
                        setError('Önce e-posta adresinizi girin.');
                        return;
                      }
                      setError(null);
                      setView('forgot-reset');
                    }}
                    className="block w-full text-center text-xs font-medium text-slate-500 hover:text-indigo-600"
                  >
                    Zaten 6 haneli kodum var
                  </button>
                </form>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => { setError(null); setView('forgot-email'); }}
                  className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Geri
                </button>
                <h2 className="text-lg font-semibold text-slate-900">Yeni Şifre Belirle</h2>
                <p className="mt-1 mb-4 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">{fpEmail}</span> hesabı için 6 haneli kodu ve yeni şifrenizi girin.
                </p>
                {fpInfo && (
                  <Alert tone={fpInfo.sentViaEmail ? 'emerald' : 'amber'} className="mb-4">
                    {fpInfo.message}
                  </Alert>
                )}
                {error && <Alert className="mb-4">{error}</Alert>}

                <form onSubmit={handleForgotReset} className="space-y-3.5">
                  <div>
                    <label className={labelClass} htmlFor="fp-code">
                      6 Haneli Kod
                    </label>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                      <input
                        id="fp-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        placeholder="123456"
                        className={`${inputClass} pl-9 font-mono tracking-widest`}
                        value={fpCode}
                        onChange={(e) => setFpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="fp-new">
                      Yeni Şifre
                    </label>
                    <input
                      id="fp-new"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={6}
                      placeholder="En az 6 karakter"
                      className={inputClass}
                      value={fpNewPassword}
                      onChange={(e) => setFpNewPassword(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="fp-confirm">
                      Yeni Şifre (Tekrar)
                    </label>
                    <input
                      id="fp-confirm"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={6}
                      className={inputClass}
                      value={fpConfirm}
                      onChange={(e) => setFpConfirm(e.target.value)}
                    />
                  </div>
                  <Button type="submit" loading={fpBusy} className="w-full" size="lg">
                    Şifreyi Sıfırla
                  </Button>
                </form>
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
