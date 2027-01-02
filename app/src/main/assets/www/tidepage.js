// The Tides page in Data: high and low water next to the sun times. The heights come from the sea model of Open-Meteo, other days from tide.js.
(function () {
  'use strict';
  const E = Engine, N = Almanac, P = Prefs, M = Tide, MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, { s, store } = App, { h, button, rows, note, day } = App.ui;
  const iso = t => new Date(t).toISOString().slice(0, 10), spot = p => p.lat.toFixed(2) + ',' + p.lon.toFixed(2), water = () => Look.pick('#4cc3e0', '#0b7d9e');
  const FAR = 40, WEEK = 7 * DAY, jobs = new Map(); // km to the nearest sea point of the model that still counts
  const url = (p, more) => `https://marine-api.open-meteo.com/v1/marine?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}&hourly=sea_level_height_msl&timeformat=unixtime&timezone=GMT&${more}`;
  const list = j => { const t = j.hourly.time, y = j.hourly.sea_level_height_msl || []; return { start: t[0] * 1000, heights: t.map((_, i) => (y[i] == null ? null : Math.round(y[i] * 1000) / 1000)) }; };
  const times = d => d.heights.map((_, i) => d.start + i * HOUR);
  /** The tide at a place: {sea: false} or {sea, km, start, heights, fit, got, full}. Once a week a whole year is read to learn the tide, and every six hours the coming week. */
  async function get(p) {
    const at = spot(p), all = store.get('tides') || [], old = all.find(x => x.at === at), now = Date.now();
    if (old && now - old.got < 6 * HOUR && now - old.full < WEEK) return old; if (jobs.has(at)) return jobs.get(at);
    const job = (async () => {
      const whole = !old || now - old.full >= WEEK; let j;
      if (whole) { try { j = await App.getJson(url(p, `start_date=${iso(now - 365 * DAY)}&end_date=${iso(now + 6 * DAY)}`)); } catch (e) { j = await App.getJson(url(p, 'past_days=92&forecast_days=7')); } } else j = await App.getJson(url(p, 'past_days=2&forecast_days=7'));
      const got = list(j), km = App.map.distance([p.lat, p.lon], [j.latitude, j.longitude]) / 1000, some = got.heights.filter(x => x != null).length;
      let out = { at, got: now, full: whole ? now : old.full, sea: some > 24 && km < FAR, km: Math.round(km) };
      if (out.sea) { const fit = whole ? M.fit(times(got), got.heights) : old.fit, cut = Math.max(0, got.heights.length - 9 * 24); out = { ...out, fit, start: got.start + cut * HOUR, heights: got.heights.slice(cut) }; }
      store.set('tides', [out, ...(store.get('tides') || []).filter(x => x.at !== at)].slice(0, 6)); return out;
    })().finally(() => jobs.delete(at)); jobs.set(at, job);
    try { return await job; } catch (e) { if (old) return old; throw e; }
  }
  /** The height at any time: from the forecast where there is one, otherwise from the waves. */
  function heights(d) { const near = M.curve(times(d), d.heights); return t => near(t) ?? (d.fit ? M.height(d.fit, t) : null); }
  const forecast = (d, t) => t >= d.start && t < d.start + d.heights.length * HOUR;
  const size = x => { const v = P.toLength(Math.abs(x)); return (x < -0.005 ? '−' : x > 0.005 ? '+' : '') + `${T.dec(v, 1)} ${P.lengthUnit()}`; };
  const way = (f, t) => { const a = f(t - 10 * MIN), b = f(t + 10 * MIN); return a == null || b == null ? '' : T(Math.abs(b - a) < 0.015 ? 'the water stands still' : b > a ? 'the water comes up' : 'the water goes down'); };
  App.tide = { get, heights, turns: (d, a, b) => M.turns(heights(d), a, b), forecast, size, way };

  let data = null, failed = '';
  const onPage = () => !!document.querySelector('#page .tides');
  function page(box) {
    const wrap = h('div', 'tides'), at = spot(s); box.append(wrap); wrap.append(h('h2', 'title', 'Tides'));
    if (!data || data.at !== at) {
      if (failed === at) { failed = ''; return wrap.append(note('The tides did not load. Check the internet connection.'), h('div', 'row', button('', () => App.ui.redraw(), 'Try again'))); }
      wrap.append(note('Reading the sea…')); get({ lat: s.lat, lon: s.lon }).then(d => { data = d; if (onPage()) App.ui.redraw(true); }, () => { failed = at; if (onPage()) App.ui.redraw(true); }); return;
    }
    if (!data.sea) return wrap.append(h('p', 'answer', h('b', '', 'No sea here'), h('br'), 'Put the pin at the coast to see high and low water.'));
    const d = data, f = heights(d), [a, b] = App.day, e = App.ev, turns = M.turns(f, a, b), known = forecast(d, a) && forecast(d, b - HOUR), small = d.fit && M.strength(d.fit, 'M2') + M.strength(d.fit, 'K1') + M.strength(d.fit, 'O1') < 0.08;
    wrap.append(h('p', 'dim', document.createTextNode(day(s.t))));
    if (small) wrap.append(h('p', 'answer', h('b', '', 'Hardly any tide here'), h('br'), 'The wind changes the water more than the tide does.'));
    const mix = [...turns.map(x => ({ t: x.t, name: x.high ? 'High water' : 'Low water', kind: 'sea', more: size(x.height) })), ...[['Sunrise', e.sunrise, 'sun'], ['Sunset', e.sunset, 'sun']].filter(x => x[1]).map(([name, t, kind]) => ({ t, name, kind, more: `${size(f(t))}, ${way(f, t)}` }))].sort((x, y) => x.t - y.t);
    wrap.append(h('div', 'timeline', ...mix.map(x => button(x.kind, () => App.setTime(x.t), h('i'), h('span', '', h('span', '', x.name), h('small', '', document.createTextNode(x.more))), h('b', '', App.hm(x.t))))));
    const pts = []; for (let t = a; t <= b; t += 15 * MIN) pts.push([t, f(t)]); const ys = pts.map(q => q[1]).filter(q => q != null), low = Math.floor(Math.min(...ys, -0.25) * 2) / 2, high = Math.ceil(Math.max(...ys, 0.25) * 2) / 2, step = high - low > 6 ? 2 : high - low > 2.5 ? 1 : 0.5, ticks = []; for (let v = Math.ceil(low / step) * step; v <= high; v += step) ticks.push([v, (v < 0 ? '−' : '') + T.dec(P.toLength(Math.abs(v)), 1)]);
    wrap.append(Chart({ title: T('Height of the water'), x: [a, b], y: [low, high], zero: 0, xTicks: App.charts.hours(a, b), yTicks: ticks, height: 190, lines: [{ name: T('Water'), color: water(), width: 2.5, pts }], under: App.charts.light(App.sunPath), now: () => s.t, live: true, step: 10 * MIN, pick: t => App.setTime(Math.round(Math.min(t, b - MIN) / MIN) * MIN), read: t => `${App.hm(t)} · ${size(f(t))}, ${way(f, t)}` }));
    wrap.append(h('div', 'row', button('', () => App.toCalendar(mix.filter(x => x.kind === 'sea').map(x => ({ title: `${T(x.name)} ${x.more}`, t: x.t }))), 'Add to my calendar')));
    // The coming days: low water close to sunrise or sunset is good for reflections on the beach.
    const t = h('table', 'grid tideDays'), head = t.insertRow(); for (const x of ['Day', 'High water', 'Low water', 'Sunset']) head.append(h('th', '', x)); let at0 = (a + b) / 2, best = [];
    for (let i = 0; i < 10; i++) {
      const o = N.dayOf(at0 + i * DAY, s.tz), q = E.events(o[0], o[1], s, true), list = M.turns(f, ...o), tr = t.insertRow(), mine = list.find(x => !x.high && [q.sunrise, q.sunset].some(r => r && Math.abs(r - x.t) < HOUR)); if (mine) { tr.classList.add('tag'); best.push(mine); } tr.onclick = () => App.setTime(mine ? mine.t : o[0] + (s.t - a));
      tr.append(h('th', '', document.createTextNode(App.date((o[0] + o[1]) / 2, { weekday: 'short', day: 'numeric', month: 'short' })))); for (const x of [list.filter(y => y.high), list.filter(y => !y.high)]) tr.append(h('td', '', document.createTextNode(x.map(y => App.hm(y.t)).join(' ') || '–'))); tr.append(h('td', '', App.hm(q.sunset)));
    }
    wrap.append(h('h2', '', 'The next 10 days'), t, note(best.length ? 'Marked: low water within an hour of sunrise or sunset. Good for wet sand that mirrors the sky.' : 'No low water close to sunrise or sunset in these days.'));
    wrap.append(rows(['Heights count from', T('average sea level')], ['Point in the sea', P.km(d.km), 'the nearest one of the model'], ['Source', T(known ? 'forecast of the sea' : 'estimate from the past year'), known ? 'with wind and air pressure' : 'without wind and air pressure']), h('p', 'note warn', 'Only for planning photos. In harbours, river mouths and behind islands the real times can be an hour or more off. Use the official tide table before you walk on mud flats or sail.'));
  }
  App.addPage('tides', { name: 'Tides', named: () => true, draw: page }, 'weather');
})();
