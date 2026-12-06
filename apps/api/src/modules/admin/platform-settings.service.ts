import { DEFAULT_BRANDING, type PlatformSettings } from '@event-platform/shared';
import { inArray } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import { auditLogs, platformSettings } from '../../db/schema';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  ...DEFAULT_BRANDING,
  supportEmail: 'support@eventplatform.id',
  defaultEventTimezone: 'Asia/Jakarta',
  registrationEnabled: true,
  whatsappEnabled: true,
  emailSessionId: '',
  whatsappSessionId: '',
};

const settingKeys = {
  platformName: 'platform_name',
  supportEmail: 'support_email',
  defaultEventTimezone: 'default_event_timezone',
  registrationEnabled: 'registration_enabled',
  whatsappEnabled: 'whatsapp_enabled',
  emailSessionId: 'email_session_id',
  whatsappSessionId: 'whatsapp_session_id',
  logoLightUrl: 'branding_logo_light_url',
  logoDarkUrl: 'branding_logo_dark_url',
  faviconUrl: 'branding_favicon_url',
} as const;

function sanitizeBrandingForAudit(settings: PlatformSettings): PlatformSettings {
  const summarize = (value: string) =>
    value.startsWith('data:') ? `[embedded image ${value.length} karakter]` : value;

  return {
    ...settings,
    logoLightUrl: summarize(settings.logoLightUrl),
    logoDarkUrl: summarize(settings.logoDarkUrl),
    faviconUrl: summarize(settings.faviconUrl),
  };
}

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const rows = await db
    .select({ key: platformSettings.key, value: platformSettings.value })
    .from(platformSettings)
    .where(inArray(platformSettings.key, Object.values(settingKeys)));

  const byKey = new Map(rows.map((row) => [row.key, row.value]));

  return {
    platformName:
      typeof byKey.get(settingKeys.platformName) === 'string'
        ? (byKey.get(settingKeys.platformName) as string)
        : DEFAULT_PLATFORM_SETTINGS.platformName,
    supportEmail:
      typeof byKey.get(settingKeys.supportEmail) === 'string'
        ? (byKey.get(settingKeys.supportEmail) as string)
        : DEFAULT_PLATFORM_SETTINGS.supportEmail,
    defaultEventTimezone:
      typeof byKey.get(settingKeys.defaultEventTimezone) === 'string'
        ? (byKey.get(settingKeys.defaultEventTimezone) as string)
        : DEFAULT_PLATFORM_SETTINGS.defaultEventTimezone,
    registrationEnabled:
      typeof byKey.get(settingKeys.registrationEnabled) === 'boolean'
        ? (byKey.get(settingKeys.registrationEnabled) as boolean)
        : DEFAULT_PLATFORM_SETTINGS.registrationEnabled,
    whatsappEnabled:
      typeof byKey.get(settingKeys.whatsappEnabled) === 'boolean'
        ? (byKey.get(settingKeys.whatsappEnabled) as boolean)
        : DEFAULT_PLATFORM_SETTINGS.whatsappEnabled,
    emailSessionId:
      typeof byKey.get(settingKeys.emailSessionId) === 'string'
        ? (byKey.get(settingKeys.emailSessionId) as string)
        : DEFAULT_PLATFORM_SETTINGS.emailSessionId,
    whatsappSessionId:
      typeof byKey.get(settingKeys.whatsappSessionId) === 'string'
        ? (byKey.get(settingKeys.whatsappSessionId) as string)
        : DEFAULT_PLATFORM_SETTINGS.whatsappSessionId,
    logoLightUrl:
      typeof byKey.get(settingKeys.logoLightUrl) === 'string'
        ? (byKey.get(settingKeys.logoLightUrl) as string)
        : DEFAULT_PLATFORM_SETTINGS.logoLightUrl,
    logoDarkUrl:
      typeof byKey.get(settingKeys.logoDarkUrl) === 'string'
        ? (byKey.get(settingKeys.logoDarkUrl) as string)
        : DEFAULT_PLATFORM_SETTINGS.logoDarkUrl,
    faviconUrl:
      typeof byKey.get(settingKeys.faviconUrl) === 'string'
        ? (byKey.get(settingKeys.faviconUrl) as string)
        : DEFAULT_PLATFORM_SETTINGS.faviconUrl,
  };
}

export async function updatePlatformSettings(
  actorId: string,
  input: PlatformSettings,
  request: Request,
): Promise<PlatformSettings> {
  const before = await getPlatformSettings();
  const values = [
    { key: settingKeys.platformName, value: input.platformName },
    { key: settingKeys.supportEmail, value: input.supportEmail },
    { key: settingKeys.defaultEventTimezone, value: input.defaultEventTimezone },
    { key: settingKeys.registrationEnabled, value: input.registrationEnabled },
    { key: settingKeys.whatsappEnabled, value: input.whatsappEnabled },
    { key: settingKeys.emailSessionId, value: input.emailSessionId },
    { key: settingKeys.whatsappSessionId, value: input.whatsappSessionId },
    { key: settingKeys.logoLightUrl, value: input.logoLightUrl },
    { key: settingKeys.logoDarkUrl, value: input.logoDarkUrl },
    { key: settingKeys.faviconUrl, value: input.faviconUrl },
  ];

  await db.transaction(async (tx) => {
    for (const value of values) {
      await tx
        .insert(platformSettings)
        .values({
          key: value.key,
          value: value.value,
          updatedBy: actorId,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: platformSettings.key,
          set: {
            value: value.value,
            updatedBy: actorId,
            updatedAt: new Date(),
          },
        });
    }

    await tx.insert(auditLogs).values({
      actorId,
      organizationId: null,
      entityType: 'platform_settings',
      entityId: 'global',
      action: 'platform.settings.update',
      beforeData: sanitizeBrandingForAudit(before),
      afterData: sanitizeBrandingForAudit(input),
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  return input;
}
