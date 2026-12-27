const test = require('node:test'), assert = require('node:assert'), www = '../app/src/main/assets/www/';
const O = require(www + 'outlook.js'), S = require(www + 'station.js'), E = require(www + 'engine.js'), REF = require('./station.json'), RAD = Math.PI / 180, DAY = 86400000;
const P = (lat, lon) => ({ lat, lon, ground: 0, above: 0, seaView: false }), near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`), cloud = (low, mid, high) => ({ low, mid, high, rain: 0 });

test('the space station is where skyfield puts it', () => {
  let worst = 0; for (const r of REF.list) { const q = S.follow(S.parse(REF.tle), P(r.lat, r.lon), -1.8)(r.ms); worst = Math.max(worst, Math.abs(q.alt - r.alt - 1.02 / Math.tan((r.alt + 10.3 / (r.alt + 5.11)) * RAD) / 60), Math.abs(((q.az - r.az + 540) % 360) - 180) * Math.cos(r.alt * RAD)); near(q.km, r.km, 3); }
  console.log(`checked ${REF.list.length}, worst ${worst.toFixed(3)} deg`); assert.ok(REF.list.length > 20 && worst < 0.2);
});
test('passes are at night, in sunlight, and a few minutes long', () => {
  const o = S.parse(REF.tle), from = S.epoch(o), p = P(40, -4), list = S.passes(S.STATIONS[0], o, p, from, 14); assert.ok(list.length > 3, list.length);
  for (const x of list) { assert.ok(E.position('Sun', new Date(x.start.t), p).alt < -3); assert.ok(x.peak.alt >= x.start.alt && x.start.alt > 9.5 && x.mag < 2 && x.mag > -5); const m = (x.end.t - x.start.t) / 60000; assert.ok(m > 0.6 && m < 8, m); }
  assert.equal(S.passes(S.STATIONS[0], o, p, from + 15 * DAY, 10).length, 0);
});
test('colourful sunsets need high clouds and an open way to the sun', () => {
  const open = [cloud(0, 0, 0), cloud(0, 0, 0), cloud(0, 0, 0)], good = O.colour(cloud(0, 30, 50), open), bare = O.colour(cloud(0, 0, 0), open), grey = O.colour(cloud(95, 80, 80), open), blocked = O.colour(cloud(0, 30, 50), [cloud(80, 0, 0), cloud(95, 80, 0), cloud(95, 80, 0)]);
  assert.ok(good.score > 80 && bare.score === 24 && grey.score < 10 && blocked.score < 30); assert.match(blocked.why, /toward the sun/); assert.match(bare.why, /clear/);
});
test('meteor showers peak on the known dates', () => {
  const list = O.showers(Date.UTC(2027, 0, 1), P(52, 5)), at = n => new Date(list.find(x => x.en === n).peak).toISOString().slice(0, 10);
  assert.equal(at('Perseids').slice(0, 7), '2027-08'); assert.ok(['12', '13'].includes(at('Perseids').slice(8))); assert.ok(['13', '14'].includes(at('Geminids').slice(8))); assert.ok(['03', '04'].includes(at('Quadrantids').slice(8)));
  const per = list.find(x => x.en === 'Perseids'); assert.ok(per.best.rate > 30 && per.best.rate < 100); assert.ok(E.position('Sun', new Date(per.best.t), P(52, 5)).alt < -10);
  assert.equal(O.showers(Date.UTC(2027, 0, 1), P(-60, 5)).find(x => x.en === 'Ursids').best, null);
});
test('northern lights: magnetic latitude and what it takes', () => {
  near(O.magnetic(52.4, 4.9), 48.7, 0.4); near(O.magnetic(69.6, 18.9), 67.2, 0.4); near(O.magnetic(-42.9, 147.3), -53.7, 0.6); near(O.magnetic(64.8, -147.7), 65.1, 0.4);
  assert.equal(O.lights(2, O.magnetic(69.6, 18.9)), 3); assert.equal(O.lights(3, 48.7), 0); assert.equal(O.lights(6, 48.7), 1); assert.equal(O.lights(8, 48.7), 2); assert.equal(O.lights(9, O.magnetic(10, 0)), 0);
  const a = O.kpList([['time_tag', 'kp', 'observed', 'noaa_scale'], ['2027-01-05 21:00:00', '7.33', 'predicted', 'G3']]), b = O.kpList([{ time_tag: '2027-01-05T21:00:00', kp: 7.33 }]); assert.deepEqual(a, b); assert.equal(a[0].t, Date.UTC(2027, 0, 5, 21));
  assert.equal(O.aurora(a, P(52.4, 4.9))[0].level, 2); assert.equal(O.aurora([{ t: Date.UTC(2027, 5, 21, 9), kp: 9 }], P(52.4, 4.9)).length, 0);
});
test('best moments: a clear week has golden hours, a grey one has none', () => {
  const p = P(52, 5), from = Date.UTC(2027, 7, 9, 22), days = Array.from({ length: 7 }, (_, i) => [from + i * DAY, from + (i + 1) * DAY]), clear = () => cloud(0, 0, 0), grey = () => cloud(100, 100, 100);
  const a = O.moments(days, p, clear, [], [], []), b = O.moments(days, p, grey, [], [], []); assert.equal(b.length, 0); assert.ok(a.some(x => x.kind === 'goldPm') && a.some(x => x.kind === 'meteors' && x.en === 'Perseids')); assert.ok(a.every((x, i) => !i || a[i - 1].t <= x.t));
});
