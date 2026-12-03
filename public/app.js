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

  // ---------- state ----------
  const state = {
    view: 'today',
    today: null,      // set from the server
    tomorrow: null,
    addType: 'specific',
    addWhen: 'today', // 'today' | 'tomorrow' | 'YYYY-MM-DD'
    settings: { yearly_remind_default: 7 },
  };

  const editorOpts = {
    getToday: () => state.today,
    getYearlyRemind: () => state.settings.yearly_remind_default,
  };
  const addRoutineEditor = createRoutineEditor($('opt-routine'), editorOpts);
  const editRoutineEditor = createRoutineEditor($('edit-routine'), editorOpts);

  // ---------- tabs & views ----------
  const COMING_SOON = {
    coming: ['Coming Up', 'Stage 4'],
    week: ['This Week', 'Stage 4'],
    month: ['This Month', 'Stage 4'],
    goals: ['Goals', 'Stage 5'],
  };

  document.querySelectorAll('.tabs [role=tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.view = tab.dataset.view;
      document.querySelectorAll('.tabs [role=tab]').forEach((t) =>
        t.setAttribute('aria-selected', String(t === tab)));
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      // New tasks default to the day you're looking at.
      if (!titleInput.value) setWhen(state.view === 'tomorrow' ? 'tomorrow' : 'today');
      load();
    });
  });

  // Large title + small red date line at the top, like the iPhone Calendar app.
  const TITLES = {
    today: 'Today', tomorrow: 'Tomorrow', coming: 'Coming Up', week: 'This Week', month: 'This Month', goals: 'Goals',
  };
  function setHeader(eyebrow) {
    $('page-title').textContent = TITLES[state.view];
    $('eyebrow').textContent = eyebrow || '\u00a0';
  }

  let loadSeq = 0;
  async function load() {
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
    try {
      const data = await api(`/api/views/${view}`);
      if (seq !== loadSeq) return; // a newer load started
      state.today = data.today;
      state.tomorrow = data.tomorrow;
      renderDay(data);
    } catch (err) {
      if (seq === loadSeq) box.replaceChildren(el('p', { class: 'error', text: err.message }));
    }
  }

  function renderDay(data) {
    const box = $('view');
    setHeader(formatDate(data.date));
    const list = el('ul', { class: 'list' }, data.items.map(renderItem));
    const parts = [];
    if (!data.items.length) {
      parts.push(el('div', { class: 'empty' }, el('p', {
        text: data.done.length ? 'All done. Nice work!' : `Nothing for ${state.view === 'today' ? 'today' : 'tomorrow'} yet.`,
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

  function renderItem(item) {
    const meta = [];
    const badges = [];
    if (item.kind === 'routine') {
      if (item.mode === 'flexible') {
        badges.push(el('span', { class: 'badge counter', text: `${item.week_count}/${item.week_target} this week` }));
      } else {
        meta.push('↻ ' + item.rule_text);
      }
      if (item.yearly) badges.push(el('span', { class: 'badge tag', text: 'Yearly' }));
    } else if (item.remind_days_before) {
      meta.push(`Remind ${item.remind_days_before}d early`);
    }
    if (item.notes) meta.push('Has notes');
    return el('li', { class: 'item' + (item.done ? ' is-done' : ''), 'data-key': item.key },
      el('button', {
        type: 'button',
        class: 'check',
        role: 'checkbox',
        'aria-checked': String(item.done),
        'aria-label': (item.done ? 'Untick ' : 'Tick ') + item.title,
        onclick: (e) => toggleDone(item, e.currentTarget),
      }, el('span', { class: 'tick', 'aria-hidden': 'true' })),
      el('button', { type: 'button', class: 'item-body', onclick: () => openEdit(item.id) },
        el('span', { class: 'item-title' }, item.title, badges.length ? ' ' : null, badges),
        meta.length ? el('span', { class: 'item-meta', text: meta.join(' · ') }) : null));
  }

  async function toggleDone(item, button) {
    const done = !item.done;
    // Show the change straight away, then save.
    button.setAttribute('aria-checked', String(done));
    button.closest('.item').classList.toggle('is-done', done);
    try {
      await send('POST', `/api/tasks/${item.id}/done`, { done, date: item.date });
      setTimeout(load, done ? 350 : 0); // brief pause so you see the tick
    } catch (err) {
      toast(err.message);
      load();
    }
  }

  // ---------- add a task ----------
  const titleInput = $('add-title');
  const addOptions = $('add-options');

  function showOptions(show) {
    addOptions.classList.toggle('hidden', !show);
  }
  titleInput.addEventListener('focus', () => showOptions(true));
  titleInput.addEventListener('input', () => { if (titleInput.value) showOptions(true); });
  $('add-cancel').addEventListener('click', () => {
    titleInput.value = '';
    showOptions(false);
    titleInput.blur();
  });

  document.querySelectorAll('.seg [data-type]').forEach((b) => {
    b.addEventListener('click', () => {
      state.addType = b.dataset.type;
      document.querySelectorAll('.seg [data-type]').forEach((x) =>
        x.setAttribute('aria-checked', String(x === b)));
      $('opt-specific').classList.toggle('hidden', state.addType !== 'specific');
      $('opt-routine').classList.toggle('hidden', state.addType !== 'routine');
      $('opt-goal').classList.toggle('hidden', state.addType !== 'goal');
      $('add-btn').disabled = state.addType === 'goal';
    });
  });

  function setWhen(when) {
    state.addWhen = when;
    const isDate = when !== 'today' && when !== 'tomorrow';
    document.querySelectorAll('.chips [data-when]').forEach((c) =>
      c.setAttribute('aria-checked', String(c.dataset.when === when)));
    $('pick-chip').classList.toggle('on', isDate);
    $('pick-label').textContent = isDate ? formatDate(when, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Pick date';
    if (!isDate) $('add-date').value = '';
  }
  document.querySelectorAll('.chips [data-when]').forEach((c) =>
    c.addEventListener('click', () => setWhen(c.dataset.when)));
  // Desktop browsers only open the calendar from a tiny icon; open it on any tap.
  $('add-date').addEventListener('click', (e) => {
    try { e.target.showPicker(); } catch { /* older browsers open it themselves */ }
  });
  $('add-date').addEventListener('change', (e) => {
    const v = e.target.value;
    if (!v) return setWhen('today');
    setWhen(v === state.today ? 'today' : v === state.tomorrow ? 'tomorrow' : v);
  });

  $('add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = titleInput.value.trim();
    if (!title) { titleInput.focus(); return; }
    if (state.addType === 'routine') return addRoutine(title);
    if (state.addType !== 'specific') return;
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
      $('add-remind').value = '';
      setWhen(state.view === 'tomorrow' ? 'tomorrow' : 'today'); // back to the default day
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

  async function addRoutine(title) {
    const btn = $('add-btn');
    btn.disabled = true;
    try {
      const { rule, remind_days_before } = addRoutineEditor.get();
      const res = await send('POST', '/api/tasks', { type: 'routine', title, rule, remind_days_before });
      if (titleInput.value.trim() === title) titleInput.value = '';
      addRoutineEditor.reset();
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
  let editingId = null;
  let editingType = null;
  let editReturnTo = null; // reopen the routines list after editing from it

  async function openEdit(id) {
    try {
      const { task, rule } = await api(`/api/tasks/${id}`);
      editingId = id;
      editingType = task.type;
      const isRoutine = task.type === 'routine';
      $('edit-heading').textContent = isRoutine ? 'Edit routine' : 'Edit task';
      $('edit-specific').classList.toggle('hidden', isRoutine);
      $('edit-routine').classList.toggle('hidden', !isRoutine);
      $('edit-date').required = !isRoutine;
      $('edit-title').value = task.title;
      if (isRoutine) {
        editRoutineEditor.set(rule, task.remind_days_before);
      } else {
        $('edit-date').value = task.due_date || '';
        $('edit-remind').value = task.remind_days_before ? String(task.remind_days_before) : '';
      }
      $('edit-notes').value = task.notes || '';
      $('edit-error').textContent = '';
      editDialog.showModal();
    } catch (err) {
      toast(err.message);
      load();
    }
  }

  $('edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const body = { title: $('edit-title').value, notes: $('edit-notes').value };
      if (editingType === 'routine') {
        Object.assign(body, editRoutineEditor.get());
      } else {
        body.due_date = $('edit-date').value;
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
    const msg = editingType === 'routine'
      ? `Delete the routine "${name}"? It will disappear from every day.`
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

  // ---------- settings ----------
  const settingsDialog = $('settings-dialog');
  $('settings-btn').addEventListener('click', () => settingsDialog.showModal());
  $('settings-close').addEventListener('click', () => settingsDialog.close());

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

  // ---------- start ----------
  // Refresh when you come back to the tab (e.g. reopening the phone the next morning).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]')) load();
  });

  setWhen('today');
  api('/api/settings').then((r) => {
    state.settings = r.settings;
    addRoutineEditor.reset();
  }).catch(() => {});
  load().then(() => addRoutineEditor.reset()); // start date defaults to today
})();
