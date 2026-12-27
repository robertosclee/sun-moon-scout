const test = require('node:test'), assert = require('node:assert'), S = require('../app/src/main/assets/www/solar.js'), E = require('../app/src/main/assets/www/engine.js');
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`);

test('sun direction agrees with the precise one', () => {
  for (const [lat, lon] of [[52, 5], [-34, 151], [0, -78]]) for (const t of [Date.UTC(2025, 0, 10, 9), Date.UTC(2025, 5, 21, 15), Date.UTC(2025, 9, 3, 22)]) {
    const day = Math.floor((t - Date.UTC(2025, 0, 1)) / 86400000) + 1, v = S.sun(day, new Date(t).getUTCHours(), lat, lon), q = E.position('Sun', new Date(t), { lat, lon, ground: 0, above: 0 }), a = q.alt * Math.PI / 180, z = q.az * Math.PI / 180;
    if (q.alt > 5) near(v[0] * Math.cos(a) * Math.sin(z) + v[1] * Math.cos(a) * Math.cos(z) + v[2] * Math.sin(a), 1, 0.0001);
  }
});
test('best direction is toward the equator, steeper further from it and in winter', () => {
  const at = (lat, lon) => S.place(S.clear(lat, lon), lat, lon), north = at(52, 5), top = north.best(), south = at(-34, 151).best(), tropic = at(5, 0).best();
  near(top.az, 180, 3); assert.ok(south.az < 4 || south.az > 356); assert.ok(top.tilt > south.tilt && south.tilt > tropic.tilt);
  assert.ok(north.best(north.warm).tilt < top.tilt && north.best(north.cold).tilt > top.tilt); near(north.year(90, 35), north.year(270, 35), 0.02 * top.kwh);
});
test('hourly weather: level panels get exactly what falls on level ground', () => {
  const time = [], direct_normal_irradiance = [], diffuse_radiation = []; let sum = 0;
  for (let t = Date.UTC(2025, 0, 1); t < Date.UTC(2026, 0, 1); t += 3600000) { const h = new Date(t).getUTCHours(), on = h >= 10 && h < 14; time.push(t / 1000 + 3600); direct_normal_irradiance.push(0); diffuse_radiation.push(on ? 200 : 0); sum += on ? 0.2 : 0; }
  const p = S.place(S.climate({ time, direct_normal_irradiance, diffuse_radiation }, 52, 5), 52, 5); near(p.year(0, 0) / S.YIELD, sum, sum * 0.002); near(p.year(180, 90) / S.YIELD, sum * (0.5 + 0.2 / 2), sum * 0.002);
});
test('direct light on a panel', () => { near(S.catches({ az: 180, alt: 55 }, 180, 35), 1, 1e-9); assert.equal(S.catches({ az: 0, alt: 10 }, 180, 60), 0); near(S.catches({ az: 90, alt: 30 }, 0, 0), 0.5, 1e-9); });
