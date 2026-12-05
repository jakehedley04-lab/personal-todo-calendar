// Sleep tracker page (#sleep): each morning log bedtime, wake time, how you felt, and your dream.
(function () {
  'use strict';
  const { api, send, el, formatDate, toast, setHeader } = window.App;
  const ic = (name, cls) => window.Icons.svg(name, cls); // line icons (icons.js)
  const page = document.getElementById('page-sleep');

  const FACES = [[1, 'face1', 'Awful'], [2, 'face2', 'Poor'], [3, 'face3', 'OK'], [4, 'face4', 'Good'], [5, 'face5', 'Great']]; // [value, line icon, label]
  const FEEL_COLOUR = { 1: 'var(--red)', 2: 'var(--orange)', 3: 'var(--yellow)', 4: '#5ac8fa', 5: 'var(--ok)' };
  const hm = (min) => (min == null ? '–' : `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`);
  const short = (iso) => formatDate(iso, { weekday: 'short', day: 'numeric', month: 'short' });
  const addDays = (iso, n) => {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const Z = { data: null, date: null };

  async function show() {
    try {
      Z.data = await api(`/api/sleep${Z.date ? `?date=${Z.date}` : ''}`);
      Z.date = Z.data.date;
      render();
    } catch (err) {
      page.replaceChildren(el('p', { class: 'error', text: err.message }));
    }
  }

  function render() {
    const d = Z.data;
    const isToday = d.date === d.today;
    setHeader(isToday ? formatDate(d.date) : `${formatDate(d.date)} · not today`, 'Sleep');
    const e = d.entry;
    // Start from this night's entry, or the most recent times you used.
    const lastWith = [...d.recent].reverse().find((x) => x.entry && x.entry.bedtime);
    const bed = el('input', { type: 'time', id: 'sl-bed', value: (e && e.bedtime) || (lastWith && lastWith.entry.bedtime) || '23:00' });
    const wake = el('input', { type: 'time', id: 'sl-wake', value: (e && e.wake_time) || (lastWith && lastWith.entry.wake_time) || '07:00' });
    const total = el('div', { class: 'sl-total' });
    const updateTotal = () => {
      if (!bed.value || !wake.value) { total.textContent = ''; return; }
      let m = toMin(wake.value) - toMin(bed.value);
      if (m <= 0) m += 1440;
      total.textContent = `${hm(m)} asleep`;
    };
    bed.addEventListener('input', updateTotal);
    wake.addEventListener('input', updateTotal);
    updateTotal();

    let feeling = e ? e.feeling : null;
    const faces = el('div', { class: 'faces', role: 'radiogroup', 'aria-label': 'How did you feel waking up?' });
    const drawFaces = () => faces.replaceChildren(...FACES.map(([v, f, label]) => el('button', {
      type: 'button', role: 'radio', 'aria-checked': String(feeling === v), 'aria-label': label,
      onclick: () => { feeling = feeling === v ? null : v; drawFaces(); },
    }, el('span', { class: 'face' }, ic(f)), el('small', { text: label }))));
    drawFaces();

    const dream = el('textarea', { id: 'sl-dream', rows: '3', maxlength: '5000', placeholder: 'What did you dream about? Leave blank if nothing.' });
    if (e) dream.value = e.dream;
    const err = el('div', { class: 'error', role: 'alert' });

    async function save(ev) {
      ev.preventDefault();
      try {
        await send('PUT', `/api/sleep/${d.date}`, { bedtime: bed.value || null, wake_time: wake.value || null, feeling, dream: dream.value });
        toast(e ? 'Updated' : 'Sleep logged');
        await show();
      } catch (ex) { err.textContent = ex.message; }
    }
    async function remove() {
      if (!window.confirm('Delete this night?')) return;
      try { await send('DELETE', `/api/sleep/${d.date}`); toast('Deleted'); await show(); } catch (ex) { err.textContent = ex.message; }
    }

    const dateBar = el('div', { class: 'gym-datebar' },
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Previous night', onclick: () => { Z.date = addDays(d.date, -1); show(); } }, '‹'),
      el('span', { class: 'gym-date', text: isToday ? 'Last night' : `Night before ${short(d.date)}` }),
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Next night', disabled: isToday, onclick: () => { Z.date = addDays(d.date, 1); show(); } }, '›'),
      isToday ? null : el('button', { type: 'button', class: 'link-btn', onclick: () => { Z.date = null; show(); } }, 'Today'));

    const form = el('form', { class: 'sleep-card', onsubmit: save, autocomplete: 'off' },
      e ? el('p', { class: 'sl-saved', text: `✓ Logged${e.minutes != null ? `: ${hm(e.minutes)}` : ''}${e.feeling_label ? `, felt ${e.feeling_label.toLowerCase()}` : ''}` }) : null,
      el('div', { class: 'num-row' },
        el('label', { class: 'num-field', for: 'sl-bed' }, el('span', { text: 'Went to bed' }), bed),
        el('label', { class: 'num-field', for: 'sl-wake' }, el('span', { text: 'Woke up' }), wake)),
      total,
      el('p', { class: 'small-label', text: 'How did you feel waking up?' }), faces,
      el('label', { class: 'small-label', for: 'sl-dream', text: 'Dream journal' }), dream,
      err,
      el('div', { class: 'add-actions' },
        e ? el('button', { type: 'button', class: 'danger', onclick: remove }, 'Delete') : el('span'),
        el('button', { type: 'submit', class: 'primary' }, e ? 'Update' : 'Save')));

    // Last 14 nights as a smooth line (hours), each night's dot coloured by how you felt
    const bars = sleepChart(d.recent, d.date);
    const st = d.stats;
    const statRow = el('div', { class: 'streaks' },
      el('div', { class: 'streak on water' }, el('span', { class: 'streak-num', text: hm(st.avg_minutes) }), el('span', { class: 'streak-label', text: `average a night (${st.nights} logged this week)` })),
      el('div', { class: 'streak on' }, el('span', { class: 'streak-num' }, st.avg_feeling == null ? '–' : [ic(FACES[Math.round(st.avg_feeling) - 1][1], 'streak-ico'), String(st.avg_feeling)]), el('span', { class: 'streak-label', text: 'average feeling out of 5' })));

    const dreams = d.dreams.length
      ? el('div', { class: 'note-cards' }, d.dreams.map((x) => el('button', {
        type: 'button', class: 'note-card dream', onclick: () => { Z.date = x.date; show(); window.scrollTo(0, 0); },
      }, el('span', { class: 'note-text', text: x.dream }), el('span', { class: 'note-time', text: short(x.date) }))))
      : el('p', { class: 'nothing', text: 'No dreams written down yet.' });

    page.replaceChildren(dateBar, form,
      el('h3', { class: 'group-head', text: 'This week' }), statRow,
      el('h3', { class: 'group-head', text: 'Last 14 nights' }), bars,
      el('p', { class: 'cal-legend' }, FACES.map(([v, , label]) => { const s = el('span', { class: 'dot' }); s.style.background = FEEL_COLOUR[v]; return [s, ` ${label} `]; }).flat()),
      el('h3', { class: 'group-head', text: 'Dream journal' }), dreams);
  }

  // ---------- chart ----------
  const NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  }
  /** Smooth curve through points (Catmull-Rom turned into Bezier curves). */
  function smooth(pts) {
    if (pts.length < 2) return '';
    let dd = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      dd += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return dd;
  }
  function sleepChart(recent, selDate) {
    const W = Math.max(300, Math.min(page.clientWidth || 360, 760));
    const H = 190;
    const L = 8;
    const R = 30;
    const T = 14;
    const B = 26;
    const maxH = 10;
    const x = (i) => L + (i * (W - L - R)) / (recent.length - 1);
    const y = (min) => T + (1 - Math.min(min / 60, maxH) / maxH) * (H - T - B);
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'sl-chart', role: 'img', 'aria-label': 'Hours slept over the last 14 nights' });
    const defs = svgEl('defs', {});
    const grad = svgEl('linearGradient', { id: 'slfill', x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.append(svgEl('stop', { offset: '0%', 'stop-color': 'currentColor', 'stop-opacity': '.32' }),
      svgEl('stop', { offset: '100%', 'stop-color': 'currentColor', 'stop-opacity': '0' }));
    defs.append(grad);
    svg.append(defs);
    for (const hrs of [2, 4, 6, 8, 10]) {
      const yy = y(hrs * 60);
      svg.append(svgEl('line', { x1: L, x2: W - R, y1: yy, y2: yy, class: 'sl-grid' }));
      const t = svgEl('text', { x: W - R + 8, y: yy + 4, class: 'sl-axis' });
      t.textContent = `${hrs}h`;
      svg.append(t);
    }
    const pts = [];
    recent.forEach((n, i) => {
      if (n.entry && n.entry.minutes != null) pts.push([x(i), y(n.entry.minutes), n]);
    });
    if (pts.length >= 2) {
      const line = smooth(pts);
      svg.append(svgEl('path', { d: `${line} L${pts[pts.length - 1][0]},${H - B} L${pts[0][0]},${H - B} Z`, fill: 'url(#slfill)', class: 'sl-area' }));
      svg.append(svgEl('path', { d: line, class: 'sl-line' }));
    }
    for (const [px, py, n] of pts) {
      const c = svgEl('circle', { cx: px, cy: py, r: n.date === selDate ? 7 : 4.5, class: 'sl-pt' + (n.date === selDate ? ' sel' : '') });
      if (n.entry.feeling) c.style.fill = FEEL_COLOUR[n.entry.feeling]; // CSSOM, allowed by the page's security policy
      svg.append(c);
    }
    recent.forEach((n, i) => {
      const t = svgEl('text', { x: x(i), y: H - 6, 'text-anchor': 'middle', class: 'sl-axis' + (n.date === selDate ? ' sel' : '') });
      t.textContent = formatDate(n.date, { weekday: 'narrow' });
      svg.append(t);
    });
    const box = el('div', { class: 'sl-chart-card' });
    if (!pts.length) box.append(el('p', { class: 'nothing', text: 'Log a few nights to see your chart.' }));
    box.append(svg);
    return box;
  }

  window.App.registerPage('sleep', { element: page, show, setDate: (dt) => { Z.date = dt; } });
  window.SleepUI = { hm, FACES, FEEL_COLOUR };
})();
