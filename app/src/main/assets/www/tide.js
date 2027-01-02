// Tides: high and low water from a list of heights, and the tide of other days by adding up its waves. No DOM access.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.Tide = factory(); })(this, function () {
  'use strict';
  const RAD = Math.PI / 180, MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  // The waves of the sun and the moon, in degrees per hour. The first group is twice a day, then once a day, then those of shallow water, and the slow ones of the month and the year.
  const SPEEDS = { M2: 28.9841042, S2: 30, N2: 28.4397295, K2: 30.0821373, '2N2': 27.8953548, MU2: 27.9682084, NU2: 28.5125831, L2: 29.5284789, T2: 29.9589333, K1: 15.0410686, O1: 13.9430356, P1: 14.9589314, Q1: 13.3986609, M4: 57.9682084, MS4: 58.9841042, MN4: 57.4238337, M6: 86.9523127, MF: 1.0980331, MM: 0.5443747, SA: 0.0410686, SSA: 0.0821373 };
  const ZERO = Date.UTC(2026, 0, 1);
  // Two waves can only be told apart when the list is long enough for them to run a full turn out of step.
  function choose(hours) { const out = []; for (const [k, v] of Object.entries(SPEEDS)) if (v * hours >= 360 && out.every(q => Math.abs(SPEEDS[q] - v) * hours >= 300)) out.push(k); return out; }

  /** Finds the strength of each wave by least squares. times in ms, heights in metres, null is skipped. */
  function fit(times, heights) {
    const list = times.map((t, i) => [t, heights[i]]).filter(x => x[1] != null && Number.isFinite(x[1])); if (list.length < 24 * 28) return null;
    const names = choose((list[list.length - 1][0] - list[0][0]) / HOUR), n = 1 + 2 * names.length, a = Array.from({ length: n }, () => new Float64Array(n + 1)), row = new Float64Array(n + 1);
    for (const [t, y] of list) { terms(names, t, row); row[n] = y; for (let i = 0; i < n; i++) { const r = a[i], q = row[i]; for (let j = i; j <= n; j++) r[j] += q * row[j]; } }
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) a[i][j] = a[j][i];
    for (let i = 0; i < n; i++) { // elimination
      let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(a[k][i]) > Math.abs(a[p][i])) p = k; [a[i], a[p]] = [a[p], a[i]]; if (Math.abs(a[i][i]) < 1e-9) return null;
      for (let k = 0; k < n; k++) if (k !== i) { const f = a[k][i] / a[i][i]; for (let j = i; j <= n; j++) a[k][j] -= f * a[i][j]; }
    }
    const c = a.map((r, i) => r[n] / r[i]), mean = list.reduce((q, x) => q + x[1], 0) / list.length; let off = 0, all = 0; const made = { names, c };
    for (const [t, y] of list) { off += (y - height(made, t)) ** 2; all += (y - mean) ** 2; }
    return { ...made, error: Math.sqrt(off / list.length), share: all ? 1 - off / all : 0 };
  }
  function terms(names, t, row) { const h = (t - ZERO) / HOUR; row[0] = 1; names.forEach((k, i) => { const x = SPEEDS[k] * h % 360 * RAD; row[1 + 2 * i] = Math.cos(x); row[2 + 2 * i] = Math.sin(x); }); }
  function height(f, t) { const h = (t - ZERO) / HOUR; let y = f.c[0]; f.names.forEach((k, i) => { const x = SPEEDS[k] * h % 360 * RAD; y += f.c[1 + 2 * i] * Math.cos(x) + f.c[2 + 2 * i] * Math.sin(x); }); return y; }
  const strength = (f, k) => { const i = f.names.indexOf(k); return i < 0 ? 0 : Math.hypot(f.c[1 + 2 * i], f.c[2 + 2 * i]); };

  /** A smooth line through hourly heights: (t) => height or null outside the list. */
  function curve(times, heights) {
    return t => {
      const x = (t - times[0]) / HOUR, i = Math.floor(x); if (i < 0 || i >= times.length || heights[i] == null) return null; const u = x - i; if (!u) return heights[i]; const b = heights[i], c = heights[i + 1]; if (c == null) return null;
      const a = heights[i - 1] ?? 2 * b - c, d = heights[i + 2] ?? 2 * c - b; return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
    };
  }
  /** High and low water between two times: [{t, high, height}]. Small wiggles are left out: some coasts have a double low or high water. */
  function turns(f, from, to) {
    const step = 10 * MIN, a = from - 8 * HOUR, b = to + 8 * HOUR, raw = []; let p = f(a), q = f(a + step);
    for (let t = a + 2 * step; t <= b; t += step) {
      const r = f(t); if (p != null && q != null && r != null && (q - p) * (r - q) <= 0 && (q !== p || q !== r)) { const k = p - 2 * q + r, x = k ? 0.5 * (p - r) / k : 0; raw.push({ t: t - step + x * step, high: q > p || q > r, height: q - 0.25 * (p - r) * x }); }
      p = q; q = r;
    }
    const ys = raw.map(x => x.height), least = Math.max(0.05, 0.18 * (Math.max(...ys) - Math.min(...ys))), out = []; // High and low take turns. Of a small wiggle only the highest or lowest point stays.
    for (const x of raw) {
      const last = out[out.length - 1]; if (!last) { out.push(x); continue; }
      if (last.high === x.high) { if (x.high ? x.height > last.height : x.height < last.height) out[out.length - 1] = x; } else if (Math.abs(x.height - last.height) >= least) out.push(x);
    }
    return out.filter(x => x.t >= from && x.t < to);
  }
  return { SPEEDS, DAY, fit, height, strength, curve, turns };
});
