// When a space station can be seen. No DOM access. The orbit comes as two lines of numbers that go out of date in about two weeks.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lib/astronomy.js'), require('./engine.js'), require('./lib/satellite.js'));
  else root.Station = factory(root.Astronomy, root.Engine, root.satellite);
})(this, function (A, E, S) {
  'use strict';
  const RAD = Math.PI / 180, DAY = 86400000, EARTH = 6378.137;
  // bright: magnitude at 1000 km, half lit.
  const STATIONS = [{ id: 25544, name: 'ISS', bright: -1.8 }, { id: 48274, name: 'Tiangong', bright: -0.5 }], LIFE = 14 * DAY, LOW = 10, DARK = -4;
  const parse = text => { const l = String(text).split(/\r?\n/).filter(x => /^[12] /.test(x)); if (l.length < 2) throw new Error('No orbit'); return { line1: l[0], line2: l[1] }; };
  const epoch = o => { const y = +o.line1.slice(18, 20), d = +o.line1.slice(20, 32); return Date.UTC(y < 57 ? 2000 + y : 1900 + y, 0, 1) + (d - 1) * DAY; };
  /** Follows one station from a place. Returns t => {az, alt, km, lit, sun, mag}. */
  function follow(orbit, p, bright) {
    const rec = S.twoline2satrec(orbit.line1, orbit.line2), at = { latitude: p.lat * RAD, longitude: p.lon * RAD, height: E.totalHeight(p) / 1000 };
    return t => {
      const date = new Date(t), r = S.propagate(rec, date).position; if (!r) return null;
      const look = S.ecfToLookAngles(at, S.eciToEcf(r, S.gstime(date))), v = A.RotateVector(A.Rotation_EQJ_EQD(date), A.GeoVector('Sun', date, true)), n = Math.hypot(v.x, v.y, v.z), sun = [v.x / n, v.y / n, v.z / n];
      const alt = look.elevation / RAD, along = r.x * sun[0] + r.y * sun[1] + r.z * sun[2], size = Math.hypot(r.x, r.y, r.z), lit = along > 0 || Math.sqrt(size * size - along * along) > EARTH;
      const g = S.gstime(date) + at.longitude, c = Math.cos(at.latitude), here = [EARTH * c * Math.cos(g), EARTH * c * Math.sin(g), 6356.75 * Math.sin(at.latitude)], toMe = [here[0] - r.x, here[1] - r.y, here[2] - r.z], km = look.rangeSat;
      const phase = Math.acos(Math.max(-1, Math.min(1, (toMe[0] * sun[0] + toMe[1] * sun[1] + toMe[2] * sun[2]) / Math.hypot(...toMe)))); // between the sun and me, seen from the station
      return { t, az: look.azimuth / RAD, alt: alt + (alt > 0 ? A.Refraction('normal', alt) : 0), km, lit, mag: bright + 5 * Math.log10(km / 1000) - 2.5 * Math.log10(Math.max(0.001, Math.sin(phase) + (Math.PI - phase) * Math.cos(phase))) };
    };
  }
  /** Passes that can be seen with the naked eye: {name, start, peak, end, mag, path}. */
  function passes(station, orbit, p, from, days) {
    const at = follow(orbit, p, station.bright), out = [], end = Math.min(from + days * DAY, epoch(orbit) + LIFE), seen = q => q && q.alt >= LOW && q.lit, dark = t => E.position('Sun', new Date(t), p).alt < DARK;
    const edge = (a, b, on) => { while (b - a > 1000) { const m = (a + b) / 2; if (!!seen(at(m)) === on) b = m; else a = m; } return at(b); };
    for (let t = from; t < end; t += 30000) {
      const q = at(t); if (!q) break; if (q.alt < -25) { t += 180000; continue; } if (!seen(q)) continue; let stop = t; while (seen(at(stop))) stop += 10000;
      if (dark(t)) {
        const start = edge(t - 30000, t, true), last = edge(stop - 10000, stop, false), path = []; for (let k = start.t; k < last.t; k += 10000) path.push(at(k)); path.push(last);
        const peak = path.reduce((a, b) => (b.alt > a.alt ? b : a)), mag = Math.min(...path.map(x => x.mag)); if (last.t - start.t > 40000) out.push({ name: station.name, start, peak, end: last, mag, path, fades: last.alt > LOW + 2 });
      }
      t = stop + 1200000;
    }
    return out;
  }
  return { STATIONS, LIFE, parse, epoch, follow, passes };
});
