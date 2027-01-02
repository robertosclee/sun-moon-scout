const test = require('node:test'), assert = require('node:assert'), O = require('../app/src/main/assets/www/offline.js');
test('an area has the overview first and then the details from the middle outward', () => {
  const list = O.area(52.373, 4.893, 5), details = list.filter(q => q[0] === 14); assert.deepEqual(list[0], [0, 0, 0]); assert.ok(details.length >= 49 && details.length <= 81, String(details.length)); assert.deepEqual(details[0], [14, 8414, 5384]);
  for (let z = 0; z < 14; z++) assert.ok(list.some(q => q[0] === z)); assert.equal(new Set(list.map(String)).size, list.length); assert.ok(list.findIndex(q => q[0] === 14) > list.findLastIndex(q => q[0] === 13));
});
test('never more tiles than the source allows, and never outside the world', () => {
  for (const [lat, lon, km] of [[70, 20, 20], [0, 0, 20], [-45, 179.99, 10], [84, 0, 20]]) { const list = O.area(lat, lon, km); assert.ok(list.length <= 3000); for (const [z, x, y] of list) if (z === 14) assert.ok(x >= 0 && x < 16384 && y >= 0 && y < 16384); }
});
test('how far a part of the download reaches', () => {
  const all = O.area(52, 5, 10).length; assert.equal(O.reach(52, 5, 10, all), 10); assert.equal(O.reach(52, 5, 10, 5), 0); const half = O.reach(52, 5, 10, Math.round(all / 2)); assert.ok(half > 4 && half < 9, String(half)); assert.ok(O.inside({ lat: 52, lon: 5, km: 10 }, 52.05, 5.05) && !O.inside({ lat: 52, lon: 5, km: 10 }, 52.2, 5));
});
