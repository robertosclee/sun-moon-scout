const test = require('node:test'), assert = require('node:assert');
process.env.TZ = 'Europe/Amsterdam';
const { remindTimes } = require('../app/src/main/assets/www/almanac.js'), t = x => +new Date(x), list = (x, r) => remindTimes(t(x), r).map(q => new Date(q.at).toString().slice(4, 21));

test('a day comes at 8:00, and the time shortly before', () => {
  assert.deepEqual(list('2027-06-20T21:00', { days: [0, 1, 7], min: 60 }), ['Jun 13 2027 08:00', 'Jun 19 2027 08:00', 'Jun 20 2027 08:00', 'Jun 20 2027 20:00']);
});
test('an early morning is told the evening before, once', () => {
  assert.deepEqual(list('2027-06-20T05:20', { days: [0, 1], min: 30 }), ['Jun 19 2027 20:00', 'Jun 20 2027 04:50']);
  assert.equal(remindTimes(t('2027-06-20T05:20'), { days: [0], min: 0 })[0].days, 1);
});
test('"tomorrow" is not shown any more on the day itself, also when the clock changes', () => {
  const [q] = remindTimes(t('2027-03-28T15:00'), { days: [1], min: 0 });
  assert.equal(q.at, t('2027-03-27T08:00')); assert.equal(q.until, t('2027-03-28T00:00'));
});
test('nothing chosen, nothing sent', () => assert.deepEqual(remindTimes(t('2027-01-01T12:00'), { days: [], min: 0 }), []));
