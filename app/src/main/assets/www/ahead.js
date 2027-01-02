// The Ahead page in Data: what the coming days bring. Also the notifications for it, and the data for the widget. The calculations are in outlook.js and station.js.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine, P = Prefs, O = Outlook, S = Station, MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, { s, store } = App, { h, button, rows, note, num, dir, coords } = App.ui;
  const native = window.appReminders, tell = o => native && native.postMessage(JSON.stringify(o));
  const spot = p => p.lat.toFixed(2) + ',' + p.lon.toFixed(2), pin = () => ({ lat: s.lat, lon: s.lon, ground: s.ground, above: s.above, seaView: s.seaView, name: s.name }), zone = p => P.zoneFor(E.timeZone(p.lat, p.lon));
  const daysOf = (p, n, from = Date.now()) => { const tz = zone(p), out = []; let t = from; for (let i = 0; i < n; i++) { const o = E.parts(new Date(t), tz), d = E.dayRange(o.year, o.month, o.day, tz); out.push(d); t = d[1] + HOUR; } return out; };

  // ---- Data from the internet, each kept for a while ----
  const jobs = new Map();
  // Gives what was kept when it is young enough or when there is no connection.
  function kept(key, life, get) {
    const old = store.get(key); if (old && Date.now() - old.at < life) return Promise.resolve(old.data);
    if (!jobs.has(key)) jobs.set(key, get().then(data => { store.set(key, { at: Date.now(), data }); return data; }).catch(e => { if (old && Date.now() - old.at < 2 * DAY) return old.data; throw e; }).finally(() => jobs.delete(key)));
    return jobs.get(key);
  }
  // Clouds here and at three points toward the sunrise and the sunset. The last places are kept.
  async function clouds(p) {
    const at = spot(p), list = store.get('cloudAhead') || [], old = list.find(x => x.at === at); if (old && Date.now() - old.got < HOUR) return old;
    if (!jobs.has(at)) jobs.set(at, (async () => {
      const [d] = daysOf(p, 1), e = E.events(d[0], d[1], p, true), azimuth = t => (t ? E.position('Sun', new Date(t), p).az : null), ways = [azimuth(e.sunrise), azimuth(e.sunset)];
      const points = [p, ...ways.flatMap(az => (az == null ? [] : O.REACH.map(km => Ground.travel(p, az, km * 1000))))], join = k => points.map(q => q[k].toFixed(3)).join();
      const j = await App.getJson(`https://api.open-meteo.com/v1/forecast?latitude=${join('lat')}&longitude=${join('lon')}&hourly=cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation_probability,weather_code&forecast_days=8&timeformat=unixtime&timezone=GMT`), all = Array.isArray(j) ? j : [j];
      const small = q => ['low', 'mid', 'high'].map(k => q.hourly['cloud_cover_' + k]), got = { at, got: Date.now(), start: all[0].hourly.time[0] * 1000, here: small(all[0]), rain: all[0].hourly.precipitation_probability, code: all[0].hourly.weather_code, rise: ways[0] == null ? [] : all.slice(1, 4).map(small), set: ways[1] == null ? [] : all.slice(-3).map(small) };
      store.set('cloudAhead', [got, ...(store.get('cloudAhead') || []).filter(x => x.at !== at)].slice(0, 4)); return got;
    })().finally(() => jobs.delete(at)));
    try { return await jobs.get(at); } catch (e) { if (old) return old; throw e; }
  }
  const hourOf = (w, t) => { const i = Math.round((t - w.start) / HOUR); return i >= 0 && i < w.here[0].length && w.here[0][i] != null ? i : null; }, cloud = (q, i) => ({ low: q[0][i], mid: q[1][i], high: q[2][i] });
  const skyAt = w => t => { const i = w ? hourOf(w, t) : null; return i == null ? null : { ...cloud(w.here, i), rain: w.rain[i], code: w.code[i] }; };
  function sunsets(p, w, days) {
    const out = []; for (const d of days) { const e = E.events(d[0], d[1], p, true); for (const [t, rise] of [[e.sunrise, true], [e.sunset, false]]) { const here = t && skyAt(w)(t); if (here) out.push({ t, rise, ...O.colour(here, (rise ? w.rise : w.set).map(q => cloud(q, hourOf(w, t)))) }); } } return out;
  }
  // The orbits. CelesTrak asks not to fetch them more often than they change.
  const orbit = x => kept('orbit' + x.id, 12 * HOUR, async () => {
    const text = async url => { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); };
    try { return S.parse(await text(`https://celestrak.org/NORAD/elements/gp.php?CATNR=${x.id}&FORMAT=TLE`)); } catch (e) { if (x.id !== 25544) throw e; const j = JSON.parse(await text('https://api.wheretheiss.at/v1/satellites/25544/tles')); return S.parse(j.line1 + '\n' + j.line2); }
  });
  let passKey = '', passList = [];
  async function passes(p) {
    const got = (await Promise.all(S.STATIONS.map(x => orbit(x).then(o => [x, o], () => null)))).filter(Boolean); if (!got.length) throw new Error('orbits');
    const key = [spot(p), Math.floor(Date.now() / HOUR), ...got.map(q => q[1].line1)].join(); if (key !== passKey) { passList = got.flatMap(([x, o]) => S.passes(x, o, p, Date.now() - 5 * MIN, 10)).sort((a, b) => a.start.t - b.start.t); passKey = key; } return passList;
  }
  const storm = () => kept('kp', HOUR, async () => { const r = await App.getJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json'), l = O.kpList(r); if (!l.length) throw new Error('forecast'); return l; }).then(l => l.filter(x => x.t > Date.now() - 3 * HOUR));
  /** Everything for one place. What could not be loaded is null. */
  async function gather(p) {
    const [w, pass, kp] = await Promise.all([clouds(p), passes(p), storm()].map(x => x.catch(() => null))), days = daysOf(p, 8), suns = w ? sunsets(p, w, days) : [];
    return { p, at: spot(p), made: Date.now(), w, pass, kp, days, suns: suns.filter(x => x.t > Date.now()), best: O.moments(days, p, w ? skyAt(w) : () => null, suns, pass || [], kp || []).filter(x => (x.end || x.t) > Date.now()) };
  }

  // ---- Words ----
  const KIND = { dawn: 'Colourful sunrise', dusk: 'Colourful sunset', goldAm: 'Clear golden hour in the morning', goldPm: 'Clear golden hour in the evening', milkyway: 'Milky Way in a dark sky', full: 'Full moon at the horizon', super: 'Supermoon at the horizon', crescent: 'Thin crescent moon in twilight', aurora: 'Northern lights possible', lunar: 'Lunar eclipse', solar: 'Solar eclipse' };
  const south = p => p.lat < 0, title = (x, p) => (x.kind === 'meteors' ? T('Meteor shower: {0}', T.lang === 'nl' ? x.nl : x.en) : x.kind === 'station' ? T('{0} flies over', x.name) : x.kind === 'aurora' && south(p) ? T('Southern lights possible') : (x.kind === 'full' || x.kind === 'super') ? T(x.kind === 'super' ? (x.rising ? 'Supermoon rises' : 'Supermoon sets') : x.rising ? 'Full moon rises' : 'Full moon sets') : T(KIND[x.kind]));
  const level = n => T(n === 3 ? 'maybe high in the sky' : n === 2 ? 'low above the horizon' : 'only with a camera');
  const more = x => [x.kind === 'dawn' || x.kind === 'dusk' ? T('Chance of colour: {0}', x.score + '%') : '', x.kind === 'meteors' ? T('about {0} an hour far from towns', x.rate) : '', x.kind === 'station' ? T('up to {0} high', Math.round(x.high) + '°') : '', x.kind === 'aurora' ? `Kp ${T.dec(x.kp, 1)}, ${level(x.level)}` : '', x.known === false ? T('weather not known yet') : ''].filter(Boolean).join(', ');
  const time = (t, p) => P.time(t, zone(p)), dayName = (t, p) => new Intl.DateTimeFormat(T.locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone(p) }).format(t), span = (x, p) => time(x.t, p) + (x.end ? ' – ' + time(x.end, p) : '');

  // ---- Going to a moment: the place, the time and the right screen ----
  let shown = null; // the pass that is drawn in Sky and Live
  App.pass = () => (shown && Math.abs(s.t - shown.peak.t) < 15 * MIN && Math.abs(s.lat - shown.lat) < 0.5 ? shown : null);
  function go(x) {
    if (Math.abs(x.lat - s.lat) > 1e-4 || Math.abs(x.lon - s.lon) > 1e-4) { Object.assign(s, { above: x.above || 0, ground: x.ground || 0 }); App.go(x.lat, x.lon, x.name || ''); } App.setTime(x.t);
    if (x.view === 'sky') { App.setView('sky'); if (x.az != null) App.face({ az: x.az, alt: x.alt }); } else App.setView(x.view || 'map');
  }
  // Where to look for each kind.
  function aim(x, p) {
    const at = { t: x.t, lat: p.lat, lon: p.lon, ground: p.ground, above: p.above, name: p.name, view: 'sky' }, q = body => { const o = E.position(body, new Date(x.t + 5 * MIN), p); return { az: o.az, alt: Math.max(8, o.alt) }; };
    if (['dawn', 'dusk', 'goldAm', 'goldPm', 'solar'].includes(x.kind)) return { ...at, ...q('Sun') }; if (['full', 'super', 'crescent', 'lunar'].includes(x.kind)) return { ...at, ...q('Moon') };
    if (x.kind === 'milkyway') { const c = Almanac.starPosition('Star1', new Date(x.t), p); return { ...at, az: c.az, alt: Math.max(15, c.alt) }; } if (x.kind === 'aurora') return { ...at, az: south(p) ? 180 : 0, alt: 15 }; return { ...at, az: x.az, alt: x.alt };
  }
  function openPass(x, p) { shown = { ...x, lat: p.lat }; go({ t: x.peak.t, lat: p.lat, lon: p.lon, ground: p.ground, above: p.above, name: p.name, view: 'sky', az: x.peak.az, alt: Math.min(70, x.peak.alt) }); App.redrawSky(); }
  const open = (x, p, d) => { if (x.kind === 'station') { const q = (d.pass || []).find(o => o.start.t === x.t); if (q) return openPass(q, p); } go(aim(x, p)); };

  App.ahead = { gather, title, aim, go, days: daysOf };

  // ---- The page ----
  const PARTS = { best: 'Best moments', sunset: 'Sunset colours', station: 'Space stations', meteors: 'Meteor showers', aurora: 'Northern lights', alerts: 'Notifications' };
  let part = store.get('aheadPart') || 'best', data = null, busy = '', failedAt = 0; if (!PARTS[part]) part = 'best';
  function refresh() {
    const p = pin(), at = spot(p); if (busy === at || (data && data.at === at && Date.now() - data.made < 30 * MIN)) return; busy = at;
    gather(p).then(d => { if (busy !== at) return; busy = ''; data = d; if (!d.w || !d.pass || !d.kp) failedAt = Date.now(); if (onPage()) App.ui.redraw(true); }, () => { busy = ''; });
  }
  const onPage = () => !!$('page').querySelector('.ahead'), item = (run, a, b, c, cls) => button('aheadRow ' + (cls || ''), run, h('span', '', h('b', '', document.createTextNode(a)), b && h('small', '', document.createTextNode(b))), h('em', '', document.createTextNode(c)));
  const byDay = (list, p, f) => { const out = []; let last = ''; for (const x of list) { const d = dayName(x.t ?? x.start.t, p); if (d !== last) out.push(h('h2', '', document.createTextNode(last = d))); out.push(f(x)); } return out; };
  const draw = {
    best(box, d, p) {
      const seen = new Set(), list = d.best.filter(x => { const k = x.kind === 'station' ? 's' + dayName(x.t, p) : x.t + x.kind; if (seen.has(k)) return false; seen.add(k); return true; });
      if (!d.w) box.append(note('The cloud forecast did not load, so clouds are not counted.')); if (!list.length) box.append(note('Nothing special in the next 8 days. It is too cloudy, or the moon is too bright.'));
      box.append(...byDay(list, p, x => item(() => open(x, p, d), title(x, p), more(x), span(x, p), x.score >= 75 ? 'top' : '')), list.length && h('div', 'row', button('', () => App.toCalendar(list.map(x => ({ title: title(x, p), t: x.t, end: x.end, text: more(x), lat: p.lat, lon: p.lon })), 0), 'Add to my calendar')) || '', note('From the cloud forecast for the next 8 days. A forecast changes, so look again on the day itself.'));
    },
    sunset(box, d, p) {
      if (!d.w) return box.append(note('The cloud forecast did not load. Check the internet connection.'));
      box.append(...byDay(d.suns, p, x => item(() => go(aim({ t: x.t, kind: 'dusk' }, p)), `${T(x.rise ? 'Sunrise' : 'Sunset')} ${time(x.t, p)}: ${T(x.name)}`, T(x.why), x.score + '%', x.score >= 45 ? 'top' : '')), note('Our own estimate, from the clouds here and up to 300 km toward the sun. High clouds colour best when the sky below the sun is open. After two or three days it is a rough guess.'));
    },
    station(box, d, p) {
      if (!d.pass) return box.append(note('The orbits did not load. Check the internet connection.')); if (!d.pass.length) box.append(note('No passes in a dark sky in the next 10 days. They come in periods of some weeks.'));
      box.append(...byDay(d.pass.filter(x => x.end.t > Date.now()), p, x => { const w = d.w && skyAt(d.w)(x.peak.t), v = w && E.skyVerdict(w); return item(() => openPass(x, p), `${x.name} ${time(x.start.t, p)}`, `${T('{0} to {1}', T.dir(E.compass(P.az(x.start.az))), T.dir(E.compass(P.az(x.end.az))))}, ${T('up to {0} high', Math.round(x.peak.alt) + '°')}, ${(x.end.t - x.start.t < 1.5 * MIN ? T('1 minute') : T('{0} minutes', Math.round((x.end.t - x.start.t) / MIN)))}${v ? ', ' + T(v.text).toLowerCase() : ''}`, T(x.mag < -3 ? 'Very bright' : x.mag < -1 ? 'Bright' : 'Faint'), x.mag < -2.5 && x.peak.alt > 30 ? 'top' : ''); }),
        note('A station looks like a bright star that moves steadily and does not blink. Tap a pass to see its path in Sky. The times are good to about half a minute, and change a little when the station moves to another orbit.'));
    },
    meteors(box, d, p) {
      const list = O.showers(Date.now(), p); box.append(...list.map(x => (x.best ? item(() => go({ ...p, t: x.best.t, view: 'sky' }), T.lang === 'nl' ? x.nl : x.en, `${T('Best night: {0}', dayName(x.best.from, p))}, ${time(x.best.from, p)} – ${time(x.best.to, p)}${x.moon > 0.3 ? ', ' + T('moonlight disturbs') : ''}`, T('{0} an hour', x.best.rate), x.best.rate >= 20 ? 'top' : '') : item(() => {}, T.lang === 'nl' ? x.nl : x.en, T('Not from here, or too much light. Peak: {0}', dayName(x.peak, p)), '–'))),
        note('What one person may see far from towns under a clear sky. In a town you see only a few. Lie down, look at a dark part of the sky and give your eyes 20 minutes.'));
    },
    aurora(box, d, p) {
      const mag = O.magnetic(p.lat, p.lon), n = O.needs(mag), kp = x => (x > 9 ? T('never') : 'Kp ' + T.dec(Math.ceil(x * 3) / 3, 1)), list = d.kp ? O.aurora(d.kp, p) : [], top = d.kp && d.kp.reduce((a, b) => (b.kp > a.kp ? b : a), d.kp[0]);
      if (!d.kp) box.append(note('The forecast did not load. Check the internet connection.')); else box.append(h('p', 'answer' + (list.some(x => x.level >= 2) ? ' yes' : ''), h('b', '', list.length ? T(south(p) ? 'Southern lights are possible' : 'Northern lights are possible') : T('No chance here in the next three days')), h('br'), document.createTextNode(top ? T('The strongest expected is Kp {0}, {1} {2}.', T.dec(top.kp, 1), dayName(top.t, p), time(top.t, p)) : '')));
      box.append(...byDay(list, p, x => { const w = d.w && skyAt(d.w)(x.t), v = w && E.skyVerdict(w); return item(() => go(aim({ t: x.t, kind: 'aurora' }, p)), `${time(x.t, p)}, Kp ${T.dec(x.kp, 1)}`, v ? T(v.text) : '', level(x.level), x.level >= 2 ? 'top' : ''); }),
        h('h2', '', 'What it takes at this place'), rows(['With a camera', kp(n.camera)], ['Low above the horizon', kp(n.low)], ['High in the sky', kp(n.over)], ['Magnetic latitude', num(mag, 1) + '°']), note(T('Kp goes from 0 (quiet) to 9 (a severe storm). The forecast of NOAA covers three days and is often off by one or two steps. Look {0}, away from town light.', T(south(p) ? 'south' : 'north'))));
    },
    alerts(box) {
      const a = alerts(), p = home(), check = (key, name, info) => { const i = h('input'); i.type = 'checkbox'; i.checked = !!a[key]; i.onchange = () => { const on = alerts(); on[key] = i.checked; store.set('alerts', on); if (i.checked && !store.get('home')) store.set('home', pin()); if (i.checked) tell({ cmd: 'ask' }); update(true); App.ui.redraw(true); }; return h('label', 'pref', h('span', '', h('b', '', name), h('small', '', info)), i); };
      if (!native) box.append(note('Notifications and the widget work only in the Android app.'));
      box.append(check('best', 'Best moments', 'At most one a day, when something special is coming in the next day.'), check('station', 'Space stations', 'Ten minutes before a bright pass, unless clouds hide it.'), check('aurora', 'Northern lights', 'When they may be seen from here the coming night.'), check('camera', 'Also when only a camera sees them', 'More northern lights notifications. Your eyes may see nothing.'), check('meteors', 'Meteor showers', 'On the evening of the best night.'),
        h('h2', '', 'For this place'), h('p', '', document.createTextNode(place(p))), h('div', 'row', button('', () => { store.set('home', pin()); update(true); App.ui.redraw(true); App.toast(T('Notifications and the widget are now for this place.')); }, 'Use the place of the pin')), note('The app looks at the forecast every few hours, also while it is closed. Some phones stop that to save the battery. If nothing comes, turn off battery saving for this app.'),
        h('h2', '', 'Widget for your home screen'), h('p', '', 'The next sunrise or sunset, the golden hour and the moon, for the same place.'), h('div', 'row', button('primary', () => { if (!native) return App.toast(T('This works only in the Android app.')); if (!store.get('home')) { store.set('home', pin()); widget(); } tell({ cmd: 'pin' }); }, 'Add the widget')), note('Nothing happens? Hold your finger on an empty part of the home screen, choose Widgets and look for Sun Moon Scout.'));
    }
  };
  App.addPage('ahead', { name: 'Ahead', draw(box) {
    const wrap = h('div', 'ahead'), pick = h('div', 'filters'), p = pin(); box.append(wrap); refresh();
    for (const [k, name] of Object.entries(PARTS)) { const b = button('', () => { part = k; store.set('aheadPart', k); App.ui.redraw(); }, k === 'aurora' && south(p) ? 'Southern lights' : name); b.setAttribute('aria-pressed', part === k); pick.append(b); }
    wrap.append(pick, h('h2', 'title', part === 'aurora' && south(p) ? 'Southern lights' : PARTS[part])); const ready = data && data.at === spot(p);
    if (part === 'alerts' || part === 'meteors' || ready) draw[part](wrap, data, p); else wrap.append(note('Looking at the coming days…'));
    if (ready && failedAt && part !== 'alerts' && part !== 'meteors' && (!data.w || !data.pass || !data.kp)) wrap.append(h('div', 'row', button('', () => { data = null; failedAt = 0; App.ui.redraw(true); }, 'Try again')));
  } }, 'today');
  App.openAhead = k => { part = k; App.openPage('ahead'); };

  // ---- Notifications ----
  const alerts = () => ({ ...store.get('alerts') }), home = () => store.get('home') || pin(), place = p => p.name || coords(p.lat, p.lon);
  const code = x => ['go', x.t, x.lat, x.lon, x.view, x.az == null ? '' : x.az.toFixed(1), x.alt == null ? '' : x.alt.toFixed(1), x.name || ''].join('|');
  App.openAlert = k => { const [, t, lat, lon, view, az, alt, name] = k.split('|'); if (view === 'pass') { const p = { lat: +lat, lon: +lon, ground: 0, above: 0, name }; go({ t: +t, ...p, view: 'sky', az: +az, alt: +alt }); passes(p).then(l => { const q = l.find(x => Math.abs(x.peak.t - t) < 2 * MIN); if (q) { shown = { ...q, lat: p.lat }; App.redrawSky(); } }).catch(() => {}); } else go({ t: +t, lat: +lat, lon: +lon, view, az: az ? +az : null, alt: +alt, name }); };
  // Not in the night: early things are told the evening before. Times are those of the phone.
  function civil(t, ahead) { const d = new Date(t - ahead), hour = d.getHours(); if (hour >= 8 && hour < 22) return +d; if (hour < 8) d.setDate(d.getDate() - 1); d.setHours(20, 30, 0, 0); return +d; }
  function list(d) {
    const on = alerts(), now = Date.now(), out = [], p = d.p, where = place(p), told = store.get('told') || {}, add = (id, at, until, title, text, key, night) => {
      if (told[id] && told[id] <= now) return; const when = Math.max(at, now + 3000), hour = new Date(when).getHours(); if (until <= when || (hour < 8 && !(night && hour < 1)) || (hour >= 22 && !night)) return; told[id] = when; out.push({ at: when, until, title, text: `${text}\n${where}`, key }); };
    const day = t => E.dateStr(t, zone(p)), when = x => `${new Intl.DateTimeFormat(T.locale, { weekday: 'long', timeZone: zone(p) }).format(x.t)} ${span(x, p)}`;
    if (on.station) for (const x of (d.pass || [])) { const w = d.w && skyAt(d.w)(x.peak.t), v = w && E.skyVerdict(w); if (x.start.t < now + 11 * MIN || x.mag > -1.5 || x.peak.alt < 20 || (v && v.score > 70)) continue; out.push({ at: x.start.t - 10 * MIN, until: x.end.t, title: T('{0} flies over in 10 minutes', x.name), text: `${time(x.start.t, p)}, ${T('{0} to {1}', T.dir(E.compass(x.start.az)), T.dir(E.compass(x.end.az)))}, ${T('up to {0} high', Math.round(x.peak.alt) + '°')}\n${where}`, key: code({ t: x.peak.t, lat: p.lat, lon: p.lon, view: 'pass', az: x.peak.az, alt: Math.min(70, x.peak.alt), name: p.name }) }); }
    const lights = d.kp ? O.aurora(d.kp, p).filter(x => x.t > now && x.level >= (on.camera ? 1 : 2) && x.t < now + 20 * HOUR) : [];
    if (on.aurora && lights.length) { const x = lights.reduce((a, b) => (b.kp > a.kp ? b : a)), w = d.w && skyAt(d.w)(x.t), v = w && E.skyVerdict(w); add('aurora' + day(x.t - 12 * HOUR), civil(x.t, 4 * HOUR), x.t + 3 * HOUR, title({ kind: 'aurora' }, p), `${when({ t: x.t })}, Kp ${T.dec(x.kp, 1)}, ${level(x.level)}${v ? '. ' + T(v.text) : ''}`, code(aim({ t: x.t, kind: 'aurora' }, p)), true); }
    if (on.meteors) for (const x of O.showers(now, p)) if (x.best && x.best.rate >= 10 && x.best.to > now) add('meteors' + x.en + day(x.peak), civil(x.best.from, 3 * HOUR), x.best.to, title({ kind: 'meteors', ...x }, p), `${when({ t: x.best.from, end: x.best.to })}, ${T('about {0} an hour far from towns', x.best.rate)}`, code({ t: x.best.t, lat: p.lat, lon: p.lon, view: 'sky', name: p.name }));
    // One a day, the best that has no notification of its own.
    const days = new Map(); if (on.best) for (const x of d.best) { if (x.score < 70 || x.known === false || x.t < now + 30 * MIN || x.t > now + 36 * HOUR || (x.kind === 'station' && on.station) || (x.kind === 'aurora' && on.aurora) || (x.kind === 'meteors' && on.meteors)) continue; const k = day(x.t), y = days.get(k); if (!y || x.score > y.score) days.set(k, x); }
    for (const [k, x] of days) add('best' + k, civil(x.t, 3 * HOUR), x.end || x.t, title(x, p), when(x) + (more(x) ? ', ' + more(x) : ''), code(x.kind === 'station' ? { t: x.t, lat: p.lat, lon: p.lon, view: 'sky', name: p.name } : aim(x, p)));
    for (const k of Object.keys(told)) if (told[k] < now - 5 * DAY) delete told[k]; store.set('told', told); return out;
  }

  // ---- The widget: what to show until each moment, for the coming weeks ----
  let widgetKey = '';
  function widget() {
    const p = home(), days = daysOf(p, 45), key = JSON.stringify([spot(p), p.above, p.name, days[0][0], P.clock, T.lang, P.zone]); if (!native || key === widgetKey) return; widgetKey = key; const items = [], tz = zone(p);
    for (const d of days) {
      const e = E.events(d[0], d[1], p, true), t = Almanac.twilights(d, p);
      for (const [at, name, sub] of [[e.sunrise, 'Sunrise', t.goldenEndAm && T('Golden hour until {0}', P.time(t.goldenEndAm, tz))], [e.sunset, 'Sunset', t.goldenEndPm && T('Golden hour from {0}', P.time(t.goldenEndPm, tz))]].filter(x => x[0]).sort((a, b) => a[0] - b[0])) {
        const m = E.moonPhase(new Date(at)); items.push({ until: at, title: T(name), time: P.time(at, tz), sub: sub || '', moon: `${T(m.name)}, ${Math.round(m.lit * 100)}%`, angle: Math.round(p.lat < 0 ? 360 - m.angle : m.angle), rise: name === 'Sunrise' });
      }
    }
    tell({ cmd: 'widget', place: place(p), items, empty: T('Open the app to refresh') });
  }

  // ---- Keeping it up to date, also from the background ----
  let last = 0;
  async function update(now) {
    try { widget(); } catch (e) { /* the notifications go on */ }
    const on = alerts(), any = on.best || on.station || on.aurora || on.meteors; tell({ cmd: 'background', on: !!any });
    if (!any) { App.alertList = []; App.planReminders(); return; } if (!now && Date.now() - last < 30 * MIN) return; last = Date.now();
    const d = await gather(home()); App.alertList = list(d).map(x => ({ ...x, at: Math.round(x.at), until: Math.round(x.until) })); App.planReminders();
  }
  App.watchers.push({ prefs: () => update(true), day: () => { if (onPage()) refresh(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
  if (location.hash === '#background') update(true).catch(() => {}).finally(() => setTimeout(() => tell({ cmd: 'done' }), 500)); else setTimeout(() => update(true).catch(() => {}), 4000);
})();
