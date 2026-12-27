// Makes app/src/main/assets/www/stars.js from the data of d3-celestial (https://github.com/ofrohn/d3-celestial, BSD 3-Clause).
// Download data/stars.6.json, data/starnames.json, data/constellations.json and data/constellations.lines.json to a folder, then: node tools/stars.js <folder>
const fs = require('fs'), path = require('path'), dir = process.argv[2], read = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const FAINTEST = 5, NAMED = 2.15;
const NAMES = `And Andromeda|Andromeda, Ant Air Pump|Luchtpomp, Aps Bird of Paradise|Paradijsvogel, Aqr Aquarius|Waterman, Aql Eagle|Arend, Ara Altar|Altaar, Ari Aries|Ram, Aur Charioteer|Voerman, Boo Herdsman|Ossenhoeder, Cae Chisel|Graveerstift, Cam Giraffe|Giraffe, Cnc Cancer|Kreeft, CVn Hunting Dogs|Jachthonden, CMa Great Dog|Grote Hond, CMi Little Dog|Kleine Hond, Cap Capricornus|Steenbok, Car Keel|Kiel, Cas Cassiopeia|Cassiopeia, Cen Centaur|Centaur, Cep Cepheus|Cepheus, Cet Whale|Walvis, Cha Chameleon|Kameleon, Cir Compasses|Passer, Col Dove|Duif, Com Berenice's Hair|Hoofdhaar, CrA Southern Crown|Zuiderkroon, CrB Northern Crown|Noorderkroon, Crv Crow|Raaf, Crt Cup|Beker, Cru Southern Cross|Zuiderkruis, Cyg Swan|Zwaan, Del Dolphin|Dolfijn, Dor Goldfish|Goudvis, Dra Dragon|Draak, Equ Little Horse|Veulen, Eri Eridanus|Eridanus, For Furnace|Oven, Gem Gemini|Tweelingen, Gru Crane|Kraanvogel, Her Hercules|Hercules, Hor Clock|Slingeruurwerk, Hya Sea Serpent|Waterslang, Hyi Little Water Snake|Kleine Waterslang, Ind Indian|Indiaan, Lac Lizard|Hagedis, Leo Leo|Leeuw, LMi Little Lion|Kleine Leeuw, Lep Hare|Haas, Lib Libra|Weegschaal, Lup Wolf|Wolf, Lyn Lynx|Lynx, Lyr Lyre|Lier, Men Table Mountain|Tafelberg, Mic Microscope|Microscoop, Mon Unicorn|Eenhoorn, Mus Fly|Vlieg, Nor Level|Winkelhaak, Oct Octant|Octant, Oph Serpent Bearer|Slangendrager, Ori Orion|Orion, Pav Peacock|Pauw, Peg Pegasus|Pegasus, Per Perseus|Perseus, Phe Phoenix|Phoenix, Pic Easel|Schilder, Psc Pisces|Vissen, PsA Southern Fish|Zuidervis, Pup Stern|Achtersteven, Pyx Ship's Compass|Kompas, Ret Net|Net, Sge Arrow|Pijl, Sgr Sagittarius|Boogschutter, Sco Scorpius|Schorpioen, Scl Sculptor|Beeldhouwer, Sct Shield|Schild, Ser Serpent|Slang, Sex Sextant|Sextant, Tau Taurus|Stier, Tel Telescope|Telescoop, Tri Triangle|Driehoek, TrA Southern Triangle|Zuiderdriehoek, Tuc Toucan|Toekan, UMa Great Bear|Grote Beer, UMi Little Bear|Kleine Beer, Vel Sails|Zeilen, Vir Virgo|Maagd, Vol Flying Fish|Vliegende Vis, Vul Little Fox|Vosje`;
const both = Object.fromEntries(NAMES.split(', ').map(x => [x.slice(0, 3), x.slice(4).split('|')]));
const FIX = { Navi: 'Gamma Cassiopeiae', Regor: 'Gamma Velorum' }; // nicknames of astronauts, better known by their catalogue name

const starNames = read('starnames.json'), round = x => Math.round(x * 100) / 100, stars = [], names = {}, used = new Set();
for (const f of read('stars.6.json').features.filter(x => x.properties.mag <= FAINTEST).sort((a, b) => a.properties.mag - b.properties.mag)) {
  const [ra, dec] = f.geometry.coordinates, name = f.properties.mag <= NAMED && (starNames[f.id] || {}).name;
  if (name && !used.has(name)) { used.add(name); names[stars.length] = [FIX[name] || name, (starNames[f.id] || {}).c]; }
  stars.push([round((ra + 360) % 360), round(dec), Math.round(f.properties.mag * 10) / 10, Math.round((+f.properties.bv || 0) * 10) / 10]);
}
const lines = read('constellations.lines.json').features.flatMap(f => f.geometry.coordinates.map(l => l.map(([ra, dec]) => [round((ra + 360) % 360), round(dec)])));
const figures = read('constellations.json').features.map(f => { const [ra, dec] = f.geometry.coordinates; if (!both[f.id]) throw new Error('No name for ' + f.id); return [f.id, ...both[f.id], round((ra + 360) % 360), round(dec), +f.properties.rank]; });
if (Object.keys(both).length !== 88) throw new Error('88 constellations expected');
const out = `// Made by tools/stars.js from d3-celestial by Olaf Frohn (BSD 3-Clause, see lib/licenses/d3-celestial.txt). Positions are for the year 2000, in degrees.
// stars: right ascension, declination, magnitude, colour (B-V), brightest first. names: by star number, with the constellation. figures: code, English, Dutch, right ascension, declination, rank (1 is best known).
var STARS = ${JSON.stringify({ stars: stars.flat(), names, lines: lines.map(l => l.flat()), figures })};
if (typeof module === 'object' && module.exports) module.exports = STARS;
`;
fs.writeFileSync(path.join(__dirname, '../app/src/main/assets/www/stars.js'), out); console.log(stars.length, 'stars', Object.keys(names).length, 'names', out.length, 'bytes');
