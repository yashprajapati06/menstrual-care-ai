import { useState } from 'react';
import { downloadFile } from '../download-file';
import type { Period } from './api';
import { symptoms, type Entry } from './daily-symptoms';
import { formatDate } from './dates';
import { mean, periodStatistics } from './period-statistics';
import { TrendChart } from './trend-chart';

const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
type ReportRow = { key: string; label: string; days: number; from?: string; to?: string; samples?: number };

function periodRow({ start, end, days }: { start: string; end: string; days: number }): ReportRow {
  return { key: start, label: formatDate(start) + ' to ' + formatDate(end), days, from: start, to: end };
}

function yearlyAverages(years: string[], records: { date: string; days: number }[]): ReportRow[] {
  return years.flatMap((year) => {
    const values = records.filter(({ date }) => date.startsWith(year + '-')).map(({ days }) => days);
    const average = mean(values);
    return average === null ? [] : [{ key: year, label: year, days: Number(average.toFixed(1)), samples: values.length }];
  });
}

function countSymptomDays(entries: Entry[]) {
  return new Set(entries.map(({ log_date }) => log_date)).size;
}

function csvLine(fields: (string | number)[]) {
  return fields.map((field) => '"' + String(field).replaceAll('"', '""') + '"').join(',');
}

export function ReportAnalytics({ periods, entries, loading, error }: {
  periods: Period[]; entries: Entry[]; loading: boolean; error: boolean;
}) {
  const [view, setView] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [exported, setExported] = useState(false);
  const { intervals, durations } = periodStatistics(periods);
  const dates = [...periods.map(({ start_date }) => start_date), ...entries.map(({ log_date }) => log_date)];
  const months = [...new Set(dates.map((date) => date.slice(0, 7)))].sort().reverse();
  const years = [...new Set(months.map((month) => month.slice(0, 4)))].sort();
  const month = months.includes(selectedMonth) ? selectedMonth : months[0] ?? '';
  const inMonth = (date: string) => date.startsWith(month + '-');
  const monthlyEntries = entries.filter(({ log_date }) => inMonth(log_date));
  const monthly = view === 'monthly';
  const charts = [
    { metric: 'cycle_length', title: monthly ? 'Cycle lengths' : 'Average cycle length',
      empty: 'No cycle gaps available for this view.',
      rows: monthly ? intervals.filter(({ end }) => inMonth(end)).map(periodRow) :
        yearlyAverages(years, intervals.map(({ end, days }) => ({ date: end, days }))) },
    { metric: 'period_duration', title: monthly ? 'Period durations' : 'Average period duration',
      empty: 'No completed periods available for this view.',
      rows: monthly ? durations.filter(({ start }) => inMonth(start)).map(periodRow) :
        yearlyAverages(years, durations.map(({ start, days }) => ({ date: start, days }))) },
    { metric: 'symptom_days', title: monthly ? 'Days by symptom' : 'Days with symptoms',
      empty: 'No symptoms logged for this view.',
      rows: monthly ? Object.entries(symptoms).flatMap(([symptom, name]) => {
        const days = countSymptomDays(monthlyEntries.filter((entry) => entry.symptom === symptom));
        return days ? [{ key: symptom, label: name, days }] : [];
      }) : years.flatMap((year) => {
        const days = countSymptomDays(entries.filter(({ log_date }) => log_date.startsWith(year + '-')));
        return days ? [{ key: year, label: year, days }] : [];
      }) },
  ];
  const hasRows = charts.some(({ rows }) => rows.length);

  function exportCsv() {
    const rows = charts.flatMap(({ metric, rows }): string[] => rows.map((row: ReportRow) => csvLine([
      view, monthly ? month : row.key, metric, row.label, row.from ?? '', row.to ?? '', row.days, row.samples ?? '',
    ])));
    const header = csvLine(['view', 'period', 'metric', 'label', 'start_date', 'end_date', 'days', 'samples']);
    const filename = monthly ? 'menstrual-care-monthly-' + month + '.csv' : 'menstrual-care-yearly-comparison.csv';
    downloadFile(new Blob([[header, ...rows].join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }), filename);
    setExported(true);
  }

  return (
    <section id="report-analytics" className="journal-card journal-section report-analytics" aria-labelledby="report-analytics-heading">
      <h2 id="report-analytics-heading">Journal analytics</h2>
      <div className="report-analytics-toolbar">
        <div className="report-view-picker" role="group" aria-label="Analytics view">
          <button type="button" aria-pressed={monthly} onClick={() => { setView('monthly'); setExported(false); }}>Monthly Trends</button>
          <button type="button" aria-pressed={!monthly} onClick={() => { setView('yearly'); setExported(false); }}>Yearly Comparison</button>
        </div>
        <div className="hero-actions">
          <button className="secondary" type="button" disabled={loading || error || !hasRows} onClick={exportCsv}>Export CSV</button>
          <a className="secondary" href="#consultation-report">Consultation PDF</a>
        </div>
      </div>
      {loading ? <p role="status">Loading saved records…</p> : error ? <p role="alert">Could not load analytics. Refresh to try again.</p> : <>
        {monthly && months.length > 0 && <label className="report-month">Report month
          <select value={month} onChange={(event) => { setSelectedMonth(event.target.value); setExported(false); }}>
            {months.map((option) => <option key={option} value={option}>{monthLabel.format(new Date(option + '-01'))}</option>)}
          </select>
        </label>}
        <div className="trend-grid report-chart-grid">
          {charts.map(({ metric, title, empty, rows }) => (
            <TrendChart key={metric} title={title} empty={empty} points={rows.map(({ key, label, days }) => ({ date: key, label, days }))} />
          ))}
        </div>
        <p className="field-hint pattern-note">Cycle gaps count toward the later period start. Missing entries can make gaps look longer. Durations count toward the period’s start date and include completed periods only.</p>
        <p className="field-hint">{monthly ? 'Each symptom is counted once per logged day.' : 'Each day with one or more symptoms counts once per year.'}</p>
      </>}
      {exported && <p role="status" className="form-status">CSV download started.</p>}
    </section>
  );
}
