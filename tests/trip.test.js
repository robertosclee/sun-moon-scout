const test = require('node:test'), assert = require('node:assert'), T = require('../app/src/main/assets/www/trip.js'), E = require('../app/src/main/assets/www/engine.js');
const p = { lat: 28.76, lon: -17.88, ground: 0, above: 0 }, DAY = 86400000, from = Date.UTC(2027, 6, 1), days = Array.from({ length: 30 }, (_, i) => [from + i * DAY, from + (i + 1) * DAY]), good = () => ({ c: 1, known: true, colour: null });
test('the Milky Way is best around the new moon of 4 July 2027', () => {
  const r = T.plan({ days, p, wants: ['milkyway'], clear: good, klass: 2 }); assert.ok(r.moments.length > 10); assert.ok(Math.abs(r.moments[0].t - Date.UTC(2027, 6, 4)) < 8 * DAY, new Date(r.moments[0].t).toISOString());
  const full = r.days.find(x => x.d[0] === Date.UTC(2027, 6, 18)); assert.ok(full.score < r.days[3].score - 30, `${full.score} ${r.days[3].score}`);
  assert.equal(T.plan({ days, p, wants: ['milkyway'], clear: good, klass: 8 }).moments.length, 0);
});
test('clouds push a day down, and a chance of colour lifts it', () => {
  const clear = t => ({ c: t < from + 5 * DAY ? 0.1 : 0.9, known: true, colour: Math.abs(t - from - 8.9 * DAY) < DAY / 3 ? 88 : null }), r = T.plan({ days, p, wants: ['light'], clear, klass: 2 });
  assert.equal(r.moments[0].score, 88); assert.ok(r.days[0].score < 40 && r.days[6].score > 75); for (let i = 1; i < r.moments.length; i++) assert.ok(r.moments[i - 1].score >= r.moments[i].score);
});
test('low water near sunset counts extra, and the full moon and the meteors are found', () => {
  const sunset = E.events(...days[3], p, true).sunset, tide = (a, b) => [{ t: sunset, high: false }].filter(x => x.t > a && x.t < b), r = T.plan({ days, p, wants: ['light', 'moon'], clear: good, turns: tide }); const m = r.moments.find(x => x.low); assert.equal(m.kind, 'goldPm'); assert.equal(m.score, 70);
  assert.ok(r.moments.some(x => ['full', 'super'].includes(x.kind)));
  const aug = Array.from({ length: 10 }, (_, i) => [Date.UTC(2027, 7, 8) + i * DAY, Date.UTC(2027, 7, 9) + i * DAY]), q = T.plan({ days: aug, p, wants: ['meteors', 'eclipses'], clear: good, klass: 2 }); assert.ok(q.moments.some(x => x.en === 'Perseids'));
});
test('usual clouds by hour', () => { const u = T.usual([[Date.UTC(2020, 1, 1, 5), 20], [Date.UTC(2021, 1, 1, 5), 40], [Date.UTC(2021, 1, 1, 6), null]]); assert.ok(Math.abs(u[5] - 0.7) < 1e-9); assert.equal(u[6], 0.5); assert.equal(T.usual([]), null); });
