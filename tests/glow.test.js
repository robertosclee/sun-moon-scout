// The dark sky map: the numbers, and a few known places.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const G = require('../app/src/main/assets/www/glow.js'), DIR = path.join(__dirname, '../app/src/main/assets/www/dark');

// Reads a grey PNG of 1 or 8 bits.
function png(name) {
  const b = fs.readFileSync(path.join(DIR, name + '.png')), parts = []; let at = 8, w, h, bits;
  while (at < b.length) { const n = b.readUInt32BE(at), kind = b.toString('latin1', at + 4, at + 8), d = b.subarray(at + 8, at + 8 + n); if (kind === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); bits = d[8]; assert.equal(d[9], 0); } if (kind === 'IDAT') parts.push(d); at += n + 12; }
  const raw = zlib.inflateSync(Buffer.concat(parts)), row = Math.ceil(w * bits / 8), out = new Uint8Array(w * h); let up = new Uint8Array(row);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], q = Uint8Array.from(raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)));
    for (let i = 0; i < row; i++) { const a = i ? q[i - 1] : 0, c = i ? up[i - 1] : 0, b2 = up[i], p = a + b2 - c, pa = Math.abs(p - a), pb = Math.abs(p - b2), pc = Math.abs(p - c); q[i] += [0, a, b2, (a + b2) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b2 : c][f]; }
    for (let x = 0; x < w; x++) out[y * w + x] = bits === 8 ? q[x] : (q[x >> 3] >> (7 - (x & 7)) & 1) * 255; up = q;
  }
  return out;
}
G.source(async name => png(name));

test('light becomes a brightness and a class', () => {
  assert.equal(G.magnitude(0), 22); assert.ok(Math.abs(G.magnitude(1) - 21.25) < 0.01); assert.equal(G.classOf(22), 1); assert.equal(G.classOf(21), 4); assert.equal(G.classOf(17), 9);
  assert.ok(Math.abs(G.ratio(0)) < 1e-12 && Math.abs(G.ratio(255) - 50) < 1e-9); assert.ok(Math.abs(G.faintest(21.8) - 6.5) < 0.2);
});
test('known places', async () => {
  const mag = async (lat, lon) => (await G.at(lat, lon)).mag, near = (a, b, d) => assert.ok(Math.abs(a - b) < d, `${a} is not near ${b}`);
  near(await mag(40.75, -73.98), 18.3, 0.7); near(await mag(52.37, 4.89), 19.6, 0.5); near(await mag(28.76, -17.88), 21.9, 0.15); near(await mag(-24.63, -70.4), 21.9, 0.2);
  // Measured in America (Duriscoe and others, 2018): Lake Elsinore 5.1 and Rocky Mountain 0.14 times the natural sky.
  near(await mag(33.6216, -117.3632), G.magnitude(5.1), 0.4); near(await mag(40.4143, -105.724), G.magnitude(0.14), 0.15); near(await mag(-50, -140), 22, 0.001);
});
test('the nearest darker places get darker with the distance, on land', async () => {
  const list = await G.darker(52.373, 4.893); assert.ok(list.length >= 2);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].km > list[i - 1].km && list[i].klass < list[i - 1].klass);
  for (const x of list) assert.ok(x.lat > 51 && x.lat < 54 && x.lon < 8, `${x.lat}, ${x.lon}`);
});
