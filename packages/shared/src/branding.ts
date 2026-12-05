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
    return BRANDING_DATA_URL_PATTERN.test(value);
  }

  if (value.startsWith('/')) {
    return true;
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
  platformName: 'EventPlatform',
  logoLightUrl: '',
  logoDarkUrl: '',
  faviconUrl: '',
};
