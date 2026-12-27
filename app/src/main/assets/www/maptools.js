// What lies on top of the map: the choice of map, the compass, the zoom and height, and measuring.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), P = Prefs, E = Engine, { s, map, turn } = App, { h, button, showTerm, num } = App.ui, RAD = Math.PI / 180;

  // ---- Choice of map ----
  const list = $('mapTypes');
  function openTypes(open) {
    list.hidden = !open; if (!open) return; list.textContent = '';
    for (const [key, t] of Object.entries(App.mapTypes)) { const b = button('', () => { App.setMap(key); openTypes(false); }, h('b', '', t.name), h('small', '', t.info)); b.setAttribute('aria-pressed', P.map === key); list.append(b); }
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
    points = on ? [] : null; layer.clearLayers(); line = null; if (on) { layer.addTo(map); show(); } else layer.remove();
    $('measureBar').hidden = !on; $('main').classList.toggle('measuring', on); $('ruler').classList.toggle('on', on);
  }
  $('ruler').onclick = () => measure(!points); $('measureClose').onclick = () => measure(false); $('measurePin').onclick = () => { if (points.length === 2) { points = []; layer.clearLayers(); line = null; } add([s.lat, s.lon]); };
  App.mapTap = at => { if (!points) return false; add(at); return true; };
  // The back button closes what is open on the map, one at a time.
  App.mapBack = () => { if (!list.hidden) { openTypes(false); return true; } if (points) { measure(false); return true; } if (following || turn.bearing) { stop(); turn.set(0); return true; } return false; };

  App.watchers.push({ view: v => { const on = v === 'map'; for (const id of ['needle', 'mapInfo', 'ruler']) $(id).hidden = !on; if (!on) { stop(); openTypes(false); } if (points) $('measureBar').hidden = !on; hud(); reset(); }, place: reset, day: hud, prefs: () => { hud(); needle(); if (points) show(); } });
  needle();
})();
