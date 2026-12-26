// Eclipses: which ones are coming, where the moon's shadow falls and what one spot on Earth sees. No DOM.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lib/astronomy.js'));
  else root.Eclipse = factory(root.Astronomy);
})(this, function (A) {
  'use strict';
  const RAD = Math.PI / 180, MIN = 60000, STEP = 10 * MIN, SPAN = 4 * 60 * MIN;
  const RE = 6378.137, FLAT = 1 - 1 / 298.257, R_SUN = 696000, R_MOON = 1736.65; // as NASA uses them. The moon's edge lies between its hills and valleys.
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.sqrt(dot(a, a)), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

  // Sun and moon around one eclipse, sampled every 10 minutes and interpolated between, which is fast and exact to metres.
  function model(peak) {
    const rows = [];
    for (let t = peak - SPAN - STEP; t <= peak + SPAN + STEP; t += STEP) {
      const at = A.MakeTime(new Date(t)), rot = A.Rotation_EQJ_EQD(at), km = v => { const r = A.RotateVector(rot, v); return [r.x, r.y, r.z].map(x => x * A.KM_PER_AU); };
      rows.push({ sun: km(A.GeoVector('Sun', at, true)), moon: km(A.GeoMoon(at)), gast: A.SiderealTime(at) * 15 });
    }
    return t => {
      const x = (t - peak + SPAN + STEP) / STEP, i = Math.max(1, Math.min(rows.length - 2, Math.round(x))), k = x - i;
      const a = k * (k - 1) / 2, b = 1 - k * k, c = k * (k + 1) / 2, mix = n => [0, 1, 2].map(j => a * rows[i - 1][n][j] + b * rows[i][n][j] + c * rows[i + 1][n][j]);
      return { sun: mix('sun'), moon: mix('moon'), gast: (rows[i].gast + k * 15.0410686 * STEP / 3600000) * RAD };
    };
  }
  function observer(lat, lon, gast) {
    const s = Math.sin(lat * RAD), c = Math.cos(lat * RAD), n = RE / Math.sqrt(c * c + FLAT * FLAT * s * s), a = lon * RAD + gast;
    return { at: [n * c * Math.cos(a), n * c * Math.sin(a), n * FLAT * FLAT * s], up: [c * Math.cos(a), c * Math.sin(a), s] };
  }
  // Angles in radians: distance between the centres, both radii, and the sun's height.
  function view(m, t, lat, lon) {
    const q = m(t), o = observer(lat, lon, q.gast), s = sub(q.sun, o.at), v = sub(q.moon, o.at), ls = len(s), lv = len(v);
    const cross = [s[1] * v[2] - s[2] * v[1], s[2] * v[0] - s[0] * v[2], s[0] * v[1] - s[1] * v[0]];
    return { sep: Math.atan2(len(cross), dot(s, v)), sun: Math.asin(R_SUN / ls), moon: Math.asin(R_MOON / lv), alt: Math.asin(dot(s, o.up) / ls) / RAD };
  }
  // The part of the sun's surface that is covered.
  function covered({ sep: d, sun: a, moon: b }) {
    if (d >= a + b) return 0;
    if (d <= Math.abs(a - b)) return b >= a ? 1 : b * b / (a * a);
    const x = (d * d + a * a - b * b) / (2 * d), z = (d * d + b * b - a * a) / (2 * d);
    return (a * a * Math.acos(x / a) + b * b * Math.acos(z / b) - x * Math.sqrt(a * a - x * x) - z * Math.sqrt(b * b - z * z)) / (Math.PI * a * a);
  }
  function closest(m, from, to, lat, lon) {
    const f = t => view(m, t, lat, lon).sep; let best = from;
    for (let t = from, low = 9; t <= to; t += STEP) { const x = f(t); if (x < low) { low = x; best = t; } }
    let a = best - STEP, b = best + STEP;
    for (let i = 0; i < 26; i++) { const p = a + (b - a) * 0.382, q = a + (b - a) * 0.618; if (f(p) < f(q)) b = q; else a = p; }
    return (a + b) / 2;
  }
  // The moment that ok changes, between a time where it holds and one where it doesn't.
  function edge(yes, no, ok) { for (let i = 0; i < 24; i++) { const c = (yes + no) / 2; if (ok(c)) yes = c; else no = c; } return yes; }

  const SEEN = -0.6; // the sun's centre at sunrise and sunset, with the bending of light by the air

  /** What one spot sees. kind: total, annular, partial or none. Times are null when they don't happen. */
  function local(e, lat, lon) {
    const m = e.model, none = { kind: 'none', covered: 0 }, see = t => view(m, t, lat, lon), top = closest(m, e.peak - SPAN, e.peak + SPAN, lat, lon), v = see(top);
    if (v.sep >= v.sun + v.moon) return none;
    const partly = t => { const q = see(t); return q.sep < q.sun + q.moon; }, fully = t => { const q = see(t); return q.sep < Math.abs(q.moon - q.sun); };
    const begin = edge(top, top - 2.5 * 60 * MIN, partly), end = edge(top, top + 2.5 * 60 * MIN, partly);
    const up = t => see(t).alt > SEEN; let max = top;
    if (!up(top)) { // The best moment is below the horizon. Sunrise or sunset may still show part of it.
      if (up(begin)) max = edge(begin, top, up); else if (up(end)) max = edge(end, top, up); else return none;
    }
    const q = see(max), full = max === top && fully(top), out = { kind: full ? (q.moon > q.sun ? 'total' : 'annular') : 'partial', begin, end, max, alt: q.alt, covered: covered(q), size: q.moon / q.sun, fullBegin: null, fullEnd: null, length: 0 };
    if (full) { out.fullBegin = edge(top, top - 15 * MIN, fully); out.fullEnd = edge(top, top + 15 * MIN, fully); out.length = out.fullEnd - out.fullBegin; }
    return out;
  }

  // Where the middle of the shadow touches the ground, or null when it misses the Earth.
  function centre(m, t) {
    const q = m(t), d = sub(q.moon, q.sun), n = len(d), z = 1 / FLAT, u = [d[0] / n, d[1] / n, d[2] / n * z], p = [q.moon[0], q.moon[1], q.moon[2] * z];
    const a = dot(u, u), b = dot(p, u), c = dot(p, p) - RE * RE, k = b * b - a * c; if (k < 0) return null;
    const s = (-b - Math.sqrt(k)) / a, x = p[0] + s * u[0], y = p[1] + s * u[1], zz = (p[2] + s * u[2]) * FLAT;
    return { lat: Math.atan(zz / Math.hypot(x, y) / (FLAT * FLAT)) / RAD, lon: ((Math.atan2(y, x) - q.gast) / RAD % 360 + 540) % 360 - 180 };
  }

  // ---- On the globe ----
  function distance(a, b) { const s = Math.sin((b.lat - a.lat) * RAD / 2), c = Math.sin((b.lon - a.lon) * RAD / 2); return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(s * s + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * c * c))); }
  function bearing(a, b) { const d = (b.lon - a.lon) * RAD, p = a.lat * RAD, q = b.lat * RAD; return (Math.atan2(Math.sin(d) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(d)) / RAD + 360) % 360; }
  function travel(a, az, km) {
    const d = km / 6371, p = a.lat * RAD, z = az * RAD, lat = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(z));
    return { lat: lat / RAD, lon: ((a.lon + Math.atan2(Math.sin(z) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(lat)) / RAD + 540) % 360) - 180 };
  }

  /** The path of the full shadow: the middle line, and its two edges. Each point is {lat, lon, t}. */
  function path(e, count = 90) {
    if (e.path) return e.path;
    const m = e.model, hit = t => !!centre(m, t);
    let mid = null; for (let t = e.peak - SPAN / 2; t <= e.peak + SPAN / 2 && mid == null; t += MIN) if (hit(t)) mid = Math.abs(t - e.peak) < 90 * MIN && hit(e.peak) ? e.peak : t;
    if (mid == null) return (e.path = { line: [], left: [], right: [] });
    const a = edge(mid, mid - SPAN, hit), b = edge(mid, mid + SPAN, hit), line = [], left = [], right = [];
    // The shadow races over the ground at both ends, so the points are closer in time there.
    for (let i = 0; i <= count; i++) { const t = (a + b) / 2 - (b - a) / 2 * Math.cos(Math.PI * i / count), c = centre(m, t); if (c) line.push({ ...c, t }); }
    line.forEach((c, i) => {
      const az = bearing(line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]);
      const inside = p => { const t = closest(m, c.t - 2 * STEP, c.t + 2 * STEP, p.lat, p.lon), v = view(m, t, p.lat, p.lon); return v.sep < Math.abs(v.moon - v.sun); };
      for (const [side, out] of [[-90, left], [90, right]]) {
        let lo = 0, hi = 25; while (hi < 900 && inside(travel(c, az + side, hi))) { lo = hi; hi *= 1.6; }
        for (let k = 0; k < 9; k++) { const x = (lo + hi) / 2; if (inside(travel(c, az + side, x))) lo = x; else hi = x; }
        out.push(travel(c, az + side, lo));
      }
    });
    return (e.path = { line, left, right });
  }
  /** The nearest spot on the middle line. */
  function nearest(e, here) {
    const l = path(e).line; let best = null;
    for (let i = 0; i + 1 < l.length; i++) {
      const n = Math.max(1, Math.ceil(distance(l[i], l[i + 1]) / 20)), turn = ((l[i + 1].lon - l[i].lon + 540) % 360) - 180;
      for (let k = 0; k <= n; k++) { const p = { lat: l[i].lat + (l[i + 1].lat - l[i].lat) * k / n, lon: ((l[i].lon + turn * k / n + 540) % 360) - 180 }, km = distance(here, p); if (!best || km < best.km) best = { ...p, km }; }
    }
    return best && { ...best, az: bearing(here, best) };
  }

  // ---- Lists ----
  // The model takes a few milliseconds, so it is made only for eclipses that are looked at.
  function lazy(e) { let m; Object.defineProperty(e, 'model', { get: () => m || (m = model(e.peak)) }); return e; }
  /** All solar eclipses from a moment on. */
  function solar(from, years) {
    const out = [], stop = from + years * 365.25 * 86400000;
    for (let q = A.SearchGlobalSolarEclipse(new Date(from)); q.peak.date.getTime() < stop; q = A.NextGlobalSolarEclipse(q.peak)) {
      const peak = q.peak.date.getTime(), e = lazy({ id: 'sun' + new Date(peak).toISOString().slice(0, 10), body: 'Sun', kind: q.kind, peak });
      Object.defineProperty(e, 'greatest', { get() { const c = centre(e.model, peak); return c && { ...c, ...local(e, c.lat, c.lon) }; } });
      out.push(e);
    }
    return out;
  }
  /** All lunar eclipses. begin and end belong to the visible part: the full shadow, or the faint one when there is no more. */
  function lunar(from, years) {
    const out = [], stop = from + years * 365.25 * 86400000;
    for (let q = A.SearchLunarEclipse(new Date(from)); q.peak.date.getTime() < stop; q = A.NextLunarEclipse(q.peak)) {
      const peak = q.peak.date.getTime(), half = (q.sd_partial || q.sd_penum) * MIN, full = q.sd_total * MIN;
      out.push(lazy({ id: 'moon' + new Date(peak).toISOString().slice(0, 10), body: 'Moon', kind: q.kind, peak, begin: peak - half, end: peak + half, fullBegin: full ? peak - full : null, fullEnd: full ? peak + full : null, length: 2 * full, covered: q.obscuration }));
    }
    return out;
  }
  /** What the sun or moon looks like at one moment from one spot.
   * x and y: how far the moon (or, for the moon, the middle of the Earth's shadow) is to the right and up, in radii of the disc. */
  function look(e, t, lat, lon) {
    const q = e.model(t), o = observer(lat, lon, q.gast), s = sub(q.sun, o.at), v = sub(q.moon, o.at), sun = e.body === 'Sun', main = sun ? s : v;
    let other = v;
    if (!sun) { const k = -len(q.moon) / len(q.sun); other = sub(q.sun.map(x => x * k), o.at); }
    const m = main.map(x => x / len(main)), n = other.map(x => x / len(other)), c = dot(m, o.up);
    const up = sub(o.up, m.map(x => x * c)).map(x => x / Math.sqrt(1 - c * c)), right = [m[1] * up[2] - m[2] * up[1], m[2] * up[0] - m[0] * up[2], m[0] * up[1] - m[1] * up[0]];
    const radius = Math.asin((sun ? R_SUN : R_MOON) / len(main)), out = { x: dot(n, right) / radius, y: dot(n, up) / radius, alt: Math.asin(c) / RAD };
    if (sun) return { ...out, size: Math.asin(R_MOON / len(v)) / radius };
    // The Earth's shadow where the moon is. The air makes it about 2% larger.
    const far = Math.asin(RE / len(q.moon)) + Math.asin(RE / len(q.sun)), disc = Math.asin(R_SUN / len(q.sun));
    return { ...out, size: 1.02 * (far - disc) / radius, outer: 1.02 * (far + disc) / radius };
  }

  /** A world picture, in the map's projection: how much of the sun is covered at most (0 to 1),
   * or how much of the lunar eclipse passes with the moon up. top is the northern and southern limit. */
  function world(e, w = 180, h = 150, top = 82) {
    const out = new Float32Array(w * h), merc = a => Math.log(Math.tan(Math.PI / 4 + a * RAD / 2)), max = merc(top), sun = e.body === 'Sun', times = [];
    const from = sun ? e.peak - 200 * MIN : e.begin, to = sun ? e.peak + 200 * MIN : e.end;
    for (let i = 0, n = sun ? 80 : 24; i <= n; i++) times.push(e.model(from + (to - from) * i / n));
    let best = { covered: 0 };
    for (let y = 0; y < h; y++) {
      const lat = (2 * Math.atan(Math.exp(max * (1 - 2 * (y + 0.5) / h))) - Math.PI / 2) / RAD;
      for (let x = 0; x < w; x++) {
        const lon = (x + 0.5) / w * 360 - 180; let v = 0, before = 9, last = 9, sizes = null;
        for (const q of times) {
          const o = observer(lat, lon, q.gast), b = sub(sun ? q.sun : q.moon, o.at), lb = len(b);
          if (dot(b, o.up) / lb < -0.01) { last = before = 9; continue; }
          if (!sun) { v += 1 / times.length; continue; }
          const m = sub(q.moon, o.at), lm = len(m), c = [b[0] / lb - m[0] / lm, b[1] / lb - m[1] / lm, b[2] / lb - m[2] / lm], sep = len(c); // small angle
          let low = sep;
          if (last < sep && last < before && before < 9) { const k = (before * before - sep * sep) / 2 / (before * before - 2 * last * last + sep * sep); low = Math.sqrt(Math.max(0, last * last - (before * before - sep * sep) * k / 4)); }
          sizes = { sep: Math.min(low, last), sun: R_SUN / lb, moon: R_MOON / lm };
          if (sizes.sep < sizes.sun + sizes.moon) v = Math.max(v, covered(sizes));
          before = last; last = sep;
        }
        out[y * w + x] = v; if (v > best.covered) best = { covered: v, lat, lon };
      }
    }
    return { data: out, w, h, top, best };
  }

  return { solar, lunar, local, look, world, path, centre: (e, t) => (Math.abs(t - e.peak) < SPAN ? centre(e.model, t) : null), nearest, distance, bearing };
});
