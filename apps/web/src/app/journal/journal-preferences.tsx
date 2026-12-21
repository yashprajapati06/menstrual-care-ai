import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { localDate } from './dates';
import { type Language, useJournalText } from './language';

type Reminder = { time: string; dismissed: string; lead: number; browser: boolean };

function readReminder(key: string): Reminder {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (saved && typeof saved.time === 'string' && typeof saved.dismissed === 'string') {
      return { time: saved.time, dismissed: saved.dismissed, lead: [15, 30].includes(saved.lead) ? saved.lead : 0,
        browser: saved.browser === true };
    }
  } catch { /* An unreadable preference can be set again. */ }
  return { time: '', dismissed: '', lead: 0, browser: false };
}

export function JournalPreferences({ accountId, language }: {
  accountId: number;
  language: Language;
}) {
  const t = useJournalText();
  const key = 'mc-reminder:' + accountId;
  const [reminder, setReminder] = useState(() => readReminder(key));
  const [draft, setDraft] = useState(reminder.time);
  const [lead, setLead] = useState(reminder.lead);
  const [browser, setBrowser] = useState(reminder.browser);
  const [notice, setNotice] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [status, setStatus] = useState('');
  const date = localDate();
  const [hours, minutes] = reminder.time.split(':').map(Number);
  const due = Boolean(reminder.time && now.getHours() * 60 + now.getMinutes() >= Math.max(0, hours * 60 + minutes - reminder.lead)
    && reminder.dismissed !== date);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!due || !reminder.browser || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const sentKey = 'mc-reminder-sent:' + accountId;
    try {
      if (localStorage.getItem(sentKey) === date) return;
      new Notification('Time for your check-in.', { tag: 'journal-check-in' });
      localStorage.setItem(sentKey, date);
    } catch { /* The in-app reminder still appears. */ }
  }, [accountId, date, due, reminder.browser]);

  function save(next: Reminder) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setReminder(next);
      setStatus(next.dismissed ? t('Reminder dismissed for today.', 'आज का रिमाइंडर बंद है।') :
        next.time ? t('Reminder saved.', 'रिमाइंडर सेव हो गया।') : t('Reminder turned off.', 'रिमाइंडर बंद है।'));
    } catch {
      setStatus(t('Could not save the reminder in this browser.', 'इस ब्राउज़र में रिमाइंडर सेव नहीं हुआ।'));
    }
  }

  return (
    <section className="journal-card profile-card profile-reminders" aria-labelledby="preferences-heading">
      <h2 id="preferences-heading">{t('Reminders', 'रिमाइंडर')}</h2>
        <form onSubmit={(event) => { event.preventDefault(); save({ time: draft, dismissed: '', lead, browser }); }}>
          <label>{t('Daily reminder time', 'रोज़ के रिमाइंडर का समय')}
            <input type="time" value={draft} required onChange={(event) => setDraft(event.target.value)} />
          </label>
          <label>Remind me
            <select value={lead} onChange={(event) => setLead(Number(event.target.value))}>
              <option value={0}>At the selected time</option><option value={15}>15 minutes before</option><option value={30}>30 minutes before</option>
            </select>
          </label>
          <label className="reminder-opt-in"><input type="checkbox" checked={browser} onChange={async (event) => {
            if (!event.target.checked) { setBrowser(false); setNotice(''); return; }
            try {
              if (typeof Notification !== 'undefined' && await Notification.requestPermission() === 'granted') {
                setBrowser(true);
                setNotice('Browser notifications allowed. Save your reminder to apply.');
                return;
              }
            } catch { /* Permissions can be unavailable in embedded browsers. */ }
            setNotice('Browser notifications are unavailable or blocked. The in-app reminder is still available.');
          }} /> Also show a browser notification</label>
          {notice && <p role="status">{notice}</p>}
          <p className="field-hint">{t('Reminders appear while this journal is open. Browser notifications also need permission.', 'रिमाइंडर जर्नल खुला होने पर दिखते हैं। ब्राउज़र नोटिफिकेशन के लिए अनुमति चाहिए।')}</p>
          <div className="hero-actions">
            <button className="secondary" type="submit">{t('Save reminder', 'रिमाइंडर सेव करें')}</button>
            {reminder.time && <button className="text-link" type="button" onClick={() => {
              save({ time: '', dismissed: '', lead: 0, browser: false });
              setDraft(''); setLead(0); setBrowser(false); setNotice('');
            }}>{t('Turn off', 'बंद करें')}</button>}
          </div>
        </form>
      {status && <p role="status">{status}</p>}
      {due && createPortal(<aside className="journal-reminder" lang={language} aria-label="Check-in reminder">
        <p role="status">{t('Time for your check-in.', 'चेक-इन का समय हो गया है।')}</p>
        <a href="#symptom-heading" className="text-link">{t('Open check-in', 'चेक-इन खोलें')}</a>
        <button className="secondary" type="button" onClick={() => save({ ...reminder, dismissed: date })}>{t('Dismiss today', 'आज के लिए बंद करें')}</button>
      </aside>, document.body)}
    </section>
  );
}
