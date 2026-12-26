const test = require('node:test'), assert = require('node:assert');
const E = require('../app/src/main/assets/www/engine.js'), N = require('../app/src/main/assets/www/almanac.js');
const tz = 'Europe/Amsterdam', dam = { lat: 52.3731, lon: 4.8926, ground: 0, above: 2, seaView: false };
const day = (y, m, d) => E.dayRange(y, m, d, tz), hm = t => E.timeStr(t, tz);

test('twilights come in order and match a published table', () => {
  const t = N.twilights(day(2026, 12, 26), dam);
  const order = [t.astronomicalAm, t.nauticalAm, t.blueStartAm, t.civilAm, t.blueEndAm, t.goldenEndAm, t.goldenEndPm, t.blueEndPm, t.civilPm, t.blueStartPm, t.nauticalPm, t.astronomicalPm];
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.equal(hm(t.civilAm), '08:08'); assert.equal(hm(t.nauticalAm), '07:24');
});
test('day length: solstice, polar day and polar night', () => {
  const r = N.sunRow([2026, 12, 21], dam, tz);
  assert.ok(Math.abs(r.length / 60000 - 461.5) < 1 && Math.abs(r.change) < 15000);
  const north = { ...dam, lat: 78.22, lon: 15.63 };
  assert.equal(N.dayLength(day(2026, 6, 21), north), 86400000); assert.equal(N.dayLength(day(2026, 12, 21), north), 0);
});
test('moon phases and supermoon', () => {
  const list = N.moonPhases(Date.UTC(2026, 11, 20), 8), full = list.find(q => q.superMoon);
  assert.equal(new Date(full.t).toISOString().slice(0, 10), '2026-12-24'); assert.ok(full.km < N.SUPERMOON_KM);
});
test('the solar eclipse of 2 August 2027 is partial in Amsterdam', () => {
  const list = N.eclipsesHere(Date.UTC(2027, 6, 1), Date.UTC(2027, 8, 1), dam).filter(e => e.kind === 'solar');
  assert.equal(list.length, 1); assert.equal(list[0].type, 'partial'); assert.ok(list[0].covered > 0.2 && list[0].covered < 0.6);
});
test('a tilted phone projects the same as heading and pitch', () => {
  const r = Math.PI / 180, H = 200 * r, P = 25 * r;
  const basis = [[Math.cos(H), -Math.sin(H), 0], [-Math.sin(P) * Math.sin(H), -Math.sin(P) * Math.cos(H), Math.cos(P)], [Math.cos(P) * Math.sin(H), Math.cos(P) * Math.cos(H), Math.sin(P)]];
  for (const [az, alt] of [[200, 25], [185, 40], [220, 10]]) {
    const a = E.project(az, alt, { heading: 200, pitch: 25, hfov: 60 }, 400, 800), b = E.project(az, alt, { basis, hfov: 60 }, 400, 800);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6);
  }
});
