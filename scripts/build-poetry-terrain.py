"""Build offline relief and elevation tiles from AWS Terrain Tiles (Terrarium)."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
import math
from pathlib import Path
import threading
import time

import numpy as np
from PIL import Image, ImageDraw
import requests
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/poetry/geo/terrain'
LEFT, RIGHT = (72.5 + 180) / 360, (136 + 180) / 360
TOP, BOTTOM = [(1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2
               for lat in (54, 17.2)]
COLS, ROWS = 8, 6
# Larger-scale sources around the Qinling, the Sichuan basin and the Three Gorges.
FOCUS = {(4, 3), (4, 4), (5, 3), (5, 4), (3, 3), (3, 4)}
GEO = ROOT / 'public/poetry/geo'
RIVER_WIDTH = {'main': 0.135, 'regional': 0.088, 'local': 0.056}
MAIN_RIVERS = {'Chang Jiang', 'Yangtze', 'Huang', 'Heilong Jiang', 'Songhua', 'Tarim', 'Xi'}
REGIONAL_RIVERS = {
    'Dadu', 'Fen', 'Fuchun', 'Gan', 'Grand Canal', 'Han', 'Hongshui', 'Huai',
    'Jialing', 'Jinsha', 'Lancang', 'Liao', 'Min', 'Nen', 'Tongtian', 'Wei',
    'Wu', 'Xiang', 'Xun', 'Yalong', 'Yarlung', 'Yuan',
}
WORLD_SCALE = 0.085
PILOT_BOUNDS = (109.35, 30.15, 111.35, 31.35)  # A Yangtze / Three Gorges test corridor.
PILOT_BED_DEPTH_M = 42.0
PILOT_BED_FLAT_RADIUS_M = 3500.0
PILOT_VALLEY_RADIUS_M = 22000.0
local = threading.local()


def source_tiles(bounds, zoom):
    x, y, right, bottom = bounds
    n = 2 ** zoom
    margin = 12 / 256
    return [(zoom, i, j) for i in range(int(x*n-margin), int(right*n+margin)+1)
            for j in range(int(y*n-margin), int(bottom*n+margin)+1)]


def fetch(key):
    z, x, y = key
    path = CACHE / f'{z}-{x}-{y}.png'
    if path.exists():
        return
    if not hasattr(local, 'client'):
        local.client = requests.Session()
    for attempt in range(5):
        try:
            r = local.client.get(
                f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
                timeout=20)
            r.raise_for_status()
            with Image.open(BytesIO(r.content)) as im:
                if im.size != (256, 256):
                    raise ValueError('Unexpected DEM size')
                im.verify()
            path.write_bytes(r.content)
            return
        except (requests.RequestException, OSError, ValueError):
            if attempt == 4:
                raise
            time.sleep(1 + attempt)


def tile_bounds(i, j):
    dx, dy = (RIGHT - LEFT) / COLS, (BOTTOM - TOP) / ROWS
    return LEFT + i*dx, TOP + j*dy, LEFT + (i+1)*dx, TOP + (j+1)*dy


def resample(bounds, zoom, size, *, vertices=False):
    """Read a small mosaic, keeping a gutter for filtering and cross-tile slopes."""
    keys = source_tiles(bounds, zoom)
    x0, y0 = min(k[1] for k in keys), min(k[2] for k in keys)
    src = np.zeros(((max(k[2] for k in keys)-y0+1)*256,
                    (max(k[1] for k in keys)-x0+1)*256), dtype=np.float32)
    for z, x, y in keys:
        with Image.open(CACHE / f'{z}-{x}-{y}.png') as im:
            rgb = np.asarray(im.convert('RGB'), dtype=np.float32)
        row, col = (y-y0)*256, (x-x0)*256
        src[row:row+256, col:col+256] = rgb[:, :, 0]*256 + rgb[:, :, 1] + rgb[:, :, 2]/256 - 32768
    left, top, right, bottom = bounds
    pixels = 256 * 2**zoom
    scale = (right-left)*pixels/size
    if vertices:
        # Suppress sub-grid peaks that would otherwise alias into sharp spikes.
        src = gaussian_filter(np.maximum(src, 0), scale * 0.42)
        axis = np.linspace(0, 1, size+1, dtype=np.float64)
    else:
        axis = (np.arange(-6, size+6) + 0.5) / size
    x = (left + (right-left)*axis)*pixels - x0*256 - 0.5
    y = (top + (bottom-top)*axis)*pixels - y0*256 - 0.5
    return map_coordinates(src, np.meshgrid(y, x, indexing='ij'), order=1, mode='nearest')


def project_pixel(lng, lat, bounds, width, height):
    x = (lng + 180) / 360
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2
    return ((x - bounds[0]) / (bounds[2] - bounds[0]) * width,
            (y - bounds[1]) / (bounds[3] - bounds[1]) * height)


def feature_polygons(feature):
    if feature['type'] == 'Polygon':
        return [feature['coordinates']]
    if feature['type'] == 'MultiPolygon':
        return feature['coordinates']
    return []


def feature_lines(feature):
    if feature['type'] == 'LineString':
        return [feature['coordinates']]
    if feature['type'] == 'MultiLineString':
        return feature['coordinates']
    return []


def paint_country_mask(size, bounds, geo, *, gutter=0):
    mask = Image.new('L', (size + gutter * 2, size + gutter * 2), 0)
    draw = ImageDraw.Draw(mask)
    width = height = size
    for feature in geo['features']:
        geometry = feature['geometry']
        polygons = [geometry['coordinates']] if geometry['type'] == 'Polygon' else geometry['coordinates']
        for polygon in polygons:
            for ring_index, ring in enumerate(polygon):
                points = [project_pixel(lng, lat, bounds, width, height) for lng, lat, *_ in ring]
                points = [(x + gutter, y + gutter) for x, y in points]
                draw.polygon(points, fill=255 if ring_index == 0 else 0)
    return np.asarray(mask, dtype=np.uint8) > 0


def paint_water_overlay(image, bounds, water):
    side = image.width
    overlay = Image.new('RGBA', image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    pixels_per_map_unit = side / (916 / COLS)
    for lake in water['lakes']:
        for polygon in feature_polygons(lake):
            for ring_index, ring in enumerate(polygon):
                points = [project_pixel(lng, lat, bounds, side, side) for lng, lat, *_ in ring]
                if ring_index == 0:
                    draw.polygon(points, fill=(174, 201, 193, 170))
                    draw.line(points, fill=(204, 218, 204, 190), width=max(1, round(pixels_per_map_unit * 0.11)), joint='curve')
                else:
                    draw.polygon(points, fill=(0, 0, 0, 0))
    for river in water['rivers']:
        tier = 'main' if river['name'] in MAIN_RIVERS else 'regional' if river['name'] in REGIONAL_RIVERS else 'local'
        width = max(1, round(RIVER_WIDTH[tier] / WORLD_SCALE * pixels_per_map_unit))
        shore_width = width + max(1, round(0.12 / WORLD_SCALE * pixels_per_map_unit))
        for line in feature_lines(river):
            points = [project_pixel(lng, lat, bounds, side, side) for lng, lat, *_ in line]
            if len(points) < 2:
                continue
            draw.line(points, fill=(211, 220, 207, 145), width=shore_width, joint='curve')
            draw.line(points, fill=(174, 201, 193, 175), width=width, joint='curve')
    return Image.alpha_composite(image.convert('RGBA'), overlay).convert('RGB')


def clip_segment_to_rect(a, b, rect):
    """Liang-Barsky clip in lon/lat so the pilot channel has clean endpoints."""
    x0, y0 = a
    x1, y1 = b
    dx, dy = x1 - x0, y1 - y0
    left, bottom, right, top = rect
    p = (-dx, dx, -dy, dy)
    q = (x0 - left, right - x0, y0 - bottom, top - y0)
    lo, hi = 0.0, 1.0
    for pi, qi in zip(p, q):
        if abs(pi) < 1e-12:
            if qi < 0:
                return None
            continue
        t = qi / pi
        if pi < 0:
            lo = max(lo, t)
        else:
            hi = min(hi, t)
        if lo > hi:
            return None
    return ((x0 + lo * dx, y0 + lo * dy), (x0 + hi * dx, y0 + hi * dy))


def carve_pilot_channel(dem, bounds, water, *, gutter=0):
    """Add one shallow, explicitly illustrative channel test to the Yangtze DEM."""
    width, height = dem.shape[1], dem.shape[0]
    mask = Image.new('L', (width, height), 0)
    draw = ImageDraw.Draw(mask)
    found = False
    for river in water['rivers']:
        if river['name'] != 'Chang Jiang':
            continue
        for line in feature_lines(river):
            for a, b in zip(line, line[1:]):
                clipped = clip_segment_to_rect(a, b, PILOT_BOUNDS)
                if not clipped:
                    continue
                points = [project_pixel(lng, lat, bounds, width - gutter * 2, height - gutter * 2)
                          for lng, lat in clipped]
                points = [(x + gutter, y + gutter) for x, y in points]
                draw.line(points, fill=255, width=1)
                found = True
    if not found:
        return dem

    line_pixels = np.asarray(mask, dtype=np.uint8) > 0
    center_y = (bounds[1] + bounds[3]) / 2
    center_lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * center_y))))
    cosine = max(0.05, math.cos(math.radians(center_lat)))
    # Mercator pixel spacing converted to approximate ground metres at this tile's latitude.
    dx = 40075016.7 * (bounds[2] - bounds[0]) / max(1, width - 1) * cosine
    dy = 40075016.7 * (bounds[3] - bounds[1]) / max(1, height - 1) * cosine
    distance = distance_transform_edt(~line_pixels, sampling=(dy, dx))
    t = np.clip((distance - PILOT_BED_FLAT_RADIUS_M) /
                (PILOT_VALLEY_RADIUS_M - PILOT_BED_FLAT_RADIUS_M), 0, 1)
    smooth = t * t * (3 - 2 * t)
    depth = PILOT_BED_DEPTH_M * (1 - smooth)
    # Keep bathymetry intact: relief() uses negative heights outside the country
    # to distinguish the ocean from land. Only the illustrative land channel is carved.
    carved = np.maximum(0, dem.astype(np.float32) - depth.astype(np.float32))
    return np.where(dem > 0, carved, dem).astype(np.float32)


def relief(dem, bounds, geo=None, water=None):
    size = len(dem)-12
    left, top, right, bottom = bounds
    lat = np.arctan(np.sinh(np.pi*(1-2*np.linspace(top, bottom, len(dem)))))
    metres = (40075016.7 * (right-left) / size * np.cos(lat))[:, None].astype('f')
    land = np.maximum(0, dem)
    # Two scales of relief: broad ridges carry the ink wash, fine crests catch the light.
    def light(field, strength):
        south, east = np.gradient(field)
        dx, dy = east * strength / metres, south * strength / metres
        return (0.77*dx + 0.52*dy + 0.84) / np.sqrt(1 + dx*dx + dy*dy) - 0.84
    ink = 0.58*light(gaussian_filter(land, 0.65), 6.5) + 0.42*light(gaussian_filter(land, 2.2), 10)
    high = np.clip(land / 4400, 0, 1)
    valley = np.clip((gaussian_filter(land, 3) - land) / 550, 0, 0.7)
    shade = np.clip(ink * 88 - high * 28 - valley * 21, -134, 19)
    rgb = np.array([246, 237, 217], 'f') + shade[..., None] * np.array([1.08, 0.99, 0.81], 'f')
    rgb += high[..., None] * np.array([-10, 0, 5], 'f')
    country = (paint_country_mask(size, bounds, geo, gutter=6)
               if geo is not None else np.zeros(dem.shape, dtype=bool))
    rgb[(dem < 0) & ~country] = (209, 222, 215)
    image = Image.fromarray(np.clip(rgb[6:-6, 6:-6], 0, 255).astype('uint8'))
    return paint_water_overlay(image, bounds, water) if water is not None else image


def build():
    OUT.mkdir(exist_ok=True, parents=True)
    geo = json.loads((GEO / 'china.json').read_text(encoding='utf-8'))
    water = json.loads((GEO / 'china-water.json').read_text(encoding='utf-8'))
    overview = Image.new('RGB', (COLS*256, ROWS*256))
    base = np.zeros((ROWS*64+1, COLS*64+1), dtype=np.float32)
    detailed = []
    for j in range(ROWS):
        for i in range(COLS):
            bounds = tile_bounds(i, j)
            focus = (i, j) in FOCUS
            z, side = (8, 1440) if focus else (7, 720)
            image_dem = carve_pilot_channel(resample(bounds, z, side), bounds, water, gutter=6)
            img = relief(image_dem, bounds, geo, water)
            img.save(OUT / f'{i}-{j}.webp', quality=86, method=5)
            if focus:
                wide_dem = carve_pilot_channel(resample(bounds, 7, 720), bounds, water, gutter=6)
                wide = relief(wide_dem, bounds, geo, water)
            else:
                wide = img
            overview.paste(wide.resize((256, 256), Image.Resampling.LANCZOS), (256*i, 256*j))
            base[j*64:j*64+65, i*64:i*64+65] = np.rint(resample(bounds, 7, 64, vertices=True))
            if focus:
                patch = carve_pilot_channel(resample(bounds, 8, 192, vertices=True), bounds, water)
                detailed.append((i, j, patch))
        print(f'Built terrain row {j + 1}/{ROWS}', flush=True)
    # Apply the identical pilot channel to the shared national height grid. Doing
    # this once over the full grid keeps the cut continuous across coarse tiles.
    full_bounds = (LEFT, TOP, RIGHT, BOTTOM)
    base = carve_pilot_channel(base, full_bounds, water)
    overview.save(OUT / 'overview.webp', quality=90, method=5)
    # Each patch has the same shared edge samples as its neighbour. The runtime
    # interpolates those edge heights after vertical exaggeration to prevent cracks.
    with (OUT / 'heights.bin').open('wb') as f:
        np.rint(base).astype('<u2').tofile(f)
        for i, j, patch in detailed:
            f.write(bytes((i, j)))
            np.rint(patch).astype('<u2').tofile(f)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--fetch-only', action='store_true')
    args = parser.parse_args()
    CACHE = args.cache.resolve()
    CACHE.mkdir(parents=True, exist_ok=True)
    keys = set(source_tiles((LEFT, TOP, RIGHT, BOTTOM), 7))
    for a, b in FOCUS:
        keys.update(source_tiles(tile_bounds(a, b), 8))
    print(f'{len(keys)} public elevation tiles', flush=True)
    with ThreadPoolExecutor(max_workers=10) as pool:
        for count, _ in enumerate(pool.map(fetch, sorted(keys)), 1):
            if count % 100 == 0:
                print(count, flush=True)
    if not args.fetch_only:
        build()
