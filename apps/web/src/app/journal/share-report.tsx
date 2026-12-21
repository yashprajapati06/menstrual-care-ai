import { type FormEvent, useEffect, useState } from 'react';
import { ApiError, request } from './api';

type Share = { id: number; created_at: number; expires_at: number; revoked_at: number | null; download_count: number; last_download_at: number | null };
type Issued = Share & { token: string; share_url: string };
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

export function ShareReport({ active, onExpired, dates, canCreate, rangeLabel, notes }: {
  active: boolean;
  onExpired: () => void;
  dates?: { start_date: string; end_date: string };
  canCreate: boolean;
  rangeLabel: string;
  notes: string;
}) {
  const [shares, setShares] = useState<Share[]>([]);
  const [issued, setIssued] = useState<{ id: number; url: string }>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [now, setNow] = useState(() => Date.now() / 1000);

  useEffect(() => {
    if (!active) return;
    let current = true;
    setLoading(true);
    setNow(Date.now() / 1000);
    request<Share[]>('/reports/shares')
      .then((rows) => { if (current) { setShares(rows); setError(''); } })
      .catch(() => { if (current) setError('Could not load share links. Refresh to try again.'); })
      .finally(() => { if (current) setLoading(false); });
    const timer = window.setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => { current = false; window.clearInterval(timer); };
  }, [active]);

  function showError(failure: unknown) {
    if (failure instanceof ApiError && failure.status === 401) onExpired();
    else setError(failure instanceof Error ? failure.message : 'Could not update report sharing.');
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCreate) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const { token, share_url: url, ...share } = await request<Issued>('/reports/shares', 'POST', {
        expires_in_minutes: Number(fields.get('expiry')),
        consent: fields.get('consent') === 'on',
        ...dates,
        appointment_notes: notes,
      });
      setShares((previous) => [share, ...previous]);
      setIssued({ id: share.id, url });
      form.reset();
      setStatus('Share link created.');
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: number) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await request('/reports/shares/' + id, 'DELETE');
      setShares((previous) => previous.map((share) => share.id === id ? { ...share, revoked_at: Date.now() / 1000 } : share));
      setIssued((link) => link?.id === id ? undefined : link);
      setStatus('Access revoked.');
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  const visibleLink = issued && shares.some((share) => share.id === issued.id && share.expires_at > now && !share.revoked_at) ? issued.url : undefined;
  const localLink = visibleLink && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(visibleLink).hostname);

  return (
    <div className="report-sharing">
      <h3>Share a copy with your doctor</h3>
      {canCreate && <p className="field-hint">Date range for this copy: <strong>{rangeLabel}</strong></p>}
      <p className="field-hint">Anyone with the link can download this copy until it expires or you revoke it.</p>
      <form onSubmit={create}>
        <label>Link expires after
          <select name="expiry" defaultValue="1440"><option value="15">15 minutes</option><option value="60">1 hour</option><option value="1440">24 hours</option></select>
        </label>
        <label className="consent-check"><input type="checkbox" name="consent" required /> I agree to share a copy of my consultation PDF with anyone who has this link.</label>
        <button className="secondary" type="submit" disabled={busy || loading || !canCreate}>Create share link</button>
      </form>
      {visibleLink && <div className="share-link">
        {localLink && <p className="field-hint">This link opens on this device. Links for other devices require a hosted report address.</p>}
        <label>Share link. Copy it before leaving this page.<input readOnly value={visibleLink} onFocus={(event) => event.currentTarget.select()} /></label>
        <button className="secondary" type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(visibleLink); setStatus('Link copied.'); }
          catch { setStatus('Select the link above and copy it manually.'); }
        }}>Copy link</button>
      </div>}
      <div className="hero-actions">
        <h4>Share links</h4>
        <button type="button" className="text-link" disabled={busy || loading} onClick={async () => {
          setBusy(true);
          setError('');
          try { setShares(await request<Share[]>('/reports/shares')); }
          catch (failure) { showError(failure); }
          finally { setBusy(false); }
        }}>Refresh activity</button>
      </div>
      {loading ? <p role="status">Loading share links…</p> : (
        <ul className="period-history">
          {shares.map((share) => {
            const active = !share.revoked_at && share.expires_at > now;
            return <li key={share.id}>
              <strong>Created {dateTime.format(share.created_at * 1000)}</strong>
              <span>{share.revoked_at ? 'Revoked' : active ? 'Expires ' + dateTime.format(share.expires_at * 1000) : 'Expired'}</span>
              <span>{share.download_count} {share.download_count === 1 ? 'download' : 'downloads'}
                {share.last_download_at ? ' · Last requested ' + dateTime.format(share.last_download_at * 1000) : ''}</span>
              {active && <button type="button" className="text-link" disabled={busy} onClick={() => void revoke(share.id)}>Revoke access</button>}
            </li>;
          })}
        </ul>
      )}
      {!loading && !shares.length && !error && <p className="field-hint">No share links yet.</p>}
      {!!shares.length && <p className="field-hint">Revoking a link blocks future downloads. Copies already downloaded remain with the recipient.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {status && <p className="form-status" role="status">{status}</p>}
    </div>
  );
}
