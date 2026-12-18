import { useEffect, useState } from 'react';
import { api, getErrorMessage } from '../api/client';
import type { UserDto } from '../api/types';
import { useAuthStore } from '../store/authStore';
import { Alert, Button, Modal, formatDateTime, inputClass, labelClass } from './Ui';
import { formatTrPhone, normalizeTrPhoneOrEmpty } from './phoneMask';

export function PreferencesModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(false);
  const [emailOptIn, setEmailOptIn] = useState(true);
  const [pushOptIn, setPushOptIn] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (open && user) {
      setPhoneNumber(formatTrPhone(user.phoneNumber ?? user.phone ?? ''));
      setSmsOptIn(Boolean(user.smsOptIn));
      setEmailOptIn(user.emailOptIn ?? true);
      setPushOptIn(user.pushOptIn ?? true);
      setError(null);
      setSuccess(false);
    }
  }, [open, user]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      const res = await api.put<UserDto>('/auth/me/preferences', {
        phoneNumber: normalizeTrPhoneOrEmpty(phoneNumber),
        smsOptIn,
        emailOptIn,
        pushOptIn,
      });
      useAuthStore.getState().setUser(res.data);
      setSuccess(true);
    } catch (err) {
      setError(getErrorMessage(err, 'Tercihler kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Bildirim Tercihleri" maxWidth="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {success && <Alert tone="emerald">İletişim ve bildirim tercihleriniz güncellendi.</Alert>}

        <div>
          <label className={labelClass} htmlFor="pref-phone">
            Telefon Numarası
          </label>
          <input
            id="pref-phone"
            type="tel"
            inputMode="tel"
            className={inputClass}
            placeholder="0 (5XX) XXX XX XX"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(formatTrPhone(e.target.value))}
          />
          <p className="mt-1 text-[11px] text-slate-500">
            SMS bildirimlerinin iletileceği cep telefonu numaranız.
          </p>
        </div>

        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <label className="flex cursor-pointer items-start justify-between gap-3">
            <div>
              <span className="block text-sm font-medium text-slate-900">SMS İzni</span>
              <span className="block text-xs text-slate-500">
                Devamsızlık, ödeme ve sınav bilgilendirmelerini SMS ile al
              </span>
            </div>
            <input
              type="checkbox"
              checked={smsOptIn}
              onChange={(e) => setSmsOptIn(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
          </label>

          <div className="border-t border-slate-200/70" />

          <label className="flex cursor-pointer items-start justify-between gap-3">
            <div>
              <span className="block text-sm font-medium text-slate-900">E-posta İzni</span>
              <span className="block text-xs text-slate-500">
                Haftalık özet ve bilgilendirmeleri e-posta ile al
              </span>
            </div>
            <input
              type="checkbox"
              checked={emailOptIn}
              onChange={(e) => setEmailOptIn(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
          </label>

          <div className="border-t border-slate-200/70" />

          <label className="flex cursor-pointer items-start justify-between gap-3">
            <div>
              <span className="block text-sm font-medium text-slate-900">Push Bildirim İzni</span>
              <span className="block text-xs text-slate-500">
                Uygulama içi ve anlık bildirimleri al
              </span>
            </div>
            <input
              type="checkbox"
              checked={pushOptIn}
              onChange={(e) => setPushOptIn(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
          </label>
        </div>

        {user?.smsConsentUpdatedAtUtc && (
          <p className="text-[11px] text-slate-400">
            Son SMS izin güncellemesi: {formatDateTime(user.smsConsentUpdatedAtUtc)}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>
            {success ? 'Kapat' : 'İptal'}
          </Button>
          <Button type="submit" loading={saving}>
            Kaydet
          </Button>
        </div>
      </form>
    </Modal>
  );
}
