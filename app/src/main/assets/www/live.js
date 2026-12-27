// The Live view: the camera picture with the sun, moon and their paths drawn at the right spot.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), { s, store } = App, RAD = Math.PI / 180, native = window.appNative;
  let stream = null, basis = null, accuracy = -1, declination = 0, cameras = [], lens = null, zoom = 1, aligning = false, starting = 0, asking = false, refused = false, state = '';
  let align = store.get('align') || { turn: 0, tilt: 0 }; // degrees, set by dragging the drawing onto the real thing

  const send = o => native && native.postMessage(JSON.stringify(o));
  if (native) native.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'camera') { cameras = m.list; pickLens(); }
    if (m.type === 'noApp') App.toast(T('No app on this phone can do this.'));
    if (m.type === 'none') { state = T('This phone has no compass sensor.'); hud(); if (follow) App.toast(state); }
    if (m.type === 'north') App.north(m.declination);
    if (m.type === 'sensor') { accuracy = m.accuracy; declination = m.declination; aim(m.matrix); }
  };

  // The matrix holds the screen's right, up and outward directions as east, magnetic north and up.
  function aim(m) {
    const d = (declination + align.turn) * RAD, c = Math.cos(d), n = Math.sin(d), turn = v => [v[0] * c + v[1] * n, v[1] * c - v[0] * n, v[2]];
    let right = turn([m[0], m[3], m[6]]), up = turn([m[1], m[4], m[7]]), fwd = turn([-m[2], -m[5], -m[8]]);
    const k = align.tilt * RAD, mix = (a, b, x, y) => a.map((q, i) => q * x + b[i] * y);
    [fwd, up] = [mix(fwd, up, Math.cos(k), Math.sin(k)), mix(up, fwd, Math.cos(k), -Math.sin(k))];
    const next = [right, up, fwd]; // smoothed a little, against jitter
    basis = basis ? next.map((v, i) => { const q = v.map((x, j) => 0.6 * basis[i][j] + 0.4 * x), l = Math.hypot(...q) || 1; return q.map(x => x / l); }) : next;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (s.view === 'live') { App.redrawSky(); hud(); } if ($('compass').open) dial(); if (follow) follow(heading()); });
  }
  let frame = 0;
  // The compass without the camera, for the 3D chart. App.sensors(null) stops it.
  let follow = null;
  App.pose = () => basis && { basis, heading: heading(), pitch: pitch() };
  App.sensors = f => { follow = f; if (s.view === 'live') return; if (!f) { basis = null; send({ cmd: 'stop' }); } else begin(); };
  const begin = () => send({ cmd: 'start', lat: s.lat, lon: s.lon, height: Engine.totalHeight(s), gyro: Prefs.gyro });
  const heading = () => (Math.atan2(basis[2][0], basis[2][1]) / RAD + 360) % 360, pitch = () => Math.asin(Math.max(-1, Math.min(1, basis[2][2]))) / RAD;
  // Compass direction of the top of the phone when it lies flat, for the dial.
  const pointing = () => { const v = Math.abs(basis[2][2]) > 0.7 ? basis[1] : basis[2]; return (Math.atan2(v[0], v[1]) / RAD + 360) % 360; };

  // Horizontal field of view of the picture as shown: the lens, the video's crop of the sensor, and the crop to fit the screen.
  function fov() {
    const v = $('cam'), w = v.clientWidth || 1, h = v.clientHeight || 1, vw = v.videoWidth || 1080, vh = v.videoHeight || 1920, long = Math.max(vw, vh), short = Math.min(vw, vh);
    let f = long / 2 / Math.tan(33 * RAD); // a usual phone camera, when the phone doesn't tell
    if (lens) f = long / short >= lens.width / lens.height ? lens.focal / lens.width * long : lens.focal / lens.height * short;
    return 2 * Math.atan(w / 2 / (f * Math.max(w / vw, h / vh) * zoom)) / RAD;
  }
  App.liveCam = () => (basis ? { basis, heading: heading(), pitch: pitch(), hfov: fov() } : { heading: 180, pitch: 10, hfov: 60 });
  App.liveDrag = (dx, dy) => {
    if (!aligning) return; const k = fov() / $('cam').clientWidth;
    align.turn -= dx * k; align.tilt += dy * k; align.turn = ((align.turn + 540) % 360) - 180; store.set('align', align);
  };

  const LEVELS = ['Poor, calibrate it', 'Low, calibrate it', 'Medium', 'High'];
  const sign = x => (x < 0 ? '−' : '+') + T.dec(x, 1);
  function hud() {
    const E = Engine, a = basis && Prefs.az(heading()), magnetic = Prefs.north === 'magnetic';
    $('hudAim').textContent = basis ? `${T.dec(a, 1)}° ${T.dir(E.compass(a))}, ${sign(pitch())}°` : T('Live view');
    $('hudNote').textContent = aligning ? T('Drag the sun or moon onto the real one, then tap Align again.') : state || (basis ? T(magnetic ? 'Magnetic north ({0}° from true). Compass: {1}' : 'True north (magnetic {0}°). Compass: {1}', sign(declination), T(LEVELS[accuracy] || 'unknown')) + (align.turn || align.tilt ? T(', aligned by you') : '') : T('Waiting for the compass…'));
    $('hud').classList.toggle('warn', !aligning && (!!state || (accuracy >= 0 && accuracy < 2)));
  }

  function pickLens() {
    const track = stream && stream.getVideoTracks()[0], id = track && (/camera2? ?(\d+)/.exec(track.label) || [])[1];
    lens = cameras.find(c => c.id === id) || cameras[0] || null; App.redrawSky();
  }
  const REFUSED = T('Camera permission is off for this app. Turn it on in Android settings.');
  async function start() {
    const mine = ++starting; state = ''; hud(); begin();
    if (!native) state = T('The compass works only in the Android app.');
    if (refused) state = REFUSED;
    else try {
      asking = true;
      const got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (mine !== starting || s.view !== 'live') { got.getTracks().forEach(t => t.stop()); return; }
      stream = got; $('cam').srcObject = got; await $('cam').play(); pickLens();
    } catch (e) { refused = e.name === 'NotAllowedError'; if (mine === starting) state = refused ? REFUSED : T('The camera did not start.'); }
    asking = false;
    hud(); App.redrawSky();
  }
  function stop() { starting++; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('cam').srcObject = null; basis = null; aligning = false; $('align').classList.remove('primary'); send({ cmd: 'stop' }); }

  // The time keeps running, until the slider is used.
  let clock = 0; setInterval(() => { if (s.view === 'live' && s.t === clock) App.setTime(clock = Date.now()); }, 5000);

  let was = '', wasFull = false;
  App.watchers.push({ view: v => {
    $('cam').hidden = v !== 'live';
    if (v === 'live' && was !== 'live') { App.toast(T('The live view uses the place of your pin. Tap the location button if you have moved.')); if (Prefs.liveNow) App.setTime(clock = Date.now()); refused = false; start(); }
    if (v !== 'live' && was === 'live') stop();
    const full = v === 'live' && Prefs.fullscreen; if (full !== wasFull) { wasFull = full; send({ cmd: 'full', on: full }); }
    was = v;
  }, prefs: () => { if (s.view !== 'live') return; const full = Prefs.fullscreen; if (full !== wasFull) { wasFull = full; send({ cmd: 'full', on: full }); } begin(); hud(); } });
  document.addEventListener('visibilitychange', () => { if (s.view !== 'live' || asking) return; // Android's own question hides the page for a moment
    if (document.hidden) stop(); else start(); });
  $('cam').addEventListener('resize', () => App.redrawSky());

  $('zoom').onclick = () => { zoom = zoom >= 4 ? 1 : zoom * 2; $('zoom').textContent = zoom + '×'; $('cam').style.transform = `scale(${zoom})`; App.redrawSky(); };
  $('align').onclick = () => { aligning = !aligning; $('align').classList.toggle('primary', aligning); hud(); };
  $('resetAlign').onclick = () => { align = { turn: 0, tilt: 0 }; store.set('align', align); App.toast(T('Alignment removed.')); hud(); };
  $('calibrate').onclick = () => { $('compass').showModal(); if (basis) dial(); };

  function dial() {
    $('accuracy').className = 'a' + accuracy; $('accuracy').lastElementChild.textContent = T('Accuracy: {0}', T(LEVELS[accuracy] || 'unknown'));
    const c = $('dial'), r = window.devicePixelRatio || 1, n = c.clientWidth; if (!n) return; c.width = c.height = n * r;
    const g = c.getContext('2d'), R = n / 2 - 4, a = pointing(); g.setTransform(r, 0, 0, r, n * r / 2, n * r / 2); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffb52e'; g.beginPath(); g.moveTo(-8, -R); g.lineTo(8, -R); g.lineTo(0, -R + 13); g.fill();
    g.fillStyle = '#eef2f8'; g.font = '600 24px system-ui,Roboto,sans-serif'; g.fillText(a.toFixed(0) + '°', 0, 0);
    g.rotate(-a * RAD); g.strokeStyle = '#a4b0c2';
    for (let i = 0; i < 360; i += 10) { const main = i % 90 === 0; g.lineWidth = main ? 3 : 1; g.beginPath(); g.moveTo(0, -R + 16); g.lineTo(0, -R + (main ? 28 : 23)); g.stroke(); if (i % 30 === 0) { g.fillStyle = i ? '#eef2f8' : '#ff6b5e'; g.font = (main ? '600 17px' : '12px') + ' system-ui,Roboto,sans-serif'; g.fillText(main ? T.dir('NESW'[i / 90]) : i, 0, -R + 42); } g.rotate(10 * RAD); }
  }

  // The picture with the drawing on it, handed to Android's share menu.
  $('share').onclick = () => {
    const v = $('cam'), sky = $('sky'), c = document.createElement('canvas'), g = c.getContext('2d'), w = c.width = sky.width, h = c.height = sky.height;
    if (v.videoWidth) { const k = Math.max(w / v.videoWidth, h / v.videoHeight) * zoom, a = v.videoWidth * k, b = v.videoHeight * k; g.drawImage(v, (w - a) / 2, (h - b) / 2, a, b); } else g.fillRect(0, 0, w, h);
    g.drawImage(sky, 0, 0); g.font = `${Math.round(w / 28)}px system-ui,Roboto,sans-serif`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.strokeStyle = '#000a'; g.lineWidth = w / 200;
    const text = App.date(s.t, { day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + App.hm(s.t); g.strokeText(text, w / 2, h - w / 28); g.fillText(text, w / 2, h - w / 28);
    if (!native) return App.toast(T('Sharing works only in the Android app.'));
    send({ cmd: 'share', jpeg: c.toDataURL('image/jpeg', 0.9).split(',')[1] });
  };

  App.start();
})();
