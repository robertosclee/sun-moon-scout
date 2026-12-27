const test = require('node:test'), assert = require('node:assert'), C = require('../app/src/main/assets/www/photo.js');
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`), full = C.SENSORS.full;

test('depth of field of 85 mm at f/8 and 5 m matches published tables', () => {
  const r = C.sharpness(85, 8, 5, full); near(r.hyperfocal, 30.19, 0.01); near(r.near, 4.3, 0.01); near(r.far, 5.98, 0.01); near(r.total, 1.68, 0.01);
  assert.equal(C.sharpness(24, 8, 5, full).far, Infinity);
});
test('exposure: three stops of grey filter and a lower ISO', () => {
  const r = C.exposure({ f: 2.8, time: 30, iso: 3200 }, { f: 2.8, iso: 100, nd: 3 }); near(r.time, 7680, 1); near(r.ev, -6.91, 0.01);
  near(C.exposure({ f: 16, time: 1 / 125, iso: 100 }, { f: 8, iso: 100 }).time, 1 / 500, 1e-6);
});
test('picture angle, stars, trails and time-lapse', () => {
  const v = C.view(50, full); near(v.w, 39.6, 0.05); near(v.h, 27, 0.05); near(v.wide(10), 7.2, 1e-9);
  const s = C.stars(24, 2.8, full, 24, 0); near(s.pixel, 6, 0.01); near(s.npf, (35 * 2.8 + 180) / 24, 0.05); near(s.rule, 20.83, 0.01);
  near(C.trail(3600), 15.04, 0.01);
  const l = C.lapse(19800, 30, 25, 4); assert.equal(l.photos, 750); near(l.interval, 26.4, 0.01); near(l.gigabytes, 2.93, 0.01);
});
test('where to stand for the moon behind a building', () => {
  const r = C.behind(100, 5, 0.26); near(r.top, 1143, 1); near(r.same, 11018, 5);
  const p = C.travel({ lat: 52, lon: 5 }, 90, 1000); near(p.lat, 52, 1e-4); near(p.lon, 5.0146, 1e-4);
});
