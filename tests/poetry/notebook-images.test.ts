import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: null as unknown as PGlite }));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({
    pool: state.db,
    withTransaction: (fn: (tx: unknown) => Promise<unknown>) => state.db.transaction(fn),
  }),
}));
import { registerShijingUser } from '@/lib/server/shijing-auth';
import { uploadNotebookImage, readNotebookImage } from '@/lib/server/notebook-images';
import { handleNotebooks } from '@/lib/server/poetry-notebooks';
import { notebookMarkdown, validateNotebookDocument } from '@/lib/poetry/notebook-document';
let alice: string, bob: string, png: Buffer;
const id = randomUUID();
const notes = (method: string, body: unknown, cookie = alice) =>
  handleNotebooks(
    new Request('http://localhost/api/poetry/notebooks', {
      method,
      headers: { cookie, origin: 'http://localhost', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
const read = (imageId: string, cookie = alice) =>
  readNotebookImage(
    new Request(`http://localhost/api/poetry/notebooks/images/${imageId}`, { headers: { cookie } }),
    imageId,
  );
const upload = (
  bookId = id,
  cookie = alice,
  bytes: Uint8Array = png,
  type = 'image/png',
  origin = 'http://localhost',
) => {
  const body = new FormData();
  body.append('notebookId', bookId);
  body.append('file', new File([new Uint8Array(bytes)], 'screenshot.png', { type }));
  return uploadNotebookImage(
    new Request('http://localhost/api/poetry/notebooks/images', {
      method: 'POST',
      headers: { cookie, origin },
      body,
    }),
  );
};
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://notebook-images-test');
  state.db = new PGlite();
  const a = await registerShijingUser({ username: 'image-alice', password: 'secret123' });
  const b = await registerShijingUser({ username: 'image-bob', password: 'secret123' });
  alice = a.setCookie.split(';')[0];
  bob = b.setCookie.split(';')[0];
  png = await sharp({ create: { width: 12, height: 8, channels: 3, background: '#b24a36' } })
    .png()
    .toBuffer();
});
afterAll(async () => {
  await state.db.close();
  vi.unstubAllEnvs();
});
describe('private notebook images', () => {
  it('uploads into an unsaved notebook, saves references and reopens the same image', async () => {
    const response = await upload();
    expect(response.status).toBe(200);
    const { image } = await response.json();
    expect(image).toMatchObject({ width: 12, height: 8, alt: '札记图片' });
    const document = validateNotebookDocument({
      type: 'doc',
      content: [
        { type: 'image', attrs: { id: image.id, alt: '课堂截图' } },
        { type: 'paragraph', content: [{ type: 'text', text: '截图之后的感悟' }] },
      ],
    });
    expect((await notes('POST', { id, title: '图文札记', document })).status).toBe(200);
    const opened = await handleNotebooks(
      new Request(`http://localhost/api/poetry/notebooks?id=${id}`, { headers: { cookie: alice } }),
    ).then((r) => r.json());
    expect(opened.notebook.document).toEqual(document);
    const served = await read(image.id);
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/webp');
    expect(served.headers.get('cache-control')).toBe('no-store');
    expect((await sharp(Buffer.from(await served.arrayBuffer())).metadata()).width).toBe(12);
    expect(notebookMarkdown(document)).toContain(`/api/poetry/notebooks/images/${image.id}`);
  });
  it('rejects another account reading or attaching an image, and rejects copying across notebooks', async () => {
    const { image } = await (await upload()).json();
    expect((await read(image.id, bob)).status).toBe(404);
    const doc = { type: 'doc', content: [{ type: 'image', attrs: { id: image.id } }] };
    expect((await notes('POST', { id, title: '窃取图片', document: doc }, bob)).status).toBe(400);
    expect(
      (await notes('POST', { id: randomUUID(), title: '错误札记', document: doc })).status,
    ).toBe(400);
    expect((await read(image.id, '')).status).toBe(401);
  });
  it('rejects unauthenticated/cross-origin uploads, fake raster images, SVG and oversized files', async () => {
    expect((await upload(id, '')).status).toBe(401);
    expect((await upload(id, alice, png, 'image/png', 'http://other.test')).status).toBe(403);
    expect((await upload(id, alice, Buffer.from('not an image'))).status).toBe(400);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    expect((await upload(id, alice, svg, 'image/svg+xml')).status).toBe(415);
    expect((await upload(id, alice, svg, 'image/png')).status).toBe(400);
    expect((await upload(id, alice, new Uint8Array(5 * 1024 * 1024 + 1))).status).toBe(413);
  });
  it('rejects untrusted URLs in image nodes and hides images belonging to a deleted notebook', async () => {
    expect(() =>
      validateNotebookDocument({
        type: 'doc',
        content: [
          { type: 'image', attrs: { id: randomUUID(), src: 'https://elsewhere.test/image' } },
        ],
      }),
    ).toThrow();
    expect(() =>
      validateNotebookDocument({
        type: 'doc',
        content: [{ type: 'image', attrs: { id: '../../private' } }],
      }),
    ).toThrow();
    const { image } = await (await upload()).json();
    expect((await notes('DELETE', { id, expectedRevision: 1 })).status).toBe(200);
    expect((await read(image.id)).status).toBe(404);
    expect((await upload()).status).toBe(404);
  });
});
