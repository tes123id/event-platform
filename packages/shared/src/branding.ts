import { z } from 'zod';

export const BRANDING_ASSET_MAX_LENGTH = 300_000;

export const platformNameSchema = z.string().trim().min(2).max(100);

const BRANDING_DATA_URL_PATTERN =
  /^data:image\/(?:png|jpe?g|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,[a-z0-9+/=]+$/i;

export function isBrandingAssetValue(value: string): boolean {
  if (value.length === 0) {
    return true;
  }

  if (value.startsWith('data:')) {
    // Only allow safe raster/svg+xml icon-like data URLs.
    return BRANDING_DATA_URL_PATTERN.test(value);
  }

  if (value.startsWith('/')) {
    // Only allow local static/uploaded assets served by this app.
    return /^\/(?:assets|branding|uploads)\/(?!.*\.\.)[a-z0-9/_.-]+\.(png|jpe?g|webp|gif|svg|ico)$/i.test(
      value,
    );
  }

  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export const brandingAssetSchema = z
  .string()
  .trim()
  .max(BRANDING_ASSET_MAX_LENGTH, 'Ukuran aset branding terlalu besar.')
  .refine(isBrandingAssetValue, {
    message: 'Gunakan URL http/https, path lokal, atau file gambar.',
  });

export const publicBrandingSchema = z.object({
  platformName: platformNameSchema,
  logoLightUrl: brandingAssetSchema,
  logoDarkUrl: brandingAssetSchema,
  faviconUrl: brandingAssetSchema,
});

export type PublicBranding = z.infer<typeof publicBrandingSchema>;

export const DEFAULT_BRANDING: PublicBranding = {
  platformName: 'Event123',
  logoLightUrl: '/branding/logo-light.png',
  logoDarkUrl: '/branding/logo-dark.png',
  faviconUrl: '/branding/favicon.ico',
};
