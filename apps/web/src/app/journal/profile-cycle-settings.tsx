import type { Period } from './api';
import { formatDate } from './dates';
import { useJournalText } from './language';
import { mean, periodStatistics } from './period-statistics';

export function ProfileCycleSettings({ periods, today, loading, failed, onOpenPeriod }: {
  periods: Period[];
  today: string;
  loading: boolean;
  failed: boolean;
  onOpenPeriod: (date: string, period?: Period) => void;
}) {
  const t = useJournalText();
  const last = periods.reduce<Period | undefined>((latest, period) =>
    period.start_date <= today && (!latest || period.start_date > latest.start_date) ? period : latest, undefined);
  const { intervals, durations } = periodStatistics(periods, today);
  const number = new Intl.NumberFormat(t('en-IN', 'hi-IN'), { maximumFractionDigits: 1 });
  function average(records: { days: number }[]) {
    const value = mean(records.map(({ days }) => days));
    return value === null ? '—' : number.format(value) + ' ' + (value === 1 ? t('day', 'दिन') : t('days', 'दिन'));
  }

  return (
    <section className="journal-card profile-card profile-cycle" aria-labelledby="profile-cycle-heading">
      <h2 id="profile-cycle-heading">{t('Cycle settings', 'साइकिल सेटिंग्स')}</h2>
      {loading ? <p role="status">{t('Loading saved periods…', 'सेव किए गए पीरियड खुल रहे हैं…')}</p> :
        failed ? <p role="alert">{t('Could not load saved periods.', 'सेव किए गए पीरियड नहीं खुल सके।')}</p> : <>
          <p className="field-hint">{t('These values come from your saved period records.', 'ये जानकारी आपके सेव किए गए पीरियड रिकॉर्ड से आती है।')}</p>
          <dl className="profile-cycle-values">
            <div><dt>{t('Average cycle length', 'औसत साइकिल अवधि')}</dt><dd>{average(intervals)}</dd></div>
            <div><dt>{t('Average period duration', 'औसत पीरियड अवधि')}</dt><dd>{average(durations)}</dd></div>
            <div><dt>{t('Last period start', 'पिछले पीरियड की शुरुआत')}</dt><dd>{last ? formatDate(last.start_date) : '—'}</dd></div>
          </dl>
          <a className="secondary" href="#log-heading" onClick={() => onOpenPeriod(last?.start_date ?? today, last)}>
            {last ? t('Edit last period', 'पिछला पीरियड बदलें') : t('Log a period', 'पीरियड दर्ज करें')}
          </a>
        </>}
    </section>
  );
}
