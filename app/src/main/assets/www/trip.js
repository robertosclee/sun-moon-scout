// The photo trip planner: ranks the moments and the days of a period at one place by light, moon and weather. No DOM access.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./almanac.js'), require('./outlook.js')); else root.Trip = factory(root.Engine, root.Almanac, root.Outlook);
})(this, function (E, N, O) {
  'use strict';
  const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, WANTS = ['light', 'milkyway', 'moon', 'meteors', 'eclipses'];
  // How much of the Milky Way the light of towns leaves, for class 1 to 9 of the dark sky map.
  const DARK = [1, 1, 0.95, 0.7, 0.35, 0.12, 0.05, 0, 0];
  const mean = l => l.reduce((a, b) => a + b, 0) / l.length;
  /**
   * o: {days: [[start, end], ...], p, wants: [...], clear(t) -> {c: 0 to 1, known: from a forecast or not, colour: 0 to 100 or null} or null, klass, turns(a, b) -> high and low water or null}
   * Gives {moments, days}. A moment: {t, end, kind, score, light, clear, known, ...}, best first. A day: {d, score, best}.
   */
  function plan(o) {
    const { days, p, clear } = o, want = new Set(o.wants), from = days[0][0], to = days[days.length - 1][1], out = [];
    const sky = (a, b) => { const l = [a, (a + b) / 2, b].map(clear).filter(Boolean); return l.length ? { c: mean(l.map(x => x.c)), known: l.every(x => x.known) } : { c: 0.5, known: false }; };
    const add = (x, light, need = 1) => { const q = sky(x.t, x.end || x.t); out.push({ ...x, light: Math.round(light), clear: q.c, known: q.known, score: Math.round(Math.min(100, light * (1 - need * 0.8 * (1 - q.c)))) }); };
    for (const d of days) {
      if (want.has('light')) {
        const t = N.twilights(d, p), e = E.events(d[0], d[1], p, true);
        for (const [a, b, kind, edge] of [[t.blueEndAm, t.goldenEndAm, 'goldAm', e.sunrise], [t.goldenEndPm, t.blueEndPm, 'goldPm', e.sunset]]) {
          if (!a || !b || b < a || b - a > 8 * HOUR) continue; const q = edge ? clear(edge) : null, colour = q && q.colour != null ? q.colour : null, low = edge && o.turns ? (o.turns(edge - HOUR, edge + HOUR) || []).find(x => !x.high) : null, x = { t: a, end: b, kind, edge, colour, low: low ? low.t : null };
          // Clouds high up make it better, so a good chance of colour counts more than a clear sky.
          const was = out.length; add(x, 62); const m = out[was]; if (colour != null && colour > m.score) m.score = colour; if (low) m.score = Math.min(100, m.score + 8);
        }
      }
      if (want.has('milkyway')) { const w = N.coreWindow(d, p); if (w && w.end - w.start >= 30 * MIN) { const light = 92 * (1 - 0.95 * w.moonShare * Math.min(1, 2 * w.lit)) * Math.min(1, 0.5 + (w.end - w.start) / (4 * HOUR)) * DARK[(o.klass || 3) - 1]; if (light >= 8) add({ t: w.start, end: w.end, kind: 'milkyway', moon: w.moonShare * w.lit }, light); } }
      if (want.has('moon')) for (const q of N.opportunitiesOn(d, p)) if (q.kind !== 'milkyway') { const up = E.position('Moon', new Date(q.end), p).alt > E.position('Moon', new Date(q.start), p).alt; add({ t: q.start, end: q.end, kind: q.kind, rising: up }, q.kind === 'super' ? 92 : q.kind === 'full' ? 82 : 58); }
    }
    if (want.has('meteors')) for (const x of O.showers(from, p)) if (x.best && x.best.t >= from && x.best.t < to && x.best.rate >= 5) add({ t: x.best.from, end: x.best.to, kind: 'meteors', en: x.en, nl: x.nl, rate: x.best.rate }, Math.min(95, 40 + x.best.rate) * (0.4 + 0.6 * DARK[(o.klass || 3) - 1]));
    if (want.has('eclipses')) for (const x of N.eclipsesHere(from, to, p)) add({ t: x.start, end: x.end, kind: x.kind, type: x.type }, x.type === 'penumbral' ? 30 : 100, 0.8);
    const moments = out.filter(x => x.t >= (o.now || from) - 10 * MIN && x.score > 0).sort((a, b) => b.score - a.score || a.t - b.t);
    // A day is as good as its moments together. The night belongs to the day it starts on.
    const score = days.map((d, i) => { const mine = moments.filter(x => x.t >= d[0] + (x.kind === 'milkyway' || x.kind === 'meteors' ? 12 * HOUR : 0) && x.t < d[1] + (x.kind === 'milkyway' || x.kind === 'meteors' ? 12 * HOUR : 0)); return { d, i, best: mine[0] || null, count: mine.length, score: Math.round(100 * (1 - mine.reduce((a, x) => a * (1 - x.score / 100), 1))) }; });
    return { moments, days: score };
  }
  /** How clear it usually is, for each hour of the day in UTC, from lists of [time, cloud cover in percent] of past years. */
  function usual(list) { const sum = Array.from({ length: 24 }, () => [0, 0]); for (const [t, c] of list) if (c != null) { const q = sum[new Date(t).getUTCHours()]; q[0] += 1 - c / 100; q[1]++; } return list.length ? sum.map(([a, n]) => (n ? a / n : 0.5)) : null; }
  return { WANTS, DARK, plan, usual, DAY };
});
