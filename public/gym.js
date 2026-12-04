// Gym tracker page (#gym): exercises, logging sets, personal bests, rest timer,
// body weight and goals. Weights are stored in kg; shown in kg or lb (Settings).
(function () {
  'use strict';
  const { api, send, el, formatDate, shortDate, toast, state, setHeader } = window.App;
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
    weights: { icon: '🏋️', label: 'Weights', hint: 'Barbell, machine or cable' },
    dumbbell: { icon: '💪', label: 'Dumbbells', hint: 'Weight per dumbbell' },
    bodyweight: { icon: '🤸', label: 'Bodyweight', hint: 'Pull-ups, dips, push-ups' },
    cardio: { icon: '🏃', label: 'Cardio', hint: 'Treadmill, bike, rower' },
    timed: { icon: '⏱️', label: 'Timed hold', hint: 'Plank, wall sit' },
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
    } catch (err) {
      page.replaceChildren(el('p', { class: 'error', text: err.message }));
    }
  }

  function render() {
    const d = G.data;
    const isToday = d.date === d.today;
    setHeader(isToday ? formatDate(d.date) : `${formatDate(d.date)} · not today`, 'Gym');

    const dateBar = el('div', { class: 'gym-datebar' },
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Previous day', onclick: () => { G.date = addDays(d.date, -1); show(); } }, '‹'),
      el('span', { class: 'gym-date', text: isToday ? 'Today' : formatDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' }) }),
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Next day', disabled: isToday, onclick: () => { G.date = addDays(d.date, 1); show(); } }, '›'),
      isToday ? null : el('button', { type: 'button', class: 'link-btn', onclick: () => { G.date = null; show(); } }, 'Today'));

    const timerBtn = el('button', { type: 'button', class: 'rest-launch', onclick: () => RestTimer.open() },
      el('span', { 'aria-hidden': 'true', text: '⏱️' }), ' Rest timer');

    // Today's workout so far
    const done = d.exercises.filter((e) => e.sets.length);
    const workout = done.length
      ? el('ul', { class: 'list' }, done.map((e) => el('li', { class: 'item' },
        el('span', { class: 'item-icon', 'aria-hidden': 'true', text: KINDS[e.kind].icon }),
        el('button', { type: 'button', class: 'item-body', onclick: () => openExercise(e.id) },
          el('span', { class: 'item-title', text: e.name }),
          el('span', { class: 'item-meta', text: `${e.sets.length} set${e.sets.length > 1 ? 's' : ''} · ${summarise(e.kind, e.sets)}` })))))
      : el('p', { class: 'nothing', text: 'Nothing logged yet. Tap an exercise below to log it.' });

    // Exercise buttons, plus the ＋ to add one
    const tiles = d.exercises.map((e) => el('button', { type: 'button', class: 'ex-tile' + (e.sets.length ? ' done' : ''), onclick: () => openExercise(e.id) },
      el('span', { class: 'ex-icon', 'aria-hidden': 'true', text: KINDS[e.kind].icon }),
      el('span', { class: 'ex-name', text: e.name }),
      el('span', { class: 'ex-sub', text: e.sets.length ? `✓ ${e.sets.length} set${e.sets.length > 1 ? 's' : ''}` : e.last ? `Last: ${shortDate(e.last.date)}` : 'Not done yet' })));
    tiles.push(el('button', { type: 'button', class: 'ex-tile add', onclick: openAddExercise, 'aria-label': 'Add an exercise' },
      el('span', { class: 'ex-plus', 'aria-hidden': 'true' }), el('span', { class: 'ex-name', text: 'Add exercise' })));

    const parts = [dateBar, timerBtn];
    if (window.GymExtras) parts.push(...window.GymExtras.sections(G, { fmtW, fmtNum, toUnit, fromUnit, unit, show }));
    parts.push(
      el('h3', { class: 'group-head', text: isToday ? "Today's workout" : 'Workout' }), workout,
      el('h3', { class: 'group-head', text: 'Exercises' }),
      d.exercises.length ? null : el('p', { class: 'hint', text: 'No exercises yet. Tap ＋ to add your first one, e.g. "Incline bench press".' }),
      el('div', { class: 'ex-grid' }, tiles));
    page.replaceChildren(...parts.filter(Boolean));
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
      }, el('span', { class: 'k-icon', 'aria-hidden': 'true', text: v.icon }),
      el('span', { class: 'k-text' }, el('strong', { text: v.label }), el('small', { text: v.hint })))));
      armsRow.hidden = kind !== 'dumbbell';
    }
    drawKinds();
    async function save(e) {
      e.preventDefault();
      try {
        const r = await send('POST', '/api/gym/exercises', { name: name.value, kind, separate_arms: separate });
        addSheet.close();
        toast(`${KINDS[kind].icon} ${r.exercise.name} added`);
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

  function renderExercise(fresh) {
    const ex = G.data && G.data.exercises.find((e) => e.id === openExerciseId);
    if (!ex) { exSheet.close(); return; }
    const isToday = G.data.date === G.data.today;
    const last = ex.last;
    const lastSet = last ? last.sets[last.sets.length - 1] : (ex.sets.length ? ex.sets[ex.sets.length - 1] : null);
    const prev = ex.sets.length ? ex.sets[ex.sets.length - 1] : lastSet; // prefill from what you did most recently
    const err = el('div', { class: 'error', role: 'alert' });
    const id = (n) => `gx-${n}`;

    // --- info: last time and best ---
    const info = [];
    if (last) info.push(el('p', { class: 'gym-last' }, el('strong', { text: `Last time (${shortDate(last.date)}): ` }), summarise(ex.kind, last.sets)));
    if (ex.best) info.push(el('p', { class: 'gym-best' }, '🏆 Best: ', describeSet(ex.kind, ex.best), el('span', { class: 'muted', text: ` (${shortDate(ex.best.date)})` })));
    if (!info.length) info.push(el('p', { class: 'hint', text: 'First time! Log your sets below.' }));

    // --- today's sets ---
    const setRows = ex.sets.map((s) => el('li', { class: 'set-row' },
      el('span', { class: 'set-no', text: String(s.set_no) }),
      el('span', { class: 'set-text', text: describeSet(ex.kind, s) }),
      el('button', { type: 'button', class: 'icon-btn remove', 'aria-label': `Delete set ${s.set_no}`, onclick: async () => {
        try { await send('DELETE', `/api/gym/sets/${s.id}`); await show(); } catch (e) { toast(e.message); }
      } }, '✕')));

    // --- entry form for this kind ---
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
        if (r.new_pb) toast('🏆 New personal best!'); else toast(`Logged ${r.sets.length} set${r.sets.length > 1 ? 's' : ''}`);
        await show();
      } catch (ex2) {
        err.textContent = ex2.message;
      } finally {
        addBtn.disabled = false;
      }
    }

    async function editExercise() {
      const choice = window.prompt(`Rename "${ex.name}" (or type DELETE to delete it and its history):`, ex.name);
      if (choice === null) return;
      try {
        if (choice.trim().toUpperCase() === 'DELETE') {
          if (!window.confirm(`Delete "${ex.name}" and all its logged sets?`)) return;
          await send('DELETE', `/api/gym/exercises/${ex.id}`);
          exSheet.close();
          toast('Exercise deleted');
        } else if (choice.trim() && choice.trim() !== ex.name) {
          await send('PATCH', `/api/gym/exercises/${ex.id}`, { name: choice });
          toast('Renamed');
        }
        await show();
      } catch (e2) { toast(e2.message); }
    }

    exSheet.replaceChildren(
      el('div', { class: 'sheet-head' },
        el('button', { type: 'button', class: 'link-btn', onclick: () => exSheet.close() }, 'Close'),
        el('div', { class: 'sheet-title' }, el('strong', { text: `${KINDS[ex.kind].icon} ${ex.name}` }),
          el('span', { text: isToday ? KINDS[ex.kind].label : shortDate(G.data.date) })),
        el('button', { type: 'button', class: 'link-btn', onclick: editExercise }, 'Edit')),
      el('div', { class: 'gym-info' }, info),
      el('h3', { class: 'group-head', text: isToday ? 'Today' : shortDate(G.data.date) }),
      setRows.length ? el('ul', { class: 'set-list' }, setRows) : el('p', { class: 'nothing', text: 'No sets yet.' }),
      el('form', { class: 'gym-entry', onsubmit: submit, autocomplete: 'off' }, rows, err,
        el('div', { class: 'gym-entry-actions' },
          el('button', { type: 'button', class: 'rest-mini', onclick: () => RestTimer.open() }, '⏱️ Rest'),
          addBtn)));
    if (fresh) {
      const first = exSheet.querySelector('.gym-entry input');
      if (first && !first.value) setTimeout(() => first.focus(), 60);
    }
  }
  exSheet.addEventListener('close', () => { openExerciseId = null; });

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
