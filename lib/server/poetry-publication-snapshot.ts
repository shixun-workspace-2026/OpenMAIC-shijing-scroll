import { randomBytes } from 'node:crypto';
import type { Slide } from '@openmaic/dsl';
import { DEFAULT_RENDERABLE_TYPES } from '@openmaic/storage';
import type { Queryable } from '@openmaic/storage/document/pg';
import { assetReferencePrincipalsForOwner } from '@/lib/persistence/owner-assets';
import { publicationPrincipal } from '@/lib/persistence/poetry-publications';
import type { PublicScene } from '@/lib/poetry/publication-types';
import { sanitizeSceneContent } from '@/lib/server/sanitize-scene-content';
import { AccountRequestError } from './shijing-account-route';

type RecordValue = Record<string, unknown>;
const record = (value: unknown): RecordValue =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as RecordValue) : {};
const pick = (value: RecordValue, keys: string[]) =>
  Object.fromEntries(
    keys.filter((key) => value[key] !== undefined).map((key) => [key, value[key]]),
  );
const cleanText = (value: unknown) =>
  typeof value === 'string'
    ? value
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .trim()
    : '';
const elementKeys =
  'id type left top width height rotate opacity flipH flipV content text fontSize fontName defaultFontName defaultColor outline shadow fill fixedRatio align vertical paragraphSpace lineHeight wordSpace textType gradient color start end style points broken broken2 curve cubic path viewBox keypoints data colWidths rowHeights cellMinHeight tableHeight theme clip filters borderRadius rotateX rotateY html latex preserveAspectRatio src mediaRef poster ext code language'.split(
    ' ',
  );

export function projectPublicScenes(values: unknown[]): PublicScene[] {
  return values.map((raw, index) => {
    const scene = record(raw),
      content = record(scene.content),
      canvas = record(content.canvas);
    const texts: string[] = [];
    const media: PublicScene['media'] = [];
    const elements = (Array.isArray(canvas.elements) ? canvas.elements : []).flatMap((raw) => {
      const element = record(raw);
      if (
        !['text', 'image', 'video', 'audio', 'shape', 'table', 'latex', 'line'].includes(
          String(element.type),
        )
      )
        return [];
      const projected = pick(element, elementKeys);
      if (element.type === 'text') {
        const text = cleanText(element.content);
        if (text) texts.push(text);
      }
      if (element.type === 'shape' && element.text)
        projected.text = pick(record(element.text), [
          'content',
          'align',
          'defaultFontName',
          'defaultColor',
          'lineHeight',
          'wordSpace',
          'paragraphSpace',
          'type',
        ]);
      if (element.type === 'image' || element.type === 'video' || element.type === 'audio') {
        const reference = element.type === 'video' ? element.mediaRef || element.src : element.src;
        if (typeof reference === 'string' && reference)
          media.push({ kind: element.type, ref: reference });
        if (element.type === 'video') {
          projected.src = reference;
          projected.mediaRef = reference;
          projected.autoplay = false;
        }
        if (typeof element.poster === 'string' && element.poster)
          media.push({ kind: 'image', ref: element.poster });
      }
      return [projected];
    });
    const background = pick(record(canvas.background), ['type', 'color', 'gradient', 'image']);
    const backgroundImage = record(background.image);
    if (background.type === 'image' && typeof backgroundImage.src === 'string')
      media.push({ kind: 'image', ref: backgroundImage.src });
    const slide = elements.length
      ? sanitizeSceneContent({
          ...pick(canvas, ['id', 'viewportSize', 'viewportRatio']),
          id: String(canvas.id ?? scene.id ?? index),
          viewportSize: Number(canvas.viewportSize) || 1000,
          viewportRatio: Number(canvas.viewportRatio) || 0.5625,
          elements,
          background,
        })
      : null;
    const narration: PublicScene['narration'] = [];
    for (const raw of Array.isArray(scene.actions) ? scene.actions : []) {
      const action = record(raw);
      if (action.type === 'speech') {
        const audioRef = typeof action.audioId === 'string' ? action.audioId : null;
        narration.push({ text: cleanText(action.text), audioRef });
        if (audioRef) media.push({ kind: 'audio', ref: audioRef });
      }
    }
    if (Array.isArray(content.questions))
      for (const question of content.questions) {
        const value = cleanText(record(question).question);
        if (value) texts.push(value);
      }
    return {
      id: String(scene.id ?? index),
      title: cleanText(scene.title) || `第 ${index + 1} 幕`,
      slide: slide as Slide | null,
      narration,
      texts,
      media,
    };
  });
}

/** Copy registry entries, not bytes. Lock blobs once in hash order; do not upgrade resolve's SHARE locks with put. */
export async function copyPublicationAssets(
  tx: Queryable,
  publicationId: string,
  ownerId: string,
  scenes: PublicScene[],
) {
  const references = [...new Set(scenes.flatMap((scene) => scene.media.map((item) => item.ref)))];
  const replacements = new Map<string, string>();
  const localOrExternal = (ref: string) => /^https?:\/\//i.test(ref) || /^\/poetry\//.test(ref);
  const refs = references.filter((ref) => !localOrExternal(ref));
  const source = refs.length
    ? await tx.query<{ id: string; content_hash: string; mime: string }>(
        'SELECT id,content_hash,mime FROM asset_entries WHERE id=ANY($1::text[]) AND principal=ANY($2::text[]) ORDER BY id',
        [refs, assetReferencePrincipalsForOwner(ownerId)],
      )
    : { rows: [] };
  const sources = new Map(source.rows.map((row) => [row.id, row]));
  for (const ref of refs)
    if (!sources.has(ref))
      throw new AccountRequestError(400, '作品中有尚未就绪或不属于你的媒体，请完成生成后再发布。');
  const hashes = [...new Set(source.rows.map((row) => row.content_hash))].sort();
  if (hashes.length) {
    const locked = await tx.query(
      'SELECT content_hash FROM asset_blobs WHERE content_hash=ANY($1::text[]) ORDER BY content_hash FOR SHARE',
      [hashes],
    );
    if (locked.rows.length !== hashes.length)
      throw new AccountRequestError(409, '作品媒体正在更新，请稍后再发布。');
  }
  for (const row of source.rows) {
    if (!DEFAULT_RENDERABLE_TYPES.includes(row.mime))
      throw new AccountRequestError(400, '作品包含不支持公开播放的媒体格式。');
    const newId = `ast_${randomBytes(16).toString('hex')}`;
    await tx.query(
      `INSERT INTO asset_entries(id,principal,content_hash,mime,meta,revision,created_at,expires_at)
      VALUES($1,$2,$3,$4,'{}',1,$5,now()+interval '1 day')`,
      [newId, publicationPrincipal(publicationId), row.content_hash, row.mime, Date.now()],
    );
    replacements.set(row.id, newId);
  }
  const rewrite = (value: unknown): unknown => {
    if (typeof value === 'string') return replacements.get(value) ?? value;
    if (Array.isArray(value)) return value.map(rewrite);
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, rewrite(child)]));
    return value;
  };
  return {
    scenes: rewrite(scenes) as PublicScene[],
    assetIds: [...replacements.values()],
    replacements,
  };
}
