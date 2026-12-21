import type { Period } from './api';
import { symptoms, type Entry } from './daily-symptoms';
import { formatDate, localDate, nextPeriodWindow } from './dates';
import { mean, periodStatistics } from './period-statistics';
import { useState } from 'react';
import { TrendChart } from './trend-chart';

function average(values: number[]) {
  const value = mean(values);
  return value === null ? '—' : new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(value) + ' days';
}

export function CyclePatterns({ periods, entries }: { periods: Period[]; entries: Entry[] }) {
  const [selectedMonth, setSelectedMonth] = useState('');
  const months = [...new Set(entries.map((entry) => entry.log_date.slice(0, 7)))].sort().reverse();
  const month = months.includes(selectedMonth) ? selectedMonth : (months[0] ?? '');
  const monthEntries = entries.filter((entry) => entry.log_date.startsWith(month + '-'));
  const symptomCounts = Object.entries(symptoms).flatMap(([key, name]) => {
    const days = new Set(monthEntries.filter((entry) => entry.symptom === key).map((entry) => entry.log_date)).size;
    return days ? [{ name, days }] : [];
  });
  const { intervals, durations } = periodStatistics(periods);
  const { from, to, hint } = nextPeriodWindow(periods.map((period) => period.start_date), localDate());

  return (
    <section id="patterns" className="journal-card journal-section" aria-labelledby="patterns-heading">
      <h2 id="patterns-heading">Cycle patterns</h2>
      <dl className="pattern-stats">
        <div><dt>Average cycle length</dt><dd>{average(intervals.map((interval) => interval.days))}</dd><small>{intervals.length} recorded intervals</small></div>
        <div><dt>Average period duration</dt><dd>{average(durations.map((period) => period.days))}</dd><small>{durations.length} completed periods</small></div>
      </dl>
      <div className="trend-chart estimate-card">
        <h3>Next period estimate</h3>
        {from && to && <p><strong>{formatDate(from)} to {formatDate(to)}</strong></p>}
        <p className="field-hint">{hint}</p>
      </div>
      <div className="trend-grid">
        <TrendChart title="Recent cycle lengths" empty="Log at least two period starts to see a cycle length."
          points={intervals.slice(-5).map(({ start, end, days }) => ({
            date: end, label: formatDate(start) + ' to ' + formatDate(end), days,
          }))} />
        <TrendChart title="Recent period durations" empty="Add an end date to see a period duration."
          points={durations.slice(-5).map(({ start, end, days }) => ({
            date: start, label: formatDate(start) + ' to ' + formatDate(end), days,
          }))} />
      </div>
      <p className="field-hint pattern-note">Missing periods can make gaps appear longer. Ongoing periods are excluded from average duration.</p>
      <div className="trend-symptoms">
        <h3>Symptoms by month</h3>
        {months.length ? (
          <>
            <label>Month<select value={month} onChange={(event) => setSelectedMonth(event.target.value)}>
              {months.map((value) => <option key={value} value={value}>
                {new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(value + '-01'))}
              </option>)}
            </select></label>
            <ul className="trend-rows">
              {symptomCounts.map(({ name, days }) => <li key={name} className="trend-label"><span>{name}</span><strong>{days} {days === 1 ? 'day' : 'days'} logged</strong></li>)}
            </ul>
            <p className="field-hint">Counts reflect saved entries. A day without a log has unknown symptom status.</p>
          </>
        ) : <p className="field-hint">Log a symptom to see your monthly summary.</p>}
      </div>
    </section>
  );
}
