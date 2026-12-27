// The 3D view: the buildings around the pin as plain blocks, seen from any height, with the sun, the moon and the shadows in the right place.
// The sky is drawn by sky.js. This canvas lies on top of it and is empty where the sky is, so a building hides the sun behind it.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), E = Engine, P = Prefs, { s, map } = App, RAD = Math.PI / 180, ZOOM = 14, REACH = 900, LOW = 1.6, HIGH = 400;
  const el = $('city'), PLAIN = [0.45, 0.47, 0.44], WATER = [0.27, 0.42, 0.55], GREEN = [0.36, 0.5, 0.31], ROAD = [0.62, 0.62, 0.61], PATH = [0.66, 0.6, 0.5], WALLS = [[0.80, 0.74, 0.67], [0.74, 0.66, 0.58], [0.82, 0.79, 0.74], [0.70, 0.62, 0.56]], ROOF = [0.60, 0.50, 0.45];
  const WIDTH = { motorway: 16, trunk: 14, primary: 11, secondary: 9, tertiary: 8, minor: 6, service: 4, track: 3, path: 2, rail: 3 };
  let gl = null, main = null, depth = null, target = null, origin = null, parts = [], state = 'none', token = 0, template = null, high = App.store.get('eye') || 30;

  // ---- From map tiles to triangles, in metres east, north and up of the origin ----
  const tileX = lon => (lon + 180) / 360 * 2 ** ZOOM, tileY = lat => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * 2 ** ZOOM;
  const metres = lat => 40075016.7 * Math.cos(lat * RAD) / 2 ** ZOOM; // the width of a tile
  function build(tile, tx, ty) {
    const size = metres(origin.lat), data = [], push = (x, y, z, n, c) => data.push(x, y, z, n[0], n[1], n[2], c[0], c[1], c[2]), UP = [0, 0, 1];
    const each = (name, f) => { const l = tile.layers[name]; if (l) for (let i = 0; i < l.length; i++) { const q = l.feature(i), k = size / l.extent; f(q, q.loadGeometry().map(r => r.map(p => [(tx - origin.x) * size + p.x * k, -((ty - origin.y) * size + p.y * k)]))); } };
    const polygons = rings => Tiles3D.classifyRings(rings.map(r => r.map(p => ({ x: p[0], y: -p[1] })))).map(q => q.map(r => r.slice(0, -1).map(p => [p.x, -p.y])));
    const flat = (poly, z, c) => { const pts = [], holes = []; poly.forEach((r, i) => { if (i) holes.push(pts.length); pts.push(...r); }); const t = Tiles3D.earcut(pts.flat(), holes); for (let i = 0; i < t.length; i += 3) { const [a, b, d] = [pts[t[i]], pts[t[i + 1]], pts[t[i + 2]]], turn = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) > 0; for (const p of turn ? [a, b, d] : [a, d, b]) push(p[0], p[1], z, UP, c); } };
    // The order gives the height, a few centimetres apart, so that they don't flicker.
    for (const name of ['landcover', 'park']) each(name, (q, g) => { if (q.type === 3 && !/sand|rock|ice/.test(q.properties.class)) for (const poly of polygons(g)) flat(poly, name === 'park' ? 0.04 : 0.02, GREEN); });
    each('water', (q, g) => { if (q.type === 3) for (const poly of polygons(g)) flat(poly, 0.06, WATER); });
    each('transportation', (q, g) => {
      const wide = WIDTH[q.properties.class] / 2; if (!wide || q.type !== 2 || q.properties.brunnel === 'tunnel') return; const c = wide < 2 ? PATH : ROAD, z = 0.08 + wide * 0.01;
      for (const line of g) for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!d) continue; const nx = -(b[1] - a[1]) / d * wide, ny = (b[0] - a[0]) / d * wide, ex = (b[0] - a[0]) / d * wide * 0.5, ey = (b[1] - a[1]) / d * wide * 0.5, A = [a[0] - nx - ex, a[1] - ny - ey], B = [b[0] - nx + ex, b[1] - ny + ey], C = [b[0] + nx + ex, b[1] + ny + ey], D = [a[0] + nx - ex, a[1] + ny - ey]; for (const p of [A, B, C, A, C, D]) push(p[0], p[1], z, UP, c); }
    });
    const ground = data.length / 9;
    each('building', (q, g) => {
      const h = q.properties.render_height, low = q.properties.render_min_height || 0; if (q.type !== 3 || q.properties.hide_3d || !(h > low)) return;
      for (const poly of polygons(g)) {
        const wall = WALLS[Math.abs(Math.round(poly[0][0][0] * 3 + poly[0][0][1] * 7)) % WALLS.length]; flat(poly, h, ROOF);
        poly.forEach((r, k) => {
          let area = 0; r.forEach((p, i) => { const n = r[(i + 1) % r.length]; area += p[0] * n[1] - n[0] * p[1]; }); const ring = (area > 0) === (k === 0) ? r : r.slice().reverse(); // the house on the left hand, so the outside faces right
          ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < 0.01) return; const n = [(b[1] - a[1]) / d, -(b[0] - a[0]) / d, 0]; for (const [p, z] of [[a, low], [b, low], [b, h], [a, low], [b, h], [a, h]]) push(p[0], p[1], z, n, wall); });
        });
      }
    });
    const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return { buffer, ground, count: data.length / 9 };
  }

  async function tile(a, b) {
    if (!template) template = (await App.getJson('https://tiles.openfreemap.org/planet')).tiles[0];
    const n = 2 ** ZOOM, res = await fetch(template.replace('{z}', ZOOM).replace('{x}', ((a % n) + n) % n).replace('{y}', b)); if (res.status === 404 || res.status === 204) return null; if (!res.ok) throw new Error(res.status); return Tiles3D.read(await res.arrayBuffer());
  }
  function tilesAround(x, y, r) { const want = []; for (let a = Math.floor(x - r); a <= Math.floor(x + r); a++) for (let b = Math.floor(y - r); b <= Math.floor(y + r); b++) if (b >= 0 && b < 2 ** ZOOM) want.push([a, b]); return want; }
  /** The buildings within some metres: [{high, rings}], in metres east and north of the place. */
  App.buildingsAround = async (lat, lon, reach) => {
    const x = tileX(lon), y = tileY(lat), size = metres(lat), want = tilesAround(x, y, reach / size), got = await Promise.all(want.map(q => tile(...q))), out = [];
    got.forEach((t, i) => {
      const l = t && t.layers.building; if (!l) return; const k = size / l.extent, [a, b] = want[i];
      for (let n = 0; n < l.length; n++) {
        const q = l.feature(n), high = q.properties.render_height; if (q.type !== 3 || q.properties.hide_3d || !high || (q.properties.render_min_height || 0) > 3) continue; // what floats above the ground lets the sun through below it
        for (const poly of Tiles3D.classifyRings(q.loadGeometry())) { const rings = poly.map(r => r.slice(0, -1).map(p => [(a - x) * size + p.x * k, (y - b) * size - p.y * k])); if (rings[0].some(p => Math.hypot(...p) < reach)) out.push({ high, rings }); }
      }
    });
    return out;
  };

  async function load() {
    const at = { lat: s.lat, lon: s.lon }, x = tileX(at.lon), y = tileY(at.lat), size = metres(at.lat);
    if (origin && state !== 'error' && Math.hypot(x - origin.at[0], y - origin.at[1]) * size < 300) return; // still well inside what is loaded
    const mine = ++token; state = 'loading'; tell();
    try {
      const want = tilesAround(x, y, REACH / size);
      const got = await Promise.all(want.map(q => tile(...q)));
      if (mine !== token || !gl) return; parts.forEach(p => gl.deleteBuffer(p.buffer)); origin = { lat: at.lat, x: Math.floor(x), y: Math.floor(y), at: [x, y] };
      parts = got.map((t, i) => t && build(t, ...want[i])).filter(Boolean); state = parts.some(p => p.count > p.ground) ? 'ok' : 'empty';
    } catch (e) { if (mine !== token) return; state = 'error'; }
    tell(); App.redrawSky();
  }
  // The height of the building at a spot, or null. A tap just beside a tower also counts.
  App.buildingHeight = async (lat, lon) => {
    const x = tileX(lon), y = tileY(lat), t = await tile(Math.floor(x), Math.floor(y)), l = t && t.layers.building; if (!l) return null; const px = (x % 1) * l.extent, py = (y % 1) * l.extent, slack = 12 / metres(lat) * l.extent; let best = null;
    for (let i = 0; i < l.length; i++) {
      const q = l.feature(i), high = q.properties.render_height; if (!high) continue;
      for (const r of q.loadGeometry()) {
        let inside = false, near = Infinity;
        for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
          const A = r[a], B = r[b]; if ((A.y > py) !== (B.y > py) && px < (B.x - A.x) * (py - A.y) / (B.y - A.y) + A.x) inside = !inside;
          const dx = B.x - A.x, dy = B.y - A.y, t = Math.max(0, Math.min(1, ((px - A.x) * dx + (py - A.y) * dy) / (dx * dx + dy * dy || 1))); near = Math.min(near, Math.hypot(A.x + t * dx - px, A.y + t * dy - py));
        }
        const far = inside ? 0 : near; if (far <= slack && (!best || far < best.far || (far === best.far && high > best.high))) best = { far, high };
      }
    }
    return best && best.high;
  };
  function tell() { $('cityNote').textContent = state === 'loading' ? T('Loading the buildings…') : state === 'error' ? T('The buildings did not load. Tap to try again.') : state === 'empty' ? T('No buildings are known here.') : ''; $('cityNote').hidden = !$('cityNote').textContent; }

  // ---- Drawing ----
  const VERTEX = `#version 300 es
    layout(location=0) in vec3 pos; layout(location=1) in vec3 normal; layout(location=2) in vec3 color;
    uniform highp vec3 eye; uniform vec3 right, up, ahead; uniform vec4 lens; uniform mat4 light; out vec3 n, c, p; out vec4 l;
    void main() { vec3 v = pos - eye; float z = dot(v, ahead); gl_Position = vec4(dot(v, right) * lens.x, dot(v, up) * lens.y, z * lens.z + lens.w, z); n = normal; c = color; p = pos; l = light * vec4(pos + normal * 0.6, 1.0); }`;
  const FRAGMENT = `#version 300 es
    precision highp float; precision highp sampler2DShadow; in vec3 n, c, p; in vec4 l; uniform vec3 sun, haze, eye; uniform float shine, sky; uniform sampler2DShadow shade; out vec4 o;
    void main() {
      float lit = max(dot(n, sun), 0.0); vec3 q = l.xyz * 0.5 + 0.5;
      if (lit > 0.0 && all(greaterThan(q, vec3(0.0))) && all(lessThan(q, vec3(1.0)))) { float a = 0.0; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) a += texture(shade, vec3(q.xy + vec2(i, j) / 2048.0, q.z - 0.0008)); lit *= a / 9.0; }
      vec3 k = c * (sky * (0.72 + 0.28 * n.z + 0.1 * n.x) + shine * lit * vec3(1.0, 0.93, 0.8));
      o = vec4(mix(k, haze, smoothstep(700.0, 6000.0, distance(p, eye)) * 0.9), 1.0);
    }`;
  function program(v, f) { const p = gl.createProgram(); for (const [t, x] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const q = gl.createShader(t); gl.shaderSource(q, x); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(q)); gl.attachShader(p, q); } gl.linkProgram(p); return { p, at: new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(p, k))) }) }; }
  function start() {
    gl = el.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true }); if (!gl) return false;
    main = program(VERTEX, FRAGMENT); depth = program(`#version 300 es
      layout(location=0) in vec3 pos; uniform mat4 light; void main() { gl_Position = light * vec4(pos, 1.0); }`, `#version 300 es
      precision mediump float; void main() {}`);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    target = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    const v = [], G = 30000; for (const [x, y] of [[-G, -G], [G, -G], [G, G], [-G, -G], [G, G], [-G, G]]) v.push(x, y, 0, 0, 0, 1, ...PLAIN); plain = { buffer: gl.createBuffer(), ground: 6, count: 6 }; gl.bindBuffer(gl.ARRAY_BUFFER, plain.buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); return true;
  }
  let plain = null;
  // The phone may take the graphics memory back while the app is in the background.
  el.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; origin = null; parts = []; });
  el.addEventListener('webglcontextrestored', () => { if (s.view === 'city') { start(); load(); } });
  function draw(p, from, all) { gl.bindBuffer(gl.ARRAY_BUFFER, p.buffer); for (const [i, at] of [[0, 0], [1, 12], [2, 24]]) if (all || !i) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, at); } else gl.disableVertexAttribArray(i); if (p.count > from) gl.drawArrays(gl.TRIANGLES, from, p.count - from); }

  App.drawCity = cam => {
    if (!gl && !start()) { $('cityNote').hidden = false; $('cityNote').textContent = T('This phone cannot draw the 3D view.'); return; }
    const r = Math.min(2, window.devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; if (el.width !== Math.round(w * r) || el.height !== Math.round(h * r)) { el.width = Math.round(w * r); el.height = Math.round(h * r); }
    const vec = (az, alt) => [Math.cos(alt * RAD) * Math.sin(az * RAD), Math.cos(alt * RAD) * Math.cos(az * RAD), Math.sin(alt * RAD)], q = E.position('Sun', new Date(s.t), s), sun = vec(q.az, q.alt), shine = Math.max(0, Math.min(1, (q.alt + 0.5) / 8)) * 0.85, sky = 0.24 + 0.36 * Math.max(0, Math.min(1, (q.alt + 10) / 16));
    const size = origin ? metres(origin.lat) : 1, eye = origin ? [(tileX(s.lon) - origin.x) * size, -(tileY(s.lat) - origin.y) * size, high] : [0, 0, high];
    // The light: looking from the sun at a square around the person.
    const wide = 1000, right = [Math.cos(q.az * RAD), -Math.sin(q.az * RAD), 0], top = [right[1] * sun[2], -right[0] * sun[2], right[0] * sun[1] - right[1] * sun[0]].map(v => -v), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mid = [eye[0], eye[1], 0], deep = 2500;
    const light = new Float32Array([right[0] / wide, top[0] / wide, -sun[0] / deep, 0, right[1] / wide, top[1] / wide, -sun[1] / deep, 0, right[2] / wide, top[2] / wide, -sun[2] / deep, 0, -dot(right, mid) / wide, -dot(top, mid) / wide, dot(sun, mid) / deep, 1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT);
    if (shine > 0) { gl.useProgram(depth.p); gl.uniformMatrix4fv(depth.at.light, false, light); gl.disable(gl.CULL_FACE); for (const p of parts) draw(p, p.ground, false); gl.enable(gl.CULL_FACE); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, el.width, el.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(main.p);
    const f = 1 / Math.tan(cam.hfov / 2 * RAD), near = Math.max(0.5, high / 20), away = 40000, U = main.at, haze = Sky.colors(q.alt)[1].match(/\d+/g).map(v => v / 255);
    gl.uniform3fv(U.eye, eye); gl.uniform3fv(U.right, [Math.cos(cam.heading * RAD), -Math.sin(cam.heading * RAD), 0]); gl.uniform3fv(U.up, vec(cam.heading, cam.pitch + 90)); gl.uniform3fv(U.ahead, vec(cam.heading, cam.pitch));
    gl.uniform4f(U.lens, f, f * w / h, (away + near) / (away - near), -2 * away * near / (away - near)); gl.uniformMatrix4fv(U.light, false, light); gl.uniform3fv(U.sun, sun); gl.uniform1f(U.shine, shine); gl.uniform1f(U.sky, sky); gl.uniform3fv(U.haze, haze);
    draw(plain, 0, true); for (const p of parts) draw(p, 0, true);
  };

  // ---- The height slider and moving about ----
  const slide = $('cityHeight'), toSlide = m => Math.round(1000 * Math.log(m / LOW) / Math.log(HIGH / LOW)), fromSlide = v => LOW * (HIGH / LOW) ** (v / 1000);
  function label() { $('cityHigh').textContent = P.metres(high, P.toLength(high) < 10 ? 1 : 0); slide.setAttribute('aria-valuetext', $('cityHigh').textContent); }
  function lift(m) { high = Math.max(LOW, Math.min(HIGH, m)); App.store.set('eye', high); slide.value = toSlide(high); label(); App.redrawSky(); }
  slide.oninput = () => { high = fromSlide(+slide.value); label(); App.redrawSky(); }; slide.onchange = () => App.store.set('eye', high);
  $('citySteps').querySelectorAll('button').forEach(b => { b.onclick = () => lift(+b.dataset.m); });
  $('cityGo').onclick = () => { const d = Math.max(8, high / 3) / 111320, z = App.cam.heading * RAD; App.setPin(s.lat + d * Math.cos(z), s.lon + d * Math.sin(z) / Math.cos(s.lat * RAD)); };
  $('cityNote').onclick = () => { if (state === 'error') load(); };
  $('cityBack').onclick = () => App.setView('street'); for (const b of document.querySelectorAll('.openCity')) b.onclick = () => App.setView('city');
  App.watchers.push({ view: v => { if (v === 'city') { if (gl || start()) load(); } }, day: () => { if (s.view === 'city' && gl) load(); }, prefs: () => { label(); tell(); } });
  slide.value = toSlide(high); label(); if (s.view === 'city') App.setView('city');
})();
