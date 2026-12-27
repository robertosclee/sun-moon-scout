const test = require('node:test'), assert = require('node:assert'), C = require('../app/src/main/assets/www/coords.js');

// Checked against the GEOTRANS library (mgrs 1.5) and PROJ, also for 300 random places.
test('MGRS matches GEOTRANS, with the wide zones of Norway and Svalbard', () => {
  assert.equal(C.mgrs(60.39, 5.32).replace(/ /g, ''), '32VKN9723000510');
  assert.equal(C.mgrs(78.22, 15.65).replace(/ /g, ''), '33XWG1481383004');
  assert.equal(C.mgrs(78.9, 8.9).replace(/ /g, ''), '31XFH2659665215');
  assert.equal(C.mgrs(-33.857, 151.215).replace(/ /g, ''), '56HLH3487352266');
  assert.equal(C.mgrs(52.3731, 4.8926).replace(/ /g, ''), '31UFU2883904222');
  assert.equal(C.mgrs(0.0001, 0.0001).replace(/ /g, ''), '31NAA6603200011');
  assert.equal(C.mgrs(-0.0001, -0.0001).replace(/ /g, ''), '30MZE3396799988');
});
test('UTM', () => assert.equal(C.format(52.3731, 4.8926, 'utm'), '31U 628839 5804222'));
test('degrees, minutes and seconds round without 60', () => {
  assert.equal(C.format(52.3731, 4.8926, 'dms'), '52°22′23″N 4°53′33″E');
  assert.equal(C.format(-33.857, -70.99999, 'dms'), '33°51′25″S 71°00′00″W');
  assert.equal(C.format(52.3731, 4.8926, 'dm'), '52°22.386′N 4°53.556′E');
});
test('near the poles UTM falls back to degrees', () => assert.equal(C.format(89, 10, 'mgrs'), '89.00000°N 10.00000°E'));
