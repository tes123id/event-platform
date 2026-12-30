import type {
  MobileAppUpdateConfig,
  MobileAppUpdateInput,
  PublicMobileAppUpdateConfig,
} from '@event-platform/shared';
import { inArray } from 'drizzle-orm';
import type { Request } from 'express';
import { env } from '../../config/env';
import { db } from '../../db/client';
import { auditLogs, platformSettings } from '../../db/schema';

const settingKeys = {
  latestVersion: 'mobile_app_latest_version',
  latestBuildNumber: 'mobile_app_latest_build_number',
  downloadUrl: 'mobile_app_download_url',
  required: 'mobile_app_update_required',
  releaseNotes: 'mobile_app_release_notes',
} as const;

export function getMobileAppDownloadPageUrl(): string {
  return `${env.APP_URL.replace(/\/+$/, '')}/get-app`;
}

export async function getMobileAppUpdateConfig(): Promise<MobileAppUpdateConfig> {
  const rows = await db
    .select({ key: platformSettings.key, value: platformSettings.value })
    .from(platformSettings)
    .where(inArray(platformSettings.key, Object.values(settingKeys)));

  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  let latestVersion =
    typeof byKey.get(settingKeys.latestVersion) === 'string'
      ? (byKey.get(settingKeys.latestVersion) as string)
      : '';
  const rawBuildNumber = byKey.get(settingKeys.latestBuildNumber);
  let latestBuildNumber =
    typeof rawBuildNumber === 'number' && Number.isInteger(rawBuildNumber) && rawBuildNumber > 0
      ? rawBuildNumber
      : null;

  // Kompatibilitas konfigurasi lama yang menggabungkan build ke versi (mis. 1.0.3+4).
  if (latestBuildNumber === null) {
    const legacy = /^((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))\+(\d+)$/.exec(latestVersion);
    if (legacy) {
      latestVersion = legacy[1] ?? '';
      latestBuildNumber = Number(legacy[2]);
    }
  }

  const downloadUrl =
    typeof byKey.get(settingKeys.downloadUrl) === 'string'
      ? (byKey.get(settingKeys.downloadUrl) as string)
      : '';
  const enabled = latestVersion.length > 0 && latestBuildNumber !== null && downloadUrl.length > 0;

  return {
    enabled,
    latestVersion,
    latestBuildNumber: enabled ? latestBuildNumber : null,
    downloadUrl,
    downloadPageUrl: getMobileAppDownloadPageUrl(),
    required: enabled && byKey.get(settingKeys.required) === true,
    releaseNotes:
      typeof byKey.get(settingKeys.releaseNotes) === 'string'
        ? (byKey.get(settingKeys.releaseNotes) as string)
        : '',
  };
}

export async function getPublicMobileAppUpdateConfig(): Promise<PublicMobileAppUpdateConfig> {
  const config = await getMobileAppUpdateConfig();

  return {
    enabled: config.enabled,
    latestVersion: config.latestVersion,
    latestBuildNumber: config.latestBuildNumber,
    downloadUrl: config.enabled ? config.downloadPageUrl : '',
    required: config.required,
    releaseNotes: config.releaseNotes,
  };
}

export async function updateMobileAppUpdateConfig(
  actorId: string,
  input: MobileAppUpdateInput,
  request: Request,
): Promise<MobileAppUpdateConfig> {
  const before = await getMobileAppUpdateConfig();
  const enabled =
    input.latestVersion.length > 0 &&
    input.latestBuildNumber !== null &&
    input.downloadUrl.length > 0;
  const config: MobileAppUpdateConfig = {
    enabled,
    latestVersion: input.latestVersion,
    latestBuildNumber: enabled ? input.latestBuildNumber : null,
    downloadUrl: input.downloadUrl,
    downloadPageUrl: getMobileAppDownloadPageUrl(),
    required: enabled && input.required,
    releaseNotes: input.releaseNotes,
  };

  const values = [
    { key: settingKeys.latestVersion, value: config.latestVersion },
    { key: settingKeys.latestBuildNumber, value: config.latestBuildNumber ?? 0 },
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
