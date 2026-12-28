import crypto from 'node:crypto';
import type { Queryable } from '@/lib/server/shijing-auth';
import {
  defaultThemeForCategory,
  type CustomLandmarkArchetype,
  type CustomLandmarkInput,
  type CustomLandmarkRecord,
} from '@/lib/poetry/custom-landmarks';
import type { GeoCategory, SceneryTheme } from '@/lib/poetry/geo-gazetteer';
import { canonicalProvinceName } from '@/lib/poetry/province-exploration';

type CustomLandmarkRow = {
  id: string;
  name: string;
  ancient_names: string[] | string | null;
  modern_name: string;
  province: string;
  region: string;
  lng: number;
  lat: number;
  category: string;
  archetype: string;
  landform: string;
  climate: string;
  scenery_theme: string;
  photo_subject: string;
  created_at?: Date | string;
  updated_at?: Date | string;
};

const VALID_CATEGORIES = new Set<GeoCategory>(['city', 'landmark', 'mountain', 'water', 'frontier']);
const VALID_THEMES = new Set<SceneryTheme>([
  'jiangnan',
  'gorge',
  'capital',
  'frontier',
  'lake',
  'mountain',
]);
const VALID_ARCHETYPES = new Set<CustomLandmarkArchetype>([
  'auto',
  'none',
  'pavilion-tower',
  'temple-bell',
  'ferry-pier',
  'city-gate',
  'frontier-pass',
  'mountain-peak',
  'lake-pond',
  'stone-bridge',
]);

let schemaReady = false;
let cache: { expires: number; items: CustomLandmarkRecord[] } | undefined;

export function invalidateCustomLandmarksCache(): void {
  cache = undefined;
}

export async function ensureCustomLandmarksSchema(db: Queryable): Promise<void> {
  if (schemaReady) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS poetry_custom_landmarks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      ancient_names JSONB NOT NULL DEFAULT '[]'::jsonb,
      modern_name TEXT NOT NULL,
      province TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT '',
      lng DOUBLE PRECISION NOT NULL,
      lat DOUBLE PRECISION NOT NULL,
      category TEXT NOT NULL DEFAULT 'landmark',
      archetype TEXT NOT NULL DEFAULT 'auto',
      landform TEXT NOT NULL DEFAULT '',
      climate TEXT NOT NULL DEFAULT '',
      scenery_theme TEXT NOT NULL DEFAULT 'jiangnan',
      photo_subject TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await db.query(
    `CREATE INDEX IF NOT EXISTS poetry_custom_landmarks_name_idx ON poetry_custom_landmarks (name)`,
  );
  schemaReady = true;
}

function mapRow(row: CustomLandmarkRow): CustomLandmarkRecord {
  const rawAliases = Array.isArray(row.ancient_names)
    ? row.ancient_names
    : typeof row.ancient_names === 'string'
      ? (JSON.parse(row.ancient_names) as string[])
      : [];
  const ancientNames = Array.from(
    new Set([row.name, ...rawAliases.map((s) => String(s).trim()).filter(Boolean)]),
  );
  const category: GeoCategory = VALID_CATEGORIES.has(row.category as GeoCategory)
    ? (row.category as GeoCategory)
    : 'landmark';
  const sceneryTheme: SceneryTheme = VALID_THEMES.has(row.scenery_theme as SceneryTheme)
    ? (row.scenery_theme as SceneryTheme)
    : defaultThemeForCategory(category);
  const archetype: CustomLandmarkArchetype = VALID_ARCHETYPES.has(
    row.archetype as CustomLandmarkArchetype,
  )
    ? (row.archetype as CustomLandmarkArchetype)
    : 'auto';

  return {
    id: row.id,
    name: row.name,
    ancientNames,
    modernName: row.modern_name,
    province: canonicalProvinceName(row.province) ?? row.province,
    region: row.region || row.province || '中国名胜',
    lng: Number(row.lng),
    lat: Number(row.lat),
    category,
    archetype,
    preferredArchetype: archetype,
    landform: row.landform || '',
    climate: row.climate || '',
    sceneryTheme,
    scenicQuery: row.name,
    photoSubject: row.photo_subject || '',
    isCustom: true,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : undefined,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
  };
}

function normalizeInput(input: CustomLandmarkInput) {
  const name = input.name.trim();
  const modernName = input.modernName.trim() || name;
  const province =
    canonicalProvinceName(input.province ?? '') ??
    canonicalProvinceName(modernName) ??
    (input.province ?? '').trim();
  const region = (input.region ?? '').trim() || province || '中国名胜';
  const category: GeoCategory = VALID_CATEGORIES.has(input.category) ? input.category : 'landmark';
  const archetype: CustomLandmarkArchetype =
    input.archetype && VALID_ARCHETYPES.has(input.archetype) ? input.archetype : 'auto';
  const sceneryTheme: SceneryTheme =
    input.sceneryTheme && VALID_THEMES.has(input.sceneryTheme)
      ? input.sceneryTheme
      : defaultThemeForCategory(category);
  const ancientNames = Array.from(
    new Set([name, ...(input.ancientNames ?? []).map((s) => s.trim()).filter(Boolean)]),
  );
  const lng = Number(Number(input.lng).toFixed(4));
  const lat = Number(Number(input.lat).toFixed(4));
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng < 72 || lng > 136 || lat < 16 || lat > 55) {
    throw new Error('经纬度超出中国疆域范围（经度 72–136，纬度 16–55）。');
  }
  return {
    name,
    ancientNames,
    modernName,
    province,
    region,
    lng,
    lat,
    category,
    archetype,
    landform: (input.landform ?? '').trim(),
    climate: (input.climate ?? '').trim(),
    sceneryTheme,
    photoSubject: (input.photoSubject ?? '').trim(),
  };
}

export async function listCustomLandmarks(
  db: Queryable,
  options: { readonly bypassCache?: boolean } = {},
): Promise<CustomLandmarkRecord[]> {
  if (!options.bypassCache && cache && cache.expires > Date.now()) {
    return cache.items;
  }
  await ensureCustomLandmarksSchema(db);
  const res = await db.query<CustomLandmarkRow>(
    `SELECT id, name, ancient_names, modern_name, province, region,
            lng, lat, category, archetype, landform, climate,
            scenery_theme, photo_subject, created_at, updated_at
     FROM poetry_custom_landmarks
     ORDER BY created_at DESC, name ASC`,
  );
  const items = res.rows.map(mapRow);
  cache = { expires: Date.now() + 30_000, items };
  return items;
}

export async function findCustomLandmarkByName(
  db: Queryable,
  name: string,
): Promise<CustomLandmarkRecord | null> {
  const clean = name.trim();
  if (!clean) return null;
  const items = await listCustomLandmarks(db);
  return items.find((item) => item.name === clean) ?? null;
}

export async function createCustomLandmark(
  db: Queryable,
  input: CustomLandmarkInput,
): Promise<CustomLandmarkRecord> {
  await ensureCustomLandmarksSchema(db);
  const fields = normalizeInput(input);
  if (!fields.name) throw new Error('请填写地点名称。');

  const dup = await db.query<{ id: string }>(
    'SELECT id FROM poetry_custom_landmarks WHERE name = $1 LIMIT 1',
    [fields.name],
  );
  if (dup.rows[0]) {
    throw new Error(`自定义地点「${fields.name}」已存在，请直接编辑原地点。`);
  }

  const id = `custom-landmark-${crypto.randomBytes(8).toString('hex')}`;
  const res = await db.query<CustomLandmarkRow>(
    `INSERT INTO poetry_custom_landmarks (
       id, name, ancient_names, modern_name, province, region,
       lng, lat, category, archetype, landform, climate,
       scenery_theme, photo_subject
     ) VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING id, name, ancient_names, modern_name, province, region,
               lng, lat, category, archetype, landform, climate,
               scenery_theme, photo_subject, created_at, updated_at`,
    [
      id,
      fields.name,
      JSON.stringify(fields.ancientNames),
      fields.modernName,
      fields.province,
      fields.region,
      fields.lng,
      fields.lat,
      fields.category,
      fields.archetype,
      fields.landform,
      fields.climate,
      fields.sceneryTheme,
      fields.photoSubject,
    ],
  );
  invalidateCustomLandmarksCache();
  return mapRow(res.rows[0]);
}

export async function updateCustomLandmark(
  db: Queryable,
  id: string,
  input: CustomLandmarkInput,
): Promise<CustomLandmarkRecord | null> {
  await ensureCustomLandmarksSchema(db);
  const fields = normalizeInput(input);
  if (!fields.name) throw new Error('请填写地点名称。');

  const dup = await db.query<{ id: string }>(
    'SELECT id FROM poetry_custom_landmarks WHERE name = $1 AND id <> $2 LIMIT 1',
    [fields.name, id],
  );
  if (dup.rows[0]) {
    throw new Error(`已有同名自定义地点「${fields.name}」。`);
  }

  const res = await db.query<CustomLandmarkRow>(
    `UPDATE poetry_custom_landmarks
     SET name = $2,
         ancient_names = $3::jsonb,
         modern_name = $4,
         province = $5,
         region = $6,
         lng = $7,
         lat = $8,
         category = $9,
         archetype = $10,
         landform = $11,
         climate = $12,
         scenery_theme = $13,
         photo_subject = $14,
         updated_at = now()
     WHERE id = $1
     RETURNING id, name, ancient_names, modern_name, province, region,
               lng, lat, category, archetype, landform, climate,
               scenery_theme, photo_subject, created_at, updated_at`,
    [
      id,
      fields.name,
      JSON.stringify(fields.ancientNames),
      fields.modernName,
      fields.province,
      fields.region,
      fields.lng,
      fields.lat,
      fields.category,
      fields.archetype,
      fields.landform,
      fields.climate,
      fields.sceneryTheme,
      fields.photoSubject,
    ],
  );
  invalidateCustomLandmarksCache();
  return res.rows[0] ? mapRow(res.rows[0]) : null;
}

export async function deleteCustomLandmark(db: Queryable, id: string): Promise<boolean> {
  await ensureCustomLandmarksSchema(db);
  const res = await db.query<{ id: string }>(
    'DELETE FROM poetry_custom_landmarks WHERE id = $1 RETURNING id',
    [id],
  );
  if (res.rows[0]) {
    invalidateCustomLandmarksCache();
    return true;
  }
  return false;
}
