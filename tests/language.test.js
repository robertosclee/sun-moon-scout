const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const www = path.join(__dirname, '../app/src/main/assets/www'), NL = new Function(fs.readFileSync(path.join(www, 'nl.js'), 'utf8') + ';return NL;')();
const unquote = q => new Function('return ' + q)();

test('every sentence in the code has a Dutch text with the same places for numbers', () => {
  const missing = [];
  for (const f of ['app.js', 'data.js', 'eclipses.js', 'live.js', 'sky.js', 'charts.js', 'settings.js', 'tools.js', 'dates.js', 'maptools.js', 'city.js', 'skytools.js', 'solarpage.js', 'hills.js', 'alignpage.js', 'ahead.js', 'outlook.js', 'homesun.js', 'share.js', 'pickdate.js', 'glow.js', 'darkpage.js', 'tidepage.js', 'calendar.js', 'offline.js', 'vectormap.js', 'trippage.js', 'compare.js']) {
    const code = fs.readFileSync(path.join(www, f), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    for (const [q] of code.matchAll(/'(?:[^'\\\n]|\\.)*'/g)) {
      const text = unquote(q); if (/^[A-Z{][^=;<>()]*( |\.$)/.test(text) && /[a-z]{3}/.test(text) && !(text in NL) && !/[`$\]]/.test(text)) missing.push(f + ': ' + text);
    }
  }
  assert.deepEqual(missing, []);
  const holes = s => (s.match(/\{\d\}/g) || []).sort().join();
  for (const [en, nl] of Object.entries(NL)) assert.equal(holes(en), holes(nl), en);
});
test('every label and text in the page has a Dutch text', () => {
  const html = fs.readFileSync(path.join(www, 'index.html'), 'utf8').replace(/<head>[\s\S]*<\/head>|<svg[\s\S]*?<\/svg>|<script.*?<\/script>|<select[\s\S]*?<\/select>/g, '');
  const texts = [...html.matchAll(/>([^<>]*[a-z]{2}[^<>]*)</gi)].map(m => m[1].trim()).concat([...html.matchAll(/(?:placeholder|aria-label)="([^"]*)"/g)].map(m => m[1]));
  assert.deepEqual(texts.filter(t => !(t in NL)), []);
});
