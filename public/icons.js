// Clean line icons used across the app instead of colourful emoji.
// Icons.svg('flame') gives an <svg>; Icons.forEmoji('🎂') turns a stored emoji (e.g. a habit's,
// a workout's or a date kind's) into its matching line icon, or shows the emoji if there is none.
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const FACE = '<circle cx="12" cy="12" r="8.8"/><path class="eyes" d="M9 10.2h.01M15 10.2h.01"/>';
  const P = {
    // toolbar
    dumbbell: '<path d="M2.5 10v4M21.5 10v4M8 12h8"/><rect x="4.5" y="7" width="3.5" height="10" rx="1.2"/><rect x="16" y="7" width="3.5" height="10" rx="1.2"/>',
    apple: '<path d="M12 7.2c-1.6-1.3-4.6-1.5-6.1.6-1.6 2.2-.9 6 1 8.6 1.3 1.8 2.8 3.4 4.2 3 .5-.1.7-.4.9-.4s.4.3.9.4c1.4.4 2.9-1.2 4.2-3 1.9-2.6 2.6-6.4 1-8.6-1.5-2.1-4.5-1.9-6.1-.6Z"/><path d="M12 7.2c0-2 .9-3.6 3-4.4"/>',
    'check-circle': '<circle cx="12" cy="12" r="8.6"/><path d="m8.4 12.3 2.5 2.5 4.8-5.2"/>',
    circle: '<circle cx="12" cy="12" r="8.6"/>',
    moon: '<path d="M19.6 14.6A7.8 7.8 0 0 1 9.4 4.4a7.8 7.8 0 1 0 10.2 10.2Z"/>',
    doc: '<path d="M6 3.5h8.5L18.5 7.5V20.5H6z"/><path d="M14.5 3.5v4h4M9 11.5h6M9 15h6M9 18.3h3.5"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    // everyday
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    'check-square': '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="m8.4 12.3 2.5 2.5 4.8-5.2"/>',
    repeat: '<path d="m17 2.5 3 3-3 3"/><path d="M4 11.5v-2a4 4 0 0 1 4-4h12"/><path d="m7 21.5-3-3 3-3"/><path d="M20 12.5v2a4 4 0 0 1-4 4H4"/>',
    flame: '<path d="M12 21c-3.9 0-6.5-2.7-6.5-6.3 0-3.3 2.4-5.2 3.7-8.2.6 1.9 1.6 3 2.8 3.6.2-2.6 1.3-4.9 3.2-6.6.3 3.1 3.3 5.4 3.3 10.1 0 4.1-2.7 7.4-6.5 7.4z"/>',
    drop: '<path d="M12 3.5s6 6.4 6 10.8a6 6 0 0 1-12 0C6 9.9 12 3.5 12 3.5z"/>',
    target: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5.2A3 3 0 0 0 8 10.3M16 6h2.8A3 3 0 0 1 16 10.3M12 13v4M8.5 20.5h7M9.5 17h5v3.5h-5z"/>',
    scale: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8.8 10a4.4 4.4 0 0 1 6.4 0M12 10l1.3-1.7"/>',
    timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V10M10 3h4M17.6 7.4 19 6"/>',
    bed: '<path d="M3 18.5v-12M3 14h18v4.5M21 14v-2.5A2.5 2.5 0 0 0 18.5 9H11v5"/><circle cx="7" cy="11.2" r="1.8"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
    sparkles: '<path d="m11 3 1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8z"/><path d="m18.5 15 .7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
    // dates & events
    cake: '<path d="M4 21h16M5.5 21v-6.5A1.5 1.5 0 0 1 7 13h10a1.5 1.5 0 0 1 1.5 1.5V21"/><path d="M5.5 17c1.1 0 1.6-1 3.2-1s2.2 1 3.3 1 1.7-1 3.3-1 2.1 1 3.2 1M12 13V9.5"/><path d="M12 7.5c-.9 0-1.3-.7-1.3-1.4 0-1 1.3-2.6 1.3-2.6s1.3 1.6 1.3 2.6c0 .7-.4 1.4-1.3 1.4z"/>',
    ring: '<circle cx="12" cy="14.8" r="6.2"/><path d="M12 8.6 8.6 5.4 10 3.5h4l1.4 1.9z"/>',
    tree: '<path d="M12 3 7 9.5h3L6 15h12l-4-5.5h3z"/><path d="M12 15v5M9 20.5h6"/>',
    music: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    gift: '<rect x="3.5" y="8" width="17" height="4.5" rx="1"/><path d="M5 12.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7.5M12 8v13"/><path d="M12 8S10.5 3.5 8 3.5a2.2 2.2 0 0 0 0 4.5zM12 8s1.5-4.5 4-4.5a2.2 2.2 0 0 1 0 4.5z"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
    plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    suitcase: '<rect x="3.5" y="7" width="17" height="13" rx="3"/><path d="M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2M8 7v13M16 7v13"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3 12.5h18"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"/>',
    ticket: '<path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h14A1.5 1.5 0 0 1 20.5 7v2.5a2.5 2.5 0 0 0 0 5V17a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17v-2.5a2.5 2.5 0 0 0 0-5z"/><path d="M14 5.5v2M14 10.5v3M14 16.5v2"/>',
    ball: '<circle cx="12" cy="12" r="8.6"/><path d="m12 7.5 4 2.9-1.5 4.6h-5L8 10.4z"/><path d="M12 3.5v4M16 10.4l3.9-1.3M14.5 15l2.4 3.3M9.5 15l-2.4 3.3M8 10.4 4.1 9.1"/>',
    gradcap: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5V16c0 1.4 2.5 3 5.5 3s5.5-1.6 5.5-3v-4.5M21.5 9.5V15"/>',
    pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    cart: '<circle cx="9" cy="20" r="1.3"/><circle cx="17.5" cy="20" r="1.3"/><path d="M2.5 3.5h3l2.3 11.2a1.5 1.5 0 0 0 1.5 1.3h8.6a1.5 1.5 0 0 0 1.5-1.2L21 7.5H6.4"/>',
    home: '<path d="M3.5 10.5 12 3.5l8.5 7V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19z"/><path d="M9.5 20.5v-6h5v6"/>',
    car: '<path d="M5 16.5H3.5v-4l2-5A2 2 0 0 1 7.4 6h9.2a2 2 0 0 1 1.9 1.5l2 5v4H19M3.5 12.5h17M9.5 16.5h5"/><circle cx="7.5" cy="16.5" r="2"/><circle cx="16.5" cy="16.5" r="2"/>',
    paw: '<circle cx="6.5" cy="10" r="1.8"/><circle cx="10" cy="5.8" r="1.8"/><circle cx="14.5" cy="5.8" r="1.8"/><circle cx="18" cy="10" r="1.8"/><path d="M12.2 11.5c-2.8 0-6 4.2-6 6.6 0 1.6 1.2 2.4 2.6 2.4 1.5 0 2.2-.8 3.4-.8s1.9.8 3.4.8c1.4 0 2.6-.8 2.6-2.4 0-2.4-3.2-6.6-6-6.6z"/>',
    pill: '<path d="M10.2 20.2a5 5 0 0 1-7-7l6.6-6.6a5 5 0 0 1 7 7z"/><path d="m8.5 8.5 7 7"/>',
    // gym
    barbell: '<path d="M2.5 12h19"/><rect x="5" y="6.5" width="3" height="11" rx="1"/><rect x="16" y="6.5" width="3" height="11" rx="1"/>',
    figure: '<circle cx="12" cy="4.5" r="2"/><path d="m4.5 9.5 7.5 1 7.5-1M12 10.5V15l-3.5 6M12 15l3.5 6"/>',
    activity: '<path d="M2.5 12h4L9 5.5l5 13 2.5-6.5h5"/>',
    leg: '<path d="M8.5 3h5.5l-1 7 1.2 5.2-1.2 3.3h4.5a1.5 1.5 0 0 1 0 2.5H8.8l1.4-5.4L8 10z"/>',
    wind: '<path d="M3 8.5h11a2.5 2.5 0 1 0-2.5-2.5M3 12.5h15.5a2.5 2.5 0 1 1-2.5 2.5M3 16.5h7"/>',
    meditate: '<circle cx="12" cy="5" r="2"/><path d="M12 8.5v5M7 11.5l5 2 5-2M4.5 18.5c2.1-1.8 4.6-2.6 7.5-2.6s5.4.8 7.5 2.6"/>',
    bolt: '<path d="M13 2.5 4.5 13.5H12l-1 8 8.5-11H12z"/>',
    peach: '<path d="M12 7.8c-1.5-1.3-3-1.5-4.5-1.2-2.7.6-4 3.1-4 6.1 0 4.5 3.8 7.8 8.5 7.8s8.5-3.3 8.5-7.8c0-3-1.3-5.5-4-6.1-1.5-.3-3 0-4.5 1.2z"/><path d="M12 7.8v4M12 7.8c.3-2.5 2-4 4.5-4.3"/>',
    bike: '<circle cx="5.5" cy="16.5" r="3.5"/><circle cx="18.5" cy="16.5" r="3.5"/><path d="M5.5 16.5 9 9h6.5l3 7.5M9 9l3.5 7.5h-7M14 6h2.5"/>',
    waves: '<path d="M2.5 8.5c1.6 0 1.6-1.5 3.2-1.5s1.6 1.5 3.2 1.5 1.6-1.5 3.1-1.5 1.6 1.5 3.2 1.5 1.6-1.5 3.1-1.5 1.6 1.5 3.2 1.5M2.5 13.5c1.6 0 1.6-1.5 3.2-1.5s1.6 1.5 3.2 1.5 1.6-1.5 3.1-1.5 1.6 1.5 3.2 1.5 1.6-1.5 3.1-1.5 1.6 1.5 3.2 1.5M2.5 18.5c1.6 0 1.6-1.5 3.2-1.5s1.6 1.5 3.2 1.5 1.6-1.5 3.1-1.5 1.6 1.5 3.2 1.5 1.6-1.5 3.1-1.5 1.6 1.5 3.2 1.5"/>',
    // habits
    book: '<path d="M12 6.5C10.5 5 8.3 4.5 4 4.5v14c4.3 0 6.5.5 8 2 1.5-1.5 3.7-2 8-2v-14c-4.3 0-6.5.5-8 2zM12 6.5v14"/>',
    walk: '<path d="M8 3.5c1.6 0 2.5 1.8 2.5 4s-.8 4-2.3 4H7c-1.2 0-2-1.9-2-4s1.4-4 3-4zM5.6 14.5H10v1.4a2.2 2.2 0 0 1-4.4 0z"/><path d="M16 7.5c1.7 0 3 1.9 3 4s-.8 4-2 4h-1.2c-1.5 0-2.3-1.8-2.3-4s.8-4 2.5-4zM14.2 18.5h4.4v.4a2.2 2.2 0 0 1-4.4 0z"/>',
    tooth: '<path d="M8 3.5c-2.6 0-4 1.8-4 4.3 0 3.2 1.6 4.6 2 7.2.4 2.5.8 5.5 2.3 5.5 1.8 0 1.6-5 3.7-5s1.9 5 3.7 5c1.5 0 1.9-3 2.3-5.5.4-2.6 2-4 2-7.2 0-2.5-1.4-4.3-4-4.3-1.8 0-2.5 1-4 1s-2.2-1-4-1z"/>',
    leaf: '<path d="M5.5 19.5C5 11 9.5 5 20 4.5 19.5 14 14 19 5.5 19.5z"/><path d="M5.5 19.5C8.5 15 11.5 12 15 9.5"/>',
    no: '<circle cx="12" cy="12" r="8.6"/><path d="m6 6 12 12"/>',
    'phone-off': '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 17.5h2M3.5 3.5l17 17"/>',
    coin: '<circle cx="12" cy="12" r="8.6"/><path d="M14.5 9.3c-.5-.8-1.4-1.3-2.5-1.3-1.4 0-2.5.8-2.5 2s1.1 1.6 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1.1 0-2-.5-2.5-1.3M12 6.5V8M12 16v1.5"/>',
    bottle: '<path d="M10 3.5h4v3h-4z"/><path d="M9 6.5h6l1.5 3v10a1.5 1.5 0 0 1-1.5 1.5H9a1.5 1.5 0 0 1-1.5-1.5v-10zM7.5 12.5h9"/>',
    // sleep faces (1 = awful ... 5 = great)
    face1: FACE + '<path d="M8.6 16.5c.9-1.3 2-2 3.4-2s2.5.7 3.4 2M7.4 7.8l2.6 1M16.6 7.8l-2.6 1"/>',
    face2: FACE + '<path d="M9 16c.8-.8 1.8-1.2 3-1.2s2.2.4 3 1.2"/>',
    face3: FACE + '<path d="M9 15.3h6"/>',
    face4: FACE + '<path d="M8.8 14.3c.8.9 1.9 1.5 3.2 1.5s2.4-.6 3.2-1.5"/>',
    face5: FACE + '<path d="M8 13.4h8a4 4 0 0 1-8 0z"/>',
  };

  // Stored emoji -> icon (the variation selector U+FE0F is ignored when matching)
  const EMOJI = {
    '🏋': 'barbell', '💪': 'dumbbell', '🦵': 'leg', '🫁': 'wind', '🔥': 'flame', '🏃': 'activity', '🧘': 'meditate',
    '⚡': 'bolt', '🍑': 'peach', '🤸': 'figure', '🚴': 'bike', '🏊': 'waves',
    '✅': 'check-square', '💧': 'drop', '📚': 'book', '🚶': 'walk', '🦷': 'tooth', '💊': 'pill', '🛏': 'bed', '🥦': 'leaf',
    '🚭': 'no', '📵': 'phone-off', '✍': 'pencil', '🎸': 'music', '🌞': 'sun', '🧹': 'sparkles', '💰': 'coin', '🙏': 'heart', '🧴': 'bottle',
    '🎂': 'cake', '💍': 'ring', '🎄': 'tree', '🎵': 'music', '🎶': 'music', '📅': 'calendar', '🎁': 'gift', '🎉': 'sparkles', '🥳': 'sparkles',
    '❤': 'heart', '💖': 'heart', '✈': 'plane', '🏖': 'sun', '🧳': 'suitcase', '🎤': 'mic', '🎟': 'ticket', '⚽': 'ball', '🎓': 'gradcap',
    '💼': 'briefcase', '📌': 'pin', '⭐': 'star', '🎯': 'target', '📝': 'doc', '🛒': 'cart', '🏠': 'home', '🚗': 'car', '🐶': 'paw',
    '🌙': 'moon', '⚖': 'scale', '⏱': 'timer', '🏆': 'trophy', '🥗': 'apple', '☀': 'sun',
  };
  const key = (e) => String(e || '').replace(/️/g, '');

  function svg(name, cls) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'ico' + (cls ? ' ' + cls : ''));
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = P[name] || P.circle;
    return s;
  }
  /** A stored emoji as its line icon; an emoji with no icon (e.g. one you typed yourself) is shown as it is. */
  function forEmoji(emoji, cls) {
    const name = EMOJI[key(emoji)];
    if (name) return svg(name, cls);
    const span = document.createElement('span');
    span.className = 'ico-emoji' + (cls ? ' ' + cls : '');
    span.setAttribute('aria-hidden', 'true');
    span.textContent = emoji;
    return span;
  }
  window.Icons = { svg, forEmoji, has: (emoji) => !!EMOJI[key(emoji)] };
})();
