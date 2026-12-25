import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type {
  AuthUser,
  PasskeyAuthenticationVerifyRequest,
  PasskeyLoginOptionsRequest,
  PasskeyRegistrationVerifyRequest,
  PasskeySummary,
} from '@event-platform/shared';
import { and, desc, eq, gt, isNull, lt } from 'drizzle-orm';
import { corsOrigins, env } from '../../config/env';
import { db } from '../../db/client';
import { userPasskeys, userProfiles, users, webauthnChallenges } from '../../db/schema';
import { AppError, ConflictError, NotFoundError } from '../../lib/app-error';
import { createSession, toAuthUser, type SessionMeta } from './auth.service';

const CHALLENGE_TTL_MS = 5 * 60_000;
const MAX_PASSKEYS_PER_USER = 10;

type PasskeyRow = typeof userPasskeys.$inferSelect;
type ChallengePurpose = 'registration' | 'authentication';

function getWebAuthnSettings() {
  let appUrl: URL;

  try {
    appUrl = new URL(env.APP_URL);
  } catch {
    appUrl = new URL('http://localhost:5173');
  }

  const rpID = (env.WEBAUTHN_RP_ID ?? appUrl.hostname).trim();
  const rpName = (env.WEBAUTHN_RP_NAME ?? 'Event 123').trim();
  const allowedOrigins = new Set<string>([appUrl.origin]);

  if (env.WEBAUTHN_ORIGINS) {
    for (const value of env.WEBAUTHN_ORIGINS.split(',')) {
      const origin = originOf(value);
      if (origin) allowedOrigins.add(origin);
    }
  } else {
    for (const value of corsOrigins) {
      const origin = originOf(value);
      if (origin) allowedOrigins.add(origin);
    }
  }

  return { rpID, rpName, allowedOrigins };
}

function originOf(value: string): string | null {
  try {
    return new URL(value.trim()).origin;
  } catch {
    return null;
  }
}

function parseClientDataOrigin(credentialResponse: {
  response?: Record<string, unknown>;
}): string | null {
  const clientDataJSON = credentialResponse.response?.clientDataJSON;
  if (typeof clientDataJSON !== 'string') return null;

  try {
    const parsed = JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString('utf8')) as {
      origin?: unknown;
    };
    return typeof parsed.origin === 'string' ? parsed.origin : null;
  } catch {
    return null;
  }
}

function assertAllowedOrigin(credentialResponse: { response?: Record<string, unknown> }): string {
  const settings = getWebAuthnSettings();
  const origin = parseClientDataOrigin(credentialResponse);

  if (!origin) {
    throw new AppError(400, 'PASSKEY_ORIGIN_INVALID', 'Data origin passkey tidak dapat dibaca.');
  }

  if (settings.allowedOrigins.has(origin)) {
    return origin;
  }

  // Native passkey providers sign credentials for the associated RP ID.
  // Android Credential Manager reports `android:apk-key-hash:...`; iOS may
  // report a native `ios:` origin. Association is enforced by the OS.
  if (origin.startsWith('android:apk-key-hash:') || origin.startsWith('ios:')) {
    return origin;
  }

  throw new AppError(400, 'PASSKEY_ORIGIN_NOT_ALLOWED', 'Origin passkey tidak diizinkan.');
}

function normalizeTransports(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function toAuthenticatorTransports(transports: unknown): AuthenticatorTransportFuture[] {
  return normalizeTransports(transports) as AuthenticatorTransportFuture[];
}

function toPasskeySummary(row: PasskeyRow): PasskeySummary {
  return {
    id: row.id,
    name: row.name,
    deviceType: row.deviceType,
    backedUp: row.backedUp,
    transports: normalizeTransports(row.transports),
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}

async function storeChallenge(
  challenge: string,
  purpose: ChallengePurpose,
  userId: string | null,
): Promise<string> {
  await db.delete(webauthnChallenges).where(lt(webauthnChallenges.expiresAt, new Date()));

  const rows = await db
    .insert(webauthnChallenges)
    .values({
      challenge,
      purpose,
      userId,
      expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
    })
    .returning({ id: webauthnChallenges.id });

  const row = rows[0];
  if (!row) {
    throw new Error('Gagal membuat challenge passkey.');
  }
  return row.id;
}

async function consumeChallenge(challengeId: string, purpose: ChallengePurpose, userId?: string) {
  const conditions = [
    eq(webauthnChallenges.id, challengeId),
    eq(webauthnChallenges.purpose, purpose),
    isNull(webauthnChallenges.consumedAt),
    gt(webauthnChallenges.expiresAt, new Date()),
  ];
  if (userId) conditions.push(eq(webauthnChallenges.userId, userId));

  const rows = await db
    .select()
    .from(webauthnChallenges)
    .where(and(...conditions))
    .limit(1);
  const record = rows[0];

  if (!record) {
    throw new AppError(
      400,
      'PASSKEY_CHALLENGE_INVALID',
      'Sesi verifikasi passkey tidak valid atau sudah kedaluwarsa. Silakan coba lagi.',
    );
  }

  await db
    .update(webauthnChallenges)
    .set({ consumedAt: new Date() })
    .where(and(eq(webauthnChallenges.id, record.id), isNull(webauthnChallenges.consumedAt)));

  return record;
}

export async function listPasskeys(userId: string): Promise<PasskeySummary[]> {
  const rows = await db
    .select()
    .from(userPasskeys)
    .where(eq(userPasskeys.userId, userId))
    .orderBy(desc(userPasskeys.createdAt));

  return rows.map(toPasskeySummary);
}

export async function startPasskeyRegistration(actor: AuthUser): Promise<{
  challengeId: string;
  options: Awaited<ReturnType<typeof generateRegistrationOptions>>;
}> {
  const settings = getWebAuthnSettings();
  const existing = await db.select().from(userPasskeys).where(eq(userPasskeys.userId, actor.id));

  if (existing.length >= MAX_PASSKEYS_PER_USER) {
    throw new ConflictError(
      'PASSKEY_LIMIT_REACHED',
      `Maksimal ${MAX_PASSKEYS_PER_USER} passkey per akun. Hapus passkey lama terlebih dahulu.`,
    );
  }

  const options = await generateRegistrationOptions({
    rpName: settings.rpName,
    rpID: settings.rpID,
    userID: new Uint8Array(Buffer.from(actor.id, 'utf8')),
    userName: actor.email,
    userDisplayName: actor.name,
    timeout: 120_000,
    attestationType: 'none',
    excludeCredentials: existing.map((passkey) => ({
      id: passkey.credentialId,
      transports: toAuthenticatorTransports(passkey.transports),
    })),
    authenticatorSelection: {
      residentKey: 'required',
      userVerification: 'required',
    },
  });

  const challengeId = await storeChallenge(options.challenge, 'registration', actor.id);

  return { challengeId, options };
}

export async function finishPasskeyRegistration(
  actor: AuthUser,
  input: PasskeyRegistrationVerifyRequest,
): Promise<PasskeySummary> {
  const settings = getWebAuthnSettings();
  const challenge = await consumeChallenge(input.challengeId, 'registration', actor.id);
  const response = input.response as unknown as RegistrationResponseJSON;
  const expectedOrigin = assertAllowedOrigin(input.response);

  let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge.challenge,
      expectedOrigin,
      expectedRPID: settings.rpID,
      requireUserVerification: true,
    });
  } catch (error) {
    throw new AppError(
      400,
      'PASSKEY_VERIFICATION_FAILED',
      error instanceof Error
        ? `Verifikasi pendaftaran passkey gagal: ${error.message}`
        : 'Verifikasi pendaftaran passkey gagal.',
    );
  }

  if (!verification.verified || !verification.registrationInfo) {
    throw new AppError(400, 'PASSKEY_VERIFICATION_FAILED', 'Verifikasi pendaftaran passkey gagal.');
  }

  const { registrationInfo } = verification;
  const credential = registrationInfo.credential;

  const existing = await db
    .select({ id: userPasskeys.id })
    .from(userPasskeys)
    .where(eq(userPasskeys.credentialId, credential.id))
    .limit(1);

  if (existing.length > 0) {
    throw new ConflictError('PASSKEY_ALREADY_REGISTERED', 'Passkey ini sudah terdaftar pada akun.');
  }

  const responseRecord = response.response as unknown as Record<string, unknown>;

  const inserted = await db
    .insert(userPasskeys)
    .values({
      userId: actor.id,
      credentialId: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString('base64url'),
      counter: credential.counter,
      transports: normalizeTransports(credential.transports ?? responseRecord.transports),
      deviceType: registrationInfo.credentialDeviceType,
      backedUp: registrationInfo.credentialBackedUp,
      name: input.name?.trim() || 'Passkey',
    })
    .returning();

  const row = inserted[0];
  if (!row) {
    throw new Error('Gagal menyimpan passkey.');
  }

  return toPasskeySummary(row);
}

export async function startPasskeyAuthentication(input: PasskeyLoginOptionsRequest): Promise<{
  challengeId: string;
  options: Awaited<ReturnType<typeof generateAuthenticationOptions>>;
}> {
  const settings = getWebAuthnSettings();
  let allowCredentials: { id: string; transports?: AuthenticatorTransportFuture[] }[] | undefined;

  if (input.email) {
    const userRows = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);
    const user = userRows[0];

    if (user) {
      const passkeys = await db.select().from(userPasskeys).where(eq(userPasskeys.userId, user.id));

      if (passkeys.length > 0) {
        allowCredentials = passkeys.map((passkey) => ({
          id: passkey.credentialId,
          transports: toAuthenticatorTransports(passkey.transports),
        }));
      }
    }
  }

  const options = await generateAuthenticationOptions({
    rpID: settings.rpID,
    allowCredentials,
    timeout: 120_000,
    userVerification: 'required',
  });

  const challengeId = await storeChallenge(options.challenge, 'authentication', null);

  return { challengeId, options };
}

export async function finishPasskeyAuthentication(
  input: PasskeyAuthenticationVerifyRequest,
  meta: SessionMeta,
): Promise<{ user: AuthUser; token: string }> {
  const settings = getWebAuthnSettings();
  const challenge = await consumeChallenge(input.challengeId, 'authentication');
  const response = input.response as unknown as AuthenticationResponseJSON;
  const expectedOrigin = assertAllowedOrigin(input.response);

  const passkeyRows = await db
    .select()
    .from(userPasskeys)
    .where(eq(userPasskeys.credentialId, response.id))
    .limit(1);
  const passkey = passkeyRows[0];

  if (!passkey) {
    throw new AppError(401, 'PASSKEY_NOT_FOUND', 'Passkey tidak dikenali atau sudah dihapus.');
  }

  const userRows = await db
    .select({ user: users, profile: userProfiles })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, passkey.userId))
    .limit(1);
  const userRow = userRows[0];

  if (!userRow) {
    throw new AppError(401, 'PASSKEY_NOT_FOUND', 'Akun untuk passkey ini tidak ditemukan.');
  }

  let verification: Awaited<ReturnType<typeof verifyAuthenticationResponse>>;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge.challenge,
      expectedOrigin,
      expectedRPID: settings.rpID,
      credential: {
        id: passkey.credentialId,
        publicKey: new Uint8Array(Buffer.from(passkey.publicKey, 'base64url')),
        counter: passkey.counter,
        transports: toAuthenticatorTransports(passkey.transports),
      },
      requireUserVerification: true,
    });
  } catch (error) {
    throw new AppError(
      401,
      'PASSKEY_AUTHENTICATION_FAILED',
      error instanceof Error
        ? `Verifikasi login passkey gagal: ${error.message}`
        : 'Verifikasi login passkey gagal.',
    );
  }

  if (!verification.verified) {
    throw new AppError(401, 'PASSKEY_AUTHENTICATION_FAILED', 'Verifikasi login passkey gagal.');
  }

  await db
    .update(userPasskeys)
    .set({
      counter: verification.authenticationInfo.newCounter,
      lastUsedAt: new Date(),
      deviceType: verification.authenticationInfo.credentialDeviceType,
      backedUp: verification.authenticationInfo.credentialBackedUp,
    })
    .where(eq(userPasskeys.id, passkey.id));

  const token = await createSession(passkey.userId, meta);

  return {
    user: toAuthUser(userRow.user, userRow.profile),
    token,
  };
}

export async function deletePasskey(
  actor: AuthUser,
  passkeyId: string,
): Promise<{ deleted: true }> {
  const rows = await db
    .delete(userPasskeys)
    .where(and(eq(userPasskeys.id, passkeyId), eq(userPasskeys.userId, actor.id)))
    .returning({ id: userPasskeys.id });

  if (!rows[0]) {
    throw new NotFoundError('Passkey tidak ditemukan.');
  }

  return { deleted: true };
}
