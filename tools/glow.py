# Makes the sky glow map in app/src/main/assets/www/dark (used by glow.js). Needs numpy and Pillow: python3 tools/glow.py <work folder>
# Put these in the work folder first:
#  {date}_{x}_{y}.png: tiles of VIIRS_SNPP_GapFilled_BRDF_Corrected_DayNightBand_Radiance at zoom 6, rows 10 to 45, for the dates below, from
#    https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/<layer>/default/<date>/GoogleMapsCompatible_Level8/6/{y}/{x}.png
#  colormap.xml: the colour map of that layer, from gibs.earthdata.nasa.gov/colormaps
#  ne_land.json, ne_minor_islands.json, ne_lakes.json, ne_lakes_europe.json, ne_lakes_north_america.json: the 10m files of Natural Earth (public domain)
# How: the median radiance of four moonless dates, spread with the kernel C * a * D^(-e * (D/350)^g) up to 300 km, the form of Duriscoe and others (2018).
# C, e and g were fitted to 24 zenith measurements in the same article (root mean square error 0.11 in log10, so about a quarter).
# The satellite layer stops at 38 nW/cm2/sr. Brighter pixels count as 100, which fits the measurements near cities better.
import glob, json, os, re, sys, warnings
import numpy as np
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS = None; warnings.simplefilter('ignore')
SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../app/src/main/assets/www/dark/'); os.makedirs(OUT, exist_ok=True)
DATES = ['2025-09-22', '2023-09-18', '2024-09-28', '2025-03-27']; ROW0, ROW1 = 10, 46; TOP = 100
C, E, G, NEAR = np.exp(-6.37), 2.86, 0.36, 3

def radiance():
    lut = np.full(256, np.nan, np.float32)
    for m in re.finditer(r'rgb="(\d+),\d+,\d+" transparent="(\w+)".*?sourceValue="\[([-\d.]+),([-\d.INF+]+)[\])]"', open(f'{SRC}/colormap.xml').read()):
        if m[2] == 'false': lut[int(m[1])] = TOP if float(m[4]) > 1000 else (float(m[3]) + float(m[4])) / 2
    out = np.zeros(((ROW1 - ROW0) * 128, 8192), np.float32)
    for y in range(ROW0, ROW1):
        for x in range(64):
            days = []
            for d in DATES:
                try: q = np.asarray(Image.open(f'{SRC}/{d}_{x}_{y}.png').convert('RGBA'))
                except OSError: continue
                r = lut[q[..., 0]].copy(); r[(q[..., 3] == 0) | (q[..., 2] != q[..., 0])] = np.nan; days.append(r)
            if not days: continue
            r = np.nan_to_num(np.nanmedian(np.stack(days), axis=0)); r[r < 0.5] = 0
            out[(y - ROW0) * 128:(y - ROW0 + 1) * 128, x * 128:(x + 1) * 128] = r.reshape(128, 2, 128, 2).mean((1, 3))
    return out

def glow(rad):
    n, y0, band = 8192, ROW0 * 128, 32; full = np.zeros((n, n), np.float32); full[y0:y0 + len(rad)] = rad; out = np.zeros_like(full)
    for y in range(y0 - 256, y0 + len(rad) + 256, band):
        g = 40075 * np.cos(np.arctan(np.sinh(np.pi * (1 - 2 * (y + band / 2) / n)))) / n; r = int(300 / g) + 1; a = full[max(0, y - r):y + band + r]
        if not a.any(): continue
        t = y - max(0, y - r); h = int(2 ** np.ceil(np.log2(len(a) + 2 * r + 1))); k1 = np.arange(-r, r + 1) * g; d = np.hypot(k1[:, None], k1); D = np.hypot(d, NEAR)
        k = np.zeros((h, n), np.float32); k[:2 * r + 1, :2 * r + 1] = np.where(d < 300, C * D ** (-E * (D / 350) ** G), 0) * g * g; k = np.roll(k, (-r, -r), (0, 1))
        out[y:y + band] = np.fft.irfft2(np.fft.rfft2(a, (h, n)) * np.fft.rfft2(k), (h, n))[t:t + band]
    return np.maximum(out, 0).reshape(4096, 2, 4096, 2).mean((1, 3))

def land():
    n = 4096 * 4; im = Image.new('1', (n, n)); d = ImageDraw.Draw(im)
    def px(ring):
        s = np.sin(np.radians(np.clip([p[1] for p in ring], -85, 85))); x = (np.array([p[0] for p in ring]) + 180) / 360 * n; return list(zip(x, (0.5 - np.log((1 + s) / (1 - s)) / (4 * np.pi)) * n))
    for name, c in (('land', 1), ('minor_islands', 1), ('lakes', 0), ('lakes_europe', 0), ('lakes_north_america', 0)):
        for f in json.load(open(f'{SRC}/ne_{name}.json'))['features']:
            g = f['geometry']
            for poly in ([g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']) if g else []:
                for i, ring in enumerate(poly): d.polygon(px(ring), fill=c if i == 0 else 1 - c)
    return np.asarray(im).reshape(4096, 4, 4096, 4).mean((1, 3)) >= 0.7

light = glow(radiance()); v = np.round(255 * np.log1p(light / 0.02) / np.log1p(50 / 0.02)).clip(0, 255).astype(np.uint8); dry = land(); rows = [0] * 16
for f in glob.glob(OUT + '*.png'): os.remove(f)
for y in range(16):
    for x in range(16):
        at = np.s_[y * 256:y * 256 + 256, x * 256:x * 256 + 256]
        if v[at].max() < 3: continue
        rows[y] |= 1 << x; Image.fromarray(v[at]).save(f'{OUT}{x}_{y}.png', optimize=True); Image.fromarray(dry[at]).convert('1').save(f'{OUT}land_{x}_{y}.png', optimize=True)
print('ROWS in glow.js:', rows, 'brightest', light.max())
