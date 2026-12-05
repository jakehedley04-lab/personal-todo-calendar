// Gym tracker page (#gym): exercises, logging sets, personal bests, rest timer,
// body weight and goals. Weights are stored in kg; shown in kg or lb (Settings).
(function () {
  'use strict';
  const { api, send, el, formatDate, shortDate, toast, state, setHeader } = window.App;
  const ic = (name, cls) => window.Icons.svg(name, cls); // line icons (icons.js)
  const page = document.getElementById('page-gym');

  // ---------- units & formatting ----------
  const LB = 2.20462262;
  const unit = () => (state.settings.weight_unit === 'lb' ? 'lb' : 'kg');
  const round1 = (n) => Math.round(n * 10) / 10;
  const toUnit = (kg) => (unit() === 'lb' ? kg * LB : kg);
  const fromUnit = (v) => (unit() === 'lb' ? v / LB : v);
  const fmtNum = (n) => String(round1(n)).replace(/\.0$/, '');
  const fmtW = (kg) => `${fmtNum(toUnit(kg))} ${unit()}`;
  function fmtTime(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const ss = String(s).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }

  const KINDS = {
    weights: { icon: 'barbell', label: 'Weights', hint: 'Barbell, machine or cable' },
    dumbbell: { icon: 'dumbbell', label: 'Dumbbells', hint: 'Weight per dumbbell' },
    bodyweight: { icon: 'figure', label: 'Bodyweight', hint: 'Pull-ups, dips, push-ups' },
    cardio: { icon: 'activity', label: 'Cardio', hint: 'Treadmill, bike, rower' },
    timed: { icon: 'timer', label: 'Timed hold', hint: 'Plank, wall sit' },
  };

  /** One set as text, e.g. "60 kg × 8", "12 kg each × 10 (L)", "30:00 · 5.2 km". */
  function describeSet(kind, s) {
    switch (kind) {
      case 'weights': return `${fmtW(s.weight_kg)} × ${s.reps}`;
      case 'dumbbell': return `${fmtW(s.weight_kg)}${s.side ? '' : ' each'} × ${s.reps}${s.side ? ` (${s.side === 'left' ? 'L' : 'R'})` : ''}`;
      case 'bodyweight': return `${s.reps} reps${s.weight_kg ? ` +${fmtW(s.weight_kg)}` : ''}`;
      case 'timed': return fmtTime(s.duration_sec);
      case 'cardio': {
        const bits = [];
        if (s.duration_sec) bits.push(fmtTime(s.duration_sec));
        if (s.distance_km != null) bits.push(`${fmtNum(s.distance_km)} km`);
        if (s.speed != null) bits.push(`${fmtNum(s.speed)} km/h`);
        if (s.incline != null) bits.push(`${fmtNum(s.incline)}% incline`);
        if (s.calories != null) bits.push(`${s.calories} kcal`);
        return bits.join(' · ');
      }
      default: return '';
    }
  }

  /** A whole session in one line, grouping runs of the same weight:
   *  "60 kg × 8, 8, 8 · 62.5 kg × 5", "12 kg × 10L 9R", "10, 8 reps", "1:00, 0:45". */
  function summarise(kind, sets) {
    if (!sets.length) return '';
    if (kind === 'weights' || kind === 'dumbbell') {
      const groups = [];
      for (const s of sets) {
        const g = groups[groups.length - 1];
        if (g && g.w === s.weight_kg) g.sets.push(s); else groups.push({ w: s.weight_kg, sets: [s] });
      }
      return groups.map((g) => {
        const each = kind === 'dumbbell' && g.sets.every((s) => !s.side) ? ' each' : '';
        const reps = g.sets.map((s) => `${s.reps}${s.side ? (s.side === 'left' ? 'L' : 'R') : ''}`);
        const sep = g.sets.some((s) => s.side) ? ' ' : ', ';
        return `${fmtW(g.w)}${each} × ${reps.join(sep)}`;
      }).join(' · ');
    }
    if (kind === 'bodyweight' && sets.every((s) => !s.weight_kg)) return `${sets.map((s) => s.reps).join(', ')} reps`;
    if (kind === 'timed') return sets.map((s) => fmtTime(s.duration_sec)).join(', ');
    return sets.map((s) => describeSet(kind, s)).join(', ');
  }

  // ---------- page state ----------
  const G = { data: null, date: null };
  const today = () => (G.data && G.data.today) || state.today;
  const addDays = (iso, n) => {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };

  async function show() {
    try {
      const q = G.date ? `?date=${G.date}` : '';
      G.data = await api(`/api/gym${q}`);
      G.date = G.data.date;
      render();
      if (exSheet.open && openExerciseId) renderExercise();
      if (wkSheet.open && openWorkoutId) renderWorkout();
    } catch (err) {
      page.replaceChildren(el('p', { class: 'error', text: err.message }));
    }
  }

  // ---------- the page: Train (log today) and Progress (stats, goals, body weight) ----------
  const tabKey = 'gymTab';
  G.tab = (() => { try { return localStorage.getItem(tabKey) === 'progress' ? 'progress' : 'train'; } catch { return 'train'; } })();
  G.search = '';

  /** Short "best" for a list row, e.g. "60 kg", "12 reps", "1:30", "5.2 km". */
  function bestShort(kind, b) {
    if (!b) return '';
    switch (kind) {
      case 'weights': case 'dumbbell': return fmtW(b.weight_kg);
      case 'bodyweight': return b.weight_kg ? `${b.reps} +${fmtW(b.weight_kg)}` : `${b.reps} reps`;
      case 'timed': return fmtTime(b.duration_sec);
      case 'cardio': return b.distance_km != null ? `${fmtNum(b.distance_km)} km` : b.duration_sec ? fmtTime(b.duration_sec) : '';
      default: return '';
    }
  }
  const volumeOf = (ex) => ex.sets.reduce((t, x) => t + (x.weight_kg && x.reps && (ex.kind === 'weights' || ex.kind === 'dumbbell')
    ? x.weight_kg * x.reps * (ex.kind === 'dumbbell' && !x.side ? 2 : 1) : 0), 0);

  function render() {
    const d = G.data;
    const isToday = d.date === d.today;
    setHeader(isToday ? formatDate(d.date) : `${formatDate(d.date)} · not today`, 'Gym');
    const helpers = { fmtW, fmtNum, toUnit, fromUnit, unit, show };

    const seg = el('div', { class: 'seg seg-2 gym-seg', role: 'tablist', 'aria-label': 'Gym view' },
      [['train', 'Train'], ['progress', 'Progress']].map(([k, label]) => el('button', {
        type: 'button', role: 'tab', 'aria-selected': String(G.tab === k), 'aria-checked': String(G.tab === k),
        onclick: () => { G.tab = k; try { localStorage.setItem(tabKey, k); } catch { /* fine */ } render(); window.scrollTo(0, 0); },
      }, label)));

    const parts = [seg];
    if (G.tab === 'progress') {
      parts.push(widgets(d, helpers));
      if (window.GymExtras) parts.push(...window.GymExtras.sections(G, helpers));
    } else {
      parts.push(dateBar(d, isToday), sessionCard(d, isToday), ...workoutSection(d), ...exerciseSection(d));
    }
    page.replaceChildren(...parts.filter(Boolean));
  }

  function dateBar(d, isToday) {
    return el('div', { class: 'gym-datebar' },
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Previous day', onclick: () => { G.date = addDays(d.date, -1); show(); } }, '‹'),
      el('span', { class: 'gym-date', text: isToday ? 'Today' : formatDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' }) }),
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Next day', disabled: isToday, onclick: () => { G.date = addDays(d.date, 1); show(); } }, '›'),
      isToday ? null : el('button', { type: 'button', class: 'link-btn', onclick: () => { G.date = null; show(); } }, 'Today'),
      // Rest timer, one tap away while you train
      el('button', { type: 'button', class: 'rest-pill', onclick: () => RestTimer.open(), 'aria-label': 'Open the rest timer' },
        ic('timer'), el('span', { text: `Rest ${fmtTime(Number(state.settings.rest_seconds) || 90)}` })));
  }

  /** What you've done on this day: totals, then each exercise (tap to add sets or fix one). */
  function sessionCard(d, isToday) {
    const done = d.exercises.filter((e) => e.sets.length);
    const sets = done.reduce((t, e) => t + e.sets.length, 0);
    const vol = Math.round(toUnit(done.reduce((t, e) => t + volumeOf(e), 0)));
    const title = isToday ? "Today's session" : 'Session';
    if (!done.length) {
      return el('div', { class: 'session-card empty-session' },
        el('div', { class: 'session-top' }, el('strong', { text: title })),
        el('p', { class: 'hint', text: d.workouts.length
          ? 'Nothing logged yet. Start one of your workouts below, or tap any exercise.'
          : 'Nothing logged yet. Tap an exercise below to log your sets.' }));
    }
    return el('div', { class: 'session-card' },
      el('div', { class: 'session-top' }, el('strong', { text: title })),
      el('div', { class: 'session-stats' },
        stat(done.length, done.length === 1 ? 'exercise' : 'exercises'),
        stat(sets, sets === 1 ? 'set' : 'sets'),
        vol ? stat(vol.toLocaleString('en-GB'), `${unit()} lifted`) : null),
      el('ul', { class: 'session-list' }, done.map((e) => el('li', {},
        el('button', { type: 'button', class: 'session-row', onclick: () => openExercise(e.id) },
          el('span', { class: 'row-ico ok', 'aria-hidden': 'true' }, ic(KINDS[e.kind].icon)),
          el('span', { class: 'row-text' },
            el('strong', { text: e.name }),
            el('small', { text: `${e.sets.length} set${e.sets.length > 1 ? 's' : ''} · ${summarise(e.kind, e.sets)}` })),
          el('span', { class: 'chev', 'aria-hidden': 'true' }))))));
  }
  const stat = (n, label) => el('span', { class: 'stat' }, el('b', { text: String(n) }), el('small', { text: label }));

  /** Your workouts (e.g. Leg day): tap to start; ⋯ to start, edit or delete. */
  function workoutSection(d) {
    const head = el('h3', { class: 'group-head with-action' }, el('span', { text: 'Workouts' }),
      el('button', { type: 'button', class: 'link-btn head-action', onclick: () => openBuilder() }, '＋ New'));
    if (!d.workouts.length) {
      return [head, el('button', { type: 'button', class: 'goal-empty', onclick: () => openBuilder() },
        el('strong', { text: 'Build your first workout' }),
        el('span', { text: 'Group exercises into a day like "Leg day". At the gym, tap it and just fill in the numbers.' }))];
    }
    const rows = d.workouts.map((w) => {
      const exs = w.exercise_ids.map((x) => d.exercises.find((e) => e.id === x)).filter(Boolean);
      const doneN = exs.filter((e) => e.sets.length).length;
      const sub = doneN
        ? (doneN === exs.length ? `All ${exs.length} done` : `${doneN} of ${exs.length} done · tap to carry on`)
        : `${exs.length} exercise${exs.length === 1 ? '' : 's'}${exs.length ? ` · ${exs.map((e) => e.name).join(', ')}` : ''}`;
      return el('li', { class: 'wk-row' + (doneN && doneN === exs.length ? ' done' : '') },
        el('button', { type: 'button', class: 'wk-row-main', onclick: () => openWorkout(w.id) },
          ring(doneN, exs.length, w.emoji),
          el('span', { class: 'row-text' }, el('strong', { text: w.name }), el('small', { text: sub })),
          el('span', { class: 'wk-go', text: doneN && doneN < exs.length ? 'Continue' : doneN ? 'View' : 'Start' })),
        el('button', { type: 'button', class: 'more-btn', 'aria-label': `More for ${w.name}`, onclick: () => workoutMenu(w) },
          el('span', { 'aria-hidden': 'true', text: '•••' })));
    });
    return [head, el('ul', { class: 'gym-list' }, rows)];
  }

  function workoutMenu(w) {
    actionSheet(w.name, [
      { label: 'Start workout', run: () => openWorkout(w.id) },
      { label: 'Edit workout', run: () => openBuilder(w) },
      { label: 'Delete workout', danger: true, run: () => deleteWorkout(w) },
    ]);
  }
  async function deleteWorkout(w) {
    if (!window.confirm(`Delete the "${w.name}" workout? Your exercises and logged sets stay.`)) return false;
    try { await send('DELETE', `/api/gym/workouts/${w.id}`); toast('Workout deleted'); await show(); return true; } catch (e) { toast(e.message); return false; }
  }

  /** Every exercise as a list: last time and personal best at a glance. */
  function exerciseSection(d) {
    const head = el('h3', { class: 'group-head with-action' }, el('span', { text: 'Exercises' }),
      el('button', { type: 'button', class: 'link-btn head-action', onclick: openAddExercise }, '＋ Add'));
    if (!d.exercises.length) {
      return [head, el('button', { type: 'button', class: 'goal-empty', onclick: openAddExercise },
        el('strong', { text: 'Add your first exercise' }),
        el('span', { text: 'e.g. "Incline bench press". Choose its type so it asks for the right numbers.' }))];
    }
    const rows = d.exercises.map((e) => {
      const sub = e.sets.length ? `✓ ${e.sets.length} set${e.sets.length > 1 ? 's' : ''} ${d.date === d.today ? 'today' : 'this day'}`
        : e.last ? `${shortDate(e.last.date)} · ${summarise(e.kind, e.last.sets)}` : 'Not done yet';
      const best = bestShort(e.kind, e.best);
      return el('li', { 'data-name': e.name.toLowerCase() },
        el('button', { type: 'button', class: 'ex-row' + (e.sets.length ? ' done' : ''), onclick: () => openExercise(e.id) },
          el('span', { class: 'row-ico', 'aria-hidden': 'true' }, ic(KINDS[e.kind].icon)),
          el('span', { class: 'row-text' }, el('strong', { text: e.name }), el('small', { text: sub })),
          best ? el('span', { class: 'pb-chip' }, ic('trophy', 'inline'), best) : null));
    });
    const list = el('ul', { class: 'gym-list ex-list' }, rows);
    const filter = () => {
      const q = G.search.trim().toLowerCase();
      let shown = 0;
      for (const li of list.children) { const on = !q || li.dataset.name.includes(q); li.hidden = !on; if (on) shown += 1; }
      none.hidden = shown > 0;
    };
    const none = el('p', { class: 'nothing', text: 'No exercise with that name.', hidden: true });
    const search = d.exercises.length > 5 ? el('input', {
      type: 'search', class: 'gym-search', placeholder: 'Search exercises', 'aria-label': 'Search exercises', autocomplete: 'off',
      oninput: (ev) => { G.search = ev.target.value; filter(); },
    }) : null;
    if (search) search.value = G.search;
    setTimeout(filter);
    return [head, search, list, none];
  }

  /** A small iOS-style menu sliding up from the bottom. */
  const menuSheet = (() => {
    const dlg = el('dialog', { id: 'gym-menu', class: 'gym-sheet action-sheet' });
    document.body.append(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    return dlg;
  })();
  function actionSheet(title, actions) {
    menuSheet.replaceChildren(
      el('p', { class: 'action-title', text: title }),
      el('div', { class: 'action-list' }, actions.map((a) => el('button', {
        type: 'button', class: a.danger ? 'danger' : '', onclick: () => { menuSheet.close(); a.run(); },
      }, a.label))),
      el('button', { type: 'button', class: 'action-cancel', onclick: () => menuSheet.close() }, 'Cancel'));
    menuSheet.showModal();
  }

  // ---------- widgets at the top of the Gym page ----------
  const NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  }
  /** A progress ring (done of total) with an emoji or number in the middle. */
  function ring(done, total, inner) {
    const r = 19;
    const c = 2 * Math.PI * r;
    const svg = svgEl('svg', { viewBox: '0 0 48 48', class: 'ring', 'aria-hidden': 'true' });
    svg.append(svgEl('circle', { cx: 24, cy: 24, r, class: 'ring-track' }));
    const arc = svgEl('circle', { cx: 24, cy: 24, r, class: 'ring-arc', 'stroke-dasharray': `${total ? (done / total) * c : 0} ${c}`, transform: 'rotate(-90 24 24)' });
    svg.append(arc);
    // the workout's icon sits in the middle of the ring
    return el('span', { class: 'ring-wrap', 'aria-hidden': 'true' }, svg, window.Icons.forEmoji(inner, 'ring-ico'));
  }

  function widgets(d, h) {
    const s = d.summary;
    const lw = d.weights[0];
    const daysAgo = lw ? Math.round((new Date(d.today + 'T00:00:00Z') - new Date(lw.date + 'T00:00:00Z')) / 86400000) : null;
    const weighed = !lw ? 'Tap to log' : daysAgo === 0 ? 'Weighed today' : daysAgo === 1 ? 'Weighed yesterday' : `Weighed ${daysAgo} days ago`;
    const vol = Math.round(toUnit(s.volume_7d_kg));

    // Training days: 5 weeks of dots, Monday to Sunday
    const trained = new Set(s.trained);
    const mon = (() => { const x = new Date(d.today + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7) - 28); return x; })();
    const dots = [];
    for (let i = 0; i < 35; i++) {
      const x = new Date(mon); x.setUTCDate(mon.getUTCDate() + i);
      const iso = x.toISOString().slice(0, 10);
      dots.push(el('span', { class: 'adot' + (trained.has(iso) ? ' on' : '') + (iso === d.today ? ' today' : '') + (iso > d.today ? ' future' : '') }));
    }
    const thisWeek = s.trained.filter((x) => x >= addDays(d.today, -((new Date(d.today + 'T00:00:00Z').getUTCDay() + 6) % 7))).length;

    return el('div', { class: 'widgets' },
      el('button', { type: 'button', class: 'widget', onclick: () => window.GymExtras.openWeight(G, h) },
        el('span', { class: 'w-label', text: 'Body weight' }),
        el('span', { class: 'w-big' }, lw ? fmtNum(toUnit(lw.weight_kg)) : '–', el('small', { text: ` ${unit()}` })),
        el('span', { class: 'w-sub', text: weighed })),
      el('div', { class: 'widget' },
        el('span', { class: 'w-label', text: 'Volume lifted' }),
        el('span', { class: 'w-big' }, vol.toLocaleString('en-GB'), el('small', { text: ` ${unit()}` })),
        el('span', { class: 'w-sub', text: `Last 7 days · ${s.days_7d} session${s.days_7d === 1 ? '' : 's'}` })),
      el('div', { class: 'widget wide activity' },
        el('div', { class: 'act-head' },
          el('span', { class: 'w-label', text: 'Training days' }),
          el('span', { class: 'w-sub', text: `${thisWeek} this week · ${s.trained.length} in 5 weeks` })),
        el('div', { class: 'adots', role: 'img', 'aria-label': `${s.trained.length} training days in the last 5 weeks` },
          ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x) => el('span', { class: 'adow', text: x })), dots)));
  }

  // ---------- sheets (bottom pop-ups) ----------
  function makeSheet(id) {
    const d = el('dialog', { id, class: 'gym-sheet' });
    document.body.append(d);
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    return d;
  }
  const exSheet = makeSheet('gym-ex-sheet');
  const addSheet = makeSheet('gym-add-sheet');

  // ----- add an exercise -----
  function openAddExercise() {
    let kind = 'weights';
    let separate = false;
    const name = el('input', { type: 'text', id: 'gym-new-name', maxlength: '80', placeholder: 'e.g. Incline bench press', autocomplete: 'off' });
    const err = el('div', { class: 'error', role: 'alert' });
    const kindGrid = el('div', { class: 'gym-kinds', role: 'radiogroup', 'aria-label': 'Type of exercise' });
    const armsRow = el('div', { class: 'switch-row', hidden: true },
      el('span', { text: 'Log each arm separately' }),
      el('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': 'false', 'aria-label': 'Log each arm separately',
        onclick: (e) => { separate = !separate; e.currentTarget.setAttribute('aria-checked', String(separate)); } }));
    function drawKinds() {
      kindGrid.replaceChildren(...Object.entries(KINDS).map(([k, v]) => el('button', {
        type: 'button', role: 'radio', 'aria-checked': String(k === kind), onclick: () => { kind = k; drawKinds(); },
      }, el('span', { class: 'k-icon', 'aria-hidden': 'true' }, ic(v.icon)),
      el('span', { class: 'k-text' }, el('strong', { text: v.label }), el('small', { text: v.hint })))));
      armsRow.hidden = kind !== 'dumbbell';
    }
    drawKinds();
    async function save(e) {
      e.preventDefault();
      try {
        const r = await send('POST', '/api/gym/exercises', { name: name.value, kind, separate_arms: separate });
        addSheet.close();
        toast(`${r.exercise.name} added`);
        await show();
        openExercise(r.exercise.id);
      } catch (ex) { err.textContent = ex.message; }
    }
    addSheet.replaceChildren(el('form', { onsubmit: save },
      el('div', { class: 'sheet-head' },
        el('button', { type: 'button', class: 'link-btn', onclick: () => addSheet.close() }, 'Cancel'),
        el('div', { class: 'sheet-title' }, el('strong', { text: 'New exercise' })),
        el('button', { type: 'submit', class: 'link-btn strong' }, 'Add')),
      el('label', { class: 'small-label', for: 'gym-new-name', text: 'Name' }), name,
      el('p', { class: 'small-label', text: 'Type' }), kindGrid, armsRow, err));
    addSheet.showModal();
    setTimeout(() => name.focus(), 50);
  }

  // ----- log an exercise -----
  let openExerciseId = null;
  function openExercise(id) {
    openExerciseId = id;
    renderExercise(true);
    if (!exSheet.open) exSheet.showModal();
  }

  function numInput(id, label, opts = {}) {
    const input = el('input', {
      type: 'text', inputmode: opts.int ? 'numeric' : 'decimal', id, autocomplete: 'off',
      placeholder: opts.placeholder || '', 'aria-label': label,
    });
    if (opts.value != null && opts.value !== '') input.value = String(opts.value);
    return { input, wrap: el('label', { class: 'num-field', for: id }, el('span', { text: label }), input) };
  }
  const val = (f) => (f.input.value.trim() === '' ? null : Number(f.input.value.replace(',', '.')));

  function stepper(start = 1) {
    let n = start;
    const out = el('span', { class: 'step-val', text: String(n) });
    const set = (v) => { n = Math.max(1, Math.min(20, v)); out.textContent = String(n); };
    return {
      get value() { return n; },
      wrap: el('div', { class: 'num-field stepper' }, el('span', { text: 'Sets' }),
        el('div', { class: 'step-row' },
          el('button', { type: 'button', 'aria-label': 'One fewer set', onclick: () => set(n - 1) }, '−'),
          out,
          el('button', { type: 'button', 'aria-label': 'One more set', onclick: () => set(n + 1) }, '+'))),
    };
  }

  /** The "log some sets" form for one exercise, prefilled from what you did most recently.
   *  Used on its own sheet and, once per exercise, in a workout. */
  function entryForm(ex, prefix) {
    const last = ex.last;
    const lastSet = last ? last.sets[last.sets.length - 1] : null;
    const prev = ex.sets.length ? ex.sets[ex.sets.length - 1] : lastSet;
    const err = el('div', { class: 'error', role: 'alert' });
    const id = (n) => `${prefix}-${n}`;
    const fields = {};
    const rows = [];
    const u = unit();
    const pre = (v, conv) => (prev && v != null ? fmtNum(conv ? toUnit(v) : v) : '');
    let sets = null;
    switch (ex.kind) {
      case 'weights':
        fields.weight = numInput(id('w'), `Weight (${u})`, { value: pre(prev && prev.weight_kg, true) });
        fields.reps = numInput(id('r'), 'Reps', { int: true, value: pre(prev && prev.reps) });
        sets = stepper(1);
        rows.push(el('div', { class: 'num-row' }, fields.weight.wrap, fields.reps.wrap, sets.wrap));
        break;
      case 'dumbbell':
        fields.weight = numInput(id('w'), `Per dumbbell (${u})`, { value: pre(prev && prev.weight_kg, true) });
        if (ex.separate_arms) {
          fields.left = numInput(id('l'), 'Left reps', { int: true, value: pre(prev && prev.reps) });
          fields.right = numInput(id('rr'), 'Right reps', { int: true, value: pre(prev && prev.reps) });
          sets = stepper(1);
          rows.push(el('div', { class: 'num-row' }, fields.weight.wrap, sets.wrap),
            el('div', { class: 'num-row' }, fields.left.wrap, fields.right.wrap));
        } else {
          fields.reps = numInput(id('r'), 'Reps', { int: true, value: pre(prev && prev.reps) });
          sets = stepper(1);
          rows.push(el('div', { class: 'num-row' }, fields.weight.wrap, fields.reps.wrap, sets.wrap));
        }
        break;
      case 'bodyweight':
        fields.reps = numInput(id('r'), 'Reps', { int: true, value: pre(prev && prev.reps) });
        fields.weight = numInput(id('w'), `Added (${u})`, { placeholder: 'optional', value: prev && prev.weight_kg ? fmtNum(toUnit(prev.weight_kg)) : '' });
        sets = stepper(1);
        rows.push(el('div', { class: 'num-row' }, fields.reps.wrap, fields.weight.wrap, sets.wrap));
        break;
      case 'timed':
        fields.secs = numInput(id('s'), 'Seconds', { int: true, value: pre(prev && prev.duration_sec) });
        sets = stepper(1);
        rows.push(el('div', { class: 'num-row' }, fields.secs.wrap, sets.wrap));
        break;
      case 'cardio':
        fields.mins = numInput(id('m'), 'Minutes', { value: prev && prev.duration_sec ? fmtNum(prev.duration_sec / 60) : '' });
        fields.dist = numInput(id('d'), 'Distance (km)', { value: pre(prev && prev.distance_km) });
        fields.speed = numInput(id('sp'), 'Speed (km/h)', { placeholder: 'optional', value: pre(prev && prev.speed) });
        fields.incline = numInput(id('in'), 'Incline (%)', { placeholder: 'optional', value: pre(prev && prev.incline) });
        fields.cal = numInput(id('c'), 'Calories', { int: true, placeholder: 'optional' });
        rows.push(el('div', { class: 'num-row' }, fields.mins.wrap, fields.dist.wrap),
          el('div', { class: 'num-row' }, fields.speed.wrap, fields.incline.wrap, fields.cal.wrap));
        break;
      default: break;
    }

    /** Build the sets to send from the form. */
    function collect() {
      const n = sets ? sets.value : 1;
      const w = fields.weight ? val(fields.weight) : null;
      const kg = w == null ? null : round1(fromUnit(w) * 1000) / 1000;
      const out = [];
      for (let i = 0; i < n; i++) {
        switch (ex.kind) {
          case 'weights': out.push({ weight_kg: kg, reps: val(fields.reps) }); break;
          case 'dumbbell':
            if (ex.separate_arms) {
              out.push({ weight_kg: kg, reps: val(fields.left), side: 'left' }, { weight_kg: kg, reps: val(fields.right), side: 'right' });
            } else out.push({ weight_kg: kg, reps: val(fields.reps) });
            break;
          case 'bodyweight': out.push({ weight_kg: kg, reps: val(fields.reps) }); break;
          case 'timed': out.push({ duration_sec: val(fields.secs) }); break;
          case 'cardio': {
            const m = val(fields.mins);
            out.push({
              duration_sec: m == null ? null : Math.round(m * 60), distance_km: val(fields.dist),
              speed: val(fields.speed), incline: val(fields.incline), calories: val(fields.cal),
            });
            break;
          }
          default: break;
        }
      }
      return out;
    }

    const addBtn = el('button', { type: 'submit', class: 'primary' }, sets ? 'Add' : 'Add');
    async function submit(e) {
      e.preventDefault();
      err.textContent = '';
      for (const f of Object.values(fields)) {
        if (f.input.value.trim() !== '' && Number.isNaN(Number(f.input.value.replace(',', '.')))) {
          err.textContent = 'Please use numbers only.';
          f.input.focus();
          return;
        }
      }
      addBtn.disabled = true;
      try {
        const r = await send('POST', `/api/gym/exercises/${ex.id}/sets`, { date: G.data.date, sets: collect() });
        if (r.new_pb) toast('New personal best!'); else toast(`Logged ${r.sets.length} set${r.sets.length > 1 ? 's' : ''}`);
        await show();
      } catch (ex2) {
        err.textContent = ex2.message;
      } finally {
        addBtn.disabled = false;
      }
    }

    return el('form', { class: 'gym-entry', onsubmit: submit, autocomplete: 'off' }, rows, err,
      el('div', { class: 'gym-entry-actions' },
        el('button', { type: 'button', class: 'rest-mini', onclick: () => RestTimer.open() }, ic('timer', 'inline'), 'Rest'),
        addBtn));
  }

  function renderExercise(fresh) {
    const ex = G.data && G.data.exercises.find((e) => e.id === openExerciseId);
    if (!ex) { exSheet.close(); return; }
    const isToday = G.data.date === G.data.today;
    const last = ex.last;

    // --- info: last time and best ---
    const info = [];
    if (last) info.push(el('p', { class: 'gym-last' }, el('strong', { text: `Last time (${shortDate(last.date)}): ` }), summarise(ex.kind, last.sets)));
    if (ex.best) info.push(el('p', { class: 'gym-best' }, ic('trophy', 'inline'), 'Best: ', describeSet(ex.kind, ex.best), el('span', { class: 'muted', text: ` (${shortDate(ex.best.date)})` })));
    if (!info.length) info.push(el('p', { class: 'hint', text: 'First time! Log your sets below.' }));

    // --- today's sets ---
    const setRows = ex.sets.map((s) => el('li', { class: 'set-row' },
      el('span', { class: 'set-no', text: String(s.set_no) }),
      el('span', { class: 'set-text', text: describeSet(ex.kind, s) }),
      el('button', { type: 'button', class: 'icon-btn remove', 'aria-label': `Delete set ${s.set_no}`, onclick: async () => {
        try { await send('DELETE', `/api/gym/sets/${s.id}`); await show(); } catch (e) { toast(e.message); }
      } }, '✕')));

    async function clearDay() {
      if (!window.confirm(`Delete all ${ex.sets.length} set${ex.sets.length > 1 ? 's' : ''} of ${ex.name} from ${isToday ? 'today' : shortDate(G.data.date)}?`)) return;
      try {
        for (const x of ex.sets) await send('DELETE', `/api/gym/sets/${x.id}`);
        toast('Sets deleted');
        await show();
      } catch (e2) { toast(e2.message); await show(); }
    }

    exSheet.replaceChildren(
      el('div', { class: 'sheet-head' },
        el('button', { type: 'button', class: 'link-btn', onclick: () => exSheet.close() }, 'Close'),
        el('div', { class: 'sheet-title' }, el('strong', {}, ic(KINDS[ex.kind].icon, 'inline'), ex.name),
          el('span', { text: isToday ? KINDS[ex.kind].label : shortDate(G.data.date) })),
        el('button', { type: 'button', class: 'link-btn', onclick: () => openEditExercise(ex) }, 'Edit')),
      el('div', { class: 'gym-info' }, info),
      el('h3', { class: 'group-head with-action' }, el('span', { text: isToday ? 'Today' : shortDate(G.data.date) }),
        setRows.length ? el('button', { type: 'button', class: 'link-btn head-action danger-link', onclick: clearDay }, 'Clear') : null),
      setRows.length ? el('ul', { class: 'set-list' }, setRows) : el('p', { class: 'nothing', text: 'No sets yet.' }),
      entryForm(ex, 'gx'));
    if (fresh) {
      const first = exSheet.querySelector('.gym-entry input');
      if (first && !first.value) setTimeout(() => first.focus(), 60);
    }
  }
  exSheet.addEventListener('close', () => { openExerciseId = null; });

  // ----- edit an exercise: rename, one arm at a time, or delete -----
  const editSheet = makeSheet('gym-edit-sheet');
  function openEditExercise(ex) {
    let separate = !!ex.separate_arms;
    const name = el('input', { type: 'text', id: 'gym-edit-name', maxlength: '80', autocomplete: 'off' });
    name.value = ex.name;
    const err = el('div', { class: 'error', role: 'alert' });
    async function save(e) {
      e.preventDefault();
      try {
        await send('PATCH', `/api/gym/exercises/${ex.id}`, { name: name.value, ...(ex.kind === 'dumbbell' ? { separate_arms: separate } : {}) });
        editSheet.close();
        toast('Saved');
        await show();
      } catch (e2) { err.textContent = e2.message; }
    }
    async function remove() {
      if (!window.confirm(`Delete "${ex.name}" and all its logged sets? This can't be undone.`)) return;
      try {
        await send('DELETE', `/api/gym/exercises/${ex.id}`);
        editSheet.close(); exSheet.close();
        toast('Exercise deleted');
        await show();
      } catch (e2) { err.textContent = e2.message; }
    }
    editSheet.replaceChildren(el('form', { onsubmit: save, autocomplete: 'off' },
      el('div', { class: 'sheet-head' },
        el('button', { type: 'button', class: 'link-btn', onclick: () => editSheet.close() }, 'Cancel'),
        el('div', { class: 'sheet-title' }, el('strong', { text: 'Edit exercise' }), el('span', { text: KINDS[ex.kind].label })),
        el('button', { type: 'submit', class: 'link-btn strong' }, 'Save')),
      el('label', { class: 'small-label', for: 'gym-edit-name', text: 'Name' }), name,
      ex.kind === 'dumbbell' ? el('div', { class: 'switch-row' },
        el('span', { text: 'Log each arm separately' }),
        el('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': String(separate), 'aria-label': 'Log each arm separately',
          onclick: (e) => { separate = !separate; e.currentTarget.setAttribute('aria-checked', String(separate)); } })) : null,
      err,
      el('button', { type: 'button', class: 'block danger', onclick: remove }, 'Delete exercise')));
    editSheet.showModal();
  }

  // ---------- workouts ----------
  const wkSheet = makeSheet('gym-workout-sheet');
  const wbSheet = makeSheet('gym-builder-sheet');
  let openWorkoutId = null;
  const EMOJIS = ['🏋️', '🦵', '💪', '🫁', '🔥', '🏃', '🧘', '⚡', '🍑', '🤸', '🚴', '🏊'];

  function openWorkout(id) {
    openWorkoutId = id;
    renderWorkout();
    if (!wkSheet.open) wkSheet.showModal();
  }
  wkSheet.addEventListener('close', () => { openWorkoutId = null; });

  /** Every exercise in the workout, each with its last time and a ready-filled log form. */
  function renderWorkout() {
    const w = G.data.workouts.find((x) => x.id === openWorkoutId);
    if (!w) { wkSheet.close(); return; }
    const scroll = wkSheet.scrollTop;
    const isToday = G.data.date === G.data.today;
    const exs = w.exercise_ids.map((x) => G.data.exercises.find((e) => e.id === x)).filter(Boolean);
    const doneN = exs.filter((e) => e.sets.length).length;
    const cards = exs.map((ex, i) => el('section', { class: 'wk-card' + (ex.sets.length ? ' done' : '') },
      el('div', { class: 'wk-head' },
        el('span', { class: 'wk-num', text: ex.sets.length ? '✓' : String(i + 1) }),
        el('div', { class: 'wk-title' },
          el('strong', {}, ic(KINDS[ex.kind].icon, 'inline'), ex.name),
          el('span', { class: 'item-meta', text: ex.sets.length ? `Done: ${summarise(ex.kind, ex.sets)}`
            : ex.last ? `Last time (${shortDate(ex.last.date)}): ${summarise(ex.kind, ex.last.sets)}` : 'First time' }))),
      entryForm(ex, `wk${ex.id}`)));
    wkSheet.replaceChildren(
      el('div', { class: 'sheet-head' },
        el('button', { type: 'button', class: 'link-btn', onclick: () => wkSheet.close() }, 'Close'),
        el('div', { class: 'sheet-title' }, el('strong', {}, window.Icons.forEmoji(w.emoji, 'inline'), w.name),
          el('span', { text: `${doneN} of ${exs.length} done${isToday ? '' : ` · ${shortDate(G.data.date)}`}` })),
        el('button', { type: 'button', class: 'link-btn', onclick: () => actionSheet(w.name, [
          { label: 'Edit workout', run: () => { wkSheet.close(); openBuilder(w); } },
          { label: 'Delete workout', danger: true, run: async () => { if (await deleteWorkout(w)) wkSheet.close(); } },
        ]), 'aria-label': 'Edit or delete this workout' }, el('span', { class: 'more-dots', 'aria-hidden': 'true', text: '•••' }))),
      el('button', { type: 'button', class: 'rest-launch', onclick: () => RestTimer.open() }, ic('timer', 'inline'), 'Rest timer'),
      el('p', { class: 'hint', text: 'Each exercise is filled in from last time. Change the numbers if you need to, then tap Add.' }),
      ...cards);
    wkSheet.scrollTop = scroll;
  }

  /** Build or edit a workout: name, emoji and which exercises (in the order you tap them). */
  function openBuilder(workout) {
    const editing = !!workout;
    let emoji = editing ? workout.emoji : '🏋️';
    let chosen = editing ? [...workout.exercise_ids] : [];
    const name = el('input', { type: 'text', id: 'wb-name', maxlength: '80', autocomplete: 'off', placeholder: 'e.g. Leg day' });
    if (editing) name.value = workout.name;
    const err = el('div', { class: 'error', role: 'alert' });
    const emojiRow = el('div', { class: 'wb-emojis', role: 'radiogroup', 'aria-label': 'Icon' });
    const exList = el('div', { class: 'wb-list' });
    function draw() {
      emojiRow.replaceChildren(...EMOJIS.map((e) => el('button', {
        type: 'button', role: 'radio', 'aria-checked': String(e === emoji), 'aria-label': e,
        onclick: () => { emoji = e; draw(); },
      }, window.Icons.forEmoji(e))));
      exList.replaceChildren(...(G.data.exercises.length ? G.data.exercises.map((ex) => {
        const n = chosen.indexOf(ex.id);
        return el('button', {
          type: 'button', class: 'wb-ex', 'aria-pressed': String(n >= 0),
          onclick: () => { chosen = n >= 0 ? chosen.filter((x) => x !== ex.id) : [...chosen, ex.id]; draw(); },
        }, el('span', { class: 'wb-order', text: n >= 0 ? String(n + 1) : '' }),
        el('span', { class: 'wb-ex-name' }, ic(KINDS[ex.kind].icon, 'inline'), ex.name));
      }) : [el('p', { class: 'hint', text: 'You have no exercises yet.' }),
        el('button', { type: 'button', class: 'block', onclick: () => { wbSheet.close(); openAddExercise(); } }, '＋ Add an exercise first')]));
    }
    draw();
    async function save(e) {
      e.preventDefault();
      const body = { name: name.value, emoji, exercise_ids: chosen };
      try {
        const r = editing ? await send('PATCH', `/api/gym/workouts/${workout.id}`, body) : await send('POST', '/api/gym/workouts', body);
        wbSheet.close();
        toast(`${r.workout.name} saved`);
        await show();
      } catch (ex2) { err.textContent = ex2.message; }
    }
    async function remove() {
      if (await deleteWorkout(workout)) wbSheet.close();
    }
    wbSheet.replaceChildren(el('form', { onsubmit: save, autocomplete: 'off' },
      el('div', { class: 'sheet-head' },
        el('button', { type: 'button', class: 'link-btn', onclick: () => wbSheet.close() }, 'Cancel'),
        el('div', { class: 'sheet-title' }, el('strong', { text: editing ? 'Edit workout' : 'New workout' })),
        el('button', { type: 'submit', class: 'link-btn strong' }, 'Save')),
      el('label', { class: 'small-label', for: 'wb-name', text: 'Name' }), name,
      el('p', { class: 'small-label', text: 'Icon' }), emojiRow,
      el('p', { class: 'small-label', text: 'Exercises (tap in the order you do them)' }), exList,
      err,
      editing ? el('button', { type: 'button', class: 'block danger', onclick: remove }, 'Delete workout') : null));
    wbSheet.showModal();
    if (!editing) setTimeout(() => name.focus(), 60);
  }

  // ---------- rest timer: green GO, tap when done -> blue REST counting down ----------
  const RestTimer = (function () {
    const dlg = el('dialog', { id: 'rest-timer', class: 'rest-timer', 'aria-label': 'Rest timer' });
    document.body.append(dlg);
    let mode = 'go';
    let endAt = 0;
    let total = 90;
    let setNo = 1;
    let tick = null;
    let wakeLock = null;
    let audio = null;

    const big = el('div', { class: 'rt-big', 'aria-live': 'polite' });
    const label = el('div', { class: 'rt-label' });
    const sub = el('div', { class: 'rt-sub' });
    const bar = el('div', { class: 'rt-bar' }, el('span'));
    const minus = el('button', { type: 'button', class: 'rt-adj', 'aria-label': '15 seconds less', onclick: (e) => { e.stopPropagation(); adjust(-15); } }, '−15s');
    const plus = el('button', { type: 'button', class: 'rt-adj', 'aria-label': '15 seconds more', onclick: (e) => { e.stopPropagation(); adjust(15); } }, '+15s');
    const skip = el('button', { type: 'button', class: 'rt-adj', onclick: (e) => { e.stopPropagation(); go(); } }, 'Skip');
    const close = el('button', { type: 'button', class: 'rt-close', 'aria-label': 'Close timer', onclick: (e) => { e.stopPropagation(); dlg.close(); } }, '✕');
    const adjRow = el('div', { class: 'rt-adjust' }, minus, skip, plus);
    dlg.append(close, el('div', { class: 'rt-center' }, label, big, sub, bar, adjRow));

    function beep() {
      try {
        if (!audio) return;
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.connect(g); g.connect(audio.destination);
        o.frequency.value = 880;
        g.gain.setValueAtTime(0.25, audio.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.6);
        o.start(); o.stop(audio.currentTime + 0.6);
      } catch { /* sound is a bonus */ }
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    }

    function paint() {
      dlg.classList.toggle('go', mode === 'go');
      dlg.classList.toggle('rest', mode === 'rest');
      if (mode === 'go') {
        label.textContent = `Set ${setNo}`;
        big.textContent = 'GO';
        sub.textContent = 'Tap anywhere when you finish the set';
        bar.hidden = true;
        adjRow.hidden = true;
      } else {
        const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
        label.textContent = 'Rest';
        big.textContent = fmtTime(left);
        sub.textContent = `Next: set ${setNo}. Tap to skip ahead.`;
        bar.hidden = false;
        adjRow.hidden = false;
        bar.firstChild.style.width = `${Math.max(0, Math.min(100, ((endAt - Date.now()) / (total * 1000)) * 100))}%`;
        if (left <= 0) {
          beep();
          go();
        }
      }
    }
    function go() {
      mode = 'go';
      clearInterval(tick);
      tick = null;
      paint();
    }
    function rest() {
      mode = 'rest';
      total = Number(state.settings.rest_seconds) || 90;
      endAt = Date.now() + total * 1000;
      setNo += 1;
      clearInterval(tick);
      tick = setInterval(paint, 200);
      paint();
    }
    function adjust(sec) {
      if (mode !== 'rest') return;
      endAt = Math.max(Date.now() + 1000, endAt + sec * 1000);
      total = Math.max(total, (endAt - Date.now()) / 1000);
      paint();
    }
    dlg.addEventListener('click', () => {
      // The first tap also unlocks sound on iPhone.
      if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; } }
      if (mode === 'go') rest(); else go();
    });
    dlg.addEventListener('close', () => {
      clearInterval(tick);
      tick = null;
      if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
    });
    // Coming back to the tab: catch up straight away.
    document.addEventListener('visibilitychange', () => { if (dlg.open && mode === 'rest') paint(); });

    return {
      async open() {
        mode = 'go';
        setNo = 1;
        paint();
        dlg.showModal();
        try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch { /* keep going */ }
      },
    };
  })();

  window.App.registerPage('gym', { element: page, show, setDate: (d) => { G.date = d; } });
  window.GymUI = { fmtTime, describeSet, summarise, KINDS, RestTimer };
})();
