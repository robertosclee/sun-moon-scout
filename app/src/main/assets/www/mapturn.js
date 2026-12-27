// Turns the map. Leaflet can't, so its box is turned as a whole and the fingers are turned back.
// The direction at the top of the screen is the bearing: 90 means east is up.
(function () {
  'use strict';
  const RAD = Math.PI / 180, turned = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  let bearing = 0;

  // Dragging the map or a pin: the movement of the finger, in the directions of the turned map.
  const D = L.Draggable.prototype, down = D._onDown, move = D._onMove;
  D._onDown = function (e) { down.call(this, e); this._parentScale = { x: 1, y: 1 }; };
  D._onMove = function (e) {
    if (!bearing || (e.touches && e.touches.length > 1)) return move.call(this, e);
    const p = e.touches ? e.touches[0] : e, a = this._startPoint, [x, y] = turned(p.clientX - a.x, p.clientY - a.y, bearing * RAD), at = { clientX: a.x + x, clientY: a.y + y, target: e.target };
    move.call(this, { ...at, type: e.type, touches: e.touches ? [at] : undefined, preventDefault: () => e.cancelable && e.preventDefault() });
  };

  window.MapTurn = function (map, main, changed) {
    const el = map.getContainer(); let wide = false, pinch = null;
    map.mouseEventToContainerPoint = e => {
      const b = main.getBoundingClientRect(), [x, y] = turned(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2, bearing * RAD), size = [el.clientWidth, el.clientHeight];
      return L.point(x + size[0] / 2, y + size[1] / 2);
    };
    // A turned map needs a larger box, or the corners of the screen stay empty.
    function size(big) {
      const w = main.clientWidth, h = main.clientHeight, d = Math.ceil(Math.hypot(w, h) / 2) * 2; wide = big;
      Object.assign(el.style, big ? { width: d + 'px', height: d + 'px', left: Math.round((w - d) / 2) + 'px', top: Math.round((h - d) / 2) + 'px' } : { width: '', height: '', left: '', top: '' });
      map.invalidateSize({ animate: false, pan: true });
    }
    function set(b) {
      bearing = ((b % 360) + 360) % 360; if (bearing && !wide) size(true);
      el.style.transform = bearing ? `rotate(${-bearing}deg)` : ''; el.style.setProperty('--turn', bearing + 'deg');
      if (!bearing && wide && !pinch) size(false);
      changed(bearing);
    }
    // Two fingers turn it, after a clear twist, so that zooming alone keeps the map straight.
    const angle = e => Math.atan2(e.touches[1].clientY - e.touches[0].clientY, e.touches[1].clientX - e.touches[0].clientX) / RAD, diff = (a, b) => ((a - b + 540) % 360) - 180;
    el.addEventListener('touchstart', e => { if (e.touches.length === 2) { if (!wide) size(true); pinch = { from: angle(e), at: bearing, on: false }; } }, { capture: true, passive: true });
    el.addEventListener('touchmove', e => {
      if (!pinch || e.touches.length !== 2) return; const d = diff(angle(e), pinch.from);
      if (!pinch.on && Math.abs(d) > 10) { pinch.on = true; pinch.from = angle(e); if (api.began) api.began(); }
      if (pinch.on) set(pinch.at - diff(angle(e), pinch.from));
    }, { capture: true, passive: true });
    const end = e => { if (!pinch || e.touches.length > 1) return; pinch = null; const near = bearing < 6 || bearing > 354; setTimeout(() => { if (!pinch && (near || !bearing)) set(0); }, 350); }; // after Leaflet's own zoom has settled
    el.addEventListener('touchend', end, { passive: true }); el.addEventListener('touchcancel', end, { passive: true });
    const api = { set, get bearing() { return bearing; }, resize: () => { if (wide) size(true); else map.invalidateSize(); } };
    return api;
  };
})();
