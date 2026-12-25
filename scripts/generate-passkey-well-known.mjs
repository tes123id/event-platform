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
const rawFingerprints = (process.env.ANDROID_CERT_SHA256 || '').trim();
const fingerprints = rawFingerprints
  ? rawFingerprints
      .split(',')
      .map((value) => value.trim().toUpperCase())
      .filter(Boolean)
  : [];
const appleTeamId = (process.env.APPLE_TEAM_ID || '').trim().toUpperCase();
const iosBundleId = process.env.IOS_BUNDLE_ID || 'id.eventplatform.eventPlatformScanner';

if (!rpId || rpId.includes('://') || rpId.includes('/')) {
  console.error('WEBAUTHN_RP_ID harus berupa hostname tanpa protokol, contoh: event.tes123.id');
  process.exit(1);
}

if (fingerprints.length === 0 && !appleTeamId) {
  console.error(
    'Isi minimal salah satu: ANDROID_CERT_SHA256 (fingerprint SHA-256 sertifikat signing Android) atau APPLE_TEAM_ID (Team ID Apple asli).',
  );
  process.exit(1);
}

const fingerprintPattern = /^[0-9A-F]{2}(?::[0-9A-F]{2}){31}$/;
const invalidFingerprint = fingerprints.find((value) => !fingerprintPattern.test(value));
if (invalidFingerprint) {
  console.error(
    `Format ANDROID_CERT_SHA256 tidak valid: "${invalidFingerprint}". Gunakan 32 pasang hex dipisah titik dua, contoh C3:5E:FC:...`,
  );
  process.exit(1);
}

if (appleTeamId && !/^[A-Z0-9]{10}$/.test(appleTeamId)) {
  console.error('APPLE_TEAM_ID harus 10 karakter alfanumerik (contoh: A1B2C3D4E5).');
  process.exit(1);
}

if (appleTeamId === 'ABCDE12345') {
  console.error(
    'APPLE_TEAM_ID masih placeholder "ABCDE12345". Gunakan Team ID asli dari Apple Developer, atau kosongkan APPLE_TEAM_ID jika hanya ingin membuat assetlinks.json untuk Android.',
  );
  process.exit(1);
}

mkdirSync(wellKnownDir, { recursive: true });

const generated = [];

if (fingerprints.length > 0) {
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

  writeFileSync(
    path.join(wellKnownDir, 'assetlinks.json'),
    `${JSON.stringify(assetLinks, null, 2)}\n`,
  );
  generated.push('apps/web/public/.well-known/assetlinks.json');
}

if (appleTeamId) {
  const appleAssociation = {
    webcredentials: {
      apps: [`${appleTeamId}.${iosBundleId}`],
    },
  };

  writeFileSync(
    path.join(wellKnownDir, 'apple-app-site-association'),
    `${JSON.stringify(appleAssociation, null, 2)}\n`,
  );
  generated.push('apps/web/public/.well-known/apple-app-site-association');
}

console.log(`File asosiasi passkey dibuat untuk RP ID ${rpId}:`);
for (const file of generated) {
  console.log(` - ${file}`);
}
if (!appleTeamId) {
  console.log(' - apple-app-site-association dilewati (APPLE_TEAM_ID belum diisi)');
}
if (fingerprints.length === 0) {
  console.log(' - assetlinks.json dilewati (ANDROID_CERT_SHA256 belum diisi)');
}
console.log('Jalankan build web ulang lalu deploy.');
