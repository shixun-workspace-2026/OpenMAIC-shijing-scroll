import { describe, expect, it } from 'vitest';
import { DEFAULT_BRAND } from '@/lib/brand/brand-config';

describe('DEFAULT_BRAND (single-brand build)', () => {
  it('uses the Shijing product identity for full chrome', () => {
    expect(DEFAULT_BRAND.productName).toBe('诗境');
    expect(DEFAULT_BRAND.shortName).toBe('诗境');
    expect(DEFAULT_BRAND.markSrc).toBe('/shijing-mark.svg');
    expect(DEFAULT_BRAND.themeColor).toBe('#8c3b2b');
  });

  it('marks its horizontal logo as already containing the wordmark', () => {
    expect(DEFAULT_BRAND.logoHasWordmark).toBe(true);
    expect(DEFAULT_BRAND.logoSrc).toBe('/shijing-logo-horizontal.svg');
  });
});
