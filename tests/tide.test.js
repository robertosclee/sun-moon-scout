const test = require('node:test'), assert = require('node:assert'), T = require('../app/src/main/assets/www/tide.js');
const HOUR = 3600000, START = Date.UTC(2026, 0, 1), RAD = Math.PI / 180;
// A made-up harbour: strength in metres and phase in degrees of some waves.
const WAVES = { M2: [0.9, 40], S2: [0.25, 80], N2: [0.14, 10], K2: [0.07, 75], K1: [0.08, 120], O1: [0.11, 200], P1: [0.03, 110], M4: [0.17, 30] };
const real = t => 0.05 + Object.entries(WAVES).reduce((a, [k, [h, g]]) => a + h * Math.cos((T.SPEEDS[k] * (t - START) / HOUR - g) * RAD), 0), times = Array.from({ length: 365 * 24 }, (_, i) => START + i * HOUR);

test('the waves are found back, with wind in the heights and gaps in the list', () => {
  const wind = i => 0.2 * Math.sin(i / 31.7) * Math.sin(i / 97.3), f = T.fit(times, times.map((t, i) => (i % 97 === 5 ? null : real(t) + wind(i))));
  for (const [k, [h]] of Object.entries(WAVES)) assert.ok(Math.abs(T.strength(f, k) - h) < 0.02, `${k}: ${T.strength(f, k)}`);
  for (let d = 400; d < 700; d += 7.3) { const t = START + d * 24 * HOUR; assert.ok(Math.abs(T.height(f, t) - real(t)) < 0.1); } assert.ok(f.share > 0.9 && f.error < 0.15);
});
test('a short list uses fewer waves, and a very short one none', () => {
  const few = T.fit(times.slice(0, 24 * 40), times.slice(0, 24 * 40).map(real)); assert.ok(few.names.includes('M2') && !few.names.includes('K2')); assert.equal(T.fit(times.slice(0, 48), times.slice(0, 48).map(real)), null);
});
test('high and low water, also from hourly heights', () => {
  const a = START + 40 * 24 * HOUR, b = a + 10 * 24 * HOUR, exact = T.turns(real, a, b), hourly = T.turns(T.curve(times, times.map(real)), a, b); assert.equal(exact.length, hourly.length); assert.ok(exact.length >= 38 && exact.length <= 40);
  exact.forEach((x, i) => { assert.equal(x.high, hourly[i].high); assert.ok(Math.abs(x.t - hourly[i].t) < 6 * 60000 && Math.abs(x.height - hourly[i].height) < 0.03, `${(x.t - hourly[i].t) / 60000}`); if (i) assert.notEqual(x.high, exact[i - 1].high); });
});
test('small wiggles do not count', () => {
  const f = t => Math.cos(2 * Math.PI * t / (12.4 * HOUR)) + 0.01 * Math.cos(2 * Math.PI * t / (1.1 * HOUR)), list = T.turns(f, 0, 5 * 24 * HOUR); assert.ok(list.length >= 19 && list.length <= 20); list.forEach((x, i) => { if (i) assert.notEqual(x.high, list[i - 1].high); });
});
test('a double low water counts once, with the lowest of the two', () => {
  const f = t => { const h = t / HOUR / 12.42 * 2 * Math.PI; return Math.cos(h) - 0.35 * Math.cos(2 * h) * 0.9 + 0.12 * Math.cos(3 * h + 0.6); }, list = T.turns(f, 0, 5 * 24 * HOUR); assert.ok(list.length >= 18 && list.length <= 20, String(list.length));
  for (const x of list.filter(q => !q.high)) { let low = 9; for (let t = x.t - 4 * HOUR; t < x.t + 4 * HOUR; t += 60000) low = Math.min(low, f(t)); assert.ok(Math.abs(low - x.height) < 0.01, `${low} ${x.height}`); }
});
test('no heights, no tide', () => { assert.deepEqual(T.turns(T.curve(times, times.map(() => null)), times[10], times[50]), []); });
