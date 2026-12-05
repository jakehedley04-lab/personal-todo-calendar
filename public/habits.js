// Habit tracker page (#habits): tick daily habits, streaks, and a 5-week grid for each.
(function () {
  'use strict';
  const { api, send, el, formatDate, toast, setHeader } = window.App;
  const ic = (name, cls) => window.Icons.svg(name, cls); // line icons (icons.js)
  const page = document.getElementById('page-habits');
  const H = { data: null };
  const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  async function show() {
    try {
      H.data = await api('/api/habits');
      render();
    } catch (err) {
      page.replaceChildren(el('p', { class: 'error', text: err.message }));
    }
  }

  async function tick(h, date, done) {
    try {
      const before = h.streak;
      H.data = await send('POST', `/api/habits/${h.id}/done`, { date, done });
      render();
      const now = H.data.habits.find((x) => x.id === h.id);
      if (now && now.streak > before && now.streak > 1) toast(`${now.streak}-day streak!`);
    } catch (err) { toast(err.message); }
  }

  function render() {
    const d = H.data;
    const done = d.habits.filter((h) => h.done_today).length;
    setHeader(d.habits.length ? `${done} of ${d.habits.length} done today` : formatDate(d.today), 'Habits');

    const cards = d.habits.map((h) => {
      const grid = el('div', { class: 'hgrid', role: 'group', 'aria-label': `${h.name}: last 5 weeks` },
        DOW.map((x) => el('span', { class: 'hgrid-dow', text: x })),
        h.grid.map((c) => el('button', {
          type: 'button',
          class: 'hcell' + (c.done ? ' on' : '') + (c.future ? ' future' : '') + (c.date === d.today ? ' today' : ''),
          disabled: c.future,
          'aria-label': `${formatDate(c.date, { weekday: 'short', day: 'numeric', month: 'short' })}: ${c.done ? 'done' : 'not done'}`,
          'aria-pressed': String(c.done),
          onclick: () => tick(h, c.date, !c.done),
        })));
      return el('article', { class: 'habit-card' + (h.done_today ? ' done' : '') },
        el('div', { class: 'habit-top' },
          el('button', { type: 'button', class: 'habit-name', onclick: () => openHabit(h) },
            el('span', { class: 'habit-emoji', 'aria-hidden': 'true' }, window.Icons.forEmoji(h.emoji)),
            el('span', { class: 'habit-text' },
              el('strong', { text: h.name }),
              el('small', {}, h.streak ? [ic('flame', 'inline'), `${h.streak} day${h.streak > 1 ? 's' : ''}`] : 'No streak yet', ` · best ${h.best} · ${h.rate30}% this month`))),
          el('button', {
            type: 'button', class: 'check habit-check', role: 'checkbox', 'aria-checked': String(h.done_today),
            'aria-label': `${h.done_today ? 'Untick' : 'Tick'} ${h.name} for today`,
            onclick: () => tick(h, d.today, !h.done_today),
          }, el('span', { class: 'tick', 'aria-hidden': 'true' }))),
        grid);
    });

    page.replaceChildren(
      el('button', { type: 'button', class: 'new-goal', onclick: () => openHabit() },
        el('span', { class: 'ex-plus', 'aria-hidden': 'true' }), el('span', { text: 'New habit' })),
      d.habits.length ? el('div', { class: 'habit-list' }, cards)
        : el('div', { class: 'empty' }, el('p', { text: 'No habits yet. Add things you want to do every day, like reading, flossing or a 10-minute walk.' })),
      d.habits.length ? el('p', { class: 'hint center', text: 'Tap the circle to tick today. Tap a square to fill in a day you missed logging.' }) : null);
  }

  // ---------- add / edit ----------
  const sheet = el('dialog', { id: 'habit-sheet', class: 'gym-sheet' });
  document.body.append(sheet);
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

  function openHabit(h) {
    const editing = !!h;
    let emoji = editing ? h.emoji : H.data.emojis[0];
    const name = el('input', { type: 'text', id: 'habit-name', maxlength: '80', autocomplete: 'off', placeholder: 'e.g. Read 10 pages' });
    if (editing) name.value = h.name;
    const err = el('div', { class: 'error', role: 'alert' });
    const row = el('div', { class: 'wb-emojis', role: 'radiogroup', 'aria-label': 'Icon' });
    const draw = () => row.replaceChildren(...H.data.emojis.map((e) => el('button', {
      type: 'button', role: 'radio', 'aria-checked': String(e === emoji), 'aria-label': e, onclick: () => { emoji = e; draw(); },
    }, window.Icons.forEmoji(e))));
    draw();
    async function save(e) {
      e.preventDefault();
      try {
        H.data = editing ? await send('PATCH', `/api/habits/${h.id}`, { name: name.value, emoji })
          : await send('POST', '/api/habits', { name: name.value, emoji });
        sheet.close();
        toast(editing ? 'Saved' : 'Habit added');
        render();
      } catch (ex) { err.textContent = ex.message; }
    }
    async function remove() {
      if (!window.confirm(`Delete "${h.name}" and its history?`)) return;
      try { H.data = await send('DELETE', `/api/habits/${h.id}`); sheet.close(); toast('Habit deleted'); render(); } catch (ex) { err.textContent = ex.message; }
    }
    sheet.replaceChildren(el('form', { onsubmit: save, autocomplete: 'off' },
      el('div', { class: 'sheet-head' },
        el('button', { type: 'button', class: 'link-btn', onclick: () => sheet.close() }, 'Cancel'),
        el('div', { class: 'sheet-title' }, el('strong', { text: editing ? 'Edit habit' : 'New habit' })),
        el('button', { type: 'submit', class: 'link-btn strong' }, editing ? 'Save' : 'Add')),
      el('label', { class: 'small-label', for: 'habit-name', text: 'Habit' }), name,
      el('p', { class: 'small-label', text: 'Icon' }), row, err,
      editing ? el('button', { type: 'button', class: 'block danger', onclick: remove }, 'Delete habit') : null));
    sheet.showModal();
    if (!editing) setTimeout(() => name.focus(), 60);
  }

  window.App.registerPage('habits', { element: page, show });
})();
