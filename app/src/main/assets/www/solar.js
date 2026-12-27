// How much sunlight reaches a solar panel in each direction and tilt. No DOM access.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Solar = factory();
})(this, function () {
  'use strict';
  const RAD = Math.PI / 180, HOUR = 3600000, DAY = 24 * HOUR, HALVES = 24; // the year in half months
  // What a usual system gives of the light it gets: heat, inverter, cables, dirt and reflection take the rest. Ground reflects a fifth.
  const YIELD = 0.8, GROUND = 0.2, SPACE = 1361;
  const half = d => d.getUTCMonth() * 2 + (d.getUTCDate() > 15 ? 1 : 0);
  const days = i => { const m = i >> 1, all = new Date(Date.UTC(2025, m + 1, 0)).getUTCDate(); return i % 2 ? all - 15 : m === 1 ? 15.25 : 15; }; // leap days in February
  const middle = i => Math.floor((Date.UTC(2025, i >> 1, i % 2 ? 23 : 8) - Date.UTC(2025, 0, 1)) / DAY) + 1;

  /** Direction of the sun as east, north, up, good to about 0.3 degrees. day: 1 to 366, hour: UTC. */
  function sun(day, hour, lat, lon) {
    const g = 2 * Math.PI / 365.24 * (day - 1 + (hour - 12) / 24), la = lat * RAD;
    const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const t = (15 * (hour + lon / 15 + eq / 60 - 12)) * RAD, c = Math.cos(dec);
    return [-c * Math.sin(t), Math.sin(dec) * Math.cos(la) - c * Math.cos(t) * Math.sin(la), Math.sin(dec) * Math.sin(la) + c * Math.cos(t) * Math.cos(la)];
  }
  // The part of an hour with the sun up, in four steps.
  const steps = (day, hour, lat, lon) => [0.125, 0.375, 0.625, 0.875].map(x => sun(day, hour + x, lat, lon)).filter(v => v[2] > 0);

  /**
   * A usual day for each half month, from hourly weather. The light around the sun is counted with the beam (Hay and Davies).
   * hourly: {time: [seconds, end of the hour], direct_normal_irradiance, diffuse_radiation} in W/m².
   * Returns 24 x 24 x [beam, sky, flat], flat being what reaches level ground.
   */
  function climate(hourly, lat, lon) {
    const sums = new Float64Array(HALVES * 24 * 3), n = new Uint32Array(HALVES * 24);
    hourly.time.forEach((sec, i) => {
      const direct = hourly.direct_normal_irradiance[i], diffuse = hourly.diffuse_radiation[i]; if (direct == null || diffuse == null) return;
      const from = new Date(sec * 1000 - HOUR), k = half(from) * 24 + from.getUTCHours(); n[k]++; if (!(direct + diffuse)) return;
      const day = Math.floor((from - Date.UTC(from.getUTCFullYear(), 0, 1)) / DAY) + 1, up = steps(day, from.getUTCHours(), lat, lon), high = up.length ? up.reduce((a, v) => a + v[2], 0) / up.length : 0, near = Math.min(1, direct / SPACE);
      sums[k * 3] += direct + diffuse * near / Math.max(0.087, high); sums[k * 3 + 1] += diffuse * (1 - near); sums[k * 3 + 2] += direct * high + diffuse;
    });
    return Array.from(sums, (x, i) => Math.round(10 * x / (n[Math.floor(i / 3)] || 1)) / 10);
  }
  /** The same table without any clouds, for when there is no internet. */
  function clear(lat, lon) {
    const time = [], direct_normal_irradiance = [], diffuse_radiation = [];
    for (let i = 0; i < HALVES; i++) for (let hour = 0; hour < 24; hour++) {
      const up = steps(middle(i), hour, lat, lon), part = up.length / 4, high = up.length ? up.reduce((a, v) => a + v[2], 0) / up.length : 0, air = 1 / (high + 0.50572 * Math.pow(Math.asin(high) / RAD + 6.07995, -1.6364)), direct = up.length ? SPACE * Math.pow(0.7, Math.pow(air, 0.678)) : 0;
      time.push(Date.UTC(2025, i >> 1, i % 2 ? 23 : 8, hour + 1) / 1000); direct_normal_irradiance.push(direct * part); diffuse_radiation.push(part * (0.1 * direct * high + 25 * Math.sqrt(high)));
    }
    return climate({ time, direct_normal_irradiance, diffuse_radiation }, lat, lon);
  }

  /** Works out panels for one place. Everything is per 1 kWp, in kWh. hidden(az, alt), if given, tells whether hills cover that part of the sky. */
  function place(table, lat, lon, hidden) {
    const bins = [];
    for (let i = 0; i < HALVES; i++) for (let hour = 0; hour < 24; hour++) {
      const k = (i * 24 + hour) * 3; if (!(table[k] + table[k + 1])) continue;
      const up = steps(middle(i), hour, lat, lon), free = hidden ? up.filter(v => !hidden((Math.atan2(v[0], v[1]) / RAD + 360) % 360, Math.asin(v[2]) / RAD)) : up; bins.push({ i, free, beam: table[k] * days(i) / 1000 / (up.length || 1), sky: table[k + 1] * days(i) / 1000, flat: table[k + 2] * days(i) / 1000 });
    }
    function months(az, tilt) {
      const s = Math.sin(tilt * RAD), n = [Math.sin(az * RAD) * s, Math.cos(az * RAD) * s, Math.cos(tilt * RAD)], out = new Array(12).fill(0);
      for (const b of bins) { let hit = 0; for (const v of b.free) hit += Math.max(0, v[0] * n[0] + v[1] * n[1] + v[2] * n[2]); out[b.i >> 1] += YIELD * (b.beam * hit + b.sky * (1 + n[2]) / 2 + b.flat * GROUND * (1 - n[2]) / 2); }
      return out;
    }
    const year = (az, tilt, only) => months(az, tilt).reduce((a, x, m) => a + (!only || only.includes(m) ? x : 0), 0);
    // Best direction and tilt, first in large steps and then around the best one.
    function best(only) {
      let top = { kwh: -1, az: 0, tilt: 0 }; const look = (az, tilt) => { const kwh = year(az, tilt, only); if (kwh > top.kwh + 1e-9) top = { az: (az + 360) % 360, tilt, kwh }; };
      for (let tilt = 0; tilt <= 90; tilt += 10) for (let az = 0; az < 360; az += 20) look(az, tilt);
      for (const step of [5, 2, 1]) { const { az, tilt } = top; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const t = tilt + b * step; if (t >= 0 && t <= 90) look(az + a * step, t); } }
      return top;
    }
    const south = lat < 0, warm = south ? [9, 10, 11, 0, 1, 2] : [3, 4, 5, 6, 7, 8], cold = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter(m => !warm.includes(m));
    return { months, year, best, warm, cold };
  }
  /** Part of the direct light a panel catches: 1 is straight on, 0 is from the side or from behind. */
  const catches = (q, az, tilt) => Math.max(0, Math.sin(q.alt * RAD) * Math.cos(tilt * RAD) + Math.cos(q.alt * RAD) * Math.sin(tilt * RAD) * Math.cos((q.az - az) * RAD));
  return { YIELD, sun, climate, clear, place, catches };
});
