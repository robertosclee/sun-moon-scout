// The dark sky map: a layer over a dark map, the bar below it and the page in Data. The numbers come from glow.js.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), G = Glow, P = Prefs, { s, map } = App, { h, button, rows, note, num, km } = App.ui;
  // From a dark sky to a bright one: one line from deep blue to pale yellow, so that brighter light is also a brighter colour.
  const STEPS = [[22, 8, 14, 36, 205], [21.76, 18, 32, 74, 190], [21.6, 34, 48, 110, 180], [21.3, 72, 58, 132, 170], [20.5, 142, 62, 120, 165], [19.5, 206, 84, 80, 165], [18.9, 238, 128, 56, 170], [18.4, 250, 176, 74, 175], [17.5, 255, 236, 170, 185]];
  const colour = mag => { let i = 1; while (i < STEPS.length - 1 && mag < STEPS[i][0]) i++; const a = STEPS[i - 1], b = STEPS[i], f = Math.max(0, Math.min(1, (a[0] - mag) / (a[0] - b[0]))); return [1, 2, 3, 4].map(k => Math.round(a[k] + (b[k] - a[k]) * f)); };
  const TABLE = Array.from({ length: 256 }, (_, v) => colour(G.magnitude(G.ratio(v))));
  const Layer = L.GridLayer.extend({
    createTile(c, done) {
      const t = L.DomUtil.create('canvas', 'leaflet-tile'), n = 128, scale = G.SIZE / 2 ** c.z, x0 = c.x * scale, y0 = c.y * scale; t.width = t.height = n;
      G.load(x0, y0, x0 + scale, y0 + scale).then(() => {
        const g = t.getContext('2d'), d = g.createImageData(n, n), a = d.data; let k = 0;
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = TABLE[Math.round(G.value(x0 + (i + 0.5) * scale / n, y0 + (j + 0.5) * scale / n))]; a[k++] = q[0]; a[k++] = q[1]; a[k++] = q[2]; a[k++] = q[3]; }
        g.putImageData(d, 0, 0); done(null, t);
      }); return t;
    }
  });
  App.glowLayer = () => new Layer({ maxZoom: 20, attribution: 'NASA Black Marble' });

  // ---- The bar on the map ----
  const bar = $('glowBar'), label = x => T('{0} mag', T.dec(x.mag, 1)); let asked = 0;
  function show() {
    const on = s.view === 'map' && P.map === 'glow' && !App.noSignal && !App.eclipse; bar.hidden = !on; if (!on) return; const mine = ++asked;
    G.at(s.lat, s.lon).then(x => { if (mine === asked) $('glowText').replaceChildren(h('b', '', G.CLASSES[x.klass - 1].name), h('small', '', document.createTextNode(T('At the pin: class {0} of 9, {1}', x.klass, label(x))))); });
  }
  bar.onclick = () => App.openPage('dark'); App.glowBar = show;
  $('glowScale').style.background = `linear-gradient(90deg,${STEPS.map(q => `rgb(${q.slice(1, 4)}) ${Math.round((22 - q[0]) / 4.5 * 100)}%`)})`;

  // ---- The page ----
  let found = null;
  App.addPage('dark', { name: 'Dark sky', named: () => true, draw(box) {
    const key = s.lat.toFixed(3) + s.lon.toFixed(3), top = h('div'), list = h('div'), here = { lat: s.lat, lon: s.lon }; box.append(h('h2', 'title', 'Dark sky'), top, h('div', 'row', button('primary', () => { App.setMap('glow'); map.setZoom(8); }, 'Show the dark sky map')), list);
    G.at(s.lat, s.lon).then(x => {
      const c = G.CLASSES[x.klass - 1]; top.append(h('p', 'answer' + (x.klass < 4 ? ' yes' : ''), h('b', '', c.name), h('br'), c.text), rows(['Class', T('{0} of 9', x.klass), '1 is the darkest'], ['Brightness of the sky', label(x), 'Higher is darker. 22 is a sky without any lamps.'], ['Light of towns', x.ratio < 0.02 ? T('none') : T('{0}× the natural sky', T.dec(x.ratio, x.ratio < 1 ? 2 : 1))], ['Faintest star', T('magnitude {0}', T.dec(x.eye, 1)), 'For good eyes, without the moon']));
    });
    const fill = q => {
      list.replaceChildren(h('h2', '', 'Nearest darker places')); if (!q.length) return list.append(note('No darker place on land within 300 km.'));
      list.append(...q.map(x => button('aheadRow' + (x.klass < 4 ? ' top' : ''), () => { App.go(x.lat, x.lon, ''); App.setMap('glow'); map.setZoom(10); }, h('span', '', h('b', '', G.CLASSES[x.klass - 1].name), h('small', '', document.createTextNode(T('Class {0}, {1}', x.klass, label(x))))), h('em', '', document.createTextNode(`${km(x.km)} ${T.dir(Engine.compass(P.az(x.az)))}`)))),
        note('Tap a place to see it on the map. It is only a point in a dark area: look for a spot where you may stand, without lamps and with a free view.'));
    };
    if (found && found.key === key) fill(found.list); else { list.append(note('Looking for darker places…')); setTimeout(() => G.darker(here.lat, here.lon).then(q => { found = { key, list: q }; if (list.isConnected) fill(q); }), 30); }
    box.append(note('Our own estimate, from how much light satellites see and how light spreads through clear air, checked against 24 measured places in America. It can be off by one class. Snow, mist and lamps close by make the sky brighter. The middle of a city is brighter than the map says.'));
  } }, 'milky');
  App.watchers.push({ view: show, place: show, prefs: show });
})();
