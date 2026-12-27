// Where the stars, constellations and planets are. No DOM access.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lib/astronomy.js'), require('./engine.js'), require('./stars.js'));
  else root.Heavens = factory(root.Astronomy, root.Engine, root.STARS);
})(this, function (A, E, D) {
  'use strict';
  const RAD = Math.PI / 180, PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
  const observer = p => new A.Observer(p.lat, p.lon, E.totalHeight(p)), ms = t => (t ? t.date.getTime() : null);
  const vector = (ra, dec) => { const c = Math.cos(dec * RAD); return [c * Math.cos(ra * RAD), c * Math.sin(ra * RAD), Math.sin(dec * RAD)]; };
  const stars = []; for (let i = 0; i < D.stars.length; i += 4) stars.push({ v: vector(D.stars[i], D.stars[i + 1]), ra: D.stars[i], dec: D.stars[i + 1], mag: D.stars[i + 2], bv: D.stars[i + 3], name: D.names[i / 4] && D.names[i / 4][0], figure: D.names[i / 4] && D.names[i / 4][1] });
  const lines = D.lines.map(l => { const out = []; for (let i = 0; i < l.length; i += 2) out.push(vector(l[i], l[i + 1])); return out; });
  const figures = D.figures.map(([id, en, nl, ra, dec, rank]) => ({ id, en, nl, ra, dec, rank, v: vector(ra, dec) }));

  // The faintest star the eye can see at a height of the sun. City light hides many more.
  const LIMITS = [[-4, -4], [-6, 0], [-12, 3.5], [-18, 5]];
  function limit(sunAlt) {
    if (sunAlt >= -4) return -9; if (sunAlt <= -18) return 5;
    const i = LIMITS.findIndex(x => sunAlt >= x[0]), [a, m] = LIMITS[i - 1], [b, n] = LIMITS[i]; return m + (n - m) * (sunAlt - a) / (b - a);
  }

  let key = '', last = null;
  /** Everything that stays fixed among the stars, as directions from this place. */
  function fixed(t, p) {
    const k = [t, p.lat, p.lon].join(); if (k === key) return last;
    const r = A.Rotation_EQJ_HOR(new Date(t), observer(p)).rot;
    const at = v => {
      const n = r[0][0] * v[0] + r[1][0] * v[1] + r[2][0] * v[2], w = r[0][1] * v[0] + r[1][1] * v[1] + r[2][1] * v[2], u = r[0][2] * v[0] + r[1][2] * v[1] + r[2][2] * v[2];
      const alt = Math.asin(Math.max(-1, Math.min(1, u))) / RAD; return { az: (Math.atan2(-w, n) / RAD + 360) % 360, alt: alt + (alt > -2 ? A.Refraction('normal', alt) : 0) };
    };
    key = k; return (last = { stars: stars.map(x => ({ ...x, ...at(x.v) })), lines: lines.map(l => l.map(at)), figures: figures.map(x => ({ ...x, ...at(x.v) })) });
  }
  function planets(t, p) {
    const date = new Date(t), o = observer(p);
    return PLANETS.map(name => { const q = A.Equator(name, date, o, true, true), h = A.Horizon(date, o, q.ra, q.dec, 'normal'); return { name, planet: true, az: h.azimuth, alt: h.altitude, mag: A.Illumination(name, date).mag, km: q.dist * A.KM_PER_AU }; });
  }
  /** Next time it comes up and next time it goes down, within two days. x: a planet, star or constellation, or the sun or moon by name. */
  function next(x, t, p) {
    let body = x.name; if (x.ra != null) { body = 'Star3'; A.DefineStar(body, x.ra / 15, x.dec, 1000); }
    const find = way => ms(A.SearchRiseSet(body, observer(p), way, new Date(t), 2)); return { rise: find(+1), set: find(-1) };
  }
  return { PLANETS, limit, fixed, planets, next };
});
