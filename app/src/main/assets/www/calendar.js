// Puts moments in the calendar of the phone, with a reminder. App.toCalendar(list): [{t, end, title, text, place, lat, lon}].
(function () {
  'use strict';
  const $ = id => document.getElementById(id), P = Prefs, E = Engine, MIN = 60000, DAY = 1440 * MIN, { s, store } = App, { h, coords } = App.ui;
  const native = window.appCalendar, BEFORE = [[-1, 'No notification'], [0, 'At the time'], [10, 10], [30, 30], [60, 60], [120, 120], [1440, 'The day before'], [10080, 'A week before']];
  let events = [], asked = null, times = new Set();
  const ask = o => new Promise(done => { asked = done; native.postMessage(JSON.stringify(o)); });
  if (native) native.onmessage = e => { const f = asked; asked = null; if (f) f(JSON.parse(e.data)); };
  const zone = e => P.zoneFor(E.timeZone(e.lat, e.lon)), when = e => `${new Intl.DateTimeFormat(T.locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: zone(e) }).format(e.t)}, ${P.time(e.t, zone(e))}`;
  // The calendar app itself, for a phone where this app may not write in the calendar. It takes one event at a time.
  const byHand = e => { if (window.appNative) window.appNative.postMessage(JSON.stringify({ cmd: 'calendar', title: e.title, begin: e.t, end: e.end, place: e.place, text: e.text })); else App.toast(T('This works only in the Android app.')); };
  const text = e => [e.text, `${P.zoneText(e.t, zone(e))}`, App.moment(e.t, e.lat, e.lon)].filter(Boolean).join('\n');

  // few: how many are chosen at the start, when it is not all of them.
  App.toCalendar = async (list, few = 99) => {
    events = list.filter(e => e.t).map(e => { const q = { lat: s.lat, lon: s.lon, place: s.name || coords(s.lat, s.lon), ...e, t: Math.round(e.t) }; q.end = Math.round(Math.max(q.t + 15 * MIN, e.end || q.t + 30 * MIN)); return { ...q, text: text(q) }; });
    if (!events.length) return; if (!native) return byHand(events[0]);
    const got = await ask({ cmd: 'calendars' }); if (got.denied || got.failed) { App.toast(T(got.denied ? 'Without permission for the calendar, you add it in the calendar app yourself.' : 'The calendar of this phone did not answer.')); return byHand(events[0]); }
    times = new Set([...events.keys()].slice(0, few));
    $('calList').replaceChildren(...events.map((e, i) => {
      const words = h('span', '', document.createTextNode(when(e)));
      if (events.length === 1) { const name = h('input'); name.type = 'text'; name.value = e.title; name.maxLength = 100; name.setAttribute('aria-label', T('Name')); name.oninput = () => { e.title = name.value.trim() || list[0].title; }; return h('div', 'calOne', name, h('small', '', words, document.createTextNode(' · ' + e.place))); }
      const on = h('input'); on.type = 'checkbox'; on.checked = times.has(i); on.onchange = () => { on.checked ? times.add(i) : times.delete(i); $('calSave').disabled = !times.size; }; return h('label', 'pref', h('span', '', h('b', '', document.createTextNode(e.title)), h('small', '', words)), on);
    }));
    const last = store.get('calendar') || {}, option = (v, name, on) => { const o = h('option'); o.value = v; o.textContent = name; o.selected = on; return o; }, main = got.list.find(c => c.id === last.id) || (last.id === -1 ? null : got.list.find(c => c.main) || got.list[0]);
    $('calWhich').replaceChildren(...got.list.map(c => option(c.id, c.name === c.account || !c.account ? c.name : `${c.name} (${c.account})`, c === main)), option(-1, T('Sun Moon Scout, only on this phone'), !main));
    $('calBefore').replaceChildren(...BEFORE.map(([m, name]) => option(m, typeof name === 'string' ? T(name) : name < 60 ? T('{0} minutes before', name) : name === 60 ? T('1 hour before') : T('{0} hours before', name / 60), m === (last.min ?? 60))));
    $('calNote').textContent = T(events.some(e => zone(e) !== Intl.DateTimeFormat().resolvedOptions().timeZone) ? 'The times above are local to the place. Your calendar shows them in the time of your phone.' : 'Your calendar gives the notification, also when this app is closed.');
    $('calSave').disabled = !times.size; const dlg = $('toCalendar'); dlg.returnValue = ''; dlg.showModal();
    dlg.onclose = async () => {
      if (dlg.returnValue !== 'save') return; const id = +$('calWhich').value, min = +$('calBefore').value; store.set('calendar', { id, min });
      const chosen = events.filter((_, i) => times.has(i)).map(e => ({ title: e.title, begin: e.t, end: e.end, place: e.place, text: e.text })), zoneOf = zone(events[0]);
      const r = await ask({ cmd: 'add', calendar: id, minutes: min, zone: /\//.test(zoneOf) ? zoneOf : 'UTC', list: chosen }); App.toast(r.added ? T(r.added === 1 ? 'In your calendar.' : '{0} moments are in your calendar.', r.added) : T('The calendar of this phone did not answer.'));
    };
  };
})();
