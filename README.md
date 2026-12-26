# Sun Moon Scout

Android app that shows where the sun and moon are from any place, height and time (1900 to 2100), on a map, satellite photo, Street View or a plain sky view. For dates in the next 16 days it adds the cloud forecast.

## Install

Open the [latest release](../../releases/latest) on your phone, download the APK and open it. Android asks once to allow installs from your browser.

After that the app updates itself. It looks for a new release when it opens and at most once a day after that, and Android asks you to confirm each update. Version 1.0 has another signing key and no updater, so uninstall it first.

## Publish a new version

Raise the version code and version name in `app/build.gradle.kts` and push to `main`. GitHub tests the app and a real update on an emulator, signs the APK and adds it to Releases.

The signing key is in the `SIGNING_KEY` repository secret, as a base64 PKCS12 file. Keep a backup outside GitHub: without that key, no phone accepts an update. `app/release-key.sha256` is its public fingerprint.

There are two builds. `github` updates itself. `play` has no updater, because Google Play forbids it.

## Layout

- `app/src/main/assets/www/` is the whole user interface, in plain JavaScript.
  - `engine.js`: positions, rise and set, time zones, camera projection, cloud verdict. No DOM.
  - `sky.js`: draws the sky view and the Street View overlay.
  - `app.js`: screens, map, weather, search, settings.
  - `lib/`: Leaflet 1.9.4, Astronomy Engine 2.1.19, tz-lookup 11.8.0.
- `app/src/main/java/.../MainActivity.kt` hosts it in a WebView and handles location, outside links and OpenStreetMap requests.

## Build and test

Open the folder in Android Studio, or run `gradlew assembleGithubDebug` (JDK 17 or newer). The APK lands in `app/build/outputs/apk/github/debug/`.

`node --test tests/engine.test.js` checks the calculations. `tests/reference.json` holds positions from astropy, made by `tests/ref.py`.

## Services

| Service | Used for | Key | Limit |
|---|---|---|---|
| OpenStreetMap | Map, place search | No | Light personal use |
| Esri World Imagery | Satellite | No | Check Esri's terms before publishing |
| Open-Meteo | Weather, ground height | No | Free for non-commercial use |
| Google Maps JavaScript API | Street View in the app | Yes, yours | 5,000 free panorama loads a month as of December 2026 |

Restrict the Google key to the website `https://appassets.androidplatform.net/*`. The key is stored on the phone only.

## Limits

Rise and set times use a flat horizon, lowered for your height. Hills and buildings are not included. Air pressure and temperature shift the sun and moon slightly when they are close to the horizon.
