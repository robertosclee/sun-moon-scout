// Calculations for photographers. No DOM access. Lengths in mm for the lens and sensor, in metres for the scene, times in seconds.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Photo = factory();
})(this, function () {
  'use strict';
  const RAD = Math.PI / 180;
  const SENSORS = { full: [36, 24], apsc: [23.5, 15.6], canon: [22.3, 14.9], mft: [17.3, 13], inch: [13.2, 8.8], medium: [43.8, 32.9] };
  // The f-numbers on a lens are rounded. f/2.8 is really 2.83, and so on.
  const APERTURES = [1.2, 1.4, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11, 13, 14, 16, 18, 20, 22, 25, 29, 32], exact = n => 2 ** (Math.round(6 * Math.log2(n)) / 6);
  const SPEEDS = [8000, 6400, 5000, 4000, 3200, 2500, 2000, 1600, 1250, 1000, 800, 640, 500, 400, 320, 250, 200, 160, 125, 100, 80, 60, 50, 40, 30, 25, 20, 15, 13, 10, 8, 6, 5, 4].map(x => 1 / x).concat([0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.3, 1.6, 2, 2.5, 3.2, 4, 5, 6, 8, 10, 13, 15, 20, 25, 30, 60, 120, 240]);
  const ISOS = [50, 64, 80, 100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000, 10000, 12800, 25600];

  /** The shutter time that gives the same light with another aperture, ISO and grey filter (in stops). */
  function exposure(a, b) {
    const time = a.time * (exact(b.f) / exact(a.f)) ** 2 * (a.iso / b.iso);
    return { time: time * 2 ** (b.nd || 0), ev: Math.log2(exact(a.f) ** 2 / a.time) - Math.log2(a.iso / 100) };
  }
  // Largest blur that still looks sharp in a normal print. The usual 0.03 mm on a full-frame camera, smaller on smaller sensors.
  const blur = sensor => 0.03 * Math.hypot(...sensor) / Math.hypot(36, 24);
  function sharpness(focal, f, distance, sensor) {
    const c = blur(sensor), H = focal * focal / (f * c) + focal, s = distance * 1000;
    const near = s * (H - focal) / (H + s - 2 * focal), far = s >= H ? Infinity : s * (H - focal) / (H - s);
    return { hyperfocal: H / 1000, near: near / 1000, far: far / 1000, total: (far - near) / 1000 };
  }
  function view(focal, sensor, upright) {
    const [w, h] = upright ? [sensor[1], sensor[0]] : sensor, angle = x => 2 * Math.atan(x / 2 / focal) / RAD;
    return { w: angle(w), h: angle(h), wide: m => m * w / focal, high: m => m * h / focal };
  }
  /** Longest exposure in seconds before stars turn into stripes. dec: how far the stars are from the celestial equator. */
  function stars(focal, f, sensor, megapixels, dec) {
    const pixel = Math.sqrt(sensor[0] * sensor[1] / megapixels), slow = 1 / Math.max(0.05, Math.cos(dec * RAD)); // pixel in µm: mm² per million pixels
    return { npf: (35 * f + 30 * pixel) / focal * slow, rule: 500 / (focal * Math.hypot(36, 24) / Math.hypot(...sensor)), pixel };
  }
  const trail = seconds => seconds * 360 / 86164.1; // degrees the sky turns
  function lapse(event, video, fps, megabytes) { const photos = Math.round(video * fps); return { photos, interval: event / photos, gigabytes: photos * megabytes / 1024 }; }
  /** Where to stand so that something at height alt (degrees) with this radius sits on top of an object, or looks as big as it. */
  const behind = (tall, alt, radius) => ({ top: alt > 0.1 ? tall / Math.tan(alt * RAD) : null, same: tall / (2 * Math.tan(radius * RAD)) });
  function travel(from, az, metres) { const d = metres / 6371000, a = az * RAD, p = from.lat * RAD, q = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(a)); return { lat: q / RAD, lon: from.lon + Math.atan2(Math.sin(a) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(q)) / RAD }; }

  return { SENSORS, APERTURES, SPEEDS, ISOS, exposure, sharpness, view, stars, trail, lapse, behind, travel };
});
