// The language of the app. The English text is the key; nl.js holds the Dutch. T('Up {0}', time) fills in the numbers.
(function () {
  'use strict';
  let choice = null; try { choice = JSON.parse(localStorage.getItem('language')); } catch (e) { /* private mode */ }
  const lang = choice || (/^nl/i.test(navigator.language) ? 'nl' : 'en'), nl = lang === 'nl';
  const T = window.T = (text, ...args) => {
    let out = text;
    if (nl) { if (Object.prototype.hasOwnProperty.call(NL, text)) out = NL[text]; else T.missing.add(text); }
    return args.length ? out.replace(/\{(\d)\}/g, (_, i) => args[i]) : out;
  };
  T.missing = new Set(); // for the tests
  T.lang = lang; T.locale = nl ? 'nl-NL' : /^en/.test(navigator.language) ? navigator.language : 'en-GB';
  T.dec = (x, d) => { const n = Math.abs(x).toFixed(d); return nl ? n.replace('.', ',') : n; }; // without a sign
  T.dir = c => (nl ? c.replace(/E/g, 'O').replace(/S/g, 'Z') : c); // compass letters
  // The texts in index.html.
  T.page = root => {
    if (!nl) return;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
    for (const n of nodes) { const text = n.data.trim(); if (/[a-z]{2}/i.test(text) && !n.parentNode.closest('script,style,[data-keep]')) n.data = n.data.replace(text, () => T(text)); }
    for (const a of ['placeholder', 'aria-label']) for (const e of root.querySelectorAll(`[${a}]`)) e.setAttribute(a, T(e.getAttribute(a)));
  };
  document.documentElement.lang = lang;
  T.page(document.body);
})();
