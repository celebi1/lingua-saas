import { useEffect, useState } from 'react';
import { api, getErrorMessage } from '../api/client';
import { Alert, Button, Modal, inputClass, labelClass } from './Ui';

export function ChangePasswordModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (open) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError(null);
      setSuccess(false);
    }
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(false);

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
      await api.post('/auth/change-password', { currentPassword, newPassword });
      setSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(getErrorMessage(err, 'Şifre değiştirilemedi.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Şifre Değiştir" maxWidth="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {error && <Alert>{error}</Alert>}
        {success && (
          <Alert tone="emerald">Şifreniz başarıyla güncellendi.</Alert>
        )}

        <div>
          <label className={labelClass} htmlFor="cp-current">
            Mevcut Şifre
          </label>
          <input
            id="cp-current"
            type="password"
            autoComplete="current-password"
            required
            className={inputClass}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="cp-new">
            Yeni Şifre
          </label>
          <input
            id="cp-new"
            type="password"
            autoComplete="new-password"
            required
            minLength={6}
            placeholder="En az 6 karakter"
            className={inputClass}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="cp-confirm">
            Yeni Şifre (Tekrar)
          </label>
          <input
            id="cp-confirm"
            type="password"
            autoComplete="new-password"
            required
            minLength={6}
            className={inputClass}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            {success ? 'Kapat' : 'İptal'}
          </Button>
          <Button type="submit" loading={saving}>
            Şifreyi Güncelle
          </Button>
        </div>
      </form>
    </Modal>
  );
}
