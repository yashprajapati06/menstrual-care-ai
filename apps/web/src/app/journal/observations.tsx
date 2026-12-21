import { type FormEvent, useEffect, useState } from 'react';
import { request } from './api';
import { formatDate, localDate } from './dates';

export type Observation = {
  log_date: string;
  flow: string | null;
  mood: string | null;
  energy: string | null;
  sleep_minutes: number | null;
  notes: string | null;
};
type Values = Partial<Omit<Observation, 'log_date' | 'notes'>>;
export type SaveObservation = (date: string, values: Values) => Promise<void>;
const EMPTY_OBSERVATIONS: Observation[] = [];
export const flowOptions = ['none', 'spotting', 'light', 'moderate', 'heavy'];
export const moodOptions = ['calm', 'happy', 'low', 'stressed', 'irritable'];

export function useObservations(accountId: number | undefined) {
  const [state, setState] = useState<{ accountId: number; entries: Observation[]; error?: string }>();
  const current = state?.accountId === accountId ? state : undefined;
  useEffect(() => {
    if (accountId === undefined) return;
    let active = true;
    request<Observation[]>('/observations')
      .then((entries) => { if (active) setState({ accountId, entries }); })
      .catch(() => { if (active) setState({ accountId, entries: [], error: 'Could not load daily observations. Refresh and try again.' }); });
    return () => { active = false; };
  }, [accountId]);

  function applySaved(saved: Observation) {
    setState((previous) => {
      if (!previous || previous.accountId !== accountId) return previous;
      const entries = previous.entries.filter((item) => item.log_date !== saved.log_date);
      if ([saved.flow, saved.mood, saved.energy, saved.sleep_minutes, saved.notes].some((value) => value !== null)) entries.push(saved);
      return { ...previous, entries: entries.sort((left, right) => right.log_date.localeCompare(left.log_date)) };
    });
  };
  const save: SaveObservation = async (date, values) => {
    applySaved(await request<Observation>('/observations/' + date, 'PATCH', values));
  };
  return { entries: current?.entries ?? EMPTY_OBSERVATIONS, ready: !!current && !current.error, error: current?.error, save, applySaved };
}

function useSaveFeedback(save: SaveObservation) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  async function submit(date: string, values: Values, success: string) {
    setBusy(true);
    setMessage('');
    setFailed(false);
    try {
      await save(date, values);
      setMessage(success);
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : 'Could not save the entry.');
    } finally {
      setBusy(false);
    }
  }
  return { busy, submit, feedback: message && <p role={failed ? 'alert' : 'status'}>{message}</p> };
}

export function options(values: readonly string[]) {
  return values.map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>);
}

export function DailyFlow({ date, entry, save }: { date: string; entry?: Observation; save: SaveObservation }) {
  const { busy, submit, feedback } = useSaveFeedback(save);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const flow = String(new FormData(event.currentTarget).get('daily_flow'));
    void submit(date, { flow: flow || null }, 'Daily flow saved.');
  }
  return (
    <form className="observation-form" onSubmit={handleSubmit}>
      <label>Daily flow<select id="daily-flow-field" key={entry?.flow ?? ''} name="daily_flow" defaultValue={entry?.flow ?? ''}>
        <option value="">Not recorded</option>{options(flowOptions)}
      </select></label>
      <button className="secondary" type="submit" disabled={busy}>Save daily flow</button>
      {feedback}
    </form>
  );
}

export function WellnessCheckIn({ initialDate, entries, save }: {
  initialDate?: string; entries: Observation[]; save: SaveObservation;
}) {
  const [date, setDate] = useState(initialDate || localDate);
  const { busy, submit, feedback } = useSaveFeedback(save);
  const entry = entries.find((item) => item.log_date === date);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const sleep = String(fields.get('sleep'));
    void submit(date, {
      mood: String(fields.get('mood')) || null,
      energy: String(fields.get('energy')) || null,
      sleep_minutes: sleep ? Math.round(Number(sleep) * 60) : null,
    }, 'Wellness check-in saved.');
  }
  return (
    <section className="journal-card journal-section" aria-labelledby="wellness-heading">
      <h2 id="wellness-heading">Mood, energy and sleep</h2>
      <form className="observation-form" onSubmit={handleSubmit}>
        <label>Wellness date<input type="date" required value={date} max={localDate()} onChange={(event) => setDate(event.target.value)} /></label>
        <div className="symptom-options" key={date}>
          <label>Mood<select id="wellness-mood" key={entry?.mood ?? ''} name="mood" defaultValue={entry?.mood ?? ''}>
            <option value="">Skip</option>{options(moodOptions)}
          </select></label>
          <label>Energy<select name="energy" defaultValue={entry?.energy ?? ''}>
            <option value="">Skip</option>{options(['low', 'steady', 'high'])}
          </select></label>
          <label>Sleep (hours)<input id="wellness-sleep" name="sleep" type="number" min="0" max="24" step="0.25"
            defaultValue={entry?.sleep_minutes == null ? '' : entry.sleep_minutes / 60} /></label>
        </div>
        <button className="primary" type="submit" disabled={busy || !date}>Save wellness check-in</button>
        {feedback}
      </form>
    </section>
  );
}

export function ObservationTrends({ entries }: { entries: Observation[] }) {
  const recent = entries.slice(0, 14);
  const sleep = recent.flatMap((entry) => entry.sleep_minutes === null ? [] : [entry.sleep_minutes]);
  return (
    <section className="journal-card journal-section" aria-labelledby="observations-heading">
      <h2 id="observations-heading">Recent daily observations</h2>
      {recent.length ? <>
        <p className="field-hint">Latest {recent.length} logged dates{sleep.length > 0 &&
          <> · Average sleep {(sleep.reduce((sum, value) => sum + value, 0) / sleep.length / 60).toFixed(1)} hours across {sleep.length} entries</>}</p>
        <ul className="period-history">{recent.map((entry) => <li key={entry.log_date}>
          <strong>{formatDate(entry.log_date)}</strong>
          <span>{[entry.flow && 'Flow: ' + entry.flow, entry.mood && 'Mood: ' + entry.mood,
            entry.energy && 'Energy: ' + entry.energy, entry.sleep_minutes !== null && 'Sleep: ' + entry.sleep_minutes / 60 + ' h']
            .filter(Boolean).join(' · ')}</span>
        </li>)}</ul>
      </> : <p className="field-hint">Daily flow and wellness entries will appear here.</p>}
    </section>
  );
}
