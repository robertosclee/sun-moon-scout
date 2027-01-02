// The Sun at home page in Data: when the sun reaches your garden, terrace or window through the year, with the buildings around it.
(function () {
  'use strict';
  const E = Engine, P = Prefs, S = Shade, N = Almanac, { s, store } = App, { h, button, rows, note, num, dir, coords } = App.ui, DAY = 86400000, REACH = 400;
  const spots = store.get('sunSpots') || [], keep = () => store.set('sunSpots', spots); let picked = store.get('sunSpot') || 0;
  const here = q => Math.abs(q.lat - s.lat) < 2e-6 && Math.abs(q.lon - s.lon) < 2e-6, open = () => !!$('page').querySelector('.homesun'), $ = id => document.getElementById(id);
  const hours = x => `${Math.floor(x + 1 / 120)} ${T('h')} ${String(Math.round(x * 60) % 60).padStart(2, '0')}`;

  // ---- The buildings around a spot, kept for this session ----
  const known = new Map(); // spot -> the walls, 'busy' or 'failed'
  const key = q => q.lat.toFixed(6) + ',' + q.lon.toFixed(6);
  function walls(q) {
    const k = key(q), got = known.get(k); if (got) return got; known.set(k, 'busy');
    App.buildingsAround(q.lat, q.lon, REACH).then(w => known.set(k, w), () => known.set(k, 'failed')).then(() => { if (open()) App.ui.redraw(true); }); return 'busy';
  }
  // Hills are known only for the pin.
  const land = q => (App.hills.line && App.hills.top.alt > 1 && Math.hypot(q.lat - s.lat, q.lon - s.lon) < 0.01 ? App.hills.line : null);

  // ---- The year, worked out in small steps ----
  let year = null, yearKey = '', job = 0;
  function compute(q, line, show) {
    const y = E.parts(new Date(s.t), s.tz).year, k = [key(q), JSON.stringify([q.window, q.face, q.high, q.things]), y, !!land(q), Array.isArray(known.get(key(q)))].join(); if (k === yearKey) return show(year); yearKey = k;
    const mine = ++job, days = []; for (let t = Date.UTC(y, 0, 4, 12); t < Date.UTC(y + 1, 0, 1); t += 7 * DAY) days.push(N.dayOf(t, s.tz)); year = { days, columns: [], done: false };
    const step = () => { if (mine !== job) return; const until = performance.now() + 14; while (year.columns.length < days.length && performance.now() < until) year.columns.push(S.column(line, days[year.columns.length], q)); year.done = year.columns.length === days.length; show(year); if (!year.done) setTimeout(step, 4); }; step();
  }
  let COLOR; Look.each(() => { COLOR = Look.pick(['#131b2b', '#566889', '#ffc44d'], ['#dfe5ef', '#9fb0cb', '#ffb52e']); });
  function chart(canvas, y) {
    const r = Math.min(3, window.devicePixelRatio || 1), w = canvas.clientWidth, H = canvas.clientHeight; if (!w) return; canvas.width = w * r; canvas.height = H * r; const g = canvas.getContext('2d'), L = 34, B = 20, W = w - L, high = H - B, n = y.days.length, slots = 1440 / S.SLOT; g.scale(r, r);
    g.fillStyle = COLOR[0]; g.fillRect(L, 0, W, high);
    y.columns.forEach((c, i) => { const a = L + W * i / n, b = L + W * (i + 1) / n; for (let k = 0; k < c.slots.length;) { let e = k; while (e < c.slots.length && c.slots[e] === c.slots[k]) e++; if (c.slots[k]) { g.fillStyle = COLOR[c.slots[k]]; g.fillRect(a, high - high * Math.min(slots, e) / slots, b - a + 0.4, high * (Math.min(slots, e) - k) / slots + 0.4); } k = e; } });
    g.font = '11px system-ui,Roboto,sans-serif'; g.fillStyle = Look.dim; g.strokeStyle = Look.faint; g.textBaseline = 'middle'; g.textAlign = 'right';
    for (let k = 3; k < 24; k += 3) { const at = high - high * k / 24; g.beginPath(); g.moveTo(L, at); g.lineTo(w, at); g.stroke(); g.fillText(P.clock === '24' ? k + ':00' : P.hour(k), L - 4, at); }
    g.textAlign = 'center'; const jan = new Date(y.days[0][0]).getTime(); for (let m = 0; m < 12; m++) g.fillText(new Intl.DateTimeFormat(T.locale, { month: 'narrow', timeZone: 'UTC' }).format(Date.UTC(2027, m, 15)), L + W * (m + 0.5) / 12, H - 8);
    const now = App.day, x = L + W * Math.max(0, Math.min(1, (now[0] - jan) / (n * 7 * DAY) + 0.5 / n)), v = high - high * (s.t - now[0]) / (now[1] - now[0]); g.strokeStyle = Look.now; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, high); g.stroke(); g.fillStyle = Look.now; g.beginPath(); g.arc(x, v, 4, 0, 7); g.fill();
  }

  // ---- The page ----
  const name = q => q.name || T(q.window ? 'Window' : 'Garden or terrace');
  function add(window) { spots.push({ name: '', window, lat: s.lat, lon: s.lon, ground: s.ground, above: 0, high: window ? 1.5 : 0.5, face: s.lat < 0 ? 0 : 180, things: [] }); picked = spots.length - 1; store.set('sunSpot', picked); keep(); App.ui.redraw(true); }
  const field = (label, value, set, unit) => { const i = h('input'); i.type = 'number'; i.inputMode = 'decimal'; i.step = 'any'; i.value = value; i.onchange = () => { const v = parseFloat(i.value); if (Number.isFinite(v)) { set(v); keep(); App.ui.redraw(true); } }; return h('label', '', document.createTextNode(T(label)), h('span', '', i, document.createTextNode(' ' + unit))); };
  const metres = m => +P.toLength(m).toFixed(1);
  function towards(value, set) { const c = h('select'); for (let a = 0; a < 360; a += 22.5) { const o = h('option', '', document.createTextNode(T.dir(E.compass(a)))); o.value = a; c.append(o); } c.value = value; c.onchange = () => { set(+c.value); keep(); App.ui.redraw(true); }; return c; }
  App.addPage('homesun', { name: 'Sun at home', time: true, draw(box) {
    const wrap = h('div', 'homesun'); box.append(wrap); wrap.append(h('p', '', 'See which hours your garden, terrace or window gets sun through the year. Buildings around it count.'));
    const make = () => h('div', 'row', button(spots.length ? '' : 'primary', () => add(false), 'Garden or terrace at the pin'), button(spots.length ? '' : 'primary', () => add(true), 'Window at the pin'), button('', () => App.setView('map'), 'Move the pin on the map'));
    if (!spots.length) { wrap.append(note('First put the red pin on the exact spot. Satellite with names is the best map for that. For a window, put the pin on the house, near the window.'), make()); return; }
    if (!spots[picked]) picked = 0; const q = spots[picked], pick = h('div', 'filters');
    spots.forEach((x, i) => { const b = button('', () => { picked = i; store.set('sunSpot', i); App.ui.redraw(true); }, document.createTextNode(name(x))); b.setAttribute('aria-pressed', i === picked); pick.append(b); }); wrap.append(pick);
    const w = walls(q), list = Array.isArray(w) ? w : [], line = S.around(list, q, land(q)), title = h('h2', 'title', document.createTextNode(name(q))); wrap.append(title);
    const at = S.state(line, q, s.t), day = App.day, sun = S.day(line, day[0], day[1], q), total = sun.reduce((a, x) => a + x[1] - x[0], 0) / 3600000;
    wrap.append(h('p', 'answer' + (at === S.SUN ? ' yes' : ''), h('b', '', document.createTextNode(`${App.hm(s.t)}: ${T(at === S.SUN ? 'in the sun' : at === S.SHADE ? 'in the shade' : 'the sun is down')}`)), h('br'), document.createTextNode(`${App.date(s.t, { day: 'numeric', month: 'long' })}: ` + (sun.length ? T('sun {0}, together {1}', sun.map(x => `${App.hm(x[0])} – ${App.hm(x[1])}`).join(', '), hours(total)) : T('no sun on this day')))));
    if (w === 'busy') wrap.append(note('Loading the buildings…')); if (w === 'failed') wrap.append(note('The buildings did not load, so only hills count.'), h('div', 'row', button('', () => { known.delete(key(q)); App.ui.redraw(true); }, 'Try again')));
    if (!q.window && list.some(b => b.high > q.high && S.within(b))) wrap.append(h('p', 'answer warn', 'This spot lies inside a building on the map, so it stays in the shade. Move the pin and make a new spot, or choose a height above the roof.'));
    if (Array.isArray(w) && !list.length) wrap.append(note('No buildings are known here.'));
    const c = h('canvas', 'homeYear'), table = h('div'), legend = h('p', 'homeLegend', ...[[2, 'Sun on this spot'], [1, 'Shade'], [0, 'Sun is down']].map(([i, t]) => { const k = h('i'); k.style.background = COLOR[i]; return h('span', '', k, t); })); c.setAttribute('role', 'img'); c.setAttribute('aria-label', T('Sun on this spot through the year'));
    wrap.append(h('h2', '', 'Through the year'), legend, c, table);
    c.onclick = e => { const b = c.getBoundingClientRect(), i = Math.floor((e.clientX - b.left - 34) / (b.width - 34) * year.days.length), d = year.days[Math.max(0, Math.min(year.days.length - 1, i))], f = 1 - (e.clientY - b.top) / (b.height - 20); if (f >= 0 && f <= 1) App.setTime(Math.round((d[0] + f * (d[1] - d[0])) / 300000) * 300000); };
    compute(q, line, y => {
      if (!c.isConnected && y.columns.length > 1) return; requestAnimationFrame(() => chart(c, y)); if (!y.done) return;
      const months = Array.from({ length: 12 }, (_, m) => { const l = y.columns.filter(x => E.parts(new Date(x.start + DAY / 2), s.tz).month === m + 1); return l.reduce((a, x) => a + x.sun, 0) / l.length; });
      table.textContent = ''; table.append(note('Tap the chart to go to that day and time.'), h('h2', '', 'Hours of sun a day, when it is clear'), rows(...months.map((v, m) => [new Intl.DateTimeFormat(T.locale, { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2027, m, 15)), hours(v)])));
    });
    // What it is and what stands around it
    const called = h('input'); called.type = 'text'; called.maxLength = 40; called.value = q.name; called.placeholder = name(q); called.onchange = () => { q.name = called.value.trim(); keep(); App.ui.redraw(true); };
    const form = h('div', 'homeForm', h('label', '', document.createTextNode(T('Name')), called), field('Height above the ground', metres(q.high), v => { q.high = Math.max(0, P.fromLength(v)); }, P.lengthUnit())); if (q.window) form.append(h('label', '', document.createTextNode(T('It looks out to the')), towards(q.face, v => { q.face = v; })));
    wrap.append(h('h2', '', 'This spot'), form, q.window ? note('Each floor is about 3 m. The app takes the wall of the house that faces that way.') : '');
    wrap.append(h('h2', '', 'Trees, walls and fences'), note('They are not on the map. Add the ones that matter, seen from the spot.'));
    q.things.forEach((o, i) => wrap.append(h('div', 'homeForm thing', h('label', '', document.createTextNode(T('Direction')), towards(o.az, v => { o.az = v; })), field('Distance', metres(o.far), v => { o.far = Math.max(0.3, P.fromLength(v)); }, P.lengthUnit()), field('Height', metres(o.high), v => { o.high = Math.max(0, P.fromLength(v)); }, P.lengthUnit()), field('Width', metres(o.wide), v => { o.wide = Math.max(0.1, P.fromLength(v)); }, P.lengthUnit()), button('', () => { q.things.splice(i, 1); keep(); App.ui.redraw(true); }, 'Remove'))));
    wrap.append(h('div', 'row', button('', () => { q.things.push({ az: s.lat < 0 ? 0 : 180, far: 8, high: 5, wide: 4 }); keep(); App.ui.redraw(true); }, 'Add a tree, wall or fence')),
      h('div', 'row', button('', () => { App.setPin(q.lat, q.lon); App.setView('city'); }, 'See the shadows in 3D'), button('', () => { App.setPin(q.lat, q.lon); App.setView('map'); }, 'Show on the map'), button('', () => { spots.splice(picked, 1); picked = 0; keep(); App.ui.redraw(true); }, 'Remove this spot')), h('h2', '', 'Another spot'), make(),
      note('The buildings come from OpenStreetMap, as plain blocks: a sloping roof counts as flat, and a missing height is guessed. The ground is taken as level. Spots stay on this phone.'));
  } }, 'solar');
})();
