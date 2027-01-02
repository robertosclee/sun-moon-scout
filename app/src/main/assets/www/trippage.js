// The photo trip planner in Data: choose a place, a period and what you want, and get the best times. The ranking is in trip.js.
(function () {
  'use strict';
  const E = Engine, P = Prefs, MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, { s, store } = App, { h, button, note, moonIcon } = App.ui, A = App.ahead;
  const WANT = { light: 'Golden light', milkyway: 'Milky Way', moon: 'Moon at the horizon', meteors: 'Meteors', eclipses: 'Eclipses' }, LENGTHS = [3, 7, 14, 30];
  const g = { days: 7, wants: Trip.WANTS.slice(), ...store.get('trip') }, keep = () => store.set('trip', g), zone = p => P.zoneFor(E.timeZone(p.lat, p.lon));
  const NAME = { goldAm: 'Golden hour in the morning', goldPm: 'Golden hour in the evening' };
  const title = (x, p) => (NAME[x.kind] ? T(NAME[x.kind]) : x.kind === 'milkyway' ? T('Milky Way') : A.title(x, p)), dayText = (t, p) => new Intl.DateTimeFormat(T.locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone(p) }).format(t), time = (t, p) => P.time(t, zone(p));
  const iso = t => new Date(t).toISOString().slice(0, 10);

  // ---- The weather of the period: a forecast for the first 16 days, for later what is usual ----
  async function weather(p, days) {
    const from = days[0][0], to = days[days.length - 1][1], now = Date.now(), jobs = [], F = ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'precipitation_probability', 'weather_code']; let fore = null, usual = null, near = null;
    if (from < now + 15 * DAY && to > now - DAY) {
      jobs.push(App.getJson(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}&hourly=${F.join()}&forecast_days=16&timeformat=unixtime&timezone=GMT`).then(j => { fore = new Map(j.hourly.time.map((t, i) => [t * 1000, F.map(k => (j.hourly[k] || [])[i])])); }, () => {}));
      jobs.push(A.gather(p).then(d => { near = d; }, () => {}));
    }
    if (to > now + 14 * DAY) {
      const mid = (Math.max(from, now) + to) / 2, half = Math.max(5, Math.min(15, (to - Math.max(from, now)) / 2 / DAY)) * DAY, year = new Date().getUTCFullYear(), got = [];
      jobs.push(Promise.all([1, 2, 3, 4, 5].map(async n => { const o = new Date(mid), c = Date.UTC(Math.min(o.getUTCFullYear(), year) - n, o.getUTCMonth(), o.getUTCDate()), j = await App.getJson(`https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}&start_date=${iso(c - half)}&end_date=${iso(c + half)}&hourly=cloud_cover&timeformat=unixtime&timezone=GMT`); j.hourly.time.forEach((t, i) => got.push([t * 1000, j.hourly.cloud_cover[i]])); })).then(() => { usual = Trip.usual(got); }, () => {}));
    }
    await Promise.all(jobs); const suns = near ? near.suns : [];
    const clear = t => {
      const w = fore && fore.get(Math.round(t / HOUR) * HOUR); if (w && w[0] != null) { const v = E.skyVerdict({ low: w[0], mid: w[1], high: w[2], rain: w[3], code: w[4] }), c = suns.find(x => Math.abs(x.t - t) < 5 * MIN); if (v) return { c: 1 - v.score / 100, known: true, colour: c ? c.score : null }; }
      return usual ? { c: usual[new Date(Math.round(t / HOUR) * HOUR).getUTCHours()], known: false, colour: null } : null;
    };
    return { clear, any: !!(fore || usual) };
  }

  let result = null, busy = '';
  const place = () => ({ lat: s.lat, lon: s.lon, ground: s.ground, above: s.above, seaView: s.seaView, name: s.name }), keyOf = p => [p.lat.toFixed(3), p.lon.toFixed(3), App.day[0], g.days, g.wants.join()].join('|');
  async function work(p, key) {
    busy = key; const days = A.days(p, g.days, App.day[0] + HOUR), [sky, dark, tide] = await Promise.all([weather(p, days), Glow.at(p.lat, p.lon).catch(() => null), App.tide.get(p).catch(() => null)]); if (busy !== key) return;
    const sea = tide && tide.sea, r = Trip.plan({ days, p, wants: g.wants, clear: sky.clear, klass: dark ? dark.klass : 3, turns: sea ? (a, b) => App.tide.turns(tide, a, b) : null, now: Date.now() < days[days.length - 1][1] ? Date.now() : 0 });
    result = { key, p, days, sky, dark, sea, ...r }; busy = ''; if (document.querySelector('#page .trip')) App.ui.redraw(true);
  }
  function reasons(x, r) {
    const out = [x.known ? T(x.clear > 0.75 ? 'clear sky expected' : x.clear > 0.4 ? 'some cloud expected' : 'clouds expected') : r.sky.any ? T('usually {0}% clear here', Math.round(x.clear * 100)) : T('weather not known')];
    if (x.colour != null && x.colour >= 45) out.unshift(T('chance of colour: {0}', x.colour + '%')); if (x.low) out.push(T('low water at {0}', time(x.low, r.p))); if (x.kind === 'milkyway') out.push(T(x.moon < 0.03 ? 'no moonlight' : x.moon < 0.25 ? 'a little moonlight' : 'moonlight disturbs')); if (x.kind === 'meteors') out.push(T('about {0} an hour far from towns', x.rate)); return out.join(', ');
  }
  const aim = (x, p) => A.go(A.aim({ ...x, t: x.edge || x.t }, p)), event = (x, r) => ({ title: title(x, r.p), t: x.t, end: x.end, text: reasons(x, r), lat: r.p.lat, lon: r.p.lon, place: r.p.name });
  const shareText = r => [T('Photo trip: {0}', r.p.name || App.ui.coords(r.p.lat, r.p.lon)), ...r.moments.slice(0, 8).sort((a, b) => a.t - b.t).map(x => `${dayText(x.t, r.p)} ${time(x.t, r.p)} – ${time(x.end, r.p)}: ${title(x, r.p)} (${reasons(x, r)})`)].join('\n');

  App.addPage('trip', { name: 'Trip planner', named: () => true, draw(box) {
    const wrap = h('div', 'trip'), p = place(), key = keyOf(p); box.append(wrap); wrap.append(h('h2', 'title', 'Photo trip planner'));
    const chips = (items, on, run) => h('div', 'filters', ...items.map(([k, name]) => { const b = button('', () => { run(k); keep(); App.ui.redraw(true); }, typeof name === 'string' ? name : document.createTextNode(name[0])); b.setAttribute('aria-pressed', on(k)); return b; }));
    const saved = App.places().filter(q => Math.abs(q.lat - s.lat) > 1e-4 || Math.abs(q.lon - s.lon) > 1e-4).slice(0, 6), from = App.day[0] + HOUR;
    wrap.append(h('p', '', document.createTextNode(T('{0}, from {1}', p.name || App.ui.coords(p.lat, p.lon), dayText(from, p)))));
    if (saved.length) wrap.append(chips(saved.map(q => [q, [q.name]]), () => false, q => { Object.assign(s, { ground: q.ground, above: q.above, seaView: q.seaView }); App.go(q.lat, q.lon, q.name); }));
    wrap.append(chips(LENGTHS.map(n => [n, [T('{0} days', n)]]), n => n === g.days, n => { g.days = n; }), chips(Object.entries(WANT), k => g.wants.includes(k), k => { const w = g.wants.includes(k) ? g.wants.filter(x => x !== k) : [...g.wants, k]; if (w.length) g.wants = Trip.WANTS.filter(x => w.includes(x)); }), note('Change the place with the search field, and the first day with the date at the bottom.'));
    if (!result || result.key !== key) { wrap.append(note('Comparing light, moon and weather…')); if (busy !== key) setTimeout(() => work(p, key).catch(() => { busy = ''; }), 30); return; }
    const r = result, top = r.moments.slice(0, 10); if (!r.sky.any) wrap.append(h('p', 'answer warn', 'The weather did not load, so only light and moon count.'));
    if (!top.length) return wrap.append(h('p', 'answer', 'Nothing of this in the period. Choose more kinds or a longer period.')); const best = r.days.reduce((a, x) => (x.score > a.score ? x : a));
    wrap.append(h('p', 'answer yes', h('b', '', document.createTextNode(T('Best day: {0}', dayText(best.d[0] + 12 * HOUR, r.p)))), h('br'), document.createTextNode(best.best ? `${title(best.best, r.p)}, ${time(best.best.t, r.p)} – ${time(best.best.end, r.p)}` : '')), h('h2', '', 'Best times'));
    wrap.append(...top.map((x, i) => button('aheadRow' + (i < 3 ? ' top' : ''), () => aim(x, r.p), h('span', '', h('b', '', document.createTextNode(`${i + 1}. ${title(x, r.p)}`)), h('small', '', document.createTextNode(`${dayText(x.t, r.p)}, ${time(x.t, r.p)} – ${time(x.end, r.p)}`)), h('small', '', document.createTextNode(reasons(x, r)))), h('em', 'score', String(x.score)))),
      h('div', 'row', button('primary', () => App.toCalendar(top.map(x => event(x, r)), 3), 'Add to my calendar'), button('', () => (window.appNative ? window.appNative.postMessage(JSON.stringify({ cmd: 'shareText', text: shareText(r) })) : App.toast(T('This works only in the Android app.'))), 'Share the plan')), h('h2', '', 'Day by day'));
    wrap.append(...r.days.map(x => button('tripDay', () => (x.best ? aim(x.best, r.p) : App.setTime(x.d[0] + 12 * HOUR)), h('span', '', document.createTextNode(dayText(x.d[0] + 12 * HOUR, r.p))), moonIcon(E.moonPhase(new Date(x.d[0] + 20 * HOUR)).angle, 18), h('i', '', (() => { const b = h('b'); b.style.width = x.score + '%'; return b; })()), h('em', '', String(x.score)))));
    const warn = r.dark && r.dark.klass >= 5 && g.wants.includes('milkyway') && button('', () => App.openPage('dark'), 'Find a darker place');
    if (warn) wrap.append(h('p', 'answer', T('Too much town light here for a good Milky Way: class {0} of 9.', r.dark.klass)), h('div', 'row', warn));
    wrap.append(note(r.sea ? 'The score goes from 0 to 100: how special the light is, times the chance that you see it. Low water near sunrise or sunset counts a little extra.' : 'The score goes from 0 to 100: how special the light is, times the chance that you see it.'), note('There is a cloud forecast for 16 days. After about five days it is a guess. For later days the app uses how clear it usually was there in the past five years.'));
  } }, 'photo');
})();
