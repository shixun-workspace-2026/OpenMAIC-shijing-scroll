'use client';

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  lngLatToPickerXY,
  pickerXYToLngLat,
} from '@/lib/poetry/custom-landmarks';
import styles from './gallery-management.module.css';

interface GeoJsonFeature {
  readonly properties?: { readonly name?: string };
  readonly geometry?: {
    readonly type: string;
    readonly coordinates: unknown;
  };
}

interface GeoJsonCollection {
  readonly features?: readonly GeoJsonFeature[];
}

const WIDTH = 640;
const HEIGHT = 380;

const REFERENCE_CITIES = [
  { name: '北京', lng: 116.41, lat: 39.9 },
  { name: '长安', lng: 108.94, lat: 34.26 },
  { name: '洛阳', lng: 112.45, lat: 34.62 },
  { name: '金陵', lng: 118.79, lat: 32.06 },
  { name: '杭州', lng: 120.15, lat: 30.25 },
  { name: '成都', lng: 104.07, lat: 30.67 },
  { name: '武汉', lng: 114.3, lat: 30.58 },
  { name: '广州', lng: 113.26, lat: 23.13 },
  { name: '敦煌', lng: 94.66, lat: 40.14 },
  { name: '拉萨', lng: 91.11, lat: 29.65 },
] as const;

let cachedPathsPromise: Promise<string[]> | null = null;

function ringToPath(ring: readonly [number, number][]): string {
  if (!Array.isArray(ring) || ring.length < 3) return '';
  const step = ring.length > 160 ? Math.ceil(ring.length / 90) : 1;
  const parts: string[] = [];
  for (let i = 0; i < ring.length; i += step) {
    const pt = ring[i];
    if (!pt || pt.length < 2) continue;
    const { x, y } = lngLatToPickerXY(pt[0], pt[1], WIDTH, HEIGHT);
    parts.push(`${parts.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return parts.length >= 3 ? `${parts.join(' ')} Z` : '';
}

function loadChinaProvincePaths(): Promise<string[]> {
  if (cachedPathsPromise) return cachedPathsPromise;
  cachedPathsPromise = fetch('/poetry/geo/china.json')
    .then(async (res) => {
      if (!res.ok) return [];
      const data = (await res.json()) as GeoJsonCollection;
      const paths: string[] = [];
      for (const feat of data.features ?? []) {
        const geom = feat.geometry;
        if (!geom) continue;
        if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
          const outer = geom.coordinates[0] as [number, number][] | undefined;
          const d = outer ? ringToPath(outer) : '';
          if (d) paths.push(d);
        } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
          for (const poly of geom.coordinates as [number, number][][][]) {
            const outer = poly?.[0];
            const d = outer ? ringToPath(outer) : '';
            if (d) paths.push(d);
          }
        }
      }
      return paths;
    })
    .catch(() => []);
  return cachedPathsPromise;
}

export function ChinaLocationPicker({
  lng,
  lat,
  label,
  onChange,
}: {
  readonly lng: number;
  readonly lat: number;
  readonly label?: string;
  readonly onChange: (coords: { readonly lng: number; readonly lat: number }) => void;
}) {
  const [paths, setPaths] = useState<string[]>([]);
  const draggingRef = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    let active = true;
    void loadChinaProvincePaths().then((result) => {
      if (active) setPaths(result);
    });
    return () => {
      active = false;
    };
  }, []);

  const pin = useMemo(() => lngLatToPickerXY(lng, lat, WIDTH, HEIGHT), [lng, lat]);

  const updateFromEvent = (event: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const localX = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const localY = ((event.clientY - rect.top) / rect.height) * HEIGHT;
    onChange(pickerXYToLngLat(localX, localY, WIDTH, HEIGHT));
  };

  return (
    <div className={styles.pickerWrap}>
      <div className={styles.pickerHeader}>
        <span>点击或拖拽红点微调舆图落点</span>
        <span className={styles.pickerCoords}>
          {lng.toFixed(4)}°E · {lat.toFixed(4)}°N
        </span>
      </div>
      <svg
        ref={svgRef}
        className={styles.pickerSvg}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="application"
        aria-label="中国舆图坐标拾取器"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromEvent(e);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) updateFromEvent(e);
        }}
        onPointerUp={(e) => {
          draggingRef.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
      >
        <rect x={0} y={0} width={WIDTH} height={HEIGHT} fill="#f4efe2" />
        {/* Subtle graticule lines */}
        {[80, 90, 100, 110, 120, 130].map((lon) => {
          const { x } = lngLatToPickerXY(lon, 35, WIDTH, HEIGHT);
          return (
            <line
              key={`lon-${lon}`}
              x1={x}
              y1={0}
              x2={x}
              y2={HEIGHT}
              stroke="#dfd7c6"
              strokeDasharray="3 4"
              strokeWidth={0.7}
            />
          );
        })}
        {[20, 30, 40, 50].map((lt) => {
          const { y } = lngLatToPickerXY(105, lt, WIDTH, HEIGHT);
          return (
            <line
              key={`lat-${lt}`}
              x1={0}
              y1={y}
              x2={WIDTH}
              y2={y}
              stroke="#dfd7c6"
              strokeDasharray="3 4"
              strokeWidth={0.7}
            />
          );
        })}

        {/* China provinces outline */}
        <g>
          {paths.map((d, idx) => (
            <path
              key={idx}
              d={d}
              fill="#e4ebe3"
              stroke="#9cb0a5"
              strokeWidth={0.85}
              strokeLinejoin="round"
            />
          ))}
        </g>

        {/* Reference cities */}
        <g pointerEvents="none">
          {REFERENCE_CITIES.map((city) => {
            const pt = lngLatToPickerXY(city.lng, city.lat, WIDTH, HEIGHT);
            return (
              <g key={city.name} transform={`translate(${pt.x}, ${pt.y})`}>
                <circle r={2.2} fill="#5f7469" />
                <text
                  x={5}
                  y={3}
                  fontSize={9.5}
                  fill="#5c6962"
                  fontFamily="var(--font-body, sans-serif)"
                >
                  {city.name}
                </text>
              </g>
            );
          })}
        </g>

        {/* Selected target pin */}
        <g transform={`translate(${pin.x}, ${pin.y})`} pointerEvents="none">
          <line x1={-12} y1={0} x2={12} y2={0} stroke="#a83b2d" strokeWidth={1} opacity={0.55} />
          <line x1={0} y1={-12} x2={0} y2={12} stroke="#a83b2d" strokeWidth={1} opacity={0.55} />
          <circle r={9} fill="rgba(168, 59, 45, 0.18)" stroke="#a83b2d" strokeWidth={1.2} />
          <circle r={4} fill="#a83b2d" stroke="#fffcf5" strokeWidth={1.4} />
          {label && (
            <text
              x={11}
              y={-6}
              fontSize={12}
              fontWeight={600}
              fill="#8f2d21"
              stroke="#fffcf5"
              strokeWidth={2.5}
              paintOrder="stroke"
            >
              {label}
            </text>
          )}
        </g>
      </svg>
    </div>
  );
}
