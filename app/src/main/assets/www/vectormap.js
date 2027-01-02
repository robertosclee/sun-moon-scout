// A map that the app draws itself, from tiles that may be kept on the phone (offline.js). Also the screen to save an area.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), P = Prefs, O = Offline, { s, map, store } = App, { h, button, note } = App.ui, SIZE = 512;
  const LIGHT = { ground: '#f3f1eb', town: '#e9e6df', work: '#e6e0e6', grass: '#d9eac4', wood: '#bfddab', field: '#efedd6', sand: '#f3e7bf', ice: '#ffffff', wet: '#cfe3d5', water: '#a7cfea', house: '#d5ccc1', edge: '#c2bbae', big: '#f5c07e', main: '#fbe6a2', road: '#ffffff', path: '#a87f5f', rail: '#8d8d93', border: '#9a7fa8', text: '#2c3340', blue: '#2b6c97', halo: '#ffffffd9' };
  const DARK = { ground: '#151a23', town: '#1b212c', work: '#1f2230', grass: '#1a2a22', wood: '#183021', field: '#1c2320', sand: '#2b2a20', ice: '#2b3442', wet: '#182a2c', water: '#15324a', house: '#29303d', edge: '#0d1118', big: '#8a6431', main: '#6a5a35', road: '#3d4656', path: '#6c5a4a', rail: '#5a6070', border: '#77608a', text: '#d5dbe6', blue: '#7fb3d6', halo: '#10141cd9' };
  const COVER = { grass: 'grass', wood: 'wood', farmland: 'field', sand: 'sand', ice: 'ice', rock: 'town', wetland: 'wet' }, USE = { residential: 'town', suburb: 'town', neighbourhood: 'town', quarter: 'town', commercial: 'work', retail: 'work', industrial: 'work', railway: 'work', cemetery: 'grass', pitch: 'grass', playground: 'grass', track: 'grass', zoo: 'grass', stadium: 'work', hospital: 'work', school: 'work', university: 'work' };
  // Width of a road in metres, its colour and the zoom from which it is drawn.
  const ROAD = { motorway: [22, 'big', 5], trunk: [18, 'big', 6], primary: [15, 'main', 8], secondary: [12, 'main', 10], tertiary: [10, 'road', 11], minor: [7, 'road', 12], busway: [6, 'road', 14], service: [4, 'road', 14], track: [3, 'path', 13], path: [2, 'path', 14], pier: [3, 'edge', 13] }, ORDER = Object.keys(ROAD).reverse();
  const PLACE = { country: [3, 15, 700], state: [5, 13, 600], province: [5, 13, 600], city: [5, 16, 700], town: [9, 14, 600], village: [11, 13, 500], suburb: [12, 13, 600], island: [11, 12, 500], quarter: [14, 12, 500], hamlet: [13, 12, 500], neighbourhood: [15, 11.5, 500], isolated_dwelling: [15, 11, 400] };
  const named = p => p['name:' + T.lang] || p['name_' + T.lang] || p['name:latin'] || p.name;

  // Draws the part of tile t (zoom z0) that map tile x, y of zoom z covers.
  function paint(g, t, z, x, y, z0) {
    const C = Look.dark ? DARK : LIGHT, more = 2 ** (z - z0), dx = (((x % more) + more) % more) * SIZE, dy = (((y % more) + more) % more) * SIZE, zoom = z + 1, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 0.5) / 2 ** z))), metre = SIZE * 2 ** z / (40075017 * Math.cos(lat));
    g.fillStyle = C.ground; g.fillRect(0, 0, SIZE, SIZE); if (!t) return; g.lineCap = g.lineJoin = 'round';
    const each = (name, f) => { const l = t.layers[name]; if (l) for (let i = 0; i < l.length; i++) f(l.feature(i), SIZE * more / l.extent); };
    const trace = (q, k) => { for (const r of q.loadGeometry()) r.forEach((p, i) => (i ? g.lineTo(p.x * k - dx, p.y * k - dy) : g.moveTo(p.x * k - dx, p.y * k - dy))); };
    const fill = (q, k, c) => { g.beginPath(); trace(q, k); g.fillStyle = c; g.fill('evenodd'); }, line = (q, k, c, w, dash) => { g.beginPath(); trace(q, k); g.strokeStyle = c; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(); };
    each('landuse', (q, k) => { const c = USE[q.properties.class]; if (c && q.type === 3) fill(q, k, C[c]); }); each('landcover', (q, k) => { const c = COVER[q.properties.class]; if (c) fill(q, k, C[c]); });
    each('water', (q, k) => { if (q.properties.brunnel !== 'tunnel') fill(q, k, C.water); }); each('waterway', (q, k) => { if (q.properties.brunnel !== 'tunnel') line(q, k, C.water, q.properties.class === 'river' ? 2.5 : zoom < 14 ? 0.8 : 1.6); });
    if (zoom >= 14) each('building', (q, k) => { if (q.type === 3) fill(q, k, C.house); });
    const roads = {}; each('transportation', (q, k) => { const c = q.properties.class; if (q.type !== 2) { if (c === 'pier' || c === 'path') fill(q, k, C.town); return; } (roads[c] = roads[c] || []).push([q, k]); });
    for (const [q, k] of [...(roads.rail || []), ...(roads.transit || [])]) if (q.properties.brunnel !== 'tunnel' && zoom >= 9) line(q, k, C.rail, zoom < 14 ? 1 : 1.8, zoom < 14 ? [] : [6, 3]);
    for (const [q, k] of roads.ferry || []) line(q, k, C.blue, 1, [4, 5]);
    const wide = c => Math.max({ motorway: 2, trunk: 1.8, primary: 1.6, secondary: 1.3 }[c] || 1, ROAD[c][0] * metre);
    for (const edge of [true, false]) for (const c of ORDER) { const [, name, from] = ROAD[c]; if (zoom < from || !roads[c]) continue; const w = wide(c), thin = name === 'path'; if (edge && (thin || w < 2.2)) continue; for (const [q, k] of roads[c]) line(q, k, edge ? C.edge : C[name === 'road' && w < 1.6 && !Look.dark ? 'edge' : name], edge ? w + 1.6 : thin ? Math.max(1, w * 0.6) : w, thin ? [4, 3] : null); }
    each('boundary', (q, k) => { const a = q.properties.admin_level; if (a <= 4 && !q.properties.maritime) line(q, k, C.border, a <= 2 ? 1.8 : 1, a <= 2 ? [] : [6, 4]); });

    // Names stay within the tile, because the next tile does not know about them.
    const taken = [], free = (x0, y0, x1, y1) => { if (x0 < 2 || y0 < 2 || x1 > SIZE - 2 || y1 > SIZE - 2 || taken.some(b => x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1])) return false; taken.push([x0 - 4, y0 - 2, x1 + 4, y1 + 2]); return true; };
    const write = (text, size, weight, c) => { g.font = `${weight} ${size}px system-ui,Roboto,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.setLineDash([]); g.lineWidth = 3.5; g.strokeStyle = C.halo; return (px, py) => { g.strokeText(text, px, py); g.fillStyle = c; g.fillText(text, px, py); }; };
    const flat = (text, px, py, size, weight, c) => { if (px < 0 || py < 0 || px >= SIZE || py >= SIZE) return; const put = write(text, size, weight, c), w = g.measureText(text).width / 2, a = Math.max(w + 3, Math.min(SIZE - w - 3, px)), b = Math.max(size / 2 + 4, Math.min(SIZE - size / 2 - 4, py)); if (free(a - w, b - size / 2, a + w, b + size / 2)) put(a, b); };
    const spots = []; each('place', (q, k) => { const p = q.properties, d = PLACE[p.class], n = named(p); if (d && n && zoom >= d[0] && !(zoom > 15 && /country|state|province/.test(p.class))) { const o = q.loadGeometry()[0][0]; spots.push([d, n, o.x * k - dx, o.y * k - dy, p.rank || 20]); } });
    spots.sort((a, b) => a[0][0] - b[0][0] || a[4] - b[4]); for (const [d, n, a, b] of spots) flat(n, a, b, d[1], d[2], C.text);
    each('water_name', (q, k) => { const n = named(q.properties), r = q.loadGeometry(); if (n && zoom >= 11 && q.type === 1) flat(n, r[0][0].x * k - dx, r[0][0].y * k - dy, 12, 'italic 500', C.blue); });
    each('mountain_peak', (q, k) => { const p = q.properties, n = named(p); if (n && zoom >= 12) { const o = q.loadGeometry()[0][0]; flat(`▲ ${n}${p.ele ? ' ' + P.metres(p.ele) : ''}`, o.x * k - dx, o.y * k - dy, 11, 500, C.text); } });
    if (zoom >= 14) { // street names, along the longest straight piece in this tile
      const streets = []; each('transportation_name', (q, k) => {
        const p = q.properties, n = named(p); if (!n || (zoom < 16 && !/motorway|trunk|primary|secondary|tertiary/.test(p.class)) || /path|track/.test(p.class) && zoom < 17) return;
        for (const r of q.loadGeometry()) { let best = null, i = 0; const pt = r.map(o => [o.x * k - dx, o.y * k - dy]); while (i < pt.length - 1) { let j = i + 1; const dir = Math.atan2(pt[j][1] - pt[i][1], pt[j][0] - pt[i][0]); while (j + 1 < pt.length) { const d = Math.atan2(pt[j + 1][1] - pt[j][1], pt[j + 1][0] - pt[j][0]) - dir; if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > 0.18) break; j++; } const a = pt[i], b = pt[j], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!best || len > best.len) best = { a, b, len }; i = j; } if (best) streets.push({ n, ...best, at: ORDER.indexOf(p.class) }); }
      });
      streets.sort((a, b) => b.at - a.at || b.len - a.len); const used = {};
      for (const q of streets) {
        const put = write(q.n, 11.5, 500, C.text), w = g.measureText(q.n).width / 2, cx = (q.a[0] + q.b[0]) / 2, cy = (q.a[1] + q.b[1]) / 2; if (q.len < 2 * w + 8 || (used[q.n] || []).some(o => Math.hypot(o[0] - cx, o[1] - cy) < 220)) continue;
        let a = Math.atan2(q.b[1] - q.a[1], q.b[0] - q.a[0]); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; const ex = Math.abs(Math.cos(a)) * w + 6, ey = Math.abs(Math.sin(a)) * w + 6;
        if (free(cx - ex, cy - ey, cx + ex, cy + ey)) { (used[q.n] = used[q.n] || []).push([cx, cy]); g.save(); g.translate(cx, cy); g.rotate(a); put(0, 0); g.restore(); }
      }
    }
  }
  const Layer = L.GridLayer.extend({
    createTile(c, done) {
      const e = L.DomUtil.create('canvas', 'leaflet-tile'), r = Math.min(2, window.devicePixelRatio || 1), z = c.z - 1; e.width = e.height = SIZE * r;
      (async () => {
        let z0 = Math.min(O.TOP, z), t = null, first = true; for (;;) { const d = 2 ** (z - z0); try { t = await O.tile(z0, Math.floor(c.x / d), Math.floor(c.y / d), first ? '' : 'saved'); break; } catch (err) { first = false; if (--z0 < 0) break; } }
        const g = e.getContext('2d'); g.scale(r, r); if (z0 < 0) { g.fillStyle = Look.dark ? DARK.ground : LIGHT.ground; g.fillRect(0, 0, SIZE, SIZE); g.fillStyle = Look.dim; g.font = '13px system-ui,Roboto,sans-serif'; g.textAlign = 'center'; g.fillText(T('Not saved on this phone'), SIZE / 2, SIZE / 2); } else paint(g, t, z, c.x, c.y, z0); done(null, e);
      })().catch(err => done(err, e)); return e;
    }
  });
  App.ownLayer = () => { const l = new Layer({ tileSize: SIZE, minZoom: 1, maxZoom: 20, attribution: '© OpenStreetMap contributors · OpenMapTiles · OpenFreeMap' }); let dark = Look.dark; Look.each(() => { if (dark !== Look.dark) { dark = Look.dark; l.redraw(); App.redrawMap(); } }); return l; };

  // ---- Without internet the saved map takes over ----
  function signal() {
    const on = !navigator.onLine && O.list().length > 0; if (on === !!App.noSignal) return; App.noSignal = on; App.changeMap(); if (on) App.toast(T('No internet, so you see the map that is saved on this phone.'));
  }
  addEventListener('online', signal); addEventListener('offline', signal);

  // ---- Saving an area ----
  const dlg = $('offline'), SIZES = [3, 5, 10, 20], mb = x => T('{0} MB', x < 1e6 ? T.dec(x / 1e6, 1) : Math.round(x / 1e6)); let km = store.get('areaKm') || 5, state = null;
  function show() {
    const box = $('offlineBody'), list = O.list(), c = map.getCenter(); box.textContent = ''; if (!O.can) return box.append(note('This phone is too old to keep a map.'));
    if (state) box.append(h('p', '', document.createTextNode(T('Saving {0}: {1}%, {2}', state.name, Math.round(state.share * 100), mb(state.bytes)))), h('progress', ''), h('div', 'row', button('', () => O.stop(), 'Stop'))), box.querySelector('progress').value = state.share;
    else {
      const name = h('input'); name.type = 'text'; name.maxLength = 60; name.value = map.distance(c, [s.lat, s.lon]) < 2000 && s.name ? s.name : ''; name.placeholder = T('Name'); name.setAttribute('aria-label', T('Name'));
      const pick = h('div', 'filters', ...SIZES.map(v => { const b = button('', () => { km = v; store.set('areaKm', v); pick.querySelectorAll('button').forEach(q => q.setAttribute('aria-pressed', q === b)); }, document.createTextNode(P.km(v))); b.setAttribute('aria-pressed', v === km); return b; }));
      box.append(h('p', '', 'The area around the middle of the map, this far to each side:'), pick, name, h('div', 'row', button('primary', () => start(name.value.trim() || App.ui.coords(c.lat, c.lng), c), 'Save this area')), note('A city takes more room than the countryside. Saving stops at 50 MB. Use Wi-Fi.'));
    }
    if (list.length) box.append(h('h2', '', 'On this phone'), ...list.map(a => h('div', 'align', button('open', () => { dlg.close(); App.setMap('own'); map.setView([a.lat, a.lon], a.far > 8 ? 12 : 13); }, h('span', '', h('b', '', document.createTextNode(a.name)), h('small', '', document.createTextNode(`${P.km(Math.round(a.far * 10) / 10)}, ${mb(a.bytes)}, ${App.ui.day(a.at)}`)))), button('del', e => { const b = e.currentTarget; if (b.dataset.sure) O.remove(a).then(show); else { b.dataset.sure = 1; b.textContent = T('Remove?'); b.style.width = 'auto'; } }, '✕'))));
    box.append(note('Works without internet: this map, the sun and moon, shadows, hills, 3D buildings, the dark sky map, eclipses and saved dates. Needs internet: weather, satellite, Street View and searching a place. The map was made from OpenStreetMap and does not update by itself.'));
  }
  async function start(name, c) {
    state = { name, share: 0, bytes: 0 }; show(); let last = 0; const a = await O.save({ name, lat: c.lat, lon: c.lng, km }, (share, bytes) => { state.share = share; state.bytes = bytes; if (Date.now() - last > 300) { last = Date.now(); if (dlg.open) show(); } }).catch(() => null);
    state = null; App.toast(a ? (a.far < a.km ? T('{0} is saved as far as {1}, because it is full of detail.', name, P.km(a.far)) : T('{0} is saved on this phone.', name)) : T('Nothing was saved. Check the internet connection.')); if (dlg.open) show();
  }
  App.openOffline = () => { show(); dlg.showModal(); };
  setTimeout(signal, 0);
})();
