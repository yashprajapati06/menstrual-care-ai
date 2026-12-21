export function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
}

export function localDate() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
}

const DAY_MS = 86_400_000;

export function daysBetween(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / DAY_MS;
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export function nextPeriodWindow(starts: string[], today: string) {
  const recent = [...new Set(starts)].filter((start) => start <= today).sort().slice(-6);
  const gaps = recent.slice(1).map((start, index) => daysBetween(recent[index], start));
  if (gaps.length < 3) {
    return { hint: 'Record four period starts to see an estimate based on at least three cycle gaps.' };
  }
  const shortest = Math.min(...gaps);
  const longest = Math.max(...gaps);
  if (longest - shortest > 10) return { hint: 'Recent logged gaps vary too much for this estimate.' };
  const from = addDays(recent[recent.length - 1], Math.max(1, shortest - 2));
  const to = addDays(recent[recent.length - 1], longest + 2);
  if (to < today) return { hint: 'The last estimated window has passed. Record your next period start to update it.' };
  return { from, to, hint: 'Planning estimate from ' + gaps.length + ' recent gaps, with up to two extra days on either side. Missing entries can affect the range.' };
}
