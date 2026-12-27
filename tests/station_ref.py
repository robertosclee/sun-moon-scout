# Makes station.json: positions of the ISS from skyfield, to compare with station.js.
import json
from skyfield.api import EarthSatellite, load, wgs84
L1, L2 = '1 25544U 98067A   19156.50900463  .00003075  00000-0  59442-4 0  9992', '2 25544  51.6433  59.2583 0008217  16.4489 347.6017 15.51174618173442'
ts = load.timescale(builtin=True); sat = EarthSatellite(L1, L2, 'ISS', ts); out = []
for lat, lon in [(52.37, 4.89), (-33.9, 151.2), (0, -78)]:
    place = wgs84.latlon(lat, lon)
    for k in range(0, 5 * 1440, 7):
        t = ts.utc(2019, 6, 5, 12, k); alt, az, d = (sat - place).at(t).altaz()
        if alt.degrees > 12: out.append(dict(lat=lat, lon=lon, ms=round(t.utc_datetime().timestamp() * 1000), alt=round(alt.degrees, 3), az=round(az.degrees, 3), km=round(d.km, 1)))
json.dump(dict(tle=L1 + '\n' + L2, list=out), open('station.json', 'w'), indent=0)
