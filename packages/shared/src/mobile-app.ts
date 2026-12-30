import { z } from 'zod';

export const MOBILE_APP_VERSION_REGEX = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
export const MOBILE_APP_VERSION_PATTERN_SOURCE = MOBILE_APP_VERSION_REGEX.source;

const mobileBuildNumberSchema = z.preprocess((value) => {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}, z.number().int().min(1).max(2_147_483_647).nullable());

const isHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
};

export const mobileAppUpdateInputSchema = z
  .object({
    latestVersion: z.string().trim().max(40).default(''),
    latestBuildNumber: mobileBuildNumberSchema.optional().default(null),
    downloadUrl: z.string().trim().max(1000).default(''),
    required: z.boolean().default(false),
    releaseNotes: z.string().trim().max(2000).default(''),
  })
  .superRefine((value, ctx) => {
    const hasVersion = value.latestVersion.length > 0;
    const hasBuild = value.latestBuildNumber !== null;
    const hasUrl = value.downloadUrl.length > 0;

    if (hasVersion || hasBuild || hasUrl) {
      if (!hasVersion) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['latestVersion'],
          message: 'Versi terbaru wajib diisi saat mengaktifkan update.',
        });
      }
      if (!hasBuild) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['latestBuildNumber'],
          message: 'Build number wajib diisi saat mengaktifkan update.',
        });
      }
      if (!hasUrl) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['downloadUrl'],
          message: 'URL update wajib diisi saat mengaktifkan update.',
        });
      }
    }

    if (hasVersion && !MOBILE_APP_VERSION_REGEX.test(value.latestVersion)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['latestVersion'],
        message: 'Format versi harus x.y.z, contoh 1.0.3.',
      });
    }

    if (hasUrl && !isHttpUrl(value.downloadUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['downloadUrl'],
        message: 'URL update harus diawali http:// atau https://.',
      });
    }
  });

export type MobileAppUpdateInput = z.infer<typeof mobileAppUpdateInputSchema>;

export const mobileAppUpdateConfigSchema = z.object({
  enabled: z.boolean(),
  latestVersion: z.string(),
  latestBuildNumber: z.number().int().min(1).nullable(),
  downloadUrl: z.string(),
  downloadPageUrl: z.string(),
  required: z.boolean(),
  releaseNotes: z.string(),
});

export type MobileAppUpdateConfig = z.infer<typeof mobileAppUpdateConfigSchema>;

export const publicMobileAppUpdateConfigSchema = z.object({
  enabled: z.boolean(),
  latestVersion: z.string(),
  latestBuildNumber: z.number().int().min(1).nullable(),
  downloadUrl: z.string(),
  required: z.boolean(),
  releaseNotes: z.string(),
});

export type PublicMobileAppUpdateConfig = z.infer<typeof publicMobileAppUpdateConfigSchema>;

export const DEFAULT_MOBILE_APP_UPDATE: MobileAppUpdateConfig = {
  enabled: false,
  latestVersion: '',
  latestBuildNumber: null,
  downloadUrl: '',
  downloadPageUrl: '',
  required: false,
  releaseNotes: '',
};

export const DEFAULT_PUBLIC_MOBILE_APP_UPDATE: PublicMobileAppUpdateConfig = {
  enabled: false,
  latestVersion: '',
  latestBuildNumber: null,
  downloadUrl: '',
  required: false,
  releaseNotes: '',
};
