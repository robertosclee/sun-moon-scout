// The calendar to choose a date. Android's own one always starts the week as the phone does.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine, P = Prefs, { s } = App, { h, button } = App.ui, FIRST = 1900, LAST = 2100, DAY = 86400000;
  let year = 0, month = 0; const two = (o, t) => new Intl.DateTimeFormat(T.locale, { ...o, timeZone: 'UTC' }).format(t);
  App.weekDays = () => Array.from({ length: 7 }, (_, i) => two({ weekday: 'short' }, Date.UTC(2024, 0, 7 + P.firstDay() + i))); // 7 January 2024 was a Sunday
  App.daysBefore = first => (new Date(first).getUTCDay() - P.firstDay() + 7) % 7; // empty places before the first day of a month
  function pick(y, m, d) { $('pickDate').close(); App.setDate(y, m, d); }
  function draw() {
    const first = Date.UTC(year, month - 1, 1), count = new Date(Date.UTC(year, month, 0)).getUTCDate(), on = E.parts(new Date(s.t), s.tz), now = E.parts(new Date(), s.tz), grid = $('pickDays'), same = (o, d) => o.year === year && o.month === month && o.day === d; grid.textContent = '';
    for (const d of App.weekDays()) grid.append(h('small', '', document.createTextNode(d))); for (let i = App.daysBefore(first); i > 0; i--) grid.append(h('span'));
    for (let d = 1; d <= count; d++) { const b = button(same(on, d) ? 'sel' : same(now, d) ? 'now' : '', () => pick(year, month, d), document.createTextNode(d)); b.type = 'button'; b.setAttribute('aria-label', two({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, first + (d - 1) * DAY)); if (same(on, d)) b.setAttribute('aria-current', 'date'); grid.append(b); }
    $('pickMonth').value = month; $('pickYear').value = year; $('pickBack').disabled = year === FIRST && month === 1; $('pickNext').disabled = year === LAST && month === 12;
  }
  const step = n => { const k = year * 12 + month - 1 + n; year = Math.floor(k / 12); month = k % 12 + 1; draw(); };
  $('datePill').onclick = () => { const o = E.parts(new Date(s.t), s.tz); ({ year, month } = o); $('pickMonth').textContent = ''; for (let m = 1; m <= 12; m++) { const q = h('option', '', document.createTextNode(two({ month: 'long' }, Date.UTC(2024, m - 1, 1)))); q.value = m; $('pickMonth').append(q); } draw(); $('pickDate').showModal(); };
  $('pickBack').onclick = () => step(-1); $('pickNext').onclick = () => step(1); $('pickMonth').onchange = e => { month = +e.target.value; draw(); };
  $('pickYear').onchange = e => { const y = Math.round(+e.target.value); if (y) year = Math.max(FIRST, Math.min(LAST, y)); draw(); };
  $('pickToday').onclick = () => { const o = E.parts(new Date(), s.tz); pick(o.year, o.month, o.day); };
})();
