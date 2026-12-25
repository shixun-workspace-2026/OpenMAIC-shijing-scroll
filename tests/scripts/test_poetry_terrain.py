"""Regression checks for DEM processing before offline atlas textures are built."""
import importlib.util
import math
from pathlib import Path
import unittest

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('poetry_terrain', ROOT / 'scripts/build-poetry-terrain.py')
terrain = importlib.util.module_from_spec(spec)
spec.loader.exec_module(terrain)


def bounds_for(left, bottom, right, top):
    def merc_y(lat):
        return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2
    return ((left + 180) / 360, merc_y(top), (right + 180) / 360, merc_y(bottom))


class PoetryTerrainTests(unittest.TestCase):
    def test_carving_preserves_ocean_and_below_sea_level_values(self):
        dem = np.full((64, 64), 100, dtype=np.float32)
        dem[:, :12] = -80
        dem[24:30, 32:38] = -15
        water = {'rivers': [{
            'name': 'Chang Jiang', 'type': 'LineString',
            'coordinates': [[109.4, 30.7], [111.3, 30.7]],
        }]}
        result = terrain.carve_pilot_channel(dem, bounds_for(*terrain.PILOT_BOUNDS), water)
        np.testing.assert_array_equal(result[dem <= 0], dem[dem <= 0])
        self.assertTrue(np.any(result[dem > 0] < dem[dem > 0]))
        self.assertTrue(np.all(result[dem > 0] >= 0))

    def test_ocean_is_water_colored_for_atlas_and_world_relief(self):
        dem = np.full((28, 28), -80, dtype=np.float32)
        bounds = bounds_for(120, 20, 130, 30)
        empty_country = {'features': []}
        for geo in (None, empty_country):
            image = terrain.relief(dem, bounds, geo, {'rivers': [], 'lakes': []})
            self.assertEqual(image.size, (16, 16))
            np.testing.assert_array_equal(np.asarray(image)[8, 8], [209, 222, 215])

    def test_inland_depression_keeps_land_color(self):
        dem = np.full((28, 28), -80, dtype=np.float32)
        bounds = bounds_for(80, 40, 90, 50)
        country = {'features': [{'geometry': {
            'type': 'Polygon',
            'coordinates': [[[79, 39], [91, 39], [91, 51], [79, 51], [79, 39]]],
        }}]}
        image = terrain.relief(dem, bounds, country)
        self.assertFalse(np.array_equal(np.asarray(image)[8, 8], [209, 222, 215]))


if __name__ == '__main__':
    unittest.main()
