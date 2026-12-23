"""Build the continuous surrounding world relief using the atlas's DEM source."""
import importlib.util
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse

import numpy as np

spec = importlib.util.spec_from_file_location('terrain', Path(__file__).with_name('build-poetry-terrain.py'))
terrain = importlib.util.module_from_spec(spec)
spec.loader.exec_module(terrain)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path, required=True)
    args = parser.parse_args()
    terrain.CACHE = args.cache.resolve()
    terrain.CACHE.mkdir(parents=True, exist_ok=True)
    # Padding is for slope filtering; wrap the longitude and clamp polar rows.
    def fetch(key):
        z, x, y = key
        canonical = (z, x % (2 ** z), min(2 ** z - 1, max(0, y)))
        terrain.fetch(canonical)
        dst = terrain.CACHE / f'{z}-{x}-{y}.png'
        if not dst.exists():
            dst.write_bytes((terrain.CACHE / f'{canonical[0]}-{canonical[1]}-{canonical[2]}.png').read_bytes())
    keys = terrain.source_tiles((0, 0, 1, 1), 4)
    print(f'Preparing {len(keys)} surrounding DEM tiles', flush=True)
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(fetch, keys))
    terrain.relief(terrain.resample((0, 0, 1, 1), 4, 2048), (0, 0, 1, 1)).save(
        terrain.OUT / 'context.webp', quality=88, method=5)
    heights = np.rint(terrain.resample((0, 0, 1, 1), 4, 256, vertices=True))
    heights.astype('<u2').tofile(terrain.OUT / 'context-heights.bin')
    print('Built continuous world relief and 257 x 257 height grid', flush=True)
