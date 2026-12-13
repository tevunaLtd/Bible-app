import test from 'node:test';
import assert from 'node:assert/strict';
import { generateRecurrenceDates, normalizeRecurrenceRule, recurrenceSummary } from '../src/lib/recurrence.js';

test('daily recurrence respects interval, count and bounded generation', () => {
  const dates = generateRecurrenceDates('2026-12-01T18:00:00Z', { frequency: 'daily', interval: 2, count: 3 });
  assert.deepEqual(dates.map(date => date.toISOString().slice(0, 10)), ['2026-12-03', '2026-12-05', '2026-12-07']);
});

test('weekly recurrence supports multiple weekdays and multi-week intervals', () => {
  const dates = generateRecurrenceDates('2026-12-06T10:00:00Z', { frequency: 'weekly', interval: 2, weekdays: [0, 3] }, { horizonDays: 30 });
  assert.deepEqual(dates.map(date => date.toISOString().slice(0, 10)), ['2026-12-16', '2026-12-20', '2026-12-30', '2027-01-03']);
});

test('monthly recurrence supports a date and a weekday occurrence', () => {
  const byDate = generateRecurrenceDates('2026-12-06T10:00:00Z', { frequency: 'monthly', monthly_mode: 'date', day_of_month: 6 }, { horizonDays: 70 });
  const byWeekday = generateRecurrenceDates('2026-12-06T10:00:00Z', { frequency: 'monthly', monthly_mode: 'weekday', weekday: 0, week_of_month: 1 }, { horizonDays: 70 });
  assert.deepEqual(byDate.map(date => date.toISOString().slice(0, 10)), ['2027-01-06', '2027-02-06']);
  assert.deepEqual(byWeekday.map(date => date.toISOString().slice(0, 10)), ['2027-01-03', '2027-02-07']);
});

test('rules normalize and produce human-readable summaries', () => {
  const rule = normalizeRecurrenceRule({ frequency: 'weekly', weekdays: [3, 5], interval: 1 });
  assert.deepEqual(rule.weekdays, [3, 5]);
  assert.match(recurrenceSummary(rule, '2026-12-09T18:00:00Z'), /Wednesday and Friday/);
});
