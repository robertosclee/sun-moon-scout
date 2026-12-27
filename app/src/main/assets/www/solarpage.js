// The Solar panels page in Data: the best direction and tilt, and what your own panels give.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine, P = Prefs, { s, store } = App, { h, button, rows, note, dir, term } = App.ui, RAD = Math.PI / 180;
  const own = { az: null, tilt: 35, kw: 4, ...store.get('panels') }, keep = () => store.set('panels', own);
  const whole = x => Math.round(x).toLocaleString(T.locale), part = x => Math.round(100 * x) + '%', toward = () => (s.lat < 0 ? 0 : 180), degrees = x => Math.round(x) + '°';

  // ---- The weather of the last three full years, as a small table that is kept for the last places ----
  const spot = () => s.lat.toFixed(2) + ',' + s.lon.toFixed(2), lastYear = () => new Date().getUTCFullYear() - 1;
  const failed = new Map(); let busy = '';
  const known = () => (store.get('sunlight') || []).find(x => x.at === spot() && x.year === lastYear());
  async function load() {
    const at = spot(), year = lastYear(), { lat, lon } = s; if (busy === at) return; busy = at;
    try {
      const j = await App.getJson(`https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&start_date=${year - 2}-01-01&end_date=${year}-12-31&hourly=direct_normal_irradiance,diffuse_radiation&timeformat=unixtime&timezone=GMT`);
      const table = Solar.climate(j.hourly, lat, lon); if (!table.some(x => x > 0)) throw new Error('empty');
      store.set('sunlight', [{ at, year, table }, ...(store.get('sunlight') || []).filter(x => x.at !== at)].slice(0, 6)); failed.delete(at);
    } catch (e) { failed.set(at, Date.now()); }
    busy = ''; if ($('page').querySelector('.solar')) App.ui.redraw(true);
  }
  let model = null, modelKey = '';
  function current() {
    const k = known(), land = App.hills.top.alt > 1 ? App.hills.line : null, key = spot() + !!k + !!land; if (key !== modelKey) { modelKey = key; const m = Solar.place(k ? k.table : Solar.clear(s.lat, s.lon), s.lat, s.lon, land && ((az, alt) => alt < Ground.at(land, az))); model = { ...m, real: !!k, land: !!land, top: m.best(), summer: m.best(m.warm), winter: m.best(m.cold) }; }
    return model;
  }

  // ---- Reading direction and tilt from the phone ----
  const flat = 4; let reading = null; // below this tilt a direction means nothing
  $('panelPhone').addEventListener('close', () => { App.sensors(null); if ($('panelPhone').returnValue === 'use' && reading) { own.tilt = Math.round(reading.tilt); if (reading.tilt >= flat) own.az = Math.round(reading.az) % 360; keep(); App.ui.redraw(true); } });
  function measure() {
    if (!window.appNative) return App.toast(T('The compass works only in the Android app.'));
    reading = null; $('panelRead').textContent = T('Waiting for the compass…'); $('panelPhone').returnValue = ''; $('panelPhone').showModal();
    App.sensors(() => {
      const q = App.pose(); if (!q) return; const out = q.basis[2].map(x => -x); // straight out of the screen
      reading = { tilt: Math.min(90, Math.acos(Math.max(-1, Math.min(1, out[2]))) / RAD), az: (Math.atan2(out[0], out[1]) / RAD + 360) % 360 };
      $('panelRead').textContent = T('Tilt {0}, facing {1}', degrees(reading.tilt), reading.tilt < flat ? '–' : dir(reading.az));
    });
  }

  // ---- The page ----
  function draw(box) {
    const m = current(), { top } = m, az = () => own.az ?? toward(), fetching = !m.real && !(failed.get(spot()) > Date.now() - 60000);
    if (fetching) load();
    const side = m.year(top.az + 45, top.tilt) + m.year(top.az - 45, top.tilt), wrap = h('div', 'solar'); box.append(wrap);
    wrap.append(h('p', 'answer yes', h('b', '', T('Best here: facing {0}, tilted {1}', dir(top.az), degrees(top.tilt))), h('br'),
      document.createTextNode(m.real ? T('That gives about {0} kWh a year for each kWp of panels.', whole(top.kwh)) : T(fetching ? 'Getting the weather of the last three years…' : 'The weather of past years could not be loaded, so this is for a sky without clouds. With clouds the best tilt is often some degrees flatter.'))));
    if (!m.real && !fetching) wrap.append(h('div', 'row', button('', () => { failed.delete(spot()); App.ui.redraw(true); }, 'Try again')));
    wrap.append(rows(['Best tilt, all year', degrees(top.tilt)], ['Best tilt in summer', degrees(m.summer.tilt), T(s.lat < 0 ? 'October to March' : 'April to September')], ['Best tilt in winter', degrees(m.winter.tilt), T(s.lat < 0 ? 'April to September' : 'October to March')],
      ['Turned 45° to the side', '−' + part(1 - side / 2 / top.kwh), T('on average, against the best')], ['Flat on the roof', '−' + part(1 - m.year(0, 0) / top.kwh)]));

    // Your own panels
    const range = (label, max, value, step, set) => { const b = h('b'), i = h('input'); i.type = 'range'; i.min = 0; i.max = max; i.step = step; i.value = value; i.setAttribute('aria-label', T(label)); i.oninput = () => { set(+i.value); keep(); show(); }; return [h('label', 'panelSlide', h('span', '', label, b), i), b]; };
    const [azRow, azText] = range('Direction', 355, az(), 5, v => { own.az = v; }), [tiltRow, tiltText] = range('Tilt', 90, own.tilt, 1, v => { own.tilt = v; });
    const kw = h('input'); kw.type = 'number'; kw.inputMode = 'decimal'; kw.step = 'any'; kw.min = 0; kw.value = own.kw; kw.oninput = () => { const v = parseFloat(kw.value); if (v > 0 && v < 100000) { own.kw = v; keep(); show(); } };
    const out = h('div');
    wrap.append(h('h2', '', 'Your panels'), azRow, tiltRow, h('div', 'tools', h('label', '', term('Power'), h('span', '', kw, document.createTextNode(' kWp'))), button('', measure, 'Measure with my phone')), out);
    function show() {
      azText.textContent = dir(az()); tiltText.textContent = degrees(own.tilt); out.textContent = '';
      const mine = m.months(az(), own.tilt), sum = mine.reduce((a, x) => a + x, 0), share = sum / top.kwh, now = E.position('Sun', new Date(s.t), s), hit = now.up ? Solar.catches(now, az(), own.tilt) : 0, scale = m.real ? own.kw : 0;
      out.append(h('p', 'answer' + (share > 0.9 ? ' yes' : share < 0.7 ? ' warn' : ''), h('b', '', m.real ? T('About {0} kWh a year, {1} of the best', whole(sum * own.kw), part(share)) : T('{0} of the best', part(share))), ...(m.real && share < 0.98 ? [h('br'), document.createTextNode(T('The best direction and tilt would give {0} kWh more.', whole((top.kwh - sum) * own.kw)))] : [])));
      const high = Math.max(...mine), list = h('div', 'months'), month = E.parts(new Date(s.t), s.tz).month - 1, name = new Intl.DateTimeFormat(T.locale, { month: 'short', timeZone: 'UTC' });
      mine.forEach((x, i) => { const bar = h('i'); bar.style.width = 100 * x / high + '%'; list.append(h('div', i === month ? 'sel' : '', h('span', '', document.createTextNode(name.format(Date.UTC(2025, i, 5)))), h('em', '', bar), h('b', '', document.createTextNode(scale ? whole(x * scale) : part(x / high))))); });
      out.append(h('div', 'chart', h('div', 'chartHead', h('b', '', scale ? 'kWh in each month' : 'Each month against the best month')), list),
        rows([T('At {0}', App.hm(s.t)), now.up ? T('{0} of the direct sunlight', part(hit)) : 'The sun is down', now.up ? (hit ? '100% is when the sun shines straight on the panel' : 'the sun is behind the panel') : '']));
    }
    show();

    // Direction against tilt
    const sides = (s.lat < 0 ? [270, 315, 0, 45, 90] : [90, 135, 180, 225, 270]), t = h('table', 'grid heat'), head = t.insertRow(); head.append(h('th', '', 'Tilt')); for (const a of sides) head.append(h('th', '', document.createTextNode(T.dir(E.compass(a)))));
    for (const tilt of [0, 15, 30, 45, 60, 90]) { const tr = t.insertRow(); tr.append(h('th', '', document.createTextNode(degrees(tilt)))); for (const a of sides) { const x = m.year(a, tilt) / top.kwh, td = h('td', '', document.createTextNode(part(x))); td.style.background = `rgba(207,137,12,${Math.max(0, (x - 0.4) * 0.9).toFixed(2)})`; tr.append(td); } }
    wrap.append(h('h2', '', 'Part of the best, for other roofs'), t, note('A roof facing east and west gives less in total, but more in the morning and evening, when many homes use power.'),
      h('h2', '', 'Is there shade?'), h('p', '', 'Shade is not counted above. Stand where the panels go and open Live: the paths of the sun in December, today and June are drawn over the picture. Where a tree or roof covers a path, the panels are in the shade at that hour.'),
      h('div', 'row', button('primary', () => { P.set('solstices', true); App.applyPrefs(); App.setView('live'); }, 'Check for shade in Live')),
      note(m.real ? T('Worked out from the hourly sunlight of {0} to {1} by Open-Meteo, for a system that loses 20% to heat, cables, inverter and dirt. A year can differ by about 10%.', lastYear() - 2, lastYear()) : 'Worked out for a sky without clouds.'), ...(m.land ? [note('The hills around are counted.')] : []));
  }
  App.watchers.push({ hills: () => { if ($('page').querySelector('.solar')) App.ui.redraw(true); } });
  App.addPage('solar', { name: 'Solar panels', time: true, draw }, 'photo');
})();
