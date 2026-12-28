import { expect, it } from 'vitest';
import { MovingMapFrameQuality } from '@/lib/poetry/map-frame-quality';

it('retains full detail when motion frames meet the budget', () => {
  const quality = new MovingMapFrameQuality(1.75);
  for (let i = 0; i < 300; i++) expect(quality.update(1 / 30, true)).toBe(1.75);
});

it('reduces sustained slow travel fill cost and restores detail after arrival', () => {
  const quality = new MovingMapFrameQuality(1.75);
  let ratio = 1.75;
  for (let i = 0; i < 100; i++) ratio = quality.update(.08, true);
  expect(ratio).toBe(1);
  for (let i = 0; i < 60; i++) ratio = quality.update(1 / 60, false);
  expect(ratio).toBe(1.75);
});

it('ignores background gaps and retains a native low-DPI display', () => {
  const quality = new MovingMapFrameQuality(.8);
  for (let i = 0; i < 50; i++) expect(quality.update(.1, true)).toBe(.8);
  expect(quality.update(20, true)).toBe(.8);
  expect(quality.update(.1, true, true)).toBe(.8);
});
