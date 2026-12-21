import { type FormEvent, useState } from 'react';
import { type Entry, severityOptions, symptoms } from './daily-symptoms';
import { localDate } from './dates';
import { useJournalText } from './language';
import { flowOptions, moodOptions, options, type Observation } from './observations';

type Symptom = Entry['symptom'];
type Severity = Entry['severity'];
export type DailyLogChanges = Partial<Pick<Observation, 'flow' | 'mood' | 'notes'>> & {
  symptoms?: Partial<Record<Symptom, Severity | null>>;
};

function LogChips({ label, values, selected, onPick }: {
  label: string; values: string[]; selected: string | null; onPick: (value: string | null) => void;
}) {
  return (
    <fieldset className="daily-log-card">
      <legend>{label}</legend>
      <div className="daily-log-chips">{values.map((value) => (
        <button key={value} type="button" aria-pressed={selected === value}
          onClick={() => onPick(selected === value ? null : value)}>{value[0].toUpperCase() + value.slice(1)}</button>
      ))}</div>
    </fieldset>
  );
}

export function DailyLog({ initialDate, entries, observations, ready, loadError, onSave }: {
  initialDate: string;
  entries: Entry[];
  observations: Observation[];
  ready: boolean;
  loadError?: string;
  onSave: (date: string, changes: DailyLogChanges) => Promise<void>;
}) {
  const t = useJournalText();
  const [date, setDate] = useState(initialDate || localDate);
  const [draft, setDraft] = useState<DailyLogChanges>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const observation = observations.find(({ log_date }) => log_date === date);
  const selected = new Map(entries.filter(({ log_date }) => log_date === date).map((entry) => [entry.symptom, entry.severity]));
  for (const [symptom, severity] of Object.entries(draft.symptoms ?? {})) {
    if (severity === null) selected.delete(symptom as Symptom);
    else selected.set(symptom as Symptom, severity);
  }
  const flow = draft.flow === undefined ? observation?.flow ?? null : draft.flow;
  const mood = draft.mood === undefined ? observation?.mood ?? null : draft.mood;
  function changeSymptom(symptom: Symptom, severity: Severity | null) {
    setFeedback(undefined);
    setDraft((previous) => ({ ...previous, symptoms: { ...previous.symptoms, [symptom]: severity } }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy || !date) return;
    if (!Object.keys(draft).length) {
      setFeedback({ error: true, text: t('Make a change before saving.', 'सेव करने से पहले कोई बदलाव करें।') });
      return;
    }
    setBusy(true);
    setFeedback(undefined);
    try {
      await onSave(date, draft);
      setDraft({});
      setFeedback({ error: false, text: t('Daily log saved.', 'डेली लॉग सेव हो गया।') });
    } catch (error) {
      setFeedback({ error: true, text: error instanceof Error ? error.message : 'Could not save the log.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="journal-card journal-section daily-log" aria-labelledby="symptom-heading">
      <h2 id="symptom-heading">{t('Daily log', 'डेली लॉग')}</h2>
      <form onSubmit={submit} aria-busy={busy}>
        <label className="daily-log-date">{t('Log date', 'लॉग की तारीख')}
          <input type="date" value={date} disabled={busy} required onChange={(event) => {
            setDate(event.target.value); setDraft({}); setFeedback(undefined);
          }} />
        </label>
        {!ready ? <p role={loadError ? 'alert' : 'status'}>{loadError || t('Loading saved entries…', 'सेव की गई जानकारी खुल रही है…')}</p> : (
          <fieldset className="daily-log-fields" disabled={busy || !date}>
            <legend className="visually-hidden">{t('Log details', 'लॉग की जानकारी')}</legend>
            <LogChips label={t('Flow', 'फ्लो')} values={flowOptions} selected={flow}
              onPick={(value) => { setDraft({ ...draft, flow: value }); setFeedback(undefined); }} />
            <LogChips label={t('Mood', 'मूड')} values={moodOptions} selected={mood}
              onPick={(value) => { setDraft({ ...draft, mood: value }); setFeedback(undefined); }} />
            <fieldset className="daily-log-card">
              <legend>{t('Symptoms', 'लक्षण')}</legend>
              <div className="daily-log-chips">{(Object.keys(symptoms) as Symptom[]).map((symptom) => (
                <button key={symptom} type="button" aria-pressed={selected.has(symptom)}
                  onClick={() => changeSymptom(symptom, selected.has(symptom) ? null : 'mild')}>{symptoms[symptom]}</button>
              ))}</div>
              {selected.size > 0 && <div className="symptom-options">
                {[...selected].map(([symptom, severity]) => <label key={symptom}>{symptoms[symptom]} severity
                  <select value={severity} onChange={(event) => changeSymptom(symptom, event.target.value as Severity)}>{options(severityOptions)}</select>
                </label>)}
              </div>}
            </fieldset>
            <label className="daily-log-card">{t('Notes', 'नोट्स')}
              <textarea value={draft.notes ?? observation?.notes ?? ''} maxLength={1000} rows={3}
                onChange={(event) => { setDraft({ ...draft, notes: event.target.value }); setFeedback(undefined); }} />
            </label>
            <button className="primary" type="submit">{busy ? t('Saving…', 'सेव हो रहा है…') : t('Save Log', 'लॉग सेव करें')}</button>
          </fieldset>
        )}
        {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'form-error' : 'form-status'}>{feedback.text}</p>}
      </form>
    </section>
  );
}
