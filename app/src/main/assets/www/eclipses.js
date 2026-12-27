// The Eclipses page: the list, one guide per eclipse, and its map.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine, X = Eclipse, { s, store, map } = App, { h, button, rows, note, num, km, az, dir, pct, day, span, coords } = App.ui;
  const DAY = 86400000, MIN = 60000, YEARS = 25;
  const TITLES = { Sun: { total: 'Total solar eclipse', annular: 'Ring-shaped solar eclipse', partial: 'Partial solar eclipse' }, Moon: { total: 'Total lunar eclipse', partial: 'Partial lunar eclipse', penumbral: 'Faint lunar eclipse' } };
  const title = e => T(TITLES[e.body][e.kind]), clock = t => (t ? Prefs.clockText(App.date(t, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })) : T('none'));
  const wrap = x => ((x + 540) % 360) - 180, spot = p => `${T.dec(p.lat, 1)}° ${p.lat < 0 ? T.dir('S') : 'N'}, ${T.dec(p.lon, 1)}° ${p.lon < 0 ? 'W' : T.dir('E')}`;
  let open = null, home = null, filter = store.get('eclipseFilter') || 'all', byLength = false;

  // ---- What the pin sees ----
  function here(e, p = s) {
    if (e.body === 'Sun') return X.local(e, p.lat, p.lon);
    const up = t => E.position('Moon', new Date(t), s).up, times = Array.from({ length: 25 }, (_, i) => e.begin + (e.end - e.begin) * i / 24), seen = times.filter(up);
    const full = e.kind === 'total' && [e.fullBegin, e.peak, e.fullEnd].filter(up).length;
    if (!seen.length) return { kind: 'none', covered: 0 };
    let max = e.peak; if (!up(max)) max = seen.reduce((a, b) => (Math.abs(b - e.peak) < Math.abs(a - e.peak) ? b : a));
    return { kind: e.kind, begin: e.begin, end: e.end, max, alt: E.position('Moon', new Date(max), s).alt, all: seen.length === 25, full, covered: e.covered, from: seen[0], to: seen[seen.length - 1], fullBegin: e.fullBegin, fullEnd: e.fullEnd, length: e.length };
  }
  const sees = (e, q) => q.kind !== 'none' && (e.body === 'Moon' || q.covered > 0.005);
  // 99.6% must not read as 100%, because only a full eclipse turns day into night.
  const cover = x => (x >= 1 ? '100%' : x > 0.99 ? T.dec(Math.min(99.9, Math.floor(x * 1000) / 10), 1) + '%' : pct(x));
  function short(e, q) {
    if (!sees(e, q)) return T('Not visible at your pin');
    if (e.body === 'Moon') return T(q.all ? 'Visible at your pin from start to end' : 'Partly visible at your pin');
    if (q.kind === 'total') return T('Total at your pin: dark for {0}', span(q.length));
    if (q.kind === 'annular') return T('Ring at your pin for {0}', span(q.length));
    return T('{0} covered at your pin, at {1}', cover(q.covered), App.hm(q.max));
  }

  // ---- The disc as it looks ----
  function drawDisc(c, e, t) {
    const r = 2, n = c.clientWidth || c.width / r; c.width = c.height = n * r; const g = c.getContext('2d'), q = X.look(e, t, s.lat, s.lon), R = n * r * (e.body === 'Sun' ? 0.24 : 0.3), O = n * r / 2;
    const off = Math.hypot(q.x, q.y), dark = e.body === 'Sun' && off <= q.size - 1; g.translate(O, O);
    if (e.body === 'Sun') {
      if (dark) { const k = g.createRadialGradient(0, 0, R * 0.95, 0, 0, R * 2); k.addColorStop(0, '#ffffffe0'); k.addColorStop(0.3, '#dfe8ff60'); k.addColorStop(1, '#dfe8ff00'); g.fillStyle = k; g.beginPath(); g.arc(0, 0, R * 2, 0, 7); g.fill(); }
      g.fillStyle = Sky.SUN; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
      g.fillStyle = '#0b1020'; g.beginPath(); g.arc(q.x * R, -q.y * R, q.size * R, 0, 7); g.save(); if (!dark) { g.clip(); g.beginPath(); g.arc(0, 0, R + 1, 0, 7); } g.fill(); g.restore();
    } else {
      g.fillStyle = '#e8eeff'; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill(); g.clip();
      const x = q.x * R, y = -q.y * R, k = g.createRadialGradient(x, y, q.size * R, x, y, q.outer * R); k.addColorStop(0, '#10151fb0'); k.addColorStop(1, '#10151f00');
      g.fillStyle = k; g.beginPath(); g.arc(x, y, q.outer * R, 0, 7); g.arc(x, y, q.size * R, 0, 7, true); g.fill();
      g.fillStyle = '#7a2a18d8'; g.beginPath(); g.arc(x, y, q.size * R, 0, 7); g.fill();
    }
    return { ...q, covered: e.body === 'Sun' ? undefined : off };
  }
  function disc(e, t, size) { const c = h('canvas', 'moonIcon'); c.width = c.height = size * 2; c.style.width = c.style.height = size + 'px'; drawDisc(c, e, t); return c; }

  // ---- The list ----
  let lists = {};
  function coming() {
    const year = E.parts(new Date(s.t), s.tz).year, from = App.day[0];
    if (!lists[year]) lists = { [year]: [...X.solar(Date.UTC(year, 0, 1) - DAY, YEARS + 1), ...X.lunar(Date.UTC(year, 0, 1) - DAY, YEARS + 1)].sort((a, b) => a.peak - b.peak) };
    return lists[year].filter(e => e.peak > from);
  }
  let work = 0;
  function drawList(box) {
    const all = coming(), out = h('div', 'photos'), mine = ++work, filters = h('div', 'filters'), kinds = [['all', 'All'], ['total', 'Total sun'], ['Sun', 'Sun'], ['Moon', 'Moon'], ['here', 'Visible here']];
    for (const [k, n] of kinds) { const b = button('', () => { filter = k; store.set('eclipseFilter', k); App.ui.redraw(); }, n); b.setAttribute('aria-pressed', filter === k); filters.append(b); }
    box.append(h('p', '', 'Tap an eclipse for its map, times, a simulation and the best places to stand.'), filters, out);
    const list = all.filter(e => filter === 'all' || filter === 'here' || (filter === 'total' ? e.body === 'Sun' && e.kind === 'total' : e.body === filter));
    // A few at a time, because each one is worked out for the pin.
    let i = 0;
    const step = () => {
      if (mine !== work || !out.isConnected) return; const stop = performance.now() + 16;
      while (i < list.length && performance.now() < stop) {
        const e = list[i++], q = here(e), ok = sees(e, q); if (filter === 'here' && !ok) continue;
        out.append(button('photo' + (ok ? '' : ' away'), () => show(e), disc(e, ok ? q.max : e.peak, 48), h('span', '', h('b', e.kind === 'total' ? 'hot' : '', title(e)), day(ok ? q.max : e.peak), h('small', '', short(e, q)))));
      }
      if (i < list.length) setTimeout(step, 4);
    };
    setTimeout(step);
  }
  function show(e) { open = App.guide = e; home = { lat: s.lat, lon: s.lon, name: s.name }; const q = here(e); App.setTime(sees(e, q) ? q.max : e.peak); App.ui.redraw(); }

  // ---- One eclipse ----
  function put(p, name) { App.go(p.lat, p.lon, name || ''); const q = here(open); App.setTime(sees(open, q) ? q.max : open.peak); setTimeout(() => { $('page').scrollTop = 0; }, 200); }
  function until(t) { const n = Math.ceil((t - Date.now()) / DAY); return n > 1 ? T('In {0} days', n.toLocaleString(T.locale)) : n === 1 ? T('In less than a day') : T('This date has passed'); }

  function drawOne(box) {
    const e = open, q = here(e), ok = sees(e, q), sun = e.body === 'Sun', full = q.kind === 'total' || q.kind === 'annular', best = ok ? q.max : e.peak, mine = ++work;
    box.append(button('back', back, '‹ ', T('All eclipses')), h('h2', 'title', title(e)), h('p', '', `${day(best)}. ${until(best)}.`));

    // The answer first.
    let text;
    if (!ok) text = sun ? T('You see nothing of it at your pin. Choose one of the places below.') : T('The moon is below the horizon at your pin during this eclipse. Pick a coloured place on the map.');
    else if (!sun) text = e.kind === 'penumbral' ? T('The moon only gets a little greyer. Most people do not notice this one.') : q.full ? T('The moon turns red. You can see that at your pin.') : e.kind === 'total' ? T('You see part of it, but the moon is not up while it is red.') : T('A bite is taken out of the moon. You can see that at your pin.');
    else if (q.kind === 'total') text = T('You are in the right place. Day turns into night for {0}.', span(q.length));
    else if (q.kind === 'annular') text = T('You are in the right place. The sun becomes a ring of light for {0}. It does not get dark.', span(q.length));
    else text = T('At most {0} of the sun is covered at your pin.', cover(q.covered)) + ' ' + (e.kind === 'total' ? T('It stays light. For real darkness you have to be inside the path.') : T('You need eclipse glasses to notice it.'));
    box.append(h('p', 'answer' + (ok && (full || q.full) ? ' yes' : ''), text));

    box.append(h('div', 'row', button('primary', () => openMap(e), 'Show on the map'), ok && button('', () => { App.setTime(q.max); App.setView('sky'); App.face(e.body); }, 'See it in the sky'), ok && button('', () => { App.setTime(q.max); App.setView('street'); }, 'From the street')));
    if (home && X.distance(home, s) > 1) box.append(h('div', 'row', button('', () => put(home, home.name), 'Put the pin back where it was')));

    if (ok) {
      simulation(box, e, q);
      if (sun || e.kind !== 'penumbral') box.append(App.charts.eclipse(e, q));
      box.append(h('h2', '', T('Times at {0}', s.name || T('your pin'))));
      const low = t => (t && E.position(e.body, new Date(t), s).alt < -0.3 ? T('below the horizon') : null);
      if (sun) box.append(rows(['First bite', clock(q.begin), low(q.begin)], full && [q.kind === 'total' ? 'Dark from' : 'Ring from', clock(q.fullBegin)], ['Deepest', clock(q.max), T('{0} covered', cover(q.covered))], full && [q.kind === 'total' ? 'Dark until' : 'Ring until', clock(q.fullEnd)], ['Over', clock(q.end), low(q.end)]));
      else box.append(rows([e.kind === 'penumbral' ? 'Faint shadow from' : 'First bite', clock(e.begin), low(e.begin)], e.fullBegin && ['Red from', clock(e.fullBegin), low(e.fullBegin)], ['Deepest', clock(e.peak), low(e.peak)], e.fullEnd && ['Red until', clock(e.fullEnd), low(e.fullEnd)], ['Over', clock(e.end), low(e.end)]));
      const at = E.position(e.body, new Date(q.max), s), sight = h('p', '', T('Checking for hills…')), look = h('p', '', '');
      box.append(note(T('Local time: {0}.', s.tz.replace(/_/g, ' ')) + (full ? ' ' + T('Other sources can differ by a few seconds, and by 10 seconds or more near the edge of the path.') : '')), h('h2', '', 'Can you see it from here?'),
        h('p', '', T(sun ? 'Look {0}, {1}° above the horizon. Your fist at arm\'s length is about 10°.' : 'Look for the moon {0}, {1}° above the horizon. Your fist at arm\'s length is about 10°.', T(LOOK[Math.round(at.az / 45) % 8]), Math.max(0, Math.round(at.alt)))), sight, look);
      const quick = App.wxAt(q.max); // a real forecast beats the average of past years
      if (quick) { const v = E.skyVerdict(quick); look.textContent = T('Forecast: {0}.', T(v ? v.text : 'unknown').toLowerCase()); }
      else look.replaceWith(clouds(e, q.max));
      setTimeout(() => { if (mine === work) hills(e, q).then(t => { sight.textContent = t; }).catch(() => { sight.textContent = T('The hills could not be checked. Look at the Street view or go there once at the same time of day.'); }); }, 300);
      box.append(note('Buildings and trees are not checked. Use From the street, or stand there on another day.'),
        h('div', 'row', button('', () => share(e, q), 'Share this spot'), button('', () => calendar(e, q), 'Add to my calendar'), button('', () => App.saveDate(title(e)), 'Save this date')));
    }
    if (sun) where(box, e, q, mine); else box.append(h('h2', '', 'Where to stand'), h('p', '', 'A lunar eclipse looks the same everywhere, as long as the moon is up. The map shows where that is. You only need a clear view and no thick clouds.'));
    guide(box, e, q, ok);
  }
  const LOOK = ['to the north', 'to the northeast', 'to the east', 'to the southeast', 'to the south', 'to the southwest', 'to the west', 'to the northwest'];

  // A picture of the disc that plays the whole eclipse.
  function simulation(box, e, q) {
    const c = h('canvas', 'sim'), range = h('input'), label = h('b'), info = h('small'), play = button('', null, '▶'); let timer = 0;
    range.type = 'range'; range.min = 0; range.max = 1000; range.setAttribute('aria-label', T('Moment of the eclipse'));
    const from = q.begin - 3 * MIN, to = q.end + 3 * MIN, at = () => from + (to - from) * range.value / 1000;
    const draw = () => { const t = at(), v = drawDisc(c, e, t); label.textContent = clock(t); info.textContent = v.alt < -0.6 ? T('Below the horizon') : T('{0}° above the horizon', Math.round(Math.max(0, v.alt))); };
    const stop = () => { clearInterval(timer); timer = 0; play.textContent = '▶'; };
    range.oninput = () => { stop(); draw(); };
    play.setAttribute('aria-label', T('Play')); play.onclick = () => { if (timer) return stop(); if (range.value >= 1000) range.value = 0; play.textContent = '❚❚'; timer = setInterval(() => { if (!c.isConnected || range.value >= 1000) return stop(); range.value = +range.value + 4; draw(); }, 50); };
    range.value = Math.round((q.max - from) / (to - from) * 1000);
    box.append(h('h2', '', 'What it looks like'), h('div', 'simBox', c, h('div', '', label, info)), h('div', 'simBar', play, range)); requestAnimationFrame(draw);
  }

  // ---- Hills ----
  // Ground heights come as pictures (AWS Terrain Tiles): red, green and blue together are the height.
  const tiles = new Map();
  function tile(z, x, y) {
    const id = `${z}/${x}/${y}`;
    if (!tiles.has(id)) {
      if (tiles.size > 40) tiles.clear();
      const job = (async () => {
        const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${id}.png`); if (!r.ok) throw new Error('HTTP ' + r.status);
        const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = document.createElement('canvas'); c.width = c.height = 256;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); return g.getImageData(0, 0, 256, 256).data;
      })();
      job.catch(() => tiles.delete(id)); tiles.set(id, job);
    }
    return tiles.get(id);
  }
  async function height(p, z) {
    const n = 2 ** z, x = (p.lon + 180) / 360 * n, a = p.lat * Math.PI / 180, y = (1 - Math.asinh(Math.tan(a)) / Math.PI) / 2 * n, i = Math.floor(x), j = Math.floor(y), d = await tile(z, ((i % n) + n) % n, j), k = (Math.floor((y - j) * 256) * 256 + Math.floor((x - i) * 256)) * 4;
    return Math.max(0, d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768); // the sea floor counts as sea level
  }
  // How high the land reaches in one direction, in degrees. The curve of the Earth is included.
  async function skyline(p, az) {
    const eye = await height(p, 12) + Math.max(2, s.above); let top = -90, far = 0;
    for (let d = 0.15; d < 90; d *= 1.06) {
      const q = travel(p, az, d), up = await height(q, d < 10 ? 12 : 9), a = Math.atan2(up - eye - d * d * 1e6 / (2 * 6371000 * 1.17), d * 1000) * 180 / Math.PI;
      if (a > top) { top = a; far = d; }
    }
    return { top, far };
  }
  function travel(a, z, d) { const k = d / 111.2; return { lat: a.lat + k * Math.cos(z * Math.PI / 180), lon: a.lon + k * Math.sin(z * Math.PI / 180) / Math.cos(a.lat * Math.PI / 180) }; }
  async function hills(e, q) {
    const p = { lat: s.lat, lon: s.lon }, check = async t => { const o = E.position(e.body, new Date(t), s), l = await skyline(p, o.az); return { free: o.alt - 0.27 > l.top, top: l.top, far: l.far, alt: o.alt }; };
    const at = await check(q.max), edge = [q.begin, q.end].filter(t => E.position(e.body, new Date(t), s).up); let whole = at.free;
    for (const t of edge) if (whole && E.position(e.body, new Date(t), s).alt > 0.5) whole = (await check(t)).free;
    const land = T('the land reaches {0}° in that direction', T.dec(Math.max(0, at.top), 1));
    if (!at.free) return '✕ ' + T('Blocked: {0}, about {1} away. Choose a higher or more open spot.', land, Prefs.nearKm(at.far));
    return '✓ ' + T('Hills are not in the way at the deepest moment: {0}.', land) + (whole ? '' : ' ' + T('They hide part of the start or the end.'));
  }

  // ---- Clouds in past years ----
  function clouds(e, t) {
    const out = h('p'), b = button('', async () => {
      b.disabled = true; b.textContent = T('Looking at the past 10 years…');
      try {
        const o = new Date(t), last = new Date().getUTCFullYear() - 1, got = [];
        await Promise.all(Array.from({ length: 10 }, async (_, i) => {
          const mid = Date.UTC(last - i, o.getUTCMonth(), o.getUTCDate()), iso = x => new Date(x).toISOString().slice(0, 10);
          const j = await App.getJson(`https://archive-api.open-meteo.com/v1/archive?latitude=${s.lat.toFixed(3)}&longitude=${s.lon.toFixed(3)}&start_date=${iso(mid - 3 * DAY)}&end_date=${iso(mid + 3 * DAY)}&hourly=cloud_cover&timeformat=unixtime&timezone=GMT`);
          j.hourly.time.forEach((x, k) => { if (new Date(x * 1000).getUTCHours() === Math.round(o.getUTCHours() + o.getUTCMinutes() / 60) % 24 && j.hourly.cloud_cover[k] != null) got.push(j.hourly.cloud_cover[k]); });
        }));
        if (!got.length) throw new Error('empty');
        const clear = got.filter(x => x < 30).length / got.length, mean = got.reduce((a, x) => a + x, 0) / got.length;
        out.textContent = T('In the past 10 years around this date and hour, the sky was mostly clear {0} of the time. Average cloud cover: {1}%.', pct(clear), Math.round(mean));
      } catch (err) { b.disabled = false; b.textContent = T('Did not load. Try again'); }
    }, 'How often is it cloudy here?');
    out.append(b); return out;
  }

  // ---- Where to stand ----
  function where(box, e, q, mine) {
    box.append(h('h2', '', 'Where to stand')); const from = home || s;
    if (e.kind === 'partial') {
      const p = h('p', '', 'Nowhere is this one total. Finding the best place…'); box.append(p);
      setTimeout(() => { if (mine !== work) return; const b = world(e).best; p.textContent = T('Nowhere is this one total. The most is {0}, near {1}.', cover(b.covered), spot(b)); p.after(h('div', 'row', button('', () => put(b), 'Put the pin there'))); }, 60);
      return;
    }
    const ring = e.kind === 'annular', g = e.greatest, near = h('div'), list = h('div', 'photos'); box.append(h('p', '', ring ? 'You only see the ring inside a narrow path. In the middle of the path it lasts longest.' : 'It only gets dark inside a narrow path. In the middle of the path it lasts longest. Just outside it, even 99% is not dark.'), near);
    const inside = q.kind === e.kind;
    setTimeout(() => {
      if (mine !== work) return; const n = X.nearest(e, from), l = n && X.local(e, n.lat, n.lon);
      if (n) near.append(rows(['Nearest middle of the path', km(n.km), T('{0}, lasts {1}, can be at sea', dir(n.az), span(l.length))], g && ['Longest of all', span(g.length), spot(g)]),
        h('div', 'row', !inside && button('', () => put(n), 'Pin on the nearest spot'), g && button('', () => put(g), 'Pin on the longest')));
    }, 60);
    const towns = (TOWNS[e.id] || []).map(([name, country, lat, lon]) => { const l = X.local(e, lat, lon); return { name, country, lat, lon, l, km: X.distance(from, { lat, lon }) }; }).filter(x => x.l.kind === e.kind);
    if (!towns.length) { box.append(h('p', '', 'There are no larger towns in this path. It crosses mostly sea or empty land.')); return; }
    const names = new Intl.DisplayNames([T.lang], { type: 'region' }), sort = button('', () => { byLength = !byLength; fill(); });
    const fill = () => {
      sort.textContent = T(byLength ? 'Longest first' : 'Nearest first'); list.textContent = '';
      for (const x of towns.sort((a, b) => (byLength ? b.l.length - a.l.length : a.km - b.km))) list.append(button('town', () => put(x, x.name), h('span', '', h('b', '', document.createTextNode(x.name)), h('small', '', `${names.of(x.country)}, ${km(x.km)}`)), h('span', '', h('b', '', span(x.l.length)), h('small', '', T(ring ? 'ring, sun {0}° high' : 'dark, sun {0}° high', Math.round(x.l.alt))))));
    };
    fill(); box.append(h('div', 'townHead', h('h2', '', 'Towns in the path'), sort), list, note('Tap a town to put the pin there. Distances are from where your pin was. Check the travel advice of your government before you book.'));
  }

  // ---- What to do ----
  function guide(box, e, q, ok) {
    const sun = e.body === 'Sun', list = items => { const u = h('ul'); for (const x of items) u.append(h('li', '', x)); return u; };
    box.append(h('h2', '', 'What to do'));
    if (!sun) { box.append(list(['No glasses needed. Looking at the moon is always safe.', 'Binoculars make the red colour easier to see.', 'For a photo, put the phone or camera on something steady and zoom in.'])); return; }
    box.append(h('p', 'answer warn', ok && q.kind === 'total' ? T('Wear eclipse glasses (ISO 12312-2) until it is fully dark. Take them off only between {0} and {1}, and put them back on at the first flash of light.', clock(q.fullBegin), clock(q.fullEnd)) : T('Wear eclipse glasses (ISO 12312-2) the whole time. Without full darkness there is no safe moment without them. Sunglasses do not protect you.')));
    box.append(list(e.kind === 'total'
      ? ['Book early. Hotels and trains in the path fill up a year or more before.', 'Go for clear skies first, and extra seconds second.', 'Be there two hours early. Roads fill up on the day itself.', 'In the last minutes it gets colder, shadows get sharp and birds go quiet.', 'Just before full darkness you see one bright bead of light, like a diamond ring. Then the white crown around the sun appears, and planets come out.', 'Never look through a camera, phone zoom or binoculars at the sun without a solar filter in front.', 'Do not spend it all on photos. It is over quickly.']
      : ['Look at the ground under a tree: the light spots become little crescents or rings.', 'A hole in a piece of cardboard shows the shape of the sun on the ground, without looking up.', 'Never look through a camera, phone zoom or binoculars at the sun without a solar filter in front.']));
  }

  // ---- Share and calendar ----
  const native = window.appNative, send = o => (native ? native.postMessage(JSON.stringify(o)) : App.toast(T('This works only in the Android app.')));
  function summary(e, q) {
    const lines = [`${title(e)}, ${day(q.max)}`, s.name || coords(s.lat, s.lon), short(e, q), T('Start {0}, deepest {1}, end {2}', App.hm(q.begin), App.hm(q.max), App.hm(q.end)) + ` (${s.tz.replace(/_/g, ' ')})`];
    return [...lines, `https://www.google.com/maps/search/?api=1&query=${s.lat.toFixed(5)},${s.lon.toFixed(5)}`].join('\n');
  }
  function share(e, q) { send({ cmd: 'shareText', text: summary(e, q) }); }
  function calendar(e, q) { send({ cmd: 'calendar', title: title(e), begin: Math.round(q.begin), end: Math.round(q.end), place: s.name || coords(s.lat, s.lon), text: summary(e, q) }); }

  // ---- The map ----
  const layer = L.layerGroup(), world = e => e.world || (e.world = X.world(e)); let shadow = null, zoomBefore = 14;
  // The rough grid is smoothed before it is cut into bands, so the edges are clean.
  function picture(e) {
    if (e.picture) return e.picture;
    const g = world(e), K = 8, c = document.createElement('canvas'), W = c.width = g.w * K, H = c.height = g.h * K, x2 = c.getContext('2d'), img = x2.createImageData(W, H), sun = e.body === 'Sun';
    for (let y = 0; y < H; y++) {
      const v = Math.max(0, Math.min(g.h - 1.001, (y + 0.5) / K - 0.5)), j = Math.floor(v), b = v - j;
      for (let x = 0; x < W; x++) {
        const u = (x + 0.5) / K - 0.5 + g.w, i = Math.floor(u) % g.w, i2 = (i + 1) % g.w, a = u - Math.floor(u), D = g.data, J = j * g.w, val = (D[J + i] * (1 - a) + D[J + i2] * a) * (1 - b) + (D[J + g.w + i] * (1 - a) + D[J + g.w + i2] * a) * b;
        const col = sun ? BANDS.find(z => val >= z[0]) : val > 0.98 ? MOONBANDS[0] : val > 0.02 ? MOONBANDS[1] : null; if (col) img.data.set(col[1], (y * W + x) * 4);
      }
    }
    x2.putImageData(img, 0, 0); return (e.picture = c.toDataURL());
  }
  const BANDS = [[0.8, [122, 20, 60, 150]], [0.6, [190, 40, 50, 135]], [0.4, [230, 90, 30, 125]], [0.2, [245, 150, 30, 115]], [0.005, [250, 205, 70, 100]]], MOONBANDS = [[1, [70, 100, 230, 130]], [0, [120, 170, 250, 80]]];
  const css = c => `rgba(${c[0]},${c[1]},${c[2]},${(c[3] / 255 + 0.25).toFixed(2)})`;

  function openMap(e) {
    App.eclipse = e; zoomBefore = Math.max(10, map.getZoom()); layer.clearLayers().addTo(map); shadow = null; App.setView('map'); App.toast(T('Drawing the map…'));
    setTimeout(() => {
      if (App.eclipse !== e) return; const url = picture(e), top = world(e).top, sun = e.body === 'Sun';
      for (const k of [-360, 0, 360]) L.imageOverlay(url, [[-top, -180 + k], [top, 180 + k]], { interactive: false }).addTo(layer);
      let box = null;
      if (sun && e.kind !== 'partial') {
        const p = X.path(e), row = (list, start) => { let last = start; return list.map(q => { const lon = last + wrap(q.lon - last); last = lon; return [q.lat, lon]; }); };
        if (p.line.length) {
          const line = row(p.line, p.line[0].lon), left = row(p.left, line[0][1]), right = row(p.right, line[0][1]);
          for (const k of [-360, 0, 360]) { const m = l => l.map(([a, b]) => [a, b + k]); L.polygon([...m(left), ...m(right).reverse()], { color: '#10151f', weight: 1.5, fillColor: '#10151f', fillOpacity: 0.55, interactive: false }).addTo(layer); L.polyline(m(line), { color: '#ffb52e', weight: 2, interactive: false }).addTo(layer); }
          const g = e.greatest; if (g) L.circleMarker([g.lat, line[0][1] + wrap(g.lon - line[0][1])], { radius: 6, color: '#10151f', weight: 2, fillColor: '#ffb52e', fillOpacity: 1, interactive: false }).addTo(layer);
          const q = here(e), n = X.nearest(e, s), l = [s.lat, s.lon]; box = q.kind === e.kind ? L.latLngBounds([l]).pad(0).extend([s.lat + 5, s.lon + 7]).extend([s.lat - 5, s.lon - 7]) : L.latLngBounds([l, [n.lat, s.lon + wrap(n.lon - s.lon)]]).pad(0.25);
        }
      }
      map.invalidateSize(); if (box) map.fitBounds(box, { animate: false, maxZoom: 7, paddingBottomRight: [0, $('eclipseBar').offsetHeight + 24] }); else map.setView([Math.max(-50, Math.min(50, s.lat)), s.lon], 2, { animate: false });
      $('toast').hidden = true; bar();
    }, 60);
    bar();
  }
  function bar() {
    const e = App.eclipse, on = !!e && (s.view === 'map' || s.view === 'sat'); $('eclipseBar').hidden = !on; $('main').classList.toggle('hasEclipse', on); if (!on) return;
    const q = here(e); $('eclipseText').textContent = ''; $('eclipseText').append(h('b', '', `${title(e)}, ${App.date(e.peak, { day: 'numeric', month: 'short', year: 'numeric' })}`), h('span', '', short(e, q)));
    const key = h('span', 'key'); for (const [n, c] of e.body === 'Sun' ? [...BANDS].reverse().map((b, i) => [['<20%', '20%', '40%', '60%', '80%'][i], b[1]]) : [[T('from start to end'), MOONBANDS[0][1]], [T('a part'), MOONBANDS[1][1]]]) { const i = h('i', '', document.createTextNode(n)); i.style.background = css(c); key.append(i); }
    $('eclipseText').append(key, h('small', '', 'Tap the map to check another place.')); moveShadow();
  }
  function moveShadow() {
    const e = App.eclipse; if (!e || e.body !== 'Sun' || (s.view !== 'map' && s.view !== 'sat')) return; const c = X.centre(e, s.t);
    if (!c) { if (shadow) { shadow.remove(); shadow = null; } return; }
    const at = [c.lat, s.lon + wrap(c.lon - s.lon)]; if (shadow) shadow.setLatLng(at); else shadow = L.circleMarker(at, { radius: 11, color: '#fff', weight: 2, fillColor: '#000', fillOpacity: 0.9, interactive: false }).addTo(layer);
  }
  function closeMap() { App.eclipse = null; layer.remove(); shadow = null; map.setView([s.lat, s.lon], zoomBefore, { animate: false }); bar(); App.redrawMap(); }
  $('eclipseClose').onclick = closeMap;
  $('eclipseMore').onclick = () => { if (open !== App.eclipse) { open = App.guide = App.eclipse; home = home || { lat: s.lat, lon: s.lon, name: s.name }; } App.openPage('eclipses'); };
  App.watchers.push({ view: bar, day: bar, time: moveShadow });

  function back() { if (!open) return false; open = null; App.ui.redraw(); return true; }
  App.addPage('eclipses', { name: 'Eclipses', tab: 'eclipses', back, named: () => !!open, draw: box => (open ? drawOne(box) : drawList(box)) });
})();
