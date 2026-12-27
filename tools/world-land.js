// Makes app/src/main/assets/www/land.js from the land outline of Natural Earth (public domain), as packed in world-atlas.
// Usage: node tools/world-land.js path/to/land-110m.json
const fs = require('fs'), path = require('path'), topo = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), { scale: k, translate: o } = topo.transform;
const arcs = topo.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * k[0] + o[0], y * k[1] + o[1]]; }); });
const ring = list => list.flatMap((i, n) => { const a = i < 0 ? [...arcs[~i]].reverse() : arcs[i]; return n ? a.slice(1) : a; });
const rings = topo.objects.land.geometries.flatMap(g => g.arcs).flat().map(ring).filter(r => r.length > 5);
const text = rings.map(r => JSON.stringify(r.flatMap(([x, y]) => [Math.round(x * 5) / 5, Math.round(y * 5) / 5]))).join(',\n');
fs.writeFileSync(path.join(__dirname, '../app/src/main/assets/www/land.js'), `// Outline of the land: lon, lat, lon, lat, … per piece. Made by tools/world-land.js from Natural Earth (public domain).\nvar LAND = [\n${text}\n];\n`);
