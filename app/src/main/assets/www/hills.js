// The land around the pin: loads the heights, and tells when the sun and moon really show above it.
(function () {
  'use strict';
  const P = Prefs, G = Ground, E = Engine, { s, store } = App, MIN = 60000;

  // ---- Ground heights as pictures (AWS Terrain Tiles) ----
  const tiles = new Map(); App.forgetGround = () => tiles.clear();
  App.groundTile = (z, x, y) => {
    const id = `${z}/${x}/${y}`;
    if (!tiles.has(id)) {
      if (tiles.size > 60) tiles.clear();
      const job = (async () => {
        const r = await Offline.picture(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${id}.png`); if (!r.ok) throw new Error('HTTP ' + r.status);
        const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = document.createElement('canvas'); c.width = c.height = 256;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); return g.getImageData(0, 0, 256, 256).data;
      })();
      job.catch(() => tiles.delete(id)); tiles.set(id, job);
    }
    return tiles.get(id);
  };

  // ---- The skyline of this place, kept for the last places ----
  const spot = () => [s.lat.toFixed(3), s.lon.toFixed(3), Math.round(s.above)].join(); let line = null, lineAt = '', busy = '', timer = 0;
  function take(at, l) { line = l; lineAt = at; const show = App.hills.top.alt > 0.3; if (show || shown) { shown = show; App.redrawSky(); App.sunDay(); App.ui.redraw(true); } for (const w of App.watchers) w.hills && w.hills(); }
  let shown = false;
  async function load() {
    const at = spot(); if (!P.hills || at === lineAt || at === busy) return;
    const kept = (store.get('skylines') || []).find(x => x.at === at); if (kept) return take(at, kept.line.map(v => v / 50));
    busy = at; try { const l = await G.skyline(App.groundTile, { lat: s.lat, lon: s.lon }, s.above); store.set('skylines', [{ at, line: l.map(v => Math.round(v * 50)) }, ...(store.get('skylines') || []).filter(x => x.at !== at)].slice(0, 25)); if (at === spot()) take(at, l); } catch (e) { /* offline: a flat horizon, as before */ }
    if (busy === at) busy = '';
  }
  const soon = () => { clearTimeout(timer); if (P.hills && lineAt !== spot()) timer = setTimeout(load, 2500); }; // only once the pin stays where it is
  App.hills = {
    /** 720 heights from north to the east, or null while they are unknown or switched off. */
    get line() { return P.hills && lineAt === spot() ? line : null; },
    get top() { const l = this.line; if (!l) return { alt: 0, az: 0 }; let i = 0; l.forEach((v, k) => { if (v > l[i]) i = k; }); return { alt: l[i], az: i * G.STEP }; },
    /** The real first and last light of the day, when the land changes it by two minutes or more: {first, last, parts}. */
    day(body) {
      const l = this.line; if (!l || this.top.alt < 0.3) return null; const key = [body, lineAt, App.day[0], s.ground, s.seaView].join(); if (key !== dayKey[body]) { dayKey[body] = key; days[body] = G.visible(l, body, App.day[0], App.day[1], s); }
      const parts = days[body], e = App.ev, rise = body === 'Sun' ? e.sunrise : e.moonrise, set = body === 'Sun' ? e.sunset : e.moonset, first = parts.length && parts[0][0] > App.day[0] ? parts[0][0] : null, last = parts.length && parts[parts.length - 1][1] < App.day[1] ? parts[parts.length - 1][1] : null;
      const late = first && rise && first - rise >= 2 * MIN, early = last && set && set - last >= 2 * MIN; return { parts, first: late ? first : null, last: early ? last : null, never: !parts.length && !!(rise || set) };
    }
  };
  const days = {}, dayKey = {};
  App.watchers.push({ day: soon, prefs: () => { soon(); App.redrawSky(); App.sunDay(); } }); soon();
})();
