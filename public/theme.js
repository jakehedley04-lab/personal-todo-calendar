// Loaded first in <head> on every page: dark or light look (so the page never flashes the wrong
// colours), and no zooming.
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
  // No zooming: stop pinch-zoom on iPhone/iPad Safari (double-tap zoom is turned off in style.css),
  // so quick taps on buttons never zoom the page.
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  }
  document.addEventListener('touchmove', (e) => { if (e.scale !== undefined && e.scale !== 1) e.preventDefault(); }, { passive: false });

  window.Theme = {
    get: () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
    set(t) {
      t = t === 'light' ? 'light' : 'dark';
      try { localStorage.setItem('theme', t); } catch { /* private mode: still switches for now */ }
      apply(t);
    },
  };
})();
