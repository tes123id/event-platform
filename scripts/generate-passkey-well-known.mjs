#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const wellKnownDir = path.join(repoRoot, 'apps/web/public/.well-known');

const rpId = (process.env.WEBAUTHN_RP_ID || process.env.APP_HOST || 'event.tes123.id').trim();
const androidPackage =
  process.env.ANDROID_PACKAGE_NAME || 'id.eventplatform.event_platform_scanner';
const fingerprints = (process.env.ANDROID_CERT_SHA256 || '')
  .split(',')
  .map((value) => value.trim().toUpperCase())
  .filter(Boolean);
const appleTeamId = (process.env.APPLE_TEAM_ID || '').trim();
const iosBundleId = process.env.IOS_BUNDLE_ID || 'id.eventplatform.eventPlatformScanner';

if (!rpId || rpId.includes('://') || rpId.includes('/')) {
  console.error('WEBAUTHN_RP_ID harus berupa hostname tanpa protokol, contoh: event.tes123.id');
  process.exit(1);
}

if (fingerprints.length === 0) {
  console.error(
    'ANDROID_CERT_SHA256 wajib diisi (comma-separated SHA-256 fingerprint sertifikat signing Android).',
  );
  process.exit(1);
}

if (!appleTeamId) {
  console.error('APPLE_TEAM_ID wajib diisi untuk apple-app-site-association.');
  process.exit(1);
}

mkdirSync(wellKnownDir, { recursive: true });

const assetLinks = [
  {
    relation: ['delegate_permission/common.get_login_creds'],
    target: {
      namespace: 'android_app',
      package_name: androidPackage,
      sha256_cert_fingerprints: fingerprints,
    },
  },
];

const appleAssociation = {
  webcredentials: {
    apps: [`${appleTeamId}.${iosBundleId}`],
  },
};

writeFileSync(
  path.join(wellKnownDir, 'assetlinks.json'),
  `${JSON.stringify(assetLinks, null, 2)}\n`,
);
writeFileSync(
  path.join(wellKnownDir, 'apple-app-site-association'),
  `${JSON.stringify(appleAssociation, null, 2)}\n`,
);

console.log(`Passkey well-known files dibuat untuk RP ID ${rpId}:`);
console.log(' - apps/web/public/.well-known/assetlinks.json');
console.log(' - apps/web/public/.well-known/apple-app-site-association');
console.log('Jalankan build web ulang lalu deploy.');
