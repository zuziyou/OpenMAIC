import { describe, expect, it } from 'vitest';
import { DEFAULT_BRAND } from '@/lib/brand/brand-config';

describe('DEFAULT_BRAND (single-brand build)', () => {
  it('uses the Xinzhi identity for full chrome', () => {
    expect(DEFAULT_BRAND.productName).toBe('芯智觉醒');
    expect(DEFAULT_BRAND.shortName).toBe('芯智');
    expect(DEFAULT_BRAND.markSrc).toBe('/xinzhi-mark.png');
    expect(DEFAULT_BRAND.themeColor).toBe('#0867b7');
  });

  it('marks its horizontal logo as already containing the wordmark', () => {
    expect(DEFAULT_BRAND.logoHasWordmark).toBe(true);
    expect(DEFAULT_BRAND.logoSrc).toBe('/logo-horizontal.png');
  });
});
