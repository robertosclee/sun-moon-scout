(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine, P = Prefs;
  const DAY = 86400000, HOUR = 3600000, MIN = 60000;
  const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };

  const saved = store.get('state') || {};
  // Until 1.4 the standard height was 2 m, which made days about 50 seconds longer than in almanacs and other apps.
  if (!store.get('heightZero')) {
    if (saved.above === 2) saved.above = 0;
    const places = store.get('places'); if (places) store.set('places', places.map(p => (p.above === 2 ? { ...p, above: 0 } : p)));
    store.set('heightZero', true);
  }
  if (saved.view === 'sat') P.set('map', 'sat'); // until 1.8 the satellite photo was a view of its own
  const s = {
    lat: saved.lat ?? 52.3731, lon: saved.lon ?? 4.8926, ground: saved.ground ?? 0, above: saved.above ?? 0, seaView: !!saved.seaView,
    t: P.keepTime && saved.t || Date.now(), view: P.start === 'last' ? (saved.view === 'sat' ? 'map' : saved.view) || 'map' : P.start, zoom: saved.zoom || 14, name: saved.name || '', tz: 'UTC'
  };
  let day = [0, 0], sunPath = [], moonPath = [], ev = {}, wx = null, wxState = 'loading', cam = { heading: 180, pitch: 12, hfov: 90 };
  let playing = null, placeToken = 0;

  // ---- Helpers ----
  let toastTimer;
  function toast(msg) { $('toast').textContent = msg; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000); }
  async function getJson(url) {
    const c = new AbortController(), timer = setTimeout(() => c.abort(), 15000);
    try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(timer); }
  }
  const save = () => store.set('state', { lat: s.lat, lon: s.lon, ground: s.ground, above: s.above, seaView: s.seaView, view: s.view, zoom: s.zoom, name: s.name, t: s.t });
  const deg = x => (x < 0 ? '−' : '') + T.dec(x, P.dp()) + '°';
  const dateFormats = {};
  function date(t, options) { const k = s.tz + JSON.stringify(options); return (dateFormats[k] || (dateFormats[k] = new Intl.DateTimeFormat(T.locale, { ...options, timeZone: s.tz }))).format(new Date(t)); }
  const hm = t => (t ? P.time(t, s.tz) : T('none'));
  const paged = v => v === 'data' || v === 'charts' || v === 'eclipses'; // screens made of pages, in data.js
  const mark = az => Math.round(P.az(az)) % 360 + '°';

  // ---- Map ----
  // Shared with data.js and live.js.
  const App = window.App = { date, s, store, toast, getJson, deg, hm, face: b => face(b), setTime: t => { stop(); setTime(t); }, setDate: (y, m, d) => { stop(); setDate(y, m, d); }, go: (a, b, name) => go(a, b, name), setView: v => setView(v), get day() { return day; }, get sunPath() { return sunPath; }, get moonPath() { return moonPath; }, extremes: () => extremes(), paged, get ev() { return ev; }, wxAt: t => wxAt(t), get wx() { return wx; }, wxText: () => [$('wxMain').textContent, $('wxSub').textContent], placeChanged: () => { save(); renderPlace(); refreshDay(); }, redrawSky: () => drawSky(), redrawMap: () => drawRays(), eclipse: null, watchers: [], cam, panelUp: P.panel };
  const map = L.map('map', { zoomControl: false, attributionControl: false, center: [s.lat, s.lon], zoom: s.zoom, worldCopyJump: true });
  App.map = map;
  const esri = (name, native, more) => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${name}/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 20, maxNativeZoom: native, attribution: '© Esri', ...more });
  const osm = more => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, maxNativeZoom: 19, attribution: '© OpenStreetMap contributors', ...more }), photo = () => esri('World_Imagery', 18, { attribution: T('Imagery © Esri, Maxar, Earthstar Geographics') });
  // dark: light lines and letters are drawn on it. The layers are made when they are first needed.
  App.mapTypes = {
    map: { name: 'Standard', info: 'Streets and paths', make: () => [osm()] },
    dark: { name: 'Dark', info: 'The same map, easy on the eyes at night', dark: true, make: () => [osm({ className: 'darkTiles' })] },
    light: { name: 'Quiet', info: 'Pale, so the sun and moon lines stand out', make: () => [esri('Canvas/World_Light_Gray_Base', 16), esri('Canvas/World_Light_Gray_Reference', 16, { attribution: '' })] },
    own: { name: 'Simple, offline', info: 'Drawn by this app. Also without internet, where you saved it', get dark() { return Look.dark; }, make: () => [App.ownLayer()] },
    topo: { name: 'Topographic', info: 'Hills, heights and nature', make: () => [esri('World_Topo_Map', 19)] },
    sat: { name: 'Satellite', info: 'Photo from above', dark: true, make: () => [photo()] },
    names: { name: 'Satellite with names', info: 'Photo with roads and places', dark: true, make: () => [photo(), esri('Reference/World_Transportation', 18, { attribution: '' }), esri('Reference/World_Boundaries_and_Places', 18, { attribution: '' })] },
    glow: { name: 'Dark sky', info: 'How dark the night sky is: find a place for the Milky Way', dark: true, make: () => [esri('Canvas/World_Dark_Gray_Base', 16), App.glowLayer(), esri('Canvas/World_Dark_Gray_Reference', 16, { attribution: '' })] },
    lights: { name: 'City lights', info: 'The Earth at night, seen from space', dark: true, make: () => [L.tileLayer('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png', { maxZoom: 20, maxNativeZoom: 8, attribution: 'NASA EOSDIS GIBS' }), esri('Reference/World_Boundaries_and_Places', 18, { attribution: '' })] }
  };
  if (!App.mapTypes[P.map]) P.set('map', 'map');
  let shown = '';
  // Without internet the map that is saved on the phone is shown.
  App.mapType = () => App.mapTypes[App.noSignal ? 'own' : P.map];
  function showTiles() {
    const key = App.noSignal ? 'own' : P.map; if (shown === key) return; if (shown) App.mapTypes[shown].layers.forEach(l => l.remove());
    const t = App.mapTypes[shown = key]; t.layers = t.layers || t.make(); t.layers.forEach((l, i) => l.setZIndex(i + 1).addTo(map));
    $('mapCredit').textContent = t.layers.map(l => l.options.attribution).filter(Boolean).join(' · ');
  }
  App.setMap = key => { P.set('map', key); if (s.view === 'map') { showTiles(); drawRays(); } else setView('map'); if ((key === 'lights' || key === 'glow') && map.getZoom() > 11) map.setZoom(9); if (App.glowBar) App.glowBar(); };
  App.changeMap = () => { if (s.view === 'map') { showTiles(); drawRays(); } };
  App.turn = MapTurn(map, $('main'), () => { if (App.turned) App.turned(); });
  const pin = L.marker([s.lat, s.lon], { draggable: true, icon: L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }) }).addTo(map);
  const rays = L.layerGroup().addTo(map);
  map.on('click', e => { if (App.mapTap && App.mapTap(e.latlng)) return; App.setPin(e.latlng.lat, e.latlng.lng); });
  App.setPin = (lat, lon) => { setPlace(lat, lon); map.panTo([s.lat, s.lon]); };
  map.on('zoomend moveend', () => { s.zoom = map.getZoom(); save(); drawRays(); });
  pin.on('dragend', () => { const p = pin.getLatLng(); setPlace(p.lat, p.lng); map.panTo([s.lat, s.lon]); });

  // The paths of the sun on the longest and the shortest day.
  let extremeKey = '', extremePaths = [];
  function extremes() {
    const year = E.parts(new Date(s.t), s.tz).year, key = [year, s.lat, s.lon, s.ground, s.above, s.tz].join();
    if (key !== extremeKey) { extremeKey = key; extremePaths = [6, 12].map(month => { const [a, b] = E.dayRange(year, month, 21, s.tz); return { month, from: a, name: App.date((a + b) / 2, { day: 'numeric', month: 'short' }), path: E.path('Sun', a, b, s, 20) }; }); }
    return extremePaths;
  }

  // The map is conformal, so a compass bearing is a straight line at that angle on screen.
  let mapSun = null; // directions that only change with the day or place
  App.watchers.push({ day: () => { mapSun = null; } });
  function drawRays() {
    rays.clearLayers();
    if (s.view !== 'map') return;
    const main = $('main'), high = main.clientHeight, R = Math.max(high * 0.3, Math.min(main.clientWidth * 0.4, high / 2 - 62)), // clear of the strip with the zoom
      o = map.latLngToContainerPoint([s.lat, s.lon]);
    App.ring = null;
    if (R < 40 || (App.eclipse && map.getZoom() < 9)) return; // the ring would hide the path of the eclipse
    const pt = (az, r) => [o.x + r * Math.sin(az * Math.PI / 180), o.y - r * Math.cos(az * Math.PI / 180)];
    const at = (az, r) => map.containerPointToLatLng(pt(az, r)), here = [s.lat, s.lon];
    const add = l => l.addTo(rays), sat = App.mapType().dark, ink = sat ? '#fff' : '#1d2836';
    // The letters stay upright when the map is turned.
    const text = (az, r, html, cls) => add(L.marker(at(az, r), { interactive: false, keyboard: false, zIndexOffset: /now/.test(cls) ? 900 : 0, icon: L.divIcon({ className: '', html: `<div class="mark upright ${cls || ''}${sat ? ' onsat' : ''}">${html}</div>`, iconSize: [40, 18], iconAnchor: [20, 9] }) }));

    if (!mapSun) {
      const t = Almanac.twilights(day, s), az = x => (x ? E.position('Sun', new Date(x), s).az : null);
      mapSun = { rise: az(ev.sunrise), set: az(ev.sunset), am: [az(t.blueEndAm), az(t.goldenEndAm)], pm: [az(t.goldenEndPm), az(t.blueEndPm)], times: { am: [t.blueEndAm, ev.sunrise, t.goldenEndAm], pm: [t.goldenEndPm, ev.sunset, t.blueEndPm] } }; App.mapSun = mapSun;
    }
    const only = App.shading; // the shadow tool shows the sun and nothing else
    if (!only) App.ring = { R, o };
    // Golden hour as a wedge around the sunrise and sunset directions.
    if (!only) for (const [w, line, color] of [[mapSun.am, mapSun.rise, '#ffd21f'], [mapSun.pm, mapSun.set, '#ff8a1f']]) {
      if (P.wedges && w[0] != null && w[1] != null) {
        const turn = ((w[1] - w[0] + 540) % 360) - 180, arc = Array.from({ length: 13 }, (_, i) => at(w[0] + turn * i / 12, R * 1.08));
        add(L.polygon([here, ...arc], { stroke: false, fillColor: color, fillOpacity: 0.32, interactive: false }));
      }
      if (line != null) add(L.polyline([here, at(line, R)], { color, weight: 4, dashArray: '2 8', interactive: false }));
    }
    if (!only) add(L.polygon(Array.from({ length: 72 }, (_, i) => at(i * 5, R)), { color: ink, weight: 2.5, opacity: 0.85, fill: false, interactive: false }));
    if (!only) add(L.polyline(Array.from({ length: 36 }, (_, i) => [at(i * 10 + P.offset(), R), at(i * 10 + P.offset(), R - (i % 3 ? 5 : 9))]), { color: ink, weight: 1.5, opacity: 0.75, interactive: false }));
    if (!only) for (let a = 0; a < 360; a += 30) text(a + P.offset(), R + 13, a % 90 ? a : T.dir('NESW'[a / 90]), a % 90 ? '' : 'main');

    if (P.solstices && !only) for (const x of extremes()) add(L.polyline(x.path.filter(q => q.alt >= 0).sort((a, b) => a.t - b.t).map(q => at(q.az, R * Math.cos(q.alt * Math.PI / 180))), { smoothFactor: 0, color: '#ff9500', weight: 1.5, dashArray: x.month === 6 ? '7 5' : '2 5', interactive: false }));
    // The shadow at its true length on the ground. A shadow of a few pixels says nothing.
    const cast = P.mapShadow && !App.shading && App.shadowAt && App.shadowAt(s.t), perPixel = 40075016.7 * Math.cos(s.lat * Math.PI / 180) / 256 / 2 ** map.getZoom();
    if (cast && cast.len / perPixel > 12) add(L.polyline([here, at(cast.az, Math.min(cast.len / perPixel, 3000))], { color: P.shadowColor, weight: 8, opacity: 0.7, lineCap: 'butt', interactive: false }));
    for (const [body, path, color] of [['Moon', moonPath, '#5b86f5'], ['Sun', sunPath, '#ff9500']]) {
      if (body === 'Moon' && (!P.moon || only)) continue;
      let seg = [];
      const flush = () => { if (seg.length > 1) add(L.polyline(seg, { smoothFactor: 0, color, weight: 3, opacity: 0.95, interactive: false })); seg = []; };
      for (const p of only ? [] : path) p.alt >= 0 ? seg.push(at(p.az, R * Math.cos(p.alt * Math.PI / 180))) : flush();
      flush();
      const q = E.position(body, new Date(s.t), s);
      // Below the horizon it gives no light here, so only the disc shows where it is.
      if (q.up) {
        const beam = body === 'Sun' ? 5 : 3; add(L.polygon([here, ...Array.from({ length: 7 }, (_, i) => at(q.az + beam * (i / 3 - 1), R))], { stroke: false, fillColor: body === 'Sun' ? Sky.SUN : color, fillOpacity: 0.4, interactive: false }));
        add(L.polyline([here, at(q.az, R)], { color, weight: 4, interactive: false }));
      }
      add(L.circleMarker(at(q.az, Math.min(R - 15, R * Math.cos(Math.max(0, q.alt) * Math.PI / 180))), { radius: body === 'Sun' ? 11 : 9, color: q.up || sat ? '#fff' : '#4a5568', weight: 2, fillColor: body === 'Sun' ? Sky.SUN : Sky.MOON, fillOpacity: q.up ? 1 : 0.35, interactive: false }));
      text(q.az, R + 13, mark(q.az), 'now ' + body.toLowerCase());
    }
  }

  // ---- Sky view and Street View ----
  // What Sky.draw needs, for the time and place on the screen.
  App.skyData = live => {
    const dark = E.position('Sun', new Date(s.t), s).alt < -6;
    return {
      heaven: App.heaven && App.heaven(), land: App.hills && App.hills.top.alt > 0.3 ? App.hills.line : null, target: App.target && App.target(), pass: App.pass && App.pass(), now: s.t,
      live, frame: P.frame && App.frame ? App.frame() : null, pole: dark && P.pole, north: P.offset(), grid: P.grid, horizon: P.horizon, below: P.below, showMoon: P.moon, south: s.lat < 0, lat: Math.abs(s.lat), extremes: P.solstices ? extremes().map(x => x.path) : [], band: dark && P.milky ? Almanac.bandPoints(s.t, s) : null, core: dark ? Almanac.starPosition('Star1', new Date(s.t), s) : null,
      sun: E.position('Sun', new Date(s.t), s), moon: E.position('Moon', new Date(s.t), s), sunPath, moonPath,
      phase: { angle: moonLook() }, redMoon: !!App.guide && App.guide.body === 'Moon' && !!App.guide.fullBegin && s.t >= App.guide.fullBegin && s.t <= App.guide.fullEnd, dip: E.horizonDip(s),
      hour: t => { const o = E.parts(new Date(t), s.tz); return o.minute === 0 && o.hour % 2 === 0 ? (P.clock === '24' ? o.hour + T('h') : P.hour(o.hour)) : null; }
    };
  };
  function drawSky() {
    const inPano = s.view === 'street' && gReady;
    const live = s.view === 'live';
    if (live ? !App.liveCam : s.view !== 'sky' && s.view !== 'street' && s.view !== 'city') return;
    const c = live ? App.liveCam() : inPano ? panoCam() : (s.view === 'sky' && App.skyPose && App.skyPose()) || cam, d = App.skyData(live);
    Sky.draw($('sky'), c, d, !inPano && !live); if (s.view === 'city' && App.drawCity) App.drawCity(cam);
  }
  // South of the equator the moon looks mirrored.
  const moonLook = () => { const a = E.moonPhase(new Date(s.t)).angle; return s.lat < 0 ? 360 - a : a; };

  const pointers = new Map(); let pinch = 0;
  const sky = $('sky');
  sky.addEventListener('pointerdown', e => { sky.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
  sky.addEventListener('pointermove', e => {
    const last = pointers.get(e.pointerId); if (!last) return;
    if (s.view === 'sky' && pointers.size === 1 && App.skyPose && App.skyPose()) { if (Math.hypot(e.clientX - last[0], e.clientY - last[1]) < 12) return; App.skyFollow(false); } // a drag takes over from the phone
    if (s.view === 'live') { pointers.set(e.pointerId, [e.clientX, e.clientY]); if (pointers.size === 1) App.liveDrag(e.clientX - last[0], e.clientY - last[1]); return; }
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 1) {
      const k = cam.hfov / sky.clientWidth;
      cam.heading = (cam.heading - (e.clientX - last[0]) * k + 360) % 360;
      cam.pitch = Math.max(s.view === 'city' ? -85 : -30, Math.min(88, cam.pitch + (e.clientY - last[1]) * k));
    } else {
      const [a, b] = [...pointers.values()], dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) cam.hfov = Math.max(15, Math.min(110, cam.hfov * pinch / dist));
      pinch = dist;
    }
    drawSky();
  });
  for (const n of ['pointerup', 'pointercancel']) sky.addEventListener(n, e => { pointers.delete(e.pointerId); pinch = 0; });

  // The one worth looking at: the sun, or the moon when only the moon is up.
  const best = () => { const t = new Date(s.t); return !E.position('Sun', t, s).up && E.position('Moon', t, s).up ? 'Moon' : 'Sun'; };
  function face(body) { // or a spot with az and alt
    if (App.skyFollow) App.skyFollow(false);
    const q = body.az == null ? E.position(body, new Date(s.t), s) : body, pitch = Math.max(-20, Math.min(85, q.alt));
    if (s.view === 'street' && gReady) pano.setPov({ heading: q.az, pitch }); else { cam.heading = q.az; cam.pitch = pitch - (s.view === 'street' ? 25 : 0); } // keeps it clear of the help box
    drawSky();
  }
  document.querySelectorAll('[data-face]').forEach(b => b.addEventListener('click', () => face(b.dataset.face)));

  // Google Street View. One panorama object is reused, because each new one counts as a billed load.
  let gState = 'none', gReady = false, pano = null, svc = null, panoAt = '', gError = '';
  const placeKey = () => s.lat.toFixed(5) + ',' + s.lon.toFixed(5);
  const panoCam = () => { const p = pano.getPov(), el = $('street'); return { heading: p.heading, pitch: p.pitch, hfov: E.streetViewFov(pano.getZoom(), el.clientWidth, el.clientHeight) }; };

  window.gm_authFailure = () => { gState = 'failed'; gReady = false; gError = T('Google refused the key. Check that the Maps JavaScript API and billing are on, and that the website restriction matches.'); layout(); };
  function loadGoogle() {
    const key = store.get('googleKey');
    if (!key || gState !== 'none') return;
    gState = 'loading';
    window.googleReady = () => {
      if (gState === 'failed') return;
      gState = 'ready'; svc = new google.maps.StreetViewService(); showPano();
    };
    const el = document.createElement('script');
    el.src = 'https://maps.googleapis.com/maps/api/js?v=quarterly&loading=async&callback=googleReady&key=' + encodeURIComponent(key);
    el.onerror = () => { gState = 'none'; gError = T('Could not reach Google. Check the internet connection.'); layout(); };
    document.head.appendChild(el);
  }
  function showPano() {
    if (gState !== 'ready' || s.view !== 'street' || panoAt === placeKey()) return;
    const want = panoAt = placeKey();
    svc.getPanorama({ location: { lat: s.lat, lng: s.lon }, radius: 150, preference: 'nearest', sources: ['google'] }).then(({ data }) => {
      if (want !== panoAt) return;
      gError = '';
      if (!pano) {
        pano = new google.maps.StreetViewPanorama($('street'), { addressControl: false, fullscreenControl: false, motionTracking: false, motionTrackingControl: false, zoom: 1 });
        pano.addListener('pov_changed', drawSky); pano.addListener('zoom_changed', drawSky);
        // Walking along the street moves the observer too.
        pano.addListener('position_changed', () => {
          const p = pano.getPosition(); if (!p || s.view !== 'street' || !gReady) return;
          const lat = p.lat(), lon = p.lng();
          if (Math.abs(lat - s.lat) < 1e-6 && Math.abs(lon - s.lon) < 1e-6) return;
          panoAt = lat.toFixed(5) + ',' + lon.toFixed(5); setPlace(lat, lon);
        });
      }
      gReady = true; pano.setPano(data.location.pano); layout();
      face(best());
    }).catch(err => {
      if (want !== panoAt) return;
      gReady = false; panoAt = '';
      gError = err && err.code === 'ZERO_RESULTS' ? T('No Street View within 150 m of this point. Move the pin closer to a road. This is the open sky instead.') : T('Street View did not load. This is the open sky instead.');
      layout();
    });
  }
  function openGoogle(body) {
    const q = E.position(body, new Date(s.t), s);
    location.href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${s.lat.toFixed(6)},${s.lon.toFixed(6)}&heading=${Math.round(q.az > 180 ? q.az - 360 : q.az)}&pitch=${Math.round(Math.max(-20, Math.min(80, q.alt)))}`;
  }
  $('openGSun').onclick = () => openGoogle('Sun'); $('openGMoon').onclick = () => openGoogle('Moon');

  // ---- View switching ----
  function layout() {
    const isMap = s.view === 'map', street = s.view === 'street', inPano = street && gReady;
    document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-selected', b.dataset.view === (s.view === 'city' ? 'street' : s.view)));
    document.body.className = 'view-' + s.view + (paged(s.view) ? ' paged' : '') + (P.red ? ' red' : '') + (App.panelUp ? '' : ' panelDown') + (P.fullscreen && s.view === 'live' ? ' full' : '');
    $('layer').hidden = !isMap;
    const live = s.view === 'live', data = paged(s.view);
    $('data').hidden = !data; $('hud').hidden = $('liveTools').hidden = !live;
    $('map').hidden = !isMap; $('street').hidden = !street || !gReady; $('sky').hidden = isMap || data; $('face').hidden = isMap || live || data || (street && !inPano);
    const city = s.view === 'city'; $('city').hidden = $('cityTools').hidden = !city; $('openCity').hidden = !(s.view === 'sky' || inPano); if (!city) $('cityNote').hidden = true;
    $('sky').classList.toggle('overlay', inPano);
    const hasKey = !!store.get('googleKey');
    $('streetHelp').hidden = !street || inPano || (hasKey && gState === 'loading');
    $('streetMsg').textContent = gError || T(hasKey ? 'Loading Street View…' : 'Street View inside the app needs your own Google Maps key. You can open it in Google Maps now, turned to the right direction.');
    $('addKey').textContent = T(hasKey ? 'Change key' : 'Add Google key');
    if (isMap) {
      showTiles(); App.turn.resize(); drawRays();
    }
    drawSky();
  }
  function setView(v) {
    s.view = v; save();
    for (const w of App.watchers) w.view && w.view(v);
    if (v === 'street') { loadGoogle(); if (!gReady) face(best()); layout(); showPano(); } else layout();
  }
  document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => { if (b.dataset.view === 'sky' && s.view !== 'sky') { s.view = 'sky'; face(best()); } setView(b.dataset.view); }));

  // ---- Place ----
  function setPlace(lat, lon, zoom) {
    s.lat = Math.max(-85, Math.min(85, lat)); s.lon = ((lon + 180) % 360 + 360) % 360 - 180;
    s.name = ''; pin.setLatLng([s.lat, s.lon]);
    if (zoom) map.setView([s.lat, s.lon], zoom);
    wx = null; wxState = 'loading';
    save(); renderPlace(); refreshDay(); showPano(); fetchPlaceData(); findName(); askNorth();
  }
  // The name of the watched place is on every screen. A pin without a name gets one from the map.
  function renderPlace() {
    $('placeLine').textContent = s.name || T('The pin on the map');
    $('placeAt').textContent = P.place(s.lat, s.lon);
  }
  $('place').onclick = () => App.openPage('places');
  let nameTimer;
  function findName() {
    clearTimeout(nameTimer); if (s.name || !P.names) return;
    // The wait keeps a pin that is still moving, or a walk through Street View, from asking for every step.
    nameTimer = setTimeout(async () => {
      const { lat, lon } = s;
      try {
        const j = await getJson(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=${T.lang}&lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`), a = j.address || {};
        if (s.name || s.lat !== lat || s.lon !== lon) return;
        const town = a.city || a.town || a.village || a.municipality || a.county || a.state, near = a.road || a.neighbourhood || a.suburb || j.name;
        s.name = [...new Set([near, town, town ? null : a.country])].filter(Boolean).join(', '); if (!s.name) return;
        save(); renderPlace(); for (const w of App.watchers) w.place && w.place();
      } catch (e) { /* the coordinates stay visible */ }
    }, 1200);
  }
  let placeTimer;
  function fetchPlaceData() {
    const token = ++placeToken;
    clearTimeout(placeTimer);
    placeTimer = setTimeout(async () => {
      const q = `latitude=${s.lat.toFixed(5)}&longitude=${s.lon.toFixed(5)}`;
      const vars = 'temperature_2m,precipitation_probability,weather_code,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,wind_speed_10m';
      try {
        const j = await getJson(`https://api.open-meteo.com/v1/forecast?${q}&hourly=${vars}&forecast_days=16&past_days=1&timeformat=unixtime&timezone=GMT`);
        if (token !== placeToken) return;
        const h = j.hourly;
        wx = h.time.map((t, i) => ({ t: t * 1000, temp: h.temperature_2m[i], rain: h.precipitation_probability[i], code: h.weather_code[i], cloud: h.cloud_cover[i], low: h.cloud_cover_low[i], mid: h.cloud_cover_mid[i], high: h.cloud_cover_high[i], vis: h.visibility[i], wind: h.wind_speed_10m[i] })).filter(w => w.cloud != null);
        wxState = 'ok'; wx.fetched = Date.now();
        if (Number.isFinite(j.elevation) && P.heights) { s.ground = Math.round(j.elevation); save(); }
        refreshDay(); for (const w of App.watchers) w.weather && w.weather();
      } catch (e) {
        if (token !== placeToken) return;
        wxState = 'error'; renderWeather();
        toast(T('Weather and ground height did not load. Check the ground height under Data, Places.'));
      }
    }, 400);
  }

  // ---- Day and time ----
  function refreshDay() {
    s.tz = P.zoneFor(E.timeZone(s.lat, s.lon));
    const o = E.parts(new Date(s.t), s.tz);
    day = E.dayRange(o.year, o.month, o.day, s.tz);
    sunPath = E.path('Sun', day[0], day[1], s); moonPath = E.path('Moon', day[0], day[1], s);
    ev = E.events(day[0], day[1], s);
    $('placeZone').textContent = P.zoneText(s.t, s.tz); // summer time has its own name
    for (const w of App.watchers) w.day && w.day();
    render();
  }
  function setTime(t) {
    s.t = Math.max(Date.UTC(1900, 0, 2), Math.min(Date.UTC(2100, 11, 30), t));
    if (s.t < day[0] || s.t >= day[1]) refreshDay(); else render();
  }
  // Same clock time on another date.
  function setDate(y, m, d) { const o = E.parts(new Date(s.t), s.tz); setTime(E.localToUtc(y, m, d, o.hour, o.minute, s.tz)); }
  $('clock').onchange = e => { const m = /^(\d\d):(\d\d)/.exec(e.target.value), o = E.parts(new Date(s.t), s.tz); if (m) setTime(E.localToUtc(o.year, o.month, o.day, +m[1], +m[2], s.tz)); else render(); };
  $('now').onclick = () => { stop(); setTime(Date.now()); };
  const strip = Strip($('strip'), { get: () => s.t, set: t => { stop(); setTime(t); }, place: () => s });
  function stop() { clearInterval(playing); playing = null; $('play').textContent = '▶'; $('play').setAttribute('aria-label', T('Play the day')); }
  $('play').onclick = () => {
    if (playing) return stop();
    $('play').textContent = '❚❚'; $('play').setAttribute('aria-label', T('Pause'));
    playing = setInterval(() => setTime(s.t + 3 * MIN), 60);
  };

  // ---- The information below the map: a slide down hides it, a slide up brings it back ----
  (function () {
    const panel = $('panel'), body = $('panelBody'), side = window.matchMedia('(orientation:landscape) and (min-width:560px) and (max-height:600px)'); let from = null, moved = false, frame = 0;
    const fit = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(resized); };
    // brief: only for now, the next start uses the last choice of the person.
    function put(up, brief) {
      if (!brief && up !== P.panel) P.set('panel', up); App.panelUp = up; $('grip').setAttribute('aria-expanded', up);
      body.style.visibility = 'visible'; body.classList.add('moves'); body.style.height = body.offsetHeight + 'px'; void body.offsetHeight; body.style.height = (up ? body.scrollHeight : 0) + 'px';
      setTimeout(() => { if (from) return; body.classList.remove('moves'); body.style.height = body.style.visibility = ''; document.body.classList.toggle('panelDown', !up); fit(); }, 220);
    }
    panel.addEventListener('pointerdown', e => { if (side.matches) return; from = { y: e.clientY, h: body.offsetHeight, on: false }; moved = false; if (e.target.closest('#grip')) $('grip').setPointerCapture(e.pointerId); });
    panel.addEventListener('pointermove', e => {
      if (!from) return; const d = e.clientY - from.y;
      if (!from.on) { if (Math.abs(d) < 8) return; from.on = moved = true; panel.setPointerCapture(e.pointerId); body.classList.remove('moves'); body.style.visibility = 'visible'; }
      body.style.height = Math.max(0, Math.min(body.scrollHeight, from.h - d)) + 'px'; from.last = d; fit();
    });
    const end = () => { const f = from; from = null; if (f && f.on) put(Math.abs(f.last) > 30 ? f.last < 0 : App.panelUp); };
    panel.addEventListener('pointerup', end); panel.addEventListener('pointercancel', end);
    $('grip').onclick = () => { if (!moved) put(!App.panelUp); moved = false; };
    App.slidePanel = up => { if (up !== App.panelUp) put(up, true); };
    $('grip').setAttribute('aria-expanded', P.panel);
  })();

  // ---- Rendering ----
  // Sunrise, highest sun and sunset of this day. A tap jumps to that time.
  let sunDayKey = ''; App.sunDay = () => { sunDayKey = ''; drawSunDay(); };
  function drawSunDay() {
    const list = [['Sunrise', ev.sunrise, 1], ['Sun highest', ev.noon, 0], ['Sunset', ev.sunset, -1]], on = list.map(x => !!x[1] && Math.abs(s.t - x[1]) < 30000), key = JSON.stringify([list.map(x => x[1] && +x[1]), on, s.lat, s.lon, P, T.lang]);
    if (key === sunDayKey) return; sunDayKey = key;
    $('sunDay').replaceChildren(...list.map(([name, at, side], i) => {
      const b = document.createElement('button'), label = document.createElement('small'), time = document.createElement('b'), more = document.createElement('small'); b.append(label, time, more); label.textContent = T(name); b.disabled = !at; b.classList.toggle('on', on[i]);
      if (!at) { time.textContent = T('Not today'); return b; }
      const q = E.position('Sun', new Date(at), s); time.textContent = hm(at); more.textContent = side ? `${T.dir(E.compass(P.az(q.az)))} ${mark(q.az)}` : T(q.up ? '{0} high' : '{0} (down)', deg(q.alt));
      const land = side && App.hills && App.hills.day('Sun'), real = land && (side > 0 ? land.first : land.last); if (land && (real || land.never)) { const x = document.createElement('small'); x.className = 'land'; x.textContent = real ? T(side > 0 ? '{0} over the hills' : '{0} behind the hills', hm(real)) : T('behind hills'); b.append(x); }
      b.onclick = () => setTime(real ? real + side * 60000 : +at + side * 5000); return b; // a few seconds inside the day, so the sun is just above the horizon
    }));
  }
  function render() {
    const now = new Date(s.t), sun = E.position('Sun', now, s), moon = E.position('Moon', now, s), ph = E.moonPhase(now);
    for (const [id, q] of [['sun', sun], ['moon', moon]]) {
      $(id + 'Alt').textContent = T(q.up ? '{0} high' : '{0} (down)', deg(q.alt));
      document.querySelector('.body.' + id).classList.toggle('down', !q.up);
    }
    drawSunDay();
    $('sunAz').textContent = `${T('Sun')} · ${T.dir(E.compass(P.az(sun.az)))} ${mark(sun.az)}`;
    $('moonAz').textContent = `${T('Moon')} · ${T.dir(E.compass(P.az(moon.az)))} ${mark(moon.az)}`;
    for (const [id, up, down] of [['moon', ev.moonrise, ev.moonset]]) {
      $(id + 'Times').textContent = [['Up', up], ['Down', down]].filter(x => x[1]).sort((a, b) => a[1] - b[1]).map(x => T(x[0]) + ' ' + hm(x[1])).join(', ') || T('No rise or set today');
    }
    const g = $('moonDisc').getContext('2d'); $('moonPhase').textContent = `${T(ph.name)}, ${T('{0}% lit', Math.round(ph.lit * 100))}`; g.clearRect(0, 0, 64, 64); Sky.moon(g, 32, 32, 30, moonLook());
    if (document.activeElement !== $('clock')) $('clock').value = E.timeStr(s.t, s.tz);
    $('dateText').textContent = App.date(s.t, { day: 'numeric', month: 'short' }); $('clockText').textContent = P.time(s.t, s.tz);
    renderWeather(); strip.draw(); drawRays(); drawSky();
    for (const w of App.watchers) w.time && w.time();
  }

  const WMO = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Light showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Heavy snow showers', 95: 'Thunderstorm', 96: 'Thunder and hail', 99: 'Thunder and hail' };
  const wxAt = t => (wx && wx.length && t >= wx[0].t - HOUR / 2 && t <= wx[wx.length - 1].t + HOUR / 2 ? wx.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a) : null);
  function renderWeather() {
    const w = wxAt(s.t), main = $('wxMain'), sub = $('wxSub');
    if (w) {
      const v = E.skyVerdict(w);
      main.textContent = T(v ? v.text : WMO[w.code] || 'Weather');
      sub.textContent = `${WMO[w.code] ? T(WMO[w.code]) + ' · ' : ''}${T('cloud {0}%', w.cloud)} · ${P.temp(w.temp)}${w.rain == null ? '' : ' · ' + T('rain {0}%', w.rain)}`;
    } else if (wxState === 'loading') { main.textContent = T('Loading weather…'); sub.textContent = ''; }
    else if (wxState === 'error') { main.textContent = T('Weather did not load'); sub.textContent = T('Tap to try again'); }
    else { main.textContent = T('No forecast for this date'); sub.textContent = T(s.t > Date.now() ? 'Forecasts reach about 16 days ahead' : 'This date has passed'); }
  }
  $('weather').onclick = () => { if (wxState === 'error') { wxState = 'loading'; renderWeather(); fetchPlaceData(); } else App.openPage('weather'); };

  // ---- Search and GPS ----
  $('search').onsubmit = async e => {
    e.preventDefault(); const q = $('q').value.trim(); if (!q) return; $('q').blur();
    const m = /^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/.exec(q);
    if (m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180) return go(+m[1], +m[2]);
    try {
      const list = await getJson('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=' + T.lang + '&q=' + encodeURIComponent(q));
      if (!list.length) return toast(T('No place found with that name.'));
      if (list.length === 1) return go(+list[0].lat, +list[0].lon, list[0].name || list[0].display_name.split(',')[0]);
      const ul = $('results'); ul.textContent = '';
      for (const r of list) { const li = document.createElement('li'), b = document.createElement('button'); b.textContent = r.display_name; b.onclick = () => go(+r.lat, +r.lon, r.name || r.display_name.split(',')[0]); li.append(b); ul.append(li); }
      ul.hidden = false;
    } catch (err) { toast(T('Search did not work. Check the internet connection.')); }
  };
  function go(lat, lon, name) { $('results').hidden = true; setPlace(lat, lon, 15); s.name = name || ''; save(); renderPlace(); findName(); }
  $('q').oninput = () => { $('results').hidden = true; };
  $('gps').onclick = () => {
    toast(T('Finding your location…'));
    navigator.geolocation.getCurrentPosition(p => { $('toast').hidden = true; go(p.coords.latitude, p.coords.longitude); },
      e => toast(T(e.code === 1 ? 'Location permission is off for this app.' : 'Your location was not found. Check that location is on.')), { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
  };

  // ---- Settings ----
  const openSettings = () => { $('origin').textContent = location.origin + '/*'; $('key').value = store.get('googleKey') || ''; App.drawSettings(); $('settings').returnValue = ''; $('settings').showModal(); $('settings').scrollTop = 0; };
  $('openSettings').onclick = openSettings; $('addKey').onclick = () => { openSettings(); $('keyTitle').scrollIntoView(); };
  // A setting changed: work everything out again.
  App.applyPrefs = () => { Look.apply(); document.documentElement.classList.toggle('red', P.red); askNorth(); refreshDay(); renderPlace(); findName(); layout(); for (const w of App.watchers) w.prefs && w.prefs(); };
  const askNorth = () => { if (window.appNative && P.north === 'magnetic') window.appNative.postMessage(JSON.stringify({ cmd: 'north', lat: s.lat, lon: s.lon, height: E.totalHeight(s) })); };
  App.north = d => { if (Math.abs(d - P.declination) < 0.05) return; P.declination = d; if (P.north === 'magnetic') { render(); App.ui.redraw(true); } };
  $('language').value = store.get('language') || '';
  $('language').onchange = () => { store.set('language', $('language').value || null); location.reload(); };
  $('settings').addEventListener('close', () => {
    if ($('settings').returnValue !== 'save') return;
    const key = $('key').value.trim(); if (key === (store.get('googleKey') || '')) return;
    store.set('googleKey', key || null);
    // Google's script can load only once per page, so a changed key needs a fresh page.
    location.reload();
  });

  // ---- Updates ----
  // window.appUpdater exists only in the build from GitHub. Google Play updates its own build.
  const updater = window.appUpdater;
  let asked = false; // The person pressed a button, so "nothing new" and errors are worth showing.
  if (updater) {
    $('appVersion').hidden = false;
    const bar = (text, button) => { $('updateText').textContent = text; $('updateGo').hidden = !button; $('update').hidden = false; };
    const tell = text => { $('versionText').textContent = text; };
    updater.onmessage = e => {
      const m = JSON.parse(e.data), now = T('You have version {0}.', m.current);
      if (m.state === 'none') { $('update').hidden = true; tell(asked ? now + ' ' + T('This is the newest version.') : now); }
      else if (m.state === 'available') {
        tell(now + ' ' + T('Version {0} is available', m.version) + '.');
        if (asked || store.get('skipUpdate') !== m.version) bar(T('Version {0} is available', m.version), true);
        $('updateLater').onclick = () => { store.set('skipUpdate', m.version); $('update').hidden = true; };
      }
      else if (m.state === 'progress') bar(T('Downloading the update… {0}%', m.percent), false);
      else if (m.state === 'confirm') bar(T('Android asks you to confirm the update'), true);
      else if (m.state === 'permission') bar(T('To update, allow this app to install apps'), true);
      else if (m.state === 'error') { tell(now + (asked ? ' ' + T(m.message) : '')); if (asked) bar(T(m.message), true); }
      if (m.state !== 'error') store.set('updateChecked', Date.now());
    };
    const check = () => updater.postMessage('check');
    $('updateCheck').onclick = () => { asked = true; tell(T('Checking…')); check(); };
    $('updateGo').onclick = () => { asked = true; updater.postMessage('install'); };
    check();
  }

  // Called by the Android back button. Returns true when the app used it.
  window.appBack = () => {
    if ($('settings').open) { $('settings').close('cancel'); return true; }
    if (!$('results').hidden) { $('results').hidden = true; return true; }
    for (const id of ['explain', 'find', 'panelPhone', 'saved', 'placeDialog', 'dateDialog', 'compass', 'pickDate', 'moment', 'toCalendar', 'offline']) if ($(id) && $(id).open) { $(id).close('cancel'); return true; }
    if (s.view === 'map' && App.mapBack()) return true;
    if (!$('skyCard').hidden) { $('skyClose').click(); return true; }
    if (paged(s.view) && App.pageBack()) return true;
    if (s.view === 'city') { setView('street'); return true; }
    if (paged(s.view) || s.view === 'live') { setView('map'); return true; }
    return false;
  };

  function resized() { App.turn.resize(); if (App.mapInfo) App.mapInfo(); strip.draw(); drawRays(); drawSky(); }
  new ResizeObserver(resized).observe(document.querySelector('main'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stop(); save(); } else { if (updater && Date.now() - (store.get('updateChecked') || 0) > DAY) updater.postMessage('check'); if (wx && Date.now() - wx.fetched > HOUR) fetchPlaceData(); } });

  // The other scripts add their parts first.
  App.start = () => {
    if (s.view === 'live') s.view = 'map'; // don't ask for the camera when the app opens
    refreshDay();
    if (s.view === 'sky') face(best());
    setView(s.view); document.documentElement.classList.toggle('red', P.red); askNorth(); fetchPlaceData(); renderPlace(); findName();
  };
})();
