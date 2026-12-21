import { type FormEvent, useState } from 'react';
import { savePdf } from '../download-pdf';
import { ApiError, request } from './api';
import { useJournalText } from './language';

export function PrivacySettings({ onDeleted, onExpired, discreet, onDiscreetChange }: {
  onDeleted: () => void; onExpired: () => void; discreet: boolean; onDiscreetChange: (enabled: boolean) => void;
}) {
  const t = useJournalText();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  async function exportData() {
    setBusy('export');
    setError('');
    setStatus('');
    try {
      const response = await fetch('/api/v1/privacy/export.pdf', { cache: 'no-store' });
      if (response.status === 401) {
        onExpired();
        return;
      }
      await savePdf(response, 'menstrual-care-data.pdf');
      setStatus('PDF download started.');
    } catch {
      setError('Could not export your data. Try again.');
    } finally {
      setBusy(null);
    }
  }

  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy('delete');
    setError('');
    setStatus('');
    try {
      await request('/privacy/account', 'DELETE', { password: fields.get('password') });
      onDeleted();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error ? failure.message : 'Could not delete the account. Try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section id="privacy-settings" className="journal-card profile-card profile-privacy" aria-labelledby="privacy-heading">
      <h2 id="privacy-heading">{t('Privacy', 'गोपनीयता')}</h2>
      <div className="discreet-setting">
        <label className="reminder-opt-in">
          <input type="checkbox" checked={discreet} aria-describedby="discreet-description"
            onChange={(event) => onDiscreetChange(event.target.checked)} />
          {t('Discreet mode', 'गोपनीय मोड')}
        </label>
        <p id="discreet-description" className="field-hint">{t(
          'Hide saved details on Today in this browser. You can still log entries and view records in other tabs.',
          'इस ब्राउज़र में आज की स्क्रीन पर सेव की गई जानकारी छिपाएँ। आप नई जानकारी सेव कर सकते हैं और दूसरे टैब में रिकॉर्ड देख सकते हैं।',
        )}</p>
      </div>
      <div className="journal-grid">
        <div>
          <h3>Export your data</h3>
          <p className="field-hint">Download a PDF with your account details, period history, daily logs and share link history.</p>
          <button className="secondary" type="button" disabled={busy !== null} onClick={() => void exportData()}>
            {busy === 'export' ? 'Preparing PDF…' : 'Download my data'}
          </button>
        </div>
        <div>
          <h3>Delete your account</h3>
          <p className="field-hint">Permanently deletes your account, periods, symptoms, sessions and shared copies from this app. Existing links stop working. Copies already downloaded remain with the recipient.</p>
          {confirming ? (
            <form onSubmit={deleteAccount}>
              <label>Confirm with your password
                <input type="password" name="password" autoComplete="current-password" required maxLength={128} />
              </label>
              <div className="hero-actions">
                <button className="danger-button" type="submit" disabled={busy !== null}>
                  {busy === 'delete' ? 'Deleting…' : 'Permanently delete account'}
                </button>
                <button className="secondary" type="button" disabled={busy !== null} onClick={() => { setConfirming(false); setError(''); }}>Cancel</button>
              </div>
            </form>
          ) : (
            <button className="danger-button" type="button" disabled={busy !== null} onClick={() => { setConfirming(true); setStatus(''); setError(''); }}>Delete account</button>
          )}
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {status && <p className="form-status" role="status">{status}</p>}
    </section>
  );
}
