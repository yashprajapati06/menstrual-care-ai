'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { request } from '../journal/api';

export default function LoginPage() {
  const router = useRouter();
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await request(register ? '/auth/register' : '/auth/login', 'POST', {
        email: String(fields.get('email')).trim(),
        password: fields.get('password'),
        ...(register && { name: String(fields.get('name')).trim() }),
      });
      router.replace('/journal');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not sign in. Try again.');
      setBusy(false);
    }
  }

  return (
    <main>
      <header className="site-header">
        <Link className="brand" href="/"><span className="brand-mark" aria-hidden="true">✿</span> Menstrual Care <strong>AI</strong></Link>
      </header>
      <section className="journal">
        <div className="journal-card auth-card">
          <h1>{register ? 'Create an account' : 'Log in to your journal'}</h1>
          <form className="auth-form" key={String(register)} onSubmit={submit} aria-busy={busy}>
            {register && <label>Name<input name="name" autoComplete="name" required maxLength={80} /></label>}
            <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
            <label>Password
              <input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={12} maxLength={128} aria-describedby={register ? 'password-hint' : undefined} />
            </label>
            {register && <p id="password-hint" className="field-hint">Use at least 12 characters.</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="primary" type="submit" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Log in'}</button>
          </form>
          <button className="text-link auth-switch" type="button" disabled={busy} onClick={() => { setRegister(!register); setError(''); }}>
            {register ? 'Already have an account? Log in' : 'New here? Create an account'}
          </button>
        </div>
      </section>
    </main>
  );
}
