// When the sun reaches one spot between buildings. No DOM access. Everything is in metres east and north of the spot.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./ground.js'));
  else root.Shade = factory(root.Engine, root.Ground);
})(this, function (E, G) {
  'use strict';
  const RAD = Math.PI / 180, WAYS = 720, SLOT = 15, NIGHT = 0, SHADE = 1, SUN = 2, UP = -0.3; // the top half of the sun just shows
  const cross = (ax, ay, bx, by) => ax * by - ay * bx;
  /** How high the walls stand in 720 directions from north, in degrees. walls: [{high, rings: [[[x, y], ...], ...]}]. eye: height above the ground. */
  function skyline(walls, eye) {
    const out = new Array(WAYS).fill(-90);
    for (const w of walls) {
      const rise = w.high - eye; if (rise <= 0) continue;
      for (const ring of w.rings) for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length], ex = bx - ax, ey = by - ay; if (!ex && !ey) continue;
        const from = Math.atan2(ax, ay) / RAD, turn = ((Math.atan2(bx, by) / RAD - from + 540) % 360) - 180, lo = Math.min(from, from + turn) * WAYS / 360, hi = Math.max(from, from + turn) * WAYS / 360;
        for (let k = Math.ceil(lo); k <= hi; k++) { const a = k * 360 / WAYS * RAD, d = cross(ax, ay, ex, ey) / cross(Math.sin(a), Math.cos(a), ex, ey), n = ((k % WAYS) + WAYS) % WAYS; if (d > 0) out[n] = Math.max(out[n], Math.atan2(rise, Math.max(0.05, d)) / RAD); }
      }
    }
    return out;
  }
  /** A tree, wall or fence that is not on the map: how far, which way, how high and how wide. */
  function thing(o) { const s = Math.sin(o.az * RAD), c = Math.cos(o.az * RAD), h = o.wide / 2; return { high: o.high, rings: [[[s * o.far - c * h, c * o.far + s * h], [s * o.far + c * h, c * o.far - s * h]]] }; }
  const inside = (ring, x, y) => { let on = false; for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) { const [ax, ay] = ring[a], [bx, by] = ring[b]; if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) on = !on; } return on; };
  const within = w => w.rings.filter(r => inside(r, 0, 0)).length % 2 === 1;
  /** From a spot in the house to just outside the wall that faces this way: [x, y]. Houses can be made of several parts, so it goes on until it is outside all. */
  function outside(walls, face) {
    let at = [0, 0]; for (let i = 0; i < 8; i++) { const [x, y] = out1(moved(walls, at), face); if (!x && !y) break; at = [at[0] + x, at[1] + y]; } return at;
  }
  function out1(walls, face) {
    const s = Math.sin(face * RAD), c = Math.cos(face * RAD); let far = 0;
    for (const w of walls) if (within(w)) for (const r of w.rings) for (let i = 0; i < r.length; i++) { const [ax, ay] = r[i], ex = r[(i + 1) % r.length][0] - ax, ey = r[(i + 1) % r.length][1] - ay, k = cross(s, c, ex, ey); if (!k) continue; const d = cross(ax, ay, ex, ey) / k, t = cross(ax, ay, s, c) / k; if (d > 0 && t >= 0 && t <= 1 && (!far || d < far)) far = d; }
    return far ? [s * (far + 0.3), c * (far + 0.3)] : [0, 0];
  }
  const moved = (walls, [x, y]) => walls.map(w => ({ ...w, rings: w.rings.map(r => r.map(p => [p[0] - x, p[1] - y])) }));
  /** All that stands in the way, with the hills. A window sees nothing behind its own wall. spot: {window, face, high, things}. */
  function around(walls, spot, land) {
    if (!spot.window && walls.some(w => w.high > spot.high && within(w))) return new Array(WAYS).fill(90); // under a roof
    const move = spot.window ? outside(walls, spot.face) : [0, 0], line = skyline([...moved(walls, move), ...(spot.things || []).map(thing)], spot.high);
    return line.map((v, k) => { const az = k * 360 / WAYS; return spot.window && Math.abs(((az - spot.face + 540) % 360) - 180) > 89 ? 90 : land ? Math.max(v, G.at(land, az)) : v; });
  }
  const state = (line, p, t) => { const q = E.position('Sun', new Date(t), p); return q.alt < UP ? NIGHT : q.alt > line[Math.round(q.az * WAYS / 360) % WAYS] ? SUN : SHADE; };
  /** The times of a day with sun: [[from, to], ...]. */
  function day(line, start, end, p) {
    const out = []; let from = null; for (let t = start; t < end; t += 120000) { const on = state(line, p, t) === SUN; if (on && from == null) from = t; if (!on && from != null) { if (t - from > 120000) out.push([from, t]); from = null; } }
    if (from != null) out.push([from, end]); return out;
  }
  /** One column for each of the days: a state for every quarter of an hour, and the hours of sun. */
  const column = (line, [start, end], p) => { const slots = []; let sun = 0; for (let t = start + SLOT * 30000; t < end; t += SLOT * 60000) { const x = state(line, p, t); slots.push(x); if (x === SUN) sun += SLOT / 60; } return { start, slots, sun }; };
  return { NIGHT, SHADE, SUN, SLOT, WAYS, skyline, thing, within, outside, around, state, day, column };
});
