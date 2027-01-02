// Light or dark: which one is on, and the colours that drawings need. The rest of the colours are in app.css.
(function () {
  'use strict';
  const P = Prefs, media = window.matchMedia('(prefers-color-scheme: dark)'), told = /[?&]dark=([01])/.exec(location.search), after = [];
  // The Android app tells what the phone uses, because a web page in an app cannot always see it.
  let phone = told ? told[1] === '1' : null;
  const wanted = () => P.red || (P.look === 'system' ? phone ?? media.matches : P.look === 'dark'); // red night mode needs a dark screen
  const Look = window.Look = { dark: true, pick: (dark, light) => (Look.dark ? dark : light) };
  const NAMES = { dim: ['#a4b0c2', '#56637a'], text: ['#eef2f8', '#1a2333'], soft: ['#cfd8e6', '#34415a'], card: ['#1b2331', '#ffffff'], line: ['#2d3849', '#cdd5e2'], faint: ['#ffffff1c', '#1a23331c'], strong: ['#ffffff90', '#1a233390'], now: ['#ffffff', '#1a2333'], north: ['#ff6b5e', '#c9342a'] };
  for (const [k, [dark, light]] of Object.entries(NAMES)) Object.defineProperty(Look, k, { get: () => (Look.dark ? dark : light) });
  /** Runs now, and again after each change, before anything is drawn. */
  Look.each = f => { after.push(f); f(); };
  Look.apply = () => {
    const dark = wanted(), native = window.appReminders; Look.dark = dark; document.documentElement.classList.toggle('light', !dark); for (const f of after) f();
    if (native && location.hash !== '#background') native.postMessage(JSON.stringify({ cmd: 'look', look: P.look === 'system' && !P.red ? 'system' : dark ? 'dark' : 'light' }));
  };
  const changed = () => { if (P.look === 'system' && Look.dark !== wanted()) App.applyPrefs(); };
  window.phoneDark = dark => { phone = dark; changed(); };
  media.addEventListener('change', changed); Look.apply();
})();
