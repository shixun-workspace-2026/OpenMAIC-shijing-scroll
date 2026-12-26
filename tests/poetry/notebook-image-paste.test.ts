// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, describe, it, expect, vi, type Mock } from 'vitest';
import { NotebookEditor } from '@/components/poetry/study-notes/notebook-editor';
import type { NotebookDocument } from '@/lib/poetry/notebook-types';
import { validateNotebookDocument } from '@/lib/poetry/notebook-document';
const mocks = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock('@/lib/poetry/notebook-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/poetry/notebook-client')>()),
  uploadNotebookImage: mocks.upload,
}));
let root: Root,
  host: HTMLDivElement,
  latest: NotebookDocument,
  onBusy: Mock<(uploading: boolean) => void>;
function paste(file: File) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { files: [file], items: [], getData: () => '' },
  });
  host.querySelector('[role="textbox"]')!.dispatchEvent(event);
}
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  mocks.upload.mockReset();
  onBusy = vi.fn<(uploading: boolean) => void>();
  latest = {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: '原有笔记' }] }],
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      createElement(NotebookEditor, {
        notebookId: '00000000-0000-4000-8000-000000000001',
        document: latest,
        pending: null,
        onInserted: () => {},
        onChange: (doc) => {
          latest = doc;
        },
        onUploadingChange: onBusy,
      }),
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
describe('pasting notebook screenshots', () => {
  it('shows upload feedback then inserts an owned image without losing existing text', async () => {
    let resolve!: (image: { id: string; alt: string }) => void;
    mocks.upload.mockReturnValue(new Promise((r) => (resolve = r)));
    await act(async () => paste(new File(['png'], 'clip.png', { type: 'image/png' })));
    expect(host.textContent).toContain('图片上传中');
    expect(onBusy).toHaveBeenLastCalledWith(true);
    await act(async () => resolve({ id: '00000000-0000-4000-8000-000000000002', alt: '截图' }));
    expect(host.querySelector('img')?.getAttribute('src')).toContain(
      '/api/poetry/notebooks/images/00000000-0000-4000-8000-000000000002',
    );
    expect(host.textContent).toContain('原有笔记');
    expect(onBusy).toHaveBeenLastCalledWith(false);
    expect(validateNotebookDocument(latest)).toEqual(latest);
    // Reopening the saved JSON needs no upload and retains the same image URL.
    await act(async () =>
      root.render(
        createElement(NotebookEditor, {
          key: 'reopen',
          document: latest,
          pending: null,
          onInserted: () => {},
          onChange: () => {},
        }),
      ),
    );
    expect(host.querySelector('img')).not.toBeNull();
    expect(mocks.upload).toHaveBeenCalledTimes(1);
  });
  it('keeps the document intact when upload fails and permits retrying', async () => {
    mocks.upload.mockRejectedValueOnce(new Error('上传失败，请重试'));
    await act(async () => paste(new File(['png'], 'clip.png', { type: 'image/png' })));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('上传失败');
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toContain('原有笔记');
    mocks.upload.mockResolvedValue({ id: '00000000-0000-4000-8000-000000000003', alt: '重试' });
    await act(async () => paste(new File(['png'], 'clip.png', { type: 'image/png' })));
    expect(host.querySelector('img')).not.toBeNull();
  });
  it('rejects large/unsupported images locally and cancels a late upload after unmount', async () => {
    await act(async () => paste(new File(['svg'], 'clip.svg', { type: 'image/svg+xml' })));
    expect(mocks.upload).not.toHaveBeenCalled();
    let resolve!: (image: { id: string; alt: string }) => void;
    mocks.upload.mockReturnValue(new Promise((r) => (resolve = r)));
    await act(async () => paste(new File(['png'], 'clip.png', { type: 'image/png' })));
    const signal = mocks.upload.mock.calls[0][2] as AbortSignal;
    await act(async () => root.render(createElement('div', null, '另一本札记')));
    expect(signal.aborted).toBe(true);
    await act(async () => resolve({ id: '00000000-0000-4000-8000-000000000004', alt: '旧图片' }));
    expect(host.querySelector('img')).toBeNull();
  });
});
