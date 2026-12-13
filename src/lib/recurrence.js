const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function normalizeRecurrenceRule(input = {}) {
  const frequency = String(input.frequency || 'none').toLowerCase();
  if (frequency === 'none' || !frequency) return null;
  if (!['daily', 'weekly', 'monthly'].includes(frequency)) throw new Error('Recurrence must be daily, weekly or monthly');
  const interval = Math.max(1, Number(input.interval || 1));
  const weekdays = [...new Set((Array.isArray(input.weekdays) ? input.weekdays : []).map(Number).filter(day => day >= 0 && day <= 6))].sort((a, b) => a - b);
  const monthlyMode = input.monthly_mode || input.monthlyMode || (input.week_of_month ? 'weekday' : 'date');
  const dayOfMonth = Math.min(31, Math.max(1, Number(input.day_of_month || input.dayOfMonth || 1)));
  const weekday = Math.min(6, Math.max(0, Number(input.weekday ?? 0)));
  const weekOfMonth = Math.min(5, Math.max(1, Number(input.week_of_month || input.weekOfMonth || 1)));
  const until = input.until || input.end_date || input.endDate || null;
  const count = input.count || input.occurrence_count || input.occurrenceCount || null;
  return {
    frequency,
    interval,
    weekdays: frequency === 'weekly' ? (weekdays.length ? weekdays : [0]) : [],
    monthly_mode: frequency === 'monthly' ? (monthlyMode === 'weekday' ? 'weekday' : 'date') : null,
    day_of_month: dayOfMonth,
    weekday,
    week_of_month: weekOfMonth,
    until: until ? String(until) : null,
    count: count ? Math.max(1, Number(count)) : null,
  };
}

function startOfDay(date) { return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())); }
function addDays(date, days) { const next = new Date(date); next.setUTCDate(next.getUTCDate() + days); return next; }
function daysInMonth(year, month) { return new Date(Date.UTC(year, month + 1, 0)).getUTCDate(); }
function monthDate(year, month, day) { return new Date(Date.UTC(year, month, Math.min(day, daysInMonth(year, month)))); }
function nthWeekdayOfMonth(year, month, weekday, occurrence) {
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  const day = 1 + offset + ((occurrence - 1) * 7);
  return day <= daysInMonth(year, month) ? new Date(Date.UTC(year, month, day)) : null;
}
function weekIndex(date, anchor) {
  const anchorMonday = addDays(anchor, -((anchor.getUTCDay() + 6) % 7));
  const monday = addDays(date, -((date.getUTCDay() + 6) % 7));
  return Math.floor((monday.getTime() - anchorMonday.getTime()) / 86400000 / 7);
}

export function generateRecurrenceDates(startValue, ruleValue, options = {}) {
  const start = startOfDay(new Date(startValue));
  if (Number.isNaN(start.getTime())) throw new Error('A valid recurrence start date is required');
  const rule = normalizeRecurrenceRule(ruleValue);
  if (!rule) return [];
  const horizonDays = Math.max(1, Number(options.horizonDays || 180));
  const horizon = addDays(start, horizonDays);
  const until = rule.until ? startOfDay(new Date(rule.until)) : horizon;
  const end = until < horizon ? until : horizon;
  const results = [];
  const push = date => {
    if (!date || date <= start || date > end) return;
    if (rule.count && results.length >= rule.count) return;
    if (!results.some(item => item.getTime() === date.getTime())) results.push(date);
  };
  if (rule.frequency === 'daily') {
    for (let date = addDays(start, rule.interval); date <= end && (!rule.count || results.length < rule.count); date = addDays(date, rule.interval)) push(date);
  } else if (rule.frequency === 'weekly') {
    for (let date = addDays(start, 1); date <= end && (!rule.count || results.length < rule.count); date = addDays(date, 1)) {
      if (weekIndex(date, start) % rule.interval === 0 && rule.weekdays.includes(date.getUTCDay())) push(date);
    }
  } else {
    let monthOffset = 0;
    while (true) {
      const month = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + monthOffset, 1));
      if (month > end || (rule.count && results.length >= rule.count)) break;
      if (monthOffset > 0 && monthOffset % rule.interval === 0) {
        const date = rule.monthly_mode === 'weekday'
          ? nthWeekdayOfMonth(month.getUTCFullYear(), month.getUTCMonth(), rule.weekday, rule.week_of_month)
          : monthDate(month.getUTCFullYear(), month.getUTCMonth(), rule.day_of_month);
        push(date);
      }
      monthOffset += 1;
    }
  }
  return results.sort((a, b) => a - b);
}

export function recurrenceSummary(ruleValue, startValue) {
  const rule = normalizeRecurrenceRule(ruleValue);
  if (!rule) return 'Does not repeat';
  const time = new Date(startValue).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (rule.frequency === 'daily') return `Repeats every ${rule.interval === 1 ? 'day' : `${rule.interval} days`} at ${time}`;
  if (rule.frequency === 'weekly') return `Repeats every ${rule.interval === 1 ? '' : `${rule.interval} `}week${rule.interval === 1 ? '' : 's'} on ${rule.weekdays.map(day => DAY_NAMES[day]).join(' and ')} at ${time}`;
  if (rule.monthly_mode === 'weekday') return `Repeats monthly on the ${['first', 'second', 'third', 'fourth', 'fifth'][rule.week_of_month - 1]} ${DAY_NAMES[rule.weekday]} at ${time}`;
  return `Repeats monthly on day ${rule.day_of_month} at ${time}`;
}

export { DAY_NAMES };
