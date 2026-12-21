import { type FormEvent, useEffect, useRef, useState } from 'react';
import { request } from './api';
import { useJournalText } from './language';

type Message = { role: 'user' | 'assistant'; content: string };

export function HealthChat() {
  const t = useJournalText();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (busy || !content) return;
    const question: Message = { role: 'user', content };
    setBusy(true);
    setError('');
    try {
      const { reply } = await request<{ reply: string }>('/health-chat', 'POST', {
        messages: [...messages.slice(-4).map((entry) => ({ ...entry, content: entry.content.slice(0, 650) })), question],
      });
      setMessages((previous) => [...previous, question, { role: 'assistant', content: reply }]);
      setDraft('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t('Could not get a reply. Try again.', 'जवाब नहीं मिल सका। फिर कोशिश करें।'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="journal-card insights-chat" aria-labelledby="health-chat-heading">
      <header>
        <h2 id="health-chat-heading">{t('Health chat', 'स्वास्थ्य चैट')}</h2>
        <p className="field-hint">{t('Ask general health questions and follow-ups. This chat provides health education.', 'स्वास्थ्य के बारे में सामान्य सवाल और उनसे जुड़े अगले सवाल पूछें। यह चैट स्वास्थ्य की सामान्य जानकारी देती है।')}</p>
      </header>
      <div className="insights-chat-body" role="log" aria-label={t('Health conversation', 'स्वास्थ्य बातचीत')} ref={log}>
        {messages.length === 0 && <div className="insights-help-reply">
          <span className="ai-insights-mark" aria-hidden="true">✦</span>
          <p>{t('What would you like to know about your health?', 'आप स्वास्थ्य के बारे में क्या जानना चाहते हैं?')}</p>
        </div>}
        {messages.map(({ role, content }, index) => (
          <div className="insights-help-turn" key={index}>
            <p className={role === 'user' ? 'insights-help-user' : 'health-chat-answer'}>
              <strong className="insights-reply-source">{role === 'user' ? t('You', 'आप') : t('Health assistant', 'स्वास्थ्य सहायक')}</strong>
              {content}
            </p>
          </div>
        ))}
      </div>
      <form className="insights-composer" onSubmit={send} aria-busy={busy}>
        <label>{t('Question', 'सवाल')}<textarea rows={2} maxLength={800} value={draft} readOnly={busy} ref={input}
          onChange={(event) => setDraft(event.target.value)} /></label>
        <button className="primary" type="submit" disabled={busy || !draft.trim()}>{busy ? t('Answering…', 'जवाब तैयार हो रहा है…') : t('Send', 'भेजें')}</button>
      </form>
      {busy && <p role="status">{t('Preparing a reply…', 'जवाब तैयार हो रहा है…')}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {messages.length > 0 && <button className="text-link health-chat-reset" type="button" disabled={busy}
        onClick={() => { setMessages([]); setDraft(''); setError(''); input.current?.focus(); }}>{t('New chat', 'नई चैट')}</button>}
    </section>
  );
}
