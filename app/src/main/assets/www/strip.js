// The time slider: hours slide under a fixed mark in the middle, coloured by daylight. It runs on past midnight.
function Strip(canvas, options) {
  'use strict';
  const { get, set, place } = options;
  const E = Engine, MIN = 60000, HOUR = 3600000, STEP = 5 * MIN, PX = 46 / HOUR; // width of one hour
  const COLORS = [[6, '#ffc72e'], [-0.833, '#ff9d2e'], [-4, '#e8734a'], [-8, '#3f6fc4'], [-12, '#2c4690'], [-18, '#1d2c63'], [-91, '#111a3a']];
  const PLAIN = [[-0.833, '#ffc72e'], [-6, '#3f6fc4'], ...COLORS.slice(4)]; // without the golden hour
  let heights = new Map(), key = '';

  function height(slot) {
    const p = place(), k = [p.lat, p.lon, p.ground, p.above].join();
    if (k !== key || heights.size > 5000) { heights = new Map(); key = k; }
    let a = heights.get(slot);
    if (a === undefined) { a = E.position('Sun', new Date(slot * STEP), p).alt; heights.set(slot, a); }
    return a;
  }

  function draw() {
    const r = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight; if (!w) return;
    if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
    const g = canvas.getContext('2d'), t = get(), tz = place().tz, X = x => w / 2 + (x - t) * PX, from = t - w / 2 / PX, to = t + w / 2 / PX;
    g.setTransform(r, 0, 0, r, 0, 0);
    for (let i = Math.floor(from / STEP); i * STEP <= to; i++) {
      const a = height(i); g.fillStyle = (Prefs.goldenStrip ? COLORS : PLAIN).find(c => a >= c[0])[1];
      g.fillRect(X(i * STEP), 0, STEP * PX + 0.7, h);
    }
    g.font = '600 13px system-ui,Roboto,sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
    // Quarter-hour steps also find the full hours of zones such as India and Nepal.
    for (let x = Math.ceil((from - HOUR) / (15 * MIN)) * 15 * MIN; x <= to; x += 15 * MIN) {
      const o = E.parts(new Date(x), tz), light = height(Math.floor(x / STEP)) >= -0.833;
      if (o.minute % 30) continue;
      g.fillStyle = light ? '#3a2a00' : '#e6ecff';
      g.globalAlpha = o.minute ? 0.45 : 0.9; g.fillRect(X(x), 0, 1.5, o.minute ? 6 : h); g.globalAlpha = 1;
      if (!o.minute) g.fillText(Prefs.hour(o.hour), X(x) + 5, h / 2 - 2);
    }
    g.fillStyle = '#fff'; g.strokeStyle = '#0009'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(w / 2 - 9, h); g.lineTo(w / 2, h - 11); g.lineTo(w / 2 + 9, h); g.closePath(); g.fill(); g.stroke();
    g.fillRect(w / 2 - 0.75, 0, 1.5, h - 11);
    canvas.setAttribute('aria-valuetext', Prefs.time(t, tz));
  }

  // Drag, with a short glide after letting go. A tap jumps to that time.
  let drag = null, glide = 0;
  canvas.addEventListener('pointerdown', e => { cancelAnimationFrame(glide); canvas.setPointerCapture(e.pointerId); drag = { x: e.clientX, x0: e.clientX, t: get(), v: 0, at: e.timeStamp }; });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dt = Math.max(1, e.timeStamp - drag.at);
    drag.v = 0.7 * drag.v + 0.3 * dx / dt; drag.x = e.clientX; drag.at = e.timeStamp; drag.t -= dx / PX;
    if (Math.abs(e.clientX - drag.x0) > 4) drag.moved = true;
    if (drag.moved) set(Math.round(drag.t / MIN) * MIN);
  });
  canvas.addEventListener('pointerup', e => {
    const d = drag; drag = null; if (!d) return;
    if (!d.moved) { const box = canvas.getBoundingClientRect(); set(Math.round((get() + (e.clientX - box.left - box.width / 2) / PX) / MIN) * MIN); return; }
    if (e.timeStamp - d.at > 60) return;
    let last = performance.now();
    const step = now => { const dt = Math.min(50, now - last); last = now; d.t -= d.v * dt / PX; d.v *= Math.pow(0.995, dt); set(Math.round(d.t / MIN) * MIN); if (Math.abs(d.v) > 0.02) glide = requestAnimationFrame(step); };
    glide = requestAnimationFrame(step);
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('keydown', e => { const n = { ArrowLeft: -5, ArrowRight: 5, PageDown: -60, PageUp: 60 }[e.key]; if (n) { e.preventDefault(); set(get() + n * MIN); } });
  return { draw };
}
