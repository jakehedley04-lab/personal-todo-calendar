// Sleep tracker page (#sleep): each morning log bedtime, wake time, how you felt, and your dream.
(function () {
  'use strict';
  const { api, send, el, formatDate, toast, setHeader } = window.App;
  const page = document.getElementById('page-sleep');

  const FACES = [[1, '😫', 'Awful'], [2, '😕', 'Poor'], [3, '😐', 'OK'], [4, '🙂', 'Good'], [5, '😄', 'Great']];
  const FEEL_COLOUR = { 1: 'var(--accent)', 2: 'var(--orange)', 3: 'var(--yellow)', 4: '#5ac8fa', 5: 'var(--ok)' };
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
    }, el('span', { class: 'face', text: f }), el('small', { text: label }))));
    drawFaces();

    const dream = el('textarea', { id: 'sl-dream', rows: '3', maxlength: '5000', placeholder: 'What did you dream about? Leave blank if nothing.' });
    if (e) dream.value = e.dream;
    const err = el('div', { class: 'error', role: 'alert' });

    async function save(ev) {
      ev.preventDefault();
      try {
        await send('PUT', `/api/sleep/${d.date}`, { bedtime: bed.value || null, wake_time: wake.value || null, feeling, dream: dream.value });
        toast(e ? 'Updated' : '🌙 Sleep logged');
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
      el('label', { class: 'small-label', for: 'sl-dream', text: '🌙 Dream journal' }), dream,
      err,
      el('div', { class: 'add-actions' },
        e ? el('button', { type: 'button', class: 'danger', onclick: remove }, 'Delete') : el('span'),
        el('button', { type: 'submit', class: 'primary' }, e ? 'Update' : 'Save')));

    // Last 14 nights as bars (height = hours, colour = how you felt)
    const maxMin = 11 * 60;
    const bars = el('div', { class: 'sl-bars', role: 'img', 'aria-label': 'Hours slept over the last 14 nights' },
      d.recent.map((x) => {
        const m = x.entry && x.entry.minutes;
        const bar = el('span', { class: 'sl-bar' + (m == null ? ' empty' : '') });
        bar.style.height = m == null ? '4%' : `${Math.max(6, Math.min(100, (m / maxMin) * 100))}%`;
        if (x.entry && x.entry.feeling) bar.style.background = FEEL_COLOUR[x.entry.feeling];
        return el('div', { class: 'sl-col' + (x.date === d.date ? ' sel' : ''), title: `${short(x.date)}: ${hm(m)}` },
          el('span', { class: 'sl-val', text: m == null ? '' : String(Math.round(m / 6) / 10) }),
          el('div', { class: 'sl-track' }, bar),
          el('span', { class: 'sl-day', text: formatDate(x.date, { weekday: 'narrow' }) }));
      }));
    const st = d.stats;
    const statRow = el('div', { class: 'streaks' },
      el('div', { class: 'streak on water' }, el('span', { class: 'streak-num', text: hm(st.avg_minutes) }), el('span', { class: 'streak-label', text: `average a night (${st.nights} logged this week)` })),
      el('div', { class: 'streak on' }, el('span', { class: 'streak-num', text: st.avg_feeling == null ? '–' : `${FACES[Math.round(st.avg_feeling) - 1][1]} ${st.avg_feeling}` }), el('span', { class: 'streak-label', text: 'average feeling out of 5' })));

    const dreams = d.dreams.length
      ? el('div', { class: 'note-cards' }, d.dreams.map((x) => el('button', {
        type: 'button', class: 'note-card dream', onclick: () => { Z.date = x.date; show(); window.scrollTo(0, 0); },
      }, el('span', { class: 'note-text', text: x.dream }), el('span', { class: 'note-time', text: short(x.date) }))))
      : el('p', { class: 'nothing', text: 'No dreams written down yet.' });

    page.replaceChildren(dateBar, form,
      el('h3', { class: 'group-head', text: 'This week' }), statRow,
      el('h3', { class: 'group-head', text: 'Last 14 nights (hours)' }), bars,
      el('p', { class: 'cal-legend' }, FACES.map(([v, f]) => { const s = el('span', { class: 'dot' }); s.style.background = FEEL_COLOUR[v]; return [s, ` ${f} `]; }).flat()),
      el('h3', { class: 'group-head', text: '🌙 Dream journal' }), dreams);
  }

  window.App.registerPage('sleep', { element: page, show, setDate: (dt) => { Z.date = dt; } });
  window.SleepUI = { hm, FACES, FEEL_COLOUR };
})();
