import { z } from 'zod';

export const MOBILE_APP_VERSION_REGEX = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\+(\d+))?$/;

export const MOBILE_APP_VERSION_PATTERN_SOURCE = MOBILE_APP_VERSION_REGEX.source;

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
    downloadUrl: z.string().trim().max(1000).default(''),
    required: z.boolean().default(false),
    releaseNotes: z.string().trim().max(2000).default(''),
  })
  .superRefine((value, ctx) => {
    const hasVersion = value.latestVersion.length > 0;
    const hasUrl = value.downloadUrl.length > 0;

    if (hasVersion !== hasUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasVersion ? 'downloadUrl' : 'latestVersion'],
        message:
          'Isi versi dan URL update sekaligus, atau kosongkan keduanya untuk menonaktifkan pengecekan update.',
      });
    }

    if (hasVersion && !MOBILE_APP_VERSION_REGEX.test(value.latestVersion)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['latestVersion'],
        message: 'Format versi harus x.y.z atau x.y.z+build, contoh 1.0.3+4.',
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
  downloadUrl: z.string(),
  required: z.boolean(),
  releaseNotes: z.string(),
});

export type MobileAppUpdateConfig = z.infer<typeof mobileAppUpdateConfigSchema>;

export const DEFAULT_MOBILE_APP_UPDATE: MobileAppUpdateConfig = {
  enabled: false,
  latestVersion: '',
  downloadUrl: '',
  required: false,
  releaseNotes: '',
};
