// The person's settings, and how times, distances and directions are written because of them.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.Prefs = factory(root.localStorage, root.T, root.Engine, root.Coords);
})(this, function (storage, T, E, C) {
  'use strict';
  const DEFAULTS = {
    coords: 'deg', sunIn: 'auto', moonIn: 'auto', seconds: false, digits: '1', sort: 'name',
    clock: '24', zone: 'place', units: 'metric', north: 'true', start: 'last', keepTime: false, red: false, look: 'dark', week: 'auto',
    panel: true, map: 'map', wedges: true, mapShadow: true, object: 10, shadowColor: '#7a3cff', goldenStrip: true,
    solstices: false, grid: 'sky', horizon: true, hills: true, below: true, milky: true, stars: 'dark', figures: true, moon: true, pole: true, frame: false, liveNow: true, fullscreen: false, gyro: true,
    night: true, names: true, heights: true
  };
  let stored = {}; try { stored = JSON.parse(storage.getItem('prefs')) || {}; } catch (e) { /* private mode, or damaged */ }
  const P = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) if (typeof stored[k] === typeof DEFAULTS[k]) P[k] = stored[k];
  P.declination = 0; // how far magnetic north is east of true north, from Android
  P.set = (k, v) => { P[k] = v; stored[k] = v; try { storage.setItem('prefs', JSON.stringify(stored)); } catch (e) { /* private mode */ } };
  P.reset = () => { stored = {}; Object.assign(P, DEFAULTS); try { storage.removeItem('prefs'); } catch (e) { /* private mode */ } };

  const group = x => Math.round(x).toLocaleString(T.locale), half = h => (h < 12 ? 'am' : 'pm'), twelve = h => h % 12 || 12, imperial = () => P.units === 'imperial';
  P.clockText = hhmm => { if (P.clock === '24') return hhmm; const h = +hhmm.slice(0, 2); return `${twelve(h)}${hhmm.slice(2)} ${half(h)}`; }; // from 14:05 or 14:05:30
  P.time = (t, tz) => { if (!P.seconds) return P.clockText(E.timeStr(t, tz)); return P.clockText(E.timeStr(t, tz) + ':' + String(Math.floor(t / 1000) % 60).padStart(2, '0')); };
  P.dp = () => +P.digits; // decimals of an angle
  P.place = (lat, lon) => C.format(lat, lon, P.coords, ['N', T.dir('S'), T.dir('E'), 'W'], T.dec);
  P.hour = h => (P.clock === '24' ? String(h) : twelve(h) + half(h));
  // Such as "UTC+01:00 Central European Standard Time". Summer time has its own name, so it depends on the date.
  P.zoneText = (t, tz) => {
    const part = (style, locale, zone = tz) => new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: style }).formatToParts(t).find(x => x.type === 'timeZoneName').value;
    const shift = part('longOffset', 'en-US').replace('GMT', 'UTC').replace('-', '−'), name = part('long', T.locale); // some small zones have no name, only their city, and London has none in winter
    return `${shift} ${/^(GMT|UTC)[+−-]/.test(name) ? (shift === 'UTC+00:00' ? part('long', T.locale, 'Atlantic/Reykjavik') : tz.split('/').pop().replace(/_/g, ' ')) : name}`.trim();
  };
  P.zoneFor = place => (P.zone === 'utc' ? 'UTC' : P.zone === 'phone' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' : place);
  P.km = x => (imperial() ? group(x / 1.609344) + ' mi' : group(x) + ' km');
  // How far the sun or the moon is, in the unit chosen for it.
  P.far = (body, km) => { const unit = P[body === 'Sun' ? 'sunIn' : 'moonIn']; return unit === 'au' ? T.dec(km / 149597870.7, body === 'Sun' ? 5 : 6) + ' ' + T('AU') : unit === 'mi' ? group(km / 1.609344) + ' mi' : unit === 'km' ? group(km) + ' km' : P.km(km); };
  P.nearKm = x => { const v = imperial() ? x / 1.609344 : x; return T.dec(v, v < 10 ? 1 : 0) + (imperial() ? ' mi' : ' km'); };
  P.toLength = m => (imperial() ? m / 0.3048 : m); P.fromLength = x => (imperial() ? x * 0.3048 : x); P.lengthUnit = () => (imperial() ? 'ft' : 'm');
  P.metres = (m, d = 0) => { const v = P.toLength(m); return (d ? T.dec(v, d) : group(v)) + ' ' + P.lengthUnit(); };
  // A distance over the ground. exact: one more digit, for measuring.
  P.toShort = m => (imperial() ? (m < 304.8 ? { value: m / 0.3048, unit: 'ft' } : { value: m / 1609.344, unit: 'mi' }) : m < 1000 ? { value: m, unit: 'm' } : { value: m / 1000, unit: 'km' });
  P.distance = (m, exact) => { const { value: v, unit } = P.toShort(m), small = unit === 'm' || unit === 'ft', d = small ? (exact && v < 100 ? 1 : 0) : v < 10 ? (exact ? 2 : 1) : v < 100 && exact ? 1 : 0; return (d ? T.dec(v, d) : group(v)) + ' ' + unit; };
  P.degrees = c => Math.round(imperial() ? c * 1.8 + 32 : c); P.tempUnit = () => (imperial() ? '°F' : '°C'); P.temp = c => P.degrees(c) + ' ' + P.tempUnit();
  P.wind = x => Math.round(imperial() ? x / 1.609344 : x); P.windUnit = () => (imperial() ? 'mph' : 'km/h');
  /** The day a week starts with: 0 is Sunday. 'auto' is what people do in the country of the phone's language. */
  P.firstDay = () => {
    if (P.week !== 'auto') return +P.week;
    try { const l = new Intl.Locale(navigator.language), w = l.getWeekInfo ? l.getWeekInfo() : l.weekInfo; if (w) return w.firstDay % 7; } catch (e) { /* an old WebView */ }
    return 1;
  };
  P.offset = () => (P.north === 'magnetic' ? P.declination : 0);
  P.az = az => (((az - P.offset()) % 360) + 360) % 360; // the number shown for a true direction
  return P;
});
