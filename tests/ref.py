# Builds reference.json with astropy, an independent astronomy library (dev only).
import json,random,warnings; warnings.filterwarnings('ignore')
from astropy.utils import iers; iers.conf.auto_download=False; iers.conf.iers_degraded_accuracy='ignore'
from astropy.time import Time
from astropy.coordinates import EarthLocation,AltAz,get_body
import astropy.units as u
random.seed(7); out=[]
for i in range(150):
    lat=random.uniform(-85,85); lon=random.uniform(-180,180); h=random.choice([0,35,800,4000,11000])
    t=Time(random.uniform(Time('1990-01-01').unix,Time('2045-01-01').unix),format='unix')
    loc=EarthLocation(lat=lat*u.deg,lon=lon*u.deg,height=h*u.m); f=AltAz(obstime=t,location=loc)
    for b in('sun','moon'):
        c=get_body(b,t,loc).transform_to(f); out.append(dict(body=b.title(),lat=lat,lon=lon,h=h,ms=round(t.unix*1000),az=c.az.deg,alt=c.alt.deg))
json.dump(out,open('reference.json','w'))
