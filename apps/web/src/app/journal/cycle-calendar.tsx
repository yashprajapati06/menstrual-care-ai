import { useRef, useState } from 'react';
import type { Flow, Period } from './api';
import { symptoms, type Entry } from './daily-symptoms';
import { formatDate, localDate, nextPeriodWindow } from './dates';
import { DailyFlow, type Observation, type SaveObservation } from './observations';

const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function periodAt(periods: Period[], date: string) {
  return periods.find(({ start_date, end_date }) => start_date <= date && date <= (end_date ?? start_date));
}

export function CycleCalendar({ initialDate, periods, entries, flowLabels, onLogPeriod, onLogSymptom, periodBusy, periodStatus, observations, saveObservation }: {
  initialDate?: string;
  periods: Period[];
  entries: Entry[];
  flowLabels: Record<Flow, string>;
  onLogPeriod: (date: string, period?: Period) => void;
  onLogSymptom: (date: string) => void;
  periodBusy: boolean;
  periodStatus: string;
  observations: Observation[];
  saveObservation?: SaveObservation;
}) {
  const [selected, setSelected] = useState(() => initialDate || localDate());
  const [month, setMonth] = useState(() => selected.slice(0, 7));
  const dayLog = useRef<HTMLElement>(null);
  const first = new Date(month + '-01T00:00:00Z');
  const year = first.getUTCFullYear();
  const monthIndex = first.getUTCMonth();
  const offset = (first.getUTCDay() + 6) % 7;
  const dayCount = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const today = localDate();
  const { from, to, hint } = nextPeriodWindow(periods.map(({ start_date }) => start_date), today);
  const isEstimated = (date: string) => Boolean(from && to && from <= date && date <= to);
  const dates = Array.from({ length: dayCount }, (_, index) => month + '-' + String(index + 1).padStart(2, '0'));
  const symptomDates = new Set(entries.map((entry) => entry.log_date));
  const period = periodAt(periods, selected);
  const selectedSymptoms = entries.filter((entry) => entry.log_date === selected);
  const flowByDate = new Map(observations.filter((entry) => entry.flow !== null).map((entry) => [entry.log_date, entry]));
  const daily = flowByDate.get(selected);
  const wellness = observations.find((entry) => entry.log_date === selected);
  const recordedDays = dates.filter((date) => periodAt(periods, date)).length;
  const checkInDays = new Set([...symptomDates, ...observations.map((entry) => entry.log_date)]
    .filter((date) => date.startsWith(month + '-'))).size;

  function moveMonth(step: number) {
    const next = new Date(first);
    next.setUTCMonth(monthIndex + step);
    const date = next.toISOString().slice(0, 10);
    setMonth(date.slice(0, 7));
    setSelected(date);
  }

  function openDay(date: string) {
    setSelected(date);
    dayLog.current?.focus({ preventScroll: true });
    dayLog.current?.scrollIntoView({ block: 'start' });
  }

  return (
    <section id="cycle-calendar" className="journal-card journal-section" aria-labelledby="calendar-heading">
      <div className="calendar-header">
        <h2 id="calendar-heading">Cycle calendar</h2>
        <button type="button" className="secondary" onClick={() => {
          const today = localDate();
          setMonth(today.slice(0, 7));
          setSelected(today);
        }}>Go to today</button>
      </div>
      <dl className="calendar-stats">
        <div><dt>Period days in this month</dt><dd>{recordedDays}</dd></div>
        <div><dt>Days with a check-in</dt><dd>{checkInDays}</dd></div>
      </dl>
      <div className="calendar-layout">
        <div className="calendar-month-panel">
          <div className="calendar-controls">
            <button type="button" className="secondary" disabled={month <= '1900-01'} onClick={() => moveMonth(-1)} aria-label="Previous month">‹</button>
            <h3 aria-live="polite">{monthLabel.format(first)}</h3>
            <button type="button" className="secondary" disabled={month >= '2099-12'} onClick={() => moveMonth(1)} aria-label="Next month">›</button>
          </div>
          <label className="calendar-picker">Jump to month
            <input type="month" min="1900-01" max="2099-12" value={month} onChange={(event) => {
              const next = event.target.value;
              if (/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(next)) {
                setMonth(next);
                setSelected(next + '-01');
              }
            }} />
          </label>
          <div className="calendar journal-month">
            {weekdays.map((day) => <span key={day} className="weekday">{day}</span>)}
            {Array.from({ length: offset }, (_, index) => <span key={'blank-' + index} aria-hidden="true" />)}
            {dates.map((date, index) => {
              const recorded = periodAt(periods, date);
              const estimated = !recorded && isEstimated(date);
              const hasSymptom = symptomDates.has(date);
              const hasFlow = flowByDate.has(date);
              return (
                <button key={date} type="button" className={recorded ? 'recorded' : estimated ? 'estimated' : undefined}
                  aria-current={date === today ? 'date' : undefined}
                  aria-pressed={selected === date}
                  aria-label={[formatDate(date), recorded && (recorded.end_date ? 'Period' : 'Ongoing period start'), estimated && 'Estimated next period start', hasSymptom && 'Symptoms', hasFlow && 'Daily flow'].filter(Boolean).join(', ')}
                  aria-controls="calendar-day-log"
                  onClick={() => openDay(date)}>
                  {index + 1}{hasSymptom && <i className="calendar-dot" aria-hidden="true" />}
                  {hasFlow && <i className="calendar-flow-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          <p className="calendar-key"><span><i className="recorded" aria-hidden="true" /> Saved period</span><span><i className="estimated" aria-hidden="true" /> Estimated start window</span><span><i className="calendar-dot" aria-hidden="true" /> Symptoms</span><span><i className="calendar-flow-dot" aria-hidden="true" /> Daily flow</span></p>
          <p className="calendar-estimate field-hint">{from && to ?
            <>Estimated next period start: <strong>{formatDate(from)} to {formatDate(to)}</strong></> : hint}</p>
        </div>
        <section id="calendar-day-log" ref={dayLog} className="calendar-details" tabIndex={-1} aria-labelledby="calendar-day-heading">
          <h3 id="calendar-day-heading" aria-live="polite">{formatDate(selected)}</h3>
          {periodStatus && initialDate === selected && <p className="form-status" role="status">{periodStatus}</p>}
          {period && <p><strong>{period.end_date ? 'Period recorded' : 'Ongoing period start'}</strong><br />{flowLabels[period.flow]}</p>}
          {!period && isEstimated(selected) && <p className="calendar-estimate-label">Falls within the estimated start window.</p>}
          <div className="hero-actions calendar-actions">
            {periodBusy ? <span className="field-hint">Saving period…</span> :
              <a className="secondary" href="#log-heading" onClick={() => onLogPeriod(selected, period)}>{period ? 'Edit period' : 'Log period'}</a>}
            <a className="secondary" href="#symptom-heading" onClick={() => onLogSymptom(selected)}>Log symptom</a>
          </div>
          {selectedSymptoms.length > 0 && (
            <ul className="period-history">
              {selectedSymptoms.map((entry) => <li key={entry.symptom}><strong>{symptoms[entry.symptom]}</strong><span className="severity">{entry.severity}</span></li>)}
            </ul>
          )}
          {!period && !wellness && selectedSymptoms.length === 0 && <p className="field-hint">No entries for this date.</p>}
          {daily && <p>Recorded daily flow: <span className="severity">{daily.flow}</span></p>}
          {wellness?.notes && <div className="calendar-daily-notes"><h4>Notes</h4><p>{wellness.notes}</p></div>}
          {wellness && (wellness.mood || wellness.energy || wellness.sleep_minutes !== null) && (
            <dl className="calendar-wellness">
              {wellness.mood && <div><dt>Mood</dt><dd>{wellness.mood}</dd></div>}
              {wellness.energy && <div><dt>Energy</dt><dd>{wellness.energy}</dd></div>}
              {wellness.sleep_minutes !== null && <div><dt>Sleep</dt><dd>{wellness.sleep_minutes / 60} h</dd></div>}
            </dl>
          )}
          {saveObservation && selected <= today && <DailyFlow key={selected} date={selected} entry={daily} save={saveObservation} />}
        </section>
      </div>
    </section>
  );
}
