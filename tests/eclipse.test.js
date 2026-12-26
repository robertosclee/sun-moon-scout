const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const www = path.join(__dirname, '../app/src/main/assets/www'), X = require(path.join(www, 'eclipse.js')), A = require(path.join(www, 'lib/astronomy.js'));
const suns = X.solar(Date.UTC(2027, 0, 1), 4), sun = id => suns.find(e => e.id === id), near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} vs ${b}`);

test('longest darkness and path width match NASA', () => {
  // Published values: greatest duration in seconds and width in km.
  for (const [id, seconds, width] of [['sun2027-08-02', 383, 258], ['sun2028-07-22', 310, 230], ['sun2030-11-25', 224, 169]]) {
    const e = sun(id), p = X.path(e), i = p.line.reduce((b, q, k) => (Math.abs(q.t - e.peak) < Math.abs(p.line[b].t - e.peak) ? k : b), 0);
    assert.equal(e.kind, 'total'); near(e.greatest.length / 1000, seconds, 2); near(X.distance(p.left[i], p.right[i]), width, 5);
  }
});
test('one spot agrees with Astronomy Engine', () => {
  // The engine takes a slightly larger moon, which adds seconds near the edge of the path.
  for (const [id, lat, lon] of [['sun2027-08-02', 36.72, -4.42], ['sun2027-08-02', 52.37, 4.9], ['sun2028-01-26', 37.38, -5.97], ['sun2028-07-22', -33.87, 151.21]]) {
    const e = sun(id), q = X.local(e, lat, lon), r = A.SearchLocalSolarEclipse(new Date(e.peak - 864e5), new A.Observer(lat, lon, 0));
    assert.equal(q.kind, r.kind); near(q.begin, r.partial_begin.time.date.getTime(), 5000); near(q.max, r.peak.time.date.getTime(), 5000); near(q.covered, r.obscuration, 0.005);
    if (r.total_begin) near(q.length, r.total_end.time.date - r.total_begin.time.date, 12000);
  }
});
test('the nearest spot on the path sees it in full, and the wrong side of the world sees nothing', () => {
  const e = sun('sun2027-08-02'), n = X.nearest(e, { lat: 52.37, lon: 4.9 });
  assert.equal(X.local(e, n.lat, n.lon).kind, 'total'); assert.ok(n.km > 1700 && n.km < 2000 && n.az > 170 && n.az < 200);
  assert.equal(X.local(e, -40, -150).kind, 'none');
});
test('the world picture agrees with single spots', () => {
  const e = sun('sun2027-08-02'), g = X.world(e), m = a => Math.log(Math.tan(Math.PI / 4 + a * Math.PI / 360));
  for (const [lat, lon] of [[52.4, 4.9], [40, 20], [15, 80]]) near(g.data[Math.floor((1 - m(lat) / m(g.top)) / 2 * g.h) * g.w + Math.floor((lon + 180) / 360 * g.w)], X.local(e, lat, lon).covered, 0.03);
});
test('the drawing of a lunar eclipse starts when the shadow touches the moon', () => {
  const e = X.lunar(Date.UTC(2028, 11, 1), 0.2)[0], edge = t => { const q = X.look(e, t, 20, 60); return Math.hypot(q.x, q.y) - q.size; };
  assert.equal(e.kind, 'total'); near(edge(e.begin), 1, 0.05); near(edge(e.fullBegin), -1, 0.05);
});
test('every town in the list is inside its path', () => {
  const T = new Function(fs.readFileSync(path.join(www, 'towns.js'), 'utf8') + ';return TOWNS;')();
  for (const e of suns) for (const [name, , lat, lon] of T[e.id] || []) assert.equal(X.local(e, lat, lon).kind, e.kind, name);
});
