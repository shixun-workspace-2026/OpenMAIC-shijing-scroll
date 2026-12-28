import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { projectChina } from '@/components/poetry/china-scroll-map';
import { decodeTerrain } from '@/lib/poetry/terrain-height';
import { findPoetItinerary, itineraryToGeographyAnalysis } from '@/lib/poetry/poet-itineraries';
import { buildTerrainAwareRoute } from '@/lib/poetry/terrain-route';
import { buildTravelerSteering, sampleTravelerSteering, travelerBendSpeed, travelerWaterPace, travelerFrameDelta, turnTravelerHeading } from '@/lib/poetry/traveler-steering';
import type { WaterGeometryData } from '@/lib/poetry/water-geometry';

const world = (lng: number, lat: number) => {
  const [x, z] = projectChina(lng, lat);
  return [(x - 500) * .085, (z - 380) * .085] as const;
};

it('keeps Li Bai Jianghan travel continuous on its real river corridor', () => {
  const analysis = itineraryToGeographyAnalysis(findPoetItinerary('李白')!);
  const from = analysis.places[0], to = analysis.places[1];
  const [ax, az] = world(from.lng!, from.lat!), [bx, bz] = world(to.lng!, to.lat!);
  const water = JSON.parse(readFileSync('public/poetry/geo/china-water.json', 'utf8')) as WaterGeometryData;
  const dem = decodeTerrain(Uint8Array.from(readFileSync('public/poetry/geo/terrain/heights.bin')).buffer);
  const route = buildTerrainAwareRoute({ wx: ax, wz: az }, { wx: bx, wz: bz }, 'boat', dem, water, world);
  const steering = buildTravelerSteering(route.curve, true);
  let modeChanges = 0, waterChanges = 0;
  const modes = Array.from(route.elevation.grades, grade => grade < -35 || (route.elevation.netDeltaM < -120 && grade <= 15) ? 1.44 : grade > 35 || (route.elevation.netDeltaM > 120 && grade >= -15) ? .72 : 1);
  for (let i = 1; i < modes.length; i++) {
    if (modes[i] !== modes[i - 1]) modeChanges++;
    if (route.elevation.onWater[i] !== route.elevation.onWater[i - 1]) waterChanges++;
  }
  expect(route.snappedToRiver).toBe(true);
  expect(waterChanges).toBe(0);
  // The real DEM reproduces the old stop/start trigger; it must no longer drive local currents.
  expect(modeChanges).toBeGreaterThan(10);
  const cruising = modes.map(() => travelerWaterPace(route.elevation.netDeltaM));
  expect(new Set(cruising.map(p => p.animation)).size).toBe(1);
  expect(new Set(cruising.map(p => p.speed)).size).toBe(1);
  const bendMin = Math.min(...Array.from({ length: 1000 }, (_, i) => travelerBendSpeed(sampleTravelerSteering(steering, i / 999).bend, true)));
  expect(bendMin).toBeGreaterThanOrEqual(.8);
});

it('keeps boat progress and turning consistent at 60, 30 and 15 FPS', () => {
  const simulate = (fps: number) => {
    let time = 0, heading = 0;
    for (let i = 1; i <= fps * 2; i++) {
      const dt = travelerFrameDelta(i / fps, (i - 1) / fps);
      time += dt;
      heading = turnTravelerHeading(heading, .25, dt, true);
    }
    return { time, heading };
  };
  for (const fps of [60, 30, 15]) {
    expect(simulate(fps).time).toBeCloseTo(2);
    expect(simulate(fps).heading).toBeCloseTo(.25);
  }
  // A long visible frame still advances; a resumed tab is capped rather than teleporting.
  expect(travelerFrameDelta(100, 1)).toBe(.25);
  expect(travelerFrameDelta(1.1, 1, true)).toBe(0);
  expect(travelerFrameDelta(2, null)).toBe(0);
  expect(travelerFrameDelta(.5, 1)).toBe(0);
});
