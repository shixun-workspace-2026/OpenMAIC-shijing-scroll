import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { advanceTravelerStride, travelerFootHeight, travelerFrame,
  travelerDirection, travelerAtlasFrame, TRAVELER_DIRECTIONS, TRAVELER_ATLAS,
  BOAT_ATLAS, advanceBoatStroke, boatAtlasFrame, boatSpriteAnchor, BOAT_HULL_ANCHORS, boatSpriteRotation,
} from '@/lib/poetry/traveler-motion';

describe('map traveler motion', () => {
  it('holds the oar when moored and advances a slower complete stroke with route progress', () => {
    expect(advanceBoatStroke(.4, 0, 7)).toBe(.4);
    expect(advanceBoatStroke(.4, -.1, 7)).toBe(.4);
    expect(advanceBoatStroke(.9, .125, 1)).toBeCloseTo(0);
    expect(advanceBoatStroke(0, .02, 7)).toBeCloseTo(advanceBoatStroke(advanceBoatStroke(0,.01,7),.01,7));
    TRAVELER_DIRECTIONS.forEach((direction,row) => {
      expect(boatAtlasFrame(direction, .5, false)).toMatchObject({column:0,row});
      expect(boatAtlasFrame(direction, 0, true)).toMatchObject({column:1,row});
      expect(boatAtlasFrame(direction, .9999, true)).toMatchObject({column:24,row});
    });
  });

  it('keeps the visible hull centred on the geographic berth across painted views', () => {
    const width = 66;
    const height = width * BOAT_ATLAS.height / BOAT_ATLAS.width;
    for (const direction of TRAVELER_DIRECTIONS) {
      const offset = boatSpriteAnchor(direction, width, height);
      const hull = BOAT_HULL_ANCHORS[direction];
      expect(offset.x - width / 2 + hull.x / 256 * width).toBeCloseTo(0);
      expect(offset.y - BOAT_ATLAS.waterline * height + hull.y / 192 * height).toBeCloseTo(0);
    }
  });

  it('follows small projected heading changes without flipping the whole painting', () => {
    expect(boatSpriteRotation('e', 1, 0)).toBe(0);
    expect(boatSpriteRotation('e', 1, .2)).toBeCloseTo(Math.atan2(.2, 1));
    expect(boatSpriteRotation('w', -1, -.2)).toBeCloseTo(Math.atan2(.2, 1));
    expect(Math.abs(boatSpriteRotation('n', 1, 0))).toBeCloseTo(Math.PI / 6);
    expect(boatSpriteRotation('se', 0, 0)).toBe(0);
  });

  it('ships all independent boat views, clear frame margins and a stable hull baseline', async () => {
    const file='public'+BOAT_ATLAS.src;
    const manifest=JSON.parse(readFileSync(file.replace('.webp','.json'),'utf8'));
    const meta=await sharp(file).metadata();
    expect([meta.width,meta.height,meta.hasAlpha]).toEqual([BOAT_ATLAS.columns*BOAT_ATLAS.width,BOAT_ATLAS.rows*BOAT_ATLAS.height,true]);
    expect(manifest.directions).toEqual([...TRAVELER_DIRECTIONS]);
    expect(manifest.waterline).toBe(140);
    for(let row=0;row<8;row++){
      const {data,info}=await sharp(file).extract({left:0,top:row*192,width:256,height:192}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
      let opaque=0;
      for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++){
        const alpha=data[(y*info.width+x)*4+3];
        if(alpha>128)opaque++;
        if(x===0||y===0||x===info.width-1||y===info.height-1)expect(alpha).toBe(0);
      }
      expect(opaque).toBeGreaterThan(1000);
    }
  });
  it('holds the gait at rest and slows footfalls with eased route progress', () => {
    expect(advanceTravelerStride(.3, 0, 7)).toBe(.3);
    expect(advanceTravelerStride(0, .01, 7)).toBeCloseTo(advanceTravelerStride(0, .005, 7) * 2);
    const oneUpdate = advanceTravelerStride(0, .05, 7);
    const twoUpdates = advanceTravelerStride(advanceTravelerStride(0, .025, 7), .025, 7);
    expect(oneUpdate).toBeCloseTo(twoUpdates);
  });
  it('loops through each frame and never walks backwards on replay reset', () => {
    expect(Array.from({ length: 8 }, (_, i) => travelerFrame(i / 8, 8))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(advanceTravelerStride(.8, -.5, 7)).toBe(.8);
    expect(advanceTravelerStride(.9, .062, 1)).toBeCloseTo(0);
  });
  it('seats walkers on actual terrain while preserving the boat waterline', () => {
    expect(travelerFootHeight(2.14, 2, false)).toBeCloseTo(2.012);
    expect(travelerFootHeight(2.14, 2.3, false)).toBeCloseTo(2.312);
    expect(travelerFootHeight(2.058, 2.3, true)).toBe(2.058);
  });

  it('shows front, back and side paintings for the physical heading relative to camera yaw', () => {
    for (const [i, direction] of TRAVELER_DIRECTIONS.entries()) {
      const angle = i * Math.PI / 4;
      expect(travelerDirection(Math.sin(angle), Math.cos(angle), 0, 1, direction)).toBe(direction);
    }
    expect(travelerDirection(0, 1, 0, 1, 'n')).toBe('s');
    expect(travelerDirection(0, 1, 0, -1, 's')).toBe('n');
    expect(travelerDirection(1, 0, 0, 1, 's')).toBe('e');
    expect(travelerDirection(1, 0, 0, -1, 's')).toBe('w');
    expect(travelerDirection(1, 0, 5, 0, 's')).toBe('s');
  });

  it('keeps direction stable near boundaries and with a degenerate route or camera', () => {
    const at = (degrees: number, previous: 's' | 'se') => {
      const angle = degrees * Math.PI / 180;
      return travelerDirection(Math.sin(angle), Math.cos(angle), 0, 1, previous);
    };
    expect(at(24, 's')).toBe('s');
    expect(at(31, 's')).toBe('se');
    expect(at(21, 'se')).toBe('se');
    expect(at(14, 'se')).toBe('s');
    expect(travelerDirection(0, 0, 0, 1, 'nw')).toBe('nw');
    expect(travelerDirection(1, 0, 0, 0, 'e')).toBe('e');
  });

  it('uses a real idle column and confines walk frames to the chosen direction row', () => {
    TRAVELER_DIRECTIONS.forEach((direction, row) => {
      expect(travelerAtlasFrame(direction, .75, false)).toMatchObject({column: 0, row});
      expect(travelerAtlasFrame(direction, 0, true)).toMatchObject({column: 1, row});
      expect(travelerAtlasFrame(direction, .99999, true)).toMatchObject({column: 16, row});
      expect(travelerAtlasFrame(direction, .5, true).y).toBe(-row * 100 / TRAVELER_ATLAS.rows);
    });
  });

  it('ships a transparent atlas whose real image dimensions match every selected frame', async () => {
    const file = 'public' + TRAVELER_ATLAS.src;
    const manifest = JSON.parse(readFileSync(file.replace('.webp', '.json'), 'utf8'));
    const meta = await sharp(file).metadata();
    expect(meta.width).toBe(TRAVELER_ATLAS.width * TRAVELER_ATLAS.columns);
    expect(meta.height).toBe(TRAVELER_ATLAS.height * TRAVELER_ATLAS.rows);
    expect(meta.hasAlpha).toBe(true);
    expect(manifest.directions).toEqual([...TRAVELER_DIRECTIONS]);
    for (let row = 0; row < TRAVELER_DIRECTIONS.length; row++) {
      const { data, info } = await sharp(file).extract({
        left: 0, top: row * TRAVELER_ATLAS.height,
        width: TRAVELER_ATLAS.width, height: TRAVELER_ATLAS.height,
      }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let opaque = 0;
      for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
        const alpha = data[(y * info.width + x) * 4 + 3];
        if (alpha > 128) opaque++;
        if (y === 0 || y === info.height - 1 || x === 0 || x === info.width - 1) expect(alpha).toBe(0);
      }
      expect(opaque).toBeGreaterThan(1500);
    }
  });
});
