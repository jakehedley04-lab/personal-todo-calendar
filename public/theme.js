// Dark or light look. Loaded first in <head> so the page never flashes the wrong colours.
// Dark is the default; your choice is remembered on this device (and on the PC, via Settings).
(function () {
  'use strict';
  const BARS = { dark: '#000000', light: '#f2f2f7' };
  function read() {
    try { return localStorage.getItem('theme') === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
  }
  function apply(t) {
    document.documentElement.dataset.theme = t;
    const m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', BARS[t]);
  }
  apply(read());
  document.addEventListener('DOMContentLoaded', () => apply(read())); // the theme-color tag is parsed after this script
  window.Theme = {
    get: () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
    set(t) {
      t = t === 'light' ? 'light' : 'dark';
      try { localStorage.setItem('theme', t); } catch { /* private mode: still switches for now */ }
      apply(t);
    },
  };
})();
