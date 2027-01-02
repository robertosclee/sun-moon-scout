// The alignment finder: tap a building on the map, and get the dates when the sun or moon stands behind its top.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine, P = Prefs, A = Align, G = Ground, DAY = 86400000, { s, store, map } = App, { h, button, note, num, dir, coords } = App.ui;
  // to: the building. tall: its height, known: whether that came from the map. how: which part of it.
  const g = { to: null, tall: 50, known: false, body: 'both', how: 'middle', months: 12, ...store.get('aim') }, keep = () => store.set('aim', g);
  const EYE = 1.7, layer = L.layerGroup(); let ground = null, groundKey = '';
  const size = m => P.metres(m, P.toLength(m) < 10 ? 1 : 0), key = () => [s.lat, s.lon, s.above, g.to && g.to.lat, g.to && g.to.lon].join();

  // The ground under both. Without internet both are taken as equally high.
  async function heights() {
    const k = key(); if (!g.to || k === groundKey) return; groundKey = k; ground = { here: 0, there: 0 };
    try { const [here, there] = await Promise.all([G.height(App.groundTile, s), G.height(App.groundTile, g.to)]); if (k !== groundKey) return; if (Math.abs(here - there) > 8) ground = { here, there }; } /* in towns these heights include roofs, so a small difference says nothing */ catch (e) { /* flat */ }
    draw(); if (open()) App.ui.redraw(true);
  }
  const view = () => (g.to ? A.look(s, (ground ? ground.here : 0) + Math.max(EYE, s.above), g.to, ground ? ground.there : 0, g.tall) : null);

  // ---- On the map ----
  let wasUp = false;
  function aim(on) {
    if (!on === !App.aiming) return; if (on) App.closeTools(); App.aiming = on; $('aimBar').hidden = !on; $('aim').classList.toggle('on', on); $('main').classList.toggle('shading', on);
    if (on) { layer.addTo(map); wasUp = App.panelUp; App.slidePanel(false); heights(); draw(); if (g.to && G.toward(s, g.to).metres < 30000) setTimeout(() => { if (App.aiming) map.fitBounds([[s.lat, s.lon], [g.to.lat, g.to.lon]], { animate: false, maxZoom: 17, paddingTopLeft: [70, 30], paddingBottomRight: [70, $('aimBar').offsetHeight + 40] }); }, 280); } else { layer.clearLayers(); layer.remove(); if (wasUp) App.slidePanel(true); }
  }
  App.aim = aim; $('aim').onclick = () => aim(!App.aiming); $('aimClose').onclick = () => aim(false);
  App.aimTap = async at => {
    const to = g.to = { lat: at.lat, lon: at.lng }; g.known = false; keep(); heights(); draw();
    const tall = await App.buildingHeight(to.lat, to.lon).catch(() => null); if (g.to !== to) return; if (tall) { g.tall = tall; g.known = true; keep(); } draw();
  };
  function draw() {
    if (!App.aiming) return; layer.clearLayers(); const v = view(), text = $('aimText'); text.textContent = ''; $('aimMore').hidden = $('aimGo').hidden = !v;
    if (!v) { text.append(h('b', '', 'Tap the building or tower'), h('small', '', 'The red pin is where you stand. You can zoom in first.')); return; }
    layer.addLayer(L.polyline([[s.lat, s.lon], [g.to.lat, g.to.lon]], { color: '#7df0c0', weight: 4, dashArray: '8 6', interactive: false })); layer.addLayer(L.marker([g.to.lat, g.to.lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html: '<div class="dot aimDot upright">▲</div>', iconSize: [26, 26], iconAnchor: [13, 13] }) }));
    text.append(h('b', '', document.createTextNode(`${P.distance(v.metres)}, ${dir(v.az)}`)), h('small', '', document.createTextNode(T('Its top is {0} up in the sky.', num(v.top, 1) + '°') + (g.known ? ' ' + T('The height comes from the map, so check it for a tower.') : ''))));
    if (document.activeElement !== $('aimTall')) $('aimTall').value = +P.toLength(g.tall).toFixed(1); $('aimUnit').textContent = P.lengthUnit();
  }
  $('aimTall').onchange = e => { const m = P.fromLength(parseFloat(e.target.value)); if (m > 0 && m < 9000) { g.tall = m; g.known = false; keep(); draw(); } };
  $('aimGo').onclick = () => { aim(false); App.openPage('align'); };

  // ---- The dates ----
  const open = () => !!$('page').querySelector('.aligns'); let job = 0, foundKey = '', found = [], done = false;
  function search(show) {
    const v = view(), k = [key(), JSON.stringify(ground), g.tall, g.body, g.how, g.months, Math.floor(Date.now() / 3600000)].join(); if (k === foundKey) return show(); foundKey = k; found = []; done = false; const mine = ++job;
    const start = Date.now(), end = start + g.months * 30.5 * DAY, place = { lat: s.lat, lon: s.lon, ground: ground ? ground.here : 0, above: s.above, seaView: false };
    const runs = (g.body === 'both' ? ['Sun', 'Moon'] : [g.body]).map(b => A.find(b, place, v, g.how, start, end, b === 'Moon' ? 2.5 : 1.5));
    const step = () => {
      if (mine !== job) return; const until = performance.now() + 16; let new_ = false;
      while (runs.length && performance.now() < until) { const r = runs[0].next(); if (r.done) runs.shift(); else if (r.value) { found.push(r.value); new_ = true; } }
      done = !runs.length; if (new_ || done) { found.sort((a, b) => a.t - b.t); show(); } if (!done) setTimeout(step, 4);
    };
    step(); show();
  }
  // How it looks from the right spot.
  function picture(f, v) {
    const c = h('canvas', 'alignPic'), r = 2, n = 56; c.width = c.height = n * r; const x = c.getContext('2d'); x.scale(r, r); const k = 11 / f.radius, sun = E.position('Sun', new Date(f.t), s).alt, sky = Sky.colors(sun), mid = n / 2, top = n / 2 + 2;
    const grad = x.createLinearGradient(0, 0, 0, n); grad.addColorStop(0, sky[0]); grad.addColorStop(1, sky[1]); x.fillStyle = grad; x.fillRect(0, 0, n, n);
    const a = mid, b = top - (f.alt - v.top) * k; if (f.body === 'Sun') { x.fillStyle = Sky.SUN; x.beginPath(); x.arc(a, b, 11, 0, 7); x.fill(); } else Sky.moon(x, a, b, 11, s.lat < 0 ? 360 - E.moonPhase(new Date(f.t)).angle : E.moonPhase(new Date(f.t)).angle);
    x.fillStyle = '#0c1119'; x.beginPath(); x.moveTo(mid, top); x.lineTo(mid + 4, top + 9); x.lineTo(mid + 4, n); x.lineTo(mid - 4, n); x.lineTo(mid - 4, top + 9); x.fill(); return c;
  }
  const light = alt => (alt > 6 ? 'by day' : alt > -0.8 ? 'golden light' : alt > -6 ? 'in twilight' : alt > -12 ? 'in late twilight' : 'dark sky');
  function row(f, v) {
    const q = E.moonPhase(new Date(f.t)), sun = E.position('Sun', new Date(f.t), s).alt, m = Math.abs(f.move), spot = Math.abs(f.side) < 0.08, land = App.hills.line, hid = land && Ground.at(land, v.az + f.side) > f.alt + f.radius;
    const where = spot ? T('Spot on from the pin') : T(f.move > 0 ? 'Stand {0} further to the right' : 'Stand {0} further to the left', P.distance(m)), more = f.body === 'Moon' ? T('{0}% lit', Math.round(q.lit * 100)) + ', ' + T(light(sun)) : T(f.rising ? 'going up' : 'going down');
    const go = () => App.setTime(f.t), name = T(f.body === 'Sun' ? 'Sun behind the building' : 'Moon behind the building');
    return h('div', 'align' + (spot ? ' good' : ''), button('open', () => { go(); App.setView('map'); }, picture(f, v), h('span', '', h('b', '', document.createTextNode(`${App.date(f.t, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${App.hm(f.t)}`)), h('small', '', document.createTextNode(`${T(f.body)}, ${more}`)), h('small', spot ? 'hot' : '', document.createTextNode(where)), hid && h('small', '', 'Hills are in front of it'))),
      Object.assign(button('del', () => App.toCalendar([{ title: name, t: f.t }]), '📅'), { ariaLabel: T('Add to my calendar') }), Object.assign(button('del', () => { go(); App.saveDate(name); }, '🔔'), { ariaLabel: T('Save this date') }));
  }
  App.addPage('align', { name: 'Alignments', draw(box) {
    const wrap = h('div', 'aligns'), v = view(); box.append(wrap);
    wrap.append(h('p', '', 'Find the dates when the sun or moon stands right behind the top of a building, tower or tree, seen from the pin.'));
    const pick = button(v ? '' : 'primary', () => { App.setView('map'); aim(true); }, v ? 'Choose another building' : 'Choose a building on the map'); if (!v) { wrap.append(h('div', 'row', pick)); return; }
    heights();
    const choice = (label, k, list) => { const i = h('select'); for (const [a, n] of list) { const o = h('option', '', n); o.value = a; i.append(o); } i.value = g[k]; i.onchange = () => { g[k] = k === 'months' ? +i.value : i.value; keep(); App.ui.redraw(true); }; return h('label', '', label, h('span', '', i)); };
    const tall = h('input'); tall.type = 'number'; tall.inputMode = 'decimal'; tall.step = 'any'; tall.value = +P.toLength(g.tall).toFixed(1); tall.onchange = () => { const m = P.fromLength(parseFloat(tall.value)); if (m > 0 && m < 9000) { g.tall = m; g.known = false; keep(); App.ui.redraw(true); } };
    wrap.append(h('p', 'answer', h('b', '', document.createTextNode(T('{0} away, toward {1}', P.distance(v.metres), dir(v.az)))), h('br'), document.createTextNode(T('Its top is {0} up in the sky.', num(v.top, 1) + '°') + ' ' + (g.known ? T('The height comes from the map, so check it for a tower.') : ''))),
      h('div', 'tools', h('label', '', 'Its height', h('span', '', tall, document.createTextNode(' ' + P.lengthUnit()))), choice('What', 'body', [['both', 'Sun and moon'], ['Sun', 'Sun'], ['Moon', 'Moon']]), choice('Where', 'how', [['middle', 'Behind the top'], ['on', 'Resting on the top'], ['low', 'Halfway up']]), choice('How far ahead', 'months', [[3, '3 months'], [12, '1 year'], [36, '3 years']])), h('div', 'row', pick));
    const list = h('div'); wrap.append(h('h2', '', 'Dates'), list);
    if (v.metres < 15) { list.append(note('That is too close. Put the pin further from the building.')); return; }
    if (v.top > 85) { list.append(note('The top is almost straight above you. Put the pin further away.')); return; }
    search(() => { if (!list.isConnected) return; list.textContent = ''; if (!done) list.append(note('Searching…')); if (done && !found.length) list.append(note('Nothing in this time. The sun and moon never pass there, or only later. Move the pin to another side of the building.')); list.append(...found.map(f => row(f, v))); });
    const now = ['Sun', 'Moon'].filter(b => g.body === 'both' || g.body === b).map(b => [b, A.stand(g.to, g.tall, E.position(b, new Date(s.t), g.to.lat ? { ...s, lat: g.to.lat, lon: g.to.lon } : s), g.how)]).filter(x => x[1] && x[1].metres < 20000);
    wrap.append(note('Tap a date to see it on the map. The bell saves it with a notification. Left and right are as you face the building. Allow a few metres and a minute or so, because heights on maps are rough. Never look at the sun through a camera or lens without a filter.'));
    if (now.length) wrap.append(h('h2', '', T('At {0}', `${App.date(s.t, { day: 'numeric', month: 'short' })}, ${App.hm(s.t)}`)), h('p', '', 'Where to stand to have it behind the building at the time on the screen, on flat ground:'), h('div', 'row', ...now.map(([b, at]) => button('', () => { App.setPin(at.lat, at.lon); App.setView('map'); aim(true); App.toast(T('The pin is now where you should stand.')); }, document.createTextNode(T(b === 'Sun' ? 'For the sun, {0} away' : 'For the moon, {0} away', P.distance(at.metres)))))));
  } }, 'photo');
  App.watchers.push({ view: v => { $('aim').hidden = v !== 'map'; if (v !== 'map') aim(false); }, day: () => { if (App.aiming) { heights(); draw(); } }, prefs: draw });
  $('aim').hidden = s.view !== 'map';
})();
