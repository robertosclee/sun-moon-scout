const test = require('node:test'), assert = require('node:assert');
const E = require('../app/src/main/assets/www/engine.js');
const RAD = Math.PI / 180;
const P = (lat, lon, ground = 0, above = 0, seaView = false) => ({ lat, lon, ground, above, seaView });
const near = (a, b, min) => assert.ok(a != null && Math.abs(a - b) <= min * 60000, `${a && new Date(a).toISOString()} vs ${new Date(b).toISOString()}`);

test('positions match astropy within 0.02 degrees', () => {
  let worst = 0, n = 0;
  for (const r of require('./reference.json')) {
    if (r.alt < 15) continue; // astropy values have no refraction; above 15 deg it is small and removed below
    const q = E.position(r.body, new Date(r.ms), P(r.lat, r.lon, r.h));
    const alt = q.alt - 1.02 / Math.tan((r.alt + 10.3 / (r.alt + 5.11)) * RAD) / 60;
    const d = Math.acos(Math.min(1, Math.sin(alt * RAD) * Math.sin(r.alt * RAD) + Math.cos(alt * RAD) * Math.cos(r.alt * RAD) * Math.cos((q.az - r.az) * RAD))) / RAD;
    worst = Math.max(worst, d); n++;
  }
  console.log(`checked ${n}, worst error ${worst.toFixed(4)} deg`);
  assert.ok(n > 50 && worst < 0.02);
});
test('time zones, including days when clocks change', () => {
  assert.equal(E.timeZone(52.37, 4.9), 'Europe/Amsterdam');
  const len = (y, m, d) => { const r = E.dayRange(y, m, d, 'Europe/Amsterdam'); return (r[1] - r[0]) / 3600000; };
  assert.deepEqual([len(2026, 3, 29), len(2026, 10, 25), len(2026, 12, 25)], [23, 25, 24]);
  assert.equal(new Date(E.localToUtc(2026, 7, 1, 12, 0, 'Asia/Kolkata')).toISOString(), '2026-07-01T06:30:00.000Z');
  assert.equal(E.timeStr(Date.UTC(2026, 6, 1, 6, 30), 'Asia/Kolkata'), '12:00');
});
test('equator equinox day is about 12h07', () => {
  const [a, b] = E.dayRange(2026, 3, 20, 'UTC'), e = E.events(a, b, P(0, 0));
  near(e.sunset - e.sunrise, 12 * 3600000 + 7 * 60000, 2);
});
test('height makes sunrise earlier and sunset later', () => {
  const [a, b] = E.dayRange(2026, 6, 1, 'UTC'), lo = E.events(a, b, P(0, 0)), hi = E.events(a, b, P(0, 0, 0, 828));
  assert.ok(lo.sunrise - hi.sunrise > 3 * 60000 && hi.sunset - lo.sunset > 3 * 60000);
  assert.equal(E.events(a, b, P(0, 0, 828, 0, true)).sunset, hi.sunset);
});
test('up flag agrees with rise and set, also at altitude', () => {
  for (const p of [P(52, 5), P(0, 0, 0, 828), P(-33, 151, 20, 11000), P(46, 8, 4000, 0, true)]) {
    const [a, b] = E.dayRange(2026, 5, 10, E.timeZone(p.lat, p.lon)), e = E.events(a, b, p);
    for (const [body, t, s] of [['Sun', e.sunrise, 1], ['Sun', e.sunset, -1], ['Moon', e.moonrise, 1], ['Moon', e.moonset, -1]]) {
      if (!t) continue;
      assert.equal(E.position(body, new Date(t + s * 4 * 60000), p).up, true, `${body} ${JSON.stringify(p)}`);
      assert.equal(E.position(body, new Date(t - s * 4 * 60000), p).up, false, `${body} ${JSON.stringify(p)}`);
    }
  }
});
test('polar day and night have no sunrise', () => {
  const [a, b] = E.dayRange(2026, 6, 21, 'UTC'), e = E.events(a, b, P(78, 15));
  assert.equal(e.sunrise, null); assert.equal(e.sunset, null);
});
test('moon phases', () => {
  assert.equal(E.moonPhase(new Date('2026-08-12T17:37Z')).name, 'New moon'); // total solar eclipse
  const f = E.moonPhase(new Date('2026-03-03T11:38Z')); // total lunar eclipse
  assert.equal(f.name, 'Full moon'); assert.ok(f.lit > 0.99);
});
test('projection', () => {
  const c = { heading: 90, pitch: 0, hfov: 90 };
  const m = E.project(90, 0, c, 400, 800); assert.deepEqual([m.x, m.y, m.front], [200, 400, true]);
  assert.ok(Math.abs(E.project(135, 0, c, 400, 800).x - 400) < 1e-6);
  assert.ok(E.project(90, 10, c, 400, 800).y < 400);
  assert.equal(E.project(270, 0, c, 400, 800).front, false);
  assert.ok(Math.abs(E.project(90, 30, { ...c, pitch: 30 }, 400, 800).y - 400) < 1e-6);
});
test('weather verdict', () => {
  assert.equal(E.skyVerdict({ low: 0, mid: 0, high: 10, code: 0 }).score < 25, true);
  assert.equal(E.skyVerdict({ low: 100, mid: 0, high: 0, code: 3 }).score, 100);
  assert.equal(E.skyVerdict({}), null);
});
test('Street View field of view matches measured images', () => {
  // [zoom, width, height, focal length in pixels measured by matching two views a known angle apart]
  for (const [z, w, h, f] of [[1, 393, 460, 230], [2, 393, 460, 394], [3, 393, 460, 787], [0, 393, 800, 401], [2, 393, 800, 401]]) {
    const got = w / 2 / Math.tan(E.streetViewFov(z, w, h) / 2 * RAD);
    assert.ok(Math.abs(got / f - 1) < 0.02, `zoom ${z}: ${got} vs ${f}`);
  }
});
