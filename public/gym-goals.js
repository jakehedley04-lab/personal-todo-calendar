// Gym page extras: weekly body weight and goal progress bars (red -> light blue).
(function () {
  'use strict';
  const { send, el, shortDate, toast } = window.App;
  const ic = (name, cls) => window.Icons.svg(name, cls); // line icons (icons.js)

  // ---------- colours: red at the start, light blue when you reach the goal ----------
  // Goes the "purple way" round the colour wheel (red -> pink -> purple -> blue),
  // so the middle looks good rather than muddy.
  function goalColour(p) {
    const t = Math.max(0, Math.min(1, p));
    const hue = 363 - t * (363 - 199);      // 3deg (red) ... 199deg (light blue)
    const sat = 100 - t * 8;
    const light = 58 + t * 10;
    return `hsl(${hue % 360} ${sat}% ${light}%)`;
  }

  function makeSheet(id) {
    let d = document.getElementById(id);
    if (d) return d;
    d = el('dialog', { id, class: 'gym-sheet' });
    document.body.append(d);
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    return d;
  }
  const weightSheet = makeSheet('gym-weight-sheet');
  const goalSheet = makeSheet('gym-goal-sheet');

  function mondayOf(iso) {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  }

  // ---------- sections added to the Gym page ----------
  function sections(G, h) {
    const d = G.data;
    return [
      el('h3', { class: 'group-head' }, 'Goals ',
        el('button', { type: 'button', class: 'link-btn head-action', onclick: () => openGoal(G, h) }, '＋ Add goal')),
      goalsBlock(G, h),
      el('h3', { class: 'group-head', text: 'Body weight' }),
      weightBlock(d, G, h),
    ];
  }

  // value in the goal's own measure -> text
  function fmtGoal(g, v, h) {
    if (v === null || v === undefined) return '–';
    switch (g.metric) {
      case 'body_weight': case 'weight': return h.fmtW(v);
      case 'reps': return `${v} reps`;
      case 'distance': return `${h.fmtNum(v)} km`;
      case 'duration': return window.GymUI.fmtTime(Math.round(v));
      default: return String(v);
    }
  }

  function goalsBlock(G, h) {
    const goals = G.data.goals;
    if (!goals.length) {
      return el('button', { type: 'button', class: 'goal-empty', onclick: () => openGoal(G, h) },
        el('strong', { text: 'Set a goal' }),
        el('span', { text: 'e.g. reach 75 kg body weight, or bench 100 kg. A bar fills up as you get closer.' }));
    }
    return el('div', { class: 'gym-goals' }, goals.map((g) => {
      const pct = Math.round(g.progress * 100);
      const colour = goalColour(g.progress);
      const fill = el('span', { class: 'gbar-fill' });
      fill.style.width = `${Math.max(pct, 2)}%`;
      // Fade from red through to the current colour along the same red -> purple -> blue path.
      fill.style.background = `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((f) => goalColour(g.progress * f)).join(', ')})`;
      const name = g.kind === 'body_weight' ? 'Body weight' : g.exercise_name;
      const nameIcon = g.kind === 'body_weight' ? 'scale' : (window.GymUI.KINDS[g.exercise_kind] || {}).icon || 'barbell';
      const status = g.reached ? 'Goal reached!' : g.current_value === null ? 'Not logged yet' : `${pct}% of the way`;
      const pctEl = el('span', { class: 'gbar-pct', text: `${pct}%` });
      pctEl.style.color = colour;
      return el('button', { type: 'button', class: 'goal-row' + (g.reached ? ' reached' : ''), onclick: () => openGoal(G, h, g) },
        el('div', { class: 'gbar-top' },
          el('span', { class: 'gbar-name' }, ic(nameIcon, 'inline'), name),
          pctEl),
        el('div', { class: 'gbar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct),
          'aria-label': `${name}: ${pct}%` }, fill),
        el('div', { class: 'gbar-foot' },
          el('span', { text: `Start ${fmtGoal(g, g.start_value, h)}` }),
          el('strong', { text: `Now ${fmtGoal(g, g.current_value, h)}` }),
          el('span', { text: `Goal ${fmtGoal(g, g.target_value, h)}` })),
        el('div', { class: 'gbar-status', text: status }));
    }));
  }

  function weightBlock(d, G, h) {
    const ws = d.weights; // newest first
    const latest = ws[0];
    const thisWeek = latest && latest.date >= mondayOf(d.today);
    const logBtn = el('button', { type: 'button', class: thisWeek ? 'weigh-btn' : 'weigh-btn primary', onclick: () => openWeight(G, h) },
      thisWeek ? 'Update weight' : [ic('scale', 'inline'), "Log this week's weight"]);
    if (!latest) {
      return el('div', { class: 'weight-card' },
        el('p', { class: 'hint', text: 'Weigh yourself once a week (same day and time is best) to see your trend.' }), logBtn);
    }
    const prev = ws[1];
    const diff = prev ? latest.weight_kg - prev.weight_kg : null;
    const diffText = diff === null ? 'First entry'
      : `${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${h.fmtNum(Math.abs(h.toUnit(diff)))} ${h.unit()} since ${shortDate(prev.date)}`;

    const list = el('details', { class: 'weight-history' },
      el('summary', { text: `History (${ws.length})` }),
      el('ul', { class: 'set-list' }, ws.map((w) => el('li', { class: 'set-row' },
        el('span', { class: 'set-text', text: `${shortDate(w.date)}: ${h.fmtW(w.weight_kg)}` }),
        el('button', { type: 'button', class: 'icon-btn remove', 'aria-label': `Delete weight for ${shortDate(w.date)}`, onclick: async () => {
          if (!window.confirm(`Delete the weight for ${shortDate(w.date)}?`)) return;
          try { await send('DELETE', `/api/gym/weights/${w.date}`); await h.show(); } catch (e) { toast(e.message); }
        } }, '✕')))));

    return el('div', { class: 'weight-card' },
      el('div', { class: 'weight-top' },
        el('div', {},
          el('div', { class: 'weight-now', text: h.fmtW(latest.weight_kg) }),
          el('div', { class: 'weight-diff' + (diff < 0 ? ' down' : diff > 0 ? ' up' : ''), text: diffText }),
          el('div', { class: 'hint', text: `Last weighed ${shortDate(latest.date)}${thisWeek ? ' ✓ this week' : ''}` })),
        sparkline(ws.slice(0, 12).reverse())),
      logBtn, list);
  }

  /** Tiny line chart of recent weights (oldest to newest). */
  function sparkline(points) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 120 48');
    svg.setAttribute('class', 'sparkline');
    svg.setAttribute('aria-hidden', 'true');
    if (points.length < 2) return svg;
    const vals = points.map((p) => p.weight_kg);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const xy = vals.map((v, i) => [4 + (i * 112) / (vals.length - 1), 6 + (1 - (v - min) / span) * 36]);
    const line = document.createElementNS(NS, 'polyline');
    line.setAttribute('points', xy.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' '));
    line.setAttribute('class', 'spark-line');
    svg.append(line);
    const dot = document.createElementNS(NS, 'circle');
    const [lx, ly] = xy[xy.length - 1];
    dot.setAttribute('cx', lx); dot.setAttribute('cy', ly); dot.setAttribute('r', '3.5');
    dot.setAttribute('class', 'spark-dot');
    svg.append(dot);
    return svg;
  }

  // ---------- log body weight ----------
  function openWeight(G, h) {
    const d = G.data;
    const input = el('input', { type: 'text', inputmode: 'decimal', id: 'bw-input', autocomplete: 'off', placeholder: h.unit() });
    if (d.weights[0]) input.value = h.fmtNum(h.toUnit(d.weights[0].weight_kg));
    const dateField = window.Wheel.createDateField({ id: 'bw-date', title: 'Weighed on', getToday: () => d.today });
    dateField.value = d.today;
    const err = el('div', { class: 'error', role: 'alert' });
    async function save(e) {
      e.preventDefault();
      const v = Number(input.value.replace(',', '.'));
      if (!input.value.trim() || Number.isNaN(v)) { err.textContent = 'Please enter your weight.'; return; }
      try {
        await send('PUT', `/api/gym/weights/${dateField.value || d.today}`, { weight_kg: h.fromUnit(v) });
        weightSheet.close();
        toast('Weight saved');
        await h.show();
      } catch (ex) { err.textContent = ex.message; }
    }
    weightSheet.replaceChildren(el('form', { onsubmit: save, autocomplete: 'off' },
      el('div', { class: 'sheet-head' },
        el('button', { type: 'button', class: 'link-btn', onclick: () => weightSheet.close() }, 'Cancel'),
        el('div', { class: 'sheet-title' }, el('strong', { text: 'Body weight' })),
        el('button', { type: 'submit', class: 'link-btn strong' }, 'Save')),
      el('label', { class: 'num-field big', for: 'bw-input' }, el('span', { text: `Weight (${h.unit()})` }), input),
      el('label', { class: 'small-label', for: 'bw-date', text: 'Date' }), dateField.element, err));
    weightSheet.showModal();
    setTimeout(() => { input.focus(); input.select(); }, 60);
  }

  // ---------- add / edit a goal ----------
  function openGoal(G, h, goal) {
    const d = G.data;
    const editing = !!goal;
    let kind = goal ? goal.kind : 'body_weight';
    let exId = goal ? goal.exercise_id : (d.exercises[0] && d.exercises[0].id);
    const err = el('div', { class: 'error', role: 'alert' });

    const metricOf = () => {
      if (kind === 'body_weight') return 'body_weight';
      const ex = d.exercises.find((e) => e.id === Number(exId));
      return ex ? ex.metric : 'weight';
    };
    // what the user types, in the goal's measure
    const labelFor = (m) => ({
      body_weight: `Target weight (${h.unit()})`, weight: `Target weight (${h.unit()})`,
      reps: 'Target reps (in one set)', distance: 'Target distance (km)', duration: 'Target time (seconds)',
    })[m];
    const toInput = (m, v) => (v == null ? '' : (m === 'body_weight' || m === 'weight') ? h.fmtNum(h.toUnit(v)) : String(v));
    const fromInput = (m, s) => {
      const v = Number(String(s).replace(',', '.'));
      return (m === 'body_weight' || m === 'weight') ? h.fromUnit(v) : v;
    };

    const target = el('input', { type: 'text', inputmode: 'decimal', id: 'goal-target', autocomplete: 'off' });
    const start = el('input', { type: 'text', inputmode: 'decimal', id: 'goal-start', autocomplete: 'off', placeholder: 'Where you are now' });
    const targetLabel = el('span');
    const startLabel = el('span');
    if (goal) {
      target.value = toInput(goal.metric, goal.target_value);
      start.value = toInput(goal.metric, goal.start_value);
    }

    const typeSeg = el('div', { class: 'seg seg-2', role: 'radiogroup', 'aria-label': 'Goal type' });
    const exSelect = el('select', { id: 'goal-ex', 'aria-label': 'Exercise' },
      d.exercises.map((e) => el('option', { value: String(e.id), selected: e.id === Number(exId) }, e.name)));
    exSelect.addEventListener('change', () => { exId = exSelect.value; draw(); });
    const exWrap = el('div', {}, el('label', { class: 'small-label', for: 'goal-ex', text: 'Exercise' }), exSelect);

    function draw() {
      typeSeg.replaceChildren(
        el('button', { type: 'button', role: 'radio', 'aria-checked': String(kind === 'body_weight'), disabled: editing && kind !== 'body_weight',
          onclick: () => { kind = 'body_weight'; draw(); } }, ic('scale', 'inline'), 'Body weight'),
        el('button', { type: 'button', role: 'radio', 'aria-checked': String(kind === 'exercise'), disabled: editing && kind !== 'exercise',
          onclick: () => { kind = 'exercise'; draw(); } }, ic('barbell', 'inline'), 'Exercise'));
      exWrap.hidden = kind !== 'exercise';
      exSelect.disabled = editing;
      const m = metricOf();
      targetLabel.textContent = labelFor(m);
      startLabel.textContent = `Starting from (${m === 'body_weight' || m === 'weight' ? h.unit() : m === 'distance' ? 'km' : m === 'duration' ? 'seconds' : 'reps'})`;
      if (kind === 'exercise' && !d.exercises.length) err.textContent = 'Add an exercise first, then set a goal for it.';
      else err.textContent = '';
    }
    draw();

    async function save(e) {
      e.preventDefault();
      const m = metricOf();
      if (!target.value.trim() || Number.isNaN(Number(target.value.replace(',', '.')))) { err.textContent = 'Please enter a target number.'; return; }
      const body = { target_value: fromInput(m, target.value) };
      if (start.value.trim()) body.start_value = fromInput(m, start.value);
      try {
        if (editing) {
          await send('PATCH', `/api/gym/goals/${goal.id}`, body);
        } else {
          await send('POST', '/api/gym/goals', { ...body, kind, exercise_id: kind === 'exercise' ? Number(exId) : null });
        }
        goalSheet.close();
        toast(editing ? 'Goal updated' : 'Goal set');
        await h.show();
      } catch (ex) { err.textContent = ex.message; }
    }
    async function remove() {
      if (!window.confirm('Delete this goal?')) return;
      try { await send('DELETE', `/api/gym/goals/${goal.id}`); goalSheet.close(); toast('Goal deleted'); await h.show(); } catch (ex) { err.textContent = ex.message; }
    }

    goalSheet.replaceChildren(el('form', { onsubmit: save, autocomplete: 'off' },
      el('div', { class: 'sheet-head' },
        el('button', { type: 'button', class: 'link-btn', onclick: () => goalSheet.close() }, 'Cancel'),
        el('div', { class: 'sheet-title' }, el('strong', { text: editing ? 'Edit goal' : 'New goal' })),
        el('button', { type: 'submit', class: 'link-btn strong' }, 'Save')),
      typeSeg, exWrap,
      el('div', { class: 'num-row' },
        el('label', { class: 'num-field', for: 'goal-target' }, targetLabel, target),
        el('label', { class: 'num-field', for: 'goal-start' }, startLabel, start)),
      el('p', { class: 'hint', text: editing ? 'Change the starting point to reset where the bar begins.'
        : 'Leave "starting from" blank to start from where you are now (your latest weight or best lift).' }),
      err,
      editing ? el('button', { type: 'button', class: 'block danger', onclick: remove }, 'Delete goal') : null));
    goalSheet.showModal();
    setTimeout(() => target.focus(), 60);
  }

  window.GymExtras = { sections, goalColour, openWeight };
})();
