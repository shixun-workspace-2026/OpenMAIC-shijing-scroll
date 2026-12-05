// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from '@/lib/hooks/use-theme';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(() => {
  if (root) act(() => root!.unmount());
  document.body.replaceChildren();
  document.documentElement.classList.remove('dark');
  localStorage.clear();
  vi.unstubAllGlobals();
});

it.each(['dark', 'system'])(
  'renders light and resets the old %s preference even on a dark system',
  (preference) => {
    localStorage.setItem('theme', preference);
    document.documentElement.classList.add('dark');
    const matchMedia = vi.fn(() => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal('matchMedia', matchMedia);
    function Probe() {
      const { theme, resolvedTheme } = useTheme();
      return createElement('output', null, `${theme}:${resolvedTheme}`);
    }
    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() => root!.render(createElement(ThemeProvider, null, createElement(Probe))));
    expect(container.textContent).toBe('light:light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(localStorage.getItem('theme')).toBeNull();
    expect(matchMedia).not.toHaveBeenCalled();
  },
);

it('still renders light when browser storage is unavailable', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  const container = document.createElement('div');
  root = createRoot(container);
  expect(() => act(() => root!.render(createElement(ThemeProvider, null, '书斋')))).not.toThrow();
  expect(container.textContent).toBe('书斋');
  expect(document.documentElement.classList.contains('dark')).toBe(false);
  vi.restoreAllMocks();
});
