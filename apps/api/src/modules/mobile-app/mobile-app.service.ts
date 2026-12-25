import type { MobileAppUpdateConfig, MobileAppUpdateInput } from '@event-platform/shared';
import { inArray } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import { auditLogs, platformSettings } from '../../db/schema';

const settingKeys = {
  latestVersion: 'mobile_app_latest_version',
  downloadUrl: 'mobile_app_download_url',
  required: 'mobile_app_update_required',
  releaseNotes: 'mobile_app_release_notes',
} as const;

export async function getMobileAppUpdateConfig(): Promise<MobileAppUpdateConfig> {
  const rows = await db
    .select({ key: platformSettings.key, value: platformSettings.value })
    .from(platformSettings)
    .where(inArray(platformSettings.key, Object.values(settingKeys)));

  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const latestVersion =
    typeof byKey.get(settingKeys.latestVersion) === 'string'
      ? (byKey.get(settingKeys.latestVersion) as string)
      : '';
  const downloadUrl =
    typeof byKey.get(settingKeys.downloadUrl) === 'string'
      ? (byKey.get(settingKeys.downloadUrl) as string)
      : '';
  const enabled = latestVersion.length > 0 && downloadUrl.length > 0;

  return {
    enabled,
    latestVersion,
    downloadUrl,
    required: enabled && byKey.get(settingKeys.required) === true,
    releaseNotes:
      typeof byKey.get(settingKeys.releaseNotes) === 'string'
        ? (byKey.get(settingKeys.releaseNotes) as string)
        : '',
  };
}

export async function updateMobileAppUpdateConfig(
  actorId: string,
  input: MobileAppUpdateInput,
  request: Request,
): Promise<MobileAppUpdateConfig> {
  const before = await getMobileAppUpdateConfig();
  const enabled = input.latestVersion.length > 0 && input.downloadUrl.length > 0;
  const config: MobileAppUpdateConfig = {
    enabled,
    latestVersion: input.latestVersion,
    downloadUrl: input.downloadUrl,
    required: enabled && input.required,
    releaseNotes: input.releaseNotes,
  };

  const values = [
    { key: settingKeys.latestVersion, value: config.latestVersion },
    { key: settingKeys.downloadUrl, value: config.downloadUrl },
    { key: settingKeys.required, value: config.required },
    { key: settingKeys.releaseNotes, value: config.releaseNotes },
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
      entityId: 'mobile_app_update',
      action: 'platform.mobile_app_update.update',
      beforeData: before,
      afterData: config,
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  return config;
}
