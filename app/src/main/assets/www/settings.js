// The settings screen. Every change works at once.
(function () {
  'use strict';
  const P = Prefs, { h, button } = App.ui, $ = id => document.getElementById(id);
  // [key, name, explanation, choices]. Without choices it is a switch.
  const FAR = [['auto', 'Same as the units above'], ['km', 'Kilometres'], ['mi', 'Miles'], ['au', 'Astronomical units (AU)']];
  const GROUPS = [
    ['General', [
      ['start', 'Start with', null, [['last', 'The last screen'], ['map', 'Map'], ['sky', 'Sky'], ['charts', 'Charts'], ['eclipses', 'Eclipses'], ['data', 'Data']]],
      ['look', 'Light or dark', 'The sky keeps its own colours. The colours of the map are under Map type.', [['system', 'Same as my phone'], ['light', 'Light'], ['dark', 'Dark']]],
      ['units', 'Units', null, [['metric', 'Metres, kilometres, °C'], ['imperial', 'Feet, miles, °F']]],
      ['sunIn', 'Distance to the sun', null, FAR],
      ['moonIn', 'Distance to the moon', null, FAR],
      ['coords', 'Coordinates', 'How the position of a place is written.', [['deg', 'Degrees'], ['dm', 'Degrees, minutes'], ['dms', 'Degrees, minutes, seconds'], ['utm', 'UTM'], ['mgrs', 'MGRS']]],
      ['digits', 'Decimals of heights and directions', null, [['1', '1 decimal'], ['2', '2 decimals']]],
      ['sort', 'Order of saved places', null, [['name', 'By name'], ['near', 'Nearest first'], ['new', 'Newest first']]],
      ['north', 'North', 'Magnetic north is what a compass needle shows. All directions follow this choice.', [['true', 'True north'], ['magnetic', 'Magnetic north']]],
      ['red', 'Red night mode', 'Keeps your eyes used to the dark. It always uses the dark screen.']]],
    ['Time', [
      ['clock', 'Clock', null, [['24', '24 hours'], ['12', '12 hours (am, pm)']]],
      ['week', 'First day of the week', 'In the calendars.', [['auto', 'Same as my phone'], ['1', 'Monday'], ['0', 'Sunday'], ['6', 'Saturday']]],
      ['seconds', 'Show seconds', 'The air can shift a real sunrise or sunset by a minute or more.'],
      ['zone', 'Time zone', 'Its name is under the place at the top of the screen.', [['place', 'Of the place on the map'], ['phone', 'Of my phone'], ['utc', 'UTC']]],
      ['keepTime', 'Keep the chosen date and time', 'The app opens at the moment you last looked at, instead of now.'],
      ['goldenStrip', 'Golden hour on the time bar']]],
    ['Map', [
      ['wedges', 'Golden hour directions', 'The yellow and orange wedges around sunrise and sunset.'],
      ['mapShadow', 'Shadow on the map', 'A line from the pin at the true length. Zoom in to see it.'],
      ['shadowColor', 'Colour of the shadow', null, [['#7a3cff', 'Purple'], ['#111111', 'Black'], ['#e5383b', 'Red'], ['#0b7dda', 'Blue']]]]],
    ['Sky, Live and 3D', [
      ['solstices', 'Longest and shortest day', 'Also draws the path of the sun on 21 June and 21 December. The map and the charts show them too.'],
      ['moon', 'Moon', 'The moon and its path on the map and in the sky.'],
      ['stars', 'Stars and planets', 'The star button in Sky and Live switches them too.', [['dark', 'When it is dark'], ['always', 'Always, also by day'], ['off', 'Never']]],
      ['figures', 'Constellations', 'Lines and names between the stars.'],
      ['milky', 'Milky Way'],
      ['pole', 'Point the sky turns around', 'At night. The pole star is next to it in the north.'],
      ['frame', 'Frame of my camera', 'Shows what fits in your picture. Choose the camera and lens under Data, Photo tools, Picture size.'],
      ['below', 'Sun and moon below the horizon', 'Shows where they are at night, under your feet.'],
      ['grid', 'Grid', null, [['sky', 'Only without the camera'], ['both', 'Also in Live'], ['off', 'Off']]],
      ['horizon', 'Horizon line in Live'],
      ['hills', 'Count the hills', 'Shows when the sun and moon really clear the land around you. Loads 1 to 3 MB for a new place.'],
      ['liveNow', 'Live starts at the current time', 'Turn it off to look at the date and time you chose.'],
      ['fullscreen', 'Live in full screen'],
      ['gyro', 'Use the gyroscope', 'Steadier. Turn it off if the picture drifts.']]],
    ['Charts', [
      ['night', 'Night in the charts', 'Also shows the part below the horizon.']]],
    ['Internet', [
      ['names', 'Look up place names', 'Sends the coordinates of the pin to OpenStreetMap.'],
      ['heights', 'Look up the ground height', 'Comes with the weather from Open-Meteo. Turn it off to keep the height you typed.']]]
  ];
  App.drawSettings = () => {
    const box = $('prefs'); box.textContent = '';
    for (const [title, items] of GROUPS) {
      box.append(h('h2', '', title));
      for (const [key, name, info, choices] of items) {
        const i = h(choices ? 'select' : 'input'); i.dataset.pref = key;
        if (choices) { for (const [v, n] of choices) { const o = h('option', '', n); o.value = v; i.append(o); } i.value = P[key]; } else { i.type = 'checkbox'; i.checked = P[key]; }
        i.onchange = () => { P.set(key, choices ? i.value : i.checked); App.applyPrefs(); };
        box.append(h('label', 'pref' + (choices ? ' choice' : ''), h('span', '', h('b', '', name), info && h('small', '', info)), i));
      }
    }
    box.append(h('div', 'row', button('', () => { P.reset(); App.applyPrefs(); App.drawSettings(); App.toast(T('All settings are back to standard.')); }, 'Back to the standard settings')));
  };
})();
