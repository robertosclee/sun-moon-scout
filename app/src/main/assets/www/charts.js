// The Charts screen, and the charts that other screens borrow through App.charts.
(function () {
  'use strict';
  const E = Engine, N = Almanac, P = Prefs, { s } = App, { h, button, rows, note, num, az, pct, moonIcon } = App.ui, RAD = Math.PI / 180, MIN = 60000, HOUR = 3600000, DAY = 86400000;
  let SUN, MOON, CLOUD, RAIN, CORE, SET; const FONT = 'px system-ui,Roboto,sans-serif';
  // Quiet versions of the colours on the time slider, so the lines stay readable on top.
  const LIGHT = [6, -0.833, -4, -6, -12, -18, -91].map(a => [a, '']), light = a => LIGHT.find(x => a >= x[0])[1];
  Look.each(() => {
    [SUN, MOON, CLOUD, RAIN, CORE, SET] = Look.pick(['#cf890c', '#6f97f0', '#2fa587', '#3f8cff', '#9d86e9', '#e0603a'], ['#a05c00', '#2f5fd0', '#0f7a60', '#1668d8', '#6b4fc4', '#c03d17']);
    Look.pick(['#2c4a68', '#5b4a2a', '#54382f', '#2b3f74', '#202f58', '#192344', '#111828'], ['#eaf4ff', '#ffe9b8', '#ffd9c7', '#d3ddf7', '#bccaee', '#a9b8e0', '#98a8d3']).forEach((c, i) => { LIGHT[i][1] = c; });
  });
  const LIGHT_KEY = [['Day', 0], ['Golden hour', 1], ['Civil', 3], ['Nautical', 4], ['Astronomical', 5], ['Night', 6]];
  const lightKey = () => { const k = h('div', 'chartKey'); for (const [n, i] of LIGHT_KEY) { const b = h('i', 'fill'); b.style.background = LIGHT[i][1]; k.append(h('span', '', b, App.ui.term(n))); } return k; };
  const deg = x => num(x, P.dp()) + '°', hours = m => `${Math.floor(m / 60)}${T('h')} ${String(Math.round(m) % 60).padStart(2, '0')}m`;
  let kept = new Map();
  const once = (kind, id, make) => { const k = [kind, s.lat, s.lon, s.ground, s.above, s.seaView, s.tz, id].join('|'); if (!kept.has(k)) { if (kept.size > 12) kept.clear(); kept.set(k, make()); } return kept.get(k); };

  // ---- One day ----
  function hourTicks(from, to, every = 3) {
    const out = []; for (let t = Math.ceil(from / (15 * MIN)) * 15 * MIN; t <= to; t += 15 * MIN) { const o = E.parts(new Date(t), s.tz); if (!o.minute && o.hour % every === 0) out.push([t, P.hour(o.hour)]); } return out;
  }
  const lightBands = path => (g, X, Y, w, hh) => { for (let i = 0; i < path.length - 1; i++) { g.fillStyle = light((path[i].alt + path[i + 1].alt) / 2); g.fillRect(X(path[i].t), 0, X(path[i + 1].t) - X(path[i].t) + 0.6, hh + 20); } };
  const pts = path => path.map(p => [p.t, p.alt]);
  function scale(lines, night = P.night) {
    const all = lines.flatMap(l => l.pts.map(p => p[1])), lo = night ? Math.max(-90, Math.floor(Math.min(...all) / 15) * 15) : 0, hi = Math.min(90, Math.max(15, Math.ceil((Math.max(...all) + 2) / 15) * 15)), step = hi - lo > 90 ? 30 : 15, y = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) y.push([v, num(v, 0) + '°']); return { y: [lo, hi], yTicks: y };
  }
  function dayChart(only) {
    const [a, b] = App.day, sun = App.sunPath, moon = App.moonPath, e = App.ev, lines = [];
    if (only !== 'Moon' && P.solstices) for (const x of App.extremes()) lines.push({ name: x.name, color: SUN, width: 1.2, dash: x.month === 6 ? [6, 4] : [2, 4], quiet: true, pts: x.path.map(p => [a + p.t - x.from, p.alt]) });
    if (only !== 'Moon') lines.push({ name: T('Sun'), color: SUN, width: 2.5, pts: pts(sun) });
    if (only !== 'Sun') lines.push({ name: T('Moon'), color: MOON, width: 2.5, pts: pts(moon) });
    return Chart({
      title: T(only === 'Sun' ? 'Height of the sun today' : only === 'Moon' ? 'Height of the moon today' : 'Height through the day'), height: 200, x: [a, b], ...scale(lines), zero: 0, xTicks: hourTicks(a, b), lines, under: lightBands(sun),
      over: (g, X, Y) => { // the moments of rise and set
        g.font = '600 11' + FONT; g.textAlign = 'center';
        for (const [t, c] of [...(only === 'Moon' ? [] : [[e.sunrise, SUN], [e.sunset, SUN]]), ...(only === 'Sun' ? [] : [[e.moonrise, MOON], [e.moonset, MOON]])]) if (t) { g.fillStyle = c; g.beginPath(); g.arc(X(t), Y(0), 3.5, 0, 7); g.fill(); }
      },
      now: () => s.t, live: true, step: 10 * MIN, pick: t => App.setTime(Math.round(Math.min(t, b - MIN) / MIN) * MIN),
      read: t => [App.hm(t), only !== 'Moon' && `${T('Sun')} ${deg(E.position('Sun', new Date(t), s).alt)}`, only !== 'Sun' && `${T('Moon')} ${deg(E.position('Moon', new Date(t), s).alt)}`].filter(Boolean).join(' · ')
    });
  }

  // ---- Weather ----
  const PERCENT = { y: [0, 100], yTicks: [[0, '0%'], [50, '50%'], [100, '100%']] };
  function weatherCharts(from, to) {
    const list = (App.wx || []).filter(w => w.t >= from && w.t <= to); if (list.length < 4) return [];
    const x = [list[0].t, list[list.length - 1].t], line = k => list.map(w => [w.t, w[k]]), temps = list.map(w => P.degrees(w.temp)), lo = Math.floor((Math.min(...temps) - 1) / 5) * 5, hi = Math.ceil((Math.max(...temps) + 1) / 5) * 5, y = [];
    for (let v = lo; v <= hi; v += hi - lo > 20 ? 10 : 5) y.push([v, num(v, 0) + '°']);
    const common = { x, xTicks: hourTicks(x[0], x[1], x[1] - x[0] > 30 * HOUR ? 6 : 3), now: () => s.t, live: true, step: HOUR, pick: t => App.setTime(Math.round(t / MIN) * MIN) }, near = t => list.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    return [
      Chart({ ...common, title: T('Clouds and rain'), ...PERCENT, lines: [{ name: T('Clouds'), color: CLOUD, area: true, pts: line('cloud') }, { name: T('Chance of rain'), color: RAIN, pts: line('rain') }], read: t => { const w = near(t); return `${App.hm(w.t)} · ${T('cloud {0}%', w.cloud)}${w.rain == null ? '' : ' · ' + T('rain {0}%', w.rain)}`; } }),
      Chart({ ...common, title: T('Temperature'), height: 120, y: [lo, hi], yTicks: y, lines: [{ name: '', color: SUN, pts: list.map((w, i) => [w.t, temps[i]]) }], read: t => { const w = near(t); return `${App.hm(w.t)} · ${P.temp(w.temp)}`; } })
    ];
  }

  // ---- The centre of the Milky Way, from noon to noon ----
  function milkyChart() {
    const a = (App.day[0] + App.day[1]) / 2, b = a + DAY, sun = E.path('Sun', a, b, s, 15), core = sun.map(p => [p.t, N.starPosition('Star1', new Date(p.t), s).alt]), lines = [{ name: '', color: CORE, width: 2.5, pts: core }];
    return Chart({ title: T('Height tonight'), x: [a, b], ...scale(lines, true), zero: 0, xTicks: hourTicks(a, b), lines, under: lightBands(sun), now: () => s.t, step: 10 * MIN, pick: t => App.setTime(Math.round(t / MIN) * MIN), read: t => `${App.hm(t)} · ${deg(N.starPosition('Star1', new Date(t), s).alt)}` });
  }

  // ---- One year ----
  const year = () => E.parts(new Date(s.t), s.tz).year, dayNumber = () => { const o = E.parts(new Date(s.t), s.tz); return Math.round((Date.UTC(o.year, o.month - 1, o.day) - Date.UTC(o.year, 0, 1)) / DAY); };
  const month = new Intl.DateTimeFormat(T.locale, { month: 'narrow', timeZone: 'UTC' }), dayText = new Intl.DateTimeFormat(T.locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  function yearChart(list, o) {
    const y = list[0].d[0], ticks = Array.from({ length: 12 }, (_, i) => [(Date.UTC(y, i, 15) - Date.UTC(y, 0, 1)) / DAY, month.format(Date.UTC(y, i, 15))]), at = x => list[Math.max(0, Math.min(list.length - 1, Math.round(x)))];
    return Chart({ ...o, x: [0, list.length - 1], xTicks: ticks, now: dayNumber, step: 1, pick: x => App.setDate(...at(x).d), read: x => { const r = at(x); return `${dayText.format(Date.UTC(r.d[0], r.d[1] - 1, r.d[2]))} · ${o.say(r)}`; } });
  }
  const sunYear = () => once('sun', year(), () => N.yearSun(year(), s, s.tz)), moonYear = () => once('moon', year(), () => N.yearMoon(year(), s.tz));
  const clockOf = m => { const v = ((Math.round(m) % 1440) + 1440) % 1440, p = n => String(n).padStart(2, '0'); return P.clockText(`${p(Math.floor(v / 60))}:${p(v % 60)}`); };
  const upText = r => (r.up <= 0 ? T('the sun stays down') : r.up >= 720 ? T('the sun stays up') : `${clockOf(r.noon - r.up)} – ${clockOf(r.noon + r.up)}`);
  function daylightChart() {
    const list = sunYear(), limits = [[-18, 5], [-12, 4], [-6, 3], [-4, 2], [null, 1], [6, 0]], bands = list.map(r => limits.map(([a, i]) => [a == null ? r.up : r.half(a), LIGHT[i][1]]));
    return yearChart(list, {
      title: T('Light through the year'), height: 230, y: [0, 1440], yTicks: [0, 6, 12, 18, 24].map(v => [v * 60, P.hour(v % 24)]), lines: [],
      under: (g, X, Y, w, hh) => {
        g.fillStyle = LIGHT[6][1]; g.fillRect(0, 0, w + 60, hh + 20);
        list.forEach((r, i) => { const x = Math.floor(X(i - 0.5)), wide = Math.ceil(X(i + 0.5)) - x; for (const [half, c] of bands[i]) if (half > 0) { g.fillStyle = c; for (const k of half >= 720 ? [0] : [-1440, 0, 1440]) { const top = Math.min(1440, r.noon + half + k), low = Math.max(0, r.noon - half + k); if (half >= 720) { g.fillRect(x, Y(1440), wide, Y(0) - Y(1440)); } else if (top > low) g.fillRect(x, Y(top), wide, Y(low) - Y(top)); } } });
      },
      over: (g, X, Y, w) => { // sunrise, sunset and the chosen clock time
        g.strokeStyle = Look.pick('#f0a92b', '#a05c00'); g.lineWidth = 1.8;
        for (const k of [-1, 1]) { g.beginPath(); let on = false, was = 0; list.forEach((r, i) => { if (r.up <= 0 || r.up >= 720) { on = false; return; } const v = (((r.noon + k * r.up) % 1440) + 1440) % 1440; on && Math.abs(v - was) < 200 ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)); on = true; was = v; }); g.stroke(); }
        const o = E.parts(new Date(s.t), s.tz); g.fillStyle = Look.strong; g.fillRect(X(0), Y(o.hour * 60 + o.minute), w, 1);
      },
      say: upText
    });
  }
  const lengthChart = () => yearChart(sunYear(), { title: T('Day length'), y: [0, 24], yTicks: [0, 6, 12, 18, 24].map(v => [v, v + T('h')]), lines: [{ name: '', color: SUN, area: true, width: 2.5, pts: sunYear().map((r, i) => [i, r.length / 60]) }], say: r => hours(r.length) });
  const topChart = () => { const list = sunYear(), lo = Math.min(0, Math.floor(Math.min(...list.map(r => r.top)) / 30) * 30); return yearChart(list, { title: T('Highest point of the sun'), y: [lo, 90], yTicks: [-30, 0, 30, 60, 90].filter(v => v >= lo).map(v => [v, num(v, 0) + '°']), zero: 0, lines: [{ name: '', color: SUN, width: 2.5, pts: list.map((r, i) => [i, r.top]) }], say: r => deg(r.top) }); };
  const sideChart = () => yearChart(sunYear(), { title: T('Where the sun rises and sets'), y: [0, 360], yTicks: [0, 90, 180, 270, 360].map((v, i) => [v, T.dir('NESWN'[i])]), lines: [{ name: T('Sunrise'), color: SUN, pts: sunYear().map((r, i) => [i, r.rise == null ? null : P.az(r.rise)]) }, { name: T('Sunset'), color: SET, pts: sunYear().map((r, i) => [i, r.set == null ? null : P.az(r.set)]) }], say: r => (r.rise == null ? upText(r) : `${az(r.rise)} – ${az(r.set)}`) });
  const litChart = () => yearChart(moonYear(), { title: T('Moon phases through the year'), ...PERCENT, lines: [{ name: '', color: MOON, area: true, pts: moonYear().map((r, i) => [i, r.lit * 100]) }], say: r => T('{0} lit', pct(r.lit)) });
  const farChart = () => yearChart(moonYear(), { title: T('Distance to the moon'), y: [350000, 410000], yTicks: [360000, 380000, 400000].map(v => [v, Math.round(P.units === 'imperial' ? v / 1609.344 : v / 1000) + 'k']), lines: [{ name: '', color: MOON, pts: moonYear().map((r, i) => [i, r.km]) }],
    over: (g, X, Y, w) => { g.strokeStyle = Look.pick('#ff8a4c', '#b8430f'); g.setLineDash([4, 4]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(X(0), Y(N.SUPERMOON_KM)); g.lineTo(X(0) + w, Y(N.SUPERMOON_KM)); g.stroke(); g.setLineDash([]); }, say: r => App.ui.km(r.km) });

  // ---- An eclipse at the pin ----
  function eclipseChart(e, q) {
    const list = Array.from({ length: 121 }, (_, i) => { const t = q.begin + (q.end - q.begin) * i / 120, v = Eclipse.look(e, t, s.lat, s.lon); return [t, 100 * N.overlap(Math.hypot(v.x, v.y), v.size)]; }), ticks = []; for (let t = Math.ceil(q.begin / (30 * MIN)) * 30 * MIN; t <= q.end; t += 30 * MIN) ticks.push([t, App.hm(t)]);
    return Chart({ title: T(e.body === 'Sun' ? 'How much of the sun is covered' : 'How much of the moon is in the dark shadow'), height: 140, x: [q.begin, q.end], ...PERCENT, xTicks: ticks, lines: [{ name: '', color: e.body === 'Sun' ? SUN : SET, area: true, width: 2.5, pts: list }], now: () => s.t, live: true, step: MIN, pick: t => App.setTime(Math.round(t / MIN) * MIN), read: t => { const v = Chart.at(list, t); return `${App.hm(t)} · ${v > 99 && v < 100 ? T.dec(Math.floor(v * 10) / 10, 1) : Math.round(v)}%`; } });
  }

  // ---- The world: day and night ----
  let land = null, probe = null;
  function landPicture() {
    if (land) return land; land = document.createElement('canvas'); land.width = 1080; land.height = 540; const g = land.getContext('2d');
    g.fillStyle = '#2f5f8f'; g.fillRect(0, 0, 1080, 540); g.fillStyle = '#7fa06a'; g.strokeStyle = '#4c6b46';
    for (const r of LAND) { g.beginPath(); for (let i = 0; i < r.length; i += 2) g.lineTo((r[i] + 180) * 3, (90 - r[i + 1]) * 3); g.closePath(); g.fill(); g.stroke(); } return land;
  }
  function world(box) {
    const c = h('canvas', 'world'), say = h('p', 'chartSay'), low = h('table', 'kv'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', T('Day and night on the world map'));
    const shade = document.createElement('canvas'); shade.width = 240; shade.height = 120;
    const place = p => `${T.dec(p.lat, 1)}° ${p.lat < 0 ? T.dir('S') : 'N'}, ${T.dec(p.lon, 1)}° ${p.lon < 0 ? 'W' : T.dir('E')}`;
    const paint = () => {
      const r = window.devicePixelRatio || 1, w = c.clientWidth, hh = w / 2; if (!w) return; c.style.height = hh + 'px'; if (c.width !== Math.round(w * r)) { c.width = Math.round(w * r); c.height = Math.round(hh * r); }
      const g = c.getContext('2d'), x = p => (p.lon + 180) / 360 * w, y = p => (90 - p.lat) / 180 * hh, sun = N.overhead('Sun', s.t), moon = N.overhead('Moon', s.t); g.setTransform(r, 0, 0, r, 0, 0); g.drawImage(landPicture(), 0, 0, w, hh);
      const k = shade.getContext('2d'), img = k.createImageData(240, 120), sd = Math.sin(sun.lat * RAD), cd = Math.cos(sun.lat * RAD), col = Array.from({ length: 240 }, (_, i) => Math.cos(((i + 0.5) * 1.5 - 180 - sun.lon) * RAD));
      for (let j = 0; j < 120; j++) { const la = (90 - (j + 0.5) * 1.5) * RAD, a = Math.sin(la) * sd, b = Math.cos(la) * cd; for (let i = 0; i < 240; i++) { const alt = Math.asin(a + b * col[i]) / RAD, o = (j * 240 + i) * 4; img.data[o] = 6; img.data[o + 1] = 10; img.data[o + 2] = 28; img.data[o + 3] = alt > -0.833 ? 0 : alt > -6 ? 80 : alt > -12 ? 125 : alt > -18 ? 160 : 190; } }
      k.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(shade, 0, 0, w, hh);
      const dot = (p, size, fill, edge) => { g.beginPath(); g.arc(x(p), y(p), size, 0, 7); g.fillStyle = fill; g.fill(); g.strokeStyle = edge; g.lineWidth = 2; g.stroke(); };
      dot(sun, 9, Sky.SUN, '#fff'); g.save(); Sky.moon(g, x(moon), y(moon), 8, E.moonPhase(new Date(s.t)).angle); g.restore(); dot(s, 5, '#e5383b', '#fff'); if (probe) dot(probe, 5, '#0000', '#fff');
      const at = probe || s, q = E.position('Sun', new Date(s.t), { lat: at.lat, lon: at.lon, ground: 0, above: 0 });
      say.textContent = `${probe ? place(at) : s.name || T('The pin on the map')}: ${P.time(s.t, E.timeZone(at.lat, at.lon))}, ${T(q.up ? 'the sun is {0} high' : 'the sun is {0} (down)', deg(q.alt))}`;
      low.textContent = ''; for (const [n, v] of [['Sun straight above', place(sun)], ['Moon straight above', place(moon)]]) { const tr = low.insertRow(); tr.append(h('th', '', n), h('td', '', v)); }
    };
    c.onclick = e => { const b = c.getBoundingClientRect(); probe = { lat: Math.max(-85, Math.min(85, 90 - (e.clientY - b.top) / b.height * 180)), lon: Math.max(-180, Math.min(179.9, (e.clientX - b.left) / b.width * 360 - 180)) }; paint(); };
    Chart.follow(c, paint);
    box.append(h('div', 'chart', h('div', 'chartHead', h('b', '', 'Day and night on the world map')), c, say), low, note('Tap the map to see the local time and the sun at that spot. The darker the shade, the darker the sky.'),
      h('div', 'row', button('', () => { if (probe) { const p = probe; probe = null; App.go(p.lat, p.lon); App.ui.redraw(true); } else App.toast(T('Tap a spot on the map first.')); }, 'Put the pin there')));
    requestAnimationFrame(paint);
  }

  // ---- The dome of the sky, from outside ----
  const eye = { turn: null, tilt: 28 }; let following = false;
  function stopFollowing() { if (!following) return; following = false; App.sensors(null); const b = document.querySelector('.follow'); if (b) b.classList.remove('primary'); }
  function dome(box) {
    const c = h('canvas', 'dome'), title = T('The path of the sun and moon in 3D'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', title); if (eye.turn == null) eye.turn = s.lat < 0 ? 0 : 180;
    const paint = () => {
      const r = window.devicePixelRatio || 1, w = c.clientWidth, hh = c.clientHeight; if (!w) return; if (c.width !== Math.round(w * r) || c.height !== Math.round(hh * r)) { c.width = Math.round(w * r); c.height = Math.round(hh * r); }
      const g = c.getContext('2d'), R = Math.min(w / 2 - 26, hh / 2 - 18), a0 = eye.turn * RAD, p = eye.tilt * RAD, cy = hh / 2 + (P.below ? 0 : R * 0.28 * Math.cos(p)); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, hh); g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const flat = (e, n, u) => [w / 2 + R * (e * Math.cos(a0) - n * Math.sin(a0)), cy - R * (u * Math.cos(p) + (e * Math.sin(a0) + n * Math.cos(a0)) * Math.sin(p))];
      const V = (z, alt, k = 1) => { const a = alt * RAD, d = z * RAD; return flat(k * Math.cos(a) * Math.sin(d), k * Math.cos(a) * Math.cos(d), k * Math.sin(a)); };
      const line = (list, color, width, dash) => { g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash || []); g.beginPath(); let on = false; for (const q of list) { if (!q) { on = false; continue; } on ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); on = true; } g.stroke(); g.setLineDash([]); };
      const part = (path, up) => path.map(q => ((q.alt >= -0.8) === up ? V(q.az, q.alt) : null)), circle = (alt, k = 1) => Array.from({ length: 73 }, (_, i) => V(i * 5, alt, k));
      if (P.below) { line(part(App.moonPath, false), MOON + '66', 1.5, [3, 5]); line(part(App.sunPath, false), SUN + '80', 1.5, [3, 5]); }
      g.fillStyle = Look.pick('#1b2331d8', '#e8edf6d8'); g.beginPath(); circle(0).forEach(q => g.lineTo(q[0], q[1])); g.fill(); line(circle(0), Look.dim, 1.5);
      if (P.grid !== 'off') { for (const alt of [30, 60]) line(circle(alt), Look.faint, 1); for (let z = 0; z < 180; z += 45) line(Array.from({ length: 37 }, (_, i) => V(z, i * 5)), Look.faint, 1); }
      for (let i = 0; i < 360; i += 15) { const z = i + P.offset(), main = i % 90 === 0; line([V(z, 0, main ? 0.9 : 0.95), V(z, 0)], Look.dim, main ? 2 : 1); if (i % 45 === 0) { const q = V(z, 0, 1.1); g.font = (main ? '700 15' : '11') + FONT; g.fillStyle = i ? Look.text : Look.north; g.fillText(T.dir(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][i / 45]), q[0], q[1]); } }
      const sun = E.position('Sun', new Date(s.t), s), moon = E.position('Moon', new Date(s.t), s), foot = flat(0, 0, 0), stick = flat(0, 0, 0.16);
      if (sun.alt > 1) { const k = Math.min(0.95, 0.16 / Math.tan(sun.alt * RAD)); line([foot, V(sun.az + 180, 0, k)], '#000000b0', 5); }
      line([foot, stick], Look.text, 4);
      if (P.solstices) for (const x of App.extremes()) line(part(x.path, true), SUN + '90', 1.3, x.month === 6 ? [7, 4] : [2, 4]);
      line(part(App.moonPath, true), MOON, 2.5); line(part(App.sunPath, true), SUN, 3);
      g.font = '11' + FONT;
      for (const [path, color] of [[App.moonPath, MOON], [App.sunPath, SUN]]) for (const q of path) { const o = E.parts(new Date(q.t), s.tz); if (o.minute || o.hour % (color === SUN ? 1 : 3) || q.alt < 0) continue; const v = V(q.az, q.alt), t = V(q.az, q.alt, 1.09); g.fillStyle = color; g.beginPath(); g.arc(v[0], v[1], 3, 0, 7); g.fill(); if (o.hour % (P.clock === '24' ? 1 : 3)) continue; g.fillStyle = Look.soft; g.fillText(P.hour(o.hour), t[0], t[1]); }
      const set = [[moon, 'Moon'], [sun, 'Sun']]; for (const [q, n] of set) { if (!q.up && !P.below) continue; const v = V(q.az, q.alt); g.globalAlpha = q.up ? 1 : 0.45; if (q.up) line([foot, v], (n === 'Sun' ? SUN : MOON) + '80', 1.5); if (n === 'Sun') { g.fillStyle = Sky.SUN; g.beginPath(); g.arc(v[0], v[1], 11, 0, 7); g.fill(); } else Sky.moon(g, v[0], v[1], 10, E.moonPhase(new Date(s.t)).angle); g.globalAlpha = 1; }
    };
    let last = null; c.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); stopFollowing(); });
    c.addEventListener('pointermove', e => { if (!last) return; eye.turn = (eye.turn - (e.clientX - last[0]) * 0.5 + 360) % 360; eye.tilt = Math.max(5, Math.min(90, eye.tilt + (e.clientY - last[1]) * 0.4)); last = [e.clientX, e.clientY]; paint(); });
    for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { last = null; });
    const look = (turn, tilt) => () => { stopFollowing(); eye.turn = turn; eye.tilt = tilt; paint(); };
    const follow = button('follow', () => { if (following) return stopFollowing(); if (!window.appNative) return App.toast(T('The compass works only in the Android app.')); following = true; follow.classList.add('primary'); App.sensors(a => { if (!c.isConnected) return stopFollowing(); eye.turn = a; paint(); }); }, 'Turn with my phone');
    Chart.follow(c, paint);
    box.append(h('div', 'chart', h('div', 'chartHead', h('b', '', document.createTextNode(title))), c), h('div', 'row', follow, button('', look(180, 28), 'From the side'), button('', look(0, 90), 'From above')),
      note('Drag to turn and tilt it. You stand in the middle, at the white stick. The dots are the hours, and the dashed part is below the horizon.'));
    requestAnimationFrame(paint);
  }

  // ---- Shadow ----
  const shadowAt = t => { const q = E.position('Sun', new Date(t), s); return q.alt > 0.5 ? { len: P.object / Math.tan(q.alt * RAD), az: (q.az + 180) % 360 } : null; };
  App.shadowAt = shadowAt;
  function shadow(box) {
    const c = h('canvas', 'dome'), low = h('div'), size = h('input'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', T('The shadow from above'));
    const trail = App.sunPath.filter(q => q.alt > 0.5).map(q => ({ t: q.t, az: (q.az + 180) % 360, len: P.object / Math.tan(q.alt * RAD) })), least = trail.length ? Math.min(...trail.map(q => q.len)) : P.object, reach = Math.min(P.object * 12, Math.max(P.object * 2, least * 3));
    const paint = () => {
      const r = window.devicePixelRatio || 1, w = c.clientWidth, hh = c.clientHeight; if (!w) return; if (c.width !== Math.round(w * r) || c.height !== Math.round(hh * r)) { c.width = Math.round(w * r); c.height = Math.round(hh * r); }
      const g = c.getContext('2d'), R = Math.min(w, hh) / 2 - 24, now = shadowAt(s.t), pt = (z, m) => [w / 2 + R * m / reach * Math.sin(z * RAD), hh / 2 - R * m / reach * Math.cos(z * RAD)]; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, hh); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#c9cdbf'; g.beginPath(); g.arc(w / 2, hh / 2, R, 0, 7); g.fill();
      const unit = P.toLength(reach) / 3, p10 = 10 ** Math.floor(Math.log10(unit)), step = P.fromLength([1, 2, 5, 10].map(k => k * p10).filter(v => v <= unit * 1.01).pop() || p10);
      g.strokeStyle = '#00000030'; g.lineWidth = 1; g.fillStyle = '#3c4335'; g.font = '11' + FONT; for (let m = step; m < reach; m += step) { g.beginPath(); g.arc(w / 2, hh / 2, R * m / reach, 0, 7); g.stroke(); const q = pt(180, m); g.fillText(P.metres(m, P.toLength(m) < 10 && P.toLength(step) % 1 ? 1 : 0), q[0], q[1] - 7); }
      g.save(); g.beginPath(); g.arc(w / 2, hh / 2, R, 0, 7); g.clip();
      g.strokeStyle = '#8a5a06'; g.lineWidth = 2; g.beginPath(); trail.forEach(q => { const v = pt(q.az, q.len); g.lineTo(v[0], v[1]); }); g.stroke();
      let near = null;
      for (const q of trail) { const o = E.parts(new Date(q.t), s.tz); if (o.minute || q.len > reach * 0.97) continue; const v = pt(q.az, q.len); g.fillStyle = '#8a5a06'; g.beginPath(); g.arc(v[0], v[1], 3, 0, 7); g.fill(); g.fillStyle = '#2b2410'; const u = pt(q.az, q.len + reach * 0.07); if (near && Math.hypot(u[0] - near[0], u[1] - near[1]) < (P.clock === '24' ? 15 : 30)) continue; near = u; g.fillText(P.hour(o.hour), u[0], u[1]); }
      if (now) { const v = pt(now.az, Math.min(now.len, reach * 2)); g.strokeStyle = P.shadowColor; g.globalAlpha = 0.85; g.lineWidth = 9; g.beginPath(); g.moveTo(w / 2, hh / 2); g.lineTo(v[0], v[1]); g.stroke(); g.globalAlpha = 1; }
      g.restore(); g.fillStyle = '#10151f'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(w / 2, hh / 2, 6, 0, 7); g.fill(); g.stroke();
      g.font = '700 14' + FONT; for (let i = 0; i < 4; i++) { const z = (i * 90 + P.offset()) * RAD; g.fillStyle = i ? Look.text : Look.north; g.fillText(T.dir('NESW'[i]), w / 2 + (R + 13) * Math.sin(z), hh / 2 - (R + 13) * Math.cos(z)); }
      low.textContent = ''; low.append(rows(['Shadow length', now ? P.metres(now.len, P.toLength(now.len) < 100 ? 1 : 0) : T('none, the sun is down')], ['Points to', now ? App.ui.dir(now.az) : '–']));
    };
    size.type = 'number'; size.inputMode = 'decimal'; size.min = 0.1; size.step = 'any'; size.value = +P.toLength(P.object).toFixed(1); size.onchange = () => { const v = P.fromLength(parseFloat(size.value)); if (v > 0) P.set('object', Math.min(1000, v)); App.ui.redraw(true); App.redrawMap(); };
    Chart.follow(c, paint); const top = P.toLength(reach), unit = P.lengthUnit(), long = trail.map(q => [q.t, Math.min(top * 1.5, P.toLength(q.len))]);
    box.append(h('div', 'fields', h('label', '', 'Height of the object (tree, house, person)', h('span', '', size, document.createTextNode(' ' + unit)))), h('div', 'chart', h('div', 'chartHead', h('b', '', 'The shadow from above')), c), low);
    if (trail.length > 1) box.append(Chart({ title: T('Shadow length through the day'), height: 150, x: App.day, y: [0, top], yTicks: [0, 0.5, 1].map(k => [top * k, String(top < 10 ? T.dec(top * k, 1) : Math.round(top * k))]), xTicks: hourTicks(...App.day), under: lightBands(App.sunPath), lines: [{ name: '', color: SUN, width: 2.5, pts: long }], now: () => s.t, live: true, step: 10 * MIN, pick: t => App.setTime(Math.round(Math.min(t, App.day[1] - MIN) / MIN) * MIN), read: t => { const q = shadowAt(t); return `${App.hm(t)} · ${q ? P.metres(q.len, P.toLength(q.len) < 100 ? 1 : 0) : T('no shadow')}`; } }));
    box.append(h('div', 'row', button('', () => { if (!P.mapShadow) P.set('mapShadow', true); App.setMap('sat'); const q = shadowAt(s.t); App.map.setView([s.lat, s.lon], q && q.len > 150 ? 17 : 19); if (!q) App.toast(T('The sun is down, so there is no shadow now.')); }, 'Show it on the satellite map')), note('For flat ground. The line is where the end of the shadow runs, with the hours next to it.'));
    requestAnimationFrame(paint);
  }

  // ---- The moon by month ----
  function calendar(box) {
    const o = E.parts(new Date(s.t), s.tz), first = Date.UTC(o.year, o.month - 1, 1), count = new Date(Date.UTC(o.year, o.month, 0)).getUTCDate(), lead = App.daysBefore(first), list = moonYear(), base = Math.round((first - Date.UTC(o.year, 0, 1)) / DAY), grid = h('div', 'moons');
    const step = n => () => { const d = new Date(Date.UTC(o.year, o.month - 1 + n, 1)), max = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); App.setDate(d.getUTCFullYear(), d.getUTCMonth() + 1, Math.min(o.day, max)); };
    const back = button('', step(-1), '‹'), next = button('', step(1), '›'); back.setAttribute('aria-label', T('Previous month')); next.setAttribute('aria-label', T('Next month'));
    for (const d of App.weekDays()) grid.append(h('small', '', document.createTextNode(d))); for (let i = 0; i < lead; i++) grid.append(h('span'));
    for (let i = 1; i <= count; i++) { const m = list[base + i - 1], b = button(i === o.day ? 'sel' : '', () => App.setDate(o.year, o.month, i), document.createTextNode(String(i)), moonIcon(m.angle, 28)); b.setAttribute('aria-label', `${i}, ${T('{0} lit', pct(m.lit))}`); grid.append(b); }
    box.append(h('div', 'yearNav', back, h('b', '', document.createTextNode(new Intl.DateTimeFormat(T.locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first))), next), grid);
  }

  // ---- Pages ----
  const yearNav = () => { const y = year(), o = E.parts(new Date(s.t), s.tz), go = n => () => App.setDate(y + n, o.month, Math.min(o.day, 28)), a = button('', go(-1), '‹'), b = button('', go(1), '›'); a.setAttribute('aria-label', T('Previous year')); b.setAttribute('aria-label', T('Next year')); return h('div', 'yearNav', a, h('b', '', String(y)), b); };
  const page = (key, name, draw, more) => App.addPage(key, { name, tab: 'charts', draw, ...more });
  page('cDay', 'Day', box => { box.append(h('h2', '', document.createTextNode(App.ui.day(s.t))), dayChart(), lightKey(), note('Drag over a chart to choose a time.'), ...weatherCharts(...App.day)); }, { weather: true });
  page('cYear', 'Year', box => { box.append(yearNav(), daylightChart(), lightKey(), note('The lines are sunrise and sunset. Drag over a chart and let go to choose a date.'), lengthChart(), topChart(), sideChart()); }, { year: true });
  page('cMoon', 'Moon', box => { calendar(box); box.append(dayChart('Moon'), litChart(), farChart(), note(T('A full moon below the dashed line ({0}) is a supermoon.', App.ui.km(N.SUPERMOON_KM)))); });
  page('cDome', '3D', dome);
  page('cShadow', 'Shadow', shadow);
  page('cWorld', 'World', world, { named: () => true });

  App.charts = { day: dayChart, weather: weatherCharts, milky: milkyChart, length: lengthChart, lit: litChart, eclipse: eclipseChart, hours: hourTicks, light: lightBands };
  App.watchers.push({ time: Chart.repaint, view: v => { if (v !== 'charts') stopFollowing(); } });
})();
