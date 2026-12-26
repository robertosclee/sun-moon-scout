// Sun and moon calculations. No DOM access, so it also runs under Node for the tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lib/astronomy.js'), require('./lib/tz.js'));
  else root.Engine = factory(root.Astronomy, root.tzlookup);
})(this, function (A, tzlookup) {
  'use strict';
  const RAD = Math.PI / 180;
  const MIN = 60000;

  // place: {lat, lon, ground, above, seaView}
  //   ground  = terrain height above sea level (m)
  //   above   = observer height above that terrain (m)
  //   seaView = the land around falls away to sea level (a mountain top or a coast)
  const totalHeight = p => p.ground + p.above;
  const horizonHeight = p => Math.max(0, p.seaView ? totalHeight(p) : p.above);
  const observer = p => new A.Observer(p.lat, p.lon, totalHeight(p));

  // How far the visible horizon sinks below level, in degrees, including typical refraction.
  const horizonDip = p => 0.0293 * Math.sqrt(horizonHeight(p));

  function position(body, date, p) {
    const obs = observer(p);
    const eq = A.Equator(body, date, obs, true, true);
    const hor = A.Horizon(date, obs, eq.ra, eq.dec, 'normal');
    const km = eq.dist * A.KM_PER_AU;
    const radius = Math.asin((body === 'Sun' ? 695700 : 1737.4) / km) / RAD;
    return { az: hor.azimuth, alt: hor.altitude, km, radius, up: hor.altitude + radius > -horizonDip(p) };
  }

  function moonPhase(date) {
    const angle = A.MoonPhase(date);
    const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
    // The four main phases get a narrow window (about a day), the others fill the space between.
    const near = Math.round(angle / 90) * 90;
    const i = Math.abs(angle - near) < 6 ? ((near / 90) % 4) * 2 : Math.floor(angle / 90) * 2 + 1;
    return { angle, name: names[i], lit: A.Illumination('Moon', date).phase_fraction };
  }

  // ---- Time zones ----
  const timeZone = (lat, lon) => { try { return tzlookup(lat, lon); } catch (e) { return 'UTC'; } };
  const formats = {};
  function parts(date, tz) {
    const f = formats[tz] || (formats[tz] = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
    const o = {};
    for (const x of f.formatToParts(date)) if (x.type !== 'literal') o[x.type] = +x.value;
    return o;
  }
  function offsetMs(ms, tz) {
    const o = parts(new Date(ms), tz);
    return Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - Math.floor(ms / 1000) * 1000;
  }
  function localToUtc(y, m, d, h, mi, tz) {
    const wall = Date.UTC(y, m - 1, d, h, mi);
    const guess = wall - offsetMs(wall, tz);
    return wall - offsetMs(guess, tz);
  }
  // [start, end) in UTC ms of the local calendar day. 23 or 25 hours long when clocks change.
  function dayRange(y, m, d, tz) {
    const n = new Date(Date.UTC(y, m - 1, d + 1));
    return [localToUtc(y, m, d, 0, 0, tz), localToUtc(n.getUTCFullYear(), n.getUTCMonth() + 1, n.getUTCDate(), 0, 0, tz)];
  }
  const pad = n => String(n).padStart(2, '0');
  const dateStr = (ms, tz) => { const o = parts(new Date(ms), tz); return `${o.year}-${pad(o.month)}-${pad(o.day)}`; };
  const timeStr = (ms, tz) => { const o = parts(new Date(ms), tz); return `${pad(o.hour)}:${pad(o.minute)}`; };

  // ---- Whole-day data ----
  function path(body, start, end, p, stepMin) {
    const out = [];
    for (let t = start; t <= end; t += (stepMin || 10) * MIN) {
      const q = position(body, new Date(t), p);
      out.push({ t, az: q.az, alt: q.alt });
    }
    return out;
  }

  // sunOnly gives just the sunrise and sunset, for long tables.
  function events(start, end, p, sunOnly) {
    const obs = observer(p), days = (end - start) / 86400000, s = new Date(start), hh = horizonHeight(p);
    const at = r => (r && r.date.getTime() < end ? r.date.getTime() : null);
    const rs = (body, dir) => at(A.SearchRiseSet(body, obs, dir, s, days, hh));
    const alt = (dir, a) => at(A.SearchAltitude('Sun', obs, dir, s, days, a));
    if (sunOnly) return { sunrise: rs('Sun', +1), sunset: rs('Sun', -1) };
    const top = body => { const r = A.SearchHourAngle(body, obs, 0, s, +1); return at(r && r.time); };
    return {
      dawn: alt(+1, -6), sunrise: rs('Sun', +1), goldenEnd: alt(+1, 6), noon: top('Sun'),
      goldenStart: alt(-1, 6), sunset: rs('Sun', -1), dusk: alt(-1, -6), dark: alt(-1, -18),
      moonrise: rs('Moon', +1), moonTop: top('Moon'), moonset: rs('Moon', -1)
    };
  }

  const NAMES = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const compass = az => NAMES[Math.round(az / 22.5) % 16];

  // ---- Camera projection, shared by the sky view and the Street View overlay ----
  // cam: {heading, pitch, hfov} in degrees. Returns pixel x/y; front=false when behind the camera.
  function project(az, alt, cam, w, h) {
    const f0 = w / 2 / Math.tan(cam.hfov / 2 * RAD);
    if (cam.basis) { // a phone held at any angle: right, up and forward as [east, north, up]
      const a = alt * RAD, z = az * RAD, v = [Math.cos(a) * Math.sin(z), Math.cos(a) * Math.cos(z), Math.sin(a)];
      const [x, y, d] = cam.basis.map(b => b[0] * v[0] + b[1] * v[1] + b[2] * v[2]);
      return { x: w / 2 + f0 * x / d, y: h / 2 - f0 * y / d, front: d > 0.01, dx: x, dy: y };
    }
    const da = (az - cam.heading) * RAD, a = alt * RAD, q = cam.pitch * RAD;
    const x = Math.cos(a) * Math.sin(da), y = Math.sin(a), z = Math.cos(a) * Math.cos(da);
    const up = y * Math.cos(q) - z * Math.sin(q), fwd = y * Math.sin(q) + z * Math.cos(q);
    return { x: w / 2 + f0 * x / fwd, y: h / 2 - f0 * up / fwd, front: fwd > 0.01, dx: x, dy: up };
  }

  // Horizontal field of view of Google Street View. Measured from its images, because Google doesn't document it:
  // zoom 1 is 90 degrees wide and each step doubles the scale, but the vertical view never exceeds 90 degrees.
  function streetViewFov(zoom, w, h) {
    const f = Math.max(w / 2 * Math.pow(2, zoom - 1), h / 2);
    return 2 * Math.atan(w / 2 / f) / RAD;
  }

  // ---- Weather ----
  // Estimates how likely clouds are to hide the sky. High thin cloud counts for less than low cloud.
  function skyVerdict(w) {
    if (w.code === 45 || w.code === 48) return { score: 100, text: 'Fog, probably hidden' };
    if (w.low == null && w.mid == null && w.high == null) return null;
    const pass = (1 - (w.low || 0) / 100) * (1 - 0.9 * (w.mid || 0) / 100) * (1 - 0.45 * (w.high || 0) / 100);
    const score = Math.round((1 - pass) * 100);
    return { score, text: score < 25 ? 'Clear view likely' : score < 60 ? 'Some cloud, partly visible' : 'Clouds, probably hidden' };
  }

  return { position, moonPhase, timeZone, parts, localToUtc, dayRange, dateStr, timeStr, path, events, compass, project, streetViewFov, skyVerdict, horizonDip, totalHeight };
});
