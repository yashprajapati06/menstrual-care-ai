import type { Period } from './api';
import type { Entry } from './daily-symptoms';
import { addDays } from './dates';
import { useJournalText } from './language';
import type { Observation } from './observations';
import { mean, periodStatistics } from './period-statistics';

export function TodaySummary({ today, periods, entries, observations, logsReady, historyReady }: {
  today: string;
  periods: Period[];
  entries: Entry[];
  observations: Observation[];
  logsReady: boolean;
  historyReady: boolean;
}) {
  const t = useJournalText();
  const numbers = new Intl.NumberFormat(t('en-IN', 'hi-IN'), { maximumFractionDigits: 1 });
  const firstDate = addDays(today, -29);
  const recent = (date: string) => firstDate <= date && date <= today;
  const daily = observations.filter((entry) => recent(entry.log_date));
  const sleep = daily.flatMap(({ sleep_minutes }) => sleep_minutes === null ? [] : [sleep_minutes / 60]);
  const logged = new Set([
    ...daily.map(({ log_date }) => log_date),
    ...entries.filter(({ log_date }) => recent(log_date)).map(({ log_date }) => log_date),
  ]).size;
  const { intervals, durations } = periodStatistics(periods, today);
  const dayUnit = t('days', 'दिन');
  const cards = [
    { key: 'sleep', mark: '☾', label: t('Average sleep', 'औसत नींद'), value: logsReady ? mean(sleep) : null,
      unit: t('h', 'घंटे'), detail: t('Sleep entries · last 30 days', 'नींद के रिकॉर्ड · पिछले 30 दिन') },
    { key: 'logged', mark: '▦', label: t('Logged days', 'लॉग किए गए दिन'), value: logsReady ? logged : null,
      unit: dayUnit, detail: t('Days with a check-in · last 30 days', 'चेक-इन वाले दिन · पिछले 30 दिन') },
    { key: 'cycle', mark: '↻', label: t('Average cycle length', 'औसत साइकिल अवधि'), value: historyReady ? mean(intervals.map(({ days }) => days)) : null,
      unit: dayUnit, detail: t('Time between saved period starts', 'सेव की गई पीरियड शुरू होने की तारीखों के बीच') },
    { key: 'period', mark: '◈', label: t('Average period duration', 'औसत पीरियड अवधि'), value: historyReady ? mean(durations.map(({ days }) => days)) : null,
      unit: dayUnit, detail: t('Completed periods in your history', 'आपके रिकॉर्ड में पूरे हुए पीरियड') },
  ];

  return (
    <section className="today-summary" aria-labelledby="today-summary-heading">
      <h3 id="today-summary-heading">{t('Journal summary', 'जर्नल का सार')}</h3>
      <dl className="today-summary-grid">
        {cards.map(({ key, mark, label, value, unit, detail }) => (
          <div key={key} data-summary={key} className="journal-card">
            <dt><span aria-hidden="true">{mark}</span>{label}</dt>
            <dd className="summary-value">{value === null ? '—' : <>{numbers.format(value)} <small>{value === 1 && unit === dayUnit ? t('day', 'दिन') : unit}</small></>}</dd>
            <dd className="summary-detail">{detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
