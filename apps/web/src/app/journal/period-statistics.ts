import type { Period } from './api';
import { daysBetween } from './dates';

export function periodStatistics(periods: Period[], through?: string) {
  const ordered = periods.filter(({ start_date }) => !through || start_date <= through)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  const intervals = ordered.slice(1).map(({ start_date: end }, index) => {
    const start = ordered[index].start_date;
    return { start, end, days: daysBetween(start, end) };
  });
  const durations = ordered.flatMap(({ start_date: start, end_date: end }) =>
    end && (!through || end <= through) ? [{ start, end, days: daysBetween(start, end) + 1 }] : []);
  return { intervals, durations };
}

export function mean(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}
