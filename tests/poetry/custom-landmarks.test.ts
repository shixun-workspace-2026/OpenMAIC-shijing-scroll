import { describe, expect, it } from 'vitest';
import {
  lngLatToPickerXY,
  parseAncientNamesText,
  pickerXYToLngLat,
  suggestLandmarkPosition,
  type CustomLandmarkRecord,
} from '@/lib/poetry/custom-landmarks';
import { resolveArchetypeLandmarkForPlace } from '@/lib/poetry/landmark-archetypes';
import { mapLandmarkForPlace } from '@/lib/poetry/map-landmarks';
import { searchMapPlaces } from '@/lib/poetry/place-search';
import { provinceLandmarks } from '@/lib/poetry/province-exploration';
import {
  createCustomLandmark,
  deleteCustomLandmark,
  listCustomLandmarks,
  updateCustomLandmark,
} from '@/lib/server/custom-landmarks';

function createInMemoryLandmarkDb() {
  const rows = new Map<string, Record<string, unknown>>();

  const query = async <T = Record<string, unknown>>(
    sql: string,
    values: unknown[] = [],
  ): Promise<{ rows: T[] }> => {
    const clean = sql.replace(/\s+/g, ' ').trim();
    if (clean.startsWith('CREATE TABLE') || clean.startsWith('CREATE INDEX')) {
      return { rows: [] };
    }
    if (clean.startsWith('SELECT id FROM poetry_custom_landmarks WHERE name = $1 AND id <> $2')) {
      const [name, excludeId] = values as [string, string];
      const hit = [...rows.values()].find((r) => r.name === name && r.id !== excludeId);
      return { rows: (hit ? [{ id: hit.id }] : []) as T[] };
    }
    if (clean.startsWith('SELECT id FROM poetry_custom_landmarks WHERE name = $1')) {
      const [name] = values as [string];
      const hit = [...rows.values()].find((r) => r.name === name);
      return { rows: (hit ? [{ id: hit.id }] : []) as T[] };
    }
    if (clean.startsWith('SELECT id, name, ancient_names')) {
      return { rows: [...rows.values()] as T[] };
    }
    if (clean.startsWith('INSERT INTO poetry_custom_landmarks')) {
      const [
        id,
        name,
        ancientNamesJson,
        modernName,
        province,
        region,
        lng,
        lat,
        category,
        archetype,
        landform,
        climate,
        sceneryTheme,
        photoSubject,
      ] = values as [
        string,
        string,
        string,
        string,
        string,
        string,
        number,
        number,
        string,
        string,
        string,
        string,
        string,
        string,
      ];
      const record = {
        id,
        name,
        ancient_names: JSON.parse(ancientNamesJson),
        modern_name: modernName,
        province,
        region,
        lng,
        lat,
        category,
        archetype,
        landform,
        climate,
        scenery_theme: sceneryTheme,
        photo_subject: photoSubject,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      rows.set(id, record);
      return { rows: [record] as T[] };
    }
    if (clean.startsWith('UPDATE poetry_custom_landmarks')) {
      const [
        id,
        name,
        ancientNamesJson,
        modernName,
        province,
        region,
        lng,
        lat,
        category,
        archetype,
        landform,
        climate,
        sceneryTheme,
        photoSubject,
      ] = values as [
        string,
        string,
        string,
        string,
        string,
        string,
        number,
        number,
        string,
        string,
        string,
        string,
        string,
        string,
      ];
      const existing = rows.get(id);
      if (!existing) return { rows: [] };
      const updated = {
        ...existing,
        name,
        ancient_names: JSON.parse(ancientNamesJson),
        modern_name: modernName,
        province,
        region,
        lng,
        lat,
        category,
        archetype,
        landform,
        climate,
        scenery_theme: sceneryTheme,
        photo_subject: photoSubject,
        updated_at: new Date().toISOString(),
      };
      rows.set(id, updated);
      return { rows: [updated] as T[] };
    }
    if (clean.startsWith('DELETE FROM poetry_custom_landmarks')) {
      const id = values[0] as string;
      const had = rows.delete(id);
      return { rows: (had ? [{ id }] : []) as T[] };
    }
    throw new Error(`Unexpected SQL: ${clean}`);
  };

  return { query, rows };
}

describe('custom map landmarks', () => {
  it('auto-matches coordinates from modern city names and round-trips picker coordinates cleanly', () => {
    const suzhou = suggestLandmarkPosition({
      name: '桃花庵',
      modernName: '江苏省苏州市桃花坞',
      province: '江苏省',
    });
    expect(suzhou).not.toBeNull();
    expect(suzhou?.province).toBe('江苏省');
    expect(suzhou?.lng).toBeGreaterThan(119.5);
    expect(suzhou?.lng).toBeLessThan(121.5);
    expect(suzhou?.lat).toBeGreaterThan(30.5);
    expect(suzhou?.lat).toBeLessThan(32.5);

    const xy = lngLatToPickerXY(120.6195, 31.299, 640, 380);
    const back = pickerXYToLngLat(xy.x, xy.y, 640, 380);
    expect(back.lng).toBeCloseTo(120.6195, 2);
    expect(back.lat).toBeCloseTo(31.299, 2);

    expect(parseAncientNamesText('桃花坞，平城、古姑苏')).toEqual(['桃花坞', '平城', '古姑苏']);
  });

  it('honors explicit preferredArchetype overrides including none and auto', () => {
    const temple = resolveArchetypeLandmarkForPlace({
      id: 'custom-landmark-1',
      name: '桃花庵',
      category: 'landmark',
      lng: 120.62,
      lat: 31.32,
      preferredArchetype: 'temple-bell',
    });
    expect(temple?.archetype).toBe('temple-bell');

    const mapDesc = mapLandmarkForPlace({
      id: 'custom-landmark-2',
      name: '云梦泽秘境',
      category: 'water',
      lng: 113.5,
      lat: 30.8,
      preferredArchetype: 'lake-pond',
    });
    expect(mapDesc?.archetype).toBe('lake-pond');

    const suppressed = resolveArchetypeLandmarkForPlace({
      id: 'custom-landmark-3',
      name: '清风台',
      category: 'landmark',
      lng: 118.8,
      lat: 32.0,
      preferredArchetype: 'none',
    });
    expect(suppressed).toBeNull();
  });

  it('integrates custom landmarks into place search and province explorer lookup', () => {
    const custom: CustomLandmarkRecord = {
      id: 'custom-landmark-taohuaan',
      name: '桃花庵',
      ancientNames: ['桃花庵', '桃花坞'],
      modernName: '江苏省苏州市姑苏区桃花坞',
      province: '江苏省',
      region: '江南水乡',
      lng: 120.6195,
      lat: 31.318,
      category: 'landmark',
      archetype: 'temple-bell',
      preferredArchetype: 'temple-bell',
      landform: '江南古城水巷',
      climate: '温润多雨',
      sceneryTheme: 'jiangnan',
      scenicQuery: '桃花庵',
      photoSubject: '苏州桃花坞古建筑庭院',
      isCustom: true,
    };

    const byName = searchMapPlaces('桃花庵', 8, [custom]);
    expect(byName[0]?.kind).toBe('landmark');
    expect(byName[0]?.title).toBe('桃花庵');

    const byAlias = searchMapPlaces('桃花坞', 8, [custom]);
    expect(byAlias[0]?.kind).toBe('landmark');
    expect(byAlias[0]?.title).toBe('桃花庵');

    const jiangsu = provinceLandmarks('江苏省', [custom]);
    expect(jiangsu.some((item) => item.id === custom.id)).toBe(true);
  });

  it('creates, updates, validates bounds, prevents duplicates, and deletes custom landmarks', async () => {
    const db = createInMemoryLandmarkDb();

    await expect(
      createCustomLandmark(db, {
        name: '越界测试',
        modernName: '测试',
        lng: 10,
        lat: 10,
        category: 'landmark',
      }),
    ).rejects.toThrow(/中国疆域/);

    const created = await createCustomLandmark(db, {
      name: '桃花庵',
      ancientNames: ['桃花坞'],
      modernName: '江苏省苏州市桃花坞',
      province: '江苏省',
      region: '江南水乡',
      lng: 120.6195,
      lat: 31.318,
      category: 'landmark',
      archetype: 'temple-bell',
      photoSubject: '苏州桃花坞庭院实景',
    });
    expect(created.id).toMatch(/^custom-landmark-/);
    expect(created.preferredArchetype).toBe('temple-bell');
    expect(created.ancientNames).toEqual(['桃花庵', '桃花坞']);

    await expect(
      createCustomLandmark(db, {
        name: '桃花庵',
        modernName: '江苏省苏州市',
        lng: 120.62,
        lat: 31.32,
        category: 'landmark',
      }),
    ).rejects.toThrow(/已存在/);

    const updated = await updateCustomLandmark(db, created.id, {
      name: '桃花庵',
      ancientNames: ['桃花坞'],
      modernName: '江苏省苏州市姑苏区',
      province: '江苏省',
      lng: 120.612,
      lat: 31.321,
      category: 'landmark',
      archetype: 'pavilion-tower',
    });
    expect(updated?.archetype).toBe('pavilion-tower');
    expect(updated?.lng).toBe(120.612);

    const listed = await listCustomLandmarks(db, { bypassCache: true });
    expect(listed).toHaveLength(1);

    expect(await deleteCustomLandmark(db, created.id)).toBe(true);
    expect(await listCustomLandmarks(db, { bypassCache: true })).toHaveLength(0);
  });
});
