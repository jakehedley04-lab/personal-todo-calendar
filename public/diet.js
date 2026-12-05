// Diet tracker page (#diet): daily food checklist with macros, water and streaks.
(function () {
  'use strict';
  const { api, send, el, formatDate, toast, setHeader } = window.App;
  const ic = (name, cls) => window.Icons.svg(name, cls); // line icons (icons.js)
  const page = document.getElementById('page-diet');

  const MACROS = [
    ['calories', 'Calories', 'kcal'],
    ['protein', 'Protein', 'g'],
    ['carbs', 'Carbs', 'g'],
    ['fat', 'Fat', 'g'],
    ['sat_fat', 'Sat fat', 'g'],
    ['fibre', 'Fibre', 'g'],
  ];
  const SHORT = { calories: '', protein: 'P', carbs: 'C', fat: 'F', sat_fat: 'Sat', fibre: 'Fibre' };
  const fmt = (n) => (n == null ? '' : Number(n).toLocaleString('en-GB', { maximumFractionDigits: 1 }));
  const addDays = (iso, n) => {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const short = (iso) => formatDate(iso, { weekday: 'short', day: 'numeric', month: 'short' });

  /** "350 kcal · P 12g · C 55g · Fibre 7g" (only what you entered). */
  function macroLine(f) {
    const bits = [];
    for (const [m, , u] of MACROS) {
      if (f[m] == null) continue;
      bits.push(m === 'calories' ? `${fmt(f[m])} kcal` : `${SHORT[m]} ${fmt(f[m])}${u}`);
    }
    return bits.join(' · ');
  }

  const D = { data: null, date: null };

  async function show() {
    try {
      D.data = await api(`/api/diet${D.date ? `?date=${D.date}` : ''}`);
      D.date = D.data.date;
      render();
    } catch (err) {
      page.replaceChildren(el('p', { class: 'error', text: err.message }));
    }
  }

  function render() {
    const d = D.data;
    const isToday = d.date === d.today;
    setHeader(isToday ? formatDate(d.date) : `${formatDate(d.date)} · not today`, 'Diet');

    const dateBar = el('div', { class: 'gym-datebar' },
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Previous day', onclick: () => { D.date = addDays(d.date, -1); show(); } }, '‹'),
      el('span', { class: 'gym-date', text: isToday ? 'Today' : short(d.date) }),
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Next day', disabled: isToday, onclick: () => { D.date = addDays(d.date, 1); show(); } }, '›'),
      isToday ? null : el('button', { type: 'button', class: 'link-btn', onclick: () => { D.date = null; show(); } }, 'Today'));

    // Streaks
    const s = d.streaks;
    const streaks = el('div', { class: 'streaks' },
      el('div', { class: 'streak' + (s.diet ? ' on' : '') },
        el('span', { class: 'streak-num' }, ic('flame', 'streak-ico'), String(s.diet)),
        el('span', { class: 'streak-label', text: s.diet === 1 ? 'day: full list eaten' : 'days in a row: full list eaten' })),
      el('div', { class: 'streak' + (s.water ? ' on water' : '') },
        el('span', { class: 'streak-num' }, ic('drop', 'streak-ico'), String(s.water)),
        el('span', { class: 'streak-label', text: s.water === 1 ? 'day: water goal hit' : 'days in a row: water goal hit' })));

    // Food checklist
    const foods = d.foods;
    const list = foods.length
      ? el('ul', { class: 'list' }, foods.map((f) => el('li', { class: 'item' + (f.eaten ? ' is-done' : '') },
        el('button', {
          type: 'button', class: 'check', role: 'checkbox', 'aria-checked': String(f.eaten),
          'aria-label': `${f.eaten ? 'Untick' : 'Tick'} ${f.name}`,
          onclick: (e) => toggleEaten(f, e.currentTarget),
        }, el('span', { class: 'tick', 'aria-hidden': 'true' })),
        el('button', { type: 'button', class: 'item-body', onclick: () => openFood(f) },
          el('span', { class: 'item-title' }, f.name, f.everyday ? null : el('span', { class: 'badge counter', text: 'Just today' })),
          macroLine(f) ? el('span', { class: 'item-meta', text: macroLine(f) }) : null))))
      : el('div', { class: 'goal-empty static' },
        el('strong', { text: 'Your daily list is empty' }),
        el('span', { text: 'Add the meals and foods you eat every day (or just today). Tick them off as you go.' }));
    const eatenN = foods.filter((f) => f.eaten).length;

    page.replaceChildren(
      dateBar,
      streaks,
      el('h3', { class: 'group-head' }, foods.length ? `Food · ${eatenN} of ${foods.length} eaten` : 'Food',
        el('button', { type: 'button', class: 'link-btn head-action', onclick: () => openFood() }, '＋ Add food')),
      list,
      el('h3', { class: 'group-head', text: 'Water' }),
      waterCard(d),
      el('h3', { class: 'group-head', text: isToday ? "Today's totals" : 'Totals' }),
      totalsCard(d));
  }

  async function toggleEaten(f, btn) {
    const eaten = !f.eaten;
    btn.setAttribute('aria-checked', String(eaten));
    btn.closest('.item').classList.toggle('is-done', eaten);
    try {
      await send('POST', `/api/diet/foods/${f.id}/eaten`, { date: D.data.date, eaten });
      const before = D.data.streaks.diet;
      await show();
      if (D.data.streaks.diet > before) toast(`${D.data.streaks.diet}-day streak!`);
    } catch (err) { toast(err.message); show(); }
  }

  // ---------- water ----------
  function waterCard(d) {
    const w = d.water;
    const slots = Math.max(w.target, w.glasses);
    const setTo = async (n) => {
      const before = w.glasses;
      try {
        await send('PUT', `/api/diet/water/${d.date}`, { glasses: Math.max(0, Math.min(40, n)) });
        if (before < w.target && n >= w.target) toast('Water goal hit!');
        await show();
      } catch (err) { toast(err.message); }
    };
    // One slim segment per glass: tap to fill up to it (tap the last full one to undo it)
    const glasses = el('div', { class: 'glasses', role: 'group', 'aria-label': 'Glasses' }, Array.from({ length: slots }, (_, i) => el('button', {
      type: 'button', class: 'glass' + (i < w.glasses ? ' full' : '') + (i >= w.target ? ' extra' : ''),
      'aria-label': `${i + 1} glass${i ? 'es' : ''}`,
      onclick: () => setTo(i + 1 === w.glasses ? i : i + 1),
    })));
    const litres = (w.glasses * w.glass_ml) / 1000;
    const goalL = (w.target * w.glass_ml) / 1000;
    const met = w.glasses >= w.target;
    // A water bottle that fills up towards today's goal
    const fill = el('div', { class: 'bottle-fill' });
    fill.style.height = `${Math.min(100, Math.round((w.glasses / w.target) * 100))}%`; // CSSOM, allowed by the page's security policy
    const bottle = el('div', { class: 'bottle', 'aria-hidden': 'true' },
      el('div', { class: 'bottle-cap' }), el('div', { class: 'bottle-neck' }),
      el('div', { class: 'bottle-body' }, fill, el('div', { class: 'bottle-shine' })));
    return el('div', { class: 'water-card' + (met ? ' met' : '') },
      el('div', { class: 'water-top' },
        bottle,
        el('div', { class: 'water-info' },
          el('div', { class: 'w-label', text: met ? 'Goal hit ✓' : 'Today' }),
          el('div', { class: 'water-num' }, String(w.glasses), el('small', { text: ` / ${w.target} glasses` })),
          el('div', { class: 'w-sub', text: `${fmt(litres)} L of ${fmt(goalL)} L` }),
          el('div', { class: 'water-btns' },
            el('button', { type: 'button', class: 'round-btn', 'aria-label': 'One glass less', disabled: !w.glasses, onclick: () => setTo(w.glasses - 1) }, '−'),
            el('button', { type: 'button', class: 'round-btn primary', 'aria-label': 'One more glass', onclick: () => setTo(w.glasses + 1) }, '+')))),
      glasses);
  }

  // ---------- totals ----------
  function totalsCard(d) {
    const { eaten, planned } = d.totals;
    return el('div', { class: 'totals-grid' }, MACROS.map(([m, label, u]) => el('div', { class: `total-tile t-${m}` },
      el('span', { class: 'total-label', text: label }),
      el('span', { class: 'total-num' }, fmt(eaten[m]), el('small', { text: ` ${u}` })),
      el('span', { class: 'total-of', text: `of ${fmt(planned[m])} ${u} planned` }))));
  }

  // ---------- add / edit a food ----------
  const sheet = el('dialog', { id: 'diet-sheet', class: 'gym-sheet' });
  document.body.append(sheet);
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

  function openFood(food) {
    const d = D.data;
    const editing = !!food;
    let everyday = editing ? food.everyday : true;
    const name = el('input', { type: 'text', id: 'diet-name', maxlength: '100', autocomplete: 'off', placeholder: 'e.g. Porridge with berries' });
    if (editing) name.value = food.name;
    const err = el('div', { class: 'error', role: 'alert' });
    const inputs = {};
    const grid = el('div', { class: 'macro-grid' }, MACROS.map(([m, label, u]) => {
      const input = el('input', { type: 'text', inputmode: 'decimal', id: `diet-${m}`, autocomplete: 'off', placeholder: '–' });
      if (editing && food[m] != null) input.value = fmt(food[m]).replace(/,/g, '');
      inputs[m] = input;
      return el('label', { class: 'num-field', for: `diet-${m}` }, el('span', { text: `${label} (${u})` }), input);
    }));
    const isToday = d.date === d.today;
    const seg = el('div', { class: 'seg seg-2', role: 'radiogroup', 'aria-label': 'How often' });
    const segHint = el('p', { class: 'hint' });
    function drawSeg() {
      seg.replaceChildren(
        el('button', { type: 'button', role: 'radio', 'aria-checked': String(everyday), onclick: () => { everyday = true; drawSeg(); } }, 'Every day'),
        el('button', { type: 'button', role: 'radio', 'aria-checked': String(!everyday), onclick: () => { everyday = false; drawSeg(); } },
          isToday ? '1️⃣ Just today' : `1️⃣ Just ${short(d.date)}`));
      segHint.textContent = everyday ? 'Stays on your list every day until you remove it.' : 'Only on this day\'s list.';
    }
    if (!editing) drawSeg();

    async function save(e) {
      e.preventDefault();
      const body = { name: name.value };
      for (const [m] of MACROS) {
        const v = inputs[m].value.trim().replace(',', '.');
        if (v && Number.isNaN(Number(v))) { err.textContent = 'Please use numbers for the amounts.'; inputs[m].focus(); return; }
        body[m] = v === '' ? null : Number(v);
      }
      try {
        if (editing) await send('PATCH', `/api/diet/foods/${food.id}`, body);
        else await send('POST', '/api/diet/foods', { ...body, everyday, date: d.date });
        sheet.close();
        toast(editing ? 'Saved' : `${name.value.trim()} added`);
        await show();
      } catch (ex) { err.textContent = ex.message; }
    }
    async function remove() {
      const msg = food.everyday
        ? `Remove "${food.name}" from your daily list from ${isToday ? 'today' : short(d.date)} on? Earlier days keep it.`
        : `Delete "${food.name}"?`;
      if (!window.confirm(msg)) return;
      try {
        await send('DELETE', `/api/diet/foods/${food.id}?date=${d.date}`);
        sheet.close();
        toast('Removed');
        await show();
      } catch (ex) { err.textContent = ex.message; }
    }

    sheet.replaceChildren(el('form', { onsubmit: save, autocomplete: 'off' },
      el('div', { class: 'sheet-head' },
        el('button', { type: 'button', class: 'link-btn', onclick: () => sheet.close() }, 'Cancel'),
        el('div', { class: 'sheet-title' }, el('strong', { text: editing ? 'Edit food' : 'Add food' }),
          el('span', { text: editing ? (food.everyday ? 'Every day' : 'Just one day') : '' })),
        el('button', { type: 'submit', class: 'link-btn strong' }, editing ? 'Save' : 'Add')),
      el('label', { class: 'small-label', for: 'diet-name', text: 'Food or meal' }), name,
      editing ? null : el('div', { class: 'diet-seg' }, seg, segHint),
      el('p', { class: 'small-label', text: 'Macros (leave blank if you don\'t know)' }), grid,
      err,
      editing ? el('button', { type: 'button', class: 'block danger', onclick: remove },
        food.everyday ? 'Remove from my daily list' : 'Delete') : null));
    sheet.showModal();
    setTimeout(() => (editing ? null : name.focus()), 60);
  }

  window.App.registerPage('diet', { element: page, show, setDate: (d) => { D.date = d; } });
})();
