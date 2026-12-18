import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ChevronDown, ChevronUp, Languages, Lock, Mail } from 'lucide-react';
import { api, getErrorMessage } from '../../api/client';
import type { AuthResponseDto } from '../../api/types';
import { defaultRouteForRole, useAuthStore } from '../../store/authStore';
import { Alert, Button, Card, inputClass, labelClass } from '../../components/Ui';

const loginSchema = z.object({
  email: z.string().email('Geçerli bir e-posta adresi girin.'),
  password: z.string().min(1, 'Şifre gereklidir.'),
});

type LoginValues = z.infer<typeof loginSchema>;

const DEMO_ACCOUNTS = [
  { label: 'Süper Admin', email: 'admin@lingua.dev' },
  { label: 'Kurum Müdürü', email: 'director@lingua.dev' },
  { label: 'Öğretmen', email: 'teacher@lingua.dev' },
  { label: 'Öğrenci', email: 'student@lingua.dev' },
  { label: 'Veli', email: 'parent@lingua.dev' },
];

export function LoginPage() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [error, setError] = useState<string | null>(null);
  const [showDemo, setShowDemo] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  async function onSubmit(values: LoginValues) {
    setError(null);
    try {
      const res = await api.post<AuthResponseDto>('/auth/login', values);
      const { accessToken, refreshToken, user } = res.data;
      setAuth(accessToken, refreshToken, user);
      navigate(defaultRouteForRole(user.role), { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Giriş başarısız. Bilgilerinizi kontrol edin.'));
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-50 via-indigo-50/40 to-slate-100 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-sm">
            <Languages className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Lingua SaaS</h1>
          <p className="mt-1 text-sm text-slate-500">
            Çok kiracılı dil kursu yönetim ve öğrenme platformu
          </p>
        </div>

        <Card className="p-6">
          <h2 className="mb-4 text-lg font-semibold text-slate-900">Hesabınıza giriş yapın</h2>
          {error && <Alert className="mb-4">{error}</Alert>}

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
              <label className={labelClass} htmlFor="password">
                Şifre
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className={`${inputClass} pl-9`}
                  {...register('password')}
                />
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>
              )}
            </div>

            <Button type="submit" loading={isSubmitting} className="w-full" size="lg">
              Giriş Yap
            </Button>
          </form>

          <div className="mt-5 border-t border-slate-100 pt-4">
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
        </Card>
      </div>
    </div>
  );
}
