import { useEffect, useState } from 'react';
import { savePdf } from '../download-pdf';
import { formatDate } from './dates';
import { request, type Period } from './api';
import type { Entry } from './daily-symptoms';
import type { Observation } from './observations';
import { ShareReport } from './share-report';
import { useJournalText } from './language';

type Dates = { start_date: string; end_date: string };
type Counts = { periods: number; symptoms: number; daily_flow: number };

function recentDates(days: number): Dates {
  const today = new Date();
  const calendarDay = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const end_date = calendarDay.toISOString().slice(0, 10);
  calendarDay.setUTCDate(calendarDay.getUTCDate() - days + 1);
  return { start_date: calendarDay.toISOString().slice(0, 10), end_date };
}

export function ReportDownload({ active, onExpired, periods, entries, observations }: {
  active: boolean;
  onExpired: () => void;
  periods: Period[];
  entries: Entry[];
  observations: Observation[];
}) {
  const t = useJournalText();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [range, setRange] = useState('all');
  const [custom, setCustom] = useState<Dates>({ start_date: '', end_date: '' });
  const [preview, setPreview] = useState<{ query: string; periods: Period[]; entries: Entry[]; observations: Observation[]; counts?: Counts }>();
  const [notes, setNotes] = useState('');
  const [includeNotes, setIncludeNotes] = useState(false);
  const includedNotes = includeNotes ? notes.trim() : '';
  const dates = range === 'all' ? undefined : range === 'custom' ? custom : recentDates(Number(range));
  const valid = !dates || Boolean(dates.start_date && dates.end_date && dates.start_date <= dates.end_date);
  const query = dates ? '?' + new URLSearchParams(dates).toString() : '';
  const current = preview?.query === query && preview.periods === periods && preview.entries === entries
    && preview.observations === observations;
  const counts = current ? preview.counts : undefined;
  const rangeLabel = dates && valid ? formatDate(dates.start_date) + ' to ' + formatDate(dates.end_date) : 'All history';

  useEffect(() => {
    if (!active || !valid) return;
    let current = true;
    request<Counts>('/reports/consultation-preview' + query)
      .then((counts) => { if (current) setPreview({ query, periods, entries, observations, counts }); })
      .catch(() => { if (current) setPreview({ query, periods, entries, observations }); });
    return () => { current = false; };
  }, [active, query, valid, periods, entries, observations]);

  async function download() {
    setBusy(true);
    setMessage('');
    setFailed(false);
    try {
      const response = await fetch('/api/v1/reports/consultation.pdf' + (includedNotes ? '' : query), {
        cache: 'no-store',
        ...(includedNotes && {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...dates, appointment_notes: includedNotes }),
        }),
      });
      if (response.status === 401) {
        onExpired();
        return;
      }
      await savePdf(response);
      setMessage('PDF download started.');
    } catch {
      setFailed(true);
      setMessage('Could not download the PDF. Check the local server and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="consultation-report" className="journal-card journal-section" aria-labelledby="report-heading">
      <h2 id="report-heading">{t('Consultation report', 'डॉक्टर के लिए रिपोर्ट')}</h2>
      <p className="field-hint">Download a PDF of your saved period history, daily symptoms and cycle patterns to bring to an appointment.</p>
      <div className="report-editor">
      <div className="report-range">
        <label>{t('Report date range', 'रिपोर्ट की तारीखें')}
          <select value={range} onChange={(event) => { setRange(event.target.value); setPreview(undefined); setMessage(''); }}>
            <option value="all">All history</option><option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option><option value="custom">Custom dates</option>
          </select>
        </label>
        {range === 'custom' && <div className="journal-grid">
          <label>Report start date<input type="date" value={custom.start_date} onChange={(event) => { setCustom({ ...custom, start_date: event.target.value }); setPreview(undefined); }} /></label>
          <label>Report end date<input type="date" value={custom.end_date} onChange={(event) => { setCustom({ ...custom, end_date: event.target.value }); setPreview(undefined); }} /></label>
        </div>}
        <p role="status" className="field-hint">{!valid ? 'Choose a start and end date in order.' :
          counts ? <><strong>{rangeLabel}</strong> · {counts.periods} period records · {counts.symptoms} symptom entries · {counts.daily_flow} daily flow entries</> :
          current ? 'Could not load the preview. Refresh and try again.' : 'Loading report preview…'}</p>
      </div>
      <div className="appointment-notes">
        <label>{t('Appointment notes', 'अपॉइंटमेंट के लिए नोट्स')}
          <textarea rows={3} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </label>
        <label className="consent-check"><input type="checkbox" checked={includeNotes} onChange={(event) => setIncludeNotes(event.target.checked)} />
          {t('Include notes in downloaded and shared PDFs', 'डाउनलोड और शेयर की गई PDF में नोट्स शामिल करें')}
        </label>
        <p className="field-hint">{t('Notes stay on this page until you include them in a PDF.', 'नोट्स PDF में शामिल करने तक इसी पेज पर रहते हैं।')}</p>
      </div>
      </div>
      <button className="primary" type="button" disabled={busy || !valid || !counts} onClick={() => void download()}>
        {busy ? t('Preparing PDF…', 'PDF बन रही है…') : t('Download consultation PDF', 'रिपोर्ट की PDF डाउनलोड करें')}
      </button>
      {message && <p className={failed ? 'form-error' : 'form-status'} role={failed ? 'alert' : 'status'}>{message}</p>}
      <ShareReport active={active} onExpired={onExpired} dates={dates} canCreate={valid && !!counts} rangeLabel={rangeLabel} notes={includedNotes} />
    </section>
  );
}
