import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  countryMapCoordinates,
  createMaritimeMapLayer,
  maritimeMapPolygons,
  type CoverageGeoJson,
} from '@/lib/poetry/map-coverage';
import { overviewMapView } from '@/lib/poetry/map-camera';

const geo: CoverageGeoJson = JSON.parse(readFileSync('public/poetry/geo/china.json', 'utf8'));
const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const project = (lng: number, lat: number): [number, number] => [
  ((lng - 72.5) / 63.5 - 0.5) * 916 * 0.085,
  ((mercator(54) - mercator(lat)) / (mercator(54) - mercator(17.2)) - 0.5) * 692 * 0.085,
];

describe('complete country and maritime map coverage', () => {
  it('keeps southern island and unnamed maritime line coordinates in nationwide framing', () => {
    const coords = countryMapCoordinates(geo);
    expect(Math.min(...coords.map(([, lat]) => lat))).toBeCloseTo(3.4);
    const boundary = geo.features.find((feature) => feature.properties.adcode === '100000_JD')!;
    const point = (boundary.geometry.coordinates as number[][][][])[0][0][0];
    expect(coords).toContainEqual(point);
  });

  it('supplements tiny southern polygons from the existing dataset without changing coordinates', () => {
    const polygons = maritimeMapPolygons(geo);
    expect(polygons.filter((polygon) => polygon.kind === 'island').length).toBeGreaterThan(100);
    expect(polygons.filter((polygon) => polygon.kind === 'boundary')).toHaveLength(10);
    const sourcePolygons = geo.features.flatMap((feature) =>
      feature.geometry.type === 'Polygon'
        ? [feature.geometry.coordinates]
        : feature.geometry.coordinates,
    );
    for (const polygon of polygons) expect(sourcePolygons).toContain(polygon.coordinates);
  });

  it.each([0, 0.3])('fits the southernmost rings with right-hand occlusion %s', (occlusion) => {
    const points = countryMapCoordinates(geo).map(([lng, lat]) => {
      const [x, z] = project(lng, lat);
      return new THREE.Vector3(x, 0, z);
    });
    const view = overviewMapView(1.6, points, {
      rightOccludedRatio: occlusion,
      fillX: 0.92,
      fillY: 0.88,
    });
    const camera = new THREE.PerspectiveCamera(40, 1.6, 0.12, 2000);
    camera.position.copy(view.camPos);
    camera.lookAt(view.target);
    camera.updateMatrixWorld();
    for (const point of points) {
      const screen = point.clone().project(camera);
      expect(screen.x).toBeGreaterThan(-1);
      expect(screen.x).toBeLessThan(1 - 2 * occlusion);
      expect(Math.abs(screen.y)).toBeLessThan(0.95);
    }
  });

  it('renders island symbols and maritime line polygons beyond the detailed DEM edge', () => {
    const group = createMaritimeMapLayer(geo, project, () => 0);
    const fills = group.children.filter((object) => object instanceof THREE.Mesh);
    expect(fills.filter((object) => object.userData.mapGeometryKind === 'boundary')).toHaveLength(
      10,
    );
    const box = new THREE.Box3().setFromObject(group);
    expect(box.max.z).toBeGreaterThan((692 * 0.085) / 2);
    expect(box.max.z).toBeCloseTo(project(112, 3.4)[1], 3);
    expect(box.min.y).toBeGreaterThan(0);
    const materials = new Set<THREE.Material>();
    group.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
        object.geometry.dispose();
        for (const material of [object.material].flat()) materials.add(material);
      }
    });
    materials.forEach((material) => material.dispose());
  });
});
