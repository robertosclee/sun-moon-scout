// How bright the night sky is by the light of towns. The map in the folder dark is our own, made by tools/glow.py from satellite measurements. No DOM access, except for loading the map.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.Glow = factory(); })(this, function () {
  'use strict';
  // The world is a square of 4096 pixels in 16 by 16 tiles. A tile without light is not there; the numbers say per row which ones are.
  const SIZE = 4096, TILE = 256, ROWS = [0,0,64671,65535,65535,65535,65535,65535,65535,65535,65407,65535,0,0,0,0], RAD = Math.PI / 180, EARTH = 6371;
  const has = (x, y) => y >= 0 && y < 16 && !!(ROWS[y] >> x & 1), NATURAL = 22;
  /** The light of towns straight up, as a multiple of the light of the natural night sky. */
  const ratio = v => 0.02 * (Math.exp(v / 255 * Math.log(1 + 50 / 0.02)) - 1);
  /** Brightness of the sky in magnitudes per square arcsecond. A higher number is a darker sky. */
  const magnitude = r => NATURAL - 2.5 * Math.log10(1 + r);
  /** The faintest star that good eyes see. */
  const faintest = mag => 7.93 - 5 * Math.log10(10 ** (4.316 - mag / 5) + 1);
  // From: the lowest magnitude of the class. The classes run like the scale of Bortle, from 1, the darkest, to 9.
  const CLASSES = [
    { from: 21.76, name: 'Very dark', text: 'The Milky Way is bright and full of detail. You hardly see your own hands.' }, { from: 21.6, name: 'Dark', text: 'The Milky Way is clear and shows its shape. Only low above the horizon is there some glow of towns.' },
    { from: 21.3, name: 'Dark countryside', text: 'The Milky Way is easy to see. Towns make glowing domes at the horizon.' }, { from: 20.5, name: 'Countryside near towns', text: 'The Milky Way is visible high up, but without detail.' },
    { from: 19.5, name: 'Edge of town', text: 'The Milky Way is only a faint band straight up, on the best nights.' }, { from: 18.9, name: 'Bright edge of town', text: 'No Milky Way. Constellations are easy to see.' },
    { from: 18.4, name: 'Town', text: 'The whole sky is grey. You see the brighter stars.' }, { from: 17.8, name: 'City', text: 'Only the brightest stars, the planets and the moon.' }, { from: -99, name: 'Centre of a large city', text: 'Only the moon, the planets and a few stars.' }
  ];
  const classOf = mag => CLASSES.findIndex(c => mag >= c.from) + 1;
  const project = (lat, lon) => { const s = Math.sin(Math.max(-85, Math.min(85, lat)) * RAD); return { x: ((lon + 180) / 360 % 1 + 1) % 1 * SIZE, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * SIZE }; };

  // ---- Loading ----
  const tiles = new Map(), jobs = new Map();
  let fetchTile = name => new Promise((ok, no) => {
    const i = new Image(); i.onerror = no; i.src = `dark/${name}.png`;
    i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = TILE; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, TILE, TILE).data, out = new Uint8Array(TILE * TILE); for (let k = 0; k < out.length; k++) out[k] = d[k * 4]; ok(out); };
  });
  const wrap = x => ((x % 16) + 16) % 16;
  // kind '' is the light, 'land_' says where there is land. Without light there is no tile of the land either.
  function one(x, y, kind) { x = wrap(x); const k = kind + x + '_' + y; if (!has(x, y) || tiles.has(k)) return null; if (!jobs.has(k)) jobs.set(k, fetchTile(k).then(t => tiles.set(k, t), () => {}).finally(() => jobs.delete(k))); return jobs.get(k); }
  /** Loads the part between two corners, in pixels of the world. */
  function load(x0, y0, x1, y1, kind = '') { const all = []; for (let y = Math.floor((y0 - 1) / TILE); y <= Math.floor((y1 + 1) / TILE); y++) for (let x = Math.floor((x0 - 1) / TILE); x <= Math.floor((x1 + 1) / TILE); x++) all.push(one(x, y, kind)); return Promise.all(all.filter(Boolean)); }
  const cell = (x, y) => { const t = tiles.get(wrap(x >> 8) + '_' + (y >> 8)); return t ? t[(y & 255) * TILE + (x & 255)] : 0; };
  /** The value at a pixel of the world, between its four neighbours. Load that part first. */
  function value(x, y) { x -= 0.5; y -= 0.5; const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j; return (cell(i, j) * (1 - f) + cell(i + 1, j) * f) * (1 - g) + (cell(i, j + 1) * (1 - f) + cell(i + 1, j + 1) * f) * g; }
  const sky = v => { const r = ratio(v), mag = magnitude(r); return { ratio: r, mag, klass: classOf(mag), eye: faintest(mag) }; };
  async function at(lat, lon) { const p = project(lat, lon); await load(p.x, p.y, p.x, p.y); return sky(value(p.x, p.y)); }

  function travel(lat, lon, az, km) { const d = km / EARTH, a = lat * RAD, b = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(az * RAD)); return { lat: b / RAD, lon: ((lon + Math.atan2(Math.sin(az * RAD) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(b)) / RAD + 540) % 360) - 180 }; }
  const dry = (x, y) => { const t = tiles.get('land_' + wrap(x >> 8) + '_' + (y >> 8)); return !!t && t[(y & 255) * TILE + (x & 255)] > 0; };
  /**
   * For each darker class the nearest place on land: [{lat, lon, km, az, mag, klass, eye}], nearest first.
   */
  async function darker(lat, lon, far = 300) {
    const here = await at(lat, lon), p = project(lat, lon), reach = far / (40075 * Math.cos(Math.min(80, Math.abs(lat)) * RAD) / SIZE) * 1.1; for (const kind of ['', 'land_']) await load(p.x - reach, Math.max(0, p.y - reach), p.x + reach, Math.min(SIZE - 1, p.y + reach), kind);
    const out = []; let best = here.klass;
    for (let km = 3; km <= far && best > 1; km += km < 40 ? 2 : 4) {
      let found = null; const n = Math.max(16, Math.min(90, Math.round(2 * Math.PI * km / 5)));
      for (let i = 0; i < n; i++) { const az = i * 360 / n, q = travel(lat, lon, az, km), w = project(q.lat, q.lon), x = sky(value(w.x, w.y)); if (x.klass < best && (!found || x.mag > found.mag) && dry(Math.floor(w.x), Math.floor(w.y))) found = { ...q, ...x, km, az }; }
      if (found) { out.push(found); best = found.klass; }
    }
    return out;
  }
  return { SIZE, CLASSES, ratio, magnitude, faintest, classOf, project, load, value, sky, at, darker, source: f => { fetchTile = f; tiles.clear(); } };
});
