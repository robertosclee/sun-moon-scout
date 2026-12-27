// What the coming days bring in the sky: colourful sunsets, meteor showers, the northern lights and the best moments. No DOM access.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lib/astronomy.js'), require('./engine.js'), require('./almanac.js'));
  else root.Outlook = factory(root.Astronomy, root.Engine, root.Almanac);
})(this, function (A, E, N) {
  'use strict';
  const RAD = Math.PI / 180, MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, clamp = x => Math.max(0, Math.min(1, x)), ms = t => t.date.getTime();

  // ---- How colourful a sunset or sunrise may be ----
  // Clouds in the middle and high up are the screen that the red light falls on. Low clouds here hide it, and clouds toward the sun block the light on its way.
  // here: {low, mid, high, rain} in percent. way: the same for points toward the sun, nearest first.
  function colour(here, way) {
    const cover = Math.max(here.high || 0, 0.9 * (here.mid || 0)), screen = cover <= 50 ? clamp(cover / 40) : clamp(1 - (cover - 65) / 60), open = 1 - clamp(((here.low || 0) - 20) / 60);
    const free = way.length ? way.reduce((a, w, i) => a * (1 - [0.35, 0.75, 0.6][i] * clamp(((w.low || 0) - 15) / 70) - [0.15, 0.2, 0.15][i] * clamp(((w.mid || 0) - 40) / 60)), 1) : 1, dry = 1 - 0.5 * clamp(((here.rain || 0) - 40) / 50);
    const score = Math.round(95 * (0.25 + 0.75 * screen) * open * free * dry);
    const why = open < 0.5 ? 'Low clouds hide it.' : free < 0.5 ? 'Clouds toward the sun probably block the light.' : screen < 0.3 ? (cover < 15 ? 'A clear sky: a simple orange glow without coloured clouds.' : 'Thick clouds, so little colour.') : 'Clouds high up can catch the light, and the way to the sun is open.';
    return { score, why, name: score >= 70 ? 'Very colourful' : score >= 45 ? 'Colourful' : score >= 25 ? 'Some colour' : 'Little colour' };
  }
  const REACH = [60, 160, 300]; // km toward the sun

  // ---- Meteor showers ----
  // Name in English and Dutch, longitude of the sun at the peak, meteors an hour under a perfect sky, radiant (right ascension and declination), share of faint ones, how fast it fades per degree. From the calendar of the International Meteor Organization.
  const SHOWERS = [
    ['Quadrantids', 'Boötiden', 283.15, 80, 230, 49, 2.1, 1.8], ['Lyrids', 'Lyriden', 32.32, 18, 271, 34, 2.1, 0.22], ['Eta Aquariids', 'Eta-Aquariden', 45.5, 50, 338, -1, 2.4, 0.08], ['Southern Delta Aquariids', 'Delta-Aquariden', 128, 25, 340, -16, 2.5, 0.07],
    ['Perseids', 'Perseïden', 140, 100, 48, 58, 2.2, 0.35], ['Orionids', 'Orioniden', 208, 20, 95, 16, 2.5, 0.12], ['Taurids', 'Tauriden', 226, 7, 55, 17, 2.3, 0.03], ['Leonids', 'Leoniden', 235.27, 10, 152, 22, 2.5, 0.39], ['Geminids', 'Geminiden', 262.2, 150, 112, 33, 2.6, 0.39], ['Ursids', 'Ursiden', 270.7, 10, 217, 76, 2.8, 0.61]
  ];
  const observer = p => new A.Observer(p.lat, p.lon, E.totalHeight(p));
  /** The faintest star far from towns, with the moon and the twilight taken into account. */
  function faintest(t, p) {
    const sun = E.position('Sun', new Date(t), p).alt, moon = E.position('Moon', new Date(t), p), lit = E.moonPhase(new Date(t)).lit; if (sun > -10) return 0;
    return 6.3 - 2.6 * clamp((sun + 18) / 8) - (moon.alt > 0 ? 2.4 * lit * lit * clamp(0.4 + moon.alt / 50) : 0);
  }
  /** Meteors one person may see in an hour at time t. */
  function meteors(x, t, p) {
    const [, , peak, most, ra, dec, share, fade] = x, date = new Date(t), dark = faintest(t, p); if (dark <= 0) return 0;
    A.DefineStar('Star4', ra / 15, dec, 1000); const eq = A.Equator('Star4', date, observer(p), true, true), alt = A.Horizon(date, observer(p), eq.ra, eq.dec, null).altitude; if (alt <= 0) return 0;
    const off = Math.abs(((A.SunPosition(date).elon - peak + 540) % 360) - 180); return most * 10 ** (-fade * off) * Math.sin(alt * RAD) * share ** (dark - 6.5);
  }
  /** The showers of the coming year, each with its best night and hour: {en, nl, peak, best: {t, rate, from, to} or null}. */
  function showers(from, p) {
    return SHOWERS.map(x => {
      const peak = ms(A.SearchSunLongitude(x[2], new Date(from - 2 * DAY), 367)); let best = null; const list = [];
      for (let t = Math.max(from, peak - 36 * HOUR); t <= peak + 36 * HOUR; t += 30 * MIN) { const rate = meteors(x, t, p); list.push([t, rate]); if (!best || rate > best.rate) best = { t, rate }; }
      if (!best || best.rate < 1) return { en: x[0], nl: x[1], peak, best: null };
      const good = list.filter(([t, r]) => Math.abs(t - best.t) < 9 * HOUR && r > best.rate * 0.6).map(q => q[0]), moon = E.position('Moon', new Date(best.t), p).alt > 0 ? E.moonPhase(new Date(best.t)).lit : 0;
      return { en: x[0], nl: x[1], peak, moon, best: { ...best, rate: Math.round(best.rate), from: good[0], to: good[good.length - 1] } };
    }).sort((a, b) => a.peak - b.peak);
  }

  // ---- Northern and southern lights ----
  // Magnetic latitude, times 10, for every 5 degrees of latitude and 15 of longitude from 180 west (AACGM for 2027, 110 km high).
  const SOUTH = [-748,-748,-747,-747,-747,-747,-746,-746,-746,-746,-746,-746,-747,-747,-747,-747,-748,-748,-748,-748,-748,-748,-748,-748,-769,-757,-744,-732,-722,-713,-706,-702,-700,-701,-704,-709,-717,-726,-736,-748,-760,-772,-782,-791,-795,-795,-790,-781,-776,-751,-727,-706,-687,-673,-662,-656,-654,-656,-662,-671,-683,-698,-715,-735,-757,-782,-806,-829,-843,-842,-825,-801,-762,-729,-698,-671,-648,-629,-616,-609,-608,-613,-622,-634,-649,-667,-688,-713,-741,-774,-809,-847,-886,-874,-835,-797,-732,-696,-662,-632,-605,-584,-569,-562,-563,-571,-584,-600,-617,-636,-659,-685,-716,-752,-790,-827,-851,-841,-808,-770,-692,-656,-621,-590,-561,-538,-522,-515,-519,-532,-549,-568,-587,-606,-628,-654,-686,-721,-756,-785,-799,-791,-764,-729,-648,-612,-578,-546,-517,-492,-474,-468,-476,-494,-516,-538,-558,-576,-597,-622,-652,-684,-715,-737,-746,-737,-714,-683,-601,-566,-533,-502,-472,-446,-428,-422,-433,-457,-485,-510,-530,-547,-566,-588,-615,-644,-669,-686,-691,-682,-662,-634,-552,-519,-487,-457,-428,-402,-382,-376,-392,-421,-455,-483,-504,-519,-534,-553,-576,-601,-621,-634,-636,-627,-609,-583,-503,-471,-441,-411,-384,-357,-336,-331,-350,-386,-424,-456,-477,-490,-501,-516,-535,-556,-572,-580,-580,-572,-556,-532,-453,-423,-393,-365,-339,-313,-291,-286,-309,-351,-394,-427,-449,-460,-467,-477,-492,-509,-521,-526,-524,-518,-503,-481,-402,-374,-346,-319,-294,-269,-246,-241,-269,-316,-362,-397,-419,-429,-431,-436,-447,-460,-469,-471,-468,-463,-450,-430,-351,-324,-298,-273,-250,-226,-202,-197,-228,-279,-328,-365,-387,-394,-393,-393,-400,-410,-416,-415,-412,-409,-398,-378], NORTH = [267,290,313,337,363,387,401,389,343,270,196,161,178,210,242,261,265,264,262,260,255,244,239,247,312,334,358,384,411,435,448,436,395,336,280,253,258,277,299,313,317,316,314,311,305,294,288,294,358,379,403,431,459,484,495,484,448,399,354,330,329,340,355,365,369,368,366,363,355,345,338,343,405,426,450,479,508,532,543,532,501,460,423,401,396,401,411,418,420,420,418,414,406,396,390,393,455,474,499,527,556,580,590,580,553,518,487,466,459,460,465,469,471,471,469,465,457,447,442,444,506,524,548,576,605,627,637,629,605,575,548,528,519,517,518,521,522,522,520,515,507,499,494,496,559,576,599,626,653,674,684,677,656,630,606,587,576,572,571,571,572,572,570,565,558,551,547,549,613,628,650,675,700,721,730,724,706,683,661,644,632,625,622,621,621,621,618,614,609,603,601,604,667,681,701,724,747,766,775,770,755,735,715,698,686,678,673,671,670,668,666,663,659,655,654,658,720,734,751,772,793,811,820,816,802,784,766,750,738,729,723,719,717,715,713,710,708,706,707,712,772,784,799,816,835,853,864,861,847,829,813,799,787,778,772,767,763,761,759,757,756,757,759,764,819,828,838,850,863,877,890,888,875,862,850,839,830,823,816,811,808,805,803,803,803,805,808,813,847,848,848,848,848,848,848,848,848,848,848,848,848,847,847,847,847,847,847,847,847,847,847,847];
  function magnetic(lat, lon) {
    const table = lat < 0 ? SOUTH : NORTH, first = lat < 0 ? -90 : 30; if (Math.abs(lat) < 30) return 0;
    const y = Math.min(11.999, (lat - first) / 5), x = (((lon + 180) % 360) + 360) % 360 / 15, i = Math.floor(y), j = Math.floor(x), f = y - i, g = x - j, v = (a, b) => table[a * 24 + b % 24]; return ((v(i, j) * (1 - g) + v(i, j + 1) * g) * (1 - f) + (v(i + 1, j) * (1 - g) + v(i + 1, j + 1) * g) * f) / 10;
  }
  // The edge of the lights comes 2 degrees closer to the equator with each step of Kp. They are seen from further away, low above the horizon.
  const EDGE = 66.5, LOW = 4, CAMERA = 7;
  /** 3: overhead, 2: low above the horizon, 1: only with a camera, 0: no. */
  const lights = (kp, mag) => { const gap = Math.abs(mag) - (EDGE - 2 * kp); return gap >= 0 ? 3 : gap >= -LOW ? 2 : gap >= -CAMERA ? 1 : 0; };
  const needs = mag => { const kp = level => Math.max(0, (EDGE - level - Math.abs(mag)) / 2); return { camera: kp(CAMERA), low: kp(LOW), over: kp(0) }; };
  /** The forecast of NOAA as [{t, kp}], each for three hours. It has come as lists and as objects. */
  function kpList(json) {
    const rows = Array.isArray(json[0]) ? json.slice(1).map(r => ({ time: r[0], kp: r[1] })) : json.map(r => ({ time: r.time_tag, kp: r.kp ?? r.Kp ?? r.kp_index }));
    return rows.map(r => ({ t: Date.parse(String(r.time).replace(' ', 'T').replace(/Z?$/, 'Z')), kp: +r.kp })).filter(r => Number.isFinite(r.t) && Number.isFinite(r.kp));
  }
  /** Dark hours with a chance: [{t, kp, level}]. */
  const aurora = (list, p) => { const mag = magnetic(p.lat, p.lon); return list.map(r => { let dark = null; for (let k = 0; k < 6; k++) { const t = r.t + (k * 30 + 15) * MIN; if (E.position('Sun', new Date(t), p).alt < -10) { dark = t; break; } } return { t: dark, kp: r.kp, level: dark ? lights(r.kp, mag) : 0 }; }).filter(r => r.level); };

  // ---- The best moments ahead ----
  /**
   * days: [[start, end], ...] of the place. sky(t): the hourly weather or null. suns: [{t, rise, score}] of colour(). passes: of the space stations.
   * Gives [{t, kind, score, ...}], best first in each day.
   */
  function moments(days, p, sky, suns, passes, kp) {
    const out = [], clear = t => { const w = sky(t); if (!w) return null; const v = E.skyVerdict(w); return v ? 1 - v.score / 100 : null; }, start = days[0][0], end = days[days.length - 1][1];
    for (const x of suns) if (x.score >= 55) out.push({ t: x.t, kind: x.rise ? 'dawn' : 'dusk', score: x.score });
    for (const d of days) {
      const t = N.twilights(d, p);
      for (const [a, b, kind] of [[t.blueEndAm, t.goldenEndAm, 'goldAm'], [t.goldenEndPm, t.blueEndPm, 'goldPm']]) { if (!a || !b || b < a) continue; const c = Math.min(...[a, (a + b) / 2, b].map(q => clear(q) ?? 0)); if (c > 0.8) out.push({ t: a, end: b, kind, score: Math.round(50 * c) }); }
      for (const o of N.opportunitiesOn(d, p)) {
        const c = clear((o.start + o.end) / 2), k = c == null ? 0.5 : c; if (k < 0.45) continue;
        if (o.kind === 'milkyway') out.push({ t: o.start, end: o.end, kind: 'milkyway', score: Math.round(80 * k), known: c != null }); else { const up = E.position('Moon', new Date(o.end), p).alt > E.position('Moon', new Date(o.start), p).alt; out.push({ t: o.start, end: o.end, kind: o.kind, rising: up, score: Math.round((o.kind === 'super' ? 90 : o.kind === 'full' ? 75 : 55) * k), known: c != null }); }
      }
    }
    for (const x of showers(start, p)) if (x.best && x.best.t >= start && x.best.t < end && x.best.rate >= 5) { const c = clear(x.best.t), k = c == null ? 0.5 : c; if (k >= 0.4) out.push({ t: x.best.t, kind: 'meteors', en: x.en, nl: x.nl, rate: x.best.rate, score: Math.round(Math.min(95, 40 + x.best.rate) * k), known: c != null }); }
    for (const x of passes) { const c = clear(x.peak.t), k = c == null ? 0.5 : c; if (x.mag < -2 && k >= 0.5) out.push({ t: x.start.t, kind: 'station', name: x.name, high: x.peak.alt, score: Math.round((40 + 5 * -x.mag) * k), known: c != null }); }
    for (const x of aurora(kp, p)) if (x.level >= 2) { const c = clear(x.t), k = c == null ? 0.5 : c; if (k >= 0.3) out.push({ t: x.t, kind: 'aurora', kp: x.kp, level: x.level, score: Math.round(100 * k), known: c != null }); }
    for (const x of N.eclipsesHere(start, end, p)) out.push({ t: x.start, end: x.end, kind: x.kind, type: x.type, score: 100 });
    return out.sort((a, b) => a.t - b.t);
  }
  return { REACH, colour, SHOWERS, meteors, showers, faintest, magnetic, lights, needs, kpList, aurora, moments };
});
