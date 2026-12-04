// iPhone-style scroll-wheel date picker.
//   Wheel.pickDate({ value, mode, title, today, clearLabel }) -> Promise
//     mode 'date'     -> resolves 'YYYY-MM-DD'   (day / month / year wheels)
//     mode 'daymonth' -> resolves 'MM-DD'        (day / month wheels, e.g. birthdays)
//     Resolves '' if the clear button was used, null if cancelled.
//   Wheel.createDateField({ title, placeholder, mode, getToday, clearLabel, onChange })
//     -> a button that shows the date and opens the picker; has .element and .value
(function () {
  'use strict';

  const ITEM = 40;          // height of one row in px
  const VISIBLE = 5;        // rows visible (2 above, 2 below the selected row)
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December'];

  const pad = (n) => String(n).padStart(2, '0');
  const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const daysIn = (y, m) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  const fmt = (iso, opts) => new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' })
    .format(new Date(iso + 'T00:00:00Z'));
  function localToday() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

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

  // ---------- one spinning column ----------
  function makeColumn(label, labels, onSettle) {
    const col = el('div', { class: 'wheel-col', role: 'listbox', tabindex: '0', 'aria-label': label });
    const items = labels.map((text, i) => el('div', {
      class: 'wheel-item', role: 'option', 'data-i': i,
      onclick: () => setIndex(i, true),
    }, text));
    col.append(...items);
    col.style.paddingTop = col.style.paddingBottom = `${ITEM * Math.floor(VISIBLE / 2)}px`;

    let settleTimer;
    let frame;
    const index = () => Math.max(0, Math.min(items.length - 1, Math.round(col.scrollTop / ITEM)));

    function paint() {
      frame = null;
      const pos = col.scrollTop / ITEM;
      const sel = index();
      items.forEach((it, i) => {
        const d = i - pos;
        if (Math.abs(d) > 3.5) { it.style.transform = ''; it.style.opacity = '0'; return; }
        // Tilt rows away from the middle, like a real drum.
        it.style.transform = `rotateX(${(-d * 20).toFixed(1)}deg) scale(${(1 - Math.abs(d) * 0.04).toFixed(3)})`;
        it.style.opacity = (1 - Math.min(Math.abs(d), 3) * 0.28).toFixed(2);
        it.classList.toggle('sel', i === sel);
        it.setAttribute('aria-selected', String(i === sel));
      });
    }
    col.addEventListener('scroll', () => {
      if (!frame) frame = requestAnimationFrame(paint);
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => onSettle(index()), 120);
    }, { passive: true });

    // Drag with the mouse (touch screens already scroll natively).
    let drag = null;
    col.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { y: e.clientY, top: col.scrollTop, moved: false, lastY: e.clientY, lastT: performance.now(), v: 0 };
      col.setPointerCapture(e.pointerId);
      col.classList.add('dragging');
      e.preventDefault();
    });
    col.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dy = e.clientY - drag.y;
      if (Math.abs(dy) > 3) drag.moved = true;
      const now = performance.now();
      const dt = Math.max(1, now - drag.lastT);
      drag.v = (e.clientY - drag.lastY) / dt; // px per ms, for a little flick at the end
      drag.lastY = e.clientY;
      drag.lastT = now;
      col.scrollTop = drag.top - dy;
    });
    const endDrag = (e) => {
      if (!drag) return;
      const { moved, lastT } = drag;
      // Only fling if the mouse was still moving when released.
      const v = performance.now() - lastT > 80 ? 0 : drag.v;
      drag = null;
      col.classList.remove('dragging');
      if (col.hasPointerCapture(e.pointerId)) col.releasePointerCapture(e.pointerId);
      if (!moved) {
        // A plain click: select the row that was clicked.
        const hit = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.classList && n.classList.contains('wheel-item') && col.contains(n));
        if (hit) setIndex(Number(hit.dataset.i), true);
        return;
      }
      const fling = Math.max(-6, Math.min(6, Math.round((-v * 180) / ITEM)));
      setIndex(index() + fling, true);
    };
    col.addEventListener('pointerup', endDrag);
    col.addEventListener('pointercancel', endDrag);

    col.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setIndex(index() + 1, true); }
      if (e.key === 'ArrowUp') { e.preventDefault(); setIndex(index() - 1, true); }
    });

    function setIndex(i, smooth) {
      i = Math.max(0, Math.min(items.length - 1, i));
      col.scrollTo({ top: i * ITEM, behavior: smooth ? 'smooth' : 'instant' });
      if (!smooth) paint();
    }
    function markInvalid(fromIndex) {
      items.forEach((it, i) => it.classList.toggle('invalid', i >= fromIndex));
    }
    return { col, index, setIndex, paint, markInvalid };
  }

  // ---------- the sheet ----------
  let sheet;
  function getSheet() {
    if (sheet) return sheet;
    const titleEl = el('strong', { class: 'wheel-title' });
    const cancel = el('button', { type: 'button', class: 'link-btn' }, 'Cancel');
    const done = el('button', { type: 'button', class: 'link-btn strong' }, 'Done');
    const body = el('div', { class: 'wheel' });
    const todayBtn = el('button', { type: 'button', class: 'link-btn' }, 'Today');
    const clearBtn = el('button', { type: 'button', class: 'link-btn' }, 'Clear');
    const dlg = el('dialog', { class: 'wheel-sheet', 'aria-label': 'Choose a date' },
      el('div', { class: 'wheel-head' }, cancel, titleEl, done),
      body,
      el('div', { class: 'wheel-foot' }, todayBtn, clearBtn));
    document.body.append(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    sheet = { dlg, titleEl, cancel, done, body, todayBtn, clearBtn };
    return sheet;
  }

  function pickDate(opts = {}) {
    const mode = opts.mode || 'date';
    const today = opts.today || localToday();
    const thisYear = Number(today.slice(0, 4));
    const s = getSheet();

    // Starting value
    let y, m, d;
    if (mode === 'daymonth') {
      [m, d] = (opts.value && /^\d{2}-\d{2}$/.test(opts.value) ? opts.value : today.slice(5)).split('-').map(Number);
      y = 2028; // a leap year, so 29 Feb can be chosen
    } else {
      [y, m, d] = (opts.value || today).split('-').map(Number);
    }

    const years = [];
    if (mode === 'date') {
      const from = Math.min(thisYear - 1, y);
      const to = Math.max(thisYear + 10, y);
      for (let yr = from; yr <= to; yr++) years.push(yr);
    }

    const curYear = () => (mode === 'date' ? years[yearCol.index()] : 2028);
    function fixDays() {
      const max = daysIn(curYear(), monthCol.index() + 1);
      dayCol.markInvalid(max);
      if (dayCol.index() + 1 > max) dayCol.setIndex(max - 1, true);
    }
    const dayCol = makeColumn('Day', Array.from({ length: 31 }, (_, i) => String(i + 1)), fixDays);
    const monthCol = makeColumn('Month', MONTHS, fixDays);
    const yearCol = mode === 'date' ? makeColumn('Year', years.map(String), fixDays) : null;

    s.body.replaceChildren(el('div', { class: 'wheel-band', 'aria-hidden': 'true' }),
      dayCol.col, monthCol.col, yearCol ? yearCol.col : null);
    s.body.classList.toggle('two', !yearCol);
    s.titleEl.textContent = opts.title || 'Date';
    s.todayBtn.hidden = mode !== 'date';
    s.clearBtn.hidden = !opts.clearLabel;
    s.clearBtn.textContent = opts.clearLabel || 'Clear';

    s.dlg.showModal();
    // Position wheels after the sheet is visible (scrolling needs layout).
    const place = (yy, mm, dd, smooth) => {
      monthCol.setIndex(mm - 1, smooth);
      if (yearCol) yearCol.setIndex(years.indexOf(yy), smooth);
      dayCol.setIndex(dd - 1, smooth);
      dayCol.markInvalid(daysIn(yy, mm));
    };
    requestAnimationFrame(() => place(y, m, d, false));

    return new Promise((resolve) => {
      let result = null;
      const finish = (value) => { result = value; s.dlg.close(); };
      s.cancel.onclick = () => finish(null);
      s.clearBtn.onclick = () => finish('');
      s.todayBtn.onclick = () => {
        const [ty, tm, td] = today.split('-').map(Number);
        place(ty, tm, td, true);
      };
      s.done.onclick = () => {
        const mm = monthCol.index() + 1;
        const dd = Math.min(dayCol.index() + 1, daysIn(curYear(), mm));
        finish(mode === 'daymonth' ? `${pad(mm)}-${pad(dd)}` : `${curYear()}-${pad(mm)}-${pad(dd)}`);
      };
      s.dlg.addEventListener('close', () => resolve(result), { once: true });
    });
  }

  // ---------- a form field that opens the picker ----------
  function createDateField(opts = {}) {
    let value = '';
    const button = el('button', { type: 'button', class: 'date-field', id: opts.id });
    function render() {
      button.classList.toggle('empty', !value);
      if (!value) { button.textContent = opts.placeholder || 'Choose a date'; return; }
      button.textContent = opts.mode === 'daymonth'
        ? fmt(`2028-${value}`, { day: 'numeric', month: 'long' })
        : fmt(value, opts.short
          ? { weekday: 'short', day: 'numeric', month: 'short' }
          : { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
    }
    button.addEventListener('click', async () => {
      const today = opts.getToday ? opts.getToday() : undefined;
      const picked = await pickDate({
        value: value || undefined, mode: opts.mode, title: opts.title, today, clearLabel: opts.clearLabel,
      });
      if (picked === null) return;
      value = picked;
      render();
      if (opts.onChange) opts.onChange(value);
    });
    render();
    return {
      element: button,
      get value() { return value; },
      set value(v) { value = v || ''; render(); },
      /** Change the title / placeholder / clear button later, e.g. { clearLabel: 'No deadline' }. */
      configure(o) { Object.assign(opts, o); render(); },
    };
  }

  window.Wheel = { pickDate, createDateField };
})();
