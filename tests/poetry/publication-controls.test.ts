// @vitest-environment jsdom
import { act, createElement, StrictMode } from 'react';
import { jsx } from 'react/jsx-runtime';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: unknown; href: string }) =>
    createElement('a', { href }, children as string),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
import {
  PublicationControls,
  PublicationControlsProvider,
} from '@/components/poetry/publication-controls';
import { useShijingAuth } from '@/lib/store/shijing-auth';

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});
it('loads the current work publish dialog after React StrictMode remounts effects', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function () {
      this.setAttribute('open', '');
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function () {
      this.removeAttribute('open');
    },
  });
  useShijingAuth.setState({ ownerId: 'user:poet', authVersion: 1 });
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (input: string) =>
        new Response(
          JSON.stringify(
            input.endsWith('/publications')
              ? { items: [] }
              : {
                  publication: null,
                  name: '春晓',
                  description: '诗意',
                  generationComplete: true,
                  images: [],
                },
          ),
        ),
    ),
  );
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      createElement(
        StrictMode,
        null,
        jsx(PublicationControlsProvider, {
          active: true,
          children: createElement(PublicationControls, { stageId: 'spring' }),
        }),
      ),
    ),
  );
  const button = [...host.querySelectorAll('button')].find((button) =>
    button.textContent?.includes('发布到广场'),
  )!;
  expect(button.disabled).toBe(false);
  await act(async () => button.click());
  expect(document.querySelector('dialog')?.textContent).toContain('作品标题');
  expect((document.querySelector('dialog input') as HTMLInputElement)?.value).toBe('春晓');
  await act(async () => root.unmount());
});
