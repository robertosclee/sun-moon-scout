// Saved dates: a moment and its place, with a name and a note. The star in the time bar saves the moment on the screen.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine, P = Prefs, DAY = 86400000, { s, store } = App, { h, button, note, num, coords } = App.ui;
  let list = store.get('dates') || [], editing = null;
  const zone = d => P.zoneFor(E.timeZone(d.lat, d.lon)), same = (a, b) => Math.floor(a.t / 60000) === Math.floor(b.t / 60000) && Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lon - b.lon) < 1e-4;
  // What to send a notification for: days before (0 is the day itself) and minutes before the time (0: none). The last choice is offered for the next date.
  const STANDARD = { days: [0], min: 60 }, usual = () => store.get('remind') || STANDARD, MINUTES = [0, 5, 10, 15, 30, 60, 120, 180, 360], before = m => (m < 60 ? T('{0} minutes', m) : m === 60 ? T('1 hour') : T('{0} hours', m / 60));
  const native = window.appReminders, notify = o => native && native.postMessage(JSON.stringify(o)); let allowed = null;
  const saved = () => list.find(d => same(d, s)), where = d => d.place || coords(d.lat, d.lon);
  const dayOf = d => new Intl.DateTimeFormat(T.locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: zone(d) }).format(d.t), when = d => `${dayOf(d)}, ${P.time(d.t, zone(d))}`;
  const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone, whenIn = (t, tz) => `${new Intl.DateTimeFormat(T.locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz }).format(t)}, ${P.time(t, tz)}`;
  // Whole calendar days in the time zone of the place, so tomorrow morning is 1 day away.
  function away(d) { const day = t => Date.parse(E.dateStr(t, zone(d))), n = Math.round((day(d.t) - day(Date.now())) / DAY), x = Math.abs(n).toLocaleString(T.locale); return n === 0 ? T('Today') : n === 1 ? T('Tomorrow') : n > 1 ? T('In {0} days', x) : n === -1 ? T('Yesterday') : T('{0} days ago', x); }
  function keep() { list.sort((a, b) => a.t - b.t); store.set('dates', list); star(); plan(); App.ui.redraw(true); }
  function star() { const on = !!saved(), b = $('star'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }

  // The dialog is for a new date and for changing one. suggestion: a name to start with.
  function edit(d, suggestion) {
    editing = d && list.includes(d) ? d : null; const x = d || { t: s.t, lat: s.lat, lon: s.lon, ground: s.ground, above: s.above, seaView: s.seaView, place: s.name, name: suggestion || '', note: '' }, dlg = $('dateDialog');
    $('dateTitle').textContent = T(editing ? 'Saved date' : 'Save this date'); $('dateWhen').textContent = when(x); $('dateWhere').textContent = where(x); $('dateName').value = x.name; $('dateNote').value = x.note; $('dateDelete').hidden = !editing;
    const r = x.remind || (editing ? STANDARD : usual()); for (const c of dlg.querySelectorAll('[data-days]')) c.checked = r.days.includes(+c.dataset.days);
    $('dateBefore').replaceChildren(...MINUTES.map(m => { const o = document.createElement('option'); o.value = m; o.textContent = m ? before(m) : T('Off'); o.selected = m === r.min; return o; })); $('dateRemind').hidden = x.t < Date.now();
    dlg.returnValue = ''; dlg.showModal();
    dlg.onclose = () => {
      if (dlg.returnValue === 'delete') { list = list.filter(q => q !== editing); keep(); App.toast(T('Removed.')); }
      if (dlg.returnValue !== 'save') return;
      x.name = $('dateName').value.trim(); x.note = $('dateNote').value.trim(); if (!editing) list.push(x);
      if (!$('dateRemind').hidden) { x.remind = { days: [...dlg.querySelectorAll('[data-days]')].filter(c => c.checked).map(c => +c.dataset.days), min: +$('dateBefore').value }; store.set('remind', x.remind); if (x.remind.days.length || x.remind.min) notify({ cmd: 'ask' }); }
      keep(); if (!editing) App.toast(T('Saved. The bookmark at the top brings you back to it.'));
    };
  }
  $('star').onclick = () => edit(saved());
  App.saveDate = name => edit(saved(), name);

  function open(d) { Object.assign(s, { ground: d.ground, above: d.above, seaView: d.seaView }); App.go(d.lat, d.lon, d.place); App.setTime(d.t); App.setView('map'); }
  const send = o => (window.appNative ? window.appNative.postMessage(JSON.stringify(o)) : App.toast(T('This works only in the Android app.')));
  const text = d => [d.name, when(d) + ` (${P.zoneText(d.t, zone(d))})`, where(d), d.note, App.moment(d.t, d.lat, d.lon)].filter(Boolean).join('\n');
  // ---- Notifications ----
  const key = d => `${d.t}|${d.lat}|${d.lon}`;
  function plan() {
    if (!native) return; const now = Date.now(), out = [];
    for (const d of list) {
      if (d.t <= now) continue; const r = d.remind || STANDARD, title = d.name || T('Saved date'), about = `${when(d)}\n${where(d)}${zone(d) === HERE ? '' : '\n' + T('On this phone: {0}', whenIn(d.t, HERE))}${d.note ? '\n' + d.note : ''}`;
      for (const at of Almanac.remindTimes(d.t, r)) if (at.at > now) out.push({ at: at.at, until: at.until, key: key(d), title, text: `${at.days == null ? T('In {0}', before(at.min)) : at.days === 0 ? T('Today') : at.days === 1 ? T('Tomorrow') : T('In {0} days', at.days)}: ${about}` });
    }
    notify({ cmd: 'set', list: [...out, ...(App.alertList || (store.get('alertList') || []).filter(x => x.at > now))], channel: T('Saved dates') });
  }
  App.planReminders = () => { store.set('alertList', App.alertList); plan(); };
  window.openDate = k => { if (k.startsWith('text|')) return App.openText(k.slice(5)); if (k.startsWith('go|')) { document.querySelectorAll('dialog[open]').forEach(x => x.close()); return App.openAlert(k); } const d = list.find(q => key(q) === k); if (d) { document.querySelectorAll('dialog[open]').forEach(x => x.close()); open(d); } };
  if (native) { native.onmessage = e => { const now = JSON.parse(e.data).allowed; if (now !== allowed) { allowed = now; App.ui.redraw(true); } }; notify({ cmd: 'state' }); }
  const bell = d => { const r = d.remind || STANDARD, parts = [...r.days.slice().sort((a, b) => b - a).map(n => T(n === 7 ? 'A week before' : n === 1 ? 'The day before' : 'On the day')), r.min ? T('{0} before', before(r.min)) : '']; return parts.filter(Boolean).join(' · ') || T('No notification'); };
  function card(d) {
    const sky = b => { const q = E.position(b, new Date(d.t), d); return `${T(b)} ${num(q.alt, 0)}°, ${T.dir(E.compass(P.az(q.az)))}`; };
    return h('div', 'card saved', button('open', () => open(d), h('span', '', h('b', '', document.createTextNode(d.name || dayOf(d))), document.createTextNode(when(d)), h('small', '', document.createTextNode(P.zoneText(d.t, zone(d)))), h('small', '', document.createTextNode(where(d))), d.note && h('small', 'say', document.createTextNode(d.note)), h('small', '', document.createTextNode(`${sky('Sun')} · ${sky('Moon')}`)), d.t > Date.now() && h('small', 'bell', document.createTextNode('🔔 ' + bell(d)))), h('em', '', document.createTextNode(away(d)))),
      h('div', 'row', button('', () => edit(d), 'Edit'), button('', () => send({ cmd: 'shareText', text: text(d) }), 'Share'), button('', () => send({ cmd: 'calendar', title: d.name || where(d), begin: d.t, end: d.t + 3600000, place: where(d), text: text(d) }), 'Calendar')));
  }
  // ---- The bookmark at the top: one tap to a saved place or date ----
  function openSaved() {
    const box = $('savedList'), now = Date.now(), places = App.places(), dates = [...list.filter(d => d.t >= now), ...list.filter(d => d.t < now).reverse()]; box.textContent = '';
    const row = (go, name, more, side) => button('', () => { $('saved').close(); const v = s.view; go(); App.setView(App.paged(v) ? 'map' : v); }, h('span', '', h('b', '', document.createTextNode(name)), h('small', '', document.createTextNode(more))), side && h('em', '', document.createTextNode(side)));
    if (places.length) box.append(h('h2', '', 'Places'), ...places.map(p => row(() => { Object.assign(s, { ground: p.ground, above: p.above, seaView: p.seaView }); App.go(p.lat, p.lon, p.name); }, p.name, coords(p.lat, p.lon))));
    if (dates.length) box.append(h('h2', '', 'Dates'), ...dates.map(d => row(() => open(d), d.name || dayOf(d), `${when(d)} · ${where(d)}`, away(d))));
    if (!places.length && !dates.length) box.append(note('Nothing saved yet. Save this place or this date with the buttons below, and jump back to it from here.'));
    box.querySelectorAll('button').forEach(b => { b.type = 'button'; }); $('saved').showModal(); $('saved').scrollTop = 0;
  }
  $('openSaved').onclick = openSaved;
  $('savedPlace').onclick = () => { $('saved').close(); App.savePlace(); }; $('savedDate').onclick = () => { $('saved').close(); edit(saved()); };

  App.addPage('dates', { name: 'Dates', draw(box) {
    const now = Date.now(), next = list.filter(d => d.t >= now), past = list.filter(d => d.t < now).reverse();
    box.append(h('div', 'row', button('primary', () => edit(saved()), 'Save the date and place on the screen')));
    if (allowed === false && next.length) box.append(note('Notifications are off for this app, so you get none for your dates.'), h('div', 'row', button('primary', () => notify({ cmd: 'settings' }), 'Turn on notifications')));
    if (!list.length) box.append(note('None yet. Choose a date, time and place, then tap the star at the bottom of the screen.'));
    if (next.length) box.append(h('h2', '', 'Coming up'), ...next.map(card));
    if (past.length) box.append(h('h2', '', 'Past dates'), ...past.map(card));
    if (list.length) box.append(note('Tap a date to go back to that moment and place. Times are local to the place. The list is kept on this phone.'));
    if (native && next.length) box.append(h('div', 'row', button('', () => { if (!allowed) return notify({ cmd: 'ask' }); const d = next[0]; notify({ cmd: 'test', title: d.name || T('Saved date'), text: `${away(d)}: ${when(d)}\n${where(d)}`, key: key(d) }); }, 'Show an example notification')), note('A notification for a day comes at 8 in the morning. If it starts before 9, you get it the evening before.'));
  } }, 'places');
  App.watchers.push({ time: star, prefs: () => { star(); plan(); } }); plan();
  const start = /^#date=(.+)/.exec(location.hash); if (start) { history.replaceState(null, '', location.pathname); addEventListener('DOMContentLoaded', () => openDate(decodeURIComponent(start[1]))); }
})();
