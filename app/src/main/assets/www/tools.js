// The Photo tools page in Data: small calculators for the camera.
(function () {
  'use strict';
  const E = Engine, C = Photo, P = Prefs, { s, store } = App, { h, button, rows, note, num, dir } = App.ui, RAD = Math.PI / 180;
  const START = { tool: 'exposure', sensor: 'full', focal: 24, f: 8, upright: false, distance: 5, mp: 24, time: 1 / 125, iso: 100, f2: 8, iso2: 100, nd: 10, sf: 2.8, target: 'core', hours: 2, shot: 30, event: 60, video: 10, fps: 25, mb: 25, body: 'Moon', tall: 30 };
  const g = { ...START, ...store.get('gear') }, keep = () => store.set('gear', g), sensor = () => C.SENSORS[g.sensor] || C.SENSORS.full;
  App.frame = () => C.view(g.focal, sensor(), g.upright); // for the frame in Sky and Live
  let update = () => {};

  // ---- Fields ----
  const changed = () => { keep(); update(); App.redrawSky(); };
  function number(label, key, unit, lo, hi, length) { // length: the value is kept in metres
    const i = h('input'); i.type = 'number'; i.inputMode = 'decimal'; i.step = 'any'; i.value = length ? +P.toLength(g[key]).toFixed(1) : g[key];
    i.oninput = () => { const v = length ? P.fromLength(parseFloat(i.value)) : parseFloat(i.value); if (v >= lo && v <= hi) { g[key] = v; changed(); } };
    return h('label', '', label, h('span', '', i, document.createTextNode(' ' + (length ? P.lengthUnit() : unit))));
  }
  function choice(label, key, list) {
    const i = h('select'); for (const [v, n] of list) { const o = h('option', '', document.createTextNode(n)); o.value = v; i.append(o); } i.value = g[key];
    i.onchange = () => { g[key] = typeof START[key] === 'number' ? +i.value : i.value; changed(); }; return h('label', '', label, h('span', '', i));
  }
  const fields = (...list) => h('div', 'tools', ...list);
  const plain = x => String(x).replace('.', T.dec(0.5, 1)[1]);
  const speed = t => (t < 0.29 ? '1/' + Math.round(1 / t) + ' s' : t < 60 ? plain(+t.toFixed(t < 10 ? 1 : 0)) + ' s' : long(t));
  function long(t) { const n = Math.round(t), a = Math.floor(n / 3600), b = Math.floor(n / 60) % 60, c = n % 60; return a ? `${a}${T('h')} ${b}m` : c ? `${b}m ${c}s` : `${b}m`; }
  const aperture = (label, key) => choice(label, key, C.APERTURES.map(x => [x, 'f/' + plain(x)])), iso = (label, key) => choice(label, key, C.ISOS.map(x => [x, String(x)]));
  const camera = () => choice('Camera', 'sensor', [['full', T('Full frame')], ['apsc', 'APS-C'], ['canon', 'APS-C Canon'], ['mft', 'Micro Four Thirds'], ['inch', T('1 inch')], ['medium', T('Medium format')]]);
  const lens = () => number('Focal length', 'focal', 'mm', 1, 3000), away = m => (m === Infinity ? T('to infinity') : m >= 1000 && P.units !== 'imperial' ? P.nearKm(m / 1000) : P.metres(m, P.toLength(m) < 100 ? (P.toLength(m) < 10 ? 2 : 1) : 0));
  function canvas(label, high, draw) {
    const c = h('canvas', 'toolPicture'); c.style.height = high + 'px'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', T(label));
    const paint = () => { const r = window.devicePixelRatio || 1, w = c.clientWidth; if (!w) return; c.width = Math.round(w * r); c.height = Math.round(high * r); const x = c.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); x.font = '12px system-ui,Roboto,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; draw(x, w, high); };
    Chart.follow(c, paint); return { c, paint };
  }
  // Puts the results under the fields and works them out again after each change.
  function result(box, make, picture, ...rest) { const out = h('div'); box.append(out); if (picture) box.append(h('div', 'chart', picture.c)); box.append(...rest); update = () => { out.textContent = ''; out.append(...[make()].flat()); if (picture) picture.paint(); }; update(); }
  const answer = text => h('p', 'answer', document.createTextNode(text));

  // ---- The tools ----
  const tools = {
    exposure: ['Exposure', box => {
      box.append(h('h2', '', 'A setting that works'), fields(aperture('Aperture', 'f'), choice('Shutter time', 'time', C.SPEEDS.map(x => [x, speed(x)])), iso('ISO', 'iso')), h('h2', '', 'What you want to use'), fields(aperture('Aperture', 'f2'), iso('ISO', 'iso2'), choice('Grey filter (ND)', 'nd', [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 13, 15, 16, 20].map(n => [n, n ? T('{0} stops (ND{1})', n, 2 ** n > 1100 ? Math.round(2 ** n / 1000) + 'k' : 2 ** n) : T('None')]))));
      result(box, () => { const r = C.exposure({ f: g.f, time: g.time, iso: g.iso }, { f: g.f2, iso: g.iso2, nd: g.nd }); return [answer(T('Shutter time: {0}', speed(r.time))), rows(['Light, as exposure value', num(r.ev, 1) + ' EV'])]; }, null,
        h('h2', '', 'Good settings to start with'), rows(['Sunny day', 'f/16', T('shutter time 1/ISO')], ['Full moon', 'f/11', T('shutter time 1/ISO')], ['Milky Way', 'f/' + plain(2.8), T('ISO 3200, time from Sharp stars')], ['Total lunar eclipse', 'f/4', T('ISO 1600, 1 second')], ['Lightning', 'f/8', T('ISO 100, 20 seconds')]), note('Take a test photo and change it from there.'));
    }],
    depth: ['Depth of field', box => {
      const real = () => C.sharpness(g.focal, g.f, g.distance, sensor());
      const picture = canvas('What is sharp', 96, (x, w, high) => { // near is wide, far is squeezed
        const r = real(), at = m => 24 + (w - 48) * (m === Infinity ? 1 : m / (m + g.distance * 1.2)), y = high / 2;
        x.fillStyle = '#2d3849'; x.fillRect(24, y - 3, w - 48, 6); x.fillStyle = '#2fa587'; x.beginPath(); x.roundRect(at(r.near), y - 13, Math.max(3, at(r.far) - at(r.near)), 26, 4); x.fill();
        x.fillStyle = '#cf890c'; x.beginPath(); x.arc(at(g.distance), y, 7, 0, 7); x.fill(); x.strokeStyle = '#1b2331'; x.lineWidth = 2; x.stroke(); x.fillStyle = '#eef2f8'; x.beginPath(); x.arc(20, y, 6, 0, 7); x.fill();
        x.fillStyle = '#a4b0c2'; x.fillText(T('You'), 24, y + 28); x.fillText(T('Focus'), Math.min(w - 30, at(g.distance)), y + 28); x.fillText(T('Sharp'), Math.min(w - 30, (at(r.near) + at(r.far)) / 2), y - 26);
      });
      box.append(fields(camera(), lens(), aperture('Aperture', 'f'), number('Focus distance', 'distance', 'm', 0.05, 100000, true)));
      result(box, () => { const r = real(); return [answer(r.far === Infinity ? T('Sharp from {0} to infinity', away(r.near)) : T('Sharp from {0} to {1}', away(r.near), away(r.far))), rows(['Depth of field', away(r.total)], ['Hyperfocal distance', away(r.hyperfocal), T('focus here: sharp from {0} to infinity', away(r.hyperfocal / 2))])]; }, picture, note('For a landscape with the sun or moon, focus at the hyperfocal distance. For stars, focus on a bright star.'));
    }],
    view: ['Picture size', box => {
      const up = h('input'), show = h('input'); up.type = show.type = 'checkbox'; up.checked = g.upright; up.onchange = () => { g.upright = up.checked; changed(); }; show.checked = P.frame; show.onchange = () => { P.set('frame', show.checked); App.redrawSky(); };
      const picture = canvas('The size of the moon in your picture', 210, (x, w, high) => {
        const v = App.frame(), k = Math.min((w - 30) / v.w, (high - 34) / v.h), a = v.w * k, b = v.h * k; x.fillStyle = '#101a3a'; x.strokeStyle = '#a4b0c2'; x.lineWidth = 1.5; x.fillRect((w - a) / 2, 8, a, b); x.strokeRect((w - a) / 2, 8, a, b);
        x.save(); x.beginPath(); x.rect((w - a) / 2, 8, a, b); x.clip(); Sky.moon(x, w / 2, 8 + b / 2, Math.max(1, E.position('Moon', new Date(s.t), s).radius * k), E.moonPhase(new Date(s.t)).angle); x.restore(); x.fillStyle = '#a4b0c2'; x.fillText(T('Your picture, with the moon at its true size'), w / 2, high - 10);
      });
      box.append(fields(camera(), lens(), number('Distance to the subject', 'distance', 'm', 0.05, 100000, true)), h('label', 'check', up, 'Camera held upright'), h('label', 'check', show, 'Show this frame in Sky and Live'));
      result(box, () => { const v = App.frame(), d = 2 * E.position('Moon', new Date(s.t), s).radius; return rows(['Angle, wide', num(v.w, 1) + '°'], ['Angle, high', num(v.h, 1) + '°'], ['Fits in the picture', `${away(v.wide(g.distance))} × ${away(v.high(g.distance))}`, T('at {0}', away(g.distance))], ['Moon in the picture', T('{0}% of the height', T.dec(Math.min(999, 100 * d / v.h), 1))]); }, picture, note('For a big moon, use 200 mm or more on a full-frame camera.'));
    }],
    stars: ['Sharp stars', box => {
      box.append(fields(camera(), number('Megapixels', 'mp', 'MP', 1, 400), lens(), aperture('Aperture', 'sf'), choice('Where you point', 'target', [['core', T('Milky Way centre')], ['equator', T('Anywhere (safest)')], ['pole', T('Near the pole star')]])));
      result(box, () => { const r = C.stars(g.focal, g.sf, sensor(), g.mp, { core: 29, equator: 0, pole: 75 }[g.target]); return [answer(T('At most {0} per photo', speed(r.npf))), rows(['The old 500 rule', speed(r.rule), T('often shows small stripes on a modern camera')], ['Size of one pixel', plain(+r.pixel.toFixed(1)) + ' µm'])]; }, null, note('Worked out with the NPF rule. The Earth turns, so stars become stripes in a longer photo.'));
    }],
    trails: ['Star trails', box => {
      const south = s.lat < 0, picture = canvas('Star trails', 230, (x, w, high) => {
        const a = C.trail(g.hours * 3600) * RAD, R = high / 2 - 8, way = south ? 1 : -1; x.save(); x.translate(w / 2, high / 2); x.lineCap = 'round';
        for (let i = 0; i < 26; i++) { const r = R * (0.12 + 0.88 * ((i * 0.618) % 1)), from = (i * i * 1.7) % 6.283; x.strokeStyle = '#ffffff12'; x.lineWidth = 1; x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); x.strokeStyle = ['#cfe0ff', '#ffe6bd', '#ffffff'][i % 3]; x.lineWidth = 1.8; x.beginPath(); x.arc(0, 0, r, from, from + way * Math.min(a, 6.283), way < 0); x.stroke(); }
        x.fillStyle = '#ffb52e'; x.beginPath(); x.arc(0, 0, 3.5, 0, 7); x.fill(); x.restore();
      });
      box.append(fields(number('How long', 'hours', T('hours'), 0.05, 24), number('Each photo', 'shot', 's', 1, 3600)));
      result(box, () => rows(['Length of the trails', num(C.trail(g.hours * 3600), 1) + '°'], ['Number of photos', String(Math.ceil(g.hours * 3600 / g.shot))], ['The sky turns around', `${dir(south ? 180 : 0)}, ${T('{0} high', num(Math.abs(s.lat), 1) + '°')}`]), picture, h('div', 'row', button('', () => { App.setView('sky'); App.face({ az: south ? 180 : 0, alt: Math.abs(s.lat) }); }, 'Show that point in the sky')), note('Point the camera there for circles. Take many photos without a pause and stack them on a computer.'));
    }],
    lapse: ['Time-lapse', box => {
      box.append(fields(number('Real duration', 'event', 'min', 0.1, 100000), number('Length of the video', 'video', 's', 0.5, 36000), number('Pictures per second', 'fps', 'fps', 1, 240), number('Size of one photo', 'mb', 'MB', 0.1, 1000)));
      const e = App.ev, lengths = [['The whole day', e.sunrise && e.sunset && e.sunset > e.sunrise && (e.sunset - e.sunrise) / 60000], ['From golden hour to dark', e.goldenStart && e.dusk && e.dusk > e.goldenStart && (e.dusk - e.goldenStart) / 60000]].filter(x => x[1]);
      if (lengths.length) box.append(h('div', 'row', ...lengths.map(([n, m]) => button('', () => { g.event = Math.round(m); keep(); App.ui.redraw(true); }, n))));
      result(box, () => { const r = C.lapse(g.event * 60, g.video, g.fps, g.mb); return [answer(r.interval < 1 ? T('One photo every {0}. That is too fast for most cameras, so record a video.', T.dec(r.interval, 2) + ' s') : T('One photo every {0}', plain(+r.interval.toFixed(1)) + ' s')), rows(['Number of photos', r.photos.toLocaleString(T.locale)], ['Storage', T.dec(r.gigabytes, 1) + ' GB'], ['Speed', Math.round(g.event * 60 / g.video) + '×'])]; }, null, note('Clouds: 2 to 5 seconds. Sunset: 5 to 10. Stars: 20 to 40. Shadows over a day: 60 or more.'));
    }],
    behind: ['Moon behind a building', box => {
      box.append(h('p', '', 'Put the pin on the building, tower or tree. Choose the date and time below. This tells where to stand to see the moon or sun right on top of it.'), fields(choice('What', 'body', [['Moon', T('Moon')], ['Sun', T('Sun')]]), number('Its height', 'tall', 'm', 0.5, 5000, true)));
      const place = h('div', 'row');
      result(box, () => {
        const q = E.position(g.body, new Date(s.t), s), r = C.behind(g.tall, q.alt, q.radius), back = (q.az + 180) % 360; place.textContent = '';
        if (!q.up || !r.top) return answer(T(g.body === 'Moon' ? 'The moon is below the horizon at this time. Choose another time.' : 'The sun is below the horizon at this time. Choose another time.'));
        place.append(button('primary', () => { const to = C.travel(s, back, r.top); App.setView('map'); App.go(to.lat, to.lon); App.toast(T('The pin is now where you should stand.')); }, 'Put the pin there'));
        return [answer(T('Stand {0} away, to the {1} of it. Look toward {2}.', away(r.top), T.dir(E.compass(P.az(back))), dir(q.az))), rows(['Height in the sky', num(q.alt, P.dp()) + '°'], ['As tall as the building from', away(r.same), T('the moon and sun are always half a degree wide')])];
      }, null, place, note('For flat ground. Every 4 minutes it moves about a degree, so be there early. Never look at the sun through a camera or lens without a filter.'));
    }, true]
  };

  App.addPage('tools', { name: 'Photo tools', get time() { return !!tools[g.tool][2]; }, draw(box) {
    if (!tools[g.tool]) g.tool = 'exposure'; const pick = h('div', 'filters');
    for (const [k, [name]] of Object.entries(tools)) { const b = button('', () => { g.tool = k; keep(); App.ui.redraw(true); }, name); b.setAttribute('aria-pressed', g.tool === k); pick.append(b); }
    box.append(pick, h('h2', 'title', tools[g.tool][0])); tools[g.tool][1](box);
  } }, 'photo');
})();
