// When the sun or the moon stands behind the top of a building, seen from one spot. No DOM access.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./ground.js'));
  else root.Align = factory(root.Engine, root.Ground);
})(this, function (E, G) {
  'use strict';
  const RAD = Math.PI / 180, MIN = 60000, BEND = 2 * 6371000 * 1.17;
  /** The building as seen from the spot. eye and foot are heights above sea level, tall is the building, all in metres. */
  function look(from, eye, to, foot, tall) {
    const { az, metres } = G.toward(from, to), up = m => Math.atan2(m - eye - metres * metres / BEND, metres) / RAD;
    return { az, metres, top: up(foot + tall), bottom: up(foot) };
  }
  // The height in the sky that the middle of the disc must have. on: resting on the top, behind: the top in its middle, low: halfway the building.
  const aim = (view, how, radius) => (how === 'on' ? view.top + radius : how === 'low' ? (view.top + view.bottom) / 2 : view.top);

  /**
   * Finds the moments in [start, end) when the body is at that height, near that direction. The times are found in steps, so the page can stay alive.
   * Each: {t, body, side: degrees to the right of the building, move: metres to walk, positive is to the right}.
   */
  function* find(body, p, view, how, start, end, reach = 1.5) {
    const at = t => { const q = E.position(body, new Date(t), p); return { ...q, off: q.alt - aim(view, how, q.radius), side: ((q.az - view.az + 540) % 360) - 180 }; };
    const step = 15 * MIN; let a = start, qa = at(a);
    while (a < end) {
      // Far from the building it can skip ahead: the sky turns at most 15 degrees an hour around the pole, faster in direction only when high up.
      const b = a + step, qb = at(b);
      if ((qa.off < 0) !== (qb.off < 0) && Math.min(Math.abs(qa.side), Math.abs(qb.side)) < 25) {
        let lo = a, hi = b; const sign = qa.off < 0; while (hi - lo > 1000) { const m = (lo + hi) / 2; if ((at(m).off < 0) === sign) lo = m; else hi = m; }
        const t = Math.round((lo + hi) / 2), q = at(t); if (Math.abs(q.side) <= reach) yield { t, body, side: q.side, radius: q.radius, alt: q.alt, rising: sign, move: -view.metres * Math.tan(q.side * RAD) };
      }
      a = b; qa = qb; yield null;
    }
  }
  /** Where to stand on flat ground to have the body behind the top at this moment, or null when it is too low. */
  function stand(to, tall, q, how) {
    const alt = how === 'on' ? q.alt - q.radius : q.alt, high = how === 'low' ? tall / 2 : tall; if (alt < 0.3) return null;
    const metres = Math.max(0, high - 1.6) / Math.tan(alt * RAD); return { metres, ...G.travel(to, (q.az + 180) % 360, metres) };
  }
  return { look, aim, find, stand };
});
