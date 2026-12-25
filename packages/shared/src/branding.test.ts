import { describe, expect, it } from 'vitest';
import { isBrandingAssetValue, publicBrandingSchema } from './branding';

describe('branding assets', () => {
  it('accepts empty values, http(s) URLs, local paths, and image data URLs', () => {
    expect(isBrandingAssetValue('')).toBe(true);
    expect(isBrandingAssetValue('https://cdn.example.com/logo.png')).toBe(true);
    expect(isBrandingAssetValue('http://localhost:3000/logo.svg')).toBe(true);
    expect(isBrandingAssetValue('/assets/logo.png')).toBe(true);
    expect(isBrandingAssetValue('/branding/logo-light.png')).toBe(true);
    expect(isBrandingAssetValue('/branding/favicon.ico')).toBe(true);
    expect(isBrandingAssetValue('/uploads/branding/logo.png')).toBe(true);
    expect(isBrandingAssetValue('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isBrandingAssetValue('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(true);
  });

  it('rejects unsafe or unsupported values', () => {
    expect(isBrandingAssetValue('javascript:alert(1)')).toBe(false);
    expect(isBrandingAssetValue('ftp://example.com/logo.png')).toBe(false);
    expect(isBrandingAssetValue('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
    expect(isBrandingAssetValue('/etc/passwd')).toBe(false);
    expect(isBrandingAssetValue('/branding/../secret.png')).toBe(false);
  });

  it('validates the public branding response', () => {
    const result = publicBrandingSchema.safeParse({
      platformName: 'Acme Event',
      logoLightUrl: 'https://cdn.example.com/logo-light.png',
      logoDarkUrl: '',
      faviconUrl: 'data:image/png;base64,iVBORw0KGgo=',
    });

    expect(result.success).toBe(true);
  });
});
