// Saved dates: a moment and its place, with a name and a note. The star in the time bar saves the moment on the screen.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine, P = Prefs, DAY = 86400000, { s, store } = App, { h, button, note, num, coords } = App.ui;
  let list = store.get('dates') || [], editing = null;
  const zone = d => P.zoneFor(E.timeZone(d.lat, d.lon)), same = (a, b) => Math.floor(a.t / 60000) === Math.floor(b.t / 60000) && Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lon - b.lon) < 1e-4;
  const saved = () => list.find(d => same(d, s)), where = d => d.place || coords(d.lat, d.lon);
  const dayOf = d => new Intl.DateTimeFormat(T.locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: zone(d) }).format(d.t), when = d => `${dayOf(d)}, ${P.time(d.t, zone(d))}`;
  // Whole calendar days in the time zone of the place, so tomorrow morning is 1 day away.
  function away(d) { const day = t => Date.parse(E.dateStr(t, zone(d))), n = Math.round((day(d.t) - day(Date.now())) / DAY), x = Math.abs(n).toLocaleString(T.locale); return n === 0 ? T('Today') : n === 1 ? T('Tomorrow') : n > 1 ? T('In {0} days', x) : n === -1 ? T('Yesterday') : T('{0} days ago', x); }
  function keep() { list.sort((a, b) => a.t - b.t); store.set('dates', list); star(); App.ui.redraw(true); }
  function star() { const on = !!saved(), b = $('star'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }

  // The dialog is for a new date and for changing one. suggestion: a name to start with.
  function edit(d, suggestion) {
    editing = d && list.includes(d) ? d : null; const x = d || { t: s.t, lat: s.lat, lon: s.lon, ground: s.ground, above: s.above, seaView: s.seaView, place: s.name, name: suggestion || '', note: '' }, dlg = $('dateDialog');
    $('dateTitle').textContent = T(editing ? 'Saved date' : 'Save this date'); $('dateWhen').textContent = when(x); $('dateWhere').textContent = where(x); $('dateName').value = x.name; $('dateNote').value = x.note; $('dateDelete').hidden = !editing;
    dlg.returnValue = ''; dlg.showModal();
    dlg.onclose = () => {
      if (dlg.returnValue === 'delete') { list = list.filter(q => q !== editing); keep(); App.toast(T('Removed.')); }
      if (dlg.returnValue !== 'save') return;
      x.name = $('dateName').value.trim(); x.note = $('dateNote').value.trim(); if (!editing) list.push(x); keep(); if (!editing) App.toast(T('Saved. You find it under Data, Dates.'));
    };
  }
  $('star').onclick = () => edit(saved());
  App.saveDate = name => edit(saved(), name);

  function open(d) { Object.assign(s, { ground: d.ground, above: d.above, seaView: d.seaView }); App.go(d.lat, d.lon, d.place); App.setTime(d.t); App.setView('map'); }
  const send = o => (window.appNative ? window.appNative.postMessage(JSON.stringify(o)) : App.toast(T('This works only in the Android app.')));
  const text = d => [d.name, when(d) + ` (${zone(d).replace(/_/g, ' ')})`, where(d), d.note, `https://www.google.com/maps/search/?api=1&query=${d.lat.toFixed(5)},${d.lon.toFixed(5)}`].filter(Boolean).join('\n');
  function card(d) {
    const sky = b => { const q = E.position(b, new Date(d.t), d); return `${T(b)} ${num(q.alt, 0)}°, ${T.dir(E.compass(P.az(q.az)))}`; };
    return h('div', 'card saved', button('open', () => open(d), h('span', '', h('b', '', document.createTextNode(d.name || dayOf(d))), document.createTextNode(when(d)), h('small', '', document.createTextNode(where(d))), d.note && h('small', 'say', document.createTextNode(d.note)), h('small', '', document.createTextNode(`${sky('Sun')} · ${sky('Moon')}`))), h('em', '', document.createTextNode(away(d)))),
      h('div', 'row', button('', () => edit(d), 'Edit'), button('', () => send({ cmd: 'shareText', text: text(d) }), 'Share'), button('', () => send({ cmd: 'calendar', title: d.name || where(d), begin: d.t, end: d.t + 3600000, place: where(d), text: text(d) }), 'Calendar')));
  }
  App.addPage('dates', { name: 'Dates', draw(box) {
    const now = Date.now(), next = list.filter(d => d.t >= now), past = list.filter(d => d.t < now).reverse();
    box.append(h('div', 'row', button('primary', () => edit(saved()), 'Save the date and place on the screen')));
    if (!list.length) box.append(note('None yet. Choose a date, time and place, then tap the star at the bottom of the screen.'));
    if (next.length) box.append(h('h2', '', 'Coming up'), ...next.map(card));
    if (past.length) box.append(h('h2', '', 'Past dates'), ...past.map(card));
    if (list.length) box.append(note('Tap a date to go back to that moment and place. Times are local to the place. The list is kept on this phone.'));
  } }, 'places');
  App.watchers.push({ time: star, prefs: star });
})();
