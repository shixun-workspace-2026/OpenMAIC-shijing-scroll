import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { placeAnchoredMapLabel, type ScreenBox } from '@/lib/poetry/map-label-layout';

describe('geographic map label anchors', () => {
  it('hides a colliding city instead of moving it to an unrelated location', () => {
    const placed: ScreenBox[] = [];
    expect(placeAnchoredMapLabel(400, 300, 64, 22, placed)).toEqual([400, 300]);
    expect(placeAnchoredMapLabel(410, 300, 48, 18, placed)).toBeNull();
    expect(placed).toHaveLength(1);
  });

  it('keeps the selected place visible at its actual anchor even in a dense area', () => {
    const placed: ScreenBox[] = [{ x1: 0, y1: 0, x2: 1000, y2: 1000 }];
    expect(placeAnchoredMapLabel(400, 300, 64, 22, placed, { keepVisible: true })).toEqual([
      400, 300,
    ]);
  });

  it('reserves the city text to the right of its dot rather than centering the whole label', () => {
    const placed: ScreenBox[] = [];
    expect(placeAnchoredMapLabel(400, 300, 48, 18, placed, { alignment: 'city-dot' })).toEqual([
      400, 300,
    ]);
    // A neighboring label to the left remains readable; one covering the city name yields.
    expect(placeAnchoredMapLabel(363, 300, 20, 18, placed)).toEqual([363, 300]);
    expect(placeAnchoredMapLabel(425, 300, 20, 18, placed)).toBeNull();
  });

  it.each([35, 70, 130])('tracks the projected landmark at camera distance %s', (distance) => {
    const camera = new THREE.PerspectiveCamera(40, 1.6, 0.12, 2000);
    camera.position.set(0, distance, distance * 0.3);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const ndc = new THREE.Vector3(8, 0.3, -4).project(camera);
    const x = (ndc.x * 0.5 + 0.5) * 1280;
    const y = (-ndc.y * 0.5 + 0.5) * 800;
    const placed: ScreenBox[] = [];
    expect(placeAnchoredMapLabel(x, y, 48, 18, placed)).toEqual([x, y]);
    expect(placeAnchoredMapLabel(x + 2, y, 48, 18, placed)).toBeNull();
  });
});
