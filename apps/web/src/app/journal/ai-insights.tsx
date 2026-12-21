import type { Period } from './api';
import { daysBetween, formatDate, nextPeriodWindow } from './dates';
import { useJournalText } from './language';
import { mean, periodStatistics } from './period-statistics';
import { InsightsHelpChat } from './insights-help-chat';
import { HealthChat } from './health-chat';

export function AiInsights({ periods, today, loading, error }: {
  periods: Period[]; today: string; loading: boolean; error: boolean;
}) {
  const t = useJournalText();
  const { intervals, durations } = periodStatistics(periods, today);
  const starts = periods.map(({ start_date }) => start_date).filter((start) => start <= today).sort();
  const lastStart = starts.at(-1);
  const cycleDay = lastStart ? daysBetween(lastStart, today) + 1 : null;
  const averageCycle = mean(intervals.map(({ days }) => days));
  const averagePeriod = mean(durations.map(({ days }) => days));
  const estimate = nextPeriodWindow(starts, today);
  const number = new Intl.NumberFormat(t('en-IN', 'hi-IN'), { maximumFractionDigits: 1 });
  const dayLabel = (value: number | null) => value === null ? '—' : number.format(value) + ' ' +
    (value === 1 ? t('day', 'दिन') : t('days', 'दिन'));

  return (
    <div id="ai-insights" className="ai-insights-layout">
      <div className="health-chat-column">
      <HealthChat />
      <details className="insights-journal-help">
        <summary>{t('Journal help', 'जर्नल की मदद')}</summary>
        <InsightsHelpChat cycleSummary={!loading && !error && cycleDay !== null ? {
        cycle_day: cycleDay,
        average_cycle_days: averageCycle === null ? null : Number(averageCycle.toFixed(1)),
        average_period_days: averagePeriod === null ? null : Number(averagePeriod.toFixed(1)),
        } : null} />
      </details>
      </div>
      <aside className="journal-card insights-summary" aria-labelledby="insights-summary-heading">
        <h2 id="insights-summary-heading">{t('Your cycle summary', 'आपके साइकिल का सार')}</h2>
        {loading ? <p role="status">{t('Loading saved periods…', 'सेव किए गए पीरियड खुल रहे हैं…')}</p> :
          error ? <p role="alert">{t('Could not load saved periods.', 'सेव किए गए पीरियड नहीं खुल सके।')}</p> :
            !lastStart ? <p>{t('Log a period to see your summary.', 'सार देखने के लिए पीरियड दर्ज करें।')}</p> : (
              <dl>
                <div><dt>{t('Cycle day', 'साइकिल का दिन')}</dt><dd>{number.format(daysBetween(lastStart, today) + 1)}</dd></div>
                <div><dt>{t('Last period start', 'पिछले पीरियड की शुरुआत')}</dt><dd>{formatDate(lastStart)}</dd></div>
                <div><dt>{t('Average cycle length', 'औसत साइकिल अवधि')}</dt><dd>{dayLabel(averageCycle)}</dd></div>
                <div><dt>{t('Average period duration', 'औसत पीरियड अवधि')}</dt><dd>{dayLabel(averagePeriod)}</dd></div>
                <div><dt>{t('Estimated next period start', 'अगले पीरियड की अनुमानित शुरुआत')}</dt><dd>
                  {estimate.from && estimate.to ? formatDate(estimate.from) + ' – ' + formatDate(estimate.to) : '—'}
                  {!estimate.from && <small>{estimate.hint}</small>}
                </dd></div>
              </dl>
            )}
      </aside>
    </div>
  );
}
