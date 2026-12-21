import { type FormEvent, useEffect, useRef, useState } from 'react';
import { request } from './api';
import { useJournalText } from './language';

const helpTopics = {
  estimate: {
    en: 'The date range uses gaps between your saved period starts. The journal needs at least four starts. It may skip the estimate if those gaps vary widely.',
    hi: 'तारीखों की रेंज आपके सेव किए गए पीरियड की शुरुआत के बीच के अंतर से बनती है। कम से कम चार शुरुआत चाहिए। अंतर बहुत बदलें तो अनुमान उपलब्ध नहीं होता।',
    href: '#cycle-calendar', label: ['Open Calendar', 'कैलेंडर खोलें'],
  },
  calendar: {
    en: 'Select a date in Calendar to see that day’s saved entries. Use Jump to month to find an older date.',
    hi: 'उस दिन के रिकॉर्ड देखने के लिए कैलेंडर में तारीख चुनें। पुरानी तारीख के लिए Jump to month इस्तेमाल करें।',
    href: '#cycle-calendar', label: ['Open Calendar', 'कैलेंडर खोलें'],
  },
  logging: {
    en: 'Open Daily Log, choose a date, select any flow, mood or symptom entries, then choose Save Log.',
    hi: 'डेली लॉग खोलें, तारीख चुनें, फ्लो, मूड या लक्षण चुनें और लॉग सेव करें।',
    href: '#symptoms', label: ['Open Daily Log', 'डेली लॉग खोलें'],
  },
  privacy: {
    en: 'Turn on Discreet mode under Privacy to hide saved details on Today in this browser. You can revoke a consultation share link from Reports.',
    hi: 'इस ब्राउज़र की आज वाली स्क्रीन पर सेव जानकारी छिपाने के लिए गोपनीय मोड चालू करें। Reports से रिपोर्ट शेयर लिंक रद्द कर सकते हैं।',
    href: '#privacy-settings', label: ['Open Privacy', 'गोपनीयता खोलें'],
  },
  export: {
    en: 'Choose Download my data in Privacy for a PDF copy of your journal. Reports also offers a CSV of the current analytics view.',
    hi: 'जर्नल की PDF कॉपी के लिए गोपनीयता में Download my data चुनें। Reports में वर्तमान आँकड़ों की CSV भी मिलती है।',
    href: '#privacy-settings', label: ['Open Privacy', 'गोपनीयता खोलें'],
  },
  faq: {
    en: 'I can help you find journal features. Try a question about Calendar, cycle estimates, Daily Log, privacy or data downloads.',
    hi: 'मैं जर्नल के फीचर ढूँढने में मदद कर सकता हूँ। कैलेंडर, साइकिल अनुमान, डेली लॉग, गोपनीयता या डेटा डाउनलोड के बारे में पूछें।',
    href: '#profile-faq', label: ['Open Help & FAQ', 'मदद और आम सवाल खोलें'],
  },
} as const;

type Topic = keyof typeof helpTopics;
type HelpResponse = { topic: Topic; gemini_reply?: string; gemini_unavailable?: boolean; summary_included?: boolean };
type CycleSummary = { cycle_day: number; average_cycle_days: number | null; average_period_days: number | null };

export function InsightsHelpChat({ cycleSummary }: { cycleSummary: CycleSummary | null }) {
  const t = useJournalText();
  const [geminiAvailable, setGeminiAvailable] = useState(false);
  const [summaryAvailable, setSummaryAvailable] = useState(false);
  const [consentedSummary, setConsentedSummary] = useState('');
  const [useGemini, setUseGemini] = useState(false);
  const [message, setMessage] = useState('');
  const [turns, setTurns] = useState<({ id: number; message: string } & HelpResponse)[]>([]);
  const nextId = useRef(0);
  const chatBody = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const summaryKey = cycleSummary ? JSON.stringify(cycleSummary) : '';
  const shareSummary = Boolean(useGemini && summaryAvailable && summaryKey && consentedSummary === summaryKey);
  useEffect(() => {
    let active = true;
    request<{ gemini_available: boolean; cycle_summary_available: boolean }>('/journal-help/status')
      .then((result) => {
        if (!active) return;
        setGeminiAvailable(result.gemini_available);
        setSummaryAvailable(result.cycle_summary_available);
      })
      .catch(() => { /* Local replies remain available. */ });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const body = chatBody.current;
    if (turns.length && body) body.scrollTop = body.scrollHeight;
  }, [turns]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = message.trim();
    if (!text || busy) return;
    setBusy(true);
    setError('');
    setConsentedSummary('');
    try {
      const reply = await request<HelpResponse>('/journal-help', 'POST', {
        message: text, use_gemini: useGemini, language: t('en', 'hi'),
        ...(shareSummary && { cycle_summary: cycleSummary }),
      });
      const id = ++nextId.current;
      setTurns((previous) => [...previous.slice(-9), { id, message: text, ...reply }]);
      setMessage('');
    } catch {
      setError(t('Could not load a reply. Try sending again.', 'जवाब नहीं खुल सका। दोबारा भेजें।'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="journal-card insights-chat" aria-labelledby="insights-chat-heading">
      <header>
        <h2 id="insights-chat-heading">{t('Journal help chat', 'जर्नल मदद चैट')}</h2>
        <p className="field-hint">{t('Help with using your journal.', 'जर्नल इस्तेमाल करने में मदद।')}</p>
      </header>
      <div className="insights-chat-body" ref={chatBody}>
        <div className="insights-help-reply">
          <span className="ai-insights-mark" aria-hidden="true">✦</span>
          <p>{t('Ask how to log an entry, find an estimate or download your data.', 'एंट्री लॉग करने, अनुमान देखने या डेटा डाउनलोड करने के बारे में पूछें।')}</p>
        </div>
        <div role="log" aria-label={t('Chat messages', 'चैट संदेश')}>
          {turns.map(({ id, message: sent, topic, gemini_reply, gemini_unavailable, summary_included }) => {
            const reply = helpTopics[topic];
            return <div className="insights-help-turn" key={id}>
              <p className="insights-help-user">{sent}</p>
              <div className="insights-help-reply">
                <span className="ai-insights-mark" aria-hidden="true">✦</span>
                <p>
                  {gemini_reply && <strong className="insights-reply-source">{summary_included ?
                    t('Gemini · cycle summary included', 'Gemini · साइकिल का सार शामिल है') : 'Gemini'}</strong>}
                  {gemini_unavailable && <strong className="insights-reply-source">{t('Gemini unavailable. Showing local help.', 'Gemini उपलब्ध नहीं है। स्थानीय जवाब दिखाया गया है।')}</strong>}
                  {gemini_reply || t(reply.en, reply.hi)} <a className="text-link" href={reply.href}>{t(reply.label[0], reply.label[1])}</a>
                </p>
              </div>
            </div>;
          })}
        </div>
      </div>
      <form className="insights-composer" onSubmit={submit}>
        {geminiAvailable && <div className="insights-gemini-opt-in">
          <label className="reminder-opt-in">
            <input type="checkbox" checked={useGemini} disabled={busy} onChange={(event) => {
              setUseGemini(event.target.checked);
              setConsentedSummary('');
            }}
              aria-describedby="insights-gemini-description" />
            {t('Use Gemini (18+)', 'Gemini इस्तेमाल करें (18+)')}
          </label>
          <p id="insights-gemini-description">{t('Google receives a generic help topic. Your typed message stays on this device.', 'Google को सामान्य मदद का विषय भेजा जाता है। आपका लिखा संदेश इसी डिवाइस पर रहता है।')}</p>
          {useGemini && (summaryAvailable && cycleSummary ? (
            <fieldset className="insights-summary-consent" disabled={busy}>
              <legend>{t('Optional cycle summary', 'वैकल्पिक साइकिल सार')}</legend>
              <ul id="insights-summary-preview">
                <li>{t('Cycle day', 'साइकिल का दिन')}: {cycleSummary.cycle_day}</li>
                {cycleSummary.average_cycle_days !== null && <li>{t('Average cycle length', 'औसत साइकिल अवधि')}: {cycleSummary.average_cycle_days} {t('days', 'दिन')}</li>}
                {cycleSummary.average_period_days !== null && <li>{t('Average period duration', 'औसत पीरियड अवधि')}: {cycleSummary.average_period_days} {t('days', 'दिन')}</li>}
              </ul>
              <label className="reminder-opt-in">
                <input type="checkbox" checked={shareSummary} aria-describedby="insights-summary-preview"
                  onChange={(event) => setConsentedSummary(event.target.checked ? summaryKey : '')} />
                {t('Share these values with Gemini for this reply', 'इस जवाब के लिए ये आँकड़े Gemini के साथ शेयर करें')}
              </label>
              <p>{t('Private notes, exact dates and account details stay on this device.', 'निजी नोट्स, सटीक तारीखें और अकाउंट की जानकारी इसी डिवाइस पर रहती हैं।')}</p>
            </fieldset>
          ) : <p>{summaryAvailable ?
            t('Log a period to enable cycle summary sharing.', 'साइकिल का सार शेयर करने के लिए पीरियड दर्ज करें।') :
            t('Cycle summary sharing requires a paid Gemini setup.', 'साइकिल का सार शेयर करने के लिए पेड Gemini सेटअप चाहिए।')}</p>)}
        </div>}
        <label>{t('Message', 'संदेश')}<textarea rows={2} maxLength={400} value={message} disabled={busy}
          onChange={(event) => setMessage(event.target.value)} /></label>
        <button className="primary" type="submit" disabled={busy || !message.trim()}>{busy ? t('Sending…', 'भेज रहे हैं…') : t('Send', 'भेजें')}</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
