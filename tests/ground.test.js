const test = require('node:test'), assert = require('node:assert'), www = '../app/src/main/assets/www/';
const G = require(www + 'ground.js'), A = require(www + 'align.js'), E = require(www + 'engine.js'), RAD = Math.PI / 180;
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`), P = (lat, lon) => ({ lat, lon, ground: 0, above: 0, seaView: false });
// Tiles of a made-up land: height(lat, lon) in metres.
const land = height => async (z, x, y) => {
  const out = new Uint8Array(256 * 256 * 4), n = 2 ** z;
  for (let j = 0; j < 256; j++) { const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (j + 0.5) / 256) / n))) / RAD; for (let i = 0; i < 256; i++) { const h = height(lat, (x + (i + 0.5) / 256) / n * 360 - 180) + 32768, k = (j * 256 + i) * 4; out[k] = h >> 8; out[k + 1] = h & 255; out[k + 2] = (h % 1) * 256; } }
  return out;
};

test('distance and direction go there and back', () => {
  const a = { lat: 46.686, lon: 7.863 }, b = G.travel(a, 123, 20000), q = G.toward(a, b); near(q.az, 123, 0.001); near(q.metres, 20000, 0.1);
});
test('flat land leaves the horizon alone', async () => {
  const p = P(52, 5), line = await G.skyline(land(() => 10), p, 0); assert.equal(line.length, 720); assert.ok(Math.max(...line) < 0);
  const t = Date.UTC(2026, 2, 20), e = E.events(t, t + 86400000, p), v = G.visible(line, 'Sun', t, t + 86400000, p); assert.equal(v.length, 1); near(v[0][0], e.sunrise, 45000); near(v[0][1], e.sunset, 45000);
});
test('a ridge to the east delays the sunrise until the sun has its height', async () => {
  const p = P(46, 8), line = await G.skyline(land((lat, lon) => (lon > 8.2 && lon < 8.3 ? 2000 : 0)), p, 0), d = G.toward(p, { lat: 46, lon: 8.2 }).metres;
  near(G.at(line, 90), Math.atan2(2000 - 5, d) / RAD, 0.2); assert.ok(G.at(line, 270) < 0);
  const t = Date.UTC(2026, 2, 20), [[from]] = G.visible(line, 'Sun', t, t + 86400000, p), q = E.position('Sun', new Date(from), p); near(q.alt + q.radius, G.at(line, q.az), 0.02); assert.ok(from > E.events(t, t + 86400000, p).sunrise + 20 * 60000);
});
test('alignments: the disc is behind the top, and walking aside corrects the rest', () => {
  const p = P(52, 5), to = G.travel(p, 235, 1500), view = A.look(p, 2, to, 0, 100); near(view.top, 3.73, 0.02);
  const start = Date.UTC(2026, 0, 1), found = [...A.find('Sun', p, view, 'middle', start, start + 365 * 86400000)].filter(Boolean); assert.ok(found.length > 3 && found.length < 20, found.length);
  for (const f of found) {
    const q = E.position('Sun', new Date(f.t), p); near(q.alt, view.top, 0.01); assert.ok(!f.rising);
    const moved = G.travel(p, (view.az + 90) % 360, f.move), again = A.look(moved, 2, to, 0, 100); near(again.az, q.az, 0.03);
  }
  const moon = [...A.find('Moon', p, view, 'on', start, start + 365 * 86400000)].filter(Boolean); assert.ok(moon.length >= 2); for (const f of moon) { const q = E.position('Moon', new Date(f.t), p); near(q.alt - q.radius, view.top, 0.01); }
});
test('where to stand puts the building in front of the sun', () => {
  const to = P(52, 5), q = E.position('Sun', new Date(Date.UTC(2026, 5, 21, 18)), to), at = A.stand(to, 60, q, 'middle'), view = A.look(at, 1.6, to, 0, 60); near(view.az, q.az, 0.02); near(view.top, q.alt, 0.02);
  assert.equal(A.stand(to, 60, { az: 0, alt: -1, radius: 0.26 }, 'middle'), null);
});
