// Quick notes: the "Quick note" button above the add box, and the 📝 notes list at the top right.
(function () {
  'use strict';
  const { api, send, el, formatDate, toast, state } = window.App;

  const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
  const short = (iso) => formatDate(iso, { weekday: 'short', day: 'numeric', month: 'short' });
  function dayLabel(iso) {
    const t = state.today;
    if (iso === t) return `Today · ${short(iso)}`;
    const y = new Date(t + 'T00:00:00Z');
    y.setUTCDate(y.getUTCDate() - 1);
    if (iso === y.toISOString().slice(0, 10)) return `Yesterday · ${short(iso)}`;
    return formatDate(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function makeSheet(id) {
    const d = el('dialog', { id, class: 'gym-sheet notes-sheet' });
    document.body.append(d);
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    return d;
  }
  const editor = makeSheet('note-editor');
  const listSheet = makeSheet('notes-list');

  // ---------- write / edit one note ----------
  /** openEditor({ note?, date?, onDone? }) */
  function openEditor({ note, date, onDone } = {}) {
    const editing = !!note;
    const forDate = editing ? note.date : (date || state.today);
    const text = el('textarea', { id: 'note-text', rows: '8', maxlength: '10000', placeholder: 'Write down your idea…' });
    if (editing) text.value = note.body;
    const err = el('div', { class: 'error', role: 'alert' });
    let done = false;
    const finish = () => { if (!done) { done = true; if (onDone) onDone(); } };

    async function save(e) {
      if (e) e.preventDefault();
      if (!text.value.trim()) { err.textContent = 'Write something first.'; text.focus(); return; }
      try {
        if (editing) await send('PATCH', `/api/notes/${note.id}`, { body: text.value });
        else await send('POST', '/api/notes', { body: text.value, date: forDate });
        toast(editing ? 'Note saved' : '📝 Note saved');
        editor.close();
      } catch (ex) { err.textContent = ex.message; }
    }
    async function remove() {
      if (!window.confirm('Delete this note?')) return;
      try { await send('DELETE', `/api/notes/${note.id}`); toast('Note deleted'); editor.close(); } catch (ex) { err.textContent = ex.message; }
    }
    // Cmd/Ctrl + Enter saves (handy on a computer).
    text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); });

    const sub = editing
      ? `${short(note.date)} · ${timeFmt.format(new Date(note.created_at))}`
      : (forDate === state.today ? 'Today' : short(forDate));
    editor.replaceChildren(el('form', { onsubmit: save },
      el('div', { class: 'sheet-head' },
        el('button', { type: 'button', class: 'link-btn', onclick: () => editor.close() }, 'Cancel'),
        el('div', { class: 'sheet-title' }, el('strong', { text: editing ? 'Note' : 'Quick note' }), el('span', { text: sub })),
        el('button', { type: 'submit', class: 'link-btn strong' }, 'Save')),
      el('label', { class: 'sr-only', for: 'note-text', text: 'Note' }),
      text, err,
      editing ? el('button', { type: 'button', class: 'block danger', onclick: remove }, 'Delete note') : null));
    editor.addEventListener('close', finish, { once: true });
    editor.showModal();
    setTimeout(() => {
      text.focus();
      if (editing) text.setSelectionRange(text.value.length, text.value.length);
    }, 60);
  }

  // ---------- all notes ----------
  let query = '';
  async function openList() {
    if (!listSheet.open) listSheet.showModal();
    await renderList();
  }

  async function renderList() {
    let data;
    try {
      data = await api(`/api/notes${query ? `?q=${encodeURIComponent(query)}` : ''}`);
    } catch (err) { toast(err.message); return; }
    state.today = state.today || data.today;
    const search = el('input', { type: 'search', id: 'notes-search', placeholder: 'Search notes', 'aria-label': 'Search notes', value: query });
    let timer;
    search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        query = search.value.trim();
        await renderList();
        const s = document.getElementById('notes-search');
        if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
      }, 250);
    });

    const groups = [];
    for (const n of data.notes) {
      const g = groups[groups.length - 1];
      if (g && g.date === n.date) g.notes.push(n); else groups.push({ date: n.date, notes: [n] });
    }
    const body = groups.length
      ? groups.map((g) => [
        el('h3', { class: 'group-head', text: dayLabel(g.date) }),
        el('div', { class: 'note-cards' }, g.notes.map((n) => el('button', {
          type: 'button', class: 'note-card',
          onclick: () => { listSheet.close(); openEditor({ note: n, onDone: openList }); },
        }, el('span', { class: 'note-text', text: n.body }), el('span', { class: 'note-time', text: timeFmt.format(new Date(n.created_at)) })))),
      ]).flat()
      : [el('div', { class: 'empty' }, el('p', { text: query ? 'No notes match that.' : 'No notes yet. Tap ＋ (or "Quick note" on the home screen) to jot down an idea.' }))];

    listSheet.replaceChildren(
      el('div', { class: 'sheet-head' },
        el('button', { type: 'button', class: 'link-btn', onclick: () => listSheet.close() }, 'Close'),
        el('div', { class: 'sheet-title' }, el('strong', { text: '📝 Notes' }), el('span', { text: `${data.notes.length} ${query ? 'found' : 'saved'}` })),
        el('button', { type: 'button', class: 'round-add', 'aria-label': 'New note',
          onclick: () => { listSheet.close(); openEditor({ onDone: openList }); } })),
      search,
      ...body);
  }

  document.getElementById('quick-note-btn').addEventListener('click', () => openEditor({ onDone: () => window.App.refresh() }));
  document.getElementById('notes-btn').addEventListener('click', () => { query = ''; openList(); });

  window.Notes = { openEditor, openList, dayLabel };
})();
