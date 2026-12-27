// Data for the tables: twilights, solstices, distances, eclipses, Milky Way, photo opportunities. No DOM access.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lib/astronomy.js'), require('./engine.js'));
  else root.Almanac = factory(root.Astronomy, root.Engine);
})(this, function (A, E) {
  'use strict';
  const DAY = 86400000, MIN = 60000;
  const ms = t => (t ? t.date.getTime() : null);
  const observer = p => new A.Observer(p.lat, p.lon, E.totalHeight(p));

  // Heights of the sun's centre, in degrees, where each period starts or ends. Apps differ on the blue and golden hour.
  const SUN_HEIGHTS = { astronomical: -18, nautical: -12, blueStart: -8, civil: -6, blueEnd: -4, goldenEnd: 6 };
  // A full moon nearer than this counts as a supermoon.
  const SUPERMOON_KM = 360000;

  // Points in the sky that the astronomy library can follow like a star.
  A.DefineStar('Star1', 17 + 45 / 60 + 40.04 / 3600, -29.00781, 26000); // centre of the Milky Way
  A.DefineStar('Star2', 12 + 51 / 60 + 26.28 / 3600, 27.12825, 1000);   // north pole of the Milky Way
  function starPosition(star, date, p) {
    const eq = A.Equator(star, date, observer(p), true, true), h = A.Horizon(date, observer(p), eq.ra, eq.dec, 'normal');
    return { az: h.azimuth, alt: h.altitude };
  }

  // Every moment between start and end when the sun's centre crosses a height.
  function crossing(start, end, p, dir, alt) {
    const r = A.SearchAltitude('Sun', observer(p), dir, new Date(start), (end - start) / DAY, alt);
    return r && ms(r) < end ? ms(r) : null;
  }
  const morning = (d, p, alt) => crossing(d[0], d[1], p, +1, alt);
  // Searches from noon, so an evening that runs past midnight is still found.
  const evening = (d, p, alt) => crossing(d[0] + (d[1] - d[0]) / 2, d[1] + DAY / 4, p, -1, alt);

  function twilights(d, p) {
    const out = {};
    for (const [k, a] of Object.entries(SUN_HEIGHTS)) { out[k + 'Am'] = morning(d, p, a); out[k + 'Pm'] = evening(d, p, a); }
    return out;
  }

  // The day in order, for the timeline.
  function timeline(d, p) {
    const e = E.events(d[0], d[1], p), t = twilights(d, p), list = [
      ['Astronomical twilight starts', t.astronomicalAm, 'night'], ['Nautical twilight starts', t.nauticalAm, 'night'],
      ['Blue hour starts', t.blueStartAm, 'blue'], ['Civil twilight starts', t.civilAm, 'blue'], ['Golden hour starts', t.blueEndAm, 'gold'],
      ['Sunrise', e.sunrise, 'sun'], ['Golden hour ends', t.goldenEndAm, 'gold'], ['Sun highest', e.noon, 'sun'],
      ['Golden hour starts', t.goldenEndPm, 'gold'], ['Sunset', e.sunset, 'sun'], ['Blue hour starts', t.blueEndPm, 'blue'],
      ['Civil twilight ends', t.civilPm, 'blue'], ['Blue hour ends', t.blueStartPm, 'blue'], ['Nautical twilight ends', t.nauticalPm, 'night'],
      ['Astronomical twilight ends', t.astronomicalPm, 'night'], ['Moonrise', e.moonrise, 'moon'], ['Moon highest', e.moonTop, 'moon'], ['Moonset', e.moonset, 'moon']];
    return list.filter(x => x[1] != null).map(([name, t, kind]) => ({ name, t, kind })).sort((a, b) => a.t - b.t);
  }

  const dayLength = (d, p, e = E.events(d[0], d[1], p, true)) => {
    if (e.sunrise && e.sunset && e.sunset > e.sunrise) return e.sunset - e.sunrise;
    if (e.sunrise || e.sunset) { // Rise or set falls outside the calendar day, as near the poles.
      const s = e.sunrise || d[0], r = A.SearchRiseSet('Sun', observer(p), -1, new Date(s), 1, 0);
      return r ? Math.min(DAY, ms(r) - s) : DAY;
    }
    return E.position('Sun', new Date((d[0] + d[1]) / 2), p).up ? DAY : 0;
  };
  // All rises and sets between two moments, in order.
  function riseSet(from, to, p) {
    const out = { sunrise: [], sunset: [], moonrise: [], moonset: [] };
    for (let t = from; t < to; t += DAY) { const e = E.events(t, Math.min(to, t + DAY), p); for (const k in out) if (e[k]) out[k].push(e[k]); }
    return out;
  }
  function dayOf(t, tz) { const o = E.parts(new Date(t), tz); return E.dayRange(o.year, o.month, o.day, tz); }
  function shift(d, n, tz) { return dayOf((d[0] + d[1]) / 2 + n * DAY, tz); }

  function eclipse(find, next, from, kind) {
    let e = find(new Date(from));
    for (let i = 0; i < 60 && e.kind !== kind; i++) e = next(e.peak);
    return e.kind === kind ? ms(e.peak) : null;
  }

  function sunDetails(t, d, p, tz) {
    const now = new Date(t), e = E.events(d[0], d[1], p), year = E.parts(now, tz).year;
    const spot = x => (x == null ? null : { t: x, ...E.position('Sun', new Date(x), p) });
    const len = dayLength(d, p), s = A.Seasons(year), other = x => len - dayLength(dayOf(ms(x), tz), p);
    const eq = A.Equator('Sun', now, observer(p), true, true), midnight = A.SearchHourAngle('Sun', observer(p), 12, new Date(e.noon || t), +1);
    const ap = [A.SearchPlanetApsis('Earth', now)]; ap.push(A.NextPlanetApsis('Earth', ap[0]));
    const apsis = kind => { const x = ap.find(q => q.kind === kind); return { t: ms(x.time), km: x.dist_au * A.KM_PER_AU }; };
    const find = k => eclipse(A.SearchGlobalSolarEclipse, A.NextGlobalSolarEclipse, now, k);
    const here = A.SearchLocalSolarEclipse(now, observer(p));
    return {
      rise: spot(e.sunrise), set: spot(e.sunset), noon: spot(e.noon), length: len,
      vsYesterday: len - dayLength(shift(d, -1, tz), p), vsJune: other(s.jun_solstice), vsDecember: other(s.dec_solstice),
      twilights: twilights(d, p), midnight: spot(ms(midnight.time)),
      // Sundial time minus clock time, in minutes.
      equation: (((A.HourAngle('Sun', now, new A.Observer(0, 0, 0)) + 12) % 24) * 60 - (t % DAY) / MIN + 2160) % 1440 - 720,
      declination: eq.dec, km: A.Equator('Sun', now, new A.Observer(0, 0, 0), true, true).dist * A.KM_PER_AU,
      perihelion: apsis(0), aphelion: apsis(1),
      eclipses: { partial: find('partial'), annular: find('annular'), total: find('total'), here: { t: ms(here.peak.time), kind: here.kind, covered: here.obscuration } }
    };
  }

  const moonKm = date => A.Libration(date).dist_km;
  function moonAge(t) { const n = A.SearchMoonPhase(0, new Date(t), -30); return (t - ms(n)) / DAY; }

  function moonDetails(t, d, p) {
    const now = new Date(t), e = E.events(d[0], d[1], p);
    const spot = x => (x == null ? null : { t: x, ...E.position('Moon', new Date(x), p) });
    const low = A.SearchHourAngle('Moon', observer(p), 12, new Date(d[0]), +1);
    const ap = [A.SearchLunarApsis(now)]; ap.push(A.NextLunarApsis(ap[0]));
    const apsis = kind => { const x = ap.find(q => q.kind === kind); return { t: ms(x.time), km: x.dist_km }; };
    const find = k => eclipse(A.SearchLunarEclipse, A.NextLunarEclipse, now, k);
    return {
      rise: spot(e.moonrise), set: spot(e.moonset), top: spot(e.moonTop), low: spot(ms(low.time)), phase: E.moonPhase(now), age: moonAge(t),
      nextNew: ms(A.SearchMoonPhase(0, now, 40)), nextFull: ms(A.SearchMoonPhase(180, now, 40)),
      declination: A.Equator('Moon', now, observer(p), true, true).dec, km: moonKm(now), apogee: apsis(1), perigee: apsis(0),
      eclipses: { penumbral: find('penumbral'), partial: find('partial'), total: find('total') }
    };
  }

  function moonPhases(t, count) {
    const names = ['New moon', 'First quarter', 'Full moon', 'Last quarter'], out = [];
    let q = A.SearchMoonQuarter(new Date(t));
    for (let i = 0; i < count; i++, q = A.NextMoonQuarter(q)) {
      const km = moonKm(q.time.date), superMoon = q.quarter === 2 && km < SUPERMOON_KM;
      out.push({ t: ms(q.time), angle: q.quarter * 90, km, superMoon, name: superMoon ? 'Supermoon' : names[q.quarter] });
    }
    return out;
  }

  // ---- Milky Way ----
  // The centre can be seen when it is at least 3 degrees up and the sky is fully dark.
  const CORE_MIN = 3;
  function coreWindow(d, p) { // the night that starts on this day
    const noon = (d[0] + d[1]) / 2; let start = null, end = null, moon = 0, n = 0;
    for (let t = noon; t <= noon + DAY; t += 10 * MIN) {
      const date = new Date(t);
      if (starPosition('Star1', date, p).alt < CORE_MIN || E.position('Sun', date, p).alt > SUN_HEIGHTS.astronomical) { if (start) break; continue; }
      if (!start) start = t; end = t; n++;
      if (E.position('Moon', date, p).alt > 0) moon++;
    }
    return start && end > start ? { start, end, moonShare: moon / n, lit: E.moonPhase(new Date(start)).lit } : null;
  }
  function milkyWay(t, d, p) {
    const now = new Date(t), rs = dir => { const r = A.SearchRiseSet('Star1', observer(p), dir, new Date(d[0]), 1); return r ? { t: ms(r), ...starPosition('Star1', r.date, p) } : null; };
    const pole = starPosition('Star2', now, p), core = starPosition('Star1', now, p), sun = E.position('Sun', now, p);
    // The nearest night that starts before now also counts, so the early morning belongs to last night.
    const today = coreWindow(d, p);
    return {
      core, rise: rs(+1), set: rs(-1), window: today, dark: sun.alt < SUN_HEIGHTS.astronomical,
      visible: core.alt >= CORE_MIN && sun.alt < SUN_HEIGHTS.astronomical,
      // The band is a great circle, so its highest point lies opposite its pole.
      band: { alt: 90 - Math.abs(pole.alt), az: (pole.az + (pole.alt > 0 ? 180 : 0)) % 360 }
    };
  }
  // The band as a line across the sky, for the sky and live views.
  function bandPoints(t, p) {
    const date = new Date(t), out = [], rot = A.Rotation_GAL_EQJ(), toHor = A.CombineRotation(rot, A.Rotation_EQJ_HOR(date, observer(p)));
    for (let l = 0; l <= 360; l += 5) {
      const v = A.RotateVector(toHor, A.VectorFromSphere(new A.Spherical(0, l, 1), date)), h = A.HorizonFromVector(v, 'normal');
      out.push([h.lon, h.lat]);
    }
    return out;
  }

  // ---- Tables ----
  function seasonDays(year, tz) {
    const s = A.Seasons(year), key = x => E.dateStr(ms(x), tz);
    return { [key(s.mar_equinox)]: 'Equinox', [key(s.jun_solstice)]: 'Solstice', [key(s.sep_equinox)]: 'Equinox', [key(s.dec_solstice)]: 'Solstice' };
  }
  function yearDays(year, tz) {
    const out = [];
    for (let i = 0; ; i++) {
      const n = new Date(Date.UTC(year, 0, 1 + i)); if (n.getUTCFullYear() !== year) return out;
      out.push([year, n.getUTCMonth() + 1, n.getUTCDate()]);
    }
  }
  function sunRow(ymd, p, tz) {
    const d = E.dayRange(...ymd, tz), e = E.events(d[0], d[1], p, true), len = dayLength(d, p, e);
    return { rise: e.sunrise, set: e.sunset, length: len, change: len - dayLength(shift(d, -1, tz), p) };
  }
  function moonRow(ymd, p, tz) {
    const d = E.dayRange(...ymd, tz), e = E.events(d[0], d[1], p), noon = new Date((d[0] + d[1]) / 2), ph = E.moonPhase(noon);
    return { rise: e.moonrise, set: e.moonset, lit: ph.lit, angle: ph.angle };
  }
  function dayRows(body, d, p, stepMin) {
    const out = [];
    for (let t = d[0]; t < d[1]; t += stepMin * MIN) out.push(t);
    const marks = timeline(d, p).filter(x => (x.kind === 'moon') === (body === 'Moon') && x.t >= d[0] && x.t < d[1]);
    return out.map(t => ({ t })).concat(marks).sort((a, b) => a.t - b.t).map(r => {
      const q = E.position(body, new Date(r.t), p);
      return { ...r, az: q.az, alt: q.alt, up: q.up, lit: body === 'Moon' ? A.Illumination('Moon', new Date(r.t)).phase_fraction : null };
    });
  }

  // ---- Charts ----
  // The sun on each day of a year. From its place at midday everything else follows by formula, which is fast enough for 365 days
  // and stays within a minute or two of the exact search (tests/almanac.test.js). Minutes count from local midnight.
  const RAD = Math.PI / 180;
  function yearSun(year, p, tz) {
    const obs = observer(p), sin = Math.sin(p.lat * RAD), cos = Math.cos(p.lat * RAD);
    return yearDays(year, tz).map(d => {
      const t = E.localToUtc(...d, 12, 0, tz), date = new Date(t), eq = A.Equator('Sun', date, obs, true, true), turn = (A.HourAngle('Sun', date, obs) + 12) % 24 - 12, sd = Math.sin(eq.dec * RAD), cd = Math.cos(eq.dec * RAD);
      const half = alt => { const c = (Math.sin(alt * RAD) - sin * sd) / (cos * cd); return c >= 1 ? 0 : c <= -1 ? 720 : Math.acos(c) / RAD * 4; }; // minutes on each side of noon above this height
      const edge = -0.833 - E.horizonDip(p), up = half(edge), turned = up > 0 && up < 720 ? Math.acos(Math.max(-1, Math.min(1, (sd - sin * Math.sin(edge * RAD)) / (cos * Math.cos(edge * RAD))))) / RAD : null;
      return { d, t, noon: 720 - turn * 60 * 0.99727, half, up, length: up * 2, top: 90 - Math.abs(p.lat - eq.dec), rise: turned, set: turned == null ? null : 360 - turned };
    });
  }
  const yearMoon = (year, tz) => yearDays(year, tz).map(d => { const t = E.localToUtc(...d, 12, 0, tz), ph = E.moonPhase(new Date(t)); return { d, t, lit: ph.lit, angle: ph.angle, km: moonKm(new Date(t)) }; });
  // The spot on Earth that has the sun or moon straight above it.
  function overhead(body, t) {
    // Seen from the centre of the Earth, because the moon is near enough to shift when seen from the surface.
    const date = new Date(t), eq = A.EquatorFromVector(A.RotateVector(A.Rotation_EQJ_EQD(date), A.GeoVector(body, date, true))), lon = (eq.ra - A.SiderealTime(date)) * 15;
    return { lat: eq.dec, lon: ((lon % 360) + 540) % 360 - 180 };
  }
  // The covered part of a disc with radius 1, by a disc with radius r at distance d.
  function overlap(d, r) {
    if (d >= 1 + r) return 0; if (d <= Math.abs(1 - r)) return r >= 1 ? 1 : r * r;
    const a = Math.acos((d * d + 1 - r * r) / (2 * d)), b = Math.acos((d * d + r * r - 1) / (2 * d * r));
    return (a - Math.sin(2 * a) / 2 + r * r * (b - Math.sin(2 * b) / 2)) / Math.PI;
  }

  // ---- Photo opportunities ----
  // One step per day, so the page can stay responsive while a year is searched.
  // Low moon: 0 to 10 degrees up while the sun is between 6 below and 6 above the horizon.
  function opportunitiesOn(d, p) {
    const out = [], noon = new Date((d[0] + d[1]) / 2), lit = E.moonPhase(noon).lit;
    if (lit > 0.95 || (lit > 0.01 && lit < 0.3)) {
      const t = twilights(d, p);
      for (const [part, a, b] of [['sunrise', t.civilAm, t.goldenEndAm], ['sunset', t.goldenEndPm, t.civilPm]]) {
        if (!a || !b || b < a || b - a > DAY / 2) continue;
        let start = null, end = null;
        for (let x = a; x <= b; x += 5 * MIN) {
          const m = E.position('Moon', new Date(x), p).alt;
          if (m >= 0 && m <= 10) { if (start == null) start = x; end = x; }
        }
        if (start == null || end - start < 10 * MIN) continue;
        const full = lit > 0.95, near = full && moonKm(new Date(start)) < SUPERMOON_KM && A.SearchMoonPhase(180, new Date(start - 1.5 * DAY), 3);
        out.push({ kind: near ? 'super' : full ? 'full' : 'crescent', part, start, end, angle: A.MoonPhase(new Date(start)) });
      }
    }
    if (lit < 0.08) {
      const w = coreWindow(d, p);
      if (w && w.end - w.start >= 30 * MIN && w.moonShare < 0.2) out.push({ kind: 'milkyway', start: w.start, end: w.end });
    }
    return out;
  }
  function eclipsesHere(from, to, p) {
    const out = [];
    for (let e = A.SearchLunarEclipse(new Date(from)); ms(e.peak) < to; e = A.NextLunarEclipse(e.peak)) {
      const half = (e.sd_partial || e.sd_penum) * MIN, a = ms(e.peak) - half, b = ms(e.peak) + half;
      if (E.position('Moon', new Date(a), p).up || E.position('Moon', new Date(b), p).up) out.push({ kind: 'lunar', type: e.kind, start: a, end: b, angle: 180 });
    }
    for (let e = A.SearchLocalSolarEclipse(new Date(from), observer(p)); ms(e.peak.time) < to; e = A.NextLocalSolarEclipse(e.peak.time, observer(p)))
      if (e.peak.altitude > 0) out.push({ kind: 'solar', type: e.kind, start: ms(e.partial_begin.time), end: ms(e.partial_end.time), covered: e.obscuration, angle: 0 });
    return out;
  }

  // When to tell about a moment, by the clock of this phone. days: how many days before, 0 is the day itself. min: minutes before the time, 0 is none.
  // A day comes at 8:00, or the evening before when the moment is before 9:00. until: after that it is of no use any more.
  function remindTimes(t, { days, min }) {
    const at = (back, hour) => { const d = new Date(t); d.setDate(d.getDate() - back); d.setHours(hour, 0, 0, 0); return +d; }, early = new Date(t).getHours() < 9;
    const out = days.map(n => { const back = n === 0 && early ? 1 : n; return { at: at(back, back === 1 && early ? 20 : 8), until: Math.min(t, at(back - 1, 0)), days: back }; });
    if (min) out.push({ at: t - min * MIN, until: t, min });
    return out.filter((x, i) => out.findIndex(y => y.at === x.at) === i).sort((a, b) => a.at - b.at);
  }

  return { remindTimes, SUN_HEIGHTS, SUPERMOON_KM, CORE_MIN, twilights, timeline, dayLength, sunDetails, moonDetails, moonPhases, moonAge, milkyWay, coreWindow, bandPoints, starPosition, seasonDays, yearDays, sunRow, moonRow, dayRows, yearSun, yearMoon, overhead, overlap, dayOf, riseSet, opportunitiesOn, eclipsesHere };
});
