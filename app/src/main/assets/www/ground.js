// The height of the ground, and how high the land reaches around a place. No DOM access: the page gives it the map tiles.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.Ground = factory(root.Engine);
})(this, function (E) {
  'use strict';
  const RAD = Math.PI / 180, BEND = 2 * 6371000 * 1.17, STEP = 0.5, WAYS = 360 / STEP; // the light bends along with the Earth a little
  // Fine tiles nearby, coarse ones far away: [zoom, up to this many metres].
  const RINGS = [[12, 5000], [9, 45000], [7, 150000]];
  const START = 250, SLACK = 3; // closer than this, and within these metres, the heights are too rough to say anything
  const tileX = (lon, z) => (lon + 180) / 360 * 2 ** z, tileY = (lat, z) => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * 2 ** z;
  /** A point at a distance in metres and a direction, over a round Earth. */
  function travel(p, az, m) {
    const d = m / 6371000, a = p.lat * RAD, z = az * RAD, lat = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(z));
    return { lat: lat / RAD, lon: p.lon + Math.atan2(Math.sin(z) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(lat)) / RAD };
  }
  /** Direction and distance from a to b. */
  function toward(a, b) {
    const p = a.lat * RAD, q = b.lat * RAD, d = (b.lon - a.lon) * RAD, y = Math.sin(d) * Math.cos(q), x = Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(d);
    return { az: (Math.atan2(y, x) / RAD + 360) % 360, metres: 6371000 * Math.atan2(Math.hypot(x, y), Math.sin(p) * Math.sin(q) + Math.cos(p) * Math.cos(q) * Math.cos(d)) };
  }
  // Height in a tile: a picture of 256 x 256 whose red, green and blue together are the height. The sea floor counts as sea level.
  const value = (t, i, j) => { const k = (Math.min(255, Math.max(0, j)) * 256 + Math.min(255, Math.max(0, i))) * 4; return Math.max(0, t[k] * 256 + t[k + 1] + t[k + 2] / 256 - 32768); };
  function sample(get, lat, lon, z) {
    const n = 2 ** z, x = tileX(lon, z), y = tileY(lat, z), i = Math.floor(x), j = Math.floor(y), t = get(z, ((i % n) + n) % n, j); if (!t) return 0;
    const u = (x - i) * 256 - 0.5, v = (y - j) * 256 - 0.5, a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b;
    return (value(t, a, b) * (1 - f) + value(t, a + 1, b) * f) * (1 - g) + (value(t, a, b + 1) * (1 - f) + value(t, a + 1, b + 1) * f) * g;
  }
  /** load(z, x, y) gives a promise of the pixels of a tile. */
  async function height(load, p, z = 12) { const n = 2 ** z, i = Math.floor(tileX(p.lon, z)), t = await load(z, ((i % n) + n) % n, Math.floor(tileY(p.lat, z))); return sample(() => t, p.lat, p.lon, z); }

  /** How high the land reaches in every direction, in degrees, for 720 directions from north to the east. above: the eye above the ground. */
  async function skyline(load, p, above) {
    const want = new Map(), got = new Map(); let near = 0;
    for (const [z, far] of RINGS) {
      const north = travel(p, 0, far).lat, south = travel(p, 180, far).lat, wide = far / (111195 * Math.max(0.05, Math.cos(p.lat * RAD))), n = 2 ** z;
      for (let x = Math.floor(tileX(p.lon - wide, z)); x <= Math.floor(tileX(p.lon + wide, z)); x++) for (let y = Math.max(0, Math.floor(tileY(north, z))); y <= Math.min(n - 1, Math.floor(tileY(south, z))); y++) want.set([z, ((x % n) + n) % n, y].join(), [z, ((x % n) + n) % n, y]);
    }
    await Promise.all([...want].map(async ([k, [z, x, y]]) => { got.set(k, await load(z, x, y)); }));
    const get = (z, x, y) => got.get([z, x, y].join()), eye = sample(get, p.lat, p.lon, 12) + Math.max(2, above), out = new Array(WAYS);
    for (let w = 0; w < WAYS; w++) {
      let top = -90; near = START;
      for (const [z, far] of RINGS) {
        const pixel = 40075016 * Math.cos(p.lat * RAD) / 256 / 2 ** z;
        for (; near < far; near += Math.max(pixel * 0.8, near * 0.01)) { const q = travel(p, w * STEP, near), a = Math.atan2(sample(get, q.lat, q.lon, z) - SLACK - eye - near * near / BEND, near) / RAD; if (a > top) top = a; }
      }
      out[w] = Math.round(top * 100) / 100;
    }
    return out;
  }
  /** The height of the skyline in a direction. */
  const at = (line, az) => { const x = (((az % 360) + 360) % 360) / STEP, i = Math.floor(x), f = x - i; return line[i % WAYS] * (1 - f) + line[(i + 1) % WAYS] * f; };

  /** When some of the sun or moon can be seen over the land between two times: [[from, to], ...]. */
  function visible(line, body, start, end, p) {
    const floor = -E.horizonDip(p), over = t => { const q = E.position(body, new Date(t), p); return q.alt + q.radius > Math.max(floor, at(line, q.az)); };
    const edge = (a, b, on) => { while (b - a > 5000) { const m = (a + b) / 2; if (over(m) === on) b = m; else a = m; } return Math.round((a + b) / 2); };
    const out = []; let on = over(start), from = start;
    for (let t = start; t < end;) { const n = Math.min(end, t + 180000), now = over(n); if (now !== on) { const x = edge(t, n, now); if (now) from = x; else out.push([from, x]); on = now; } t = n; }
    if (on) out.push([from, end]); return out;
  }
  return { STEP, travel, toward, height, skyline, at, visible };
});
