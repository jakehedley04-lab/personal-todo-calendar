// Main app script (runs after login).
(function () {
  'use strict';

  // ---------- helpers ----------
  const $ = (id) => document.getElementById(id);

  async function api(path, options = {}) {
    const res = await fetch(path, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    if (res.status === 401) {
      location.replace('/login');
      throw new Error('Not logged in');
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Something went wrong');
    return body;
  }
  const send = (method, path, data) => api(path, { method, body: JSON.stringify(data || {}) });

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

  // Dates are 'YYYY-MM-DD' strings from the server (UK time). Format them in UTC so
  // the phone's own timezone can never shift them.
  function formatDate(iso, opts = { weekday: 'long', day: 'numeric', month: 'long' }) {
    return new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));
  }

  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
  }

  // Kinds of dates/events. Birthdays and anniversaries repeat every year by default.
  const CATS = {
    birthday: { emoji: '🎂', label: 'Birthday', yearly: true, placeholder: "Whose birthday? e.g. Mum's birthday" },
    anniversary: { emoji: '💍', label: 'Anniversary', yearly: true, placeholder: 'e.g. Our anniversary' },
    holiday: { emoji: '🎄', label: 'Holiday', yearly: false, placeholder: 'e.g. Christmas, or Trip to Spain' },
    concert: { emoji: '🎵', label: 'Concert', yearly: false, placeholder: 'e.g. Arctic Monkeys at the O2' },
    event: { emoji: '📅', label: 'Event', yearly: false, placeholder: 'e.g. Wedding, birthday party' },
    task: { emoji: '✅', label: 'Task', placeholder: 'What needs doing?' },
  };

  // Your own emoji for a kind (set by holding down its button), or the default.
  const emojiFor = (kind) => (state.settings.category_emojis || {})[kind] || CATS[kind].emoji;
  // Line icons instead of colourful emoji (icons.js). catIcon shows a kind's icon (or your own emoji).
  const ic = (name, cls) => window.Icons.svg(name, cls);
  const catIcon = (kind) => window.Icons.forEmoji(emojiFor(kind));

  // ---------- state ----------
  const state = {
    page: 'home',     // 'home' or a tracker page such as 'gym' (from the address, e.g. #gym)
    view: 'today',
    today: null,      // set from the server
    tomorrow: null,
    addType: 'specific',
    addWhen: 'today', // 'today' | 'tomorrow' | 'YYYY-MM-DD'
    settings: { yearly_remind_default: 7, category_emojis: {} },
    month: null,        // 'YYYY-MM' shown in This Month (null = current month)
    selectedDate: null, // day tapped in the month grid
    calMode: (() => { try { return localStorage.getItem('calMode') || 'all'; } catch { return 'all'; } })(),
  };

  const editorOpts = {
    getToday: () => state.today,
    getYearlyRemind: () => state.settings.yearly_remind_default,
  };
  const addRoutineEditor = createRoutineEditor($('opt-routine'), editorOpts);
  const editRoutineEditor = createRoutineEditor($('edit-routine'), editorOpts);

  // ---------- tabs & views ----------
  const COMING_SOON = {};

  document.querySelectorAll('.tabs [role=tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.view = tab.dataset.view;
      if (state.view === 'month') { state.month = null; state.selectedDate = null; }
      document.querySelectorAll('.tabs [role=tab]').forEach((t) =>
        t.setAttribute('aria-selected', String(t === tab)));
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      showOptions(false); // changing tab closes the options but keeps your choices
      load();
    });
  });

  // Large title + small red date line at the top, like the iPhone Calendar app.
  const TITLES = {
    yesterday: 'Yesterday', today: 'Today', tomorrow: 'Tomorrow', coming: 'Coming Up', week: 'This Week', month: 'This Month', events: 'Events', goals: 'Goals',
  };
  function setHeader(eyebrow, title) {
    $('page-title').textContent = title || TITLES[state.view] || '';
    $('eyebrow').textContent = eyebrow || '\u00a0';
  }

  let loadSeq = 0;
  async function load() {
    if (state.page !== 'home') return refreshPage();
    const seq = ++loadSeq;
    const view = state.view;
    const box = $('view');
    if (COMING_SOON[view]) {
      setHeader(state.today ? formatDate(state.today) : '');
      const [name, stage] = COMING_SOON[view];
      box.replaceChildren(el('div', { class: 'empty' },
        el('p', { text: `${name} arrives in ${stage}.` })));
      return;
    }
    if (!['yesterday', 'today', 'tomorrow'].includes(view)) $('routines-toggle').hidden = true;
    try {
      const query = view === 'month' && state.month ? `?month=${state.month}` : '';
      const data = await api(`/api/views/${view}${query}`);
      if (view === 'month' && state.calMode !== 'all') {
        // Gym / Diet / Notes calendar: per-day summaries for this month
        data.modeDays = (await api(`/api/${state.calMode}/month?month=${data.month}`)).days;
      }
      if (seq !== loadSeq) return; // a newer load started
      state.today = data.today;
      state.tomorrow = data.tomorrow;
      if (view === 'coming') renderComing(data);
      else if (view === 'week') renderWeek(data);
      else if (view === 'month') renderMonth(data);
      else if (view === 'goals') renderGoals(data);
      else if (view === 'events') renderEvents(data);
      else renderDay(data);
    } catch (err) {
      if (seq === loadSeq) box.replaceChildren(el('p', { class: 'error', text: err.message }));
    }
  }

  // Show / hide daily routines on Yesterday, Today and Tomorrow (remembered on every device)
  $('routines-toggle').addEventListener('click', async () => {
    state.settings.show_routines = state.settings.show_routines !== 0 ? 0 : 1;
    load(); // redraw straight away, then save
    try { await send('PATCH', '/api/settings', { show_routines: state.settings.show_routines }); } catch (err) { toast(err.message); }
  });

  // ----- Banners at the top of Today (sleep nudge, move tasks on, older unfinished) -----
  // Tap the button to act on it, or ✕ to hide it; either way it's gone for that day, on every device.
  function renderBanner(b) {
    const n = b.items ? b.items.length : 0;
    const tasks = `${n} task${n === 1 ? '' : 's'}`;
    const spec = {
      sleep: { icon: 'moon', text: 'How did you sleep last night?', action: 'Log it', go: () => { location.hash = '#sleep'; } },
      carry: b.to === 'tomorrow'
        ? { icon: 'moon', text: `${tasks} left today`, action: 'Move to tomorrow',
          go: () => openPrompt('evening', b.items, { end_of_day_time: state.settings.end_of_day_time }) }
        : { icon: 'sun', text: `${tasks} from yesterday`, action: 'Move to today', go: () => openPrompt('morning', b.items, {}) },
      overdue: { icon: 'calendar', text: `${n} unfinished from earlier day${n === 1 ? '' : 's'}`, action: 'Review',
        go: () => openPrompt('morning', b.items, {}) },
    }[b.kind];
    if (!spec) return null;
    const dismiss = () => send('POST', '/api/banners/dismiss', { kind: b.kind, date: b.date }).catch(() => {});
    const box = el('div', { class: `banner banner-${b.kind}${b.kind === 'carry' ? `-${b.to}` : ''}` },
      el('button', { type: 'button', class: 'banner-main', onclick: () => { dismiss(); box.remove(); spec.go(); } },
        ic(spec.icon, 'banner-ico'),
        el('span', { class: 'banner-text', text: spec.text }),
        el('strong', { text: spec.action })),
      el('button', { type: 'button', class: 'banner-x', 'aria-label': 'Hide for today', onclick: () => { dismiss(); box.remove(); } }, '✕'));
    return box;
  }

  // Repeating routines (not birthdays and other yearly dates) can be hidden on Today / Tomorrow.
  const isPlainRoutine = (i) => i.kind === 'routine' && !i.yearly && !i.category;

  function renderDay(data) {
    const box = $('view');
    setHeader(formatDate(data.date));
    const showRoutines = state.settings.show_routines !== 0;
    const routineCount = [...data.items, ...data.done].filter(isPlainRoutine).length;
    if (!showRoutines) {
      data = { ...data, items: data.items.filter((i) => !isPlainRoutine(i)), done: data.done.filter((i) => !isPlainRoutine(i)) };
    }
    const list = el('ul', { class: 'list' }, data.items.map(renderItem));
    const parts = [];
    // The small "Routines" switch next to Quick note (only shown on day lists that have routines)
    const pill = $('routines-toggle');
    pill.hidden = !routineCount;
    pill.setAttribute('aria-checked', String(showRoutines));
    pill.title = showRoutines ? `Hide daily routines (${routineCount})` : `Show daily routines (${routineCount} hidden)`;
    pill.setAttribute('aria-label', `Show daily routines (${routineCount})`);
    if (state.view === 'today' && data.banners) parts.push(...data.banners.map(renderBanner));
    if (!data.items.length) {
      parts.push(el('div', { class: 'empty' }, el('p', {
        text: data.done.length ? 'All done. Nice work!' : `Nothing for ${state.view} yet.`,
      })));
    } else {
      parts.push(list);
    }
    if (data.done.length) {
      const details = el('details', { class: 'done-section' },
        el('summary', { text: `Done (${data.done.length})` }),
        el('ul', { class: 'list' }, data.done.map(renderItem)));
      // Stay open if it was open before re-rendering.
      if (box.querySelector('.done-section[open]')) details.open = true;
      parts.push(details);
    }
    box.replaceChildren(...parts);
  }

  function renderItem(item, opts = {}) {
    if (typeof opts === 'number') opts = {}; // when used directly in .map()
    const meta = [];
    const badges = [];
    if (item.kind === 'routine') {
      if (item.mode === 'flexible') {
        badges.push(el('span', { class: 'badge counter', text: `${item.week_count}/${item.week_target} this week` }));
      } else {
        meta.push('↻ ' + item.rule_text);
      }
      if (item.yearly && !item.category) badges.push(el('span', { class: 'badge tag', text: 'Yearly' }));
    } else if (item.kind === 'step') {
      meta.push(opts.inGoal ? (item.date ? shortDate(item.date) : 'No date') : `Goal: ${item.goal_title}`);
    } else if (item.kind === 'goal') {
      badges.push(el('span', { class: 'badge goal', text: 'Goal deadline' }));
      if (item.steps_total) meta.push(`${item.steps_done}/${item.steps_total} steps done`);
    } else if (item.remind_days_before) {
      meta.push(`Remind ${item.remind_days_before}d early`);
    }
    if (item.notes) meta.push('Has notes');
    const cat = item.category && CATS[item.category];
    if (cat) badges.unshift(el('span', { class: 'badge tag', text: cat.label }));
    const onOpen = () => (opts.onOpen ? opts.onOpen(item) : openEdit(item.id));
    // Birthdays, concerts etc. aren't ticked off: show their icon instead of a tick circle.
    const left = cat
      ? el('span', { class: 'item-icon', 'aria-hidden': 'true' }, catIcon(item.category))
      : el('button', {
        type: 'button',
        class: 'check',
        role: 'checkbox',
        'aria-checked': String(item.done),
        'aria-label': (item.done ? 'Untick ' : 'Tick ') + item.title,
        onclick: (e) => toggleDone(item, e.currentTarget, opts.afterToggle),
      }, el('span', { class: 'tick', 'aria-hidden': 'true' }));
    return el('li', { class: 'item' + (item.done ? ' is-done' : ''), 'data-key': item.key },
      left,
      el('button', { type: 'button', class: 'item-body', onclick: onOpen },
        el('span', { class: 'item-title' }, item.title, badges.length ? ' ' : null, badges),
        meta.length ? el('span', { class: 'item-meta', text: meta.join(' · ') }) : null));
  }

  const shortDate = (iso) => formatDate(iso, { weekday: 'short', day: 'numeric', month: 'short' });
  const groupHead = (text, extra) => el('h3', { class: 'group-head' }, text, extra || null);

  // ----- Coming Up: one read-only list, soonest first, with countdowns -----
  function renderComing(data) {
    setHeader(`Next 7 days · from ${shortDate(data.tomorrow)}`);
    if (!data.items.length) {
      $('view').replaceChildren(el('div', { class: 'empty' }, el('p', { text: 'Nothing coming up in the next week.' })));
      return;
    }
    $('view').replaceChildren(el('ul', { class: 'list' }, data.items.map((item) => {
      const badges = [];
      const cat = item.category && CATS[item.category];
      if (cat) badges.push(el('span', { class: 'badge tag', text: cat.label }));
      else if (item.yearly) badges.push(el('span', { class: 'badge tag', text: 'Yearly' }));
      if (item.kind === 'goal') badges.push(el('span', { class: 'badge goal', text: 'Goal deadline' }));
      if (item.early) badges.push(el('span', { class: 'badge early', text: 'Reminder' }));
      const meta = [shortDate(item.date)];
      if (item.kind === 'routine') meta.push('↻ ' + item.rule_text);
      if (item.kind === 'step') meta.push(`Goal: ${item.goal_title}`);
      return el('li', { class: 'item' }, el('button', {
        type: 'button', class: 'item-body solo with-side', onclick: () => openEdit(item.id),
      },
      el('span', { class: 'row-main' },
        el('span', { class: 'item-title' }, item.title, badges.length ? ' ' : null, badges),
        el('span', { class: 'item-meta', text: meta.join(' · ') })),
      el('span', { class: 'countdown' + (item.days_away <= 1 ? ' soon' : ''), text: item.label })));
    })));
  }

  // ----- This Week: flexible routines once at the top, then each day to Sunday -----
  function renderWeek(data) {
    setHeader(`${shortDate(data.start)} – ${shortDate(data.end)}`);
    const parts = [];
    if (data.flexible.length) {
      parts.push(groupHead('Flexible · resets Monday'), el('ul', { class: 'list' }, data.flexible.map(renderItem)));
    }
    for (const day of data.days) {
      const label = day.label === 'Today' || day.label === 'Tomorrow'
        ? `${day.label} · ${shortDate(day.date)}` : formatDate(day.date, { weekday: 'long', day: 'numeric', month: 'short' });
      parts.push(groupHead(label));
      parts.push(day.items.length
        ? el('ul', { class: 'list' }, day.items.map(renderItem))
        : el('p', { class: 'nothing', text: 'Nothing planned' }));
    }
    $('view').replaceChildren(...parts);
  }

  // ----- This Month: calendar grid (Mon-Sun) with dots, then the tapped day's items -----
  const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const dotClass = (i) => 'dot ' + (i.kind === 'goal' || i.kind === 'step' ? 'red'
    : i.category || i.yearly ? 'orange' : i.kind === 'task' ? 'blue' : 'green') + (i.done ? ' done' : '');
  function shiftMonth(month, n) {
    let [y, m] = month.split('-').map(Number);
    m += n;
    while (m < 1) { m += 12; y -= 1; }
    while (m > 12) { m -= 12; y += 1; }
    return `${y}-${String(m).padStart(2, '0')}`;
  }

  function renderMonth(data) {
    const monthName = formatDate(data.first, { month: 'long' });
    setHeader(data.first.slice(0, 4), monthName);
    const isCurrent = data.today.slice(0, 7) === data.month;
    if (!state.selectedDate || state.selectedDate.slice(0, 7) !== data.month) {
      state.selectedDate = isCurrent ? data.today : data.first;
    }
    const lead = (new Date(data.first + 'T00:00:00Z').getUTCDay() + 6) % 7; // blanks before the 1st
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(el('span', { class: 'cal-blank' }));
    data.days.forEach((day, i) => {
      const dow = (lead + i) % 7;
      const cls = ['cal-day'];
      if (day.date === data.today) cls.push('today');
      if (day.date === state.selectedDate) cls.push('selected');
      if (dow >= 5) cls.push('weekend');
      if (day.date < data.today) cls.push('past');
      const dots = modeDots(day, data);
      cells.push(el('button', {
        type: 'button', class: cls.join(' '), 'aria-pressed': String(day.date === state.selectedDate),
        'aria-label': formatDate(day.date) + (dots.label ? `, ${dots.label}` : ''),
        onclick: () => { state.selectedDate = day.date; renderMonth(data); openDaySheet(day.date); },
      },
      el('span', { class: 'num', text: String(i + 1) }),
      el('span', { class: 'dots', 'aria-hidden': 'true' }, dots.classes.slice(0, 4).map((c) => el('span', { class: c })))));
    });

    // ‹ December 2026 ›   (with a "Today" shortcut when looking at another month)
    const nav = el('div', { class: 'cal-nav' },
      el('button', { type: 'button', class: 'link-btn cal-today', hidden: isCurrent,
        onclick: () => { state.month = null; state.selectedDate = null; load(); } }, 'Today'),
      el('div', { class: 'cal-switch' },
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Previous month',
          onclick: () => { state.month = shiftMonth(data.month, -1); load(); } }, '‹'),
        el('span', { class: 'cal-month', text: formatDate(data.first, { month: 'long', year: 'numeric' }) }),
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Next month',
          onclick: () => { state.month = shiftMonth(data.month, 1); load(); } }, '›')));

    const grid = el('div', { class: 'cal' },
      DOW.map((d, i) => el('span', { class: 'cal-dow' + (i >= 5 ? ' weekend' : ''), text: d })),
      cells);

    state.monthData = data;
    const L = (cls, text) => [el('span', { class: `dot ${cls}` }), ` ${text} `];
    const legends = {
      all: [...L('blue', 'Tasks'), ...L('orange', 'Dates & events'), ...L('green', 'Routines'), ...L('red', 'Goals')],
      gym: [...L('green', 'Exercise done'), ...L('sky', 'Weighed in')],
      diet: [...L('green', 'Full list eaten'), ...L('orange', 'Part eaten'), ...L('sky', 'Water goal hit')],
      notes: [...L('yellow', 'Note')],
      sleep: [...L('green', 'Woke feeling good'), ...L('orange', 'OK'), ...L('red', 'Poor'), ...L('purple', 'Dream written')],
    };
    const hints = {
      all: 'Tap a day to see everything on it, or to add a birthday, event or task.',
      gym: 'Tap a day to see that workout.',
      diet: 'Tap a day to see what you ate and drank.',
      notes: 'Tap a day to read or add notes.',
      sleep: 'Tap a day to see that night\'s sleep and dream.',
    };
    const modes = el('div', { class: 'seg cal-modes', role: 'radiogroup', 'aria-label': 'Show on the calendar' },
      [['all', 'All'], ['gym', 'Gym', 'dumbbell'], ['diet', 'Diet', 'apple'], ['notes', 'Notes', 'doc'], ['sleep', 'Dreams', 'moon']].map(([m, label, icon]) => el('button', {
        type: 'button', role: 'radio', 'aria-checked': String(state.calMode === m),
        onclick: () => {
          state.calMode = m;
          try { localStorage.setItem('calMode', m); } catch { /* fine */ }
          load();
        },
      }, icon ? ic(icon, 'inline') : null, label)));
    $('view').replaceChildren(modes, nav, grid, el('p', { class: 'cal-legend' }, legends[state.calMode]),
      el('p', { class: 'hint center', text: hints[state.calMode] }));
    if (daySheet.open && daySheetDate) renderDaySheet(daySheetDate);
  }

  /** Dots under a day in the month grid, for the chosen calendar mode. */
  function modeDots(day, data) {
    const info = data.modeDays ? data.modeDays[day.date] : null;
    switch (state.calMode) {
      case 'gym': {
        if (!info) return { classes: [], label: '' };
        const c = info.exercises.slice(0, 3).map(() => 'dot green');
        if (info.weight_kg != null) c.push('dot sky');
        return { classes: c, label: [info.exercises.length ? `${info.exercises.length} exercise${info.exercises.length > 1 ? 's' : ''}` : '', info.weight_kg != null ? 'weighed in' : ''].filter(Boolean).join(', ') };
      }
      case 'diet': {
        if (!info) return { classes: [], label: '' };
        const c = [];
        if (info.foods && info.eaten === info.foods) c.push('dot green');
        else if (info.eaten) c.push('dot orange');
        if (info.water_met) c.push('dot sky');
        return { classes: c, label: `${info.eaten} of ${info.foods} foods eaten${info.water_met ? ', water goal hit' : ''}` };
      }
      case 'sleep': {
        if (!info) return { classes: [], label: '' };
        const c = [];
        if (info.feeling) c.push(info.feeling >= 4 ? 'dot green' : info.feeling === 3 ? 'dot orange' : 'dot red');
        if (info.dream) c.push('dot purple');
        if (!c.length) c.push('dot sky');
        return { classes: c, label: `slept ${info.minutes != null ? window.SleepUI.hm(info.minutes) : ''}${info.dream ? ', dream written' : ''}` };
      }
      case 'notes':
        return info ? { classes: Array.from({ length: Math.min(info.notes, 3) }, () => 'dot yellow'), label: `${info.notes} note${info.notes > 1 ? 's' : ''}` }
          : { classes: [], label: '' };
      default:
        return { classes: day.items.map(dotClass), label: day.items.length ? `${day.items.length} item${day.items.length > 1 ? 's' : ''}` : '' };
    }
  }

  /** Day pop-up contents for the Gym / Diet / Notes calendar modes. */
  async function renderModeDaySheet(date) {
    const box = $('day-sections');
    const mode = state.calMode;
    box.replaceChildren(el('p', { class: 'hint center', text: 'Loading…' }));
    try {
      if (mode === 'gym') {
        const g = await api(`/api/gym?date=${date}`);
        const done = g.exercises.filter((e) => e.sets.length);
        const weight = g.weights.find((w) => w.date === date);
        const U = window.GymUI;
        const parts = [];
        if (done.length) {
          parts.push(groupHead('Workout'), el('ul', { class: 'list' }, done.map((e) => el('li', { class: 'item' },
            el('span', { class: 'item-icon', 'aria-hidden': 'true' }, ic(U.KINDS[e.kind].icon)),
            el('div', { class: 'item-body' },
              el('span', { class: 'item-title', text: e.name }),
              el('span', { class: 'item-meta', text: `${e.sets.length} set${e.sets.length > 1 ? 's' : ''} · ${U.summarise(e.kind, e.sets)}` }))))));
        }
        if (weight) {
          const kg = weight.weight_kg;
          const shown = state.settings.weight_unit === 'lb' ? `${Math.round(kg * 2.20462262 * 10) / 10} lb` : `${Math.round(kg * 10) / 10} kg`;
          parts.push(groupHead('Body weight'), el('p', { class: 'weight-line' }, ic('scale', 'inline'), shown));
        }
        if (!parts.length) parts.push(el('div', { class: 'empty' }, el('p', { text: 'No workout logged on this day.' })));
        parts.push(el('button', { type: 'button', class: 'block', onclick: () => openPage('gym', date) }, ic('dumbbell', 'inline'), 'Open the gym tracker on this day'));
        box.replaceChildren(...parts);
      } else if (mode === 'diet') {
        const d = await api(`/api/diet?date=${date}`);
        const parts = [];
        if (d.foods.length) {
          parts.push(groupHead(`Food · ${d.foods.filter((f) => f.eaten).length} of ${d.foods.length} eaten`),
            el('ul', { class: 'list' }, d.foods.map((f) => el('li', { class: 'item' + (f.eaten ? '' : ' is-done') },
              el('span', { class: 'item-icon', 'aria-hidden': 'true' }, ic(f.eaten ? 'check-circle' : 'circle')),
              el('div', { class: 'item-body' }, el('span', { class: 'item-title', text: f.name }))))));
          const t = d.totals.eaten;
          parts.push(el('p', { class: 'diet-line', text: `Eaten: ${t.calories} kcal · protein ${t.protein}g · carbs ${t.carbs}g · fat ${t.fat}g · sat fat ${t.sat_fat}g · fibre ${t.fibre}g` }));
        }
        parts.push(el('p', { class: 'diet-line' }, ic('drop', 'inline'), `${d.water.glasses} of ${d.water.target} glasses${d.water.glasses >= d.water.target ? ' ✓' : ''}`));
        parts.push(el('button', { type: 'button', class: 'block', onclick: () => openPage('diet', date) }, ic('apple', 'inline'), 'Open the diet tracker on this day'));
        box.replaceChildren(...parts);
      } else if (mode === 'sleep') {
        const z = await api(`/api/sleep?date=${date}`);
        const e = z.entry;
        const U = window.SleepUI;
        const parts = [];
        if (e) {
          const face = e.feeling ? U.FACES[e.feeling - 1] : null;
          parts.push(groupHead('Sleep'), el('p', { class: 'weight-line' },
            e.bedtime && e.wake_time ? [ic('bed', 'inline'), `${e.bedtime} → ${e.wake_time} · ${U.hm(e.minutes)}`] : 'No times logged',
            face ? [el('span', { class: 'sep-dot', text: ' · ' }), ic(`face${face[0]}`, 'inline'), face[2]] : null));
          parts.push(groupHead('Dream'), e.dream
            ? el('div', { class: 'note-card dream static' }, el('span', { class: 'note-text', text: e.dream }))
            : el('p', { class: 'nothing', text: 'No dream written down.' }));
        } else {
          parts.push(el('div', { class: 'empty' }, el('p', { text: 'No sleep logged for this night.' })));
        }
        parts.push(el('button', { type: 'button', class: 'block', onclick: () => openPage('sleep', date) }, ic('moon', 'inline'), e ? 'Open in the sleep tracker' : 'Log this night'));
        box.replaceChildren(...parts);
      } else if (mode === 'notes') {
        const n = await api(`/api/notes?date=${date}`);
        const reopen = () => load().then(() => openDaySheet(date));
        box.replaceChildren(...(n.notes.length
          ? [el('div', { class: 'note-cards' }, n.notes.map((note) => el('button', {
            type: 'button', class: 'note-card',
            onclick: () => { daySheet.close(); window.Notes.openEditor({ note, onDone: reopen }); },
          }, el('span', { class: 'note-text', text: note.body }))))]
          : [el('div', { class: 'empty' }, el('p', { text: 'No notes on this day.' }))]),
        el('button', { type: 'button', class: 'block', onclick: () => { daySheet.close(); window.Notes.openEditor({ date, onDone: reopen }); } }, ic('doc', 'inline'), 'Add a note for this day'));
      }
    } catch (err) {
      box.replaceChildren(el('p', { class: 'error', text: err.message }));
    }
  }

  /** Go to a tracker page (gym / diet) showing a particular date. */
  function openPage(name, date) {
    if (daySheet.open) daySheet.close();
    const p = pages[name];
    if (p && p.setDate) p.setDate(date);
    location.hash = name;
  }

  // ----- Day sheet: tap a day in the month to see it in a pop-up, with + to add -----
  const daySheet = $('day-sheet');
  let daySheetDate = null;
  let dayKind = 'birthday';

  function openDaySheet(date) {
    daySheetDate = date;
    showDayPanel('list');
    renderDaySheet(date);
    if (!daySheet.open) daySheet.showModal();
  }

  function relativeLabel(date) {
    if (!state.today) return '';
    const n = Math.round((new Date(date + 'T00:00:00Z') - new Date(state.today + 'T00:00:00Z')) / 86400000);
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n === -1) return 'Yesterday';
    return n > 0 ? `In ${n} days` : `${-n} days ago`;
  }

  function renderDaySheet(date) {
    if (state.calMode !== 'all') {
      $('day-title').textContent = formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
      $('day-sub').textContent = relativeLabel(date);
      renderModeDaySheet(date);
      return;
    }
    const day = state.monthData && state.monthData.days.find((d) => d.date === date);
    const items = day ? day.items : [];
    $('day-title').textContent = formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
    $('day-sub').textContent = relativeLabel(date);
    const groups = [
      ['Dates & events', items.filter((i) => i.category || i.yearly)],
      ['Tasks', items.filter((i) => i.kind === 'task' && !i.category && i.type === 'specific')],
      ['Goals', items.filter((i) => i.type === 'goal' || i.type === 'step')],
      ['Routines', items.filter((i) => i.kind === 'routine' && !i.yearly && !i.category)],
    ];
    const opts = {
      onOpen: (item) => { editReturnTo = 'day'; daySheet.close(); openEdit(item.id); },
      afterToggle: () => load(),
    };
    const parts = [];
    for (const [name, list] of groups) {
      if (!list.length) continue;
      parts.push(groupHead(name), el('ul', { class: 'list' }, list.map((i) => renderItem(i, opts))));
    }
    if (!parts.length) {
      parts.push(el('div', { class: 'empty' },
        el('p', { text: 'Nothing on this day.' }),
        el('button', { type: 'button', class: 'primary', onclick: () => showDayPanel('add') }, 'Add something')));
    }
    $('day-sections').replaceChildren(...parts);
  }

  function showDayPanel(which) {
    $('day-list-panel').classList.toggle('hidden', which !== 'list');
    $('day-add-panel').classList.toggle('hidden', which !== 'add');
    if (which === 'add') {
      $('day-add-sub').textContent = formatDate(daySheetDate, { weekday: 'short', day: 'numeric', month: 'short' });
      $('day-name').value = '';
      $('day-error').textContent = '';
      setDayKind(dayKind);
      setTimeout(() => $('day-name').focus(), 50);
    }
  }

  function setDayKind(kind) {
    dayKind = kind;
    const c = CATS[kind];
    document.querySelectorAll('.kind-grid [data-kind]').forEach((b) =>
      b.setAttribute('aria-checked', String(b.dataset.kind === kind)));
    $('day-name').placeholder = c.placeholder;
    setRepeat(!!c.yearly);
    $('day-remind').value = kind === 'task' || !state.settings.yearly_remind_default ? '' : String(state.settings.yearly_remind_default);
  }
  function setRepeat(on) {
    $('day-repeat').setAttribute('aria-checked', String(on));
    const md = daySheetDate ? formatDate(daySheetDate, { day: 'numeric', month: 'long' }) : '';
    $('day-hint').textContent = on ? `Shows every year on ${md}.` : 'Just this once, on this day.';
  }
  document.querySelectorAll('.kind-grid [data-kind]').forEach((b) => {
    onLongPress(b, () => openEmojiSheet(b.dataset.kind));
    b.addEventListener('click', () => { setDayKind(b.dataset.kind); $('day-name').focus(); });
  });

  // ----- Hold down a kind button to choose its emoji -----
  function onLongPress(target, fn) {
    let timer = null;
    let fired = false;
    let start = null;
    const cancel = () => { clearTimeout(timer); timer = null; };
    target.addEventListener('pointerdown', (e) => {
      fired = false;
      start = { x: e.clientX, y: e.clientY };
      cancel();
      timer = setTimeout(() => {
        fired = true;
        if (navigator.vibrate) navigator.vibrate(15);
        fn();
      }, 500);
    });
    target.addEventListener('pointermove', (e) => {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancel();
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => target.addEventListener(ev, cancel));
    // Don't also treat the end of a long press as a tap.
    target.addEventListener('click', (e) => {
      if (fired) { e.stopImmediatePropagation(); e.preventDefault(); fired = false; }
    }, true);
    // Right-click on a computer, or the phone's own long-press menu.
    target.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      cancel();
      if (!fired) { fired = true; fn(); }
    });
  }

  const EMOJI_CHOICES = [ // each shows as its line icon
    '🎂', '🎁', '🎉', '💍', '❤️', '🎄', '✈️', '🏖️', '🧳', '🎵', '🎤', '🎟️', '⚽', '🎓', '💼', '📅',
    '📌', '⭐', '🎯', '✅', '📝', '🛒', '🏠', '🚗', '🐶', '💊', '🏋️', '📚',
  ];
  const emojiSheet = $('emoji-sheet');
  let emojiKind = null;

  function openEmojiSheet(kind) {
    emojiKind = kind;
    $('emoji-title').textContent = `${CATS[kind].label} icon`;
    $('emoji-current').replaceChildren(catIcon(kind));
    $('emoji-input').value = '';
    $('emoji-error').textContent = '';
    $('emoji-grid').replaceChildren(...EMOJI_CHOICES.map((e) => el('button', {
      type: 'button', class: 'emoji-choice', role: 'option', 'aria-selected': String(e === emojiFor(kind)),
      'aria-label': e, onclick: () => saveEmoji(e),
    }, window.Icons.forEmoji(e))));
    emojiSheet.showModal();
  }

  async function saveEmoji(emoji) {
    const all = { ...(state.settings.category_emojis || {}) };
    if (emoji) all[emojiKind] = emoji; else delete all[emojiKind];
    try {
      const r = await send('PATCH', '/api/settings', { category_emojis: all });
      state.settings = r.settings;
      refreshEmojis();
      emojiSheet.close();
      toast(`${CATS[emojiKind].label} icon updated`);
      load();
    } catch (err) {
      $('emoji-error').textContent = err.message;
    }
  }

  /** Show your emoji choices on the kind buttons and in the edit screen's list. */
  function refreshEmojis() {
    document.querySelectorAll('.kind-grid [data-kind]').forEach((b) => {
      b.querySelector('span').replaceChildren(catIcon(b.dataset.kind));
    });
    [...$('edit-category').options].forEach((o) => {
      if (o.value !== 'task') o.textContent = CATS[o.value].label;
    });
  }

  $('emoji-cancel').addEventListener('click', () => emojiSheet.close());
  $('emoji-reset').addEventListener('click', () => saveEmoji(''));
  $('emoji-use').addEventListener('click', () => {
    const v = $('emoji-input').value.trim();
    if (!v) { $('emoji-error').textContent = 'Type or paste an emoji first.'; return; }
    saveEmoji(v);
  });
  $('day-repeat').addEventListener('click', () =>
    setRepeat($('day-repeat').getAttribute('aria-checked') !== 'true'));
  // The ＋ in the day pop-up adds to whatever the calendar is showing.
  $('day-add').addEventListener('click', () => {
    const date = daySheetDate;
    if (state.calMode === 'notes') {
      daySheet.close();
      window.Notes.openEditor({ date, onDone: () => load().then(() => openDaySheet(date)) });
    } else if (state.calMode === 'gym' || state.calMode === 'diet' || state.calMode === 'sleep') {
      openPage(state.calMode, date);
    } else {
      showDayPanel('add');
    }
  });
  $('day-back').addEventListener('click', () => showDayPanel('list'));
  $('day-close').addEventListener('click', () => daySheet.close());

  $('day-add-panel').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('day-name').value.trim();
    if (!title) { $('day-error').textContent = 'Please enter a name.'; $('day-name').focus(); return; }
    const date = daySheetDate;
    const remind = $('day-remind').value || null;
    const repeat = $('day-repeat').getAttribute('aria-checked') === 'true';
    const category = dayKind === 'task' ? null : dayKind;
    let body;
    if (repeat) {
      const [, m, d] = date.split('-').map(Number);
      body = {
        type: 'routine', title, category, remind_days_before: remind,
        rule: { mode: 'fixed', frequency: 'yearly', year_month: m, year_day: d, start_date: date },
      };
    } else {
      body = { type: 'specific', title, category, due_date: date, remind_days_before: remind };
    }
    $('day-save').disabled = true;
    try {
      await send('POST', '/api/tasks', body);
      toast(`${CATS[dayKind].label} added`);
      showDayPanel('list');
      await load(); // refreshes the grid and this sheet
    } catch (err) {
      $('day-error').textContent = err.message;
    } finally {
      $('day-save').disabled = false;
    }
  });

  // ----- Events tab: countdowns to concerts, trips, birthdays... -----
  function renderEvents(data) {
    const n = data.items.length;
    setHeader(n ? `${n} coming up` : 'Nothing coming up');
    if (!n) {
      $('view').replaceChildren(el('div', { class: 'empty' }, el('p', {
        text: 'No events yet. In This Month, tap a day and use ＋ to add a birthday, concert, trip or anniversary.',
      })));
      return;
    }
    const parts = [];
    let month = null;
    for (const it of data.items) {
      const m = it.date.slice(0, 7);
      if (m !== month) {
        month = m;
        parts.push(groupHead(formatDate(`${m}-01`, { month: 'long', year: 'numeric' })), el('div', { class: 'event-list' }));
      }
      const kindLabel = it.category ? CATS[it.category].label : 'Yearly';
      const big = it.days_away === 0 ? 'Today' : it.days_away === 1 ? '1' : String(it.days_away);
      const unit = it.days_away === 0 ? '' : it.days_away === 1 ? 'day' : 'days';
      const soon = it.days_away <= 7;
      parts[parts.length - 1].append(el('button', {
        type: 'button', class: 'event-card' + (soon ? ' soon' : '') + (it.days_away === 0 ? ' today' : ''),
        onclick: () => openEdit(it.id),
      },
      el('div', { class: 'event-count' },
        el('span', { class: 'event-num', text: big }),
        unit ? el('span', { class: 'event-unit', text: unit }) : null),
      el('div', { class: 'event-main' },
        el('span', { class: 'event-title' }, el('span', { class: 'event-emoji', 'aria-hidden': 'true' }, it.category ? catIcon(it.category) : ic('calendar')), it.title),
        el('span', { class: 'item-meta', text: `${formatDate(it.date, { weekday: 'short', day: 'numeric', month: 'long' })} · ${kindLabel}${it.kind === 'routine' ? ' · every year' : ''}` }))));
    }
    $('view').replaceChildren(...parts);
  }

  // Light blue -> purple -> red. t = 0 gives light blue, t = 1 gives red.
  function urgencyColour(t) {
    const p = 1 - Math.max(0, Math.min(1, t));
    return `hsl(${(363 - p * (363 - 199)) % 360} ${100 - p * 8}% ${58 + p * 10}%)`;
  }

  // ----- Goals tab: progress bars, countdowns and expandable steps -----
  const openGoals = new Set(); // which goals' step lists are expanded

  function renderGoals(data) {
    const n = data.active.length;
    setHeader(n ? `${n} active goal${n > 1 ? 's' : ''}` : 'No active goals');
    const parts = [el('button', { type: 'button', class: 'new-goal', onclick: openGoalSheet },
      el('span', { class: 'ex-plus', 'aria-hidden': 'true' }), el('span', { text: 'New goal' }))];
    if (!n) {
      parts.push(el('div', { class: 'empty' }, el('p', {
        text: 'No goals yet. Tap ＋ New goal to add one, with steps and a deadline if you like.',
      })));
    }
    parts.push(...data.active.map(renderGoalCard));
    if (data.completed.length) {
      const wasOpen = !!$('view').querySelector('.done-section[open]');
      const d = el('details', { class: 'done-section' },
        el('summary', { text: `Completed (${data.completed.length})` }),
        data.completed.map(renderGoalCard));
      d.open = wasOpen;
      parts.push(d);
    }
    $('view').replaceChildren(...parts);
  }

  function renderGoalCard(g) {
    const pct = g.steps_total ? Math.round((g.steps_done / g.steps_total) * 100) : (g.done ? 100 : 0);
    const bar = el('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100',
      'aria-valuenow': String(pct), 'aria-label': `${g.title} progress` }, el('span'));
    bar.firstChild.style.width = Math.max(pct, g.time_used != null ? 3 : 0) + '%';
    if (g.time_used != null && !g.done) {
      // Colour shows the deadline: light blue with plenty of time, turning red as it gets close.
      const t = g.overdue ? 1 : g.time_used;
      bar.firstChild.style.background = `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((f) => urgencyColour(t * f)).join(', ')})`;
      bar.title = g.overdue ? 'Deadline passed' : `${Math.round(t * 100)}% of the time to the deadline has gone`;
    }
    const goalItem = { id: g.id, title: g.title, done: g.done, date: g.deadline };

    // A goal with no steps gets its own tick circle.
    const tick = g.steps_total ? null : el('button', {
      type: 'button', class: 'check goal-check', role: 'checkbox', 'aria-checked': String(g.done),
      'aria-label': (g.done ? 'Mark not done: ' : 'Complete goal: ') + g.title,
      onclick: (e) => toggleDone(goalItem, e.currentTarget),
    }, el('span', { class: 'tick', 'aria-hidden': 'true' }));

    const countdown = g.deadline_label && !g.done
      ? el('span', { class: 'goal-countdown' + (g.overdue ? ' overdue' : g.deadline_label === 'Due today' ? ' soon' : ''),
        text: g.deadline_label })
      : null;
    const sub = [];
    if (g.deadline) sub.push(`Deadline ${shortDate(g.deadline)}`);
    sub.push(g.steps_total ? `${g.steps_done} of ${g.steps_total} steps` : 'No steps');

    const card = el('article', { class: 'goal-card' + (g.done ? ' is-done' : '') },
      el('div', { class: 'goal-head' },
        tick,
        el('button', { type: 'button', class: 'goal-title', onclick: () => openEdit(g.id) },
          el('span', { class: 'goal-name' }, ic('target', 'inline goal-ico'), g.title),
          el('span', { class: 'item-meta', text: sub.join(' · ') })),
        countdown),
      bar,
      g.notes ? el('p', { class: 'goal-notes', text: g.notes }) : null);

    if (g.steps_total && g.steps_done === g.steps_total && !g.done) {
      card.append(el('button', { type: 'button', class: 'primary block complete-goal',
        onclick: async () => {
          try { await send('POST', `/api/tasks/${g.id}/done`, { done: true }); toast('Goal complete!'); load(); }
          catch (err) { toast(err.message); }
        } }, 'All steps done: complete goal'));
    }

    if (!g.done || g.steps_total) {
      const stepList = el('ul', { class: 'list' }, g.steps.map((st) => renderItem(st, { inGoal: true })));
      const input = el('input', { type: 'text', maxlength: '200', placeholder: 'Add a step', 'aria-label': `Add a step to ${g.title}`,
        enterkeyhint: 'done' });
      const addStep = async () => {
        const t = input.value.trim();
        if (!t) return;
        try {
          await send('POST', `/api/goals/${g.id}/steps`, { title: t });
          openGoals.add(g.id);
          await load();
          const again = $('view').querySelector(`[data-goal="${g.id}"] input`);
          if (again) again.focus();
        } catch (err) { toast(err.message); }
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addStep(); } });
      const details = el('details', { class: 'goal-steps', 'data-goal': String(g.id) },
        el('summary', { text: g.steps_total ? `Steps (${g.steps_done}/${g.steps_total})` : 'Add steps' }),
        g.steps_total ? stepList : null,
        g.done ? null : el('div', { class: 'input-row step-add' }, input,
          el('button', { type: 'button', onclick: addStep }, 'Add')));
      details.open = openGoals.has(g.id);
      details.addEventListener('toggle', () => { if (details.open) openGoals.add(g.id); else openGoals.delete(g.id); });
      card.append(details);
    }
    return card;
  }

  async function toggleDone(item, button, after) {
    const done = !item.done;
    // Show the change straight away, then save.
    button.setAttribute('aria-checked', String(done));
    const row = button.closest('.item, .goal-card');
    if (row) row.classList.toggle('is-done', done);
    try {
      await send('POST', `/api/tasks/${item.id}/done`, { done, date: item.date });
      setTimeout(after || load, done ? 350 : 0); // brief pause so you see the tick
    } catch (err) {
      toast(err.message);
      load();
    }
  }

  // ---------- add a task ----------
  const titleInput = $('add-title');
  const addOptions = $('add-options');

  // The options (Task/Routine, date, reminder) stay hidden until you tap the ⚙ adjust button.
  function showOptions(show) {
    addOptions.classList.toggle('hidden', !show);
    $('add-adjust').setAttribute('aria-expanded', String(show));
    $('add-adjust').classList.toggle('on', show);
    updateSummary();
  }
  /** Small line under the box saying where the task will go, while you type. */
  function updateSummary() {
    const show = !!titleInput.value.trim() && addOptions.classList.contains('hidden');
    const sum = $('add-summary');
    sum.hidden = !show;
    if (!show) return;
    const when = state.addType === 'routine' ? 'Routine'
      : state.addWhen === 'today' ? 'Today' : state.addWhen === 'tomorrow' ? 'Tomorrow'
        : formatDate(state.addWhen, { weekday: 'short', day: 'numeric', month: 'short' });
    sum.textContent = state.addType === 'routine' ? 'Adds a routine. Tap ＋ or press Enter.'
      : `Adds a task for ${when}. Tap ＋ or press Enter.`;
  }
  titleInput.addEventListener('input', updateSummary);
  $('add-adjust').addEventListener('click', () => showOptions(addOptions.classList.contains('hidden')));
  $('add-cancel').addEventListener('click', () => {
    titleInput.value = '';
    showOptions(false); // your chosen options stay until you change tab
    updateSummary();
    titleInput.blur();
  });
  // Tapping anywhere else on the page closes the options (pop-ups like the date wheel don't count).
  // Done on 'click' (not on touch-down) so the page doesn't shift under your finger mid-tap.
  document.addEventListener('click', (e) => {
    if (addOptions.classList.contains('hidden')) return;
    if (e.target.closest('#add-form') || e.target.closest('dialog')) return;
    showOptions(false); // just close; the choices stay
  });

  function setType(type) {
    state.addType = type;
    document.querySelectorAll('#add-form .seg [data-type]').forEach((x) =>
      x.setAttribute('aria-checked', String(x.dataset.type === type)));
    $('opt-specific').classList.toggle('hidden', type !== 'specific');
    $('opt-routine').classList.toggle('hidden', type !== 'routine');
  }
  document.querySelectorAll('#add-form .seg [data-type]').forEach((b) =>
    b.addEventListener('click', () => setType(b.dataset.type)));

  function setWhen(when) {
    state.addWhen = when;
    const isDate = when !== 'today' && when !== 'tomorrow';
    document.querySelectorAll('.chips [data-when]').forEach((c) =>
      c.setAttribute('aria-checked', String(c.dataset.when === when)));
    $('pick-chip').setAttribute('aria-checked', String(isDate));
    $('pick-label').textContent = isDate ? formatDate(when, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Pick date';
  }
  document.querySelectorAll('.chips [data-when]').forEach((c) =>
    c.addEventListener('click', () => setWhen(c.dataset.when)));
  // "Pick date" opens the iPhone-style wheel picker.
  $('pick-chip').addEventListener('click', async () => {
    const current = state.addWhen === 'today' ? state.today
      : state.addWhen === 'tomorrow' ? state.tomorrow : state.addWhen;
    const v = await Wheel.pickDate({ value: current, today: state.today, title: 'Due date' });
    if (!v) return;
    setWhen(v === state.today ? 'today' : v === state.tomorrow ? 'tomorrow' : v);
  });

  $('add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = titleInput.value.trim();
    if (!title) { titleInput.focus(); return; }
    if (state.addType === 'routine') return addRoutine(title);
    const btn = $('add-btn');
    btn.disabled = true;
    try {
      const { item } = await send('POST', '/api/tasks', {
        type: 'specific',
        title,
        due_date: state.addWhen,
        remind_days_before: $('add-remind').value || null,
      });
      // Clear the box for the next task (unless you've already started typing one).
      if (titleInput.value.trim() === title) titleInput.value = '';
      updateSummary(); // keep the same options for the next task
      titleInput.focus();
      const shownDate = state.view === 'today' ? state.today : state.view === 'tomorrow' ? state.tomorrow : null;
      if (item.date !== shownDate) {
        const label = item.date === state.today ? 'Today' : item.date === state.tomorrow ? 'Tomorrow'
          : formatDate(item.date, { weekday: 'short', day: 'numeric', month: 'short' });
        toast(`Added for ${label}`);
      }
      load();
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  // ----- Adding a goal: optional deadline, steps and description -----
  const goalDeadline = Wheel.createDateField({
    id: 'goal-deadline', title: 'Deadline', placeholder: 'No deadline', clearLabel: 'No deadline',
    getToday: () => state.today,
    onChange: (v) => $('goal-remind-wrap').classList.toggle('hidden', !v),
  });
  $('goal-deadline-field').append(goalDeadline.element);
  let goalDrafts = []; // [{ title, field }]

  function renderGoalDrafts() {
    $('goal-steps').replaceChildren(...goalDrafts.map((d, i) => el('li', { class: 'step-draft' },
      el('span', { class: 'step-num', text: String(i + 1) }),
      el('span', { class: 'step-draft-title', text: d.title }),
      d.field.element,
      el('button', { type: 'button', class: 'icon-btn remove', 'aria-label': `Remove step ${d.title}`,
        onclick: () => { goalDrafts.splice(i, 1); renderGoalDrafts(); } }, '✕'))));
  }
  function addGoalDraft() {
    const t = $('goal-step-input').value.trim();
    if (!t) return;
    const field = Wheel.createDateField({
      title: 'Step date', placeholder: 'No date', clearLabel: 'No date', getToday: () => state.today, short: true,
    });
    field.element.classList.add('small');
    goalDrafts.push({ title: t, field });
    $('goal-step-input').value = '';
    renderGoalDrafts();
    $('goal-step-input').focus();
  }
  $('goal-step-add').addEventListener('click', addGoalDraft);
  $('goal-step-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addGoalDraft(); } // don't submit the whole form
  });
  function resetGoalForm() {
    goalDeadline.value = '';
    $('goal-remind-wrap').classList.add('hidden');
    $('goal-remind').value = '';
    $('goal-notes').value = '';
    $('goal-step-input').value = '';
    goalDrafts = [];
    renderGoalDrafts();
  }

  const goalSheet = $('goal-sheet');
  function openGoalSheet() {
    resetGoalForm();
    $('goal-title').value = '';
    $('goal-error').textContent = '';
    goalSheet.showModal();
    setTimeout(() => $('goal-title').focus(), 60);
  }
  $('goal-cancel').addEventListener('click', () => goalSheet.close());
  $('goal-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = $('goal-title').value.trim();
    if (!t) { $('goal-error').textContent = 'Please name your goal.'; return; }
    addGoal(t);
  });

  async function addGoal(title) {
    const btn = $('goal-save');
    btn.disabled = true;
    // A step typed but not yet added still counts.
    if ($('goal-step-input').value.trim()) addGoalDraft();
    try {
      await send('POST', '/api/tasks', {
        type: 'goal', title,
        deadline: goalDeadline.value || null,
        remind_days_before: goalDeadline.value ? ($('goal-remind').value || null) : null,
        notes: $('goal-notes').value,
        steps: goalDrafts.map((d) => ({ title: d.title, due_date: d.field.value || null })),
      });
      const n = goalDrafts.length;
      goalSheet.close();
      resetGoalForm();
      toast(`Goal added${n ? ` with ${n} step${n > 1 ? 's' : ''}` : ''}`);
      load();
    } catch (err) {
      $('goal-error').textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  }

  async function addRoutine(title) {
    const btn = $('add-btn');
    btn.disabled = true;
    try {
      const { rule, remind_days_before } = addRoutineEditor.get();
      const res = await send('POST', '/api/tasks', { type: 'routine', title, rule, remind_days_before });
      if (titleInput.value.trim() === title) titleInput.value = '';
      updateSummary();
      titleInput.focus();
      toast(`Routine added: ${res.rule_text}`);
      load();
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- edit / delete ----------
  const editDialog = $('edit-dialog');
  const editDate = Wheel.createDateField({ id: 'edit-date', title: 'Due date', getToday: () => state.today });
  $('edit-date-field').append(editDate.element);
  let editingId = null;
  let editingType = null;
  let editInfo = null; // { origRoutine, nextDate } for the "Repeats every year" switch
  let editReturnTo = null; // reopen the routines list after editing from it

  async function openEdit(id) {
    try {
      const { task, rule, next_date: nextDate, goal } = await api(`/api/tasks/${id}`);
      editingId = id;
      editingType = task.type;
      const isRoutine = task.type === 'routine';
      $('edit-heading').textContent = isRoutine ? 'Edit routine' : 'Edit task';
      $('edit-specific').classList.toggle('hidden', isRoutine);
      $('edit-routine').classList.toggle('hidden', !isRoutine);
      $('edit-title').value = task.title;
      // "Kind" (task / birthday / concert...) for one-off items and yearly routines.
      const yearly = isRoutine && rule.mode === 'fixed' && rule.frequency === 'yearly';
      const showKind = task.type === 'specific' || yearly;
      $('edit-category-row').classList.toggle('hidden', !showKind);
      $('edit-category').options[0].textContent = isRoutine ? 'Plain yearly date' : 'Task';
      $('edit-category').value = task.category || 'task';
      $('edit-date-label').textContent = task.category ? 'Date' : 'Due date';
      if (task.category) $('edit-heading').textContent = `Edit ${CATS[task.category].label.toLowerCase()}`;
      // One-off items and yearly routines can be switched between "once" and "every year".
      editInfo = { origRoutine: isRoutine, nextDate };
      $('edit-repeat-row').classList.toggle('hidden', !showKind);
      $('edit-remind').value = task.remind_days_before ? String(task.remind_days_before) : '';
      if (isRoutine && nextDate) editDate.value = nextDate;
      // Goals: deadline (optional) + reminder. Steps: optional date, part of a goal.
      const isGoal = task.type === 'goal';
      const isStep = task.type === 'step';
      $('edit-goal-line').textContent = isStep && goal ? `Step of ${goal.title}` : '';
      $('edit-remind-wrap').classList.toggle('hidden', isStep);
      if (isGoal || isStep) {
        $('edit-heading').textContent = isGoal ? 'Edit goal' : 'Edit step';
        $('edit-date-label').textContent = isGoal ? 'Deadline (optional)' : 'Date (optional)';
        editDate.configure({ clearLabel: isGoal ? 'No deadline' : 'No date', placeholder: isGoal ? 'No deadline' : 'No date', title: isGoal ? 'Deadline' : 'Step date' });
        editDate.value = (isGoal ? task.deadline : task.due_date) || '';
        $('edit-remind').value = task.remind_days_before ? String(task.remind_days_before) : '';
      } else {
        editDate.configure({ clearLabel: undefined, placeholder: 'Choose a date', title: 'Due date' });
      }
      if (isRoutine) {
        editRoutineEditor.set(rule, task.remind_days_before);
      } else if (!isGoal && !isStep) {
        editDate.value = task.due_date || '';
        $('edit-remind').value = task.remind_days_before ? String(task.remind_days_before) : '';
      }
      $('edit-notes').value = task.notes || '';
      $('edit-error').textContent = '';
      setEditRepeat(isRoutine && showKind);
      editDialog.showModal();
    } catch (err) {
      toast(err.message);
      load();
    }
  }

  function setEditRepeat(on) {
    $('edit-repeat').setAttribute('aria-checked', String(on));
    if ($('edit-repeat-row').classList.contains('hidden')) { $('edit-repeat-hint').textContent = ''; return; }
    const routineMode = editInfo.origRoutine && on; // keep using the full routine editor
    $('edit-routine').classList.toggle('hidden', !routineMode);
    $('edit-specific').classList.toggle('hidden', routineMode);
    const d = editDate.value;
    $('edit-repeat-hint').textContent = on
      ? (editInfo.origRoutine ? '' : `Will repeat every year on ${d ? formatDate(d, { day: 'numeric', month: 'long' }) : 'this date'}.`)
      : (editInfo.origRoutine ? 'Will happen just once, on the date below.' : '');
  }
  $('edit-repeat').addEventListener('click', () =>
    setEditRepeat($('edit-repeat').getAttribute('aria-checked') !== 'true'));

  $('edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const body = { title: $('edit-title').value, notes: $('edit-notes').value };
      if (!$('edit-category-row').classList.contains('hidden')) body.category = $('edit-category').value;
      const switchShown = !$('edit-repeat-row').classList.contains('hidden');
      const repeatOn = $('edit-repeat').getAttribute('aria-checked') === 'true';
      if (switchShown && repeatOn !== editInfo.origRoutine) body.repeat_yearly = repeatOn;
      if (editingType === 'goal') {
        body.deadline = editDate.value || null;
        body.remind_days_before = editDate.value ? ($('edit-remind').value || null) : null;
      } else if (editingType === 'step') {
        body.due_date = editDate.value || '';
      } else if (editingType === 'routine' && (!switchShown || repeatOn)) {
        Object.assign(body, editRoutineEditor.get());
      } else {
        body.due_date = editDate.value;
        body.remind_days_before = $('edit-remind').value || null;
      }
      await send('PATCH', `/api/tasks/${editingId}`, body);
      editDialog.close();
      toast('Saved');
      load();
    } catch (err) {
      $('edit-error').textContent = err.message;
    }
  });

  $('edit-cancel').addEventListener('click', () => editDialog.close());

  $('edit-delete').addEventListener('click', async () => {
    const name = $('edit-title').value;
    const msg = editingType === 'routine' ? `Delete the routine "${name}"? It will disappear from every day.`
      : editingType === 'goal' ? `Delete the goal "${name}" and all its steps?`
        : `Delete "${name}"?`;
    if (!confirm(msg)) return;
    try {
      await send('DELETE', `/api/tasks/${editingId}`);
      editDialog.close();
      toast('Deleted');
      load();
    } catch (err) {
      $('edit-error').textContent = err.message;
    }
  });

  editDialog.addEventListener('close', () => {
    if (editReturnTo === 'routines') { editReturnTo = null; openRoutines(); }
    if (editReturnTo === 'day') {
      editReturnTo = null;
      load().then(() => { if (daySheetDate) openDaySheet(daySheetDate); });
    }
  });

  // ---------- all routines ----------
  const routinesDialog = $('routines-dialog');
  async function openRoutines() {
    try {
      const { routines, today } = await api('/api/routines');
      const list = $('routines-list');
      list.replaceChildren(...routines.map((r) => {
        const ended = r.end_date && r.end_date < today;
        return el('li', { class: 'item' }, el('button', {
          type: 'button', class: 'item-body solo',
          onclick: () => { routinesDialog.close(); editReturnTo = 'routines'; openEdit(r.id); },
        },
        el('span', { class: 'item-title', text: r.title }),
        el('span', { class: 'item-meta', text: '↻ ' + r.rule_text + (ended ? ' · ended' : '') })));
      }));
      if (!routines.length) {
        list.replaceChildren(el('li', { class: 'empty' }, 'No routines yet. Type a name in the box, then choose Routine.'));
      }
      if (!routinesDialog.open) routinesDialog.showModal();
    } catch (err) {
      toast(err.message);
    }
  }
  $('routines-btn').addEventListener('click', () => { settingsDialog.close(); openRoutines(); });
  $('routines-close').addEventListener('click', () => routinesDialog.close());

  // Tap outside a dialog to close it.
  document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => {
    if (e.target === d) d.close();
  }));

  // ---------- Stage 6: evening / morning prompts ----------
  const promptSheet = $('prompt-sheet');
  let promptRows = [];
  let promptKind = null;

  function openPrompt(kind, items, info) {
    promptKind = kind;
    const evening = kind === 'evening';
    $('prompt-icon').replaceChildren(ic(evening ? 'moon' : 'sun'));
    $('prompt-title').textContent = evening ? 'Move these to tomorrow?' : 'Add these to today?';
    $('prompt-sub').textContent = evening
      ? `It's after ${info.end_of_day_time || 'your end-of-day time'}, and these are still to do today.`
      : `${items.length === 1 ? 'This was' : 'These were'} left unfinished on an earlier day.`;
    $('prompt-error').textContent = '';
    promptRows = items.map((item) => ({ item, checked: true, action: 'leave', date: null }));
    renderPrompt();
    promptSheet.showModal();
  }

  function renderPrompt() {
    const evening = promptKind === 'evening';
    $('prompt-list').replaceChildren(...promptRows.map((row) => {
      const { item } = row;
      const meta = [];
      if (!evening && item.date) meta.push(`Was due ${shortDate(item.date)}`);
      if (item.kind === 'step') meta.push(`Goal: ${item.goal_title}`);
      const check = el('button', {
        type: 'button', class: 'check', role: 'checkbox', 'aria-checked': String(row.checked),
        'aria-label': `${evening ? 'Move' : 'Add'} ${item.title}`,
        onclick: () => { row.checked = !row.checked; renderPrompt(); },
      }, el('span', { class: 'tick', 'aria-hidden': 'true' }));
      const li = el('li', { class: 'item prompt-row' + (row.checked ? '' : ' unticked') },
        check,
        el('div', { class: 'item-body' },
          el('span', { class: 'item-title', text: item.title }),
          meta.length ? el('span', { class: 'item-meta', text: meta.join(' · ') }) : null));
      if (!row.checked) {
        // Unticked: choose what to do instead.
        const choice = (action, label) => el('button', {
          type: 'button', role: 'radio', 'aria-checked': String(row.action === action),
          onclick: async () => {
            if (action === 'date') {
              const d = await Wheel.pickDate({ value: row.date || state.tomorrow, today: state.today, title: 'New date' });
              if (!d) return;
              row.date = d;
            }
            row.action = action;
            renderPrompt();
          },
        }, label);
        li.append(el('div', { class: 'seg prompt-choices', role: 'radiogroup', 'aria-label': `Instead, for ${item.title}` },
          choice('leave', 'Leave it'),
          choice('date', row.action === 'date' && row.date ? shortDate(row.date) : 'New date'),
          choice('delete', 'Delete')));
      }
      return li;
    }));
    const n = promptRows.filter((r) => r.checked).length;
    const others = promptRows.some((r) => !r.checked && r.action !== 'leave');
    $('prompt-confirm').textContent = n
      ? (evening ? `Move ${n} to tomorrow` : `Add ${n} to today`)
      : others ? 'Save' : 'Done';
  }

  $('prompt-confirm').addEventListener('click', async () => {
    const move = promptRows.filter((r) => r.checked).map((r) => r.item.id);
    const dates = promptRows.filter((r) => !r.checked && r.action === 'date' && r.date).map((r) => ({ id: r.item.id, date: r.date }));
    const del = promptRows.filter((r) => !r.checked && r.action === 'delete').map((r) => r.item.id);
    if (!move.length && !dates.length && !del.length) { promptSheet.close(); return; }
    $('prompt-confirm').disabled = true;
    try {
      await send('POST', '/api/tasks/batch', {
        move, to: promptKind === 'evening' ? 'tomorrow' : 'today', dates, delete: del,
      });
      promptSheet.close();
      const bits = [];
      if (move.length) bits.push(promptKind === 'evening' ? `${move.length} moved to tomorrow` : `${move.length} added to today`);
      if (dates.length) bits.push(`${dates.length} re-dated`);
      if (del.length) bits.push(`${del.length} deleted`);
      toast(bits.join(' · '));
      load();
    } catch (err) {
      $('prompt-error').textContent = err.message;
    } finally {
      $('prompt-confirm').disabled = false;
    }
  });
  $('prompt-later').addEventListener('click', () => promptSheet.close());

  // ---------- settings ----------
  const settingsDialog = $('settings-dialog');
  $('settings-btn').addEventListener('click', () => {
    showOptions(false);
    $('set-eod').value = state.settings.end_of_day_time || '21:00';
    $('set-yearly').value = String(state.settings.yearly_remind_default || 0);
    $('set-unit').value = state.settings.weight_unit || 'kg';
    $('set-rest').value = String(state.settings.rest_seconds || 90);
    if (!$('set-water').options.length) {
      for (let n = 2; n <= 16; n++) $('set-water').append(el('option', { value: String(n) }, `${n} glasses a day`));
    }
    $('set-water').value = String(state.settings.water_target || 8);
    $('set-glass').value = String(state.settings.glass_ml || 250);
    settingsDialog.showModal();
    api('/api/backup/status').then((b) => {
      const latest = b.backups[0];
      $('backup-info').textContent = latest
        ? `Last automatic backup: ${formatDate(latest.date, { weekday: 'short', day: 'numeric', month: 'short' })}. The PC keeps the last ${b.keep} days in data\\backups.`
        : 'The PC saves a backup automatically every day (the first one appears after the app restarts).';
    }).catch(() => {});
  });
  async function saveSetting(body) {
    try {
      const r = await send('PATCH', '/api/settings', body);
      state.settings = r.settings;
      addRoutineEditor.reset();
      toast('Saved');
      return r;
    } catch (err) {
      toast(err.message);
    }
  }
  $('set-eod').addEventListener('change', (e) => { if (e.target.value) saveSetting({ end_of_day_time: e.target.value }); });
  $('set-yearly').addEventListener('change', (e) => saveSetting({ yearly_remind_default: Number(e.target.value) }));
  $('set-unit').addEventListener('change', (e) => saveSetting({ weight_unit: e.target.value }).then(() => refreshPage()));
  $('set-rest').addEventListener('change', (e) => saveSetting({ rest_seconds: Number(e.target.value) }));
  $('set-water').addEventListener('change', (e) => saveSetting({ water_target: Number(e.target.value) }).then(() => refreshPage()));
  $('set-glass').addEventListener('change', (e) => saveSetting({ glass_ml: Number(e.target.value) }).then(() => refreshPage()));
  $('settings-close').addEventListener('click', () => settingsDialog.close());
  // Dark / Light: switch straight away, remember it on this device and on the PC (so other devices match).
  const themeButtons = document.querySelectorAll('[data-theme-choice]');
  const markTheme = () => themeButtons.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeChoice === window.Theme.get())));
  themeButtons.forEach((b) => b.addEventListener('click', () => {
    if (window.Theme.get() === b.dataset.themeChoice) return;
    window.Theme.set(b.dataset.themeChoice);
    markTheme();
    saveSetting({ theme: b.dataset.themeChoice });
  }));
  settingsDialog.addEventListener('toggle', markTheme);
  markTheme();

  api('/api/me').then((me) => { $('who').textContent = me.username; }).catch(() => {});

  $('logout-btn').addEventListener('click', async () => {
    await send('POST', '/api/logout').catch(() => {});
    location.replace('/login');
  });

  const pwForm = $('password-form');
  const pwMsg = $('pw-msg');
  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    pwMsg.className = '';
    pwMsg.textContent = '';
    try {
      await send('POST', '/api/password', { current: $('current').value, next: $('new').value });
      pwForm.reset();
      pwMsg.className = 'success';
      pwMsg.textContent = 'Password changed. Other devices have been logged out.';
    } catch (err) {
      pwMsg.className = 'error';
      pwMsg.textContent = err.message;
    }
  });

  // ---------- pages (home, gym, ...) ----------
  // Tracker pages register themselves on window.App.pages; the address (#gym) picks the page.
  const pages = {};
  function refreshPage() {
    const p = pages[state.page];
    return p ? Promise.resolve(p.show()) : Promise.resolve();
  }
  function route() {
    const want = location.hash.replace('#', '');
    state.page = pages[want] ? want : 'home';
    $('page-home').hidden = state.page !== 'home';
    for (const [name, p] of Object.entries(pages)) {
      p.element.hidden = name !== state.page;
      const btn = $(`nav-${name}`);
      if (btn) {
        btn.classList.toggle('active', name === state.page);
        // Tapping the active tracker's button takes you back home.
        btn.setAttribute('href', name === state.page ? '#' : `#${name}`);
        btn.setAttribute('aria-current', name === state.page ? 'page' : 'false');
      }
    }
    window.scrollTo(0, 0);
    showOptions(false); // keeps your choices; only opening the app starts on Tomorrow
    return state.page === 'home' ? load() : refreshPage();
  }
  window.addEventListener('hashchange', route);

  // Shared helpers for the tracker pages (gym.js etc.).
  window.App = {
    api, send, el, formatDate, shortDate, toast, state, setHeader, onLongPress,
    registerPage(name, page) { pages[name] = page; },
    route, today: () => state.today, refresh: () => load(), openPage,
  };

  // ---------- start ----------
  // Refresh when you come back to the tab (e.g. reopening the phone the next morning).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]')) load();
  });

  setWhen('tomorrow'); // new tasks go on tomorrow unless you change it
  refreshEmojis();
  api('/api/settings').then((r) => {
    state.settings = r.settings;
    if (r.settings.theme && r.settings.theme !== window.Theme.get()) { window.Theme.set(r.settings.theme); markTheme(); }
    refreshEmojis();
    addRoutineEditor.reset();
    if (state.page !== 'home') refreshPage(); // e.g. kg/lb on the gym page
  }).catch(() => {});
  // Pages register after this script runs, so route once everything has loaded.
  window.addEventListener('load', () => {
    Promise.resolve(route()).then(() => {
      if (!state.today) return api('/api/views/today').then((d) => { state.today = d.today; state.tomorrow = d.tomorrow; });
    }).catch(() => {}).then(() => {
      addRoutineEditor.reset(); // start date defaults to today
    });
  });
})();
