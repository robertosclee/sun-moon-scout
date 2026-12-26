(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine;
  const DAY = 86400000, HOUR = 3600000, MIN = 60000;
  const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };

  const saved = store.get('state') || {};
  const s = {
    lat: saved.lat ?? 52.3731, lon: saved.lon ?? 4.8926, ground: saved.ground ?? 0, above: saved.above ?? 2, seaView: !!saved.seaView,
    t: Date.now(), view: saved.view || 'map', zoom: saved.zoom || 14, tz: 'UTC'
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
  const save = () => store.set('state', { lat: s.lat, lon: s.lon, ground: s.ground, above: s.above, seaView: s.seaView, view: s.view, zoom: s.zoom });
  const deg = x => (x < 0 ? '−' : '') + Math.abs(x).toFixed(1) + '°';
  const hm = t => (t ? E.timeStr(t, s.tz) : 'none');

  // ---- Map ----
  const map = L.map('map', { zoomControl: false, center: [s.lat, s.lon], zoom: s.zoom, worldCopyJump: true });
  map.attributionControl.setPrefix(false);
  const layers = {
    map: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, maxNativeZoom: 19, attribution: '© OpenStreetMap contributors' }),
    sat: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 18, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' })
  };
  const pin = L.marker([s.lat, s.lon], { draggable: true, icon: L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }) }).addTo(map);
  const rays = L.layerGroup().addTo(map);
  map.on('click', e => { setPlace(e.latlng.lat, e.latlng.lng); map.panTo([s.lat, s.lon]); });
  map.on('zoomend moveend', () => { s.zoom = map.getZoom(); save(); drawRays(); });
  pin.on('dragend', () => { const p = pin.getLatLng(); setPlace(p.lat, p.lng); map.panTo([s.lat, s.lon]); });

  // The map is conformal, so a compass bearing is a straight line at that angle on screen.
  function drawRays() {
    rays.clearLayers();
    if (s.view !== 'map' && s.view !== 'sat') return;
    const size = map.getSize(), R = Math.min(size.x, size.y) * 0.42, o = map.latLngToContainerPoint([s.lat, s.lon]);
    if (!R) return;
    const at = (az, r) => map.containerPointToLatLng([o.x + r * Math.sin(az * Math.PI / 180), o.y - r * Math.cos(az * Math.PI / 180)]);
    const add = l => l.addTo(rays);
    add(L.circle([s.lat, s.lon], { radius: 0 }));
    add(L.polygon(Array.from({ length: 72 }, (_, i) => at(i * 5, R)), { color: '#fff', weight: 1, opacity: 0.7, fill: false, interactive: false }));
    for (const [body, path, color] of [['Moon', moonPath, '#5b86f5'], ['Sun', sunPath, '#ff9500']]) {
      let seg = [];
      const flush = () => { if (seg.length > 1) { add(L.polyline(seg, { smoothFactor: 0, color: '#000', weight: 5, opacity: 0.25, interactive: false })); add(L.polyline(seg, { smoothFactor: 0, color, weight: 3, opacity: 0.9, interactive: false })); } seg = []; };
      for (const p of path) p.alt >= 0 ? seg.push(at(p.az, R * Math.cos(p.alt * Math.PI / 180))) : flush();
      flush();
      const q = E.position(body, new Date(s.t), s);
      add(L.polyline([[s.lat, s.lon], at(q.az, R)], { color, weight: 4, opacity: q.up ? 1 : 0.6, dashArray: q.up ? null : '4 9', interactive: false }));
      add(L.circleMarker(at(q.az, R * Math.cos(Math.max(0, q.alt) * Math.PI / 180)), { radius: 10, color: '#fff', weight: 2, fillColor: body === 'Sun' ? Sky.SUN : Sky.MOON, fillOpacity: q.up ? 1 : 0.35, interactive: false }));
    }
  }

  // ---- Sky view and Street View ----
  function drawSky() {
    const inPano = s.view === 'street' && gReady;
    if (s.view !== 'sky' && s.view !== 'street') return;
    const c = inPano ? panoCam() : cam, d = {
      sun: E.position('Sun', new Date(s.t), s), moon: E.position('Moon', new Date(s.t), s), sunPath, moonPath,
      phase: { angle: moonLook() }, dip: E.horizonDip(s),
      hour: t => { const o = E.parts(new Date(t), s.tz); return o.minute === 0 && o.hour % 2 === 0 ? o.hour + 'h' : null; }
    };
    Sky.draw($('sky'), c, d, !inPano);
  }
  // South of the equator the moon looks mirrored.
  const moonLook = () => { const a = E.moonPhase(new Date(s.t)).angle; return s.lat < 0 ? 360 - a : a; };

  const pointers = new Map(); let pinch = 0;
  const sky = $('sky');
  sky.addEventListener('pointerdown', e => { sky.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
  sky.addEventListener('pointermove', e => {
    const last = pointers.get(e.pointerId); if (!last) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 1) {
      const k = cam.hfov / sky.clientWidth;
      cam.heading = (cam.heading - (e.clientX - last[0]) * k + 360) % 360;
      cam.pitch = Math.max(-30, Math.min(88, cam.pitch + (e.clientY - last[1]) * k));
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
  function face(body) {
    const q = E.position(body, new Date(s.t), s), pitch = Math.max(-20, Math.min(85, q.alt));
    if (s.view === 'street' && gReady) pano.setPov({ heading: q.az, pitch }); else { cam.heading = q.az; cam.pitch = pitch - (s.view === 'street' ? 25 : 0); } // keeps it clear of the help box
    drawSky();
  }
  document.querySelectorAll('[data-face]').forEach(b => b.addEventListener('click', () => face(b.dataset.face)));

  // Google Street View. One panorama object is reused, because each new one counts as a billed load.
  let gState = 'none', gReady = false, pano = null, svc = null, panoAt = '', gError = '';
  const placeKey = () => s.lat.toFixed(5) + ',' + s.lon.toFixed(5);
  const panoCam = () => { const p = pano.getPov(), el = $('street'); return { heading: p.heading, pitch: p.pitch, hfov: E.streetViewFov(pano.getZoom(), el.clientWidth, el.clientHeight) }; };

  window.gm_authFailure = () => { gState = 'failed'; gReady = false; gError = 'Google refused the key. Check that the Maps JavaScript API and billing are on, and that the website restriction matches.'; layout(); };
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
    el.onerror = () => { gState = 'none'; gError = 'Could not reach Google. Check the internet connection.'; layout(); };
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
      gError = err && err.code === 'ZERO_RESULTS' ? 'No Street View within 150 m of this point. Move the pin closer to a road. This is the open sky instead.' : 'Street View did not load. This is the open sky instead.';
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
    const isMap = s.view === 'map' || s.view === 'sat', street = s.view === 'street', inPano = street && gReady;
    document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-selected', b.dataset.view === s.view));
    $('map').hidden = !isMap; $('street').hidden = !street || !gReady; $('sky').hidden = isMap; $('face').hidden = isMap || (street && !inPano);
    $('sky').classList.toggle('overlay', inPano);
    const hasKey = !!store.get('googleKey');
    $('streetHelp').hidden = !street || inPano || (hasKey && gState === 'loading');
    $('streetMsg').textContent = gError || (hasKey ? 'Loading Street View…' : 'Street View inside the app needs your own Google Maps key. You can open it in Google Maps now, turned to the right direction.');
    $('addKey').textContent = hasKey ? 'Change key' : 'Add Google key';
    if (isMap) {
      const other = s.view === 'map' ? 'sat' : 'map';
      map.removeLayer(layers[other]); layers[s.view].addTo(map); map.invalidateSize(); drawRays();
    }
    drawSky();
  }
  function setView(v) {
    s.view = v; save();
    if (v === 'street') { loadGoogle(); if (!gReady) face(best()); layout(); showPano(); } else layout();
  }
  document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => { if (b.dataset.view === 'sky' && s.view !== 'sky') { s.view = 'sky'; face(best()); } setView(b.dataset.view); }));

  // ---- Place ----
  function setPlace(lat, lon, zoom) {
    s.lat = Math.max(-85, Math.min(85, lat)); s.lon = ((lon + 180) % 360 + 360) % 360 - 180;
    pin.setLatLng([s.lat, s.lon]);
    if (zoom) map.setView([s.lat, s.lon], zoom);
    wx = null; wxState = 'loading';
    save(); refreshDay(); showPano(); fetchPlaceData();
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
        if (Number.isFinite(j.elevation)) { s.ground = Math.round(j.elevation); save(); }
        refreshDay();
      } catch (e) {
        if (token !== placeToken) return;
        wxState = 'error'; renderWeather();
        toast('Weather and ground height did not load. Check the ground height under Details.');
      }
    }, 400);
  }

  // ---- Day and time ----
  function refreshDay() {
    s.tz = E.timeZone(s.lat, s.lon);
    const o = E.parts(new Date(s.t), s.tz);
    day = E.dayRange(o.year, o.month, o.day, s.tz);
    sunPath = E.path('Sun', day[0], day[1], s); moonPath = E.path('Moon', day[0], day[1], s);
    ev = E.events(day[0], day[1], s);
    $('slider').max = Math.round((day[1] - day[0]) / MIN) - 1;
    renderDetails(); render();
  }
  function setTime(t) {
    s.t = Math.max(Date.UTC(1900, 0, 2), Math.min(Date.UTC(2100, 11, 30), t));
    if (s.t < day[0] || s.t >= day[1]) refreshDay(); else render();
  }
  // Same clock time on another date.
  function setDate(y, m, d) { const o = E.parts(new Date(s.t), s.tz); setTime(E.localToUtc(y, m, d, o.hour, o.minute, s.tz)); }
  function shiftDay(n) { const o = E.parts(new Date(s.t), s.tz), d = new Date(Date.UTC(o.year, o.month - 1, o.day + n)); setDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
  $('prev').onclick = () => shiftDay(-1); $('next').onclick = () => shiftDay(1);
  $('date').onchange = e => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(e.target.value); if (m && +m[1] >= 1900 && +m[1] <= 2100) setDate(+m[1], +m[2], +m[3]); else render(); };
  $('clock').onchange = e => { const m = /^(\d\d):(\d\d)/.exec(e.target.value), o = E.parts(new Date(s.t), s.tz); if (m) setTime(E.localToUtc(o.year, o.month, o.day, +m[1], +m[2], s.tz)); else render(); };
  $('now').onclick = () => { stop(); setTime(Date.now()); };
  $('slider').oninput = e => { stop(); setTime(day[0] + e.target.value * MIN); };
  function stop() { clearInterval(playing); playing = null; $('play').textContent = '▶'; $('play').setAttribute('aria-label', 'Play the day'); }
  $('play').onclick = () => {
    if (playing) return stop();
    $('play').textContent = '❚❚'; $('play').setAttribute('aria-label', 'Pause');
    playing = setInterval(() => setTime(s.t + 4 * MIN), 60);
  };

  // ---- Rendering ----
  function render() {
    const now = new Date(s.t), sun = E.position('Sun', now, s), moon = E.position('Moon', now, s), ph = E.moonPhase(now);
    for (const [id, q] of [['sun', sun], ['moon', moon]]) {
      $(id + 'Alt').textContent = deg(q.alt) + (q.up ? ' high' : ' (down)');
      document.querySelector('.' + id).classList.toggle('down', !q.up);
    }
    $('sunAz').textContent = `Sun · ${E.compass(sun.az)} ${Math.round(sun.az) % 360}°`;
    $('moonAz').textContent = `Moon · ${E.compass(moon.az)} ${Math.round(moon.az) % 360}°`;
    const g = $('moonDisc').getContext('2d'); $('moonPhase').textContent = `${ph.name}, ${Math.round(ph.lit * 100)}% lit`; g.clearRect(0, 0, 64, 64); Sky.moon(g, 32, 32, 30, moonLook());
    if (document.activeElement !== $('date')) $('date').value = E.dateStr(s.t, s.tz);
    if (document.activeElement !== $('clock')) $('clock').value = E.timeStr(s.t, s.tz);
    $('slider').value = Math.floor((s.t - day[0]) / MIN);
    $('slider').setAttribute('aria-valuetext', E.timeStr(s.t, s.tz));
    renderWeather(); drawCurve(); drawRays(); drawSky();
  }

  // Height of sun and moon over the day. It doubles as the time slider.
  function drawCurve() {
    const c = $('curve'), r = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; if (!w) return;
    if (c.width !== Math.round(w * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
    const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0);
    const X = t => (t - day[0]) / (day[1] - day[0]) * w, Y = a => h * 0.68 - Math.sin(a * Math.PI / 180) * h * 0.6;
    g.fillStyle = '#0c1220'; g.fillRect(0, 0, w, h);
    for (const p of sunPath) { g.fillStyle = p.alt > 0 ? '#2c5787' : p.alt > -6 ? '#33406b' : p.alt > -18 ? '#1a2442' : '#0c1220'; g.fillRect(X(p.t), 0, w / (sunPath.length - 1) + 1, h); }
    g.strokeStyle = '#ffffff60'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, Y(0)); g.lineTo(w, Y(0)); g.stroke();
    g.save(); g.beginPath(); g.rect(0, 0, w, h - 15); g.clip();
    for (const [p, col] of [[moonPath, Sky.MOON], [sunPath, Sky.SUN]]) { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(X(q.t), Y(q.alt)) : g.moveTo(X(q.t), Y(q.alt))); g.stroke(); }
    g.restore();
    g.font = '11px system-ui,Roboto,sans-serif'; g.fillStyle = '#cfd8e6'; g.textBaseline = 'bottom'; g.textAlign = 'center';
    for (const p of sunPath) { const o = E.parts(new Date(p.t), s.tz); if (o.minute === 0 && o.hour % 6 === 0 && o.hour) g.fillText(o.hour + ':00', X(p.t), h - 2); }
    const x = Math.max(1.5, Math.min(w - 1.5, X(s.t)));
    g.fillStyle = '#fff'; g.fillRect(x - 1.5, 0, 3, h); g.beginPath(); g.arc(x, Y(0), 7, 0, 7); g.fill();
  }

  const WMO = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Light showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Heavy snow showers', 95: 'Thunderstorm', 96: 'Thunder and hail', 99: 'Thunder and hail' };
  const wxAt = t => (wx && wx.length && t >= wx[0].t - HOUR / 2 && t <= wx[wx.length - 1].t + HOUR / 2 ? wx.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a) : null);
  let shownHour = null;
  function renderWeather() {
    const w = wxAt(s.t), main = $('wxMain'), sub = $('wxSub');
    if (w) {
      const v = E.skyVerdict(w);
      main.textContent = v ? v.text : WMO[w.code] || 'Weather';
      sub.textContent = `${WMO[w.code] || ''} · cloud ${w.cloud}% · ${Math.round(w.temp)} °C${w.rain == null ? '' : ` · rain ${w.rain}%`}`;
    } else if (wxState === 'loading') { main.textContent = 'Loading weather…'; sub.textContent = ''; }
    else if (wxState === 'error') { main.textContent = 'Weather did not load'; sub.textContent = 'Tap to try again'; }
    else { main.textContent = 'No forecast for this date'; sub.textContent = s.t > Date.now() ? 'Forecasts reach about 16 days ahead' : 'This date has passed'; }
    const key = w ? w.t + '|' + wx.fetched + s.tz : wxState;
    if (key === shownHour) return; shownHour = key;
    const box = $('hours'); box.textContent = '';
    if (!w) { const p = document.createElement('p'); p.textContent = main.textContent + '.'; box.append(p); return; }
    const i = wx.indexOf(w);
    wx.slice(Math.max(0, i - 3), i + 6).forEach(x => {
      const d = document.createElement('div'); if (x === w) d.className = 'sel';
      const line = (tag, txt) => { const el = document.createElement(tag); el.textContent = txt; d.append(el); };
      line('b', E.timeStr(x.t, s.tz));
      for (const txt of [`${Math.round(x.temp)} °C`, `Low ${x.low ?? '?'}%`, `Mid ${x.mid ?? '?'}%`, `High ${x.high ?? '?'}%`, x.vis == null ? '' : `See ${x.vis >= 10000 ? Math.round(x.vis / 1000) : (x.vis / 1000).toFixed(1)} km`, `${Math.round(x.wind)} km/h`]) if (txt) { const el = document.createElement('span'); el.textContent = txt; el.style.display = 'block'; d.append(el); }
      box.append(d);
    });
  }
  $('weather').onclick = () => { if (wxState === 'error') { wxState = 'loading'; renderWeather(); fetchPlaceData(); } else toggleDetails(true); };

  function renderDetails() {
    if (document.activeElement !== $('ground')) $('ground').value = s.ground;
    if (document.activeElement !== $('above')) $('above').value = s.above;
    $('seaView').checked = s.seaView;
    const dip = E.horizonDip(s);
    $('heightNote').textContent = `You are ${Math.round(E.totalHeight(s))} m above sea level. ` + (dip > 0.05 ? `The horizon sits ${dip.toFixed(1)}° below level, so rise is earlier and set is later.` : 'The horizon is level.');
    $('tzName').textContent = 'times in ' + s.tz.replace(/_/g, ' ');
    const rows = [['Dawn', ev.dawn, 'Moonrise', ev.moonrise], ['Sunrise', ev.sunrise, 'Moon highest', ev.moonTop], ['Morning gold ends', ev.goldenEnd, 'Moonset', ev.moonset], ['Sun highest', ev.noon, 'Evening gold', ev.goldenStart], ['Sunset', ev.sunset, 'Dusk', ev.dusk], ['Fully dark', ev.dark, 'Now', Date.now()]];
    const tb = $('events'); tb.textContent = '';
    for (const r of rows) {
      const tr = tb.insertRow();
      for (let i = 0; i < 4; i += 2) {
        const b = document.createElement('button'), a = document.createElement('span'), c = document.createElement('b');
        a.textContent = r[i]; c.textContent = r[i] === 'Now' ? 'go' : hm(r[i + 1]); b.append(a, c); b.disabled = !r[i + 1];
        b.onclick = () => { stop(); setTime(r[i] === 'Now' ? Date.now() : r[i + 1]); }; tr.insertCell().append(b);
      }
    }
  }
  function toggleDetails(open) {
    $('details').hidden = !open; $('more').setAttribute('aria-expanded', open); $('more').textContent = open ? 'Hide details' : 'Details, height and weather';
    resized();
  }
  $('more').onclick = () => toggleDetails($('details').hidden);
  const number = (id, lo, hi) => { const v = parseFloat($(id).value); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null; };
  for (const [id, lo, hi] of [['ground', -450, 9000], ['above', 0, 50000]]) $(id).onchange = () => { const v = number(id, lo, hi); if (v != null) s[id] = v; $(id).value = s[id]; save(); refreshDay(); };
  $('seaView').onchange = e => { s.seaView = e.target.checked; save(); refreshDay(); };

  // ---- Search and GPS ----
  $('search').onsubmit = async e => {
    e.preventDefault(); const q = $('q').value.trim(); if (!q) return; $('q').blur();
    const m = /^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/.exec(q);
    if (m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180) return go(+m[1], +m[2]);
    try {
      const list = await getJson('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=' + encodeURIComponent(q));
      if (!list.length) return toast('No place found with that name.');
      if (list.length === 1) return go(+list[0].lat, +list[0].lon);
      const ul = $('results'); ul.textContent = '';
      for (const r of list) { const li = document.createElement('li'), b = document.createElement('button'); b.textContent = r.display_name; b.onclick = () => go(+r.lat, +r.lon); li.append(b); ul.append(li); }
      ul.hidden = false;
    } catch (err) { toast('Search did not work. Check the internet connection.'); }
  };
  function go(lat, lon) { $('results').hidden = true; setPlace(lat, lon, 15); }
  $('q').oninput = () => { $('results').hidden = true; };
  $('gps').onclick = () => {
    toast('Finding your location…');
    navigator.geolocation.getCurrentPosition(p => { $('toast').hidden = true; go(p.coords.latitude, p.coords.longitude); },
      e => toast(e.code === 1 ? 'Location permission is off for this app.' : 'Your location was not found. Check that location is on.'), { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
  };

  // ---- Settings ----
  const openSettings = () => { $('origin').textContent = location.origin + '/*'; $('key').value = store.get('googleKey') || ''; $('settings').showModal(); };
  $('openSettings').onclick = openSettings; $('addKey').onclick = openSettings;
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
      const m = JSON.parse(e.data), now = `You have version ${m.current}.`;
      if (m.state === 'none') { $('update').hidden = true; tell(asked ? now + ' This is the newest version.' : now); }
      else if (m.state === 'available') {
        tell(`${now} Version ${m.version} is available.`);
        if (asked || store.get('skipUpdate') !== m.version) bar(`Version ${m.version} is available`, true);
        $('updateLater').onclick = () => { store.set('skipUpdate', m.version); $('update').hidden = true; };
      }
      else if (m.state === 'progress') bar(`Downloading the update… ${m.percent}%`, false);
      else if (m.state === 'confirm') bar('Android asks you to confirm the update', true);
      else if (m.state === 'permission') bar('To update, allow this app to install apps', true);
      else if (m.state === 'error') { tell(now + (asked ? ' ' + m.message : '')); if (asked) bar(m.message, true); }
      if (m.state !== 'error') store.set('updateChecked', Date.now());
    };
    const check = () => updater.postMessage('check');
    $('updateCheck').onclick = () => { asked = true; tell('Checking…'); check(); };
    $('updateGo').onclick = () => { asked = true; updater.postMessage('install'); };
    check();
  }

  // Called by the Android back button. Returns true when the app used it.
  window.appBack = () => {
    if ($('settings').open) { $('settings').close('cancel'); return true; }
    if (!$('results').hidden) { $('results').hidden = true; return true; }
    if (!$('details').hidden) { toggleDetails(false); return true; }
    return false;
  };

  function resized() { map.invalidateSize(); drawCurve(); drawRays(); drawSky(); }
  new ResizeObserver(resized).observe(document.querySelector('main'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else { if (updater && Date.now() - (store.get('updateChecked') || 0) > DAY) updater.postMessage('check'); if (wx && Date.now() - wx.fetched > HOUR) fetchPlaceData(); } });

  refreshDay();
  if (s.view === 'sky') face(best());
  setView(s.view); fetchPlaceData();
})();
