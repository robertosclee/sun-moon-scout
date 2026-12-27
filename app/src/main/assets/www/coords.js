// Ways to write a position: degrees in three forms, UTM and MGRS (all WGS84).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Coords = factory();
})(this, function () {
  'use strict';
  const RAD = Math.PI / 180, A = 6378137, F = 1 / 298.257223563, K0 = 0.9996, n = F / (2 - F), E = Math.sqrt(F * (2 - F));
  const RADIUS = A / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
  const ALPHA = [n / 2 - 2 / 3 * n * n + 5 / 16 * n ** 3, 13 / 48 * n * n - 3 / 5 * n ** 3, 61 / 240 * n ** 3]; // Krüger's series, good to under a millimetre
  const BANDS = 'CDEFGHJKLMNPQRSTUVWX';

  // Null near the poles, where UTM does not reach.
  function utm(lat, lon) {
    if (lat < -80 || lat > 84) return null;
    lon = ((lon + 180) % 360 + 360) % 360 - 180;
    let zone = Math.floor((lon + 180) / 6) + 1; const band = BANDS[Math.min(19, Math.floor((lat + 80) / 8))];
    // Norway and Svalbard have wider zones.
    if (band === 'V' && zone === 31 && lon >= 3) zone = 32;
    if (band === 'X' && lon >= 0 && lon < 42) zone = lon < 9 ? 31 : lon < 21 ? 33 : lon < 33 ? 35 : 37;
    const f = lat * RAD, l = (lon - (zone * 6 - 183)) * RAD, t = Math.sinh(Math.atanh(Math.sin(f)) - E * Math.atanh(E * Math.sin(f)));
    const x = Math.atan2(t, Math.cos(l)), y = Math.asinh(Math.sin(l) / Math.hypot(t, Math.cos(l)));
    let north = x, east = y; ALPHA.forEach((a, i) => { const k = 2 * (i + 1); north += a * Math.sin(k * x) * Math.cosh(k * y); east += a * Math.cos(k * x) * Math.sinh(k * y); });
    return { zone, band, east: 500000 + K0 * RADIUS * east, north: K0 * RADIUS * north + (lat < 0 ? 1e7 : 0) };
  }
  // The position in metres, cut off as MGRS prescribes, so it names the square the place is in.
  function mgrs(lat, lon) {
    const u = utm(lat, lon); if (!u) return null;
    const e = Math.floor(u.east), m = Math.floor(u.north), five = x => String(x % 100000).padStart(5, '0');
    const column = ['STUVWXYZ', 'ABCDEFGH', 'JKLMNPQR'][u.zone % 3][Math.floor(e / 100000) - 1], row = 'ABCDEFGHJKLMNPQRSTUV'[(Math.floor(m / 100000) + (u.zone % 2 ? 0 : 5)) % 20];
    return `${u.zone}${u.band} ${column}${row} ${five(e)} ${five(m)}`;
  }

  // style: dms, dm, deg, utm or mgrs. letters: for north, south, east and west. decimal: writes a number with that many decimals.
  function format(lat, lon, style, letters = 'NSEW', decimal = (x, d) => x.toFixed(d)) {
    if (style === 'utm') { const u = utm(lat, lon); if (u) return `${u.zone}${u.band} ${Math.floor(u.east)} ${Math.floor(u.north)}`; }
    if (style === 'mgrs') { const m = mgrs(lat, lon); if (m) return m; }
    const two = x => String(x).padStart(2, '0');
    const one = (v, plus, minus) => {
      const a = Math.abs(v), end = v < 0 ? minus : plus;
      if (style === 'dms') { const x = Math.round(a * 3600); return `${Math.floor(x / 3600)}°${two(Math.floor(x / 60) % 60)}′${two(x % 60)}″${end}`; }
      if (style === 'dm') { const x = Math.round(a * 60000); return `${Math.floor(x / 60000)}°${two(Math.floor(x / 1000) % 60)}${decimal(x % 1000 / 1000, 3).slice(1)}′${end}`; }
      return `${decimal(a, 5)}°${end}`;
    };
    return `${one(lat, letters[0], letters[1])} ${one(lon, letters[2], letters[3])}`;
  }
  return { utm, mgrs, format };
});
