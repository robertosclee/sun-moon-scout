const test = require('node:test'), assert = require('node:assert'), www = '../app/src/main/assets/www/';
const H = require(www + 'heavens.js'), REF = require('./heavens.json'), RAD = Math.PI / 180, P = (lat, lon) => ({ lat, lon, ground: 0, above: 0, seaView: false });
// The reference has no refraction, so only heights above 15 degrees are compared, with the small refraction there taken off.
const gap = (q, r) => { const alt = q.alt - 1.02 / Math.tan((r.alt + 10.3 / (r.alt + 5.11)) * RAD) / 60; return Math.acos(Math.min(1, Math.sin(alt * RAD) * Math.sin(r.alt * RAD) + Math.cos(alt * RAD) * Math.cos(r.alt * RAD) * Math.cos((q.az - r.az) * RAD))) / RAD; };

test('planets and stars match astropy', () => {
  let planet = 0, star = 0, n = 0;
  for (const r of REF) {
    if (r.alt < 15) continue; n++;
    const p = P(r.lat, r.lon), q = H.PLANETS.includes(r.name) ? H.planets(r.ms, p).find(x => x.name === r.name) : H.fixed(r.ms, p).stars.find(x => x.name === r.name);
    assert.ok(q, r.name); const d = gap(q, r); if (q.planet) planet = Math.max(planet, d); else star = Math.max(star, d);
  }
  console.log(`checked ${n}, planets ${planet.toFixed(4)}, stars ${star.toFixed(4)} deg`); assert.ok(n > 40 && planet < 0.02 && star < 0.03);
});
test('constellation lines run between stars, and every name is complete', () => {
  const f = H.fixed(Date.UTC(2026, 0, 1), P(0, 0)); assert.equal(new Set(f.figures.map(x => x.id)).size, 88); assert.ok(f.figures.every(x => x.en && x.nl));
  assert.ok(f.stars.length > 1500 && f.stars[0].name === 'Sirius' && f.lines.length > 80);
});
test('stars appear as it gets dark', () => {
  assert.ok(H.limit(5) < -5); assert.equal(H.limit(-30), 5); assert.ok(Math.abs(H.limit(-9) - 1.75) < 0.01); assert.ok(H.limit(-5) < H.limit(-7));
});
test('Polaris never sets in Amsterdam, and Sirius rises before it sets', () => {
  const t = Date.UTC(2026, 11, 27, 12), p = P(52.37, 4.89), stars = H.fixed(t, p).stars, polaris = stars.find(x => x.name === 'Polaris'), sirius = stars.find(x => x.name === 'Sirius');
  assert.ok(Math.abs(polaris.alt - 52.4) < 1); assert.deepEqual(H.next(polaris, t, p), { rise: null, set: null });
  const n = H.next(sirius, t, p); assert.ok(n.rise > t && n.set > n.rise && n.set - n.rise < 11 * 3600000 && n.set - n.rise > 8 * 3600000);
});
