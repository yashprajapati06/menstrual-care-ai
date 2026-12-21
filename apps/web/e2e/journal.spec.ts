import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext } from '@playwright/test';

const showView = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('navigation', { name: 'Journal sections' }).getByRole('link', { name, exact: true }).click();

async function deleteTestAccount(request: APIRequestContext, headers: Record<string, string>, password: string) {
  const timeout = 70_000;
  test.setTimeout(test.info().timeout + timeout);
  await expect.poll(async () => {
    const response = await request.delete('/api/v1/privacy/account', { headers, data: { password } });
    if (response.status() !== 429) expect(response.status(), 'disposable account cleanup').toBe(204);
    return response.status();
  }, { timeout, intervals: [2000, 5000, 10000], message: 'Remove the disposable test account after any rate-limit cooldown' }).toBe(204);
}

test('Calendar opens a newly saved period and keeps earlier periods editable', async ({ page, request, baseURL }) => {
  const email = 'calendar-e2e-' + randomUUID() + '@example.com';
  const password = randomUUID();
  const headers = { Origin: baseURL! };
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const date = (offset: number) => new Date(today + offset * 86_400_000).toISOString().slice(0, 10);
  const formatter = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
  const label = (offset: number) => formatter.format(new Date(date(offset)));
  expect((await request.post('/api/v1/auth/register', {
    headers, data: { name: 'Synthetic calendar test', email, password },
  })).status()).toBe(201);

  try {
    for (const offset of [-112, -84, -56, -28]) {
      expect((await request.post('/api/v1/periods', { headers, data: {
        start_date: date(offset), end_date: date(offset + 3), flow: 'light',
      } })).status()).toBe(201);
    }
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await showView(page, 'Calendar');
    const calendar = page.locator('#cycle-calendar');
    const details = page.locator('#calendar-day-log');
    const estimate = calendar.locator('.calendar-estimate');
    const jump = calendar.getByLabel('Jump to month');
    const day = (offset: number) => calendar.getByRole('button', { name: new RegExp('^' + label(offset) + '(,|$)') });
    const save = page.getByRole('button', { name: 'Save period', exact: true });
    await expect(details.getByRole('heading')).toHaveText(label(-28));
    await expect(estimate).toContainText(label(-2) + ' to ' + label(2));

    await jump.fill(date(-5).slice(0, 7));
    await day(-5).click();
    await details.getByRole('link', { name: 'Log period', exact: true }).click();
    await expect(page.getByLabel('Start date')).toHaveValue(date(-5));
    await page.getByLabel('End date (optional)').fill(date(-3));
    await save.click();
    await expect(details.getByRole('heading')).toHaveText(label(-5));
    await expect(day(-5)).toHaveAttribute('aria-pressed', 'true');
    await expect(day(-5)).toHaveClass('recorded');
    await expect(estimate).toContainText(label(16) + ' to ' + label(25));

    await jump.fill(date(-27).slice(0, 7));
    await day(-27).click();
    await details.getByRole('link', { name: 'Edit period', exact: true }).click();
    await expect(page.getByLabel('Start date')).toHaveValue(date(-28));
    await page.getByLabel('Flow (optional)').selectOption('heavy');
    await save.click();
    await expect(details.getByRole('heading')).toHaveText(label(-27));
    await expect(details).toContainText('Heavy flow');

    await page.reload();
    await expect(details.getByRole('heading')).toHaveText(label(-5));
    await jump.fill(date(-27).slice(0, 7));
    await day(-27).click();
    await expect(details).toContainText('Heavy flow');
  } finally {
    await deleteTestAccount(request, headers, password);
  }
});

test('journal sections stay unique after editing a period', async ({ page, request, baseURL }) => {
  const email = 'journal-e2e-' + randomUUID() + '@example.com';
  const password = randomUUID();
  const headers = { Origin: baseURL! };
  const registered = await request.post('/api/v1/auth/register', {
    headers, data: { name: 'Synthetic browser test', email, password },
  });
  expect(registered.status()).toBe(201);

  try {
    for (const [start_date, end_date] of [
      ['2026-09-01', '2026-09-05'],
      ['2026-09-29', '2026-10-03'],
      ['2026-10-27', '2026-10-31'],
    ]) {
      const entry = await request.post('/api/v1/periods', {
        headers, data: { start_date, end_date, flow: 'moderate' },
      });
      expect(entry.status()).toBe(201);
    }
    for (const date of ['2026-09-01', '2026-10-28']) {
      const symptom = await request.put('/api/v1/symptoms/' + date + '/cramps', {
        headers, data: { severity: 'mild' },
      });
      expect(symptom.status()).toBe(200);
    }

    const keyWarnings: string[] = [];
    page.on('console', (message) => {
      if (/same key|unique "key" prop/i.test(message.text())) keyWarnings.push(message.text());
    });
    const checkSections = async () => {
      for (const id of ['symptoms', 'consultation-report']) {
        await expect(page.locator('#' + id)).toHaveCount(1);
      }
    };

    await page.goto('/journal');
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/journal$/);
    await expect(page.getByRole('heading', { name: 'Your cycle journal' })).toBeVisible();
    await expect(page.locator('.journal-layout')).toHaveCSS('display', 'grid');
    const cycleCircle = page.locator('.cycle-day');
    const circleBox = await cycleCircle.boundingBox();
    const weekBox = await page.locator('.week-card').boundingBox();
    expect(circleBox!.width).toBeCloseTo(circleBox!.height, 0);
    expect(weekBox!.x).toBeGreaterThan(circleBox!.x + circleBox!.width);
    const wellnessBox = await page.getByRole('region', { name: 'Today’s wellness' }).boundingBox();
    expect(wellnessBox!.y).toBeGreaterThan(weekBox!.y + weekBox!.height);
    const tilesBox = await page.getByRole('region', { name: 'Quick Logs' }).boundingBox();
    expect(tilesBox!.y).toBeGreaterThan(wellnessBox!.y + wellnessBox!.height);
    const summary = page.getByRole('region', { name: 'Journal summary' });
    const summaryBox = await summary.boundingBox();
    expect(summaryBox!.y).toBeGreaterThan(tilesBox!.y + tilesBox!.height);
    const insights = page.getByRole('region', { name: 'AI Insights' });
    await expect(insights).toContainText('Review your cycle summary and ask how to use the journal.');
    const insightsBox = await insights.boundingBox();
    expect(insightsBox!.y).toBeGreaterThan(summaryBox!.y + summaryBox!.height);
    await expect(summary.locator('[data-summary="cycle"] .summary-value')).toHaveText('28 days');
    await expect(summary.locator('[data-summary="period"] .summary-value')).toHaveText('5 days');
    await insights.getByRole('link', { name: 'Open AI Insights' }).click();
    await expect(page).toHaveURL(/#ai-insights$/);
    const health = page.getByRole('region', { name: 'Health chat', exact: true });
    await page.route('**/api/v1/health-chat', async (route) => {
      const { messages } = route.request().postDataJSON();
      expect(messages.map((entry: { role: string }) => entry.role)).toEqual(
        messages.length === 1 ? ['user'] : ['user', 'assistant', 'user'],
      );
      await route.fulfill({ json: { reply: messages.length === 1 ? 'Sample health answer.' : 'Sample follow-up answer.' } });
    });
    const question = health.getByRole('textbox', { name: 'Question' });
    await question.fill('Why do people need sleep?');
    await health.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(health.getByRole('log')).toContainText('Sample health answer.');
    await question.fill('What about teens?');
    await health.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(health.getByRole('log')).toContainText('Sample follow-up answer.');
    await health.getByRole('button', { name: 'New chat' }).click();
    await expect(health.getByRole('log')).not.toContainText('Sample health answer.');
    await page.unroute('**/api/v1/health-chat');
    await page.locator('.insights-journal-help > summary').click();
    const chat = page.getByRole('region', { name: 'Journal help chat' });
    const cycleSummary = page.getByRole('complementary', { name: 'Your cycle summary' });
    await expect(chat.getByRole('button', { name: 'Send' })).toBeDisabled();
    await chat.getByRole('textbox', { name: 'Message' }).fill('How does the journal estimate my next period?');
    const reply = page.waitForResponse((response) => response.url().endsWith('/api/v1/journal-help'));
    await chat.getByRole('button', { name: 'Send' }).click();
    expect((await reply).status()).toBe(200);
    await expect(chat.getByRole('log')).toContainText('The journal needs at least four starts.');
    await expect(chat.getByRole('textbox', { name: 'Message' })).toHaveValue('');
    if (process.env.TEST_LIVE_GEMINI === '1') {
      await chat.getByLabel('Use Gemini (18+)', { exact: true }).check();
      await chat.getByRole('textbox', { name: 'Message' }).fill('How do I use Calendar?');
      const providerReply = page.waitForResponse((response) =>
        response.url().endsWith('/api/v1/journal-help') && response.request().method() === 'POST');
      await chat.getByRole('button', { name: 'Send' }).click();
      expect((await (await providerReply).json()).gemini_reply).toEqual(expect.any(String));
      await expect(chat.getByRole('log').getByText('Gemini', { exact: true })).toBeVisible();
    }
    await expect(cycleSummary.getByText('28 days', { exact: true })).toBeVisible();
    await expect(cycleSummary.getByText('5 days', { exact: true })).toBeVisible();
    const chatBox = await chat.boundingBox();
    expect((await cycleSummary.boundingBox())!.x).toBeGreaterThan(chatBox!.x + chatBox!.width);
    await chat.getByRole('link', { name: 'Open Calendar' }).last().click();
    await expect(page.locator('#cycle-calendar')).toBeVisible();
    const statusPattern = '**/api/v1/journal-help/status';
    const chatPattern = '**/api/v1/journal-help';
    const sentSummaries: unknown[] = [];
    await page.route(statusPattern, (route) => route.fulfill({
      json: { gemini_available: true, cycle_summary_available: true },
    }));
    await page.route(chatPattern, (route) => {
      const { cycle_summary } = route.request().postDataJSON();
      sentSummaries.push(cycle_summary);
      return route.fulfill({ json: {
        topic: 'calendar', gemini_reply: 'Sample Gemini response.',
        ...(cycle_summary && { summary_included: true }),
      } });
    });
    await showView(page, 'AI Insights');
    await page.locator('.insights-journal-help > summary').click();
    await chat.getByLabel('Use Gemini (18+)', { exact: true }).check();
    const share = chat.getByLabel('Share these values with Gemini for this reply', { exact: true });
    await expect(share).not.toBeChecked();
    await expect(chat.getByRole('group', { name: 'Optional cycle summary' })).toContainText('Average cycle length: 28 days');
    await share.check();
    await chat.getByRole('textbox', { name: 'Message' }).fill('Calendar');
    await chat.getByRole('button', { name: 'Send' }).click();
    await expect(chat.getByRole('log')).toContainText('Gemini · cycle summary included');
    expect(sentSummaries[0]).toEqual({ cycle_day: expect.any(Number), average_cycle_days: 28, average_period_days: 5 });
    await expect(share).not.toBeChecked();
    await chat.getByRole('textbox', { name: 'Message' }).fill('Calendar again');
    await chat.getByRole('button', { name: 'Send' }).click();
    await expect.poll(() => sentSummaries.length).toBe(2);
    expect(sentSummaries[1]).toBeUndefined();
    await page.unroute(statusPattern);
    await page.unroute(chatPattern);
    await showView(page, 'Today');

    const edit = page.getByRole('link', { name: /Edit period starting 27 Oct 2026/ });
    const patterns = page.locator('#patterns');
    const duration = patterns.locator('.trend-chart').filter({ hasText: 'Recent period durations' });
    await expect(duration.getByText('5 days', { exact: true })).toHaveCount(3);
    await checkSections();

    await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
    await expect(page.locator('#consultation-report')).toBeHidden();
    await showView(page, 'Period log');
    await edit.click();
    await page.getByLabel('End date (optional)').fill('2026-11-01');
    await page.getByRole('button', { name: 'Save period', exact: true }).click();
    await expect(page.getByText('Period saved.', { exact: false })).toBeVisible();
    await showView(page, 'Today');
    await expect(summary.locator('[data-summary="period"] .summary-value')).toHaveText('5.3 days');
    await showView(page, 'Trends');
    await expect(duration.getByText('6 days', { exact: true })).toBeVisible();
    await expect(duration.getByText('6 days', { exact: true })).toHaveCount(1);
    await expect(duration.getByText('5 days', { exact: true })).toHaveCount(2);
    await expect(patterns.locator('dd').filter({ hasText: '5.3 days' })).toHaveCount(1);
    await checkSections();

    await page.reload();
    await expect(duration.getByText('6 days', { exact: true })).toHaveCount(1);
    await checkSections();
    expect(keyWarnings).toEqual([]);

    await showView(page, 'Settings');
    const profile = page.locator('#journal-preferences');
    await expect(page.getByRole('heading', { name: 'Profile Settings', level: 1 })).toBeVisible();
    await expect(profile.getByRole('region')).toHaveCount(6);
    const personal = profile.getByRole('region', { name: 'Personal details' });
    await expect(personal.getByText(email, { exact: true })).toBeVisible();
    const cycle = profile.getByRole('region', { name: 'Cycle settings' });
    await expect(cycle.getByText('28 days', { exact: true })).toBeVisible();
    await expect(cycle.getByText('5.3 days', { exact: true })).toBeVisible();
    const faq = profile.getByRole('region', { name: 'Help & FAQ' });
    await expect(faq.locator('details')).toHaveCount(3);
    await expect(faq.locator('details[open]')).toHaveCount(0);
    await faq.getByText('How is my next period estimated?', { exact: true }).press('Enter');
    await expect(faq.getByText(/at least four start dates/)).toBeVisible();
    await faq.getByRole('link', { name: 'Open Calendar' }).click();
    await expect(page.locator('#cycle-calendar')).toBeVisible();
    await showView(page, 'Settings');
    await faq.getByText('Who can see my journal?', { exact: true }).click();
    await expect(faq.getByText(/active consultation share link/)).toBeVisible();
    await expect(faq.getByText(/at least four start dates/)).toBeHidden();
    await faq.getByText('How can I back up my data?', { exact: true }).click();
    await expect(faq.getByText(/separate local database backup/)).toBeVisible();
    await faq.getByRole('link', { name: 'Go to data download' }).click();
    await expect(page).toHaveURL(/#privacy-settings$/);
    await expect(profile.getByRole('button', { name: 'Download my data' })).toBeVisible();
    await cycle.getByRole('link', { name: 'Edit last period' }).click();
    await expect(page.getByLabel('Start date', { exact: true })).toHaveValue('2026-10-27');
    await expect(page.getByLabel('End date (optional)')).toHaveValue('2026-11-01');

    for (const [start_date, end_date] of [['2025-01-02', '2025-01-05'], ['2025-01-30', '2025-02-02']]) {
      expect((await request.post('/api/v1/periods', { headers, data: { start_date, end_date } })).status()).toBe(201);
    }
    for (const symptom of ['headache', 'fatigue']) {
      expect((await request.put('/api/v1/symptoms/2025-01-31/' + symptom, {
        headers, data: { severity: 'mild' },
      })).status()).toBe(200);
    }
    await page.reload();
    await showView(page, 'Reports');
    const reportViews = page.getByRole('navigation', { name: 'Report views' });
    await expect(reportViews.getByRole('link')).toHaveText(['Cycle trends', 'Consultation report']);
    await page.goto('/journal#pcos-research');
    await expect(page.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible();
    await expect(page.locator('#pcos-research')).toHaveCount(0);
    const analytics = page.getByRole('region', { name: 'Journal analytics' });
    await analytics.getByLabel('Report month').selectOption('2026-10');
    await expect(analytics.locator('.trend-chart').filter({ hasText: 'Cycle lengths' }).getByText('28 days', { exact: true })).toBeVisible();
    await expect(analytics.locator('.trend-chart').filter({ hasText: 'Period durations' }).getByText('6 days', { exact: true })).toBeVisible();
    await expect(analytics.locator('.trend-chart').filter({ hasText: 'Days by symptom' }).getByText('Cramps', { exact: true })).toBeVisible();
    const exportCsv = async () => {
      const [download] = await Promise.all([page.waitForEvent('download'), analytics.getByRole('button', { name: 'Export CSV' }).click()]);
      return { name: download.suggestedFilename(), contents: await readFile((await download.path())!, 'utf8') };
    };
    const monthly = await exportCsv();
    expect(monthly.name).toBe('menstrual-care-monthly-2026-10.csv');
    expect(monthly.contents).toContain('"monthly","2026-10","symptom_days","Cramps","","","1",""');
    expect(monthly.contents).toContain('"2026-10-27","2026-11-01","6",""');
    await analytics.getByRole('button', { name: 'Yearly Comparison' }).click();
    await expect(analytics.locator('.trend-chart').filter({ hasText: 'Average period duration' }).getByRole('listitem')).toHaveCount(2);
    await expect(analytics.locator('.trend-chart').filter({ hasText: 'Average period duration' }).getByText('5.3 days', { exact: true })).toBeVisible();
    const yearly = await exportCsv();
    expect(yearly.name).toBe('menstrual-care-yearly-comparison.csv');
    expect(yearly.contents).toContain('"yearly","2025","cycle_length","2025","","","28","1"');
    expect(yearly.contents).toContain('"yearly","2025","symptom_days","2025","","","1",""');
    await analytics.getByRole('link', { name: 'Consultation PDF' }).click();
    await expect(page).toHaveURL(/#consultation-report$/);
    const report = page.locator('#consultation-report');
    await report.getByLabel('Report date range').selectOption('custom');
    await expect(report.getByRole('button', { name: 'Download consultation PDF' })).toBeDisabled();
    await report.getByLabel('Report start date').fill('2026-10-27');
    await report.getByLabel('Report end date').fill('2026-10-31');
    await expect(report.getByRole('status').filter({ hasText: '1 period records · 1 symptom entries' })).toBeVisible();
    const [pdf] = await Promise.all([
      page.waitForEvent('download'),
      report.getByRole('button', { name: 'Download consultation PDF' }).click(),
    ]);
    expect(pdf.suggestedFilename()).toBe('menstrual-care-consultation.pdf');

    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Log in to your journal' })).toBeVisible();
    await expect(page.locator('#symptoms')).toHaveCount(0);
  } finally {
    await deleteTestAccount(request, headers, password);
  }
});

test('daily check-in updates Today, Calendar, Trends and editable history', async ({ page, browser, request, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    class TestNotification {
      static permission = 'default';
      static async requestPermission() { TestNotification.permission = 'granted'; return 'granted'; }
      constructor(title: string) { sessionStorage.setItem('test-notification', title); }
    }
    Object.defineProperty(window, 'Notification', { value: TestNotification, configurable: true });
  });
  const email = 'check-in-e2e-' + randomUUID() + '@example.com';
  const password = randomUUID();
  const headers = { Origin: baseURL! };
  const reportReads: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'GET' && /\/reports\/(consultation-preview|shares)/.test(request.url())) reportReads.push(request.url());
  });
  expect((await request.post('/api/v1/auth/register', {
    headers, data: { name: 'Synthetic check-in test', email, password },
  })).status()).toBe(201);

  try {
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    const today = page.getByRole('region', { name: 'Today', exact: true });
    const summary = today.getByRole('region', { name: 'Journal summary' });
    const summaryValue = (metric: string) => summary.locator(`[data-summary="${metric}"] .summary-value`);
    const tiles = today.getByRole('region', { name: 'Quick Logs' });
    const todayWellness = today.getByRole('region', { name: 'Today’s wellness' });
    const todaySymptoms = todayWellness.locator('.today-entries');
    await expect(today.getByText('No symptoms logged for today.')).toBeVisible();
    await expect(todayWellness.getByText('Not logged', { exact: true })).toHaveCount(4);
    await expect(today.locator('.cycle-day dd')).toHaveText('—');
    await expect(summaryValue('logged')).toHaveText('0 days');
    await expect(summaryValue('sleep')).toHaveText('—');
    const navigation = page.getByRole('navigation', { name: 'Journal sections' });
    await expect(navigation.getByRole('link')).toHaveCount(9);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await expect(page.locator('.journal-panel:not([hidden])')).toHaveCSS('animation-name', 'none');
    await expect(page.getByRole('heading', { name: 'Add your last period' })).toBeVisible();
    await showView(page, 'AI Insights');
    const mobileSummary = page.getByRole('complementary', { name: 'Your cycle summary' });
    await expect(mobileSummary.getByText('Log a period to see your summary.')).toBeVisible();
    const mobileChatBox = await page.getByRole('region', { name: 'Health chat', exact: true }).boundingBox();
    expect((await mobileSummary.boundingBox())!.y).toBeGreaterThan(mobileChatBox!.y + mobileChatBox!.height);
    await showView(page, 'Today');
    await page.getByRole('link', { name: 'Add last period', exact: true }).click();
    await expect(page.getByLabel('Start date', { exact: true })).toBeVisible();
    await showView(page, 'Today');
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page.getByRole('heading', { name: 'Add your last period' })).toHaveCount(0);
    expect(reportReads).toHaveLength(0);
    const date = (await today.locator('time').getAttribute('datetime'))!;
    await expect(tiles.getByRole('link')).toHaveCount(5);
    await tiles.getByRole('link', { name: 'Period', exact: true }).click();
    await expect(page.getByLabel('Start date', { exact: true })).toHaveValue(date);

    await showView(page, 'Today');
    await tiles.getByRole('link', { name: 'Symptoms', exact: true }).click();
    const section = page.locator('#symptoms');
    const log = section.getByRole('region', { name: 'Daily log', exact: true });
    await expect(log.getByLabel('Log date')).toHaveValue(date);
    await log.getByRole('group', { name: 'Flow', exact: true }).getByRole('button', { name: 'Spotting', exact: true }).click();
    await log.getByRole('button', { name: 'Happy', exact: true }).click();
    await log.getByRole('button', { name: 'Cramps', exact: true }).click();
    await log.getByRole('button', { name: 'Fatigue', exact: true }).click();
    await log.getByLabel('Fatigue severity').selectOption('moderate');
    await log.getByLabel('Notes').fill('Synthetic daily note');
    const dailySave = page.waitForResponse((response) =>
      response.url().endsWith('/daily-log/' + date) && response.request().method() === 'PATCH');
    await log.getByRole('button', { name: 'Save Log' }).click();
    expect((await dailySave).status()).toBe(200);
    await expect(log.getByText('Daily log saved.')).toBeVisible();
    await showView(page, 'Today');
    await expect(todaySymptoms.getByText(/Cramps.*mild/i)).toBeVisible();
    await expect(today.getByText(/Fatigue.*moderate/i)).toBeVisible();
    const calendar = page.locator('#cycle-calendar');
    await showView(page, 'Calendar');
    await expect(calendar.locator('.journal-month button.estimated')).toHaveCount(0);
    await expect(calendar.getByRole('button', { name: /Symptoms/ })).toBeVisible();
    await calendar.getByRole('button', { name: 'Previous month' }).click();
    await expect(calendar.getByRole('button', { name: /Symptoms/ })).toHaveCount(0);
    await calendar.getByRole('button', { name: 'Go to today' }).click();
    await expect(calendar.getByRole('button', { name: /Symptoms/, pressed: true })).toBeVisible();
    await calendar.getByLabel('Jump to month').fill('2025-01');
    await expect(calendar.getByRole('heading', { name: 'January 2025' })).toBeVisible();
    await calendar.locator('.calendar-details').scrollIntoViewIfNeeded();
    await expect.poll(() => navigation.evaluate((nav) => Math.round(nav.getBoundingClientRect().top))).toBe(6);
    await page.goBack();
    await expect(navigation.getByRole('link', { name: 'Today', exact: true })).toHaveAttribute('aria-current', 'page');
    await page.goForward();
    await expect(navigation.getByRole('link', { name: 'Calendar', exact: true })).toHaveAttribute('aria-current', 'page');
    await showView(page, 'Today');
    await tiles.getByRole('link', { name: 'Flow', exact: true }).click();
    const flow = calendar.getByRole('combobox', { name: 'Daily flow', exact: true });
    await expect(flow).toBeFocused();
    await expect(calendar.locator('button[aria-current="date"]')).toHaveAttribute('aria-pressed', 'true');
    await flow.selectOption('light');
    await calendar.getByRole('button', { name: 'Save daily flow' }).click();
    await expect(calendar.getByText(/Recorded daily flow: light/)).toBeVisible();
    await showView(page, 'Today');
    await tiles.getByRole('link', { name: 'Sleep', exact: true }).click();
    const wellness = page.getByRole('region', { name: 'Mood, energy and sleep' });
    await expect(wellness.getByLabel('Wellness date')).toHaveValue(date);
    await expect(wellness.getByLabel('Sleep (hours)')).toBeFocused();
    await showView(page, 'Today');
    await tiles.getByRole('link', { name: 'Mood', exact: true }).click();
    const mood = wellness.getByRole('combobox', { name: 'Mood', exact: true });
    await expect(wellness.getByLabel('Wellness date')).toHaveValue(date);
    await expect(mood).toBeFocused();
    await mood.selectOption('calm');
    await wellness.getByRole('combobox', { name: 'Energy', exact: true }).selectOption('steady');
    await wellness.getByLabel('Sleep (hours)').fill('7.5');
    await wellness.getByRole('button', { name: 'Save wellness check-in' }).click();
    await expect(wellness.getByText('Wellness check-in saved.')).toBeVisible();
    await showView(page, 'Today');
    await expect(summaryValue('logged')).toHaveText('1 day');
    await expect(summaryValue('sleep')).toHaveText('7.5 h');
    await showView(page, 'Trends');
    await expect(page.getByText(/Flow: light.*Mood: calm.*Energy: steady.*Sleep: 7.5 h/)).toBeVisible();
    await expect(page.locator('#patterns').getByText(/Record four period starts/)).toBeVisible();
    for (const offset of [94, 66, 38, 10]) {
      const start = new Date(Date.parse(date) - offset * 86400000);
      const end = new Date(start.getTime() + 4 * 86400000);
      expect((await request.post('/api/v1/periods', { headers, data: {
        start_date: start.toISOString().slice(0, 10), end_date: end.toISOString().slice(0, 10),
      } })).status()).toBe(201);
    }
    for (const [offset, sleep_minutes] of [[2, 390], [31, 600]]) {
      const logDate = new Date(Date.parse(date) - offset * 86400000).toISOString().slice(0, 10);
      expect((await request.patch('/api/v1/observations/' + logDate, { headers, data: { sleep_minutes } })).status()).toBe(200);
    }
    await expect(page.locator('#patterns').getByText('1 day logged', { exact: true })).toHaveCount(2);

    await showView(page, 'Daily Log');
    await section.getByLabel('Filter by date').fill(date);
    await section.getByLabel('Filter by symptom').selectOption('cramps');
    await expect(section.getByRole('button', { name: 'Edit severity' })).toHaveCount(1);
    await section.getByRole('button', { name: 'Edit severity' }).click();
    await section.getByLabel('New severity').selectOption('moderate');
    await section.getByRole('button', { name: 'Save severity' }).click();
    await expect(section.getByText('Severity updated.')).toBeVisible();
    await showView(page, 'Today');
    await expect(todaySymptoms.getByText(/Cramps.*moderate/i)).toBeVisible();
    await showView(page, 'Calendar');
    await expect(calendar.locator('.calendar-details').getByRole('listitem').filter({ hasText: /Cramps.*moderate/i })).toHaveCount(1);
    await page.reload();
    await calendar.getByRole('button', { name: 'Go to today' }).click();
    await expect(calendar.locator('.calendar-daily-notes')).toContainText('Synthetic daily note');
    await showView(page, 'Daily Log');
    await expect(log.getByLabel('Notes')).toHaveValue('Synthetic daily note');
    await expect(log.getByRole('button', { name: 'Light', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(log.getByRole('button', { name: 'Calm', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(log.getByLabel('Cramps severity')).toHaveValue('moderate');
    const earlier = new Date(Date.parse(date) - 86400000).toISOString().slice(0, 10);
    await log.getByLabel('Log date').fill(earlier);
    await expect(log.getByLabel('Notes')).toHaveValue('');
    await log.getByLabel('Log date').fill(date);
    await expect(log.getByLabel('Notes')).toHaveValue('Synthetic daily note');
    await showView(page, 'Trends');
    await expect(page.getByText(/Planning estimate from 3 recent gaps/)).toBeVisible();
    await showView(page, 'Today');
    await expect(today.locator('.cycle-day dd')).toHaveText('11');
    await expect(summaryValue('logged')).toHaveText('2 days');
    await expect(summaryValue('sleep')).toHaveText('7 h');
    await expect(today.locator('.week-days a')).toHaveCount(7);
    await expect(today.locator('.week-days a[aria-current="date"]')).toHaveAttribute('data-record', 'entry');
    await showView(page, 'Calendar');
    const monthPicker = calendar.getByLabel('Jump to month');
    const dayLog = calendar.locator('#calendar-day-log');
    const toCalendarDate = (offset: number) => new Date(Date.parse(date) + offset * 86400000);
    const calendarLabel = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
    const savedDate = toCalendarDate(-10);
    await monthPicker.fill(savedDate.toISOString().slice(0, 7));
    const savedDay = calendar.getByRole('button', { name: calendarLabel.format(savedDate) + ', Period', exact: true });
    await expect(savedDay).toHaveClass('recorded');
    await savedDay.click();
    await expect(dayLog).toBeFocused();
    await expect(dayLog.getByText('Period recorded', { exact: true })).toBeVisible();
    for (const offset of [16, 20]) {
      const estimatedDate = toCalendarDate(offset);
      await monthPicker.fill(estimatedDate.toISOString().slice(0, 7));
      const estimatedDay = calendar.getByRole('button', { name: calendarLabel.format(estimatedDate) + ', Estimated next period start', exact: true });
      await expect(estimatedDay).toHaveClass('estimated');
      await estimatedDay.click();
      await expect(dayLog).toBeFocused();
      await expect(dayLog.getByText('Falls within the estimated start window.')).toBeVisible();
    }
    await showView(page, 'Trends');
    const extraStart = new Date(Date.parse(date) - 3 * 86400000).toISOString().slice(0, 10);
    expect((await request.post('/api/v1/periods', { headers, data: { start_date: extraStart } })).status()).toBe(201);
    await page.reload();
    await expect(page.locator('#patterns').getByText('Recent logged gaps vary too much for this estimate.')).toBeVisible();
    await expect(page.getByText(/Flow: light.*Mood: calm.*Energy: steady.*Sleep: 7.5 h/)).toBeVisible();
    await showView(page, 'Today');
    await expect(today.locator('.cycle-day dd')).toHaveText('4');
    await expect(summaryValue('period')).toHaveText('5 days');
    await expect(todayWellness.getByText('7.5 h', { exact: true })).toBeVisible();
    await expect(todayWellness.getByText('calm', { exact: true })).toBeVisible();
    await expect(todayWellness.getByText('steady', { exact: true })).toBeVisible();
    await today.locator('.week-days a[aria-current="date"]').click();
    await expect(calendar.locator('.journal-month button[aria-current="date"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(calendar.locator('.calendar-wellness').getByText('calm', { exact: true })).toBeVisible();
    await expect(calendar.locator('.journal-month button.estimated')).toHaveCount(0);
    await showView(page, 'Help');
    await page.getByText('How do I record daily flow?', { exact: true }).click();
    await expect(page.getByText(/select the day and pick a flow level/)).toBeVisible();
    await showView(page, 'Today');
    await expect(todaySymptoms.getByText(/Cramps.*moderate/i)).toBeVisible();

    await showView(page, 'Settings');
    const preferences = page.locator('#journal-preferences');
    const languageCard = preferences.getByRole('region', { name: 'Language', exact: true });
    const language = languageCard.getByLabel('Language / भाषा');
    await language.selectOption('hi');
    await expect(page.getByRole('heading', { name: 'सेटिंग्स', level: 1 })).toBeVisible();
    await page.reload();
    const languageSelect = preferences.getByLabel('Language / भाषा');
    await expect(languageSelect).toHaveValue('hi');
    await languageSelect.selectOption('en');
    const reminders = preferences.getByRole('region', { name: 'Reminders', exact: true });
    await reminders.getByLabel('Daily reminder time').fill('00:00');
    await reminders.getByRole('combobox', { name: 'Remind me' }).selectOption('15');
    await reminders.getByLabel('Also show a browser notification').check();
    await reminders.getByRole('button', { name: 'Save reminder' }).click();
    await expect(page.getByText('Time for your check-in.', { exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('test-notification'))).toBe('Time for your check-in.');
    await page.getByRole('button', { name: 'Dismiss today' }).click();
    await page.reload();
    await expect(reminders.getByRole('button', { name: 'Turn off' })).toBeVisible();
    await expect(page.getByText('Time for your check-in.', { exact: true })).toHaveCount(0);

    await showView(page, 'Reports');
    const report = page.locator('#consultation-report');
    await expect(report.getByRole('status').filter({ hasText: '1 daily flow entries' })).toBeVisible();
    const notes = 'Synthetic appointment question';
    await report.getByLabel('Appointment notes').fill(notes);
    await report.getByLabel('Include notes in downloaded and shared PDFs').check();
    const [downloadRequest, reportDownload] = await Promise.all([
      page.waitForRequest((r) => r.url().endsWith('/reports/consultation.pdf') && r.method() === 'POST'),
      page.waitForEvent('download'),
      report.getByRole('button', { name: 'Download consultation PDF' }).click(),
    ]);
    expect(downloadRequest.postDataJSON().appointment_notes).toBe(notes);
    expect(reportDownload.suggestedFilename()).toBe('menstrual-care-consultation.pdf');
    await expect(report.getByLabel('Link expires after')).toHaveValue('1440');
    await report.locator('input[name="consent"]').check();
    const [createdShare] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/reports/shares') && r.status() === 201),
      report.getByRole('button', { name: 'Create share link' }).click(),
    ]);
    const { share_url, expires_at, created_at } = await createdShare.json();
    expect(expires_at - created_at).toBe(86_400);
    await expect(report.getByLabel('Share link. Copy it before leaving this page.')).toHaveValue(share_url);
    const recipient = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    try {
      const publicPage = await recipient.newPage();
      await publicPage.goto(share_url);
      const [sharedPdf] = await Promise.all([
        publicPage.waitForEvent('download'),
        publicPage.getByRole('button', { name: 'Download shared PDF' }).click(),
      ]);
      expect(sharedPdf.suggestedFilename()).toBe('menstrual-care-consultation.pdf');
    } finally {
      await recipient.close();
    }
    await report.getByRole('button', { name: 'Refresh activity' }).click();
    await expect(report.getByText(/1 download.*Last requested/)).toBeVisible();

    await showView(page, 'Today');
    await expect(today.getByRole('region', { name: 'Quick check-in', exact: true })).toHaveCount(0);
    await expect(tiles.getByRole('link')).toHaveCount(5);

    await showView(page, 'Settings');
    const privacy = preferences.getByRole('region', { name: 'Privacy', exact: true });
    const [privacyPdf] = await Promise.all([
      page.waitForEvent('download'),
      privacy.getByRole('button', { name: 'Download my data' }).click(),
    ]);
    expect(privacyPdf.suggestedFilename()).toBe('menstrual-care-data.pdf');
    await privacy.getByLabel('Discreet mode').check();
    await showView(page, 'Today');
    await expect(today.getByText('Saved details are hidden on Today.')).toBeVisible();
    await expect(today.locator('.cycle-snapshot, .week-card, .today-entries, .today-wellness')).toHaveCount(0);
    await expect(summary).toHaveCount(0);
    await expect(today.getByRole('region', { name: 'AI Insights' })).toHaveCount(0);
    await expect(tiles.getByRole('link')).toHaveCount(5);
    await page.reload();
    await expect(today.getByText('Saved details are hidden on Today.')).toBeVisible();
    await showView(page, 'Settings');
    await expect(privacy.getByLabel('Discreet mode')).toBeChecked();
    await privacy.getByLabel('Discreet mode').uncheck();
    await showView(page, 'Today');
    await expect(todaySymptoms.getByText(/Cramps.*moderate/i)).toBeVisible();
    await expect(todayWellness.getByText('light', { exact: true })).toBeVisible();
    await expect(todayWellness.getByText('calm', { exact: true })).toBeVisible();
    await expect(todayWellness.getByText('7.5 h', { exact: true })).toBeVisible();
  } finally {
    await deleteTestAccount(request, headers, password);
  }
});
