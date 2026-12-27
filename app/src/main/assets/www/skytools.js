// Stars and planets in Sky and Live: when they show, finding one, what it is, and looking around with the phone.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine, P = Prefs, H = Heavens, { s } = App, { h, button, dir, num } = App.ui, MIN = 60000;
  const views = v => v === 'sky' || v === 'live', height = body => E.position(body, new Date(s.t), s).alt;
  const isDark = () => H.limit(height('Sun')) > -9, shown = () => P.stars === 'always' || (P.stars === 'dark' && isDark());

  // ---- What app.js draws ----
  let planets = null, planetKey = '';
  function wanderers() { const k = [s.t, s.lat, s.lon].join(); if (k !== planetKey) { planetKey = k; planets = H.planets(s.t, s); } return planets; }
  App.heaven = () => {
    if (!shown()) return null;
    const limit = P.stars === 'always' ? 5 : H.limit(height('Sun')), sky = H.fixed(s.t, s);
    return { limit, figures: P.figures, stars: sky.stars, lines: sky.lines, names: sky.figures, planets: wanderers().filter(p => P.stars === 'always' || p.mag <= Math.max(limit, -3) || limit === 5) };
  };
  $('starsOn').onclick = () => {
    const on = shown(), dark = isDark(); P.set('stars', on ? (dark ? 'off' : 'dark') : dark ? 'dark' : 'always'); App.applyPrefs();
    App.toast(T(on ? (dark ? 'Stars and planets are off.' : 'Stars and planets show when it is dark.') : dark ? 'Stars and planets are on.' : 'Stars and planets now show by day too. You can only see them for real when it is dark.'));
  };

  // ---- Looking around with the phone, without the camera ----
  let following = false;
  App.skyPose = () => { const q = following && App.pose && App.pose(); return q ? { ...q, hfov: App.cam.hfov } : null; };
  App.skyFollow = on => {
    if (on === following) return;
    const q = App.skyPose(); if (q && !on) { App.cam.heading = q.heading; App.cam.pitch = Math.max(-30, Math.min(88, q.pitch)); }
    following = on; $('skyPhone').classList.toggle('on', on); App.sensors(on ? () => { if (s.view === 'sky') App.redrawSky(); } : null); App.redrawSky();
  };
  $('skyPhone').onclick = () => {
    if (following) return App.skyFollow(false);
    if (!window.appNative) return App.toast(T('The compass works only in the Android app.'));
    App.skyFollow(true); App.toast(T('Point your phone at the sky. Drag to stop.'));
  };

  // ---- What something is ----
  let target = null;
  const title = x => (x.id ? x[T.lang] || x.en : T(x.name));
  // Where the chosen thing is at the time on the screen.
  function spot(x) {
    if (x.id || x.v) { const sky = H.fixed(s.t, s); return x.id ? sky.figures.find(q => q.id === x.id) : sky.stars.find(q => q.name === x.name); }
    if (x.name === 'Sun' || x.name === 'Moon') { const q = E.position(x.name, new Date(s.t), s); return { name: x.name, az: q.az, alt: q.alt, km: q.km }; }
    return wanderers().find(q => q.name === x.name);
  }
  App.target = () => { if (!target || !views(s.view)) return null; const q = spot(target); return { az: q.az, alt: q.alt, label: title(q) }; };
  const clock = t => (E.dateStr(t, s.tz) === E.dateStr(s.t, s.tz) ? App.hm(t) : App.date(t, { weekday: 'short' }) + ' ' + App.hm(t));
  // One line about rising and setting, worked out once per hour of the chosen time.
  let times = {}, timesKey = '';
  function coming(x) {
    const k = [Math.floor(s.t / 3600000), s.lat, s.lon, s.ground, s.above].join(); if (k !== timesKey) { timesKey = k; times = {}; }
    const id = x.id || x.name, n = times[id] || (times[id] = H.next(x, s.t, s)), up = x.alt > -E.horizonDip(s);
    if (up) return n.set ? T('Down at {0}', clock(n.set)) : T('Does not set'); return n.rise ? T('Up at {0}', clock(n.rise)) : T('Does not come up here');
  }
  function card() {
    if (!target || !views(s.view)) { $('skyCard').hidden = true; return; }
    const q = spot(target), parts = [q.alt > -E.horizonDip(s) ? T('{0}, {1} high', dir(q.az), num(q.alt, P.dp()) + '°') : T('Below the horizon, {0}', dir(q.az)), coming(q)];
    const home = q.figure && H.fixed(s.t, s).figures.find(f => f.id === q.figure); if (home) parts.push(T('In {0}', title(home)));
    if (q.mag != null) parts.push(T('Brightness {0} (lower is brighter)', num(q.mag, 1)) + (q.mag > 5 ? ', ' + T('needs binoculars or a telescope') : ''));
    if (q.km && q.name !== 'Moon' && q.name !== 'Sun') parts.push(T('{0} million km away', Math.round((P.units === 'imperial' ? q.km / 1.609344 : q.km) / 1e6).toLocaleString(T.locale)).replace('km', P.units === 'imperial' ? 'mi' : 'km')); else if (q.km) parts.push(P.far(q.name, q.km));
    $('skyName').textContent = title(q); $('skyText').textContent = parts.join('. ') + '.'; $('skyCard').hidden = false;
  }
  function choose(x) { target = x; card(); App.redrawSky(); }
  $('skyClose').onclick = () => choose(null);

  // A tap: the nearest thing with a name.
  let down = null;
  $('sky').addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; });
  $('sky').addEventListener('pointerup', e => {
    if (!down || down.id !== e.pointerId || !views(s.view) || performance.now() - down.t > 500 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
    const r = $('sky').getBoundingClientRect(), far = q => Math.hypot(q.x - e.clientX + r.left, q.y - e.clientY + r.top), near = Sky.hits.filter(q => far(q) < 30).sort((a, b) => far(a) - far(b))[0]; if (near) choose(near.it);
  });

  // ---- Find ----
  $('skyFind').onclick = () => {
    const sky = H.fixed(s.t, s), low = -E.horizonDip(s), box = $('findList'), line = x => { const up = x.alt > low, b = button(up ? '' : 'low', () => { $('find').close(); if (s.view === 'sky' && !following) App.face(x); choose(x); }, h('b', '', document.createTextNode(title(x))), h('small', '', document.createTextNode(up ? T('{0}, {1} high', dir(x.az), Math.round(x.alt) + '°') : coming(x)))); return b; };
    const highest = list => list.sort((a, b) => b.alt - a.alt);
    box.textContent = ''; $('findNote').textContent = T('At {0}. Grey means below the horizon.', App.hm(s.t));
    box.append(h('h2', '', 'Sun and moon'), ...['Sun', 'Moon'].map(name => line(spot({ name }))), h('h2', '', 'Planets'), ...[...wanderers()].sort((a, b) => (b.alt > low) - (a.alt > low)).map(line),
      h('h2', '', 'Bright stars'), ...highest(sky.stars.filter(x => x.name && (x.mag < 1.4 || x.name === 'Polaris') && x.alt > 5)).map(line), h('h2', '', 'Constellations'), ...highest(sky.figures.filter((x, i, all) => x.rank < 3 && x.alt > 10 && all.findIndex(q => q.id === x.id) === i)).map(line));
    $('find').showModal(); box.scrollTop = 0;
  };

  // ---- Keeping up ----
  let timer = 0; const later = () => { if (target && !timer) timer = setTimeout(() => { timer = 0; card(); }, 150); };
  const buttons = () => { $('skyTools').hidden = !views(s.view); $('skyPhone').hidden = s.view !== 'sky'; $('starsOn').classList.toggle('on', shown()); $('starsOn').setAttribute('aria-pressed', shown()); };
  App.watchers.push({ view: v => { if (v !== 'sky') App.skyFollow(false); buttons(); card(); }, time: () => { buttons(); later(); }, day: () => { buttons(); later(); }, prefs: () => { buttons(); card(); } });
  buttons(); App.redrawSky();
})();
