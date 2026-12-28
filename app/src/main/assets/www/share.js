// Share a moment: a picture or a text with the place, the time and where the sun and moon are. Also opens such a text again.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine, P = Prefs, { s } = App, { num, coords } = App.ui, W = 540, H = 675, SIZE = 2;
  const send = o => (window.appNative ? window.appNative.postMessage(JSON.stringify(o)) : App.toast(T('This works only in the Android app.')));
  const place = () => s.name || coords(s.lat, s.lon), when = () => `${App.date(s.t, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${App.hm(s.t)}`, look = b => E.position(b, new Date(s.t), s);
  const where = q => (q.up ? T('{0} high in the {1}', num(q.alt, 0) + '°', T.dir(E.compass(P.az(q.az)))) : T('below the horizon'));
  /** The last line holds the time for the app, so that a friend who has it can open the same moment. */
  App.moment = (t, lat, lon) => `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(5)},${lon.toFixed(5)}\nSun Moon Scout: ${new Date(t).toISOString().slice(0, 16)}Z`;
  const text = () => [place(), `${when()} (${P.zoneText(s.t, s.tz)})`, `${T('Sun')}: ${where(look('Sun'))}`, `${T('Moon')}: ${where(look('Moon'))}, ${T('{0}% lit', Math.round(E.moonPhase(new Date(s.t)).lit * 100))}`, App.moment(s.t, s.lat, s.lon)].join('\n');

  function picture() {
    const c = document.createElement('canvas'), g = c.getContext('2d'), sky = document.createElement('canvas'), sun = look('Sun'), moon = look('Moon'), main = sun.alt > -8 || !moon.up ? sun : moon; c.width = W * SIZE; c.height = H * SIZE;
    sky.style.cssText = `position:fixed;left:-9999px;top:0;width:${W}px;height:${H}px`; document.body.append(sky);
    // The horizon stays in the lower part, unless the sun is very high.
    Sky.draw(sky, { heading: main.az, pitch: Math.max(18, main.alt - 22), hfov: 68 }, App.skyData(), true); g.drawImage(sky, 0, 0, c.width, c.height); sky.remove(); g.scale(SIZE, SIZE);
    const shade = (y, h, from, to) => { const k = g.createLinearGradient(0, y, 0, y + h); k.addColorStop(0, from); k.addColorStop(1, to); g.fillStyle = k; g.fillRect(0, y, W, h); }, font = (n, bold) => { g.font = `${bold ? '700 ' : ''}${n}px system-ui,Roboto,sans-serif`; };
    const line = (t, x, y, wide) => { while (g.measureText(t).width > wide && t.length > 4) t = t.slice(0, -2).trimEnd() + '…'; g.fillText(t, x, y); };
    shade(0, 120, '#0a0f1acc', '#0a0f1a00'); shade(H - 175, 175, '#0a0f1a00', '#0a0f1a'); g.fillStyle = '#0a0f1ad9'; g.fillRect(0, H - 125, W, 125);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; font(27, true); line(place(), 24, 44, W - 48); font(18); line(when(), 24, 72, W - 48);
    const body = (y, name, q, disc) => { disc(40, y - 7); g.fillStyle = '#fff'; font(18, true); g.fillText(T(name), 64, y); font(18); line(where(q), 130, y, 270); }, e = App.ev;
    body(H - 88, 'Sun', sun, (x, y) => { g.fillStyle = Sky.SUN; g.globalAlpha = sun.up ? 1 : 0.4; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); g.globalAlpha = 1; }); body(H - 56, 'Moon', moon, (x, y) => Sky.moon(g, x, y, 11, s.lat < 0 ? 360 - E.moonPhase(new Date(s.t)).angle : E.moonPhase(new Date(s.t)).angle));
    g.fillStyle = '#c3cddd'; font(13.5); line([e.sunrise && `${T('Sunrise')} ${App.hm(e.sunrise)}`, e.sunset && `${T('Sunset')} ${App.hm(e.sunset)}`, `Sun Moon Scout`].filter(Boolean).join('  ·  '), 28, H - 22, 396);
    // A small compass, seen from above
    const x = W - 66, y = H - 64, R = 42; g.strokeStyle = '#ffffff55'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke(); g.textAlign = 'center'; g.textBaseline = 'middle'; font(12, true); 'NESW'.split('').forEach((k, i) => { const a = i * Math.PI / 2; g.fillStyle = i ? '#c3cddd' : '#ff6b5e'; g.fillText(T.dir(k), x + Math.sin(a) * (R - 10), y - Math.cos(a) * (R - 10)); });
    for (const [q, color] of [[moon, Sky.MOON], [sun, Sky.SUN]]) if (q.up) { const a = q.az * Math.PI / 180, u = x + Math.sin(a) * R, v = y - Math.cos(a) * R; g.strokeStyle = g.fillStyle = color; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.stroke(); g.beginPath(); g.arc(u, v, 6, 0, 7); g.fill(); }
    return c.toDataURL('image/jpeg', 0.9);
  }
  let made = '';
  App.shareMoment = () => { made = picture(); $('momentPic').src = made; $('momentPic').alt = text(); $('moment').showModal(); };
  $('momentPicture').onclick = () => send({ cmd: 'share', jpeg: made.split(',')[1], text: text() });
  $('momentText').onclick = () => send({ cmd: 'shareText', text: text() });
  $('savedShare').onclick = () => { $('saved').close(); App.shareMoment(); };

  /** A text that another app shared to this one: opens the place and time in it. */
  App.openText = said => {
    const at = /(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/.exec(said), t = /\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?Z/.exec(said), time = t && Date.parse(t[0]); if (!at || Math.abs(at[1]) > 90 || Math.abs(at[2]) > 180) return App.toast(T('There is no place in that text. The app can open a text with coordinates, or one shared from Sun Moon Scout.'));
    document.querySelectorAll('dialog[open]').forEach(x => x.close()); App.go(+at[1], +at[2], t ? said.split('\n')[0].replace(at[0], '').replace(t[0], '').replace(/https?:.*/, '').trim().slice(0, 80) : ''); if (Number.isFinite(time)) App.setTime(time); App.setView('map');
  };
})();
