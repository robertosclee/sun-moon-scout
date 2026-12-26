// Writes app/src/main/assets/www/towns.js: towns inside the path of each total or annular eclipse until 2060.
// Run it in a folder with the npm package all-the-cities installed (GeoNames data): node tools/eclipse-towns.js
const path = require('path'), fs = require('fs'), www = path.join(__dirname, '../app/src/main/assets/www');
const cities = require(require.resolve('all-the-cities', { paths: [process.cwd()] })), E = require(path.join(www, 'eclipse.js'));
const all = cities.filter(c => c.population >= 20000 && !/^PPLX/.test(c.featureCode)).map(c => ({ name: c.name, country: c.country, lat: c.loc.coordinates[1], lon: c.loc.coordinates[0], size: c.population })).sort((a, b) => b.size - a.size);
const out = {};
for (const e of E.solar(Date.UTC(2026, 11, 1), 33.1)) {
  if (e.kind === 'partial') continue;
  const line = E.path(e).line, max = e.kind === 'total' ? 30 : 12, picked = [];
  for (const c of all) {
    if (!line.some(p => E.distance(p, c) < 700)) continue;
    // Spread over the path: a big town first, then others at least 130 km away, or 30 km across a border.
    if (picked.some(p => E.distance(p, c) < (p.country === c.country ? 130 : 30))) continue;
    const q = E.local(e, c.lat, c.lon);
    if (q.kind === e.kind && q.length > 20000 && q.alt > 2) picked.push(c);
    if (picked.length === max) break;
  }
  if (picked.length) out[e.id] = picked.map(c => [c.name, c.country, +c.lat.toFixed(3), +c.lon.toFixed(3)]);
}
fs.writeFileSync(path.join(www, 'towns.js'), '// Towns in the path of each eclipse, made by tools/eclipse-towns.js. Data: GeoNames, CC BY 4.0.\nvar TOWNS = {\n' + Object.entries(out).map(([k, v]) => `  '${k}': ${JSON.stringify(v)}`).join(',\n') + '\n};\n');
