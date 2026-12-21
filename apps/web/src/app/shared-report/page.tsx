'use client';

import { useEffect, useState } from 'react';
import { savePdf } from '../download-pdf';

export default function SharedReport() {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    setToken(/^[A-Za-z0-9_-]{43}$/.test(fragment) ? fragment : null);
    setReady(true);
  }, []);

  async function download() {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const response = await fetch('/api/v1/reports/shared-download', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      if (response.status === 404) {
        setError('This report link is invalid, expired or revoked.');
        return;
      }
      await savePdf(response);
      setStatus('PDF download started.');
    } catch {
      setError('Could not download the PDF. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="journal">
      <section className="journal-card auth-card">
        <h1>Shared consultation report</h1>
        {!ready ? <p role="status">Opening report link…</p> : token ? (
          <>
            <p className="field-hint">The sender controls how long this copy can be downloaded.</p>
            <button className="primary" type="button" disabled={busy} onClick={() => void download()}>
              {busy ? 'Preparing PDF…' : 'Download shared PDF'}
            </button>
          </>
        ) : <p role="alert">This report link is incomplete or invalid.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {status && <p className="form-status" role="status">{status}</p>}
      </section>
    </main>
  );
}
