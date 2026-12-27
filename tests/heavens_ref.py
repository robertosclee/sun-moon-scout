# Makes heavens.json: planets and stars from astropy (no refraction), to compare with heavens.js.
import json, random
from astropy.coordinates import EarthLocation, AltAz, SkyCoord, get_body, solar_system_ephemeris
from astropy.time import Time
from astropy.utils import iers
import astropy.units as u
iers.conf.auto_download = False
STARS = {'Sirius': (101.28716, -16.71612), 'Vega': (279.23473, 38.78369), 'Arcturus': (213.9153, 19.18241), 'Antares': (247.35192, -26.43200), 'Betelgeuse': (88.79294, 7.40706), 'Polaris': (37.95456, 89.26411), 'Canopus': (95.98796, -52.69566)}
random.seed(4); out = []
for _ in range(16):
    lat, lon, ms = random.uniform(-65, 65), random.uniform(-180, 180), random.randrange(1577836800000, 1861920000000, 60000)
    t = Time(ms / 1000, format='unix'); place = EarthLocation(lat=lat * u.deg, lon=lon * u.deg); frame = AltAz(obstime=t, location=place)
    with solar_system_ephemeris.set('builtin'):
        spots = {n: get_body(n.lower(), t, place) for n in ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']}
    spots.update({n: SkyCoord(ra=a * u.deg, dec=d * u.deg) for n, (a, d) in STARS.items()})
    for n, q in spots.items():
        h = q.transform_to(frame); out.append(dict(name=n, lat=round(lat, 4), lon=round(lon, 4), ms=ms, az=round(h.az.deg, 4), alt=round(h.alt.deg, 4)))
json.dump(out, open('heavens.json', 'w'), indent=0)
