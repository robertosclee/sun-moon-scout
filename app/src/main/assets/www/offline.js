// Areas of the map that are kept on the phone. The tiles are those of OpenFreeMap, which allows this: a download the person starts, of at most 3,000 tiles and 50 MB, with at most 4 requests at a time.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.Offline = factory(); })(this, function () {
  'use strict';
  const TOP = 14, MOST = 3000, BYTES = 50e6, AT_ONCE = 4, RAD = Math.PI / 180, KEEP = 'map-areas', HOME = 'https://tiles.openfreemap.org/planet';
  const size = lat => 40075 * Math.cos(lat * RAD) / 2 ** TOP; // km across one of the smallest tiles
  const place = (lat, lon, z) => { const n = 2 ** z, s = Math.sin(lat * RAD); return { x: (lon + 180) / 360 * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n }; };
  /** The tiles of an area, [z, x, y]: the overview first, then the details from the middle outward. Never more than the source allows. */
  function area(lat, lon, km) {
    const c = place(lat, lon, TOP), r = km / size(lat), out = [], near = []; for (let y = Math.floor(c.y - r); y <= Math.floor(c.y + r); y++) for (let x = Math.floor(c.x - r); x <= Math.floor(c.x + r); x++) if (y >= 0 && y < 2 ** TOP) near.push([TOP, x, y, Math.max(Math.abs(x + 0.5 - c.x), Math.abs(y + 0.5 - c.y))]);
    near.sort((a, b) => a[3] - b[3]); const seen = new Set();
    for (let z = 0; z < TOP; z++) for (const [, x, y] of near) { const q = [z, x >> (TOP - z), y >> (TOP - z)], k = q.join('/'); if (!seen.has(k)) { seen.add(k); out.push(q); } }
    const n = 2 ** TOP; return [...out, ...near.map(q => [q[0], ((q[1] % n) + n) % n, q[2]])].slice(0, MOST);
  }
  /** How far the details reach when only so many of the tiles were saved, in km from the middle. */
  const reach = (lat, lon, km, count) => { const all = area(lat, lon, km); if (count >= all.length) return km; const last = all[Math.max(0, count - 1)], c = place(lat, lon, TOP); return last[0] < TOP ? 0 : Math.max(0, Math.round((Math.max(Math.abs(last[1] + 0.5 - c.x), Math.abs(last[2] + 0.5 - c.y)) - 0.5) * size(lat) * 10) / 10); };
  const inside = (a, lat, lon) => Math.abs(lat - a.lat) * 111.2 <= a.km && Math.abs(lon - a.lon) * 111.2 * Math.cos(lat * RAD) <= a.km;
  if (typeof window === 'undefined') return { area, reach, inside, MOST, size };

  // ---- Reading ----
  const key = q => 'https://saved.invalid/' + q, name = (z, x, y) => `${z}/${x}/${y}`; let open = null, template = null; const box = () => open || (open = window.caches ? caches.open(KEEP) : Promise.reject(new Error('no storage')));
  const pipe = (data, stream) => new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer();
  async function saved(q) { try { const r = await (await box()).match(key(q)); if (!r) return null; const d = await r.arrayBuffer(); return r.headers.get('x-zip') ? pipe(d, new DecompressionStream('gzip')) : d; } catch (e) { return null; } }
  /** Keeps data and gives the number of bytes. */
  async function put(q, data) { let d = data, zip = false; if (window.CompressionStream && window.DecompressionStream && data.byteLength) { d = await pipe(data, new CompressionStream('gzip')); zip = true; } await (await box()).put(key(q), new Response(d, { headers: zip ? { 'x-zip': '1' } : {} })); return d.byteLength; }
  async function load(z, x, y) {
    if (!template) template = (await App.getJson(HOME)).tiles[0];
    const r = await fetch(template.replace('{z}', z).replace('{x}', x).replace('{y}', y)); if (r.status === 404 || r.status === 204) return new ArrayBuffer(0); if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer();
  }
  const read = new Map(), jobs = new Map();
  /** A tile, decoded: from the phone or from the internet. only: 'saved' does not use the internet. null: an empty tile. */
  function tile(z, x, y, only) {
    const n = 2 ** z; x = ((x % n) + n) % n; const id = name(z, x, y), job = id + (only || ''); if (read.has(id)) { const t = read.get(id); read.delete(id); read.set(id, t); return Promise.resolve(t); }
    if (!jobs.has(job)) jobs.set(job, (async () => { let d = await saved(id); if (!d) { if (only) throw new Error('not saved'); d = await load(z, x, y); } const t = d.byteLength ? Tiles3D.read(d) : null; read.set(id, t); while (read.size > 40) read.delete(read.keys().next().value); return t; })().finally(() => jobs.delete(job)));
    return jobs.get(job);
  }
  let recording = null;
  /** Like fetch, for the pictures with ground heights. They are kept while an area is being saved. */
  async function picture(url) { const d = await saved(url); if (d) { if (recording) recording.urls.push(url); return new Response(d); } const r = await fetch(url); if (r.ok && recording) { const list = recording, copy = await r.clone().arrayBuffer(); list.bytes += await put(url, copy); list.urls.push(url); } return r; }

  // ---- Saving and removing ----
  const list = () => App.store.get('areas') || [], tiles = a => area(a.lat, a.lon, a.km).slice(0, a.count).map(q => name(...q));
  let stop = null;
  /** Saves an area. progress(share, bytes) is called on the way. Gives the area, or null when it was stopped or nothing could be saved. */
  async function save({ name: title, lat, lon, km }, progress) {
    if (stop) return null; const all = area(lat, lon, km), heights = { urls: [], bytes: 0 }; let next = 0, done = 0, bytes = 0, halt = false, failed = 0, full = false; stop = () => { halt = true; };
    const finished = new Set(); // the count is up to the first tile that is missing
    const worker = async () => {
      while (next < all.length && !halt) {
        const i = next++, q = all[i]; let ok = false;
        for (let go = 0; go < 3 && !ok && !halt; go++) { try { bytes += await put(name(...q), await load(...q)); ok = true; } catch (e) { if (e && e.name === 'QuotaExceededError') { halt = full = true; } else await new Promise(r => setTimeout(r, 800 * (go + 1))); } }
        if (ok) finished.add(i); else if (++failed > 8) halt = true; done++; progress(done / all.length, bytes); if (bytes > BYTES) { halt = full = true; }
      }
    };
    try { await Promise.all(Array.from({ length: AT_ONCE }, worker)); } finally { stop = null; }
    let count = 0; while (finished.has(count)) count++;
    const a = { name: title, lat, lon, km, count, at: Date.now() };
    a.far = reach(lat, lon, km, count); if (!a.far || (halt && !full)) { await forget([...finished].map(i => name(...all[i]))); return null; }
    await forget([...finished].filter(i => i >= count).map(i => name(...all[i])));
    recording = heights; App.forgetGround(); try { for (const [u, v] of [[0, 0], [0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) await Ground.skyline(App.groundTile, { lat: lat + u * a.far / 111.2, lon: lon + v * a.far / 111.2 / Math.cos(lat * RAD) }, 0); } catch (e) { /* the map works without the hills */ } recording = null;
    a.bytes = bytes + heights.bytes; a.heights = heights.urls; App.store.set('areas', [...list(), a]); if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); return a;
  }
  // Takes tiles away, except those that another area needs.
  async function forget(names, areas = list()) { const used = new Set(areas.flatMap(a => [...tiles(a), ...(a.heights || [])])), c = await box(); for (const q of names) if (!used.has(q)) { await c.delete(key(q)); read.delete(q); } }
  async function remove(a) { const rest = list().filter(x => x.at !== a.at); App.store.set('areas', rest); if (!rest.length) { read.clear(); open = null; await caches.delete(KEEP); return; } await forget([...tiles(a), ...(a.heights || [])], rest); }
  return { area, reach, inside, MOST, size, TOP, tile, picture, list, save, remove, stop: () => { if (stop) stop(); }, get busy() { return !!stop; }, get can() { return !!window.caches; } };
});
