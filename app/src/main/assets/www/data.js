// The Data screen: tables for the sun, moon, Milky Way, photo moments, places and weather.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine, N = Almanac, P = Prefs, { s, store } = App, DAY = 86400000, MIN = 60000;

  // ---- Small helpers ----
  function h(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of kids) if (k != null && k !== false) e.append(typeof k === 'string' ? T(k) : k); return e; }
  const button = (cls, run, ...kids) => { const b = h('button', cls, ...kids); b.type = 'button'; b.onclick = run; return b; };
  const num = (x, d) => (x < 0 ? '−' : '') + T.dec(x, d);
  const signed = (x, d) => (x < 0 ? '−' : '+') + T.dec(x, d);
  const az = x => T.dec(P.az(x) + 0.5 / 10 ** P.dp() >= 360 ? 0 : P.az(x), P.dp()) + '°', dir = x => `${az(x)} ${T.dir(E.compass(P.az(x)))}`, pct = x => Math.round(x * 100) + '%';
  const day = t => App.date(t, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), when = t => (t ? `${day(t)}, ${App.hm(t)}` : T('none'));
  function span(x) { const n = Math.round(Math.abs(x) / 1000), a = Math.floor(n / 3600), b = Math.floor(n / 60) % 60, c = String(n % 60).padStart(2, '0'); return (a ? `${a}${T('h')} ${String(b).padStart(2, '0')}m ` : b ? `${b}m ` : '') + c + 's'; }
  const change = x => (Math.round(x / 1000) < 0 ? '−' : '+') + span(x);
  const away = t => { if (!t) return ''; const m = Math.round((t - s.t) / MIN), a = Math.abs(m); return `${m < 0 ? '−' : '+'}${Math.floor(a / 60)}${T('h')} ${String(a % 60).padStart(2, '0')}m`; };
  // A term with an explanation is a button that opens it.
  const term = name => (Explain.has(name) ? button('term', () => showTerm(name), name) : name);
  function showTerm(name) { const [title, text] = Explain.get(name); $('explainTitle').textContent = title; $('explainText').textContent = ''; for (const p of text.split('\n')) $('explainText').append(h('p', '', p)); $('explain').showModal(); }
  $('explainAll').onclick = () => { $('explain').close(); App.openPage('explain'); };
  const rows = (...list) => { const t = h('table', 'kv'); for (const r of list) if (r) { const tr = t.insertRow(); tr.append(h('th', '', term(r[0]))); const td = h('td', '', String(r[1])); if (r[2]) td.append(h('small', '', r[2])); tr.append(td); } return t; };
  const note = text => h('p', 'note', text);
  function moonIcon(angle, size) {
    const c = h('canvas', 'moonIcon'), r = 2; c.width = c.height = size * r; c.style.width = c.style.height = size + 'px';
    Sky.moon(c.getContext('2d'), size * r / 2, size * r / 2, size * r / 2 - 2, s.lat < 0 ? 360 - angle : angle); return c;
  }
  const goTo = t => () => App.setTime(t);

  // Long tables fill in small steps, so the screen keeps reacting. A new job stops the old one.
  let job = 0;
  function fill(items, work, order) {
    const mine = ++job, queue = order || items.map((_, i) => i); let i = 0;
    const step = () => {
      if (mine !== job) return;
      const end = performance.now() + 14;
      while (i < queue.length && performance.now() < end) work(items[queue[i]], queue[i++]);
      if (i < queue.length) setTimeout(step, 4);
    };
    step();
  }
  const cache = new Map();
  function cached(kind, id, make) {
    const k = [kind, s.lat, s.lon, s.ground, s.above, s.seaView, id].join('|');
    if (!cache.has(k)) { if (cache.size > 6000) cache.clear(); cache.set(k, make()); }
    return cache.get(k);
  }

  // ---- Pages ----
  const three = (heads, spots) => {
    const t = h('table', 'three'), add = (name, f, cls) => { const tr = t.insertRow(); if (cls) tr.className = cls; tr.append(h('th', '', term(name))); for (const x of spots) tr.append(h('td', '', x ? f(x) : '–')); };
    const tr = t.insertRow(); tr.append(h('th')); for (const x of heads) tr.append(h('th', '', term(x)));
    add('Time', x => App.hm(x.t), 'big'); add('From now', x => away(x.t), 'dim'); add('Direction', x => az(x.az)); add('Height', x => num(x.alt, P.dp()) + '°');
    return t;
  };
  const list = items => { const box = h('div', 'timeline'); for (const x of items) box.append(button(x.kind, goTo(x.t), h('i'), h('span', '', x.name), h('b', '', App.hm(x.t)))); return box; };

  // The real rise and set over the hills, when there are any.
  function landRows() {
    const top = App.hills.top; if (top.alt < 0.3) return ''; const of = body => { const x = App.hills.day(body); return x.parts.length ? x.parts.map(([a, b]) => `${App.hm(a)} – ${App.hm(b)}`).join(', ') : T('Not today'); };
    return h('div', '', h('h2', '', 'With the hills around'), rows(['Sun in sight', of('Sun')], ['Moon in sight', of('Moon')], ['Highest land', num(top.alt, 1) + '°', T('toward {0}', dir(top.az))]), note('Trees and buildings are not counted, and close to a steep slope it can be a few minutes off.'));
  }

  // What is going on right now, in plain sentences.
  const SIDES = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  function story(d, next, len, ph) {
    const sun = E.position('Sun', new Date(s.t), s), moon = E.position('Moon', new Date(s.t), s), e = App.ev, side = q => T(SIDES[Math.round(q.az / 45) % 8]), high = q => Math.round(q.alt);
    const later = N.riseSet(d[0], next[1], s), first = list => list.find(t => t > s.t), out = [], a = sun.alt;
    const set = first(later.sunset), rise = first(later.sunrise), mset = first(later.moonset), mrise = first(later.moonrise);
    if (sun.up) out.push(T('The sun is in the {0}, {1}° above the horizon.', side(sun), high(sun)) + (set ? ' ' + T('It sets at {0}.', App.hm(set)) : '') + (a > 6 ? '' : ' ' + T('It is golden hour: the light is warm and soft.')));
    else out.push(T(a > -6 ? 'The sun is just below the horizon. It is still light enough to see well.' : a > -12 ? 'The sun is down. There is a last glow, and the bright stars are out.' : a > -18 ? 'The sun is down. It is almost fully dark.' : 'It is night, and as dark as it gets.') + (rise ? ' ' + T('The sun rises at {0}.', App.hm(rise)) : ''));
    const look = T('It is {0} lit and {1}.', pct(ph.lit), T(ph.angle < 180 ? 'growing' : 'shrinking'));
    out.push((moon.up ? T('The moon is in the {0}, {1}° above the horizon.', side(moon), high(moon)) + (mset ? ' ' + T('It sets at {0}.', App.hm(mset)) : '') : T('The moon is below the horizon.') + (mrise ? ' ' + T('It rises at {0}.', App.hm(mrise)) : '')) + ' ' + look);
    const more = len - N.dayLength(N.dayOf((d[0] + d[1]) / 2 - DAY, s.tz), s);
    if (Math.abs(more) >= 1000) out.push(T(more > 0 ? 'This day is {0} longer than yesterday.' : 'This day is {0} shorter than yesterday.', span(more)));
    return out;
  }

  // The moments of the day that people plan for, to choose from.
  function sunToCalendar(d, e) {
    const t = N.twilights(d, s), part = (name, a, b) => a && b && b > a && { title: T(name), t: a, end: b }; if (e.sunrise && e.sunset) App.toCalendar([{ title: T('Sunset'), t: e.sunset }, { title: T('Sunrise'), t: e.sunrise }, part('Golden hour in the evening', t.goldenEndPm, t.blueEndPm), part('Blue hour in the evening', t.blueEndPm, t.blueStartPm), part('Golden hour in the morning', t.blueEndAm, t.goldenEndAm), e.moonrise && { title: T('Moonrise'), t: e.moonrise }].filter(Boolean), 1);
    else App.toast(T('The sun does not rise or set on this day.'));
  }

  const pages = {
    today: { name: 'Today', time: true, draw(box) {
      const d = App.day, next = N.dayOf((d[0] + d[1]) / 2 + DAY, s.tz), e = App.ev, ph = E.moonPhase(new Date(s.t)), len = N.dayLength(d, s);
      const first = [['Comes up', e.moonrise], ['Goes down', e.moonset]].sort((a, b) => (a[1] || Infinity) - (b[1] || Infinity));
      box.append(h('div', 'story', ...story(d, next, len, ph).map(x => h('p', '', x))),
        h('div', 'cards',
          h('div', 'card', h('h3', 'sunText', 'Sun'), rows(['Sunrise', App.hm(e.sunrise)], ['Sunset', App.hm(e.sunset)], ['Length', `${Math.floor(len / 3600000)}${T('h')} ${String(Math.floor(len / MIN) % 60).padStart(2, '0')}m`])),
          h('div', 'card', h('h3', 'moonText', 'Moon'), rows(...first.map(x => [x[0], App.hm(x[1])]), ['Age', T('{0} days', T.dec(N.moonAge(s.t), 1))], ['Lit', pct(ph.lit)]), h('p', 'center', ph.name))), landRows(), h('div', 'row', button('', () => App.shareMoment(), 'Share this moment'), button('', () => sunToCalendar(d, e), 'Add to my calendar')),
        App.charts.day(), h('h2', '', day(s.t)), list(N.timeline(d, s)), h('h2', '', day((next[0] + next[1]) / 2)), list(N.timeline(next, s)),
        note('Twilight: sun 6° (civil), 12° (nautical) and 18° (astronomical) below the horizon. Blue hour: 8° to 4° below. Golden hour: 4° below to 6° above. Other apps can use other limits.'));
    } },
    explain: { name: 'Explain', draw(box) {
      box.append(h('p', 'note', 'Tap a question. In the other lists, tap any word with a dotted line under it.'));
      for (const [topic, items] of Explain.topics()) {
        box.append(h('h2', '', topic));
        for (const [title, text] of items) { const d = h('details', '', h('summary', '', title)); for (const p of text.split('\n')) d.append(h('p', '', p)); box.append(d); }
      }
    } },
    sun: { name: 'Sun', time: true, draw(box) {
      const x = N.sunDetails(s.t, App.day, s, s.tz), t = x.twilights, r = (a, b) => (a || b ? `${App.hm(a)} – ${App.hm(b)}` : T('none')), q = E.position('Sun', new Date(s.t), s), eq = Math.round(Math.abs(x.equation) * 60);
      box.append(
        three(['Sunrise', 'Sunset', 'Highest'], [x.rise, x.set, x.noon]), App.charts.day('Sun'),
        h('h2', '', T('Now, {0}', App.hm(s.t))), rows(['Direction', dir(q.az)], ['Height', num(q.alt, P.dp()) + '°'], ['Shadow of a 1 m stick', q.alt > 0.5 ? T.dec(1 / Math.tan(q.alt * Math.PI / 180), 1) + ' m' : T('none')]),
        h('h2', '', 'Day length'), rows(['Today', span(x.length)], ['Against yesterday', change(x.vsYesterday)], ['Against the December solstice', change(x.vsDecember)], ['Against the June solstice', change(x.vsJune)]), App.charts.length(),
        h('h2', '', 'Twilight'), rows(['Astronomical', r(t.astronomicalAm, t.nauticalAm), r(t.nauticalPm, t.astronomicalPm)], ['Nautical', r(t.nauticalAm, t.civilAm), r(t.civilPm, t.nauticalPm)], ['Civil', r(t.civilAm, x.rise && x.rise.t), r(x.set && x.set.t, t.civilPm)], ['Blue hour', r(t.blueStartAm, t.blueEndAm), r(t.blueEndPm, t.blueStartPm)], ['Golden hour', r(t.blueEndAm, t.goldenEndAm), r(t.goldenEndPm, t.blueEndPm)]),
        h('h2', '', 'More'), rows(['Solar midnight', when(x.midnight.t), num(x.midnight.alt, P.dp()) + '°'], ['Equation of time', `${x.equation < 0 ? '−' : '+'}${Math.floor(eq / 60)}:${String(eq % 60).padStart(2, '0')}`], ['Declination', num(x.declination, P.dp()) + '°'], ['Distance', P.far('Sun', x.km)], ['Next closest to the sun', when(x.perihelion.t), P.far('Sun', x.perihelion.km)], ['Next farthest from the sun', when(x.aphelion.t), P.far('Sun', x.aphelion.km)]),
        h('h2', '', 'Next solar eclipses'), rows(['Seen from here', when(x.eclipses.here.t), `${T(x.eclipses.here.kind)}, ${T('{0} covered', pct(x.eclipses.here.covered))}`], ['Partial, somewhere', when(x.eclipses.partial)], ['Annular, somewhere', when(x.eclipses.annular)], ['Total, somewhere', when(x.eclipses.total)]),
        h('div', 'row', button('', () => App.openPage('eclipses'), 'Where to see a total eclipse')),
        note('Never look at the sun without proper eclipse glasses.'));
    } },
    moon: { name: 'Moon', time: true, draw(box) {
      const x = N.moonDetails(s.t, App.day, s), q = E.position('Moon', new Date(s.t), s);
      box.append(
        three(['Moonrise', 'Moonset', 'Highest'], [x.rise, x.set, x.top]), App.charts.day('Moon'),
        h('div', 'phase', moonIcon(x.phase.angle, 72), h('div', '', h('b', '', x.phase.name), h('span', '', T('{0} lit, {1} days old', pct(x.phase.lit), T.dec(x.age, 1))))),
        h('h2', '', T('Now, {0}', App.hm(s.t))), rows(['Direction', dir(q.az)], ['Height', num(q.alt, P.dp()) + '°'], ['Distance', P.far('Moon', x.km)], ['Declination', num(x.declination, P.dp()) + '°']),
        h('h2', '', 'Coming up'), rows(['New moon', when(x.nextNew)], ['Full moon', when(x.nextFull)], ['Lowest point', when(x.low.t), num(x.low.alt, P.dp()) + '°'], ['Farthest (apogee)', when(x.apogee.t), P.far('Moon', x.apogee.km)], ['Closest (perigee)', when(x.perigee.t), P.far('Moon', x.perigee.km)]),
        App.charts.lit(), h('h2', '', 'Next lunar eclipses'), rows(['Penumbral', when(x.eclipses.penumbral)], ['Partial', when(x.eclipses.partial)], ['Total', when(x.eclipses.total)]),
        note('Distances are from the centre of the Earth. Eclipses may be below your horizon; Photo lists the ones you can see.'));
    } },
    milky: { name: 'Milky Way', time: true, draw(box) {
      const x = N.milkyWay(s.t, App.day, s), w = x.window;
      box.append(
        h('h2', '', T('Now, {0}', App.hm(s.t))), rows(['Centre, direction', dir(x.core.az)], ['Centre, height', num(x.core.alt, P.dp()) + '°'], ['Visible now', T(x.visible ? 'Yes' : x.core.alt < N.CORE_MIN ? 'No, too low' : 'No, not dark enough')], ['Highest point of the band', num(x.band.alt, P.dp()) + '°', T('toward {0}', az(x.band.az))]),
        App.charts.milky(), h('h2', '', 'Centre of the Milky Way'), rows(['Rises', App.hm(x.rise && x.rise.t), x.rise && az(x.rise.az)], ['Sets', App.hm(x.set && x.set.t), x.set && az(x.set.az)], ['Visible tonight', w ? `${App.hm(w.start)} – ${App.hm(w.end)}` : T('no')], w && ['Moon in the sky', w.moonShare < 0.05 ? T('No, good') : T('{0} of the time', pct(w.moonShare)), T('{0} lit', pct(w.lit))]),
        h('div', 'row', button('', () => App.openPage('dark'), 'How dark is it here?')),
        note(T('Visible means at least {0}° up while the sky is fully dark (sun 18° below the horizon). You also need a place without city light. The Sky and Live views draw the band at night.', N.CORE_MIN)));
    } },
    photo: { name: 'Photo', draw(box) {
      const names = { super: 'Supermoon', full: 'Full moon', crescent: 'Crescent moon', milkyway: 'Milky Way', eclipse: 'Eclipses' }, off = new Set(store.get('photoOff') || []), d0 = App.day, found = [], count = h('b', '', '0'), out = h('div', 'photos'), state = h('span', '', ' searching the next 12 months…');
      const kind = o => (o.kind === 'lunar' || o.kind === 'solar' ? 'eclipse' : o.kind);
      const show = () => {
        const list = found.filter(o => !off.has(kind(o))).sort((a, b) => a.start - b.start); count.textContent = list.length; out.textContent = '';
        for (const o of list) {
          const title = o.kind === 'lunar' ? T('Lunar eclipse, {0}', T(o.type)) : o.kind === 'solar' ? T('Solar eclipse, {0}', T(o.type)) : o.kind === 'milkyway' ? T('Milky Way centre') : T('{0} at ' + o.part, T(names[o.kind]));
          const sub = o.kind === 'milkyway' ? 'Dark sky without moonlight' : o.kind === 'solar' ? T('{0} covered', pct(o.covered)) : o.kind === 'lunar' ? '' : 'Low in a coloured sky';
          out.append(button('photo', () => { App.setTime((o.start + o.end) / 2); App.setView('sky'); App.face(o.kind === 'solar' ? 'Sun' : o.kind === 'milkyway' ? N.milkyWay(s.t, App.day, s).core : 'Moon'); }, o.kind === 'milkyway' ? h('i', 'band') : moonIcon(o.angle, 44), h('span', '', h('b', o.kind === 'super' ? 'hot' : '', title), sub && T(sub), h('small', '', `${day(o.start)}, ${App.hm(o.start)} – ${App.hm(o.end)}`))));
        }
      };
      const filters = h('div', 'filters');
      for (const [k, n] of Object.entries(names)) { const b = button('', () => { off.has(k) ? off.delete(k) : off.add(k); b.setAttribute('aria-pressed', !off.has(k)); store.set('photoOff', [...off]); show(); }, n); b.setAttribute('aria-pressed', !off.has(k)); filters.append(b); }
      box.append(h('div', 'row', button('', () => App.openPage('tools'), 'Photo tools')), h('p', 'count', count, state), filters, out, note(T('A low moon is 0° to 10° up while the sun is within 6° of the horizon. A supermoon is a full moon nearer than {0}.', P.far('Moon', N.SUPERMOON_KM))));
      const days = Array.from({ length: 365 }, (_, i) => i), tz = s.tz;
      found.push(...cached('eclipses', d0[0], () => N.eclipsesHere(d0[0], d0[0] + 365 * DAY, s))); show();
      let last = performance.now();
      fill(days, i => {
        const d = N.dayOf((d0[0] + d0[1]) / 2 + i * DAY, tz), got = cached('photo', d[0], () => N.opportunitiesOn(d, s)); found.push(...got);
        if (i === 364) { state.textContent = T(' in the next 12 months'); show(); } else if (got.length && performance.now() - last > 700) { last = performance.now(); show(); }
      });
    } },
    sunYear: { name: 'Sun, year', list: true, year: true, draw(box) { yearTable(box, ['Day', 'Rise', 'Set', 'Length', 'Change'], 'sunRow', (r, tag) => [App.hm(r.rise), App.hm(r.set), span(r.length), change(r.change)], N.seasonDays); } },
    sunDay: { name: 'Sun, day', list: true, draw(box) { dayTable(box, 'Sun', 'Shadow', r => (r.alt > 0.5 ? '1 : ' + T.dec(1 / Math.tan(r.alt * Math.PI / 180), 1) : '–')); box.append(note('Shadow: length of the shadow of something 1 m tall, in metres.')); } },
    moonYear: { name: 'Moon, year', list: true, year: true, draw(box) {
      yearTable(box, ['Day', 'Rise', 'Set', 'Lit', ''], 'moonRow', r => [App.hm(r.rise), App.hm(r.set), pct(r.lit) + (r.angle < 180 ? ' ↑' : ' ↓'), moonIcon(r.angle, 26)], (year, tz) => {
        const out = {}; for (const q of N.moonPhases(Date.UTC(year, 0, 1) - DAY, 52)) out[E.dateStr(q.t, tz)] = q.name; return out;
      });
    } },
    moonDay: { name: 'Moon, day', list: true, draw(box) { dayTable(box, 'Moon', 'Lit', r => T.dec(r.lit * 100, 1) + '%'); } },
    phases: { name: 'Moon phases', draw(box) {
      const out = h('div', 'photos');
      for (const q of N.moonPhases(App.day[0], 52)) out.append(button('photo', goTo(q.t), moonIcon(q.angle, 44), h('span', '', h('b', q.superMoon ? 'hot' : '', q.name), when(q.t), h('small', '', P.far('Moon', q.km)))));
      box.append(out);
    } },
    places: { name: 'Places', named: () => true, draw: drawPlaces },
    weather: { name: 'Weather', time: true, weather: true, draw(box) {
      const [a, b] = App.wxText(), w = App.wxAt(s.t); box.append(h('h2', '', a), h('p', '', b)); if (!w) return; box.append(...App.charts.weather(w.t - 6 * 3600000, w.t + 42 * 3600000));
      const i = App.wx.indexOf(w), t = h('table', 'grid'), head = t.insertRow(); let now = null;
      for (const x of ['Time', 'Sky', P.tempUnit(), 'Low', 'Mid', 'High', 'Rain', 'Wind']) head.append(h('th', '', term(x)));
      for (const x of App.wx.slice(Math.max(0, i - 6), i + 30)) {
        const tr = t.insertRow(); if (x === w) { tr.className = 'sel'; now = tr; } const v = E.skyVerdict(x);
        for (const c of [App.hm(x.t), v ? 100 - v.score + '%' : '–', P.degrees(x.temp), x.low, x.mid, x.high, x.rain, P.wind(x.wind)]) tr.append(h('td', '', String(c ?? '–')));
        tr.onclick = goTo(x.t);
      }
      box.append(t, note(T('Sky: our estimate of the chance of a clear view. Low, mid and high: cloud cover in %. Rain: chance in %. Wind in {0}. Source: Open-Meteo.', P.windUnit())));
    } }
  };

  const dayName = new Intl.DateTimeFormat(T.locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }), ymd = d => [d[0], d[1] - 1, d[2]];
  function yearTable(box, heads, kind, cells, marks) {
    const year = E.parts(new Date(s.t), s.tz).year, tz = s.tz, days = N.yearDays(year, tz), tag = marks(year, tz), o = E.parts(new Date(s.t), tz);
    const step = n => () => App.setDate(year + n, o.month, Math.min(o.day, 28));
    box.append(h('div', 'yearNav', button('', step(-1), '‹'), h('b', '', String(year)), button('', step(1), '›')));
    const t = h('table', 'grid'), head = t.insertRow(), list = []; for (const x of heads) head.append(h('th', '', term(x)));
    const pad = n => String(n).padStart(2, '0');
    for (const d of days) {
      const tr = t.insertRow(), id = `${d[0]}-${pad(d[1])}-${pad(d[2])}`, th = h('th', '', dayName.format(Date.UTC(...ymd(d))));
      if (tag[id]) { tr.classList.add('tag'); th.prepend(h('b', tag[id] === 'Supermoon' ? 'hot' : '', tag[id])); }
      tr.dataset.id = id; tr.append(th); for (let i = 1; i < heads.length; i++) tr.append(h('td')); tr.onclick = () => App.setDate(...d); list.push(tr);
    }
    box.append(t); const at = days.findIndex(d => d[1] === o.month && d[2] === o.day);
    mark('center');
    // The chosen day first, then outward.
    const order = days.map((_, i) => i).sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
    fill(days, (d, i) => { const r = cached(kind, d.join('-') + tz, () => N[kind](d, s, tz)); cells(r).forEach((c, k) => { list[i].cells[k + 1].textContent = ''; list[i].cells[k + 1].append(c); }); }, order);
  }
  function mark(scroll) {
    const id = E.dateStr(s.t, s.tz); let row = null;
    for (const tr of $('page').querySelectorAll('tr[data-id]')) { const on = tr.dataset.id === id; tr.classList.toggle('sel', on); if (on) row = tr; }
    if (row && scroll) row.scrollIntoView({ block: scroll });
  }
  function dayTable(box, body, last, cell) {
    const t = h('table', 'grid'), head = t.insertRow(); for (const x of ['Time', 'Direction', 'Height', last]) head.append(h('th', '', term(x)));
    let near = null, gap = Infinity;
    for (const r of N.dayRows(body, App.day, s, 15)) {
      const tr = t.insertRow(), th = h('th', '', App.hm(r.t)); if (r.name) { tr.classList.add('tag', r.kind); th.prepend(h('b', '', r.name)); } if (!r.up) tr.classList.add('low');
      tr.append(th); for (const c of [az(r.az), signed(r.alt, P.dp()) + '°', cell(r)]) tr.append(h('td', '', c)); tr.onclick = goTo(r.t);
      if (Math.abs(r.t - s.t) < gap) { gap = Math.abs(r.t - s.t); near = tr; }
    }
    box.append(h('h2', '', day(s.t)), t); if (near) near.classList.add('sel'); requestAnimationFrame(() => near && near.isConnected && near.scrollIntoView({ block: 'center' }));
  }

  // ---- Places ----
  const coords = P.place;
  // The saved places, in the order chosen in the settings.
  App.places = () => {
    const list = store.get('places') || [], near = p => App.map.distance([s.lat, s.lon], [p.lat, p.lon]);
    return list.sort(P.sort === 'near' ? (a, b) => near(a) - near(b) : P.sort === 'new' ? (a, b) => (b.added || 0) - (a.added || 0) : (a, b) => a.name.localeCompare(b.name));
  };
  function drawPlaces(box) {
    const list = App.places(), dip = E.horizonDip(s);
    const field = (label, key, lo, hi) => { const i = h('input'); i.type = 'number'; i.inputMode = 'numeric'; i.value = Math.round(P.toLength(s[key]) * 10) / 10; i.onchange = () => { const v = P.fromLength(parseFloat(i.value)); if (Number.isFinite(v)) s[key] = Math.max(lo, Math.min(hi, v)); App.placeChanged(); }; return h('label', '', label, h('span', '', i, document.createTextNode(' ' + P.lengthUnit()))); };
    const sea = h('input'); sea.type = 'checkbox'; sea.checked = s.seaView; sea.onchange = () => { s.seaView = sea.checked; App.placeChanged(); };
    box.append(h('div', 'card', h('h3', '', s.name || 'The pin on the map'), h('p', '', coords(s.lat, s.lon)), h('p', '', P.zoneText(s.t, s.tz)),
      h('div', 'fields', field('Ground above sea level', 'ground', -450, 9000), field('You above the ground', 'above', 0, 50000)), h('label', 'check', sea, 'Land around me drops to sea level (mountain top, coast)'),
      note(T('You are {0} above sea level.', P.metres(E.totalHeight(s))) + ' ' + (dip > 0.05 ? T('The horizon sits {0}° below level, so rise is earlier and set is later.', T.dec(dip, 1)) : T('The horizon is level.')) + ' ' + T('Buildings are not included.')),
      h('div', 'row', button('primary', savePlace, 'Save this place'))));
    box.append(h('h2', '', 'Saved places')); if (!list.length) box.append(h('p', '', 'None yet. Put the pin somewhere and save it here to compare rise and set times.'));
    const o = E.parts(new Date(s.t), s.tz);
    list.forEach(p => {
      const tz = E.timeZone(p.lat, p.lon), d = E.dayRange(o.year, o.month, o.day, tz), e = E.events(d[0], d[1], p), f = t => (t ? P.time(t, tz) : T('none'));
      const order = (a, b) => [[a, '↑'], [b, '↓']].sort((x, y) => (x[0] || Infinity) - (y[0] || Infinity)).map(x => f(x[0]) + ' ' + x[1]);
      box.append(h('div', 'place', button('', () => { Object.assign(s, { ground: p.ground, above: p.above, seaView: p.seaView }); App.go(p.lat, p.lon, p.name); App.setView('map'); }, h('span', '', h('b', '', p.name), h('small', '', coords(p.lat, p.lon)), h('small', '', P.zoneText(s.t, P.zoneFor(tz)))), h('span', 'sunText', ...order(e.sunrise, e.sunset).map(x => h('div', '', x))), h('span', 'moonText', ...order(e.moonrise, e.moonset).map(x => h('div', '', x)))),
        button('del', ev => { const b = ev.currentTarget; if (b.dataset.sure) { store.set('places', list.filter(x => x !== p)); draw(); } else { b.dataset.sure = 1; b.textContent = T('Remove?'); } }, '✕')));
    });
    if (list.length) box.append(note('Sun, then moon, in the local time of each place.'));
  }
  App.savePlace = savePlace;
  async function savePlace() {
    const lat = s.lat, lon = s.lon, dlg = $('placeDialog'); $('placeName').value = s.name; dlg.returnValue = ''; dlg.showModal();
    dlg.onclose = () => { if (dlg.returnValue !== 'save') return; const name = $('placeName').value.trim() || coords(lat, lon); store.set('places', [...(store.get('places') || []), { name, lat, lon, ground: s.ground, above: s.above, seaView: s.seaView, added: Date.now() }].sort((a, b) => a.name.localeCompare(b.name))); s.name = name; App.placeChanged(); draw(); };
    if (!s.name) try { const j = await App.getJson(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=12&accept-language=${T.lang}&lat=${lat}&lon=${lon}`); if (dlg.open && !$('placeName').value) $('placeName').value = j.name || ''; } catch (e) { /* the person can type a name */ }
  }

  // ---- Navigation and updates ----
  // Three screens are made of pages: Data, Charts and Eclipses. Each remembers its own page.
  const tabOf = k => pages[k].tab || 'data', tab = () => (App.paged(s.view) ? s.view : 'data'), on = { data: 'today', charts: 'cDay', eclipses: 'eclipses' }, open = () => App.paged(s.view);
  Object.assign(on, store.get('pages'));
  const now = () => pages[on[tab()]] || Object.values(pages).find(p => (p.tab || 'data') === tab());
  // The other scripts add their pages with this. after: the page it comes after.
  App.addPage = (key, page, after) => { const all = Object.entries(pages); all.splice(after ? all.findIndex(x => x[0] === after) + 1 : all.length, 0, [key, page]); for (const k of Object.keys(pages)) delete pages[k]; for (const [k, p] of all) pages[k] = p; };
  App.ui = { h, button, rows, note, term, num, km: P.km, az, dir, pct, day, span, coords, moonIcon, showTerm, redraw: keep => { if (open()) draw(keep); } };
  App.pageBack = () => { const p = now(); return !!p.back && p.back(); };
  let shownYear = null, timer = 0;
  function draw(keep) {
    const box = $('page'), top = keep ? box.scrollTop : 0, p = now(); clearTimeout(timer); timer = 0; job++; box.textContent = ''; shownYear = E.parts(new Date(s.t), s.tz).year + '|' + s.lat + s.lon + s.ground + s.above + s.seaView; p.draw(box);
    if (!p.list) box.scrollTop = top;
  }
  App.openPage = k => { const t = tabOf(k); on[t] = k; store.set('pages', on); if (s.view === t) { chips(); draw(); } else App.setView(t); };
  function chips() { for (const b of $('chips').children) { const sel = b.dataset.page === on[tab()]; b.setAttribute('aria-selected', sel); if (sel) b.scrollIntoView({ inline: 'center', block: 'nearest' }); } }
  function buildChips() {
    $('chips').textContent = ''; const mine = Object.entries(pages).filter(x => tabOf(x[0]) === tab()); $('chips').hidden = mine.length < 2;
    for (const [k, p] of mine) { const b = button('', () => App.openPage(k), p.name); b.dataset.page = k; b.setAttribute('role', 'tab'); $('chips').append(b); }
  }
  // A chart that is being dragged must stay where it is, so the page waits for the finger to leave.
  let late = false; Chart.released = () => { if (late) { late = false; if (open()) draw(true); } };
  const refresh = () => { timer = 0; if (Chart.dragging()) late = true; else draw(true); };
  App.watchers.push({
    place: () => { const p = now(); if (open() && p.named && p.named()) draw(true); },
    view: () => { if (open()) setTimeout(() => { if (open()) { buildChips(); chips(); draw(); } }); else job++; },
    weather: () => { if (open() && now().weather && !timer) timer = setTimeout(refresh, 50); },
    prefs: () => { cache.clear(); if (open()) draw(true); },
    day: () => {
      if (!open()) return; clearTimeout(timer);
      timer = setTimeout(() => { const y = E.parts(new Date(s.t), s.tz).year + '|' + s.lat + s.lon + s.ground + s.above + s.seaView; if (now().year && y === shownYear) { timer = 0; mark('nearest'); } else refresh(); }, 150);
    },
    time: () => { if (open() && now().time && !timer) timer = setTimeout(refresh, 200); }
  });
})();
