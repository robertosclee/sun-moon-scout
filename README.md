# Sun Moon Scout

Android app that shows where the sun and moon are from any place, height and time (1900 to 2100), on a map, satellite photo, Street View, a plain sky view or the live camera picture. For dates in the next 16 days it adds the cloud forecast. The map comes in nine kinds (dark, topographic and one that works without internet among them), turns with two fingers or with the phone, shows its scale and the height you look from, measures distances, and shows the shadow of an object of any height to scale. Saved places and dates open from the bookmark at the top, and a saved date can send notifications a week, a day or some hours before. The 3D view shows the buildings as blocks from any height up to 400 m, with their shadows. Sky and Live also show stars, constellations and planets, and point the way to one you choose. The Solar panels page in Data gives the best direction and tilt from past weather, and what your own panels would give. The Charts tab shows the day, the year, the moon, a 3D dome, shadows and the world map with day and night. The Data tab lists rise, set, twilight, day length, moon phases, the Milky Way, eclipses, photo moments, saved places, saved dates and photo tools (exposure, depth of field, picture size, sharp stars, star trails, time-lapse, moon behind a building). It also has a dark sky map with the nearest darker places, tides next to the sun times, a photo trip planner that ranks the coming days by light, moon and weather, and two places side by side. Moments go to the phone's calendar with a reminder.

## Install

Open the [latest release](../../releases/latest) on your phone, download the APK and open it. Android asks once to allow installs from your browser.

After that the app updates itself. It looks for a new release when it opens and at most once a day after that, and Android asks you to confirm each update. Version 1.0 has another signing key and no updater, so uninstall it first.

## Definitions

Apps differ here, so times can too.

| Name | Meaning |
|---|---|
| Civil, nautical, astronomical twilight | Sun down to 6°, 12°, 18° below the horizon |
| Blue hour | Sun 8° to 4° below the horizon |
| Golden hour | Sun 4° below to 6° above the horizon |
| Supermoon | Full moon nearer than 360,000 km |
| Milky Way visible | Its centre at least 3° up and the sun 18° or more below the horizon |
| Low moon, for photos | Moon 0° to 10° up while the sun is within 6° of the horizon |

## Eclipses

The Eclipses tab lists every solar and lunar eclipse of the next 25 years. Each one has a map with the path and the covered part of the sun, exact times at the pin, a simulation, towns inside the path, and a check for hills and for clouds in past years.

Longest duration and path width match NASA's published values for 2027, 2028 and 2030 within 2 seconds and 5 km (`tests/eclipse.test.js`). Close to the edge of the path other sources can differ by 10 seconds or more, because they take a slightly different size for the moon, whose edge is not smooth. The hill check uses ground heights of about 30 m per pixel and leaves out buildings and trees.

## Languages

English and Dutch, chosen in the settings. The English text in the code is the key, `nl.js` has the Dutch, and `tests/language.test.js` finds texts without a translation. `explain.js` has the explanations in both languages.

## Live view

The phone's compass is often a few degrees off, and more near metal. The Compass button shows its accuracy and how to calibrate it. The Align button lets you drag the drawn sun or moon onto the real one. Pictures and sensor data stay on the phone unless you share a picture.

## Publish a new version

Raise the version code and version name in `app/build.gradle.kts` and push to `main`. GitHub tests the app and a real update on an emulator, signs the APK and adds it to Releases.

The signing key is in the `SIGNING_KEY` repository secret, as a base64 PKCS12 file. Keep a backup outside GitHub: without that key, no phone accepts an update. `app/release-key.sha256` is its public fingerprint.

There are two builds. `github` updates itself. `play` has no updater, because Google Play forbids it.

## Layout

- `app/src/main/assets/www/` is the whole user interface, in plain JavaScript.
  - `engine.js`: positions, rise and set, time zones, camera projection, cloud verdict. No DOM.
  - `almanac.js`: twilights, moon phases, Milky Way, eclipses, photo moments and tables. No DOM.
  - `sky.js`: draws the sky view and the overlay on Street View and the camera.
  - `heavens.js`: stars, constellations and planets. No DOM. `skytools.js`: finding and naming them, and looking around with the phone. `stars.js`: made by `tools/stars.js`.
  - `solar.js`: sunlight on a tilted panel (Hay and Davies model, within 0.5% of pvlib for a year of weather). No DOM. `solarpage.js`: the Solar panels page.
  - `ground.js`: ground heights and the skyline of the land. No DOM. `hills.js`: loads them and shows the real rise and set.
  - `outlook.js`: colour of the sunset, meteor showers, northern lights and the best moments. `station.js`: passes of the space stations. No DOM. `ahead.js`: the Ahead page, its notifications and the data for the widget.
  - `align.js`: when the sun or moon stands behind a building. No DOM. `alignpage.js`: the map tool and the Alignments page.
  - `shade.js`: when the sun reaches a spot between buildings. No DOM. `homesun.js`: the Sun at home page. `share.js`: the picture and text of a moment, and opening such a text.
  - `glow.js`: how bright the night sky is. No DOM. `darkpage.js`: the map layer and the Dark sky page. `dark/`: the map itself, made by `tools/glow.py`.
  - `tide.js`: high and low water, and the tide of other days. No DOM. `tidepage.js`: the Tides page.
  - `offline.js`: areas kept on the phone. `vectormap.js`: draws the Simple map from vector tiles, and the screen to save an area.
  - `trip.js`: ranks the moments of a trip. No DOM. `trippage.js`: the Trip planner page. `compare.js`: two places side by side. `calendar.js`: adds moments to the phone's calendar.
  - `strip.js`: the time slider.
  - `chart.js`: one line chart that can be dragged. `charts.js`: the Charts tab, and the charts on other screens. `land.js`: made by `tools/world-land.js`.
  - `photo.js`: calculations for photographers. No DOM. `tools.js`: the Photo tools page.
  - `prefs.js`: the settings and how times, distances and directions are written. `settings.js`: the settings screen.
  - `eclipse.js`: shadow path and what one spot sees. No DOM. `eclipses.js`: the Eclipses tab and map. `towns.js`: made by `tools/eclipse-towns.js`.
  - `i18n.js`, `nl.js`, `explain.js`: languages and explanations.
  - `dates.js`: saved dates, and the star in the time bar.
  - `data.js`, `live.js`: the Data and Live tabs.
  - `app.js`: screens, map, weather, search, settings.
  - `lib/`: Leaflet 1.9.4, Astronomy Engine 2.1.19, tz-lookup 11.8.0, satellite.js 5.0.0.
- `app/src/main/java/.../MainActivity.kt` hosts it in a WebView and handles permissions, outside links and OpenStreetMap requests. `Reminders.kt` shows the notifications. `Background.kt` opens the page without a screen every few hours, to look at the forecast. `SunWidget.kt` is the widget. `Page.kt` holds what the screen and the background share. `LiveView.kt` reads the motion sensors and lens data. `PhoneCalendar.kt` writes events in a calendar of the phone.

## Build and test

Open the folder in Android Studio, or run `gradlew assembleGithubDebug` (JDK 17 or newer). The APK lands in `app/build/outputs/apk/github/debug/`.

`node --test tests/*.test.js` checks the calculations. `coords.js` (UTM and MGRS) was compared with GEOTRANS and PROJ. `tests/reference.json` holds positions from astropy, made by `tests/ref.py`.

## Services

| Service | Used for | Key | Limit |
|---|---|---|---|
| OpenStreetMap | Standard and dark map, place search, name of the pin | No | Light personal use |
| Esri basemaps | Satellite, place names, topographic and quiet map | No | Check Esri's terms before publishing |
| Open-Meteo | Weather, ground height | No | Free for non-commercial use |
| Open-Meteo archive | Clouds in past years | No | Free for non-commercial use |
| Open-Meteo marine | Height of the sea | No | Free for non-commercial use |
| OpenFreeMap | 3D view, Simple map and saved areas | No | Free, attribution needed. A download for offline use: at most 3,000 tiles and 50 MB, 4 at a time |
| NASA GIBS | City lights at night, and the measurements behind the dark sky map | No | Open data, attribution needed |
| Natural Earth | Outline of the land on the world map, packed in the app | No | Public domain |
| Terrain Tiles on AWS | Hills | No | Open data, attribution needed |
| [CelesTrak](https://celestrak.org), or [Where the ISS at](https://wheretheiss.at) when it fails | Orbits of the space stations | No | Fetched at most twice a day |
| [NOAA SWPC](https://www.swpc.noaa.gov) | Forecast of northern lights | No | Public domain |
| Google Maps JavaScript API | Street View in the app | Yes, yours | 5,000 free panorama loads a month as of December 2026 |

Restrict the Google key to the website `https://appassets.androidplatform.net/*`. The key is stored on the phone only.

## Limits

Rise and set times use a flat horizon, lowered for your height. Rise and set behind hills are shown beside them. Air pressure and temperature shift the sun and moon slightly when they are close to the horizon.

The dark sky map is our own estimate: satellite measurements of light (VIIRS), spread through the air with the kernel of [Duriscoe and others (2018)](https://repository.library.noaa.gov/view/noaa/21007) and fitted to 24 of their measurements at the zenith (typical error a quarter of the brightness). City centres are brighter than it says. No standard map of light pollution is used.

Tides come from a sea model with cells of about 8 km. For other dates `tide.js` fits 21 tidal waves to the past year. Good enough to plan photos, not for navigation.

`lib/tiles3d.js` is earcut 3.3.0, @mapbox/vector-tile 3.0.0 and pbf 5.2.1 bundled with esbuild (`--format=iife --global-name=Tiles3D`), exporting `earcut`, `classifyRings` and `read`.

The meteor showers come from the calendar of the [International Meteor Organization](https://www.imo.net). The colour of a sunset is our own estimate from the cloud forecast, not a measurement. The chance of northern lights uses the magnetic latitude and the three day Kp forecast, which is often off by one or two steps.
