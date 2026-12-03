// The "when does this routine happen?" editor. Used in the add box and the edit dialog.
// createRoutineEditor(container, { getToday, getYearlyRemind }) -> { get, set, reset }
(function () {
  'use strict';

  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December'];
  const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; // Feb allows 29
  const FREQS = [
    ['daily', 'Every day'],
    ['weekdays', 'Days of the week'],
    ['every_n_weeks', 'Every few weeks'],
    ['monthly_dates', 'Dates in the month'],
    ['yearly', 'Once a year'],
  ];
  const REMIND = [['', 'No early reminder'], ['1', '1 day before'], ['3', '3 days before'],
    ['7', '7 days before'], ['14', '14 days before']];

  let uid = 0;

  function el(tag, attrs = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) if (c != null) e.append(c);
    return e;
  }
  const options = (pairs, selected) => pairs.map(([v, label]) =>
    el('option', { value: v, selected: String(v) === String(selected) }, label));

  window.createRoutineEditor = function (container, { getToday, getYearlyRemind }) {
    const n = uid++;
    const id = (name) => `re${n}-${name}`;

    const s = {}; // current choices

    // ----- build -----
    const modeSeg = el('div', { class: 'seg seg-2', role: 'radiogroup', 'aria-label': 'Routine type' },
      el('button', { type: 'button', role: 'radio', 'data-mode': 'fixed' }, 'Set days'),
      el('button', { type: 'button', role: 'radio', 'data-mode': 'flexible' }, 'Flexible'));

    const freqChips = el('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Repeats' },
      FREQS.map(([f, label]) => el('button', { type: 'button', class: 'chip', role: 'radio', 'data-freq': f }, label)));

    const dayToggles = el('div', { class: 'day-toggles', role: 'group', 'aria-label': 'Days of the week' },
      DAYS.map((d, i) => el('button', { type: 'button', class: 'toggle', 'aria-pressed': 'false', 'aria-label': d, 'data-day': i }, d[0])));

    const intervalSelect = el('select', { id: id('interval') },
      options(Array.from({ length: 12 }, (_, i) => [i + 1, i === 0 ? 'Every week' : `Every ${i + 1} weeks`]), 2));

    const dateToggles = el('div', { class: 'date-grid', role: 'group', 'aria-label': 'Dates of the month' },
      Array.from({ length: 31 }, (_, i) => el('button', {
        type: 'button', class: 'toggle', 'aria-pressed': 'false', 'data-date': i + 1,
      }, String(i + 1))));

    const yearDay = el('select', { id: id('yday'), 'aria-label': 'Day' });
    const yearMonth = el('select', { id: id('ymonth'), 'aria-label': 'Month' },
      options(MONTHS.map((m, i) => [i + 1, m]), 1));
    const remindSelect = el('select', { id: id('remind') }, options(REMIND, '7'));

    const timesSelect = el('select', { id: id('times') },
      options(Array.from({ length: 7 }, (_, i) => [i + 1, i === 0 ? '1 time a week' : `${i + 1} times a week`]), 3));

    const startInput = el('input', { type: 'date', id: id('start') });
    const endInput = el('input', { type: 'date', id: id('end') });
    const endClear = el('button', { type: 'button', class: 'link-btn' }, 'No end date');

    const panels = {
      days: el('div', { class: 'panel' }, el('label', { class: 'small-label', text: 'On these days' }), dayToggles),
      interval: el('div', { class: 'panel' },
        el('label', { class: 'small-label', for: id('interval'), text: 'How often' }), intervalSelect),
      dates: el('div', { class: 'panel' },
        el('label', { class: 'small-label', text: 'On these dates' }), dateToggles,
        el('p', { class: 'hint', text: 'If a month is shorter (e.g. no 31st), the last day of the month is used.' })),
      yearly: el('div', { class: 'panel' },
        el('label', { class: 'small-label', text: 'Date' }),
        el('div', { class: 'row-2' }, yearDay, yearMonth),
        el('p', { class: 'hint', id: id('leap'), text: '' }),
        el('label', { class: 'small-label', for: id('remind'), text: 'Remind me early' }), remindSelect,
        el('p', { class: 'hint', text: 'Shows in Coming Up this many days before.' })),
      flexible: el('div', { class: 'panel' },
        el('label', { class: 'small-label', for: id('times'), text: 'How many times' }), timesSelect,
        el('p', { class: 'hint', text: 'Shows in Today every day until done this many times. The count resets every Monday.' })),
    };
    const fixedBox = el('div', {}, el('label', { class: 'small-label', text: 'Repeats' }), freqChips,
      panels.days, panels.interval, panels.dates, panels.yearly);

    const intervalHint = el('p', { class: 'hint', text: 'Counts from the week of the start date.' });
    const datesBox = el('details', { class: 'more' },
      el('summary', { text: 'Start and end dates' }),
      el('label', { class: 'small-label', for: id('start'), text: 'Starts' }), startInput, intervalHint,
      el('label', { class: 'small-label', for: id('end'), text: 'Ends (optional)' }), endInput, endClear);

    container.replaceChildren(modeSeg, fixedBox, panels.flexible, datesBox);

    // ----- behaviour -----
    function fillDays() {
      const max = DAYS_IN_MONTH[Number(yearMonth.value) - 1];
      const keep = Math.min(Number(yearDay.value) || 1, max);
      yearDay.replaceChildren(...options(Array.from({ length: max }, (_, i) => [i + 1, String(i + 1)]), keep));
      updateLeapHint();
    }
    function updateLeapHint() {
      const leap = yearMonth.value === '2' && yearDay.value === '29';
      container.querySelector('#' + id('leap')).textContent = leap ? 'In non-leap years this shows on 28 February.' : '';
    }
    yearMonth.addEventListener('change', fillDays);
    yearDay.addEventListener('change', updateLeapHint);

    modeSeg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]');
      if (b) { s.mode = b.dataset.mode; sync(); }
    });
    freqChips.addEventListener('click', (e) => {
      const b = e.target.closest('[data-freq]');
      if (b) { s.frequency = b.dataset.freq; sync(); }
    });
    const toggle = (b) => b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
    dayToggles.addEventListener('click', (e) => { const b = e.target.closest('[data-day]'); if (b) toggle(b); });
    dateToggles.addEventListener('click', (e) => { const b = e.target.closest('[data-date]'); if (b) toggle(b); });
    endClear.addEventListener('click', () => { endInput.value = ''; });

    function sync() {
      modeSeg.querySelectorAll('[data-mode]').forEach((b) =>
        b.setAttribute('aria-checked', String(b.dataset.mode === s.mode)));
      freqChips.querySelectorAll('[data-freq]').forEach((b) =>
        b.setAttribute('aria-checked', String(b.dataset.freq === s.frequency)));
      const fixed = s.mode === 'fixed';
      const f = s.frequency;
      fixedBox.hidden = !fixed;
      panels.flexible.hidden = fixed;
      panels.days.hidden = !(fixed && (f === 'weekdays' || f === 'every_n_weeks'));
      panels.interval.hidden = !(fixed && f === 'every_n_weeks');
      panels.dates.hidden = !(fixed && f === 'monthly_dates');
      panels.yearly.hidden = !(fixed && f === 'yearly');
      intervalHint.hidden = !(fixed && f === 'every_n_weeks');
      if (fixed && f === 'every_n_weeks') datesBox.open = true;
    }

    const pressed = (box, attr) => [...box.querySelectorAll(`[${attr}][aria-pressed=true]`)]
      .map((b) => Number(b.getAttribute(attr)));
    const press = (box, attr, values) => box.querySelectorAll(`[${attr}]`).forEach((b) =>
      b.setAttribute('aria-pressed', String(values.includes(Number(b.getAttribute(attr))))));

    function reset() {
      s.mode = 'fixed';
      s.frequency = 'daily';
      press(dayToggles, 'data-day', []);
      press(dateToggles, 'data-date', []);
      intervalSelect.value = '2';
      timesSelect.value = '3';
      yearMonth.value = '1';
      yearDay.value = '1';
      fillDays();
      remindSelect.value = String(getYearlyRemind() || '');
      startInput.value = getToday() || '';
      endInput.value = '';
      datesBox.open = false;
      sync();
    }

    function set(rule, remind) {
      reset();
      s.mode = rule.mode;
      s.frequency = rule.frequency || 'daily';
      press(dayToggles, 'data-day', rule.weekdays || []);
      press(dateToggles, 'data-date', rule.month_dates || []);
      if (rule.interval_weeks) intervalSelect.value = String(rule.interval_weeks);
      if (rule.times_per_week) timesSelect.value = String(rule.times_per_week);
      if (rule.year_month) { yearMonth.value = String(rule.year_month); fillDays(); }
      if (rule.year_day) { yearDay.value = String(rule.year_day); updateLeapHint(); }
      remindSelect.value = remind ? String(remind) : '';
      startInput.value = rule.start_date || '';
      endInput.value = rule.end_date || '';
      datesBox.open = !!rule.end_date || rule.frequency === 'every_n_weeks';
      sync();
    }

    /** Returns { rule, remind_days_before } ready to send to the server. */
    function get() {
      const rule = { mode: s.mode, start_date: startInput.value || undefined, end_date: endInput.value || null };
      if (s.mode === 'flexible') {
        rule.times_per_week = Number(timesSelect.value);
      } else {
        rule.frequency = s.frequency;
        if (s.frequency === 'weekdays' || s.frequency === 'every_n_weeks') rule.weekdays = pressed(dayToggles, 'data-day');
        if (s.frequency === 'every_n_weeks') rule.interval_weeks = Number(intervalSelect.value);
        if (s.frequency === 'monthly_dates') rule.month_dates = pressed(dateToggles, 'data-date');
        if (s.frequency === 'yearly') {
          rule.year_month = Number(yearMonth.value);
          rule.year_day = Number(yearDay.value);
        }
      }
      const yearly = s.mode === 'fixed' && s.frequency === 'yearly';
      return { rule, remind_days_before: yearly ? (remindSelect.value || null) : null };
    }

    reset();
    return { get, set, reset };
  };
})();
