import { symptoms, type Entry } from './daily-symptoms';
import { addDays, daysBetween, formatDate, nextPeriodWindow } from './dates';
import { useJournalText } from './language';
import type { Period } from './api';
import type { Observation } from './observations';
import { TodaySummary } from './today-summary';

const weekDay = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' });
const sleepHours = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

export function TodayDashboard({ today, entries, periods, observations, onCheckIn, onPeriod, onCalendarDay, hasPeriod, periodBusy, historyReady, logsReady, discreet }: {
  today: string;
  entries: Entry[];
  periods: Period[];
  observations: Observation[];
  onCheckIn: () => void;
  onPeriod: () => void;
  onCalendarDay: (date: string) => void;
  hasPeriod: boolean;
  periodBusy: boolean;
  historyReady: boolean;
  logsReady: boolean;
  discreet: boolean;
}) {
  const t = useJournalText();
  const logged = entries.filter((entry) => entry.log_date === today);
  const observation = observations.find((entry) => entry.log_date === today);
  const notLogged = t('Not logged', 'दर्ज नहीं है');
  const starts = periods.map((period) => period.start_date).filter((start) => start <= today).sort();
  const lastStart = starts.at(-1);
  const cycleDay = historyReady && lastStart ? daysBetween(lastStart, today) + 1 : null;
  const estimate = nextPeriodWindow(starts, today);
  const weekdayOffset = (new Date(today).getUTCDay() + 6) % 7;
  const days = Array.from({ length: 7 }, (_, index) => addDays(today, index - weekdayOffset));
  const logTiles = [
    { key: 'period', label: t('Period', 'पीरियड'), mark: '＋', href: '#log-heading', onClick: onPeriod, disabled: periodBusy },
    { key: 'flow', label: t('Flow', 'फ्लो'), mark: '◈', href: '#daily-flow-field', onClick: () => onCalendarDay(today) },
    { key: 'symptoms', label: t('Symptoms', 'लक्षण'), mark: '≋', href: '#symptom-heading', onClick: onCheckIn },
    { key: 'mood', label: t('Mood', 'मूड'), mark: '☺', href: '#wellness-mood', onClick: onCheckIn },
    { key: 'sleep', label: t('Sleep', 'नींद'), mark: '☾', href: '#wellness-sleep', onClick: onCheckIn },
  ];
  return (
    <section className="today-overview" aria-labelledby="today-heading">
      <div className="overview-lead">
        <div>
          {!discreet && <p className="overview-date"><time dateTime={today}>{formatDate(today)}</time></p>}
          <h2 id="today-heading">{t('Today', 'आज')}</h2>
        </div>
        <div className="hero-actions">
          <a className="primary" href="#symptom-heading" onClick={onCheckIn}>{t('Daily check-in', 'रोज़ का चेक-इन')}</a>
          {!discreet && !periodBusy && <a className="secondary" href="#log-heading" onClick={onPeriod}>{hasPeriod ? t('Edit today’s period', 'आज का पीरियड बदलें') : t('Log today’s period', 'आज का पीरियड दर्ज करें')}</a>}
        </div>
      </div>
      {discreet && <p className="discreet-note">{t('Saved details are hidden on Today.', 'आज की स्क्रीन पर सेव की गई जानकारी छिपी है।')}</p>}
      {!discreet && <div className="overview-grid cycle-overview">
        <article className="journal-card cycle-snapshot">
          <h3>{t('Cycle snapshot', 'साइकिल का सार')}</h3>
          <div className="cycle-summary">
            <dl className="cycle-day">
              <dt>{t('Cycle day', 'साइकिल का दिन')}</dt>
              <dd>{cycleDay ?? '—'}</dd>
            </dl>
            <dl className="cycle-dates">
              <div><dt>{t('Last period started', 'पिछला पीरियड शुरू हुआ')}</dt>
                <dd>{historyReady && lastStart ? formatDate(lastStart) : '—'}</dd>
              </div>
              <div><dt>{t('Estimated next period', 'अगले पीरियड का अनुमान')}</dt>
                <dd>
                  {historyReady && estimate.from && estimate.to ? formatDate(estimate.from) + ' – ' + formatDate(estimate.to) : '—'}
                  {historyReady && <small>{estimate.from ? t('Planning range from your history', 'आपकी सेव की गई तारीखों का अनुमान') : estimate.hint}</small>}
                </dd>
              </div>
            </dl>
          </div>
        </article>
        <article className="journal-card week-card">
          <h3>{t('This week', 'इस हफ़्ते')}</h3>
          <div className="week-days">{days.map((date) => {
            const period = periods.some((item) => item.start_date <= date && date <= (item.end_date ?? item.start_date));
            const observation = observations.some((item) => item.log_date === date);
            const symptom = entries.some((item) => item.log_date === date);
            const state = period ? 'period' : observation || symptom ? 'entry' : undefined;
            return <a key={date} href="#cycle-calendar" data-record={state} onClick={() => onCalendarDay(date)}
              aria-current={date === today ? 'date' : undefined}
              aria-label={formatDate(date) + (period ? ', period recorded' : state ? ', check-in saved' : '')}>
              <small>{weekDay.format(new Date(date))}</small><strong>{Number(date.slice(-2))}</strong>
            </a>;
          })}</div>
          <p className="week-legend"><span>{t('Period', 'पीरियड')}</span><span>{t('Check-in', 'चेक-इन')}</span></p>
        </article>
      </div>}
      {!discreet && (
        <section className="journal-card today-wellness" aria-labelledby="today-wellness-heading">
          <h3 id="today-wellness-heading">{t('Today’s wellness', 'आज का वेलनेस लॉग')}</h3>
          <dl className="wellness-metrics">
            <div><dt>{t('Mood', 'मूड')}</dt><dd>{observation?.mood ?? notLogged}</dd></div>
            <div><dt>{t('Energy', 'ऊर्जा')}</dt><dd>{observation?.energy ?? notLogged}</dd></div>
            <div><dt>{t('Sleep', 'नींद')}</dt><dd>{observation?.sleep_minutes != null ? sleepHours.format(observation.sleep_minutes / 60) + ' h' : notLogged}</dd></div>
            <div><dt>{t('Flow', 'फ्लो')}</dt><dd>{observation?.flow ?? notLogged}</dd></div>
          </dl>
          <div className="today-entries">
            <h4>{t('Symptoms', 'लक्षण')}</h4>
            {logged.length ? <ul className="today-symptoms">
              {logged.map((entry) => <li key={entry.symptom}>{symptoms[entry.symptom]} · <span className="severity">{entry.severity}</span></li>)}
            </ul> : <p>{t('No symptoms logged for today.', 'आज के लिए कोई लक्षण दर्ज नहीं हैं।')}</p>}
          </div>
        </section>
      )}
      <section className="journal-card quick-logs" aria-labelledby="quick-logs-heading">
        <h3 id="quick-logs-heading">{t('Quick Logs', 'क्विक लॉग्स')}</h3>
        <ul className="quick-log-tiles">
          {logTiles.map(({ key, label, mark, href, onClick, disabled }) => (
            <li key={key} data-log={key}>
              {disabled ? <span className="quick-log-tile" aria-disabled="true"><span aria-hidden="true">{mark}</span>{label}</span> :
                <a className="quick-log-tile" href={href} onClick={onClick}><span aria-hidden="true">{mark}</span>{label}</a>}
            </li>
          ))}
        </ul>
      </section>
      {!discreet && <>
        <TodaySummary today={today} periods={periods} entries={entries} observations={observations}
          historyReady={historyReady} logsReady={logsReady} />
        <section className="ai-insights-banner" aria-labelledby="ai-insights-heading">
          <span className="ai-insights-mark" aria-hidden="true">✦</span>
          <div>
            <h3 id="ai-insights-heading">{t('AI Insights', 'एआई इनसाइट्स')}</h3>
            <p>{t('Review your cycle summary and ask how to use the journal.', 'अपने साइकिल का सार देखें और जर्नल इस्तेमाल करने के बारे में पूछें।')}</p>
          </div>
          <a className="insights-link" href="#ai-insights">{t('Open AI Insights', 'एआई इनसाइट्स खोलें')}</a>
        </section>
      </>}
    </section>
  );
}
