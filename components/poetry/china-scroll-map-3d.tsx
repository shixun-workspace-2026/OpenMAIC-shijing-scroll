'use client';

import { POETRY_REGIONS_3D as POETRY_REGIONS } from '@/lib/poetry/poetry-regions-3d';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LocateFixed, MapPin, Minus, Plus, Rotate3d } from 'lucide-react';
import {
  POETRY_GEO_LANDMARKS,
  type GeoLandmarkEntry,
  type GeoPlaceResult,
  type GeoRouteSegment,
} from '@/lib/poetry/geo-gazetteer';
import {
  POETRY_MOUNTAINS,
  projectChina,
  type MapMountainItem,
} from '@/components/poetry/china-scroll-map';
import type { MapThemePalette, ProvinceTintSpec } from '@/lib/poetry/map-palette';
import { applyCameraViewportOffset, overviewMapView, routeFacingMapView } from '@/lib/poetry/map-camera';
import {
  countryMapCoordinates,
  createMaritimeMapLayer,
  DETAILED_MAP_MIN_LAT,
  maritimeMapPolygons,
} from '@/lib/poetry/map-coverage';
import { boxesOverlap, placeAnchoredMapLabel, type ScreenBox } from '@/lib/poetry/map-label-layout';
import { createProvinceHover, placeProvinceHint } from '@/lib/poetry/map-province-hover';
import { mapLandmarkFocusView, mapLandmarkForPlace, visibleLandmarkModelForPlace } from '@/lib/poetry/map-landmarks';
import { MapLandmarkInstances, resolveMapLandmarkTargets, planRiverLandmark } from '@/lib/poetry/map-landmark-instances';
import { completeRouteInk } from '@/lib/poetry/route-ink';
import type { ArchetypePlaceCandidate } from '@/lib/poetry/landmark-archetypes';
import { landmarkStandingPoint, occludedByLandmark } from '@/lib/poetry/landmark-access';
import { poemRouteKey, type PoemMapFocus } from '@/lib/poetry/poem-geography';
import {
  activeJourneyRoute,
  classifyRouteTravelMode,
  containsRegion,
  routeProgress,
  type MapJourney,
  type PoetryMapLayer,
  type RouteTravelMode,
} from '@/lib/poetry/map-exploration';
import styles from './china-scroll-map-3d.module.css';
import { ShijingGuideTrigger } from './shijing-usage-guide';

import {
  decodeTerrain,
  decodeTerrainContext,
  type Terrain,
  type TerrainContext,
} from '@/lib/poetry/terrain-height';
import { createTerrainLayer, type ChinaGeoJson, type ChinaWaterJson } from './poetry-terrain';
import {
  buildTerrainAwareRoute,
  buildRiverSnappedPoints,
  isOccludedByForegroundTerrain,
  isOnWaterAt,
  sampleGradeAt,
  type RouteElevationProfile,
} from '@/lib/poetry/terrain-route';
import { createWaterGeometryLayer } from '@/lib/poetry/water-geometry';
import {
  createSongSkiffModel,
  type SkiffMotionMode,
  type SongSkiffController,
} from '@/lib/poetry/skiff-model';
import { SKIFF_BERTH_MAX_SCALE, SKIFF_MOORING_CLEARANCE } from '@/lib/poetry/skiff-placement';
import { buildSkiffNavigation, sampleSkiffNavigation, type SkiffNavigationProfile } from '@/lib/poetry/skiff-navigation';
import { MovingMapFrameQuality } from '@/lib/poetry/map-frame-quality';
import { createRiverNavigationTerrain } from '@/lib/poetry/river-navigation-terrain';
import {
  advanceTravelerStride, travelerFootHeight, travelerFrame,
  travelerDirection, travelerFrontBiasedDirection, travelerAtlasFrame, TRAVELER_ATLAS, type TravelerDirection,
} from '@/lib/poetry/traveler-motion';
import {
  buildTravelerSteering, sampleTravelerSteering, travelerBendSpeed,
  smoothTravelerSpeed, turnTravelerHeading, type TravelerSteeringProfile,
  travelerFrameDelta, travelerWaterPace,
} from '@/lib/poetry/traveler-steering';

interface MapData {
  geo: ChinaGeoJson;
  terrain: Terrain;
  overview: HTMLImageElement;
  surroundings: HTMLImageElement;
  context: TerrainContext;
}

const TRAVELER_SPRITES = {
  directional: TRAVELER_ATLAS.src,
  walk: '/poetry/characters/traveler/scholar-walk-strip.webp',
  climb: '/poetry/characters/traveler/scholar-climb-strip.webp',
  idle: '/poetry/characters/traveler/scholar-idle.webp',
} as const;

interface ActiveRouteTraveler {
  routeKey: string;
  curve: THREE.Curve<THREE.Vector3>;
  elevation: RouteElevationProfile;
  progress: number;
  readyDelay: number;
  holdAtStart: boolean;
  lastElapsed: number | null;
  baseDuration: number;
  mode: RouteTravelMode;
  skiffMaxScale?: number;
  skiffNavigation?: SkiffNavigationProfile;
  gait: 'walk' | 'climb' | 'descend';
  stridePhase: number;
  strokePhase: number;
  facing: TravelerDirection;
  steering: TravelerSteeringProfile;
  heading: number | null;
  turnSpeed: number;
  trailLines: readonly Line2[];
  segmentCount: number;
  departureLines?: Line2[];
  arrivalLines?: Line2[];
  chevrons: readonly { t: number; lines: readonly Line2[] }[];
}

let cachedMap: Promise<MapData> | undefined;
let cachedWater3D: ChinaWaterJson | null = null;

async function loadMap(): Promise<MapData> {
  const [geo, terrain, overview, surroundings, context] = await Promise.all([
    fetch('/poetry/geo/china.json').then((r) => r.json() as Promise<ChinaGeoJson>),
    fetch('/poetry/geo/terrain/heights.bin')
      .then((r) => {
        if (!r.ok) throw new Error('Terrain unavailable');
        return r.arrayBuffer();
      })
      .then(decodeTerrain),
    new THREE.ImageLoader().loadAsync('/poetry/geo/terrain/overview.webp'),
    new THREE.ImageLoader().loadAsync('/poetry/geo/terrain/context.webp'),
    fetch('/poetry/geo/terrain/context-heights.bin')
      .then((r) => {
        if (!r.ok) throw new Error('Surrounding terrain unavailable');
        return r.arrayBuffer();
      })
      .then(decodeTerrainContext),
  ]);
  return { geo, terrain, overview, surroundings, context };
}

function clearObjects(group: THREE.Object3D) {
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  group.traverse((child) => {
    if (!(child instanceof THREE.Mesh || child instanceof THREE.Line)) return;
    geometries.add(child.geometry);
    for (const material of [child.material].flat()) materials.add(material);
  });
  materials.forEach((m) => m.dispose());
  geometries.forEach((g) => g.dispose());
  group.clear();
}

export interface ChinaScrollMap3DProps {
  readonly places: readonly GeoPlaceResult[];
  readonly routes: readonly GeoRouteSegment[];
  readonly selectedPlaceId: string | null;
  readonly poemFocus?: PoemMapFocus;
  readonly mapLayer?: PoetryMapLayer;
  readonly selectedRegionId?: string | null;
  readonly onSelectRegion?: (id: string) => void;
  readonly journey?: MapJourney;
  readonly onManualInteraction?: () => void;
  readonly onResetView?: () => void;
  readonly provinceTints?: Readonly<Record<string, ProvinceTintSpec>>;
  readonly themePalette?: MapThemePalette;
  readonly paletteMode?: string;
  readonly onCyclePalette?: () => void;
  readonly onSelectPlace: (placeId: string) => void;
  readonly onSelectProvince?: (provinceName: string) => void;
  readonly preferProvinceSelection?: boolean;
  readonly selectedProvince?: string;
  readonly onSelectStarLandmark?: (landmark: GeoLandmarkEntry) => void;
  readonly onSelectMountain?: (mountain: MapMountainItem) => void;
  readonly topRightControls?: ReactNode;
  readonly traceTarget?: {
    readonly id: string;
    readonly name: string;
    readonly category?: GeoPlaceResult['category'];
    readonly lng: number;
    readonly lat: number;
    readonly preferredArchetype?: string;
  } | null;
  /** Additional admin-created landmarks loaded from PostgreSQL. */
  readonly extraLandmarks?: readonly GeoLandmarkEntry[];
  /** Increment only for an explicit place selection, never for input/UI rerenders. */
  readonly traceFocusRequest?: number;
  readonly fullBleed?: boolean;
  readonly traceRegion?: string;
  readonly bottomInset?: number;
  readonly rightInset?: number;
}

interface LandmarkCameraFocus {
  readonly place: ArchetypePlaceCandidate;
  readonly anchor: THREE.Vector3;
  readonly modelKey: string;
  modelReady: boolean;
}

interface LandmarkFocusScene {
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  landmarks: MapLandmarkInstances;
  landmarkFocus: LandmarkCameraFocus | null;
  rightOccludedCurrent: number;
  flyTarget: { target: THREE.Vector3; camPos: THREE.Vector3 } | null;
}

/** A late GLB may refine an active automatic focus; manual camera control clears it. */
function updateLandmarkCamera(
  bundle: LandmarkFocusScene, heightAt: (x: number, z: number) => number,
  allowFallback = false, occluded = bundle.rightOccludedCurrent,
) {
  const focus = bundle.landmarkFocus;
  if (!focus) return;
  const model = bundle.landmarks.models.get(focus.modelKey);
  const bounds = model?.userData.architecturalBounds as THREE.Box3 | undefined;
  const ready = Boolean(bounds && !bounds.isEmpty());
  if (!ready && !allowFallback) return;
  focus.modelReady = ready;
  bundle.controls.minDistance = 1.5;
  bundle.flyTarget = mapLandmarkFocusView(focus.place, focus.anchor, focus.anchor, heightAt, {
    bounds: ready ? bounds : undefined,
    points: model?.userData.architecturalFramePoints,
    aspect: bundle.camera.aspect,
    fovDeg: bundle.camera.fov,
    rightOccludedRatio: occluded,
  });
}

const WATER_LABELS_3D: readonly {
  readonly name: string;
  readonly lng: number;
  readonly lat: number;
}[] = [
  { name: '黄河', lng: 108.8, lat: 40.75 },
  { name: '长江', lng: 116.4, lat: 30.65 },
];

const CORE_POETRY_CITY_NAMES = new Set([
  '长安',
  '洛阳',
  '成都',
  '金陵',
  '杭州',
  '扬州',
  '敦煌',
  '白帝城',
  '岳阳楼',
  '阳关',
]);

function shortProvinceName(name: string): string {
  return name.replace(/(?:壮族|回族|维吾尔)?自治区$/u, '').replace(/(?:特别行政区|省|市)$/u, '');
}

const WORLD_SCALE = 0.085;
const CENTER_X = 500;
const CENTER_Y = 380;

function lngLatToWorldXZ(lng: number, lat: number): [number, number] {
  const [px, py] = projectChina(lng, lat);
  return [(px - CENTER_X) * WORLD_SCALE, (py - CENTER_Y) * WORLD_SCALE];
}

// Muted traditional Chinese mineral pigments (low-saturation Song palette)
const MINERAL_COLOR: Record<GeoLandmarkEntry['category'], number> = {
  city: 0x96372a, // 朱砂
  landmark: 0xa64d36, // 赭红
  mountain: 0x355c4b, // 黛绿
  water: 0x346278, // 石青
  frontier: 0x875e34, // 赭石
};

/**
 * Create a flush traditional Chinese cartographic glyph per landmark category
 * (city = double square 回, frontier = diamond ◇, mountain = peak △, water = double ring ◎, landmark = seal dot ●)
 * so categories are distinguished by shape as well as muted pigment.
 */
function createCartographicGlyph(category: GeoLandmarkEntry['category']): THREE.Group {
  const g = new THREE.Group();
  const color = MINERAL_COLOR[category];
  const parchmentMat = new THREE.MeshBasicMaterial({
    color: 0xfbf7ec,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const inkMat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });

  if (category === 'city') {
    // Classic Chinese map double-square capital/city glyph (回)
    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), parchmentMat);
    back.rotation.x = -Math.PI / 2;
    g.add(back);

    const outer = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.165, 4), inkMat);
    outer.rotation.x = -Math.PI / 2;
    outer.rotation.z = Math.PI / 4;
    outer.position.y = 0.002;
    g.add(outer);

    const inner = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11), inkMat);
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.003;
    g.add(inner);
  } else if (category === 'frontier') {
    // Pass / frontier diamond glyph (◇)
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.2, 4), parchmentMat);
    back.rotation.x = -Math.PI / 2;
    g.add(back);

    const diamond = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.15, 4), inkMat);
    diamond.rotation.x = -Math.PI / 2;
    diamond.position.y = 0.002;
    g.add(diamond);
  } else if (category === 'mountain') {
    // Mountain triangle glyph (△)
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.2, 3), parchmentMat);
    back.rotation.x = -Math.PI / 2;
    back.rotation.z = Math.PI / 6;
    g.add(back);

    const tri = new THREE.Mesh(new THREE.CircleGeometry(0.135, 3), inkMat);
    tri.rotation.x = -Math.PI / 2;
    tri.rotation.z = Math.PI / 6;
    tri.position.y = 0.002;
    g.add(tri);
  } else if (category === 'water') {
    // Water concentric ring glyph (◎)
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.19, 20), parchmentMat);
    back.rotation.x = -Math.PI / 2;
    g.add(back);

    const ring = new THREE.Mesh(new THREE.RingGeometry(0.095, 0.145, 20), inkMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    g.add(ring);

    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), inkMat);
    dot.rotation.x = -Math.PI / 2;
    dot.position.y = 0.003;
    g.add(dot);
  } else {
    // Landmark delicate parchment-cased dot (●)
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.18, 20), parchmentMat);
    back.rotation.x = -Math.PI / 2;
    g.add(back);

    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.115, 20), inkMat);
    dot.rotation.x = -Math.PI / 2;
    dot.position.y = 0.002;
    g.add(dot);
  }

  return g;
}

function resolveCollision(
  sx: number,
  sy: number,
  w: number,
  h: number,
  placed: ScreenBox[],
  allowHideOnOverlap = false,
): [number, number] | null {
  const padX = 6;
  const padY = 4;
  // Ensure step sizes strictly exceed padded box dimensions even against wider/taller neighbors
  const stepY = Math.max(h, 24) + padY * 2 + 6;
  const stepX = Math.max(w, 76) + padX * 2 + 12;
  const candidates: readonly (readonly [number, number])[] = [
    [0, 0],
    [0, -stepY],
    [0, stepY],
    [stepX, 0],
    [-stepX, 0],
    [stepX, -stepY],
    [-stepX, -stepY],
    [stepX, stepY],
    [-stepX, stepY],
    [0, -stepY * 2],
    [0, stepY * 2],
    [stepX * 1.45, -stepY * 0.5],
    [-stepX * 1.45, -stepY * 0.5],
  ];
  for (const [dx, dy] of candidates) {
    const cx = sx + dx;
    const cy = sy + dy;
    const box: ScreenBox = {
      x1: cx - w / 2 - padX,
      y1: cy - h - padY,
      x2: cx + w / 2 + padX,
      y2: cy + padY,
    };
    const hits = placed.some((b) => boxesOverlap(box, b));
    if (!hits) {
      placed.push(box);
      return [cx, cy];
    }
  }
  if (allowHideOnOverlap) {
    return null;
  }
  // Never stack directly on [sx, sy] when all local slots are occupied: push cleanly above the stack
  let stackY = sy - stepY * 2;
  for (let i = 0; i < 6; i++) {
    const box: ScreenBox = {
      x1: sx - w / 2 - padX,
      y1: stackY - h - padY,
      x2: sx + w / 2 + padX,
      y2: stackY + padY,
    };
    if (!placed.some((b) => boxesOverlap(box, b))) {
      placed.push(box);
      return [sx, stackY];
    }
    stackY -= stepY;
  }
  return null;
}

export function ChinaScrollMap3D(props: ChinaScrollMap3DProps) {
  const [data, setData] = useState<MapData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    cachedMap ??= loadMap();
    cachedMap
      .then((result) => {
        if (active) setData(result);
      })
      .catch(() => {
        cachedMap = undefined;
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);
  if (failed)
    return (
      <div className={styles.placeholder} role="alert">
        立体地形暂时无法显示
        <button type="button" onClick={() => window.location.reload()}>
          重新加载
        </button>
      </div>
    );
  if (!data)
    return (
      <div className={styles.placeholder} role="status">
        正在铺展山川…
      </div>
    );
  return <TerrainMap {...props} {...data} onFailure={() => setFailed(true)} />;
}

function TerrainMap({
  geo,
  terrain: sourceTerrain,
  overview,
  surroundings,
  context,
  onFailure,
  places,
  routes,
  selectedPlaceId,
  poemFocus,
  provinceTints,
  mapLayer,
  selectedRegionId,
  onSelectRegion,
  journey,
  onManualInteraction,
  onResetView,
  themePalette,
  paletteMode = 'auto',
  onCyclePalette,
  onSelectPlace,
  onSelectProvince,
  preferProvinceSelection = false,
  selectedProvince,
  onSelectStarLandmark,
  onSelectMountain,
  topRightControls,
  traceTarget = null,
  extraLandmarks = [],
  traceFocusRequest = 0,
  traceRegion,
  fullBleed = false,
  bottomInset = 14,
  rightInset = 14,
}: ChinaScrollMap3DProps & MapData & { onFailure: () => void }) {
  const terrain = useMemo(() => createRiverNavigationTerrain(sourceTerrain), [sourceTerrain]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [rotateMode, setRotateMode] = useState(true);
  const rotateModeRef = useRef(true);
  const labelElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const mountainLabelElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const provLabelElsRef = useRef<Map<string, HTMLSpanElement>>(new Map());
  const waterLabelElsRef = useRef<Map<string, HTMLSpanElement>>(new Map());
  const coreCityLabelElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const maritimeLabelElsRef = useRef<Map<string, HTMLSpanElement>>(new Map());
  const activeRouteLabelRef = useRef<HTMLButtonElement | null>(null);
  const travelerBtnRef = useRef<HTMLButtonElement | null>(null);
  const travelerShellRef = useRef<HTMLSpanElement | null>(null);
  const travelerFlipRef = useRef<HTMLDivElement | null>(null);
  const travelerTiltRef = useRef<HTMLDivElement | null>(null);
  const travelerViewportRef = useRef<HTMLDivElement | null>(null);
  const travelerImgRef = useRef<HTMLImageElement | null>(null);
  const travelerShadowRef = useRef<HTMLDivElement | null>(null);
  const travelerAtlasAvailableRef = useRef(true);
  const hoveredStarTipRef = useRef<HTMLDivElement | null>(null);
  const provinceTipRef = useRef<HTMLDivElement | null>(null);
  const provinceTipNameRef = useRef<HTMLElement | null>(null);
  const rightInsetRef = useRef(rightInset);
  rightInsetRef.current = rightInset;

  const lastSelection = useRef<string | null>(null);
  const interactionRef = useRef(onManualInteraction);
  interactionRef.current = onManualInteraction;
  const regionRef = useRef({ mapLayer, onSelectRegion });
  regionRef.current = { mapLayer, onSelectRegion };
  const [water, setWater] = useState<ChinaWaterJson | null>(cachedWater3D);
  const [hoveredStar, setHoveredStar] = useState<GeoLandmarkEntry | null>(null);
  const [hoveredPlaceId, setHoveredPlaceId] = useState<string | null>(null);
  const [showNature, setShowNature] = useState(true);
  const [showProvinces, setShowProvinces] = useState(false);
  const [showStars, setShowStars] = useState(true);

  const onSelectProvinceRef = useRef(onSelectProvince);
  onSelectProvinceRef.current = onSelectProvince;
  const preferProvinceSelectionRef = useRef(preferProvinceSelection);
  preferProvinceSelectionRef.current = preferProvinceSelection;

  const onSelectStarLandmarkRef = useRef(onSelectStarLandmark);
  onSelectStarLandmarkRef.current = onSelectStarLandmark;

  const onSelectMountainRef = useRef(onSelectMountain);
  onSelectMountainRef.current = onSelectMountain;

  useEffect(() => {
    let active = true;
    if (!cachedWater3D) {
      void fetch('/poetry/geo/china-water.json?v=5')
        .then((res) => (res.ok ? (res.json() as Promise<ChinaWaterJson>) : null))
        .then((data) => {
          if (data) {
            cachedWater3D = data;
            if (active) setWater(data);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, []);

  const mappedPlaces = useMemo(
    () =>
      places
        .map((place, index) => {
          if (place.lng === null || place.lat === null) return null;
          const [wx, wz] = lngLatToWorldXZ(place.lng, place.lat);
          const elev = terrain.at(wx, wz);
          return { place, index, wx, wz, elev };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null),
    [places, terrain],
  );

  const activePlaceIds = useMemo(() => new Set(places.map((p) => p.id)), [places]);

  const allLandmarks = useMemo(() => {
    if (!extraLandmarks || extraLandmarks.length === 0) return POETRY_GEO_LANDMARKS;
    const seen = new Set(POETRY_GEO_LANDMARKS.map((entry) => entry.id));
    return [...POETRY_GEO_LANDMARKS, ...extraLandmarks.filter((entry) => !seen.has(entry.id))];
  }, [extraLandmarks]);
  const allLandmarksRef = useRef(allLandmarks);
  allLandmarksRef.current = allLandmarks;

  const allStarLandmarks = useMemo(
    () =>
      allLandmarks.map((entry) => {
        const [wx, wz] = lngLatToWorldXZ(entry.lng, entry.lat);
        const elev = terrain.at(wx, wz);
        return { entry, wx, wz, elev };
      }),
    [allLandmarks, terrain],
  );

  const mappedMountains = useMemo(
    () =>
      POETRY_MOUNTAINS.map((mt) => {
        const [wx, wz] = lngLatToWorldXZ(mt.lng, mt.lat);
        const elev = terrain.at(wx, wz);
        return { mt, wx, wz, elev };
      }),
    [terrain],
  );

  const coreCityLabels3D = useMemo(
    () =>
      allStarLandmarks.filter(
        ({ entry }) => CORE_POETRY_CITY_NAMES.has(entry.name) && !activePlaceIds.has(entry.id),
      ),
    [allStarLandmarks, activePlaceIds],
  );

  const maritimeLabels3D = useMemo(() => {
    if (!maritimeMapPolygons(geo).some((polygon) => polygon.kind === 'island')) return [];
    // Group annotations, not individual island/reef point locations.
    return [
      { name: '南海诸岛', lng: 114.8, lat: 18.1 },
      { name: '南沙群岛', lng: 115.5, lat: 8.6 },
    ].map((label) => {
      const [wx, wz] = lngLatToWorldXZ(label.lng, label.lat);
      return { ...label, wx, wz, elev: context.at(wx, wz) };
    });
  }, [geo, context]);

  const provinceCenters = useMemo(() => {
    if (!geo) return [];
    return geo.features
      .filter((f) => Boolean(f.properties?.name) && Boolean(f.properties?.center))
      .map((f) => {
        const name = f.properties.name ?? '';
        const center = f.properties.center!;
        const [wx, wz] = lngLatToWorldXZ(center[0], center[1]);
        const elev = terrain.at(wx, wz);
        return {
          id: String(f.properties.adcode ?? name),
          shortName: shortProvinceName(name),
          wx,
          wz,
          elev,
        };
      });
  }, [geo, terrain]);

  const waterLabels3D = useMemo(
    () =>
      WATER_LABELS_3D.map((w) => {
        const [wx, wz] = lngLatToWorldXZ(w.lng, w.lat);
        const elev = terrain.at(wx, wz);
        return { ...w, wx, wz, elev };
      }),
    [terrain],
  );

  const isSingleSegmentMode = Boolean(
    journey?.singleSegment && !journey.overview && !journey.showAll,
  );

  const singleSegmentRoute = useMemo(() => {
    if (!isSingleSegmentMode || !journey) return undefined;
    if (mappedPlaces[0]?.index === journey.activeIndex) return undefined;
    return activeJourneyRoute(routes, journey.activeIndex);
  }, [isSingleSegmentMode, journey, routes, mappedPlaces]);

  const visibleJourneyStopIds = useMemo(() => {
    if (!isSingleSegmentMode || !journey) return null;
    const ids = new Set<string>();
    const activeEntry = mappedPlaces.find((p) => p.index === journey.activeIndex);
    if (activeEntry) ids.add(activeEntry.place.id);
    if (selectedPlaceId) ids.add(selectedPlaceId);
    if (singleSegmentRoute) {
      const fromEntry = mappedPlaces.find((p) => p.index === singleSegmentRoute.fromIndex);
      const toEntry = mappedPlaces.find((p) => p.index === singleSegmentRoute.toIndex);
      if (fromEntry) ids.add(fromEntry.place.id);
      if (toEntry) ids.add(toEntry.place.id);
    }
    return ids;
  }, [isSingleSegmentMode, journey, mappedPlaces, selectedPlaceId, singleSegmentRoute]);

  const activeRouteMatches = useMemo(() => {
    if (routes.length === 0) return [];
    if (poemFocus && poemFocus.mode !== 'verse') return [];
    if (isSingleSegmentMode) return singleSegmentRoute ? [singleSegmentRoute] : [];
    const isMultiStop = routes.length >= 2;
    const selectedIdx = mappedPlaces.find((p) => p.place.id === selectedPlaceId)?.index ?? 0;
    const matches = routes.filter((r) =>
      poemFocus
        ? poemFocus.activeRouteKeys.includes(poemRouteKey(r))
        : journey
          ? mappedPlaces.some(
              (p) => p.index === r.toIndex && routeProgress(journey, p.place.id) === 'current',
            )
          : !isMultiStop || r.toIndex === selectedIdx || (selectedIdx === 0 && r.fromIndex === 0),
    );
    if (poemFocus && poemFocus.highlightedPlaceIds.length > 0 && matches.length > 1) {
      const highlighted = new Set(poemFocus.highlightedPlaceIds);
      const exactVerseMatches = matches.filter((r) => {
        const fromId = mappedPlaces.find((p) => p.index === r.fromIndex)?.place.id;
        const toId = mappedPlaces.find((p) => p.index === r.toIndex)?.place.id;
        return Boolean(fromId && toId && highlighted.has(fromId) && highlighted.has(toId));
      });
      if (exactVerseMatches.length > 0) return exactVerseMatches;
    }
    return matches;
  }, [
    routes,
    mappedPlaces,
    selectedPlaceId,
    journey,
    poemFocus,
    isSingleSegmentMode,
    singleSegmentRoute,
  ]);

  const primaryActiveRoute = activeRouteMatches[activeRouteMatches.length - 1];

  // All sites of the current verse/leg share the same display rule. Overviews stay uncluttered.
  const modelPlaceIds = new Set<string>();
  if (poemFocus?.mode === 'verse') poemFocus.highlightedPlaceIds.forEach(id => modelPlaceIds.add(id));
  activeRouteMatches.forEach(route => {
    for (const index of [route.fromIndex, route.toIndex]) {
      const place = mappedPlaces.find(p => p.index === index)?.place;
      if (place) modelPlaceIds.add(place.id);
    }
  });
  if (selectedPlaceId) modelPlaceIds.add(selectedPlaceId);
  const routeModelCandidates =
    traceRegion || journey?.overview || poemFocus?.mode === 'country'
      ? []
      : mappedPlaces.filter((p) => modelPlaceIds.has(p.place.id)).map((p) => p.place);
  const modelCandidates: NonNullable<Parameters<typeof mapLandmarkForPlace>[0]>[] = traceTarget
    ? [traceTarget]
    : routeModelCandidates;
  // Parent search input recreates arrays/objects on each keystroke; primitive identity keeps assets mounted.
  const modelCandidatesKey = JSON.stringify(modelCandidates.map(p => ({
    id: p.id, name: p.name, ancientName: p.ancientName, category: p.category, lng: p.lng, lat: p.lat,
    preferredArchetype: p.preferredArchetype,
  })));
  const modelTargets = useMemo(() => resolveMapLandmarkTargets(JSON.parse(modelCandidatesKey)), [modelCandidatesKey]);
  // Track which mounted landmark corresponds to the currently locked/selected site so dynamic
  // effects (such as lake-pond concentric water ripples) remain active even while orbiting around it.
  const lockedLandmarkKey = useMemo(() => {
    const activeCandidate =
      traceTarget ??
      (selectedPlaceId ? mappedPlaces.find((p) => p.place.id === selectedPlaceId)?.place : undefined);
    if (!activeCandidate || activeCandidate.lng == null || activeCandidate.lat == null) return null;
    const descriptor = mapLandmarkForPlace(activeCandidate);
    return descriptor ? `${descriptor.id}:${activeCandidate.lng}:${activeCandidate.lat}` : null;
  }, [mappedPlaces, selectedPlaceId, traceTarget]);
  const lockedLandmarkKeyRef = useRef<string | null>(null);
  lockedLandmarkKeyRef.current = lockedLandmarkKey;
  // Route berth obstacles depend only on the active route/stops, never on transient traceTarget
  // peeks (点地溯源), so inspecting another place never shifts a moored skiff at the current stop.
  const routeModelCandidatesKey = JSON.stringify(routeModelCandidates.map(p => ({
    id: p.id, ancientName: p.ancientName, category: p.category, lng: p.lng, lat: p.lat,
  })));
  const routeModelTargets = useMemo(
    () => resolveMapLandmarkTargets(JSON.parse(routeModelCandidatesKey)),
    [routeModelCandidatesKey],
  );
  const riverModelPlans = useMemo(() => {
    const riverPoints: THREE.Vector2[] = [];
    for (const route of activeRouteMatches) {
      const from = mappedPlaces.find(p => p.index === route.fromIndex);
      const to = mappedPlaces.find(p => p.index === route.toIndex);
      if (!from || !to || classifyRouteTravelMode(route, from.place, to.place) !== 'boat') continue;
      const points = buildRiverSnappedPoints(from, to, water, lngLatToWorldXZ);
      if (!points) continue;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const count = Math.max(1, Math.ceil(a.distanceTo(b) / .04));
        for (let j = 0; j <= count; j++) riverPoints.push(a.clone().lerp(b, j / count));
      }
    }
    return new Map(routeModelTargets.map(target => {
      const [x, z] = lngLatToWorldXZ(target.lng, target.lat);
      return [target.key, planRiverLandmark(target, x, z, sourceTerrain.at, riverPoints)];
    }));
  }, [routeModelTargets, activeRouteMatches, mappedPlaces, water, sourceTerrain]);
  const riverModelPlansRef = useRef(riverModelPlans);
  riverModelPlansRef.current = riverModelPlans;
  const seatedModelTargets = useMemo(() => modelTargets.map(target => {
    const plan = riverModelPlans.get(target.key);
    return { ...target, placementKey: plan ? `${plan.anchorX}:${plan.anchorZ}` : undefined };
  }), [modelTargets, riverModelPlans]);
  const landmarkObstacles = useMemo(() => [...riverModelPlans.values()].flatMap(plan => plan.obstacle ? [plan.obstacle] : []), [riverModelPlans]);
  const lakeModelBeds = useMemo(() => modelTargets.flatMap(({ landmark, lng, lat }) => {
    if (landmark.archetype !== 'lake-pond' || !landmark.access) return [];
    const [x, z] = lngLatToWorldXZ(lng, lat);
    return [{ ...landmark.access, x, z, id: landmark.id }];
  }), [modelTargets]);

  const activeRouteLabelText = useMemo(() => {
    if (!primaryActiveRoute) return '';
    return `${primaryActiveRoute.kind === 'imagined' ? '设想路线 · ' : ''}${primaryActiveRoute.label}`;
  }, [primaryActiveRoute]);

  // Refs to share live Three.js objects across effects
  const sceneBundleRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    isOverview: boolean;
    initialView: { target: THREE.Vector3; camPos: THREE.Vector3 };
    poemFitPoints: THREE.Vector3[] | null;
    poemFitTiltDeg: number;
    poemFitBearingRad: number;
    surface: ReturnType<typeof createTerrainLayer>;
    natureGroup: THREE.Group;
    waterLayer: ReturnType<typeof createWaterGeometryLayer> | null;
    mountainPickables: THREE.Mesh[];
    starsGroup: THREE.Group;
    starPickables: THREE.Mesh[];
    hoveredStarPos: THREE.Vector3 | null;
    overlayGroup: THREE.Group;
    skiff: SongSkiffController;
    activeTraveler: ActiveRouteTraveler | null;
    activeRouteMidPos: THREE.Vector3 | null;
    pulseRing: THREE.Mesh | null;
    landmarks: MapLandmarkInstances;
    landmarkFocus: LandmarkCameraFocus | null;
    flyTarget: { target: THREE.Vector3; camPos: THREE.Vector3 } | null;
    rightOccludedCurrent: number;
    countryPoints: THREE.Vector3[];
    mappedRef: typeof mappedPlaces;
    provCentersRef: typeof provinceCenters;
    coreCitiesRef: typeof coreCityLabels3D;
  } | null>(null);

  // Preload lightweight watercolor traveler sprites once so arrival/mode switches never flash.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    Object.values(TRAVELER_SPRITES).forEach((src) => {
      const img = new window.Image();
      img.src = src;
    });
  }, []);

  // Persist the latest traveler pose across temporary route-less detours (e.g. province overview
  // or full-journey overview) so returning to an already-arrived stop stays calmly moored.
  const lastTravelerSnapshotRef = useRef<Pick<
    ActiveRouteTraveler,
    'routeKey' | 'holdAtStart' | 'progress' | 'readyDelay' | 'gait' | 'stridePhase' | 'strokePhase' | 'facing' | 'heading' | 'turnSpeed'
  > | null>(null);

  const replayTraveler = useCallback(() => {
    const tr = sceneBundleRef.current?.activeTraveler;
    if (!tr) return;
    tr.progress = 0;
    tr.readyDelay = 0;
    tr.holdAtStart = false;
    tr.lastElapsed = null;
    tr.gait = 'walk';
    tr.stridePhase = 0;
    tr.strokePhase = 0;
    tr.heading = null;
    tr.turnSpeed = 1;
    lastTravelerSnapshotRef.current = null;
  }, []);

  // Update live refs whenever data changes
  useEffect(() => {
    if (sceneBundleRef.current) {
      sceneBundleRef.current.mappedRef = mappedPlaces;
      sceneBundleRef.current.provCentersRef = provinceCenters;
      sceneBundleRef.current.coreCitiesRef = coreCityLabels3D;
    }
  }, [mappedPlaces, provinceCenters, coreCityLabels3D]);

  const computeRightOccluded = (viewportWidth: number, insetPx: number) =>
    insetPx > 120 && viewportWidth > 760
      ? THREE.MathUtils.clamp((insetPx - 24) / viewportWidth, 0, 0.36)
      : 0;

  // Main Three.js setup (runs once when geo is loaded)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !geo) return;

    // A new scene must apply its initial focus, including Strict Mode recreation.
    lastSelection.current = null;
    lastJourneyOverviewKey.current = null;
    lastTraceId.current = null;
    lastPoemFocus.current = null;

    const width = Math.max(el.clientWidth, 1);
    const height = Math.max(el.clientHeight, 1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd1ded7);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.12, 2000);
    // Fit China's primary landmass (including Hainan & Taiwan, lat >= DETAILED_MAP_MIN_LAT)
    // so the nationwide opening view fills the canvas generously, while full maritime coverage
    // remains rendered on the 3D surface and accessible when panning or zooming out.
    const allCountryCoords = countryMapCoordinates(geo);
    const primaryCountryCoords = allCountryCoords.filter(([, lat]) => lat >= DETAILED_MAP_MIN_LAT);
    const overviewCoords =
      primaryCountryCoords.length > 0 ? primaryCountryCoords : allCountryCoords;
    const countryPoints: THREE.Vector3[] = [];
    for (const [lng, lat] of overviewCoords) {
      const [x, z] = lngLatToWorldXZ(lng, lat);
      const height = lat < DETAILED_MAP_MIN_LAT ? context.at(x, z) : terrain.at(x, z);
      countryPoints.push(new THREE.Vector3(x, height, z));
    }
    const initOccluded = computeRightOccluded(width, rightInsetRef.current);
    const initial = overviewMapView(width / height, countryPoints, {
      rightOccludedRatio: initOccluded,
      fillX: 0.94,
      fillY: 0.9,
      useViewOffset: true,
    });
    camera.position.copy(initial.camPos);
    applyCameraViewportOffset(camera, width, height, initOccluded);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, powerPreference: 'high-performance' });
    } catch {
      onFailure();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    const frameQuality = new MovingMapFrameQuality(renderer.getPixelRatio());
    renderer.setSize(width, height);
    el.appendChild(renderer.domElement);
    renderer.domElement.addEventListener('webglcontextlost', onFailure);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.mouseButtons.LEFT = rotateModeRef.current ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    controls.mouseButtons.RIGHT = null;
    controls.screenSpacePanning = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.maxPolarAngle = Math.PI * 0.391;
    controls.minPolarAngle = 0.04;
    controls.minDistance = 6;
    controls.maxDistance = Math.max(132, initial.camPos.length() * 1.15);
    controls.target.copy(initial.target);
    controls.update();

    // Warm Song-dynasty studio lighting
    const hemi = new THREE.HemisphereLight(0xfffdf5, 0xbfd2c6, 1.25);
    scene.add(hemi);

    const dirMain = new THREE.DirectionalLight(0xfff6e6, 1.05);
    dirMain.position.set(36, 68, 44);
    scene.add(dirMain);
    const base = new THREE.Texture(overview);
    base.needsUpdate = true;
    base.anisotropy = 4;
    const contextTexture = new THREE.Texture(surroundings);
    contextTexture.needsUpdate = true;
    contextTexture.anisotropy = 4;
    const surface = createTerrainLayer(geo, terrain, base, contextTexture, context);
    scene.add(surface.group);
    scene.add(createMaritimeMapLayer(geo, lngLatToWorldXZ, (x, z) => context.at(x, z)));

    const natureGroup = new THREE.Group();
    scene.add(natureGroup);

    // Subtle flush engraved mountain markers (scaled smoothly with camera distance)
    const mountainPickables: THREE.Mesh[] = [];
    const mountainMarkers: THREE.Group[] = [];
    const mtRingGeo = new THREE.RingGeometry(0.14, 0.21, 20);
    const mtDotGeo = new THREE.CircleGeometry(0.09, 20);
    const mtRingMat = new THREE.MeshBasicMaterial({
      color: 0x2f5e47,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.58,
    });
    const mtDotMat = new THREE.MeshBasicMaterial({
      color: 0xf7f1e1,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });

    for (const { mt, wx, wz, elev } of mappedMountains) {
      const mGroup = new THREE.Group();
      mGroup.position.set(wx, elev + 0.11, wz);
      mGroup.userData = { provinceName: mt.province, baseY: 0, landmarkId: mt.id };

      const ring = new THREE.Mesh(mtRingGeo, mtRingMat);
      ring.rotation.x = -Math.PI / 2;
      ring.userData = { mountainItem: mt };
      mGroup.add(ring);
      mountainPickables.push(ring);

      const dot = new THREE.Mesh(mtDotGeo, mtDotMat);
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(0, 0.002, 0);
      dot.userData = { mountainItem: mt };
      mGroup.add(dot);
      mountainPickables.push(dot);

      mountainMarkers.push(mGroup);
      natureGroup.add(mGroup);
    }

    const starsGroup = new THREE.Group();
    scene.add(starsGroup);

    const overlayGroup = new THREE.Group();
    scene.add(overlayGroup);

    // Dedicated overlay 3D scene for the Song-ink skiff (shares identical lighting & camera,
    // rendered after clearDepth so route Line2 strokes and narrow canyon walls never clip the boat
    // while preserving 100% accurate internal 3D occlusion across 360-degree camera orbiting).
    const skiffScene = new THREE.Scene();
    skiffScene.add(new THREE.HemisphereLight(0xfffdf5, 0xbfd2c6, 1.35));
    const skiffDirLight = new THREE.DirectionalLight(0xfff6e6, 1.15);
    skiffDirLight.position.set(36, 68, 44);
    skiffScene.add(skiffDirLight);
    const skiff = createSongSkiffModel();
    skiff.setVisible(false);
    skiffScene.add(skiff.group);
    renderer.autoClear = false;

    const bundle = {
      scene,
      camera,
      controls,
      isOverview: true,
      initialView: { target: controls.target.clone(), camPos: camera.position.clone() },
      poemFitPoints: null as THREE.Vector3[] | null,
      poemFitTiltDeg: 25,
      poemFitBearingRad: 0,
      surface,
      natureGroup,
      waterLayer: null as ReturnType<typeof createWaterGeometryLayer> | null,
      mountainPickables,
      starsGroup,
      starPickables: [] as THREE.Mesh[],
      hoveredStarPos: null as THREE.Vector3 | null,
      overlayGroup,
      skiff,
      activeTraveler: null as ActiveRouteTraveler | null,
      activeRouteMidPos: null as THREE.Vector3 | null,
      pulseRing: null as THREE.Mesh | null,
      landmarks: new MapLandmarkInstances(scene, (model, target) => {
        const [x, z] = lngLatToWorldXZ(target.lng, target.lat);
        const plan = riverModelPlansRef.current.get(target.key);
        target.landmark.seat(model, plan?.anchorX ?? x, plan?.anchorZ ?? z, sourceTerrain.at);
      }, clearObjects),
      landmarkFocus: null as LandmarkCameraFocus | null,
      flyTarget: null as { target: THREE.Vector3; camPos: THREE.Vector3 } | null,
      rightOccludedCurrent: initOccluded,
      countryPoints,
      mappedRef: mappedPlaces,
      provCentersRef: provinceCenters,
      coreCitiesRef: coreCityLabels3D,
    };
    sceneBundleRef.current = bundle;

    // Cancel camera FlyTo immediately when user interacts
    const cancelFly = () => {
      clearHover();
      bundle.flyTarget = null;
      bundle.landmarkFocus = null;
      bundle.poemFitPoints = null;
      bundle.isOverview = false;
      interactionRef.current?.();
    };
    controls.addEventListener('start', cancelFly);

    // Raycasting for star landmarks (priority) & province hover/click
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let hoveredStarVisual: THREE.Object3D | null = null;
    let hoveredLandmarkModel: THREE.Group | null = null;
    const setLandmarkHoverGlow = (model: THREE.Group | null, active: boolean) => {
      if (!model) return;
      model.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            const base =
              typeof mat.userData.baseEmissiveIntensity === 'number'
                ? mat.userData.baseEmissiveIntensity
                : 0.14;
            mat.emissiveIntensity = active ? base + 0.12 : base;
          }
        }
      });
    };
    let provincePointer = { x: 0, y: 0 };
    let visibleProvince: string | null = null;
    const hoverReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const provinceHover = createProvinceHover((name) => {
      visibleProvince = name;
      surface.hoverProvince?.(name, hoverReducedMotion);
      if (provinceTipNameRef.current) provinceTipNameRef.current.textContent = name ?? '';
      if (provinceTipRef.current) {
        provinceTipRef.current.dataset.province = name ?? '';
        if (!name) provinceTipRef.current.style.opacity = '0';
      }
    });
    function clearHover() {
      provinceHover.clear();
      if (hoveredLandmarkModel) {
        setLandmarkHoverGlow(hoveredLandmarkModel, false);
        hoveredLandmarkModel = null;
      }
      if (hoveredStarVisual) {
        hoveredStarVisual.scale.set(1, 1, 1);
        hoveredStarVisual = null;
        setHoveredStar(null);
      }
      bundle.hoveredStarPos = null;
      renderer.domElement.style.cursor = 'grab';
    }

    const updatePointer = (ev: Pick<MouseEvent, 'clientX' | 'clientY'>) => {
      const rect = renderer.domElement.getBoundingClientRect();
      provincePointer = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
      pointer.x = ((ev.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
    };

    const pickLandmark = () => {
      let nearest: THREE.Group | null = null;
      let distance = Infinity;
      for (const model of bundle.landmarks.models.values()) {
        if (!model.visible) continue;
        const hit = raycaster.intersectObject(model, true)[0];
        if (hit && hit.distance < distance) { distance = hit.distance; nearest = model; }
      }
      return nearest;
    };
    const handlePointerMove = (ev: PointerEvent) => {
      if (ev.buttons !== 0 || ev.pointerType === 'touch' || bundle.flyTarget) {
        clearHover();
        return;
      }
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);

      if (skiff.group.visible && raycaster.intersectObject(skiff.hitMesh, false).length) {
        clearHover();
        renderer.domElement.style.cursor = 'pointer';
        return;
      }

      const hitLandmark = pickLandmark();
      if (hitLandmark) {
        if (hoveredLandmarkModel !== hitLandmark) {
          clearHover();
          hoveredLandmarkModel = hitLandmark;
          setLandmarkHoverGlow(hoveredLandmarkModel, true);
        }
        renderer.domElement.style.cursor = 'pointer';
        return;
      }
      if (hoveredLandmarkModel) {
        setLandmarkHoverGlow(hoveredLandmarkModel, false);
        hoveredLandmarkModel = null;
      }

      // 1. Check 3D ambient poetry star landmarks first
      if (bundle.starsGroup.visible && bundle.starPickables.length > 0) {
        const visibleStars = bundle.starPickables.filter(
          (m) => m.visible && m.userData.visualGroup?.visible !== false,
        );
        const starHits = raycaster.intersectObjects(visibleStars, false);
        if (starHits.length > 0) {
          provinceHover.clear();
          const hitMesh = starHits[0].object as THREE.Mesh;
          const visual = (hitMesh.userData.visualGroup as THREE.Object3D | undefined) ?? hitMesh;
          if (hoveredStarVisual && hoveredStarVisual !== visual) {
            hoveredStarVisual.scale.set(1, 1, 1);
          }
          const changedStar = hoveredStarVisual !== visual;
          hoveredStarVisual = visual;
          visual.scale.set(1.5, 1.5, 1.5);
          const entry = hitMesh.userData.starEntry as GeoLandmarkEntry;
          bundle.hoveredStarPos = hitMesh.position.clone().add(new THREE.Vector3(0, 0.75, 0));
          if (changedStar) {
            setHoveredStar(entry);
          }
          renderer.domElement.style.cursor = 'pointer';
          return;
        }
      }

      if (hoveredStarVisual) {
        hoveredStarVisual.scale.set(1, 1, 1);
        hoveredStarVisual = null;
        bundle.hoveredStarPos = null;
        setHoveredStar(null);
      }

      // Mountain symbols also keep priority over the terrain beneath them.
      if (bundle.natureGroup.visible && bundle.mountainPickables.length > 0 &&
        raycaster.intersectObjects(bundle.mountainPickables, false).length > 0) {
        provinceHover.clear();
        renderer.domElement.style.cursor = 'pointer';
        return;
      }
      // Analytical province lookup; pointer movement does not re-render React or move the camera.
      const nextName = onSelectProvinceRef.current ? surface.pick(raycaster) : null;
      provinceHover.move(nextName);
      renderer.domElement.style.cursor = 'grab';
    };

    const handlePointerDown = (ev: PointerEvent) => {
      clearHover();
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const handlePointerUp = (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      if (Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y) > 5) return;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);

      if (skiff.group.visible && raycaster.intersectObject(skiff.hitMesh, false).length) {
        // Keep a moored skiff calm at the destination; explicit replay lives on the route `↻` button.
        return;
      }

      const hitLandmark = pickLandmark();
      if (hitLandmark) {
        const entry = allLandmarksRef.current.find(place => place.id === hitLandmark.userData.landmarkId);
        if (entry) onSelectStarLandmarkRef.current?.(entry);
        return;
      }

      if (bundle.starsGroup.visible && bundle.starPickables.length > 0) {
        const visibleStars = bundle.starPickables.filter(
          (m) => m.visible && m.userData.visualGroup?.visible !== false,
        );
        const starHits = raycaster.intersectObjects(visibleStars, false);
        if (starHits.length > 0) {
          const entry = starHits[0].object.userData.starEntry as GeoLandmarkEntry;
          if (entry && onSelectStarLandmarkRef.current) {
            onSelectStarLandmarkRef.current(entry);
            return;
          }
        }
      }

      if (bundle.natureGroup.visible && bundle.mountainPickables.length > 0) {
        const mtHits = raycaster.intersectObjects(bundle.mountainPickables, false);
        if (mtHits.length > 0) {
          const mt = mtHits[0].object.userData.mountainItem as MapMountainItem;
          if (mt && onSelectMountainRef.current) {
            onSelectMountainRef.current(mt);
            return;
          }
        }
      }

      if (regionRef.current.mapLayer === 'regions' && !preferProvinceSelectionRef.current) {
        const point = surface.pickPoint(raycaster);
        if (point) {
          const lng = 72.5 + (point.x / (916 * 0.085) + 0.5) * 63.5;
          const mercTop = Math.log(Math.tan(Math.PI / 4 + (54 * Math.PI) / 360));
          const mercBottom = Math.log(Math.tan(Math.PI / 4 + (17.2 * Math.PI) / 360));
          const merc = mercTop - (point.z / (692 * 0.085) + 0.5) * (mercTop - mercBottom);
          const lat = ((2 * Math.atan(Math.exp(merc)) - Math.PI / 2) * 180) / Math.PI;
          const region = POETRY_REGIONS.find((item) => containsRegion(item, lng, lat));
          if (region) {
            regionRef.current.onSelectRegion?.(region.id);
            return;
          }
        }
      }
    };

    // Entering a province requires an intentional double-click so dragging/tapping landmarks never mis-triggers it.
    const handleDoubleClick = (ev: MouseEvent) => {
      if (ev.button !== 0 || !onSelectProvinceRef.current) return;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);

      if (skiff.group.visible && raycaster.intersectObject(skiff.hitMesh, false).length) return;
      if (pickLandmark()) return;
      if (bundle.starsGroup.visible && bundle.starPickables.length > 0) {
        const visibleStars = bundle.starPickables.filter(
          (m) => m.visible && m.userData.visualGroup?.visible !== false,
        );
        if (raycaster.intersectObjects(visibleStars, false).length > 0) return;
      }
      if (
        bundle.natureGroup.visible &&
        bundle.mountainPickables.length > 0 &&
        raycaster.intersectObjects(bundle.mountainPickables, false).length > 0
      ) {
        return;
      }

      const provName = surface.pick(raycaster);
      if (provName) onSelectProvinceRef.current(provName);
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('dblclick', handleDoubleClick);
    renderer.domElement.addEventListener('pointerleave', clearHover);
    renderer.domElement.addEventListener('pointercancel', clearHover);
    window.addEventListener('blur', clearHover);

    // Cached viewport & label dimensions to prevent 60fps synchronous layout reflows
    let cachedW = Math.max(el.clientWidth, 300);
    let cachedH = Math.max(el.clientHeight, 300);
    let labelSizeCache = new WeakMap<HTMLElement, [number, number, string]>();
    const measureLabel = (
      node: HTMLElement,
      minW: number,
      minH: number,
      fallbackW: number,
      fallbackH: number,
      variant = '',
    ): [number, number] => {
      const hit = labelSizeCache.get(node);
      if (hit && hit[2] === variant) return [hit[0], hit[1]];
      const measured: [number, number, string] = [
        Math.max(minW, node.offsetWidth || fallbackW),
        Math.max(minH, node.offsetHeight || fallbackH),
        variant,
      ];
      labelSizeCache.set(node, measured);
      return [measured[0], measured[1]];
    };

    // Resize observer
    const ro = new ResizeObserver(() => {
      const w = Math.max(el.clientWidth, 300);
      const h = Math.max(el.clientHeight, 300);
      cachedW = w;
      cachedH = h;
      labelSizeCache = new WeakMap<HTMLElement, [number, number, string]>();
      const nextOccluded = computeRightOccluded(w, rightInsetRef.current);
      bundle.rightOccludedCurrent = nextOccluded;
      applyCameraViewportOffset(camera, w, h, nextOccluded);
      const viewOpts = {
        rightOccludedRatio: nextOccluded,
        fillX: 0.94,
        fillY: 0.9,
        useViewOffset: true,
      };
      bundle.initialView = overviewMapView(camera.aspect, countryPoints, viewOpts);
      if (bundle.isOverview) {
        const view = bundle.initialView;
        bundle.flyTarget = null;
        controls.target.copy(view.target);
        camera.position.copy(view.camPos);
      } else if (bundle.poemFitPoints) {
        bundle.flyTarget = overviewMapView(camera.aspect, bundle.poemFitPoints, {
          ...viewOpts,
          tiltDeg: bundle.poemFitTiltDeg,
          bearingRad: bundle.poemFitBearingRad,
        });
      } else if (bundle.landmarkFocus) {
        updateLandmarkCamera(bundle, terrain.at, true, nextOccluded);
      }
      renderer.setSize(w, h);
      bundle.overlayGroup.traverse((object) => {
        if (object instanceof Line2) object.material.resolution.set(w, h);
      });
    });
    ro.observe(el);

    // Animation loop (respects prefers-reduced-motion)
    let rafId = 0;
    const clock = new THREE.Clock();
    let previousCameraElapsed = 0;
    const tmpProj = new THREE.Vector3();
    const tmpTravelerPos = new THREE.Vector3();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      const frameDt = Math.max(0, elapsed - previousCameraElapsed);
      // Keep the flight duration stable on slow devices and background tabs.
      const cameraAlpha = prefersReducedMotion ? 1 : -Math.expm1(-frameDt / .1);
      previousCameraElapsed = elapsed;
      bundle.waterLayer?.update(elapsed, prefersReducedMotion);

      // Smoothly ease camera viewport offset when right floating drawer opens/closes
      const desiredOccluded = computeRightOccluded(cachedW, rightInsetRef.current);
      if (Math.abs(desiredOccluded - bundle.rightOccludedCurrent) > 0.0004) {
        bundle.rightOccludedCurrent += (desiredOccluded - bundle.rightOccludedCurrent) * cameraAlpha;
        if (Math.abs(desiredOccluded - bundle.rightOccludedCurrent) <= 0.0004) {
          bundle.rightOccludedCurrent = desiredOccluded;
        }
        applyCameraViewportOffset(camera, cachedW, cachedH, bundle.rightOccludedCurrent);
      }

      if (bundle.landmarkFocus && !bundle.landmarkFocus.modelReady) {
        updateLandmarkCamera(bundle, terrain.at, false, desiredOccluded);
      }
      // Smooth FlyTo interpolation
      if (bundle.flyTarget) {
        clearHover();
        controls.target.lerp(bundle.flyTarget.target, cameraAlpha);
        camera.position.lerp(bundle.flyTarget.camPos, cameraAlpha);
        if (
          controls.target.distanceTo(bundle.flyTarget.target) < 0.08 &&
          camera.position.distanceTo(bundle.flyTarget.camPos) < 0.2
        ) {
          controls.target.copy(bundle.flyTarget.target);
          camera.position.copy(bundle.flyTarget.camPos);
          bundle.flyTarget = null;
        }
      }

      // Advance progressive ink trail + chevrons driven by real terrain slope & river current.
      let travelerProgress = 1;
      let travelerAnimKey = 'idle';
      let travelerOnWater = false;
      let travelerDt = 0;
      if (bundle.activeTraveler) {
        const tr = bundle.activeTraveler;
        const previousProgress = tr.progress;
        const dt = travelerFrameDelta(elapsed, tr.lastElapsed, document.hidden);
        travelerDt = dt;
        tr.lastElapsed = elapsed;

        if (prefersReducedMotion) {
          tr.progress = tr.holdAtStart ? 0 : 1;
          tr.readyDelay = 0;
        }

        const grade = sampleGradeAt(tr.elevation, tr.progress);
        const curElevIdx = Math.min(
          tr.elevation.metres.length - 1,
          Math.max(0, Math.round(tr.progress * (tr.elevation.metres.length - 1))),
        );
        const curElevM = tr.elevation.metres[curElevIdx] ?? 0;
        const onWaterNow = isOnWaterAt(tr.elevation, tr.progress);
        travelerOnWater = onWaterNow;
        let speedMult = 1;
        const steering = sampleTravelerSteering(tr.steering, tr.progress);
        tr.turnSpeed = smoothTravelerSpeed(tr.turnSpeed,
          travelerBendSpeed(steering.bend, onWaterNow), dt);

        // Hold calmly at start A on origin-only verses (e.g. "朝辞白帝彩云间"),
        // or pause briefly while camera swoops in.
        if (tr.holdAtStart) {
          travelerAnimKey = onWaterNow ? 'boat-idle' : 'idle';
        } else if (tr.progress <= 0 && tr.readyDelay > 0) {
          tr.readyDelay = Math.max(0, tr.readyDelay - dt);
          travelerAnimKey = onWaterNow ? 'boat-idle' : 'idle';
        } else if (tr.progress < 1) {
          if (!onWaterNow) {
            // Smooth hysteresis so borderline foothills never chatter between walk & climb.
            if (tr.gait === 'climb') {
              if (grade < 105) tr.gait = grade < -175 ? 'descend' : 'walk';
            } else if (tr.gait === 'descend') {
              if (grade > -105) tr.gait = grade > 175 ? 'climb' : 'walk';
            } else if (grade > 175 || (curElevM > 1450 && grade > 65)) {
              tr.gait = 'climb';
            } else if (grade < -175) {
              tr.gait = 'descend';
            }

            if (tr.gait === 'climb') {
              const stepPulse = 0.84 + 0.32 * Math.pow(Math.sin(elapsed * 7.4), 2);
              speedMult = 0.56 * stepPulse;
              travelerAnimKey = 'climb';
            } else if (tr.gait === 'descend') {
              speedMult = 1.24;
              travelerAnimKey = 'descend';
            } else {
              speedMult = 1.0;
              travelerAnimKey = 'walk';
            }
          } else {
            // Riverbank DEM spikes must not repeatedly switch cruising / upstream / downstream.
            const pace = travelerWaterPace(tr.elevation.netDeltaM);
            speedMult = pace.speed;
            travelerAnimKey = pace.animation;
          }

          // Gentle start/finish cushion while keeping mid-route speed faithful to slope & current.
          const edgeEase =
            tr.progress < 0.06
              ? 0.7 + 0.3 * (tr.progress / 0.06)
              : tr.progress > 0.93
                ? 0.55 + 0.45 * ((1 - tr.progress) / 0.07)
                : 1;
          tr.progress = Math.min(1, tr.progress + (dt / tr.baseDuration) * speedMult * edgeEase * tr.turnSpeed);
          travelerOnWater = isOnWaterAt(tr.elevation, tr.progress);
        } else {
          travelerAnimKey = onWaterNow ? 'boat-idle' : 'idle';
        }

        if (!prefersReducedMotion && !travelerOnWater) {
          tr.stridePhase = advanceTravelerStride(tr.stridePhase, tr.progress - previousProgress, tr.baseDuration);
        }
        if (tr.progress >= 1) travelerAnimKey = travelerOnWater ? 'boat-idle' : 'idle';

        const nextHeading = sampleTravelerSteering(tr.steering, tr.progress).heading;
        const moored = travelerOnWater && (tr.holdAtStart || tr.progress >= 1 || tr.readyDelay > 0);
        tr.heading = moored
          ? prefersReducedMotion ? nextHeading : tr.heading ?? nextHeading
          : prefersReducedMotion ? nextHeading
            : turnTravelerHeading(tr.heading, nextHeading, dt, travelerOnWater);

        travelerProgress = tr.progress;
        const segs = Math.min(tr.segmentCount, Math.round(travelerProgress * tr.segmentCount));
        for (const line of tr.trailLines) {
          line.visible = segs > 0;
          if (segs > 0) line.geometry.instanceCount = segs;
        }
        for (const chevron of tr.chevrons) {
          const shown = travelerProgress >= chevron.t;
          for (const line of chevron.lines) line.visible = shown;
        }
        for (const line of tr.departureLines ?? []) line.visible = travelerProgress > 0;
        for (const line of tr.arrivalLines ?? []) line.visible = travelerProgress >= 1;
      }

      controls.update();
      // Keep manual horizontal panning seated near the ground surface so the orbit pivot
      // never floats into the sky or tunnels beneath mountains.
      if (!bundle.flyTarget && !bundle.isOverview) {
        const groundY = terrain.at(controls.target.x, controls.target.z);
        const minY = groundY - 0.04;
        const maxY = groundY + 0.85;
        if (controls.target.y < minY || controls.target.y > maxY) {
          const clampedY = THREE.MathUtils.clamp(controls.target.y, minY, maxY);
          const dy = (clampedY - controls.target.y) * (prefersReducedMotion ? 1 : 0.2);
          controls.target.y += dy;
          camera.position.y += dy;
          controls.update();
        }
      }
      camera.updateMatrixWorld();
      const distance = controls.getDistance();
      for (const [modelKey, cityModel] of bundle.landmarks.models.entries()) {
        cityModel.visible = distance < Number(cityModel.userData.maxDistance);
        const updateLandmark = cityModel.userData.update as
          | ((
              time: number,
              reducedMotion: boolean,
              state?: { readonly focused?: boolean; readonly hovered?: boolean },
            ) => void)
          | undefined;
        if (cityModel.visible && typeof updateLandmark === 'function') {
          const isFocused =
            bundle.landmarkFocus?.modelKey === modelKey ||
            lockedLandmarkKeyRef.current === modelKey ||
            (distance < 15 &&
              Math.hypot(
                controls.target.x - cityModel.position.x,
                controls.target.z - cityModel.position.z,
              ) < 1.8);
          updateLandmark(elapsed, prefersReducedMotion, {
            focused: isFocused,
            hovered: hoveredLandmarkModel === cityModel,
          });
        }
      }
      const visibleModels = [...bundle.landmarks.models.values()].filter((m) => m.visible);
      const visibleModelIds = new Set(visibleModels.map((m) => m.userData.landmarkId));
      const overlapsVisibleModel = (px: number, pz: number, extraPad: number) =>
        visibleModels.some((model) => {
          const fp = model.userData.footprint as { width?: number; depth?: number } | undefined;
          const halfSpan = Math.max(fp?.width ?? 1.5, fp?.depth ?? 1.5) * model.scale.x * 0.65;
          const pad = Math.max(0.38, halfSpan + extraPad);
          return Math.hypot(px - model.position.x, pz - model.position.z) < pad;
        });
      const discScale = THREE.MathUtils.clamp(distance / 28, 0.38, 1.25);
      const visiblePlaceDiscPositions: { x: number; z: number }[] = [];
      for (const marker of bundle.overlayGroup.children) {
        if (marker.userData.isPlaceDisc) {
          const hiddenById =
            Boolean(marker.userData.landmarkFallbackId) &&
            visibleModelIds.has(marker.userData.landmarkFallbackId);
          const pad = marker.userData.isSelectedDisc ? 0.14 : 0.3;
          const visible = !hiddenById && !overlapsVisibleModel(marker.position.x, marker.position.z, pad);
          marker.visible = visible;
          if (marker !== bundle.pulseRing) {
            marker.scale.set(discScale, discScale, 1);
          }
          if (visible && marker.userData.isPrimaryDisc) {
            visiblePlaceDiscPositions.push({ x: marker.position.x, z: marker.position.z });
          }
        } else if (marker.userData.landmarkFallbackId) {
          marker.visible = !visibleModelIds.has(marker.userData.landmarkFallbackId);
        }
      }
      // Animate expanding ripple ring at selected stop (scaled consistently with discScale)
      if (bundle.pulseRing) {
        const cycle = prefersReducedMotion ? 0.35 : (elapsed * 0.62) % 1;
        const s = discScale * (1 + cycle * 1.75);
        bundle.pulseRing.scale.set(s, s, 1);
        const mat = bundle.pulseRing.material as THREE.MeshBasicMaterial;
        mat.opacity = (1 - cycle) * 0.42;
      }
      surface.update(camera, distance);
      const symbolScale = THREE.MathUtils.clamp(distance / 41, 0.43, 2.15);
      for (const mGroup of mountainMarkers) {
        mGroup.scale.setScalar(symbolScale);
        if (
          visibleModelIds.has(mGroup.userData.landmarkId) ||
          overlapsVisibleModel(mGroup.position.x, mGroup.position.z, 0.12 * symbolScale)
        )
          mGroup.visible = false;
        else if (!mGroup.visible || mGroup.userData.landmarkId)
          mGroup.visible = true;
      }
      for (const disc of bundle.starPickables) {
        const visual = disc.userData.visualGroup;
        const hiddenById =
          Boolean(mapLandmarkForPlace(disc.userData.starEntry)) &&
          visibleLandmarkModelForPlace(visibleModels, disc.userData.starEntry);
        const hiddenByFootprint =
          !hiddenById && overlapsVisibleModel(disc.position.x, disc.position.z, 0.16 * symbolScale);
        const hiddenByActiveDisc =
          !hiddenById &&
          !hiddenByFootprint &&
          visiblePlaceDiscPositions.some(
            (pt) => Math.hypot(disc.position.x - pt.x, disc.position.z - pt.z) < 0.18,
          );
        visual.visible = disc.visible && !hiddenById && !hiddenByFootprint && !hiddenByActiveDisc;
        visual.scale.setScalar(symbolScale * (visual === hoveredStarVisual ? 1.45 : 1));
        disc.scale.setScalar(symbolScale);
      }

      // Compute traveler world pose & update 3D Song-ink skiff BEFORE rendering so there is zero 1-frame lag.
      const tr = bundle.activeTraveler;
      let travelerYaw = Math.PI / 2;
      let travelerResolvedAnim = 'idle';
      if (tr) {
        const posT = THREE.MathUtils.clamp(travelerProgress, 0, 1);
        tr.curve.getPointAt(posT, tmpTravelerPos);
        tmpTravelerPos.y = travelerFootHeight(
          tmpTravelerPos.y,
          terrain.at(tmpTravelerPos.x, tmpTravelerPos.z),
          travelerOnWater,
        );
        travelerYaw = tr.heading ?? sampleTravelerSteering(tr.steering, posT).heading;
        const navigation = travelerOnWater && tr.skiffNavigation
          ? sampleSkiffNavigation(tr.skiffNavigation, posT) : null;
        if (navigation) {
          tmpTravelerPos.y = navigation.height;
          travelerYaw = navigation.heading;
        }
        travelerResolvedAnim = prefersReducedMotion
          ? travelerOnWater
            ? 'boat-idle'
            : 'idle'
          : travelerAnimKey;
        if (travelerOnWater) {
          bundle.skiff.update({
            dt: travelerDt,
            elapsed,
            mode: (travelerResolvedAnim.startsWith('boat')
              ? travelerResolvedAnim
              : 'boat-idle') as SkiffMotionMode,
            position: tmpTravelerPos,
            yaw: travelerYaw,
            cameraPosition: camera.position,
            cameraDistance: distance,
            maxScale: navigation?.maxScale ?? tr.skiffMaxScale,
            reducedMotion: prefersReducedMotion,
          });
        } else {
          bundle.skiff.setVisible(false);
        }
      } else {
        bundle.skiff.setVisible(false);
      }

      const motionPixelRatio = frameQuality.update(frameDt,
        Boolean(tr && !tr.holdAtStart && tr.progress > 0 && tr.progress < 1), document.hidden);
      if (Math.abs(renderer.getPixelRatio() - motionPixelRatio) > .01) renderer.setPixelRatio(motionPixelRatio);
      renderer.clear(true, true, true);
      renderer.render(scene, camera);
      if (bundle.skiff.group.visible) {
        // Retain terrain/architecture depth so a moored skiff cannot paint over a roof or hillside.
        renderer.render(skiffScene, camera);
      }

      // Project 3D coordinates to crisp HTML labels with collision avoidance (zero layout thrashing)
      const cw = cachedW;
      const ch = cachedH;
      const placedBoxes: ScreenBox[] = [];
      const starBoxes: ScreenBox[] = [];
      if (bundle.starsGroup.visible) for (const marker of bundle.starPickables) {
        if (!marker.visible) continue;
        tmpProj.copy(marker.position).project(camera);
        if (tmpProj.z > 1) continue;
        const x = (tmpProj.x * 0.5 + 0.5) * cw;
        const y = (-tmpProj.y * 0.5 + 0.5) * ch;
        starBoxes.push({ x1: x - 10, y1: y - 10, x2: x + 10, y2: y + 10 });
      }

      // Priority 1: Active places (selected stop first so it always keeps its prime anchor)
      const orderedPlaces = [...bundle.mappedRef].sort((a, b) => {
        const aSel = labelElsRef.current.get(a.place.id)?.dataset.selected === 'true' ? 1 : 0;
        const bSel = labelElsRef.current.get(b.place.id)?.dataset.selected === 'true' ? 1 : 0;
        return bSel - aSel;
      });
      const placedAnchors: { x: number; y: number }[] = [];

      for (const item of orderedPlaces) {
        const btn = labelElsRef.current.get(item.place.id);
        if (!btn) continue;
        const isSel = btn.dataset.selected === 'true';
        const isDimmed = btn.dataset.dimmed === 'true';
        const cityModel = visibleLandmarkModelForPlace(bundle.landmarks.models.values(), item.place);
        const modelTop = cityModel ? Number(cityModel.userData.labelHeight) : null;
        tmpProj.set(
          cityModel ? cityModel.position.x : item.wx,
          modelTop ?? item.elev + (isSel ? 0.56 : 0.42),
          cityModel ? cityModel.position.z : item.wz,
        );
        tmpProj.project(camera);
        if (tmpProj.z > 1) {
          btn.style.opacity = '0';
          btn.style.pointerEvents = 'none';
          continue;
        }
        const rawX = (tmpProj.x * 0.5 + 0.5) * cw;
        const rawY = (-tmpProj.y * 0.5 + 0.5) * ch;

        // Suppress co-located non-selected sibling labels (e.g., 黄鹤楼/汉阳/长江/鹦鹉洲 all in Wuhan)
        // when they project onto the same spot as an already-placed higher-priority label.
        const tooCloseToPlaced =
          !isSel && placedAnchors.some((pt) => Math.hypot(pt.x - rawX, pt.y - rawY) < 46);
        if (tooCloseToPlaced) {
          btn.style.opacity = '0';
          btn.style.pointerEvents = 'none';
          continue;
        }

        const [estW, estH] = measureLabel(
          btn,
          48,
          20,
          item.place.ancientName.length * 14 + 18,
          22,
          isSel ? '1' : '0',
        );
        const pos = placeAnchoredMapLabel(rawX, rawY, estW, estH, placedBoxes, {
          keepVisible: isSel,
        });
        if (!pos) {
          btn.style.opacity = '0';
          btn.style.pointerEvents = 'none';
          continue;
        }
        const [rx, ry] = pos;
        placedAnchors.push({ x: rawX, y: rawY });
        btn.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0) translate(-50%, -100%)`;
        btn.style.opacity = isDimmed ? '0.45' : '1';
        btn.style.pointerEvents = 'auto';
      }

      // Priority 1.25: Reserve the static route caption BEFORE the moving traveler.
      // A passing boat must never make the date jump between collision slots.
      const routeEl = activeRouteLabelRef.current;
      if (routeEl) {
        if (bundle.activeRouteMidPos) {
          tmpProj.copy(bundle.activeRouteMidPos).project(camera);
          if (tmpProj.z <= 1) {
            const rawX = (tmpProj.x * 0.5 + 0.5) * cw;
            const rawY = (-tmpProj.y * 0.5 + 0.5) * ch - 24;
            const [estW, estH] = measureLabel(routeEl, 60, 18, 88, 20);
            const pos = resolveCollision(rawX, rawY, estW, estH, placedBoxes, true);
            if (pos) {
              routeEl.style.transform = `translate3d(${pos[0].toFixed(1)}px, ${pos[1].toFixed(1)}px, 0) translate(-50%, -100%)`;
              routeEl.style.opacity = '1';
              routeEl.style.pointerEvents = 'auto';
            } else {
              routeEl.style.opacity = '0';
              routeEl.style.pointerEvents = 'none';
            }
          } else {
            routeEl.style.opacity = '0';
            routeEl.style.pointerEvents = 'none';
          }
        } else {
          routeEl.style.opacity = '0';
          routeEl.style.pointerEvents = 'none';
        }
      }

      // Priority 1.5: Project traveler screen footprint (HTML land scholar, or collision box for 3D skiff).
      const trBtn = travelerBtnRef.current;
      const trShell = travelerShellRef.current;
      const trFlip = travelerFlipRef.current;
      const trTilt = travelerTiltRef.current;
      const trVp = travelerViewportRef.current;
      const trImg = travelerImgRef.current;
      const trShadow = travelerShadowRef.current;
      if (tr) {
        const yaw = travelerYaw;
        const animKey = travelerResolvedAnim;

        if (travelerOnWater) {
          if (trBtn) {
            trBtn.style.opacity = '0';
            trBtn.style.pointerEvents = 'none';
          }
          tmpProj.copy(tmpTravelerPos).project(camera);
          if (tmpProj.z <= 1) {
            const sx = (tmpProj.x * 0.5 + 0.5) * cw;
            const sy = (-tmpProj.y * 0.5 + 0.5) * ch;
            placedBoxes.push({ x1: sx - 28, y1: sy - 42, x2: sx + 28, y2: sy + 10 });
          }
        } else {
          if (trBtn && trShell && trFlip && trTilt && trVp && trImg && trShadow) {
            tmpProj.copy(tmpTravelerPos).project(camera);
            if (tmpProj.z <= 1) {
              const sx = (tmpProj.x * 0.5 + 0.5) * cw;
              const sy = (-tmpProj.y * 0.5 + 0.5) * ch;

              // Physical heading follows the route; a stopped scholar turns to greet the viewer.
              tr.facing = travelerDirection(
                Math.sin(yaw),
                Math.cos(yaw),
                camera.position.x - tmpTravelerPos.x,
                camera.position.z - tmpTravelerPos.z,
                tr.facing,
              );

              // Soften into mountain mist when a foreground ridge hides the traveler from camera.
              const occluded = occludedByLandmark(camera.position, tmpTravelerPos, bundle.landmarks.models.values()) || isOccludedByForegroundTerrain(
                camera.position,
                tmpTravelerPos,
                terrain,
              );
              const nextOccluded = occluded ? 'true' : 'false';
              if (trShell.dataset.occluded !== nextOccluded) trShell.dataset.occluded = nextOccluded;

              const directional = travelerAtlasAvailableRef.current;
              const displayFacing = animKey === 'idle' ? travelerFrontBiasedDirection(tr.facing) : tr.facing;
              trVp.dataset.anim = animKey;
              trVp.dataset.renderer = directional ? 'directional' : 'legacy';
              trVp.dataset.direction = displayFacing;
              trFlip.dataset.facing = directional
                ? 'right'
                : displayFacing === 'w' || displayFacing === 'nw' || displayFacing === 'sw'
                  ? 'left'
                  : 'right';
              trTilt.dataset.posture = directional
                ? 'level'
                : animKey === 'descend'
                  ? 'descend'
                  : 'level';
              const sprite = directional
                ? TRAVELER_ATLAS.src
                : animKey === 'climb'
                  ? TRAVELER_SPRITES.climb
                  : animKey === 'walk' || animKey === 'descend'
                    ? TRAVELER_SPRITES.walk
                    : TRAVELER_SPRITES.idle;
              if (trImg.getAttribute('src') !== sprite) trImg.src = sprite;
              const walking = animKey === 'walk' || animKey === 'climb' || animKey === 'descend';
              if (directional) {
                const frame = travelerAtlasFrame(displayFacing, tr.stridePhase, walking);
                trVp.style.setProperty('--traveler-step-x', `${frame.x}%`);
                trVp.style.setProperty('--traveler-step-y', `${frame.y}%`);
                trVp.dataset.frame = String(frame.column);
                trVp.style.setProperty('--traveler-sheet-width', `${TRAVELER_ATLAS.columns * 100}%`);
                trVp.style.setProperty('--traveler-sheet-height', `${TRAVELER_ATLAS.rows * 100}%`);
              } else {
                const frame = walking ? travelerFrame(tr.stridePhase, 4) : 0;
                trVp.style.setProperty('--traveler-step-x', `${-frame * 25}%`);
                trVp.dataset.frame = String(frame);
              }
              if (trBtn.dataset.mode !== 'walker') {
                trBtn.dataset.mode = 'walker';
                trBtn.title = '';
              }

              // Refined close-up scale ("山高人小") so zoomed-in mountain peaks remain majestic.
              const zoomScale = THREE.MathUtils.clamp(38 / Math.max(distance, 18), 0.72, 1.06);
              trTilt.style.transform = '';
              trTilt.style.transformOrigin = '';
              trTilt.style.opacity = '';
              const h = Math.round(48 * zoomScale);
              const w = Math.round(
                h * (directional ? TRAVELER_ATLAS.width / TRAVELER_ATLAS.height : 280 / 256),
              );
              trVp.style.width = `${w}px`;
              trVp.style.height = `${h}px`;
              trShadow.style.width = `${Math.round(25 * zoomScale)}px`;
              trShadow.style.height = `${Math.round(5.5 * zoomScale)}px`;
              trShadow.style.opacity = '1';
              trShadow.style.bottom = directional ? `${h * (1 - TRAVELER_ATLAS.foot)}px` : '2px';
              const footAnchor = directional ? TRAVELER_ATLAS.foot * 100 : 95;
              trBtn.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -${footAnchor}%)`;
              trBtn.style.opacity = '1';
              trBtn.style.pointerEvents = 'none';
              // Keep the route caption and geographic labels from crossing the traveler.
              placedBoxes.push({ x1: sx - 30, y1: sy - 55, x2: sx + 30, y2: sy + 6 });
            } else {
              trBtn.style.opacity = '0';
              trBtn.style.pointerEvents = 'none';
            }
          }
        }
      } else {
        if (trBtn) {
          trBtn.style.opacity = '0';
          trBtn.style.pointerEvents = 'none';
        }
      }

      // Priority 2.5: Subtle classical poetry city labels (always yield to active poem/poet labels)
      for (const item of bundle.coreCitiesRef) {
        const btn = coreCityLabelElsRef.current.get(item.entry.id);
        if (!btn) continue;
        const cityModel = visibleLandmarkModelForPlace(bundle.landmarks.models.values(), item.entry);
        const modelTop = cityModel ? Number(cityModel.userData.labelHeight) : null;
        tmpProj.set(item.wx, modelTop ?? item.elev + 0.35, item.wz).project(camera);
        if (tmpProj.z > 1) {
          btn.style.opacity = '0';
          btn.style.pointerEvents = 'none';
          continue;
        }
        const rawX = (tmpProj.x * 0.5 + 0.5) * cw;
        const rawY = (-tmpProj.y * 0.5 + 0.5) * ch;
        const [estW, estH] = measureLabel(btn, 36, 16, item.entry.name.length * 12 + 12, 18);
        const pos = placeAnchoredMapLabel(rawX, rawY, estW, estH, placedBoxes, {
          alignment: 'city-dot',
        });
        if (!pos) {
          btn.style.opacity = '0';
          btn.style.pointerEvents = 'none';
          continue;
        }
        btn.style.transform = `translate3d(${pos[0].toFixed(1)}px, ${pos[1].toFixed(1)}px, 0) translate(-6px, -50%)`;
        btn.style.opacity = '1';
        btn.style.pointerEvents = 'auto';
      }

      // Priority 3: Clickable mountain labels (hide if colliding with active place labels)
      for (const item of mappedMountains) {
        const btn = mountainLabelElsRef.current.get(item.mt.id);
        if (!btn) continue;
        tmpProj.set(item.wx, item.elev + 0.45, item.wz).project(camera);
        if (tmpProj.z > 1) {
          btn.style.opacity = '0';
          btn.style.pointerEvents = 'none';
          continue;
        }
        const rawX = (tmpProj.x * 0.5 + 0.5) * cw;
        const rawY = (-tmpProj.y * 0.5 + 0.5) * ch;
        const pos = placeAnchoredMapLabel(rawX, rawY, 44, 18, placedBoxes);
        if (!pos) {
          btn.style.opacity = '0';
          btn.style.pointerEvents = 'none';
          continue;
        }
        btn.style.transform = `translate3d(${pos[0].toFixed(1)}px, ${pos[1].toFixed(1)}px, 0) translate(-50%, -100%)`;
        btn.style.opacity = '1';
        btn.style.pointerEvents = 'auto';
      }

      // River labels (Yellow & Yangtze) — hide if overlapping any higher-priority label
      for (const w of waterLabels3D) {
        const span = waterLabelElsRef.current.get(w.name);
        if (!span) continue;
        tmpProj.set(w.wx, w.elev + 0.32, w.wz).project(camera);
        if (tmpProj.z > 1) {
          span.style.opacity = '0';
          continue;
        }
        const sx = (tmpProj.x * 0.5 + 0.5) * cw;
        const sy = (-tmpProj.y * 0.5 + 0.5) * ch;
        const [estW, estH] = measureLabel(span, 36, 16, w.name.length * 14, 18);
        const box: ScreenBox = {
          x1: sx - estW / 2 - 4,
          y1: sy - estH / 2 - 4,
          x2: sx + estW / 2 + 4,
          y2: sy + estH / 2 + 4,
        };
        if (placedBoxes.some((b) => boxesOverlap(box, b))) {
          span.style.opacity = '0';
          continue;
        }
        placedBoxes.push(box);
        span.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        span.style.opacity = '1';
      }

      // Maritime group names use the same camera projection as their vector island geometry.
      for (const item of maritimeLabels3D) {
        const span = maritimeLabelElsRef.current.get(item.name);
        if (!span) continue;
        tmpProj.set(item.wx, item.elev + 0.2, item.wz).project(camera);
        if (tmpProj.z > 1) {
          span.style.opacity = '0';
          continue;
        }
        const sx = (tmpProj.x * 0.5 + 0.5) * cw;
        const sy = (-tmpProj.y * 0.5 + 0.5) * ch;
        span.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        span.style.opacity = '1';
      }

      // Optional province labels — hide if overlapping any higher-priority label
      for (const pc of bundle.provCentersRef) {
        const span = provLabelElsRef.current.get(pc.id);
        if (!span) continue;
        tmpProj.set(pc.wx, pc.elev + 0.25, pc.wz).project(camera);
        if (tmpProj.z > 1) {
          span.style.opacity = '0';
          continue;
        }
        const sx = (tmpProj.x * 0.5 + 0.5) * cw;
        const sy = (-tmpProj.y * 0.5 + 0.5) * ch;
        const [estW, estH] = measureLabel(span, 30, 16, pc.shortName.length * 13, 18);
        const box: ScreenBox = {
          x1: sx - estW / 2 - 4,
          y1: sy - estH / 2 - 4,
          x2: sx + estW / 2 + 4,
          y2: sy + estH / 2 + 4,
        };
        if (placedBoxes.some((b) => boxesOverlap(box, b))) {
          span.style.opacity = '0';
          continue;
        }
        placedBoxes.push(box);
        span.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        span.style.opacity = '1';
      }

      // Project hovered 3D star tooltip
      const provinceTip = provinceTipRef.current;
      if (provinceTip && visibleProvince) {
        const [width, height] = measureLabel(provinceTip, 190, 48, 220, 48, visibleProvince);
        const position = placeProvinceHint(provincePointer.x, provincePointer.y, width, height,
          { width: Math.max(0, cw - rightInsetRef.current), height: ch },
          [...placedBoxes, ...starBoxes, { x1: 0, y1: 0, x2: cw, y2: 64 },
            { x1: Math.max(0, cw - 70), y1: Math.max(0, ch - 78), x2: cw, y2: ch }]);
        if (position) provinceTip.style.transform = `translate3d(${position[0].toFixed(1)}px, ${position[1].toFixed(1)}px, 0)`;
        provinceTip.style.opacity = position ? '1' : '0';
      }
      const tipEl = hoveredStarTipRef.current;
      if (tipEl) {
        if (bundle.hoveredStarPos) {
          tmpProj.copy(bundle.hoveredStarPos).project(camera);
          if (tmpProj.z <= 1) {
            const sx = (tmpProj.x * 0.5 + 0.5) * cw;
            const sy = (-tmpProj.y * 0.5 + 0.5) * ch;
            tipEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -125%)`;
            tipEl.style.opacity = '1';
          } else {
            tipEl.style.opacity = '0';
          }
        } else {
          tipEl.style.opacity = '0';
        }
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      provinceHover.dispose();
      ro.disconnect();
      controls.removeEventListener('start', cancelFly);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('dblclick', handleDoubleClick);
      renderer.domElement.removeEventListener('pointerleave', clearHover);
      renderer.domElement.removeEventListener('pointercancel', clearHover);
      window.removeEventListener('blur', clearHover);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onFailure);
      surface.dispose();
      bundle.waterLayer?.dispose();
      skiff.dispose();
      clearObjects(skiffScene);
      base.dispose();
      contextTexture.dispose();
      bundle.landmarks.dispose();
      clearObjects(scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === el) {
        el.removeChild(renderer.domElement);
      }
      sceneBundleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, terrain, overview, surroundings, context]);

  useEffect(() => {
    sceneBundleRef.current?.surface.drawRegions(mapLayer, selectedRegionId);
  }, [mapLayer, selectedRegionId, geo, terrain, overview]);

  useEffect(() => {
    sceneBundleRef.current?.surface.tint(
      paletteMode === 'plain' ? undefined : provinceTints,
      paletteMode === 'plain' ? '#ffffff' : (themePalette?.ambientTint ?? '#ffffff'),
      selectedProvince ?? null,
    );
    sceneBundleRef.current?.surface.selectProvince?.(selectedProvince ?? null);
  }, [provinceTints, themePalette, paletteMode, mapLayer, selectedProvince]);

  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle) return;
    bundle.natureGroup.visible = showNature;
    bundle.surface.draw();
  }, [showNature]);

  // Build traditional Chinese cartographic glyphs ONCE per terrain load (never rebuild on poem switch!)
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle) return;

    clearObjects(bundle.starsGroup);
    bundle.starPickables = [];

    const hitGeo = new THREE.CircleGeometry(0.42, 12);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    for (const { entry, wx, wz, elev } of allStarLandmarks) {
      const glyphGroup = createCartographicGlyph(entry.category);
      const glyphBaseY = elev + 0.032;
      glyphGroup.position.set(wx, glyphBaseY, wz);
      glyphGroup.userData = { provinceName: entry.province, baseY: glyphBaseY };

      // Invisible generous hit disc for effortless pointer picking (visual small, hit area large)
      const hitDisc = new THREE.Mesh(hitGeo, hitMat);
      const hitBaseY = elev + 0.04;
      hitDisc.rotation.x = -Math.PI / 2;
      hitDisc.position.set(wx, hitBaseY, wz);
      hitDisc.userData = {
        starEntry: entry,
        visualGroup: glyphGroup,
        provinceName: entry.province,
        baseY: hitBaseY,
      };

      bundle.starsGroup.add(glyphGroup);
      bundle.starsGroup.add(hitDisc);
      bundle.starPickables.push(hitDisc);
    }
  }, [allStarLandmarks, geo]);

  // Instant O(N) visibility toggle when active poem/poet places change (zero geometry allocation)
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle) return;
    for (const disc of bundle.starPickables) {
      const entry = disc.userData.starEntry as GeoLandmarkEntry | undefined;
      const visible = !entry || !activePlaceIds.has(entry.id);
      disc.visible = visible;
      const visual = disc.userData.visualGroup as THREE.Object3D | undefined;
      if (visual) visual.visible = visible;
    }
  }, [activePlaceIds, allStarLandmarks, geo]);

  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (bundle) bundle.starsGroup.visible = showStars;
  }, [showStars, geo]);

  useEffect(() => {
    const bundle = sceneBundleRef.current;
    bundle?.landmarks.reconcile(seatedModelTargets);
  }, [seatedModelTargets, terrain, geo, overview, surroundings, context]);

  // Build terrain-profile routes with screen-space strokes + landmark pins
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle) return;

    const livePrevTraveler = bundle.activeTraveler;
    if (livePrevTraveler) {
      lastTravelerSnapshotRef.current = {
        routeKey: livePrevTraveler.routeKey,
        holdAtStart: livePrevTraveler.holdAtStart,
        progress: livePrevTraveler.progress,
        readyDelay: livePrevTraveler.readyDelay,
        gait: livePrevTraveler.gait,
        stridePhase: livePrevTraveler.stridePhase,
        strokePhase: livePrevTraveler.strokePhase,
        facing: livePrevTraveler.facing,
        heading: livePrevTraveler.heading,
        turnSpeed: livePrevTraveler.turnSpeed,
      };
    }
    const prevTraveler = livePrevTraveler ?? lastTravelerSnapshotRef.current;
    clearObjects(bundle.overlayGroup);
    bundle.activeTraveler = null;
    bundle.activeRouteMidPos = null;
    bundle.pulseRing = null;

    // Line2 keeps widths in CSS pixels. Overlay ordering keeps relief from
    // swallowing routes; the resize observer maintains the viewport resolution.
    const addStroke = (
      points: readonly THREE.Vector3[],
      color: THREE.ColorRepresentation,
      width: number,
      opacity: number,
      order: number,
    ) => {
      const geometry = new LineGeometry();
      geometry.setPositions(points.flatMap((point) => [point.x, point.y, point.z]));
      const material = new LineMaterial({
        color: new THREE.Color(color).getHex(),
        linewidth: width,
        // Keep casing and core in the same render queue so their explicit
        // ordering also holds when the casing is translucent.
        transparent: true,
        opacity,
        depthTest: false,
        depthWrite: false,
        // Landmark surfaces mark bit 0 before the transparent route pass. Keep
        // routes legible over DEM relief while allowing models to cover the ink.
        stencilWrite: true,
        stencilRef: 1,
        stencilFunc: THREE.NotEqualStencilFunc,
        stencilFuncMask: 1,
        stencilWriteMask: 0,
      });
      material.resolution.set(
        Math.max(containerRef.current?.clientWidth ?? 0, 300),
        Math.max(containerRef.current?.clientHeight ?? 0, 300),
      );
      const line = new Line2(geometry, material);
      line.renderOrder = order;
      bundle.overlayGroup.add(line);
      return line;
    };

    // The shared berth calculation uses the oriented hull, with the same zoom limits as rendering.
    const activeMooringClearance = SKIFF_MOORING_CLEARANCE;

    // Routes sample the same DEM triangles as the ground below them.
    for (const route of routes) {
      if (poemFocus && poemFocus.mode !== 'verse') continue;
      if (isSingleSegmentMode && route !== singleSegmentRoute) continue;
      const from = mappedPlaces.find((p) => p.index === route.fromIndex);
      const to = mappedPlaces.find((p) => p.index === route.toIndex);
      if (!from || !to) continue;
      if (!isSingleSegmentMode && routeProgress(journey, to.place.id) === 'future') continue;
      if (
        from.place.lng === null ||
        from.place.lat === null ||
        to.place.lng === null ||
        to.place.lat === null
      ) {
        continue;
      }

      const isActive = activeRouteMatches.includes(route);
      if ((poemFocus?.mode === 'verse' || poemFocus?.mode === 'place') && !isActive) continue;

      const distance = Math.hypot(to.wx - from.wx, to.wz - from.wz);
      if (distance < 0.001) continue;
      const mode = classifyRouteTravelMode(route, from.place, to.place);
      const builtRoute = buildTerrainAwareRoute(
        from,
        to,
        mode,
        sourceTerrain,
        water,
        lngLatToWorldXZ,
        landmarkObstacles,
        activeMooringClearance,
      );
      const { profilePts, curve, elevation } = builtRoute;
      const curveLen = Math.max(distance, curve.getLength());
      const completeInk = completeRouteInk(profilePts, from, to, sourceTerrain.at);

      if (isActive) {
        const routeColor = journey?.stops[to.place.id]?.color ?? 0x9c3426;
        const isPrimaryTraveler = route === primaryActiveRoute;

        if (isPrimaryTraveler) {
          const navigation = mode === 'boat' ? buildSkiffNavigation(curve, sourceTerrain,
            landmarkObstacles.length ? SKIFF_BERTH_MAX_SCALE : undefined) : undefined;
          const inkPoints = navigation ? navigation.points.map((p, i) =>
            new THREE.Vector3(p.x, navigation.waterHeights[i] + .045, p.z)) : profilePts;
          const connectedInk = completeRouteInk(inkPoints, from, to, sourceTerrain.at);
          // Subtle full-length preview guide showing the road ahead before ink lands.
          addStroke(connectedInk.full, 0xfffcf3, 6.5, 0.48, 9);
          addStroke(connectedInk.full, routeColor, 2.6, 0.28, 9.5);

          // Progressive solid ink trail whose geometry.instanceCount grows behind the traveler.
          const trailCasing = addStroke(inkPoints, 0xfffcf3, 8, 0.96, 10);
          const trailCore = addStroke(inkPoints, routeColor, 4, 1, 11);
          const segmentCount = Math.max(1, inkPoints.length - 1);

          // Cross-verse route narrative (e.g. "朝辞白帝彩云间" -> "千里江陵一日还"):
          // - Origin-only verse (from highlighted, to not yet mentioned): wait poised at start A.
          // - Destination verse or same-verse A->B (e.g. "即从巴峡穿巫峡"): depart smoothly A -> B!
          const highlightedIds = poemFocus?.highlightedPlaceIds ?? [];
          const holdAtStart =
            poemFocus?.mode === 'verse' &&
            highlightedIds.length > 0 &&
            highlightedIds.includes(from.place.id) &&
            !highlightedIds.includes(to.place.id);

          // Preserve progress when unrelated UI state (e.g. 点地溯源 traceTarget) re-renders overlay.
          const routeKey = `${from.place.id}->${to.place.id}:${route.label ?? ''}`;
          const sameRoute =
            prevTraveler !== null &&
            prevTraveler.routeKey === routeKey &&
            prevTraveler.holdAtStart === holdAtStart;
          const preservedProgress = holdAtStart ? 0 : sameRoute ? prevTraveler.progress : 0;
          const preservedGait = sameRoute ? prevTraveler.gait : 'walk';
          const connectorLines = (points: THREE.Vector3[], visible: boolean) => {
            if (points.length < 2) return [];
            const lines = [addStroke(points, 0xfffcf3, 8, .96, 10), addStroke(points, routeColor, 4, 1, 11)];
            lines.forEach(line => { line.visible = visible; });
            return lines;
          };
          const departureLines = connectorLines(connectedInk.departure, preservedProgress > 0);
          const arrivalLines = connectorLines(connectedInk.arrival, preservedProgress >= 1);
          if (preservedProgress <= 0) {
            trailCasing.visible = false;
            trailCore.visible = false;
          }

          // Directional chevrons light up as the traveler passes each milestone.
          const arrowCount = Math.min(6, Math.max(1, Math.floor(curveLen / 3)));
          const chevrons: { t: number; lines: Line2[] }[] = [];
          for (let i = 1; i <= arrowCount; i++) {
            const t = i / (arrowCount + 1);
            const tip = curve.getPointAt(t);
            if (navigation) tip.y = sampleSkiffNavigation(navigation, t).height - .02;
            const forward = curve.getTangentAt(t).setY(0).normalize();
            const side = new THREE.Vector3(-forward.z, 0, forward.x);
            const back = tip.clone().addScaledVector(forward, -0.36);
            const arrow = [
              back.clone().addScaledVector(side, 0.22),
              tip,
              back.clone().addScaledVector(side, -0.22),
            ];
            const c1 = addStroke(arrow, 0xfffcf3, 7, 1, 12);
            const c2 = addStroke(arrow, routeColor, 3, 1, 13);
            const visibleNow = preservedProgress >= t;
            c1.visible = visibleNow;
            c2.visible = visibleNow;
            chevrons.push({ t, lines: [c1, c2] });
          }

          const baseDuration = THREE.MathUtils.clamp(5.2 + curveLen * 0.28, 5.6, 8.8);
          bundle.activeTraveler = {
            routeKey,
            curve,
            elevation,
            progress: preservedProgress,
            readyDelay: holdAtStart ? 0 : sameRoute ? prevTraveler.readyDelay : 0.45,
            holdAtStart,
            lastElapsed: null,
            baseDuration,
            mode,
            skiffMaxScale: landmarkObstacles.length ? SKIFF_BERTH_MAX_SCALE : undefined,
            skiffNavigation: navigation,
            gait: preservedGait,
            stridePhase: sameRoute ? prevTraveler.stridePhase : 0,
            strokePhase: sameRoute ? prevTraveler.strokePhase : 0,
            facing: sameRoute ? prevTraveler.facing : 'se',
            steering: buildTravelerSteering(curve, mode === 'boat'),
            heading: sameRoute ? prevTraveler.heading : null,
            turnSpeed: sameRoute ? prevTraveler.turnSpeed : 1,
            trailLines: [trailCasing, trailCore],
            segmentCount,
            departureLines,
            arrivalLines,
            chevrons,
          };
          bundle.activeRouteMidPos = curve.getPointAt(0.5).add(new THREE.Vector3(0, 0.55, 0));
          if (navigation) bundle.activeRouteMidPos.y = sampleSkiffNavigation(navigation, .5).height + .5;
        } else {
          // Earlier active leg in a multi-leg poem renders as a complete solid ink stroke.
          addStroke(completeInk.full, 0xfffcf3, 7.5, 0.92, 10);
          addStroke(completeInk.full, routeColor, 3.6, 0.96, 11);
          const arrowCount = Math.min(5, Math.max(1, Math.floor(curveLen / 3.5)));
          for (let i = 1; i <= arrowCount; i++) {
            const t = i / (arrowCount + 1);
            const tip = curve.getPointAt(t);
            const forward = curve.getTangentAt(t).setY(0).normalize();
            const side = new THREE.Vector3(-forward.z, 0, forward.x);
            const back = tip.clone().addScaledVector(forward, -0.34);
            const arrow = [
              back.clone().addScaledVector(side, 0.2),
              tip,
              back.clone().addScaledVector(side, -0.2),
            ];
            addStroke(arrow, 0xfffcf3, 6.5, 0.94, 12);
            addStroke(arrow, routeColor, 2.8, 0.96, 13);
          }
        }
      } else {
        addStroke(completeInk.full, 0xfffcf3, 5, 0.72, 8);
        addStroke(completeInk.full, journey?.stops[to.place.id]?.color ?? 0x9c3426, 2.5, 0.7, 9);
      }
    }

    // Only the current water leg gets a navigation corridor. Restore the original mesh elsewhere.
    terrain.setChannels(bundle.activeTraveler?.skiffNavigation ? [bundle.activeTraveler.skiffNavigation] : [], landmarkObstacles, lakeModelBeds);
    bundle.surface.refreshHeights();
    if (bundle.waterLayer) {
      bundle.natureGroup.remove(bundle.waterLayer.group);
      bundle.waterLayer.dispose();
      bundle.waterLayer = null;
    }
    if (water) {
      bundle.waterLayer = createWaterGeometryLayer(water, terrain, lngLatToWorldXZ);
      bundle.natureGroup.add(bundle.waterLayer.group);
    }

    // A poet journey opens at its departure point. Keep the traveler visible
    // and still there until the user chooses a later stop.
    if (
      !bundle.activeTraveler &&
      isSingleSegmentMode &&
      journey &&
      mappedPlaces[0]?.index === journey.activeIndex
    ) {
      const firstStop = mappedPlaces[0];
      if (firstStop) {
        const site = landmarkObstacles.find(s => s.id === mapLandmarkForPlace(firstStop.place)?.id);
        const standing = site ? landmarkStandingPoint(site, 0.36) : new THREE.Vector2(firstStop.wx, firstStop.wz);
        const point = new THREE.Vector3(standing.x, terrain.at(standing.x, standing.y) + 0.14, standing.y);
        const metres = terrain.metres(firstStop.wx, firstStop.wz);
        bundle.activeTraveler = {
          routeKey: `stop:${firstStop.place.id}`,
          curve: new THREE.LineCurve3(point, point),
          elevation: {
            grades: new Float32Array([0]),
            metres: new Float32Array([metres]),
            onWater: new Uint8Array([0]),
            netDeltaM: 0,
            maxClimbGrade: 0,
          },
          progress: 1,
          readyDelay: 0,
          holdAtStart: false,
          lastElapsed: null,
          baseDuration: 1,
          mode: 'walker',
          gait: 'walk',
          stridePhase: 0,
          strokePhase: 0,
          facing: 'se',
          steering: buildTravelerSteering(new THREE.LineCurve3(point, point), false),
          heading: Math.PI / 2,
          turnSpeed: 1,
          trailLines: [],
          segmentCount: 1,
          chevrons: [],
        };
      }
    }

    // 2. Clean flush cartographic seal dot + gentle pulse ring at each active stop
    mappedPlaces.forEach(({ place, wx, wz, elev }) => {
      if (visibleJourneyStopIds) {
        if (!visibleJourneyStopIds.has(place.id)) return;
      } else if (
        journey &&
        !journey.overview &&
        !journey.showAll &&
        (journey.stops[place.id]?.index ?? Infinity) > journey.activeIndex
      ) {
        return;
      }
      const isSelected = journey?.overview
        ? false
        : poemFocus
          ? poemFocus.highlightedPlaceIds.includes(place.id)
          : place.id === selectedPlaceId;
      const dimmed =
        !journey?.overview && poemFocus && poemFocus.highlightedPlaceIds.length > 0 && !isSelected;
      const accentColor = journey?.stops[place.id]
        ? new THREE.Color(journey.stops[place.id].color)
        : isSelected
          ? new THREE.Color(0x9c3426)
          : new THREE.Color(MINERAL_COLOR[place.category]);

      // Flush base seal dot & crisp parchment halo on DEM terrain (depthWrite: false so flat
      // cartographic floor discs never punch holes into the 3D skiff above them).
      const baseOuter = new THREE.Mesh(
        new THREE.CircleGeometry(isSelected ? 0.25 : 0.18, 24),
        new THREE.MeshBasicMaterial({
          color: 0xfbf7ec,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      baseOuter.rotation.x = -Math.PI / 2;
      baseOuter.position.set(wx, elev + 0.045, wz);
      baseOuter.renderOrder = 6;
      baseOuter.userData.isPlaceDisc = true;
      baseOuter.userData.isPrimaryDisc = true;
      baseOuter.userData.isSelectedDisc = isSelected;
      baseOuter.userData.landmarkFallbackId = mapLandmarkForPlace(place)?.id;
      bundle.overlayGroup.add(baseOuter);

      const baseDot = new THREE.Mesh(
        new THREE.CircleGeometry(isSelected ? 0.16 : 0.11, 24),
        new THREE.MeshBasicMaterial({
          color: accentColor,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
        }),
      );
      baseDot.rotation.x = -Math.PI / 2;
      baseDot.position.set(wx, elev + 0.05, wz);
      baseDot.renderOrder = 7;
      baseDot.userData.isPlaceDisc = true;
      baseDot.userData.isSelectedDisc = isSelected;
      baseDot.userData.landmarkFallbackId = mapLandmarkForPlace(place)?.id;
      bundle.overlayGroup.add(baseDot);

      if (isSelected) {
        const ringGeo = new THREE.RingGeometry(0.28, 0.34, 32);
        const ringMat = new THREE.MeshBasicMaterial({
          color: accentColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(wx, elev + 0.054, wz);
        ring.renderOrder = 8;
        ring.userData.isPlaceDisc = true;
        ring.userData.isSelectedDisc = true;
        ring.userData.landmarkFallbackId = mapLandmarkForPlace(place)?.id;
        bundle.overlayGroup.add(ring);
        bundle.pulseRing = ring;
      }
      if (dimmed) {
        for (const object of [baseOuter, baseDot]) {
          const material = object.material;
          material.transparent = true;
          material.opacity = 0.35;
        }
      }
    });

    // 3. Temporary cinnabar target beacon when tracing a drilled-down place (点地溯源)
    if (traceTarget) {
      const [twx, twz] = lngLatToWorldXZ(traceTarget.lng, traceTarget.lat);
      const telev = terrain.at(twx, twz);
      const traceOuter = new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.44, 32),
        new THREE.MeshBasicMaterial({
          color: 0x9c3426,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
        }),
      );
      traceOuter.rotation.x = -Math.PI / 2;
      traceOuter.position.set(twx, telev + 0.06, twz);
      traceOuter.renderOrder = 8;
      traceOuter.userData.isPlaceDisc = true;
      traceOuter.userData.isSelectedDisc = true;
      traceOuter.userData.landmarkFallbackId = mapLandmarkForPlace(traceTarget)?.id;
      bundle.overlayGroup.add(traceOuter);

      const traceCore = new THREE.Mesh(
        new THREE.CircleGeometry(0.18, 24),
        new THREE.MeshBasicMaterial({
          color: 0x9c3426,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
        }),
      );
      traceCore.rotation.x = -Math.PI / 2;
      traceCore.position.set(twx, telev + 0.064, twz);
      traceCore.renderOrder = 9;
      traceCore.userData.isPlaceDisc = true;
      traceCore.userData.isPrimaryDisc = true;
      traceCore.userData.isSelectedDisc = true;
      traceCore.userData.landmarkFallbackId = mapLandmarkForPlace(traceTarget)?.id;
      bundle.overlayGroup.add(traceCore);
      bundle.pulseRing = traceOuter;
    }
  }, [
    mappedPlaces,
    routes,
    selectedPlaceId,
    sourceTerrain,
    terrain,
    water,
    journey,
    poemFocus,
    traceTarget,
    isSingleSegmentMode,
    singleSegmentRoute,
    activeRouteMatches,
    primaryActiveRoute,
    visibleJourneyStopIds,
    landmarkObstacles,
    lakeModelBeds,
  ]);

  const focus = mappedPlaces.find((p) => p.place.id === selectedPlaceId) ?? mappedPlaces[0];
  const getFramingOpts = (tiltDeg = 25) => {
    const w = Math.max(containerRef.current?.clientWidth ?? 1200, 300);
    return {
      rightOccludedRatio: computeRightOccluded(w, rightInsetRef.current),
      fillX: 0.92,
      fillY: 0.88,
      useViewOffset: true,
      tiltDeg,
    };
  };

  const fitMapPoints = (
    bundle: NonNullable<typeof sceneBundleRef.current>, points: THREE.Vector3[],
    tiltDeg: number, walkingLeg = false,
  ) => {
    bundle.landmarkFocus = null;
    bundle.controls.minDistance = 6;
    const tr = bundle.activeTraveler;
    const opts = getFramingOpts(tiltDeg);
    const view = walkingLeg && tr?.mode === 'walker' && !tr.routeKey.startsWith('stop:')
      ? routeFacingMapView(bundle.camera.aspect, points, tr.curve, opts)
      : { ...overviewMapView(bundle.camera.aspect, points, opts), bearingRad: 0 };
    bundle.isOverview = false;
    bundle.poemFitPoints = points;
    bundle.poemFitTiltDeg = tiltDeg;
    bundle.poemFitBearingRad = view.bearingRad;
    bundle.flyTarget = { target: view.target, camPos: view.camPos };
  };

  const focusLandmark = (place: ArchetypePlaceCandidate, anchor: THREE.Vector3) => {
    const bundle = sceneBundleRef.current;
    const descriptor = mapLandmarkForPlace(place);
    if (!bundle || !descriptor) return;
    bundle.isOverview = false;
    bundle.poemFitPoints = null;
    bundle.landmarkFocus = {
      place, anchor: anchor.clone(), modelKey: `${descriptor.id}:${place.lng}:${place.lat}`, modelReady: false,
    };
    updateLandmarkCamera(bundle, terrain.at, true, getFramingOpts().rightOccludedRatio);
  };

  const focusCurrentStopOnly = () => {
    const bundle = sceneBundleRef.current;
    if (!bundle || !focus) return;
    bundle.isOverview = false;
    bundle.poemFitPoints = null;
    const anchor = new THREE.Vector3(focus.wx, focus.elev, focus.wz);
    if (mapLandmarkForPlace(focus.place)) {
      focusLandmark(focus.place, anchor);
      return;
    }
    bundle.landmarkFocus = null;
    bundle.controls.minDistance = 6;
    const distance = 12.5;
    bundle.flyTarget = {
      target: anchor,
      camPos: anchor
        .clone()
        .add(new THREE.Vector3(-distance * 0.12, distance * 0.56, distance * 0.83)),
    };
  };

  const flyToPlace = () => {
    const bundle = sceneBundleRef.current;
    if (!bundle || !focus) return;
    if (isSingleSegmentMode && singleSegmentRoute) {
      const from = mappedPlaces.find((p) => p.index === singleSegmentRoute.fromIndex);
      const to = mappedPlaces.find((p) => p.index === singleSegmentRoute.toIndex);
      if (from && to) {
        const pad = 2.6;
        const points = [from, to].flatMap(({ wx, wz, elev }) => [
          new THREE.Vector3(wx - pad, elev, wz - pad),
          new THREE.Vector3(wx + pad, elev + 1.8, wz + pad),
        ]);
        fitMapPoints(bundle, points, 47, true);
        return;
      }
    }
    bundle.isOverview = false;
    bundle.poemFitPoints = null;
    const anchor = new THREE.Vector3(focus.wx, focus.elev, focus.wz);
    if (mapLandmarkForPlace(focus.place) && !journey) {
      focusLandmark(focus.place, anchor);
      return;
    }
    bundle.landmarkFocus = null;
    bundle.controls.minDistance = 6;
    const distance = mappedPlaces.length > 3 ? 23 : 15;
    bundle.flyTarget = {
      target: anchor,
      camPos: anchor
        .clone()
        .add(new THREE.Vector3(-distance * 0.12, distance * 0.56, distance * 0.83)),
    };
  };

  const restoreCountryView = (bundle: NonNullable<typeof sceneBundleRef.current>) => {
    bundle.landmarkFocus = null;
    bundle.controls.minDistance = 6;
    bundle.poemFitPoints = null;
    bundle.controls.enableDamping = false;
    bundle.controls.update();
    bundle.flyTarget = {
      target: bundle.initialView.target.clone(),
      camPos: bundle.initialView.camPos.clone(),
    };
    bundle.controls.enableDamping = true;
    bundle.isOverview = true;
  };

  // Re-center framing cleanly whenever the right floating drawer expands or collapses
  const lastRightInset = useRef(rightInset);
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle || lastRightInset.current === rightInset) return;
    lastRightInset.current = rightInset;
    const opts = getFramingOpts();
    bundle.initialView = overviewMapView(bundle.camera.aspect, bundle.countryPoints, {
      ...opts,
      fillX: 0.94,
      fillY: 0.9,
    });
    if (bundle.isOverview) {
      bundle.flyTarget = {
        target: bundle.initialView.target.clone(),
        camPos: bundle.initialView.camPos.clone(),
      };
    } else if (bundle.poemFitPoints) {
      bundle.flyTarget = overviewMapView(bundle.camera.aspect, bundle.poemFitPoints, {
        ...opts,
        tiltDeg: bundle.poemFitTiltDeg,
        bearingRad: bundle.poemFitBearingRad,
      });
    } else if (bundle.landmarkFocus) {
      updateLandmarkCamera(bundle, terrain.at, true, opts.rightOccludedRatio);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rightInset]);

  // Frame the entire poet journey when entering poet overview mode; fly to active stop when embarking
  const journeyOverviewKey = journey?.overview
    ? `overview:${mappedPlaces.map((p) => p.place.id).join(',')}`
    : null;
  const lastJourneyOverviewKey = useRef<string | null>(null);
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle || traceTarget || traceRegion) return;
    if (journeyOverviewKey) {
      if (lastJourneyOverviewKey.current === journeyOverviewKey) return;
      lastJourneyOverviewKey.current = journeyOverviewKey;
      if (!mappedPlaces.length) return;
      const points = mappedPlaces.flatMap(({ wx, wz, elev }) => [
        new THREE.Vector3(wx - 2.0, elev, wz - 2.0),
        new THREE.Vector3(wx + 2.0, elev + 1.8, wz + 2.0),
      ]);
      fitMapPoints(bundle, points, 25);
      return;
    }
    if (lastJourneyOverviewKey.current !== null && journey && !journey.overview) {
      lastJourneyOverviewKey.current = null;
      lastSelection.current = selectedPlaceId;
      flyToPlace();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [journeyOverviewKey, journey?.overview, mappedPlaces, geo, traceTarget, traceRegion]);

  useEffect(() => {
    if ((poemFocus && !journey) || journey?.overview || traceTarget || traceRegion || !sceneBundleRef.current)
      return;
    // Wait for the requested stop rather than consuming a request against fallback data.
    if (!selectedPlaceId || !mappedPlaces.some(({ place }) => place.id === selectedPlaceId)) return;
    if (lastSelection.current === selectedPlaceId) return;
    lastSelection.current = selectedPlaceId;
    flyToPlace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedPlaceId,
    mappedPlaces,
    poemFocus,
    journey?.overview,
    traceTarget,
    traceRegion,
    geo,
    terrain,
  ]);

  // Smoothly fly camera to traced landmark (点地溯源)
  const lastTraceId = useRef<string | null>(null);
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle) return;
    const nextId = traceTarget
      ? `${traceTarget.id}:${traceTarget.lng},${traceTarget.lat}:${traceFocusRequest}`
      : (traceRegion ?? null);
    if (traceRegion && !traceTarget && !geo) return;
    if (lastTraceId.current === nextId) return;
    lastTraceId.current = nextId;
    if (traceTarget) {
      const [wx, wz] = lngLatToWorldXZ(traceTarget.lng, traceTarget.lat);
      const elev = terrain.at(wx, wz);
      const anchor = new THREE.Vector3(wx, elev, wz);
      if (mapLandmarkForPlace(traceTarget)) {
        focusLandmark(traceTarget, anchor);
        return;
      }
      bundle.landmarkFocus = null;
      bundle.controls.minDistance = 6;
      const distance = 17;
      bundle.isOverview = false;
      bundle.poemFitPoints = null;
      bundle.flyTarget = {
        target: anchor,
        camPos: anchor
          .clone()
          .add(new THREE.Vector3(-distance * 0.12, distance * 0.56, distance * 0.83)),
      };
    } else if (traceRegion && geo) {
      const feature = geo.features.find((f) => f.properties?.name === traceRegion);
      if (feature) {
        const polygons =
          feature.geometry.type === 'Polygon'
            ? [feature.geometry.coordinates as number[][][]]
            : (feature.geometry.coordinates as number[][][][]);
        const points = polygons.flatMap((p) =>
          p[0].map(([lng, lat]) => {
            const [x, z] = lngLatToWorldXZ(lng, lat);
            return new THREE.Vector3(x, lat < DETAILED_MAP_MIN_LAT ? context.at(x, z) : terrain.at(x, z), z);
          }),
        );
        if (points.length) {
          fitMapPoints(bundle, points, 25);
        }
      }
    } else if (journey?.overview && mappedPlaces.length) {
      const points = mappedPlaces.flatMap(({ wx, wz, elev }) => [
        new THREE.Vector3(wx - 2.0, elev, wz - 2.0),
        new THREE.Vector3(wx + 2.0, elev + 1.8, wz + 2.0),
      ]);
      fitMapPoints(bundle, points, 25);
    } else if (poemFocus?.mode === 'country' && !journey) {
      restoreCountryView(bundle);
    } else if ((!poemFocus || journey) && focus) {
      flyToPlace();
    } else if (poemFocus) {
      const targets = mappedPlaces.filter(({ place }) => poemFocus.fitPlaceIds.includes(place.id));
      if (targets.length) {
        const padding = targets.length === 1 ? 3 : 1.1;
        const points = targets.flatMap(({ wx, wz, elev }) => [
          new THREE.Vector3(wx - padding, elev, wz - padding),
          new THREE.Vector3(wx + padding, elev + 1.8, wz + padding),
        ]);
        fitMapPoints(bundle, points, 47, poemFocus.mode === 'verse');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [traceTarget, traceFocusRequest, traceRegion, geo, terrain, journey]);

  // Explicit poem requests fit a whole verse/group; empty verses keep the view.
  const lastPoemFocus = useRef<string | null>(null);
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    // A traced place/region takes priority over background poem focus requests.
    if (
      !bundle ||
      traceTarget ||
      traceRegion ||
      !poemFocus ||
      journey ||
      lastPoemFocus.current === poemFocus.key
    )
      return;
    if (poemFocus.mode === 'country') {
      restoreCountryView(bundle);
      lastPoemFocus.current = poemFocus.key;
      return;
    }
    const targets = mappedPlaces.filter(({ place }) => poemFocus.fitPlaceIds.includes(place.id));
    if (!targets.length) return;
    if (targets.length === 1 && poemFocus.mode === 'place' && mapLandmarkForPlace(targets[0].place)) {
      const { wx, wz, elev } = targets[0];
      const anchor = new THREE.Vector3(wx, elev, wz);
      bundle.isOverview = false;
      bundle.poemFitPoints = null;
      focusLandmark(targets[0].place, anchor);
      lastPoemFocus.current = poemFocus.key;
      return;
    }
    const padding = targets.length === 1 ? 3 : 1.1;
    const points = targets.flatMap(({ wx, wz, elev }) => [
      new THREE.Vector3(wx - padding, elev, wz - padding),
      new THREE.Vector3(wx + padding, elev + 1.8, wz + padding),
    ]);
    fitMapPoints(bundle, points, 47, poemFocus.mode === 'verse');
    lastPoemFocus.current = poemFocus.key;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poemFocus, mappedPlaces, geo, traceTarget, traceRegion]);

  const handleZoom = (factor: number) => {
    const bundle = sceneBundleRef.current;
    if (!bundle) return;
    onManualInteraction?.();
    bundle.landmarkFocus = null;
    bundle.poemFitPoints = null;
    bundle.flyTarget = null;
    bundle.isOverview = false;
    const offset = bundle.camera.position.clone().sub(bundle.controls.target);
    const nextLen = THREE.MathUtils.clamp(
      offset.length() * factor,
      bundle.controls.minDistance,
      bundle.controls.maxDistance,
    );
    offset.setLength(nextLen);
    bundle.camera.position.copy(bundle.controls.target).add(offset);
    bundle.controls.update();
  };

  const handleResetView = () => {
    const bundle = sceneBundleRef.current;
    if (!bundle) return;
    onResetView?.();
    restoreCountryView(bundle);
  };

  const isCompactJourney = Boolean(journey) && mappedPlaces.length >= 4;

  return (
    <div
      className={styles.wrap}
      data-fullbleed={fullBleed ? 'true' : 'false'}
      style={
        {
          ['--controls-bottom' as string]: `${bottomInset}px`,
          ['--controls-right' as string]: `${rightInset}px`,
        } as React.CSSProperties
      }
    >
      <div ref={containerRef} className={styles.canvasHost} aria-label="诗境中国 3D 立体舆图沙盘" />

      {/* Crisp HTML labels projected smoothly from 3D coordinates */}
      <div className={styles.labelOverlay} aria-hidden="false">
        {maritimeLabels3D.map((label) => (
          <span
            key={label.name}
            ref={(node) => {
              if (node) maritimeLabelElsRef.current.set(label.name, node);
              else maritimeLabelElsRef.current.delete(label.name);
            }}
            className={styles.maritimeTag}
          >
            {label.name}
          </span>
        ))}
        {mappedPlaces
          .filter(({ place }) =>
            visibleJourneyStopIds
              ? visibleJourneyStopIds.has(place.id)
              : !journey ||
                journey.overview ||
                journey.showAll ||
                (journey.stops[place.id]?.index ?? Infinity) <= journey.activeIndex,
          )
          .map(({ place, index }) => {
            const isSelected = journey?.overview
              ? false
              : poemFocus
                ? poemFocus.highlightedPlaceIds.includes(place.id)
                : place.id === selectedPlaceId;
            const isHovered = place.id === hoveredPlaceId;
            const isProminent = !isCompactJourney || isSelected || isHovered;
            const cleanName = place.ancientName.replace(/^\d+\.\s*/, '');
            return (
              <button
                key={`lbl-${place.id}-${index}`}
                type="button"
                ref={(node) => {
                  if (node) labelElsRef.current.set(place.id, node);
                  else labelElsRef.current.delete(place.id);
                }}
                className={isProminent ? styles.pinPill : styles.pinCompact}
                data-selected={isSelected ? 'true' : 'false'}
                data-dimmed={
                  poemFocus && poemFocus.highlightedPlaceIds.length > 0 && !isSelected
                    ? 'true'
                    : 'false'
                }
                data-numbered={isCompactJourney ? 'true' : 'false'}
                style={{
                  zIndex: isSelected ? 30 : isHovered ? 20 : 10,
                  color: journey?.stops[place.id]?.color,
                  ['--stage-color' as string]: journey?.stops[place.id]?.color,
                }}
                aria-label={`${place.ancientName} ${journey?.stops[place.id]?.label ?? ''}`}
                aria-current={isSelected ? 'step' : undefined}
                onClick={() => {
                  onManualInteraction?.();
                  if (traceTarget || traceRegion || !isSelected || poemFocus) {
                    onSelectPlace(place.id);
                    return;
                  }
                  const bundle = sceneBundleRef.current;
                  const item = mappedPlaces.find((p) => p.place.id === place.id);
                  if (bundle && item) {
                    const distFromAnchor = Math.hypot(
                      bundle.controls.target.x - item.wx,
                      bundle.controls.target.z - item.wz,
                    );
                    if (distFromAnchor > 1.8) {
                      focusCurrentStopOnly();
                    }
                  }
                }}
                onMouseEnter={() => setHoveredPlaceId(place.id)}
                onMouseLeave={() => setHoveredPlaceId((prev) => (prev === place.id ? null : prev))}
              >
                {isCompactJourney && <span className={styles.pinNum}>{index + 1}</span>}
                <span className={styles.pinName}>{cleanName}</span>
              </button>
            );
          })}

        {/* Core classical poetry cities (subtle muted ink labels, clickable for 点地溯源) */}
        {showStars &&
          coreCityLabels3D.map(({ entry }) => (
            <button
              key={`city-lbl-${entry.id}`}
              type="button"
              ref={(node) => {
                if (node) coreCityLabelElsRef.current.set(entry.id, node);
                else coreCityLabelElsRef.current.delete(entry.id);
              }}
              className={styles.coreCityTag}
              onClick={() => onSelectStarLandmark?.(entry)}
              title={`${entry.name}（今${entry.modernName}）· 点击溯源并赏读相关诗词`}
            >
              {entry.name}
            </button>
          ))}

        {/* Clickable 3D mountain labels */}
        {showNature &&
          mappedMountains.map(({ mt }) => (
            <button
              key={`mt-lbl-${mt.id}`}
              type="button"
              ref={(node) => {
                if (node) mountainLabelElsRef.current.set(mt.id, node);
                else mountainLabelElsRef.current.delete(mt.id);
              }}
              className={styles.mountainTag}
              onClick={() => onSelectMountain?.(mt)}
              title={`${mt.name}（点击飞往并赏读相关诗词）`}
            >
              {mt.name}
            </button>
          ))}

        {/* River labels (Yellow & Yangtze) */}
        {showNature &&
          waterLabels3D.map((w) => (
            <span
              key={`w-lbl-${w.name}`}
              ref={(node) => {
                if (node) waterLabelElsRef.current.set(w.name, node);
                else waterLabelElsRef.current.delete(w.name);
              }}
              className={styles.waterTag}
            >
              {w.name}
            </span>
          ))}

        {/* Optional province name labels */}
        {showProvinces &&
          provinceCenters.map((pc) => (
            <span
              key={`p-lbl-${pc.id}`}
              ref={(node) => {
                if (node) provLabelElsRef.current.set(pc.id, node);
                else provLabelElsRef.current.delete(pc.id);
              }}
              className={styles.provinceTag}
            >
              {pc.shortName}
            </span>
          ))}

        {/* Animated hand-painted scholar traveler gliding along the active route */}
        <button
          ref={travelerBtnRef}
          type="button"
          className={styles.routeTraveler}
          style={{ opacity: 0, pointerEvents: 'none' }}
          tabIndex={-1}
          aria-hidden="true"
        >
          <span ref={travelerShellRef} className={styles.travelerShell} data-occluded="false">
            <span ref={travelerShadowRef} className={styles.travelerShadow} aria-hidden="true" />
            <div ref={travelerFlipRef} className={styles.travelerFlip} data-facing="right">
              <div ref={travelerTiltRef} className={styles.travelerTilt} data-posture="level">
                <div ref={travelerViewportRef} className={styles.travelerViewport} data-anim="idle">
                  <img
                    ref={travelerImgRef}
                    src={TRAVELER_SPRITES.idle}
                    alt=""
                    className={styles.travelerSheetImg}
                    onError={(event) => {
                      if (event.currentTarget.getAttribute('src') === TRAVELER_ATLAS.src) {
                        travelerAtlasAvailableRef.current = false;
                      }
                    }}
                    draggable={false}
                  />
                </div>
              </div>
            </div>
          </span>
        </button>

        {/* Active route label above its terrain midpoint (click to replay traveler) */}
        {activeRouteLabelText && (
          <button
            key={activeRouteLabelText}
            ref={activeRouteLabelRef}
            type="button"
            className={styles.routeArcBadge}
            style={{
              opacity: 0,
              pointerEvents: 'none',
              color: journey?.stops[selectedPlaceId ?? '']?.color,
            }}
            onClick={replayTraveler}
            aria-label="重走当前诗词路线"
            title="点击重走此段路线"
          >
            {activeRouteLabelText}
            <span className={styles.routeReplayIcon} aria-hidden="true">
              ↻
            </span>
          </button>
        )}

        {/* Floating tooltip for hovered 3D ambient landmark */}
        <div ref={provinceTipRef} className={styles.provinceTooltip} style={{ opacity: 0 }} aria-hidden="true">
          <strong ref={provinceTipNameRef} />
          <span>双击查看诗词与景点</span>
        </div>
        <div ref={hoveredStarTipRef} className={styles.starTooltip} style={{ opacity: 0 }}>
          {hoveredStar ? `${hoveredStar.name}（今${hoveredStar.modernName}）` : ''}
        </div>
      </div>

      {/* Top status bar & layer toggles */}
      <div className={styles.topOverlays}>
        <div className={styles.layerToggles} role="group" aria-label="3D 舆图控制">
          {topRightControls && (
            <>
              {topRightControls}
              <span className={styles.layerDivider} aria-hidden="true" />
            </>
          )}
          {themePalette && onCyclePalette && (
            <button
              type="button"
              className={styles.layerBtn}
              data-active={paletteMode !== 'plain' ? 'true' : 'false'}
              onClick={onCyclePalette}
              title={
                paletteMode === 'plain'
                  ? '点击开启随诗智能设色（可循环切换 5 套古籍矿物色板）'
                  : `当前设色：${themePalette.name}（${themePalette.subtitle}）· 点击切换下一套设色`
              }
            >
              <i
                className={styles.paletteSwatch}
                style={{ background: paletteMode === 'plain' ? '#b8ad99' : themePalette.swatch }}
              />
              {paletteMode === 'plain'
                ? '素宣原色'
                : paletteMode === 'auto'
                  ? `随诗·${themePalette.name}`
                  : themePalette.name}
            </button>
          )}

          <button
            type="button"
            className={styles.layerBtn}
            data-active={showNature ? 'true' : 'false'}
            onClick={() => setShowNature((v) => !v)}
          >
            山川水系
          </button>
          <button
            type="button"
            className={styles.layerBtn}
            data-active={showProvinces ? 'true' : 'false'}
            onClick={() => setShowProvinces((v) => !v)}
          >
            省名
          </button>
          <button
            type="button"
            className={styles.layerBtn}
            data-active={showStars ? 'true' : 'false'}
            onClick={() => setShowStars((v) => !v)}
          >
            诗词星图
          </button>
        </div>
      </div>

      {/* Bottom-right zoom controls (bottom-left left completely open) */}
      <div className={styles.controls}>
        <div className={styles.bottomLeftStack} />
        <div className={styles.controlStack}>
        <div className={styles.zoomBtns}>
          <button
            type="button"
            aria-label={'\u65cb\u8f6c\u5730\u56fe'}
            aria-pressed={rotateMode}
            title={
              rotateMode
                ? '\u65cb\u8f6c\u6a21\u5f0f\uff1a\u5de6\u952e\u62d6\u52a8\u65cb\u8f6c\uff0c\u518d\u70b9\u5207\u56de\u5e73\u79fb'
                : '\u70b9\u51fb\u5207\u6362\u65cb\u8f6c\uff0c\u6216\u6309 Shift \u7528\u5de6\u952e\u62d6\u52a8'
            }
            onClick={() => {
              const next = !rotateModeRef.current;
              rotateModeRef.current = next;
              setRotateMode(next);
              const controls = sceneBundleRef.current?.controls;
              if (controls)
                controls.mouseButtons.LEFT = next ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
            }}
          >
            <Rotate3d size={15} aria-hidden="true" />
          </button>
          {focus && (
            <button
              type="button"
              onClick={() => {
                onManualInteraction?.();
                flyToPlace();
              }}
              aria-label="聚焦当前诗词地点"
              title="聚焦当前诗词地点"
            >
              <MapPin size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={() => handleZoom(0.78)}
            aria-label="拉近 3D 镜头"
            title="拉近"
          >
            <Plus size={15} />
          </button>
          <button
            type="button"
            onClick={() => handleZoom(1.25)}
            aria-label="拉远 3D 镜头"
            title="拉远"
          >
            <Minus size={15} />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            aria-label="复位 3D 视角"
            title="恢复全国全景"
          >
            <LocateFixed size={15} />
          </button>
        </div>
        <ShijingGuideTrigger section="map" label="舆图操作指南" className={styles.helpButton} />
        </div>
      </div>
    </div>
  );
}
