const test = require('node:test'), assert = require('node:assert'), www = '../app/src/main/assets/www/', S = require(www + 'shade.js'), E = require(www + 'engine.js');
const P = { lat: 52, lon: 0, ground: 0, above: 0 }, DAY = [Date.UTC(2027, 2, 20), Date.UTC(2027, 2, 21)], near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`), hours = l => l.reduce((a, x) => a + x[1] - x[0], 0) / 3600000;
const box = (x1, y1, x2, y2, high) => ({ high, rings: [[[x1, y1], [x2, y1], [x2, y2], [x1, y2]]] });

test('a wall stands as high as it should, in the right directions', () => {
  const line = S.skyline([box(-10, 20, 10, 30, 21)], 1); near(line[0], 45, 0.01); near(line[40], Math.atan(20 / (20 / Math.cos(20 * Math.PI / 180))) * 180 / Math.PI, 0.05); assert.equal(line[360], -90); assert.equal(line[70], -90);
  const south = S.skyline([box(-10, -30, 10, -20, 21)], 1); near(south[360], 45, 0.01); assert.equal(south[0], -90);
});
test('open ground has sun all day, a high wall in the south takes the middle of it', () => {
  const p = P, open = S.day(S.around([], { high: 0.5, things: [] }), ...DAY, p); near(hours(open), 12.2, 0.2);
  const tree = { high: 0.5, things: [{ az: 180, far: 10, high: 30, wide: 10 }] }, line = S.around([], tree), l = S.day(line, ...DAY, p); assert.equal(l.length, 2); near(E.position('Sun', new Date(l[0][1]), p).az, 180 - Math.atan(0.5) * 180 / Math.PI, 1.5);
});
test('a window sees only its own side, and starts at the outer wall', () => {
  const house = [box(-5, -4, 5, 6, 9)], south = { window: true, face: 180, high: 1.5, things: [] }; const at = S.outside(house, 180); near(at[1], -4.3, 1e-9); near(at[0], 0, 1e-9); assert.ok(S.within(house[0]));
  const line = S.around(house, south); assert.equal(line[0], 90); assert.equal(line[360], -90); const n = S.day(S.around(house, { ...south, face: 0 }), ...DAY, P); assert.equal(n.length, 0); near(hours(S.day(line, ...DAY, P)), 12, 0.4);
  assert.equal(S.day(S.around(house, { high: 1, things: [] }), ...DAY, P).length, 0); near(S.outside([...house, box(-8, -9, 8, 3, 6)], 180)[1], -9.3, 1e-9);
});
test('the year has a column of quarters for each day', () => { const c = S.column(S.around([], { high: 1, things: [] }), DAY, P); assert.equal(c.slots.length, 96); near(c.sun, 12.2, 0.4); assert.equal(c.slots[0], S.NIGHT); assert.equal(c.slots[48], S.SUN); });
