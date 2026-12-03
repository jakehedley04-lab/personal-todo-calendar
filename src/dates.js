// Date helpers. All calendar dates are plain 'YYYY-MM-DD' strings, and all date
// maths is done on those strings in UTC, so UK clock changes (BST/GMT) can never
// shift a date. Only "what is today?" looks at the real clock, in Europe/London.
const TIMEZONE = 'Europe/London';

const londonFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const londonTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Today's date in London, e.g. '2026-12-03'. `now` is a millisecond timestamp. */
function todayISO(now = Date.now()) {
  const p = Object.fromEntries(londonFormatter.formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Current London time as 'HH:MM'. */
function londonTimeHHMM(now = Date.now()) {
  return londonTimeFormatter.format(new Date(now));
}

function isValidISO(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const toUTC = (iso) => new Date(iso + 'T00:00:00Z');
const fromUTC = (d) => d.toISOString().slice(0, 10);

function addDays(iso, n) {
  const d = toUTC(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUTC(d);
}

/** Whole days from a to b (b - a). */
function daysBetween(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400_000);
}

/** 0 = Monday ... 6 = Sunday (weeks run Monday-Sunday). */
function weekdayMon0(iso) {
  return (toUTC(iso).getUTCDay() + 6) % 7;
}

/** The Monday of the week containing iso. */
function startOfWeek(iso) {
  return addDays(iso, -weekdayMon0(iso));
}

function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** Number of days in a month (month is 1-12). */
function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

module.exports = {
  TIMEZONE, todayISO, londonTimeHHMM, isValidISO, addDays, daysBetween,
  weekdayMon0, startOfWeek, isLeapYear, daysInMonth,
};
