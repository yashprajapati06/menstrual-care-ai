'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, type MouseEvent, useEffect, useState } from 'react';
import { ApiError, type Flow, type Period, request, type User } from './api';
import { CyclePatterns } from './cycle-patterns';
import { CycleCalendar } from './cycle-calendar';
import { DailySymptoms, mergeSymptoms, type Entry } from './daily-symptoms';
import { DailyLog, type DailyLogChanges } from './daily-log';
import { AiInsights } from './ai-insights';
import { PrivacySettings } from './privacy-settings';
import { ReportDownload } from './report-download';
import { ReportAnalytics } from './report-analytics';
import { formatDate, localDate } from './dates';
import { TodayDashboard } from './today-dashboard';
import { JournalPreferences } from './journal-preferences';
import { ProfileCycleSettings } from './profile-cycle-settings';
import { ProfileFaq } from './profile-faq';
import { JournalLanguage, type Language } from './language';
import { Learn } from './learn';
import { ObservationTrends, WellnessCheckIn, useObservations, type Observation } from './observations';

const flowLabels: Record<Flow, string> = {
  not_recorded: 'Flow not recorded',
  light: 'Light flow',
  moderate: 'Moderate flow',
  heavy: 'Heavy flow',
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const journalViews = [
  { id: 'today', en: 'Today', hi: 'आज', hash: 'today', mark: '◉' },
  { id: 'calendar', en: 'Calendar', hi: 'कैलेंडर', hash: 'cycle-calendar', mark: '▦' },
  { id: 'period', en: 'Period log', hi: 'पीरियड', hash: 'log-heading', mark: '＋' },
  { id: 'symptoms', en: 'Daily Log', hi: 'डेली लॉग', hash: 'symptoms', mark: '≋' },
  { id: 'trends', en: 'Trends', hi: 'ट्रेंड्स', hash: 'patterns', mark: '▥' },
  { id: 'reports', en: 'Reports', hi: 'रिपोर्ट', hash: 'report-analytics', mark: '≡' },
  { id: 'insights', en: 'AI Insights', hi: 'एआई इनसाइट्स', hash: 'ai-insights', mark: '✦' },
  { id: 'settings', en: 'Settings', hi: 'सेटिंग्स', hash: 'journal-preferences', mark: '⚙' },
  { id: 'learn', en: 'Help', hi: 'मदद', hash: 'learn', mark: '?' },
] as const;

type View = (typeof journalViews)[number]['id'];
type JournalLocation = { hash: string; fromTab?: boolean; focus?: boolean };

function viewForHash(hash: string): View {
  if (hash === '#symptom-heading' || hash === '#wellness-mood' || hash === '#wellness-sleep') return 'symptoms';
  if (hash === '#daily-flow-field' || hash === '#calendar-day-log') return 'calendar';
  if (hash === '#history-heading') return 'period';
  if (hash === '#consultation-report') return 'reports';
  if (hash === '#privacy-settings' || hash === '#profile-faq') return 'settings';
  if (hash === '#pcos-research') return 'reports';
  return journalViews.find((item) => '#' + item.hash === hash)?.id ?? 'today';
}

export default function Journal() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<Period | null>(null);
  const [symptomEntries, setSymptomEntries] = useState<Entry[]>([]);
  const [loadingSymptoms, setLoadingSymptoms] = useState(true);
  const [symptomHistoryError, setSymptomHistoryError] = useState('');
  const [symptomPrefill, setSymptomPrefill] = useState({ date: '', revision: 0 });
  const [periodPrefill, setPeriodPrefill] = useState({ date: '', revision: 0, returnToCalendar: false });
  const [calendarSelection, setCalendarSelection] = useState({ date: '', revision: 0 });
  const [language, setLanguage] = useState<Language>('en');
  const [discreet, setDiscreet] = useState(false);
  const [location, setLocation] = useState<JournalLocation>({ hash: '' });
  const view = viewForHash(location.hash);
  const t = (en: string, hi: string) => language === 'hi' ? hi : en;
  const today = localDate();
  const todayPeriod = periods.find((period) => period.start_date <= today && today <= (period.end_date ?? period.start_date));

  const accountId = user?.id;
  const observations = useObservations(accountId);
  const shortcutReady = location.hash === '#daily-flow-field' ? !loadingHistory && observations.ready :
    location.hash === '#calendar-day-log' ? !loadingHistory :
    location.hash === '#wellness-mood' || location.hash === '#wellness-sleep' ? observations.ready : true;
  const [skipSetupFor, setSkipSetupFor] = useState<number>();
  useEffect(() => {
    const syncLocation = () => setLocation((previous) =>
      previous.hash === window.location.hash ? previous : { hash: window.location.hash });
    syncLocation();
    window.addEventListener('hashchange', syncLocation);
    window.addEventListener('popstate', syncLocation);
    return () => {
      window.removeEventListener('hashchange', syncLocation);
      window.removeEventListener('popstate', syncLocation);
    };
  }, []);

  useEffect(() => {
    if (!accountId) return;
    if (!location.hash) {
      window.scrollTo(0, 0);
      return;
    }
    if (location.fromTab) {
      const barStart = document.getElementById('journal-tabs-start');
      if (barStart && barStart.getBoundingClientRect().top < 0) barStart.scrollIntoView();
      return;
    }
    const target = document.getElementById(location.hash.slice(1)) ??
      (location.hash === '#daily-flow-field' ? document.getElementById('cycle-calendar') :
        view === 'symptoms' ? document.getElementById('symptom-heading') : null);
    if (!target) return;
    if (location.focus) {
      if (target.tabIndex < 0) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
    target.scrollIntoView({ block: 'start' });
  }, [accountId, location, shortcutReady, view]);

  function navigateWithinJournal(event: MouseEvent<HTMLElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
    if (!link?.hash) return;
    event.preventDefault();
    if (window.location.hash !== link.hash) window.history.pushState(null, '', link.hash);
    const fromTab = link.hash !== '#consultation-report' && Boolean(link.closest('.journal-nav, .journal-subnav'));
    setLocation({ hash: link.hash, fromTab, focus: !fromTab });
  }
  useEffect(() => {
    if (accountId === undefined) return;
    try {
      setLanguage(localStorage.getItem('mc-language:' + accountId) === 'hi' ? 'hi' : 'en');
      if (localStorage.getItem('mc-setup:' + accountId)) setSkipSetupFor(accountId);
    } catch { setLanguage('en'); }
  }, [accountId]);

  function openPeriod(date: string, entry?: Period, returnToCalendar = false) {
    setEditing(entry ?? null);
    setPeriodPrefill((previous) => ({ date, revision: previous.revision + 1, returnToCalendar }));
    setStatus('');
    setError('');
  }

  function openCheckIn(date: string) {
    setSymptomPrefill((previous) => ({ date, revision: previous.revision + 1 }));
  }

  async function saveDailyLog(date: string, changes: DailyLogChanges) {
    const saved = await request<{ observation: Observation | null; symptoms: Entry[] }>('/daily-log/' + date, 'PATCH', changes);
    if (saved.observation) observations.applySaved(saved.observation);
    if (changes.symptoms) {
      setSymptomEntries((previous) => mergeSymptoms(previous.filter((entry) =>
        entry.log_date !== date || changes.symptoms?.[entry.symptom] !== null), saved.symptoms));
    }
  }

  useEffect(() => {
    let active = true;
    request<User>('/auth/me')
      .then((account) => {
        if (!active) return;
        try { setDiscreet(localStorage.getItem('mc-discreet:' + account.id) === 'on'); }
        catch { setDiscreet(false); }
        setUser(account);
      })
      .catch((failure) => {
        if (!active) return;
        if (failure instanceof ApiError && failure.status === 401) router.replace('/login');
        else setError(errorMessage(failure));
      })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (accountId === undefined) return;
    let active = true;
    setLoadingSymptoms(true);
    setSymptomHistoryError('');
    request<Entry[]>('/symptoms')
      .then((entries) => { if (active) setSymptomEntries(entries); })
      .catch((failure) => { if (active) setSymptomHistoryError(errorMessage(failure)); })
      .finally(() => { if (active) setLoadingSymptoms(false); });
    return () => { active = false; };
  }, [accountId]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoadingHistory(true);
    setHistoryFailed(false);
    request<Period[]>('/periods')
      .then((entries) => { if (active) setPeriods(entries); })
      .catch((failure) => {
        if (!active) return;
        if (failure instanceof ApiError && failure.status === 401) setUser(null);
        setHistoryFailed(true);
        setError(errorMessage(failure));
      })
      .finally(() => { if (active) setLoadingHistory(false); });
    return () => { active = false; };
  }, [user]);

  async function savePeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setError('');
    setStatus('');
    const start = String(fields.get('start_date'));
    const end = String(fields.get('end_date'));
    if (end && end < start) {
      setError('End date must be on or after the start date.');
      return;
    }
    setBusy(true);
    try {
      const entry = await request<Period>(editing ? '/periods/' + editing.id : '/periods', editing ? 'PUT' : 'POST', {
        start_date: start, end_date: end || null, flow: fields.get('flow'),
      });
      setPeriods((previous) => [...previous.filter((item) => item.id !== entry.id), entry].sort((a, b) => b.start_date.localeCompare(a.start_date)));
      const clickedDay = periodPrefill.date;
      const keepClickedDay = editing && periodPrefill.returnToCalendar &&
        clickedDay >= entry.start_date && clickedDay <= (entry.end_date ?? entry.start_date);
      setCalendarSelection((previous) => ({
        date: keepClickedDay ? clickedDay : entry.start_date, revision: previous.revision + 1,
      }));
      form.reset();
      setEditing(null);
      setPeriodPrefill((previous) => ({ date: '', revision: previous.revision + 1, returnToCalendar: false }));
      setStatus('Period saved.');
      if (periodPrefill.returnToCalendar) {
        window.history.replaceState(null, '', '#calendar-day-log');
        setLocation({ hash: '#calendar-day-log', focus: true });
      }
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        setUser(null);
        setPeriods([]);
        setEditing(null);
      }
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError('');
    try {
      await request('/auth/logout', 'POST');
      router.replace('/login');
      setUser(null);
      setPeriods([]);
      setEditing(null);
      setStatus('');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <JournalLanguage.Provider value={language}>
    <main lang={language} className="journal-shell" onClick={navigateWithinJournal}>
      <header className="site-header">
        <Link className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">✿</span> Menstrual Care <strong>AI</strong>
        </Link>
        {user && <div className="journal-account">
          <a className="account-initial" href="#journal-preferences" aria-label={t('Open account settings', 'अकाउंट की सेटिंग्स खोलें')}>{Array.from(user.name.trim())[0]?.toUpperCase() || '•'}</a>
          <button className="secondary" type="button" disabled={busy} onClick={() => void logout()}>{t('Log out', 'लॉग आउट')}</button>
        </div>}
      </header>

      <section className="journal">
        {checking ? <div className="journal-card journal-loading" role="status">Opening your journal…</div> : !user ? (
          <div>
            {status && <p className="form-status" role="status">{status}</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <Link className="primary" href="/login">Log in</Link>
          </div>
        ) : (
          <div className="journal-layout">
            <div id="journal-tabs-start" />
            <aside className="journal-navigation">
            <nav className="journal-nav" aria-label="Journal sections">
              {journalViews.map(({ id, en, hi, hash, mark }) => (
                <a key={id} href={'#' + hash} aria-current={view === id ? 'page' : undefined}>
                  <span aria-hidden="true">{mark}</span>{t(en, hi)}
                </a>
              ))}
            </nav>
            </aside>
            <div className="journal-workspace">
            <div className="journal-masthead" data-view={view}>
            <h1>{view === 'today' ? t('Your cycle journal', 'आपका पीरियड जर्नल') :
              view === 'settings' ? t('Profile Settings', 'सेटिंग्स') :
                journalViews.find((item) => item.id === view)?.[language]}</h1>
            {view === 'today' && !discreet && <p className="field-hint">{t('Welcome', 'स्वागत है')}, {user.name}</p>}
            </div>
            {(view === 'reports' || view === 'trends') && (
              <nav className="journal-subnav" aria-label="Report views">
                <a href="#patterns" aria-current={view === 'trends' ? 'page' : undefined}>{t('Cycle trends', 'साइकिल के ट्रेंड्स')}</a>
                <a href="#consultation-report" aria-current={location.hash === '#consultation-report' ? 'location' : undefined}>{t('Consultation report', 'डॉक्टर के लिए रिपोर्ट')}</a>
              </nav>
            )}
            <div id="today" className="journal-panel" hidden={view !== 'today'}>
            {!discreet && !loadingHistory && !historyFailed && !periods.length && skipSetupFor !== user.id && (
              <section className="journal-card journal-section" aria-labelledby="setup-heading">
                <h2 id="setup-heading">Add your last period</h2>
                <p className="field-hint">Start with the first day of your most recent period. You can add its end date if you know it.</p>
                <div className="hero-actions">
                  <a className="primary" href="#log-heading" onClick={() => openPeriod('')}>Add last period</a>
                  <button className="secondary" type="button" onClick={() => {
                    setSkipSetupFor(user.id);
                    try { localStorage.setItem('mc-setup:' + user.id, 'skipped'); } catch { /* The choice still applies on this page. */ }
                  }}>Skip for now</button>
                </div>
              </section>
            )}
            <TodayDashboard today={today} entries={symptomEntries} periods={periods} observations={observations.entries} hasPeriod={!!todayPeriod}
              discreet={discreet}
              historyReady={!loadingHistory && !historyFailed} onCalendarDay={(date) =>
                setCalendarSelection((previous) => ({ date, revision: previous.revision + 1 }))}
              logsReady={observations.ready && !loadingSymptoms && !symptomHistoryError}
              periodBusy={busy || loadingHistory || historyFailed}
              onCheckIn={() => openCheckIn(today)} onPeriod={() => openPeriod(today, todayPeriod)} />
            </div>
            <div className="journal-panel" hidden={view !== 'calendar'}>
            {loadingHistory ? <p id="cycle-calendar" role="status">Loading calendar…</p> : historyFailed ? (
              <p id="cycle-calendar">Calendar unavailable. Refresh to load your period history.</p>
            ) : (
              <CycleCalendar key={user.id + ':' + calendarSelection.revision}
                initialDate={calendarSelection.date || (location.hash === '#daily-flow-field' ? today : periods[0]?.start_date)}
                periods={periods} entries={symptomEntries} flowLabels={flowLabels}
                periodBusy={busy} periodStatus={view === 'calendar' ? status : ''}
                onLogPeriod={(date, period) => openPeriod(date, period, true)} onLogSymptom={openCheckIn}
                observations={observations.entries} saveObservation={observations.ready ? observations.save : undefined} />
            )}
            {observations.error && <p role="alert">{observations.error}</p>}
            </div>
            <div className="journal-panel" hidden={view !== 'period'}>
            <div className="journal-grid">
              <section className="journal-card" aria-labelledby="log-heading">
                <h2 id="log-heading">{editing ? t('Edit period', 'पीरियड बदलें') : t('Log a period', 'पीरियड दर्ज करें')}</h2>
                <form key={(editing?.id ?? 'new') + ':' + periodPrefill.revision} onSubmit={savePeriod}>
                  <label>{t('Start date', 'शुरू होने की तारीख')}<input type="date" name="start_date" defaultValue={editing?.start_date ?? periodPrefill.date} required /></label>
                  <label>{t('End date (optional)', 'खत्म होने की तारीख (वैकल्पिक)')}<input type="date" name="end_date" defaultValue={editing?.end_date ?? ''} aria-describedby="end-hint" /></label>
                  <p id="end-hint" className="field-hint">Leave this blank if your period is ongoing.</p>
                  <label>Flow (optional)
                    <select name="flow" defaultValue={editing?.flow ?? 'not_recorded'}>
                      <option value="not_recorded">Not recorded</option>
                      <option value="light">Light</option>
                      <option value="moderate">Moderate</option>
                      <option value="heavy">Heavy</option>
                    </select>
                  </label>
                  {error && <p className="form-error" role="alert">{error}</p>}
                  {status && <p className="form-status" role="status">{status}</p>}
                  <button type="submit" className="primary" disabled={busy || loadingHistory}>{busy ? t('Please wait…', 'कृपया रुकें…') : t('Save period', 'पीरियड सेव करें')}</button>
                  {editing && <button type="button" className="secondary" disabled={busy} onClick={() => openPeriod('')}>Cancel edit</button>}
                </form>
              </section>
              <section className="journal-card" aria-labelledby="history-heading">
                <h2 id="history-heading">Period history</h2>
                {loadingHistory ? <p role="status">Loading history…</p> : historyFailed ? (
                  <p className="field-hint">Could not load history. Refresh to try again.</p>
                ) : periods.length === 0 ? (
                  <p className="field-hint">Your saved periods will appear here.</p>
                ) : (
                  <ul className="period-history">
                    {periods.map((entry) => (
                      <li key={entry.id}>
                        <strong>{formatDate(entry.start_date)}{entry.end_date ? ' – ' + formatDate(entry.end_date) : ''}</strong>
                        <span>{entry.end_date ? flowLabels[entry.flow] : 'Ongoing · ' + flowLabels[entry.flow]}</span>
                        <a className="text-link" href="#log-heading" onClick={() => { if (!busy) openPeriod('', entry); }}>Edit<span className="visually-hidden"> period starting {formatDate(entry.start_date)}</span></a>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
            </div>
            <div id="symptoms" className="journal-panel" hidden={view !== 'symptoms'}>
            <DailyLog key={user.id + ':' + symptomPrefill.revision} initialDate={symptomPrefill.date}
              entries={symptomEntries} observations={observations.entries} ready={observations.ready && !loadingSymptoms && !symptomHistoryError}
              loadError={observations.error || symptomHistoryError} onSave={saveDailyLog} />
            <DailySymptoms key={'symptoms-' + user.id} entries={symptomEntries} setEntries={setSymptomEntries}
              loading={loadingSymptoms} historyError={symptomHistoryError}
              onExpired={() => { setUser(null); setEditing(null); setStatus(''); setError('Please log in again to continue.'); }} />
            {observations.ready && <WellnessCheckIn key={'wellness-' + user.id + '-' + symptomPrefill.revision}
              initialDate={symptomPrefill.date} entries={observations.entries} save={observations.save} />}
            {observations.error && <p role="alert">{observations.error}</p>}
            </div>
            <div className="journal-panel" hidden={view !== 'trends'}>
            {loadingHistory ? <p id="patterns" role="status">Loading cycle patterns…</p> : historyFailed ? (
              <p id="patterns">Cycle patterns will appear when period history loads.</p>
            ) : <CyclePatterns key={'patterns-' + user.id} periods={periods} entries={symptomEntries} />}
            {observations.ready && <ObservationTrends entries={observations.entries} />}
            </div>
            <div className="journal-panel" hidden={view !== 'reports'}>
            <ReportAnalytics key={'analytics-' + user.id} periods={periods} entries={symptomEntries}
              loading={loadingHistory || loadingSymptoms} error={historyFailed || Boolean(symptomHistoryError)} />
            <ReportDownload active={view === 'reports'} key={'consultation-' + user.id} periods={periods} entries={symptomEntries} observations={observations.entries} onExpired={() => { setUser(null); setEditing(null); setStatus(''); setError('Please log in again to continue.'); }} />
            </div>
            {view === 'insights' && <div className="journal-panel">
              <AiInsights periods={periods} today={today} loading={loadingHistory} error={historyFailed} />
            </div>}
            <div className="journal-panel" hidden={view !== 'settings'}>
            <div id="journal-preferences" className="profile-settings-grid">
            <section className="journal-card profile-card account-details" aria-labelledby="account-heading">
              <div className="account-card-heading">
                <span className="account-initial" aria-hidden="true">{Array.from(user.name.trim())[0]?.toUpperCase() || '•'}</span>
                <h2 id="account-heading">{t('Personal details', 'व्यक्तिगत जानकारी')}</h2>
              </div>
              <dl><div><dt>{t('Name', 'नाम')}</dt><dd>{user.name}</dd></div>
                <div><dt>{t('Email', 'ईमेल')}</dt><dd>{user.email}</dd></div></dl>
            </section>
            <ProfileCycleSettings periods={periods} today={today} loading={loadingHistory} failed={historyFailed} onOpenPeriod={openPeriod} />
            <JournalPreferences key={'preferences-' + user.id} accountId={user.id} language={language} />
            <section className="journal-card profile-card profile-language" aria-labelledby="profile-language-heading">
              <h2 id="profile-language-heading">{t('Language', 'भाषा')}</h2>
              <label>
                <span className="visually-hidden">{t('Journal language', 'जर्नल की भाषा')}</span>
                <select aria-label="Language / भाषा" value={language} onChange={(event) => {
                  const next = event.target.value === 'hi' ? 'hi' : 'en';
                  setLanguage(next);
                  try { localStorage.setItem('mc-language:' + user.id, next); } catch { /* Keep this session's choice. */ }
                }}>
                  <option value="en">English</option><option value="hi">हिन्दी</option>
                </select>
              </label>
            </section>
            <PrivacySettings key={'privacy-' + user.id} onExpired={() => { setUser(null); setEditing(null); setStatus(''); setError('Please log in again to continue.'); }}
              discreet={discreet} onDiscreetChange={(enabled) => {
                setDiscreet(enabled);
                try { localStorage.setItem('mc-discreet:' + user.id, enabled ? 'on' : 'off'); } catch { /* Keep this session's choice. */ }
              }} onDeleted={() => {
              try {
                localStorage.removeItem('mc-language:' + user.id);
                localStorage.removeItem('mc-reminder:' + user.id);
                localStorage.removeItem('mc-reminder-sent:' + user.id);
                localStorage.removeItem('mc-setup:' + user.id);
                localStorage.removeItem('mc-discreet:' + user.id);
              } catch { /* The account has already been deleted. */ }
              setUser(null);
              setPeriods([]);
              setEditing(null);
              setError('');
              setStatus('Your account and saved records were deleted.');
            }} />
            <ProfileFaq />
            </div>
            </div>
            <div className="journal-panel" hidden={view !== 'learn'}><Learn /></div>
            </div>
          </div>
        )}
      </section>
    </main>
    </JournalLanguage.Provider>
  );
}
