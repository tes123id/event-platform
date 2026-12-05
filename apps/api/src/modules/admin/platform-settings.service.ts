import type { PlatformSettings } from '@event-platform/shared';
import { inArray } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import { auditLogs, platformSettings } from '../../db/schema';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  platformName: 'EventPlatform',
  supportEmail: 'support@eventplatform.id',
  defaultEventTimezone: 'Asia/Jakarta',
  registrationEnabled: true,
  whatsappEnabled: true,
};

const settingKeys = {
  platformName: 'platform_name',
  supportEmail: 'support_email',
  defaultEventTimezone: 'default_event_timezone',
  registrationEnabled: 'registration_enabled',
  whatsappEnabled: 'whatsapp_enabled',
} as const;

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
      beforeData: before,
      afterData: input,
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  return input;
}
