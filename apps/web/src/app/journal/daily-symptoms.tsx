import { type Dispatch, type FormEvent, type SetStateAction, useState } from 'react';
import { ApiError, request } from './api';
import { formatDate } from './dates';
import { useJournalText } from './language';

export const symptoms = {
  cramps: 'Cramps', headache: 'Headache', fatigue: 'Fatigue',
  bloating: 'Bloating', spotting: 'Spotting', mood_changes: 'Mood changes',
};
export type Entry = {
  log_date: string;
  symptom: keyof typeof symptoms;
  severity: 'mild' | 'moderate' | 'severe';
};

export const severityOptions = ['mild', 'moderate', 'severe'] as const;
const symptomOptions = Object.entries(symptoms);

export function mergeSymptoms(previous: Entry[], saved: Entry[]) {
  const keys = new Set(saved.map((entry) => entry.log_date + entry.symptom));
  return [...previous.filter((item) => !keys.has(item.log_date + item.symptom)), ...saved]
    .sort((a, b) => b.log_date.localeCompare(a.log_date) || a.symptom.localeCompare(b.symptom));
}

export function DailySymptoms({ onExpired, entries, setEntries, loading, historyError }: {
  onExpired: () => void;
  entries: Entry[];
  setEntries: Dispatch<SetStateAction<Entry[]>>;
  loading: boolean;
  historyError: string;
}) {
  const t = useJournalText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterSymptom, setFilterSymptom] = useState('');
  const [editing, setEditing] = useState<Entry | null>(null);
  const filtered = entries.filter((entry) =>
    (!filterDate || entry.log_date === filterDate) && (!filterSymptom || entry.symptom === filterSymptom));

  function updateEntries(saved: Entry[]) {
    setEntries((previous) => mergeSymptoms(previous, saved));
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>, entry: Entry) {
    event.preventDefault();
    const severity = new FormData(event.currentTarget).get('severity');
    setBusy(true);
    setError('');
    setStatus('');
    try {
      updateEntries([await request<Entry>('/symptoms/' + entry.log_date + '/' + entry.symptom, 'PUT', { severity })]);
      setEditing(null);
      setStatus(t('Severity updated.', 'तीव्रता बदल दी गई।'));
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error ? failure.message : 'Unable to update severity.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(entry: Entry) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await request('/symptoms/' + entry.log_date + '/' + entry.symptom, 'DELETE');
      setEntries((previous) => previous.filter((item) => item.log_date !== entry.log_date || item.symptom !== entry.symptom));
      setStatus('Symptom removed.');
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error ? failure.message : 'Unable to remove symptom.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="journal-card journal-section" aria-labelledby="symptom-history-heading">
          <h2 id="symptom-history-heading">{t('Symptom history', 'लक्षणों का रिकॉर्ड')}</h2>
          <div className="symptom-options">
            <label>Filter by date<input type="date" value={filterDate} onChange={(event) => { setFilterDate(event.target.value); setEditing(null); }} /></label>
            <label>Filter by symptom<select value={filterSymptom} onChange={(event) => { setFilterSymptom(event.target.value); setEditing(null); }}>
              <option value="">All symptoms</option>
              {symptomOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
          </div>
          {loading ? <p role="status">Loading symptoms…</p> : historyError ? <p role="alert">{historyError}</p> : filtered.length ? (
            <ul className="period-history">
              {filtered.map((entry) => (
                <li key={entry.log_date + entry.symptom}>
                  <strong>{symptoms[entry.symptom]} · {formatDate(entry.log_date)}</strong>
                  <span className="severity">{entry.severity}</span>
                  {editing?.log_date === entry.log_date && editing.symptom === entry.symptom ? (
                    <form onSubmit={(event) => void saveEdit(event, entry)}>
                      <label>New severity<select name="severity" defaultValue={entry.severity}>
                        {severityOptions.map((severity) => <option key={severity} value={severity}>{severity}</option>)}
                      </select></label>
                      <div className="hero-actions">
                        <button type="submit" className="secondary" disabled={busy}>Save severity</button>
                        <button type="button" className="text-link" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
                      </div>
                    </form>
                  ) : <div className="hero-actions">
                    <button type="button" className="text-link" disabled={busy} onClick={() => { setEditing(entry); setStatus(''); setError(''); }}>Edit severity</button>
                    <button className="text-link symptom-remove" type="button" disabled={busy} onClick={() => void remove(entry)}>Remove<span className="visually-hidden"> {symptoms[entry.symptom]} on {formatDate(entry.log_date)}</span></button>
                  </div>}
                </li>
              ))}
            </ul>
          ) : !error && <p className="field-hint">{filterDate || filterSymptom ? 'No symptoms match these filters.' : 'Your saved symptoms will appear here.'}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {status && <p className="form-status" role="status">{status}</p>}
    </section>
  );
}
