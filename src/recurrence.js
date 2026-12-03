// Routine rules: checking them, describing them, and working out which dates they fall on.
// Rules are stored, never pre-generated rows; occurrences are calculated on the fly.
//
// A rule looks like:
//   { mode: 'fixed' | 'flexible',
//     frequency: 'daily' | 'weekdays' | 'every_n_weeks' | 'monthly_dates' | 'yearly' | null,
//     weekdays: [0..6]        (0 = Monday ... 6 = Sunday)
//     interval_weeks: N       (every_n_weeks only)
//     month_dates: [1..31]    (monthly_dates only)
//     year_month: 1-12, year_day: 1-31   (yearly only)
//     times_per_week: 1-7     (flexible only)
//     start_date: 'YYYY-MM-DD', end_date: 'YYYY-MM-DD' | null }
const {
  isValidISO, addDays, daysBetween, weekdayMon0, startOfWeek, isLeapYear, daysInMonth,
} = require('./dates');
const { ValidationError } = require('./errors');

const FREQUENCIES = ['daily', 'weekdays', 'every_n_weeks', 'monthly_dates', 'yearly'];
const MAX_INTERVAL_WEEKS = 12;

// ---------- validation ----------

function intList(value, min, max, what) {
  if (!Array.isArray(value)) throw new ValidationError(`Please pick at least one ${what}.`);
  const nums = [...new Set(value.map(Number))];
  if (!nums.length) throw new ValidationError(`Please pick at least one ${what}.`);
  for (const n of nums) {
    if (!Number.isInteger(n) || n < min || n > max) throw new ValidationError(`That ${what} isn't valid.`);
  }
  return nums.sort((a, b) => a - b);
}

function intIn(value, min, max, message) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new ValidationError(message);
  return n;
}

/** Check a rule from the browser and return a clean copy. Throws ValidationError. */
function normalizeRule(input, today) {
  if (!input || typeof input !== 'object') throw new ValidationError('Please choose when this routine happens.');
  const mode = input.mode;
  if (mode !== 'fixed' && mode !== 'flexible') throw new ValidationError('Please choose a routine type.');

  const start = input.start_date || today;
  if (!isValidISO(start)) throw new ValidationError('Please choose a valid start date.');
  let end = input.end_date || null;
  if (end !== null) {
    if (!isValidISO(end)) throw new ValidationError('Please choose a valid end date.');
    if (end < start) throw new ValidationError('The end date must be on or after the start date.');
  }

  const rule = {
    mode,
    frequency: null,
    weekdays: [],
    interval_weeks: null,
    month_dates: [],
    year_month: null,
    year_day: null,
    times_per_week: null,
    start_date: start,
    end_date: end,
  };

  if (mode === 'flexible') {
    rule.times_per_week = intIn(input.times_per_week, 1, 7, 'Times per week must be between 1 and 7.');
    return rule;
  }

  if (!FREQUENCIES.includes(input.frequency)) throw new ValidationError('Please choose how often this routine repeats.');
  rule.frequency = input.frequency;
  switch (rule.frequency) {
    case 'daily':
      break;
    case 'weekdays':
      rule.weekdays = intList(input.weekdays, 0, 6, 'day of the week');
      break;
    case 'every_n_weeks':
      rule.weekdays = intList(input.weekdays, 0, 6, 'day of the week');
      rule.interval_weeks = intIn(input.interval_weeks, 1, MAX_INTERVAL_WEEKS,
        `"Every N weeks" must be between 1 and ${MAX_INTERVAL_WEEKS}.`);
      break;
    case 'monthly_dates':
      rule.month_dates = intList(input.month_dates, 1, 31, 'date of the month');
      break;
    case 'yearly': {
      rule.year_month = intIn(input.year_month, 1, 12, 'Please choose a month.');
      // Use a leap year so 29 Feb is allowed.
      rule.year_day = intIn(input.year_day, 1, daysInMonth(2028, rule.year_month),
        'That day doesn\'t exist in that month.');
      break;
    }
  }
  return rule;
}

// ---------- occurrences ----------

/** Is the rule active (between its start and end dates) on this date? */
function isActive(rule, date) {
  return date >= rule.start_date && (!rule.end_date || date <= rule.end_date);
}

/** The date a yearly rule falls on in a given year (29 Feb -> 28 Feb in non-leap years). */
function yearlyDateIn(rule, year) {
  let day = rule.year_day;
  const dim = rule.year_month === 2 && !isLeapYear(year) ? 28 : daysInMonth(year, rule.year_month);
  if (day > dim) day = dim;
  return `${String(year).padStart(4, '0')}-${String(rule.year_month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Does a FIXED rule have an occurrence on this date? (Flexible rules have no fixed dates.) */
function occursOn(rule, date) {
  if (rule.mode !== 'fixed' || !isActive(rule, date)) return false;
  switch (rule.frequency) {
    case 'daily':
      return true;
    case 'weekdays':
      return rule.weekdays.includes(weekdayMon0(date));
    case 'every_n_weeks': {
      if (!rule.weekdays.includes(weekdayMon0(date))) return false;
      // The week (Mon-Sun) containing the start date is week 0.
      const weeks = daysBetween(startOfWeek(rule.start_date), startOfWeek(date)) / 7;
      return weeks % rule.interval_weeks === 0;
    }
    case 'monthly_dates': {
      const [y, m, d] = date.split('-').map(Number);
      const last = daysInMonth(y, m);
      // A date past the end of the month (e.g. 31st in April) falls on the last day.
      return rule.month_dates.some((md) => Math.min(md, last) === d);
    }
    case 'yearly':
      return yearlyDateIn(rule, Number(date.slice(0, 4))) === date;
    default:
      return false;
  }
}

/** All dates from `from` to `to` (inclusive) on which a fixed rule occurs. */
function occurrencesBetween(rule, from, to) {
  const out = [];
  if (rule.mode !== 'fixed') return out;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (occursOn(rule, d)) out.push(d);
  }
  return out;
}

/** Next date on or after `from` that a yearly rule falls on (or null if it has ended). */
function nextYearlyOccurrence(rule, from) {
  const y = Number(from.slice(0, 4));
  for (let year = y; year <= y + 2; year++) {
    const d = yearlyDateIn(rule, year);
    if (d >= from && isActive(rule, d)) return d;
    if (rule.end_date && d > rule.end_date) return null;
  }
  return null;
}

// ---------- describing ----------

const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function joinAnd(list) {
  if (list.length <= 1) return list.join('');
  return list.slice(0, -1).join(', ') + ' & ' + list[list.length - 1];
}

function ordinal(n) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  return n + s;
}

function describeDays(weekdays) {
  const key = weekdays.join(',');
  if (key === '0,1,2,3,4,5,6') return 'every day';
  if (key === '0,1,2,3,4') return 'weekdays';
  if (key === '5,6') return 'weekends';
  return joinAnd(weekdays.map((d) => DAY_SHORT[d]));
}

/** Short human description, e.g. "Tue & Sat", "Every 2 weeks on Mon", "3× a week". */
function describeRule(rule) {
  if (rule.mode === 'flexible') return `${rule.times_per_week}× a week`;
  switch (rule.frequency) {
    case 'daily': return 'Every day';
    case 'weekdays': {
      const d = describeDays(rule.weekdays);
      return d[0].toUpperCase() + d.slice(1);
    }
    case 'every_n_weeks':
      return rule.interval_weeks === 1
        ? 'Every week on ' + describeDays(rule.weekdays)
        : `Every ${rule.interval_weeks} weeks on ${describeDays(rule.weekdays)}`;
    case 'monthly_dates':
      return joinAnd(rule.month_dates.map(ordinal)) + ' of each month';
    case 'yearly':
      return `Every year on ${rule.year_day} ${MONTH_SHORT[rule.year_month - 1]}`;
    default:
      return '';
  }
}

/** Daily routines are left out of the week/month/coming-up views. */
function isDaily(rule) {
  if (rule.mode !== 'fixed') return false;
  if (rule.frequency === 'daily') return true;
  const weekly = rule.frequency === 'weekdays' || (rule.frequency === 'every_n_weeks' && rule.interval_weeks === 1);
  return weekly && rule.weekdays.length === 7;
}

module.exports = {
  normalizeRule, isActive, occursOn, occurrencesBetween, yearlyDateIn, nextYearlyOccurrence,
  describeRule, isDaily, ordinal, FREQUENCIES,
};
