// Draws the sun and moon as seen through a camera. Used on its own (Sky) and on top of Street View.
(function () {
  'use strict';
  const SUN = '#ffb52e', MOON = '#a9c4ff';

  function skyColors(alt) {
    const stops = [[-18, '#050812', '#0a1020'], [-6, '#101a3a', '#4a3b5c'], [0, '#2b4a86', '#f08a4b'], [8, '#3f7fc9', '#b9d3ea'], [90, '#2f78cf', '#a5cdf0']];
    let i = 0; while (i < stops.length - 2 && alt > stops[i + 1][0]) i++;
    const [a0, t0, b0] = stops[i], [a1, t1, b1] = stops[i + 1], k = Math.max(0, Math.min(1, (alt - a0) / (a1 - a0)));
    const mix = (p, q) => 'rgb(' + [1, 3, 5].map(j => Math.round(parseInt(p.substr(j, 2), 16) * (1 - k) + parseInt(q.substr(j, 2), 16) * k)).join() + ')';
    return [mix(t0, t1), mix(b0, b1)];
  }

  function label(g, text, x, y, color) {
    g.lineWidth = 3; g.strokeStyle = '#000b'; g.strokeText(text, x, y);
    g.fillStyle = color; g.fillText(text, x, y);
  }

  // d: {sun, moon, sunPath, moonPath, phase, dip, hour(ms) -> label or null}
  function draw(canvas, cam, d, background) {
    const r = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
    const g = canvas.getContext('2d');
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '13px system-ui,Roboto,sans-serif'; g.lineJoin = 'round';
    const P = (az, alt) => Engine.project(az, alt, cam, w, h);
    // Lines are cut where they leave the view, because points near the camera plane shoot off to infinity.
    const line = (pts, color, width, dash) => {
      g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash || []); g.beginPath();
      let on = false;
      for (const [az, alt] of pts) {
        const q = P(az, alt);
        if (!q.front || Number.isNaN(q.x) || Math.abs(q.x) > 6 * w || Math.abs(q.y) > 6 * h) { on = false; continue; }
        on ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); on = true;
      }
      g.stroke(); g.setLineDash([]);
    };
    const ring = alt => { const a = []; for (let i = -180; i <= 180; i += 3) a.push([cam.heading + i, alt]); return a; };

    // A solar eclipse: how far the moon is off the sun, in sun radii.
    const flat = Math.cos(d.sun.alt * Math.PI / 180), offX = (((d.moon.az - d.sun.az + 540) % 360) - 180) * flat / d.sun.radius, offY = (d.moon.alt - d.sun.alt) / d.sun.radius;
    const size = d.moon.radius / d.sun.radius, off = Math.hypot(offX, offY), eclipse = off < 1 + size, dark = eclipse && off <= size - 1 && d.sun.up;

    if (background) {
      const hz = P(cam.heading, -d.dip), y = hz.front ? hz.y : (cam.pitch > 0 ? h * 2 : -h), c = skyColors(dark ? Math.min(d.sun.alt, -7) : d.sun.alt);
      const top = P(cam.heading, Math.min(89, cam.pitch + 60)), grad = g.createLinearGradient(0, top.front ? Math.min(top.y, y - 1) : y - h, 0, y);
      grad.addColorStop(0, c[0]); grad.addColorStop(1, c[1]);
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1d2a22'; g.beginPath();
      const pts = ring(-d.dip).filter(a => Math.abs(a[0] - cam.heading) <= 90).map(a => P(a[0], a[1])).filter(q => q.front);
      if (pts.length) { g.moveTo(pts[0].x, pts[0].y); pts.forEach(q => g.lineTo(q.x, q.y)); g.lineTo(pts[pts.length - 1].x, 1e5); g.lineTo(pts[0].x, 1e5); g.fill(); }
    } else if (d.horizon || !d.live) line(ring(0), d.live ? '#5ee08a' : '#ffffff90', d.live ? 3 : 1, d.live ? [] : [4, 5]);
    if (background ? d.grid !== 'off' : d.live && d.grid === 'both') {
      for (const a of [15, 30, 45, 60, 75]) {
        line(ring(a), '#ffffff2e', 1);
        const q = P(cam.heading, a); if (q.front) label(g, a + '°', w - 20, q.y, '#ffffffb0');
      }
      for (let z = 0; z < 360; z += 45) line(Array.from({ length: 16 }, (_, i) => [z + d.north, i * 5]), '#ffffff20', 1);
    }
    d.extremes.forEach((path, i) => line(path.map(p => (!d.below && p.alt < -1 ? [NaN, 0] : [p.az, p.alt])), SUN + 'a0', 1.3, i ? [2, 5] : [8, 5]));
    if (d.band) {
      line(d.band, '#c9b6ff30', 16); line(d.band, '#c9b6ff70', 2);
      const q = P(d.core.az, d.core.alt); if (q.front) { g.strokeStyle = '#d9ccff'; g.lineWidth = 2; g.beginPath(); g.arc(q.x, q.y, 9, 0, 7); g.stroke(); label(g, T('Milky Way centre'), q.x, q.y + 22, '#d9ccff'); }
    }

    ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].forEach((n, i) => {
      const q = P(i * 45 + d.north, -d.dip); if (q.front) label(g, T.dir(n), q.x, q.y + 14, '#fff');
    });

    const track = (path, color) => {
      line(path.map(p => (!d.below && p.alt < -1 ? [NaN, 0] : [p.az, p.alt])), color + 'b0', 2);
      for (const p of path) {
        if (!d.below && p.alt < -1) continue;
        const t = d.hour(p.t); if (!t) continue;
        const q = P(p.az, p.alt); if (!q.front || q.x < 0 || q.x > w || q.y < 0 || q.y > h) continue;
        g.fillStyle = color; g.beginPath(); g.arc(q.x, q.y, 3, 0, 7); g.fill();
        label(g, t, q.x, q.y - 12, color);
      }
    };
    if (d.showMoon) track(d.moonPath, MOON); track(d.sunPath, SUN);

    const f = w / 2 / Math.tan(cam.hfov / 2 * Math.PI / 180);
    const body = (b, name, color) => {
      const q = P(b.az, b.alt), m = 24;
      if (q.front && q.x > 0 && q.x < w && q.y > 0 && q.y < h) {
        const rad = Math.max(11, f * Math.tan(b.radius * Math.PI / 180));
        g.globalAlpha = b.up ? 1 : 0.45;
        if (name === 'Sun') {
          const gl = g.createRadialGradient(q.x, q.y, rad, q.x, q.y, rad * 3.5); gl.addColorStop(0, '#ffe08a99'); gl.addColorStop(1, '#ffe08a00');
          g.fillStyle = gl; g.beginPath(); g.arc(q.x, q.y, rad * 3.5, 0, 7); g.fill();
          g.fillStyle = color; g.beginPath(); g.arc(q.x, q.y, rad, 0, 7); g.fill();
        } else moon(g, q.x, q.y, rad, d.phase.angle, d.redMoon);
        g.globalAlpha = 1;
        label(g, b.up ? T(name) : T('{0} (below horizon)', T(name)), q.x, q.y + rad + 14, '#fff');
      } else {
        // Off screen: an arrow at the edge shows which way to turn.
        const a = Math.atan2(-q.dy, q.dx), s = Math.min((w / 2 - m) / Math.max(1e-6, Math.abs(Math.cos(a))), (h / 2 - m) / Math.max(1e-6, Math.abs(Math.sin(a))));
        const x = w / 2 + Math.cos(a) * s, y = Math.max(d.live ? 95 : m, Math.min(h - 102, h / 2 + Math.sin(a) * s)); // clear of the text above and the buttons below
        g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = color; g.strokeStyle = '#000a'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(14, 0); g.lineTo(-8, -10); g.lineTo(-8, 10); g.closePath(); g.stroke(); g.fill(); g.restore();
        label(g, T(name), Math.max(28, Math.min(w - 28, x)), y > h / 2 ? y - 22 : y + 22, color);
      }
    };
    if (d.pole) { const q = P(d.south ? 180 : 0, d.lat); if (q.front) { g.strokeStyle = '#ffffffb0'; g.lineWidth = 1.5; for (const n of [4, 10]) { g.beginPath(); g.arc(q.x, q.y, n, 0, 7); g.stroke(); } label(g, T(d.south ? 'South pole of the sky' : 'Pole star'), q.x, q.y + 22, '#fff'); } }
    if (d.frame) { // what fits in the picture of the person's own camera
      const a = f * Math.tan(d.frame.w / 2 * Math.PI / 180), b = f * Math.tan(d.frame.h / 2 * Math.PI / 180); g.lineWidth = 2; g.strokeStyle = '#000a'; g.strokeRect(w / 2 - a - 1, h / 2 - b - 1, 2 * a + 2, 2 * b + 2); g.strokeStyle = '#fff'; g.strokeRect(w / 2 - a, h / 2 - b, 2 * a, 2 * b);
    }
    if (d.live) { // the middle of the picture, which the numbers at the top describe
      g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 3; g.beginPath();
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(w / 2 + x * 6, h / 2 + y * 6); g.lineTo(w / 2 + x * 20, h / 2 + y * 20); }
      g.stroke(); g.shadowBlur = 0;
    }
    // During an eclipse both are drawn larger, so the bite is visible. The true distance and sizes are kept in proportion.
    const s = P(d.sun.az, d.sun.alt), a = P(d.sun.az, Math.min(89, d.sun.alt + 0.5));
    if (eclipse && s.front && s.x > 0 && s.x < w && s.y > 0 && s.y < h) {
      const R = Math.max(38, f * Math.tan(d.sun.radius * Math.PI / 180)), tilt = Math.atan2(a.x - s.x, s.y - a.y);
      g.save(); g.translate(s.x, s.y); g.rotate(tilt); if (!d.sun.up) g.globalAlpha = 0.45;
      const gl = g.createRadialGradient(0, 0, R * 0.9, 0, 0, R * (dark ? 3.2 : 2)); gl.addColorStop(0, dark ? '#ffffffd0' : '#ffe08a70'); gl.addColorStop(dark ? 0.25 : 1, dark ? '#dfe8ff55' : '#ffe08a00'); gl.addColorStop(1, '#ffe08a00');
      g.fillStyle = gl; g.beginPath(); g.arc(0, 0, R * 3.2, 0, 7); g.fill();
      g.fillStyle = SUN; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
      if (!dark) { g.beginPath(); g.arc(0, 0, R + 0.5, 0, 7); g.clip(); }
      g.fillStyle = '#0b1020'; g.beginPath(); g.arc(offX * R, -offY * R, size * R, 0, 7); g.fill();
      g.restore();
      label(g, T(dark ? 'Total eclipse' : 'Eclipse'), s.x, s.y + R + 16, '#fff');
    } else { if (d.showMoon && (d.below || d.moon.up)) body(d.moon, 'Moon', MOON); if (d.below || d.sun.up) body(d.sun, 'Sun', SUN); }
  }

  // Lit part of the moon. Waxing is lit on the right, as seen from the northern hemisphere.
  function moon(g, x, y, r, angle, red) {
    const k = Math.cos(angle * Math.PI / 180), wax = angle < 180;
    g.save(); g.translate(x, y); if (!wax) g.scale(-1, 1);
    g.fillStyle = '#3b4660'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
    g.fillStyle = red ? '#b5492c' : '#e8eeff'; g.beginPath(); g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
    g.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0); g.fill();
    g.strokeStyle = MOON; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke();
    g.restore();
  }
  window.Sky = { draw, moon, colors: skyColors, SUN, MOON };
})();
