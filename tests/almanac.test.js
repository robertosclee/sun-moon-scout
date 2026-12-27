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

test('the fast year for the charts agrees with the exact search', () => {
  for (const [lat, lon, tz] of [[52.37, 4.89, 'Europe/Amsterdam'], [-33.87, 151.2, 'Australia/Sydney'], [1.35, 103.8, 'Asia/Singapore'], [64.1, -21.9, 'Atlantic/Reykjavik']]) {
    const p = { lat, lon, ground: 0, above: 0 }, list = N.yearSun(2027, p, tz);
    assert.equal(list.length, 365);
    for (let i = 3; i < 365; i += 13) {
      const r = list[i], d = E.dayRange(...r.d, tz), e = E.events(d[0], d[1], p, true); if (!e.sunrise || !e.sunset) continue;
      const minute = t => { const o = E.parts(new Date(t), tz); return o.hour * 60 + o.minute + o.second / 60; }, off = (a, b) => Math.abs(((a - b + 2160) % 1440) - 720);
      assert.ok(off(r.noon - r.up, minute(e.sunrise)) < 2.5 && off(r.noon + r.up, minute(e.sunset)) < 2.5, `${tz} ${r.d}: ${r.noon - r.up} ${minute(e.sunrise)}, ${r.noon + r.up} ${minute(e.sunset)}`);
      assert.ok(Math.abs(r.rise - E.position('Sun', new Date(e.sunrise), p).az) < 0.6);
    }
  }
  const polar = N.yearSun(2027, { lat: 78.2, lon: 15.6, ground: 0, above: 0 }, 'Arctic/Longyearbyen');
  assert.equal(polar[171].length, 1440); assert.equal(polar[354].length, 0);
});
test('overhead points and covered discs', () => {
  const t = Date.UTC(2027, 7, 2, 10, 7), s = N.overhead('Sun', t), p = { lat: s.lat, lon: s.lon, ground: 0, above: 0 };
  assert.ok(E.position('Sun', new Date(t), p).alt > 89.8);
  const m = N.overhead('Moon', t); assert.ok(E.position('Moon', new Date(t), { ...p, lat: m.lat, lon: m.lon }).alt > 89.7);
  assert.equal(N.overlap(2.1, 1), 0); assert.equal(N.overlap(0, 1.02), 1); assert.ok(Math.abs(N.overlap(0, 0.9) - 0.81) < 1e-9); assert.ok(Math.abs(N.overlap(1, 1) - 0.391) < 0.001);
});
