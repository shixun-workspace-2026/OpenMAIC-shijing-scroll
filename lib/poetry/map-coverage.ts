import * as THREE from 'three';

interface CoverageFeature {
  readonly properties: { readonly name?: string; readonly adcode?: string | number };
  readonly geometry: {
    readonly type: 'Polygon' | 'MultiPolygon';
    readonly coordinates: number[][][] | number[][][][];
  };
}

export interface CoverageGeoJson {
  readonly features: readonly CoverageFeature[];
}

export const DETAILED_MAP_MIN_LAT = 17.2;

function polygonsOf(feature: CoverageFeature): number[][][][] {
  return feature.geometry.type === 'Polygon'
    ? [feature.geometry.coordinates as number[][][]]
    : (feature.geometry.coordinates as number[][][][]);
}

/** Include every existing country/island ring and the unnamed maritime boundary feature. */
export function countryMapCoordinates(geo: CoverageGeoJson): number[][] {
  return geo.features
    .filter((feature) => feature.properties.name || feature.properties.adcode === '100000_JD')
    .flatMap((feature) => polygonsOf(feature).flat(2));
}

export function maritimeMapPolygons(geo: CoverageGeoJson) {
  return geo.features.flatMap((feature) => {
    const boundary = feature.properties.adcode === '100000_JD';
    if (!boundary && !feature.properties.name) return [];
    return polygonsOf(feature)
      .filter((polygon) => boundary || polygon[0]?.some(([, lat]) => lat < DETAILED_MAP_MIN_LAT))
      .map((coordinates) => ({
        kind: boundary ? ('boundary' as const) : ('island' as const),
        coordinates,
      }));
  });
}

/** Reuse source polygons at their real coordinates, independently of raster DEM resolution. */
export function createMaritimeMapLayer(
  geo: CoverageGeoJson,
  project: (lng: number, lat: number) => [number, number],
  heightAt: (x: number, z: number) => number,
) {
  const group = new THREE.Group();
  group.name = 'poetry-map-maritime-coverage';
  const polygons = maritimeMapPolygons(geo);
  if (polygons.length === 0) return group;
  const islandFill = new THREE.MeshBasicMaterial({ color: 0xf6edd9, side: THREE.DoubleSide });
  const islandOutline = new THREE.LineBasicMaterial({ color: 0x6f6656 });
  const boundaryFill = new THREE.MeshBasicMaterial({ color: 0x806b60, side: THREE.DoubleSide });

  for (const polygon of polygons) {
    const rings = polygon.coordinates.map((ring) => ring.map(([lng, lat]) => project(lng, lat)));
    if (!rings[0] || rings[0].length < 3) continue;
    const shape = new THREE.Shape(rings[0].map(([x, z]) => new THREE.Vector2(x, z)));
    for (const hole of rings.slice(1)) {
      shape.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, z))));
    }
    const geometry = new THREE.ShapeGeometry(shape);
    const vertices = geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i),
        z = vertices.getY(i);
      vertices.setXYZ(i, x, heightAt(x, z) + 0.08, z);
    }
    const fill = new THREE.Mesh(geometry, polygon.kind === 'boundary' ? boundaryFill : islandFill);
    fill.userData.mapGeometryKind = polygon.kind;
    group.add(fill);

    if (polygon.kind === 'island') {
      for (const ring of rings) {
        const lineGeometry = new THREE.BufferGeometry().setFromPoints(
          ring.map(([x, z]) => new THREE.Vector3(x, heightAt(x, z) + 0.09, z)),
        );
        group.add(new THREE.LineLoop(lineGeometry, islandOutline));
      }
    }
  }
  // All materials are shared within this group and released by the scene's existing disposal.
  return group;
}
