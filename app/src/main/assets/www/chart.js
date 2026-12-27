// One chart: lines over a coloured background, with a mark for the chosen moment. Drag over it to read values and to choose a moment.
// o: {title, x: [from, to], y: [low, high], xTicks: [[value, label]], yTicks, lines: [{name, color, pts: [[x, y]], dash, width, area}],
//     under(g, X, Y, w, h), over(g, X, Y, w, h), now() -> x, read(x) -> text, pick(x), live, step, height, zero}
// live: choose the moment during the drag instead of at the end.
(function () {
  'use strict';
  const INK = '#a4b0c2', FONT = '11px system-ui,Roboto,sans-serif';
  const open = new Set(); let dragging = null;

  function Chart(o) {
    const box = document.createElement('div'), head = document.createElement('div'), title = document.createElement('b'), read = document.createElement('span'), canvas = document.createElement('canvas'), H = o.height || 170;
    box.className = 'chart'; head.className = 'chartHead'; title.textContent = o.title; head.append(title, read); box.append(head);
    if (o.lines.length > 1) { // one line needs no key
      const key = document.createElement('div'); key.className = 'chartKey';
      for (const l of o.lines) { const i = document.createElement('i'), n = document.createElement('span'); i.style.borderTop = `${l.width || 2}px ${l.dash ? 'dashed' : 'solid'} ${l.color}`; n.append(i, l.name); key.append(n); }
      box.append(key);
    }
    box.append(canvas); canvas.style.height = H + 'px';
    if (o.pick) { canvas.tabIndex = 0; canvas.setAttribute('role', 'slider'); } else canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', o.title);
    let held = null, scale = null;
    const L = 38, R = 10, TOP = 8, B = 20;

    function paint() {
      const r = window.devicePixelRatio || 1, W = canvas.clientWidth; if (!W) return;
      if (canvas.width !== Math.round(W * r) || canvas.height !== Math.round(H * r)) { canvas.width = Math.round(W * r); canvas.height = Math.round(H * r); }
      const g = canvas.getContext('2d'), w = W - L - R, h = H - TOP - B, X = x => L + (x - o.x[0]) / (o.x[1] - o.x[0]) * w, Y = y => TOP + (o.y[1] - y) / (o.y[1] - o.y[0]) * h; scale = { w };
      g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H); g.font = FONT; g.lineJoin = 'round';
      g.save(); g.beginPath(); g.rect(L, TOP, w, h); g.clip(); if (o.under) o.under(g, X, Y, w, h); g.restore();
      g.fillStyle = INK; g.textBaseline = 'middle'; g.textAlign = 'right';
      for (const [v, name] of o.yTicks) { g.fillText(name, L - 6, Y(v)); g.fillStyle = v === o.zero ? '#ffffff90' : '#ffffff1c'; g.fillRect(L, Math.round(Y(v)), w, 1); g.fillStyle = INK; }
      g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      for (const [v, name] of o.xTicks) { const x = X(v); g.fillText(name, Math.max(L + 6, Math.min(W - 12, x)), H - 5); }
      g.save(); g.beginPath(); g.rect(L, TOP - 2, w, h + 4); g.clip();
      for (const l of o.lines) {
        g.beginPath(); let on = false, first = null, last = null;
        for (const p of l.pts) { if (p[1] == null) { on = false; continue; } const x = X(p[0]), y = Y(p[1]); on ? g.lineTo(x, y) : g.moveTo(x, y); on = true; first = first == null ? x : first; last = x; }
        g.strokeStyle = l.color; g.lineWidth = l.width || 2; g.setLineDash(l.dash || []); g.stroke(); g.setLineDash([]);
        if (l.area && first != null) { g.lineTo(last, TOP + h); g.lineTo(first, TOP + h); g.fillStyle = l.color + '26'; g.fill(); }
      }
      if (o.over) o.over(g, X, Y, w, h);
      const x = held == null ? o.now && o.now() : held; let text = '';
      if (x != null && x >= o.x[0] && x <= o.x[1]) {
        text = o.read(x); g.fillStyle = '#fff'; g.fillRect(X(x) - 0.75, TOP, 1.5, h);
        for (const l of o.lines) { const y = at(l.pts, x); if (y == null || l.quiet) continue; g.beginPath(); g.arc(X(x), Y(y), 5, 0, 7); g.fillStyle = l.color; g.fill(); g.strokeStyle = '#1b2331'; g.lineWidth = 2; g.stroke(); }
      }
      g.restore(); read.textContent = text; if (o.pick) canvas.setAttribute('aria-valuetext', text); else if (text) canvas.setAttribute('aria-label', `${o.title}. ${text}`);
    }

    const value = e => { const b = canvas.getBoundingClientRect(), v = o.x[0] + (e.clientX - b.left - L) / scale.w * (o.x[1] - o.x[0]); return Math.max(o.x[0], Math.min(o.x[1], v)); };
    let from = null;
    const move = e => { held = value(e); if (o.live && o.pick) o.pick(held); paint(); };
    canvas.addEventListener('pointerdown', e => { if (scale) from = { x: e.clientX, y: e.clientY, on: false }; });
    canvas.addEventListener('pointermove', e => {
      if (!from) return;
      if (!from.on) { if (Math.abs(e.clientX - from.x) < 5) return; from.on = true; dragging = canvas; canvas.setPointerCapture(e.pointerId); }
      move(e);
    });
    const end = tap => e => {
      if (!from) return; const on = from.on; from = null;
      if (tap) { const v = value(e); held = o.pick ? null : v; dragging = null; if (o.pick) o.pick(v); } else { held = null; dragging = null; }
      paint(); if (on && Chart.released) Chart.released();
    };
    canvas.addEventListener('pointerup', end(true)); canvas.addEventListener('pointercancel', end(false)); // a scroll of the page cancels it
    canvas.addEventListener('keydown', e => { const n = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key]; if (n && o.pick && o.now) { e.preventDefault(); o.pick(Math.max(o.x[0], Math.min(o.x[1], o.now() + n * (o.step || (o.x[1] - o.x[0]) / 100)))); } });
    new ResizeObserver(paint).observe(canvas);
    open.add({ canvas, paint });
    return box;
  }
  // The value of a line at x, between its points.
  function at(pts, x) {
    let lo = 0, hi = pts.length - 1; if (hi < 0 || x < pts[0][0] || x > pts[hi][0]) return null;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; pts[m][0] <= x ? lo = m : hi = m; }
    const [a, b] = [pts[lo], pts[hi]]; if (a[1] == null || b[1] == null) return null;
    return b[0] === a[0] ? a[1] : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
  }
  Chart.at = at;
  // Something else that has to follow the time, such as the world map.
  Chart.follow = (canvas, paint) => { new ResizeObserver(paint).observe(canvas); open.add({ canvas, paint }); };
  Chart.repaint = () => { for (const c of open) if (c.canvas.isConnected) c.paint(); else if (c.seen) open.delete(c); else c.seen = true; };
  Chart.dragging = () => !!dragging;
  window.Chart = Chart;
})();
