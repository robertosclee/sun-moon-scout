// What lies on top of the map: the choice of map, the compass, the zoom and height, and measuring.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), P = Prefs, E = Engine, { s, map, turn } = App, { h, button, showTerm, num } = App.ui, RAD = Math.PI / 180;

  // ---- Choice of map ----
  const list = $('mapTypes');
  function openTypes(open) {
    list.hidden = !open; if (!open) return; list.textContent = '';
    for (const [key, t] of Object.entries(App.mapTypes)) { const b = button('', () => { App.setMap(key); openTypes(false); }, h('b', '', t.name), h('small', '', t.info)); b.setAttribute('aria-pressed', P.map === key); list.append(b); }
    list.append(button('keep', () => { openTypes(false); App.openOffline(); }, h('b', '', 'Save an area…'), h('small', '', 'For use without internet')));
  }
  $('layer').onclick = () => openTypes(list.hidden);
  map.on('click movestart', () => openTypes(false));

  // ---- Compass ----
  // Tap: turn with the phone. Tap again, or on a turned map: north up.
  let following = false;
  function stop() { if (!following) return; following = false; $('needle').classList.remove('on'); App.sensors(null); }
  turn.began = stop;
  $('needle').onclick = () => {
    if (following || turn.bearing) { stop(); return turn.set(0); }
    if (!window.appNative) return App.toast(T('The compass works only in the Android app.'));
    following = true; $('needle').classList.add('on'); App.toast(T('The map turns with your phone. Tap the compass again to stop.'));
    let last = null; App.sensors(a => { if (last != null && Math.abs(((a - last + 540) % 360) - 180) < 0.7) return; last = a; turn.set(a); });
  };
  function needle() { const a = Math.round(P.az(turn.bearing)) % 360; $('needle').querySelector('svg').style.transform = `rotate(${P.offset() - turn.bearing}deg)`; $('needleText').textContent = `${a}° ${T.dir(E.compass(a))}`; }
  // Back to how the map starts: north on top, the usual zoom and the pin in the middle.
  const START = 14;
  function reset() {
    const size = map.getSize(), pin = map.latLngToContainerPoint([s.lat, s.lon]), off = Math.hypot(pin.x - size.x / 2, pin.y - size.y / 2) > 40;
    $('mapReset').hidden = s.view !== 'map' || !!App.eclipse || !(turn.bearing || following || off || Math.abs(map.getZoom() - START) > 1.01);
  }
  $('mapReset').onclick = () => { stop(); turn.set(0); map.setView([s.lat, s.lon], START, { animate: false }); reset(); };
  App.turned = () => { needle(); reset(); };

  // ---- Zoom, scale and height ----
  // The height from which an eye, or a camera that sees 45 degrees, sees the same piece of ground.
  const SEES = 2 * Math.tan(22.5 * RAD);
  function hud() {
    if (s.view !== 'map') return; const zoom = map.getZoom(), pixel = 40075016.7 * Math.cos(map.getCenter().lat * RAD) / 256 / 2 ** zoom, main = $('main');
    const max = P.toShort(pixel * 70), p10 = 10 ** Math.floor(Math.log10(max.value)), value = [5, 2, 1].map(k => k * p10).find(v => v <= max.value), bar = $('scaleBar'); bar.style.width = Math.round(70 * value / max.value) + 'px'; bar.textContent = `${value.toLocaleString(T.locale)} ${max.unit}`;
    $('zoomText').textContent = T('Zoom {0}', T.dec(zoom, zoom % 1 ? 1 : 0)); $('eyeText').textContent = T('From {0} high', P.distance(pixel * Math.max(main.clientWidth, main.clientHeight) / SEES)); $('groundText').textContent = T('Ground {0}', P.metres(s.ground));
  }
  $('mapInfo').onclick = () => showTerm('Zoom and height');
  map.on('zoomend moveend', reset); map.on('zoom zoomend moveend', hud); App.mapInfo = hud;

  // ---- Measuring ----
  const layer = L.layerGroup(); let points = null;
  const pinIcon = n => L.divIcon({ className: '', html: `<div class="dot upright">${n}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
  function bearingTo(a, b) { const p = a.lat * RAD, q = b.lat * RAD, d = (b.lng - a.lng) * RAD; return (Math.atan2(Math.sin(d) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(d)) / RAD + 360) % 360; }
  let line = null;
  function show() {
    const [a, b] = points; if (line) { line.remove(); line = null; }
    if (b) line = L.polyline([a, b], { color: '#ff3d7f', weight: 4, interactive: false }).addTo(layer);
    const text = $('measureText'); text.textContent = '';
    if (!b) { text.append(h('span', '', a ? 'Tap the second point' : 'Tap the first point on the map')); return; }
    const way = bearingTo(a, b); text.append(h('b', '', document.createTextNode(P.distance(map.distance(a, b), true))), h('small', '', document.createTextNode(T('From A to B: {0}', `${num(P.az(way), 0)}° ${T.dir(E.compass(P.az(way)))}`))), h('small', '', 'Drag A or B to move it.'));
  }
  function add(at) {
    if (points.length === 2) { points = []; layer.clearLayers(); line = null; }
    const i = points.length, m = L.marker(at, { draggable: true, icon: pinIcon('AB'[i]), zIndexOffset: 1000 }).addTo(layer); points.push(L.latLng(at));
    m.on('drag', () => { points[i] = m.getLatLng(); show(); }); show();
  }
  function measure(on) {
    if (on && App.shading) shading(false); if (on && App.aim) App.aim(false);
    closeWedge(); points = on ? [] : null; layer.clearLayers(); line = null; if (on) { layer.addTo(map); show(); } else layer.remove();
    $('measureBar').hidden = !on; $('main').classList.toggle('measuring', on); $('ruler').classList.toggle('on', on);
  }
  $('ruler').onclick = () => measure(!points); $('measureClose').onclick = () => measure(false); $('measurePin').onclick = () => { if (points.length === 2) { points = []; layer.clearLayers(); line = null; } add([s.lat, s.lon]); };
  // ---- The sunrise and sunset wedges: a tap tells what they are ----
  let tapped = null;
  const closeWedge = () => { tapped = null; $('wedgeBar').hidden = true; };
  function wedgeAt(at) {
    const ring = App.ring, sun = App.mapSun; if (!ring || !sun || App.eclipse) return null;
    const p = map.latLngToContainerPoint(at), x = p.x - ring.o.x, y = ring.o.y - p.y, far = Math.hypot(x, y); if (far < ring.R * 0.3 || far > ring.R * 1.1) return null;
    const az = Math.atan2(x, y) / RAD, diff = (a, b) => ((a - b + 540) % 360) - 180, slack = 12 / far / RAD; // a finger is about this wide
    for (const key of ['am', 'pm']) {
      const [a, b] = sun[key], line = key === 'am' ? sun.rise : sun.set;
      if (P.wedges && a != null && b != null) { const turn = diff(b, a), d = diff(az, a) * Math.sign(turn); if (d > -slack && d < Math.abs(turn) + slack) return key; }
      if (line != null && Math.abs(diff(az, line)) < slack) return key;
    }
    return null;
  }
  function drawWedge() {
    if (!tapped) return; const am = tapped.key === 'am', [from, sun, to] = App.mapSun.times[tapped.key], az = am ? App.mapSun.rise : App.mapSun.set; if (!sun) return closeWedge();
    $('wedgeTitle').textContent = `${T(am ? 'Sunrise' : 'Sunset')} ${App.hm(sun)}, ${Math.round(P.az(az)) % 360}° ${T.dir(E.compass(P.az(az)))}`;
    $('wedgeText').textContent = [P.wedges && from && to ? T('Coloured part: golden hour, {0} to {1}.', App.hm(from), App.hm(to)) : '', T('This moves with the date, not with the time.')].filter(Boolean).join(' ');
    $('wedgeJump').textContent = T('Go to {0}', App.hm(sun)); $('wedgeJump').onclick = () => App.setTime(sun + (am ? 5000 : -5000)); $('wedgeBar').hidden = false;
  }
  $('wedgeClose').onclick = closeWedge; $('wedgePin').onclick = () => { const { at } = tapped; closeWedge(); App.setPin(at.lat, at.lng); };
  // ---- Shadow of something at the pin, to scale ----
  const shade = L.layerGroup(), KINDS = [['Person', 1.8], ['House', 9], ['Tree', 15], ['Block of flats', 30], ['Church tower', 60]], STEPS = 100, slideTo = m => Math.round(STEPS * Math.log(m / 0.5) / Math.log(600)), slideFrom = v => 0.5 * 600 ** (v / STEPS);
  const long = m => P.metres(m, P.toLength(m) < 100 ? 1 : 0);
  // The end of the shadow over the day. Very low sun gives endless shadows, so those are left out.
  const trail = () => App.sunPath.filter(q => q.alt > 0.5).map(q => ({ t: q.t, az: (q.az + 180) % 360, len: P.object / Math.tan(q.alt * RAD) })).filter(q => q.len < P.object * 12);
  const away = (az, m) => { const d = m / 111320; return [s.lat + d * Math.cos(az * RAD), s.lon + d * Math.sin(az * RAD) / Math.cos(s.lat * RAD)]; };
  function drawShade() {
    if (!App.shading) return; shade.clearLayers(); const here = [s.lat, s.lon], path = trail(), now = App.shadowAt(s.t), dark = App.mapType().dark;
    if (path.length > 1) {
      const line = path.map(q => away(q.az, q.len)); shade.addLayer(L.polygon([here, ...line], { stroke: false, fillColor: P.shadowColor, fillOpacity: 0.14, interactive: false })); shade.addLayer(L.polyline(line, { color: '#ffb52e', weight: 3, interactive: false }));
      let last = null;
      for (const q of path) {
        const o = E.parts(new Date(q.t), s.tz), at = away(q.az, q.len), p = map.latLngToContainerPoint(at); if (o.minute || (last && last.distanceTo(p) < 26)) continue; last = p;
        shade.addLayer(L.circleMarker(at, { radius: 4, color: '#fff', weight: 1.5, fillColor: '#b36b00', fillOpacity: 1, interactive: false }));
        shade.addLayer(L.marker(at, { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html: `<div class="mark upright${dark ? ' onsat' : ''}">${P.hour(o.hour)}</div>`, iconSize: [40, 18], iconAnchor: [20, 24] }) }));
      }
    }
    if (now) { const end = away(now.az, Math.min(now.len, 50000)); shade.addLayer(L.polyline([here, end], { color: P.shadowColor, weight: 10, opacity: 0.8, lineCap: 'butt', interactive: false })); shade.addLayer(L.circleMarker(end, { radius: 5, color: '#fff', weight: 2, fillColor: P.shadowColor, fillOpacity: 1, interactive: false })); }
    $('shadeText').textContent = now ? T('Shadow at {0}: {1} long, to {2}', App.hm(s.t), long(now.len), `${Math.round(P.az(now.az)) % 360}° ${T.dir(E.compass(P.az(now.az)))}`) : T('The sun is down, so there is no shadow now.');
    if (document.activeElement !== $('shadeHeight')) $('shadeHeight').value = +P.toLength(P.object).toFixed(1); $('shadeUnit').textContent = P.lengthUnit(); $('shadeSlide').value = slideTo(P.object);
    for (const b of $('shadeKinds').children) b.setAttribute('aria-pressed', +b.dataset.m === P.object);
  }
  // Zooms so that the whole path of the shadow fits, above the bar.
  function fitShade() {
    const box = L.latLngBounds([[s.lat, s.lon]]), now = App.shadowAt(s.t), reach = P.object * 3; for (const q of trail()) box.extend(away(q.az, Math.min(q.len, reach))); if (now) box.extend(away(now.az, Math.min(now.len, reach)));
    for (const az of [0, 90, 180, 270]) box.extend(away(az, P.object)); map.fitBounds(box, { animate: false, maxZoom: 19, paddingTopLeft: [60, 20], paddingBottomRight: [60, $('shadeBar').offsetHeight + 34] });
  }
  function setHeight(m, fit) { if (!(m > 0)) return; P.set('object', Math.min(1000, Math.max(0.1, m))); drawShade(); if (fit) fitShade(); }
  let wasUp = false; // the information slides away while the shadow is open, to leave room for the map
  function shading(on) {
    if (!on === !App.shading) return;
    if (on && points) measure(false); if (on && App.aim) App.aim(false); if (on) closeWedge(); App.shading = on; $('shadeBar').hidden = !on; $('main').classList.toggle('shading', on); $('shade').classList.toggle('on', on);
    if (on) { shade.addTo(map); $('shadeKinds').replaceChildren(...KINDS.map(([name, m]) => { const b = button('', () => setHeight(m, true), document.createTextNode(`${T(name)} ${P.metres(m, m < 5 ? 1 : 0)}`)); b.dataset.m = m; return b; })); wasUp = App.panelUp; App.slidePanel(false); drawShade(); fitShade(); setTimeout(() => { if (App.shading) fitShade(); }, 280); } else { shade.clearLayers(); shade.remove(); if (wasUp) App.slidePanel(true); }
    App.redrawMap();
  }
  $('shade').onclick = () => shading(!App.shading); $('shadeClose').onclick = () => shading(false);
  $('shadeSlide').oninput = e => { const m = slideFrom(+e.target.value); setHeight(P.fromLength(P.toLength(m) < 10 ? Math.round(P.toLength(m) * 10) / 10 : Math.round(P.toLength(m)))); }; $('shadeSlide').onchange = fitShade;
  $('shadeHeight').onchange = e => setHeight(P.fromLength(parseFloat(e.target.value)), true);
  map.on('zoomend', drawShade);

  App.closeTools = () => { if (points) measure(false); if (App.shading) shading(false); closeWedge(); };
  App.mapTap = at => { if (App.aiming) { App.aimTap(at); return true; } if (App.shading) return false; if (points) { add(at); return true; } const key = wedgeAt(at); if (!key) { closeWedge(); return false; } tapped = { key, at }; drawWedge(); return true; };
  // The back button closes what is open on the map, one at a time.
  App.mapBack = () => { if (!list.hidden) { openTypes(false); return true; } if (tapped) { closeWedge(); return true; } if (App.aiming) { App.aim(false); return true; } if (App.shading) { shading(false); return true; } if (points) { measure(false); return true; } if (following || turn.bearing) { stop(); turn.set(0); return true; } return false; };

  App.watchers.push({ view: v => { const on = v === 'map'; for (const id of ['needle', 'mapInfo', 'ruler', 'shade']) $(id).hidden = !on; if (!on) { stop(); openTypes(false); closeWedge(); if (App.shading) shading(false); } if (points) $('measureBar').hidden = !on; hud(); reset(); }, place: () => { reset(); drawShade(); }, time: drawShade, day: () => { hud(); drawShade(); if (tapped) requestAnimationFrame(drawWedge); }, prefs: () => { hud(); needle(); drawShade(); if (points) show(); } });
  needle();
})();
