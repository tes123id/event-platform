import { and, desc, eq, gt, inArray, isNull, ne } from 'drizzle-orm';
import QRCode from 'qrcode';
import type {
  AuthUser,
  ChangeEmailRequest,
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginRequest,
  RegisterRequest,
  ResetPasswordRequest,
  UpdatePhoneRequest,
  UpdateProfileRequest,
} from '@event-platform/shared';
import type { Request } from 'express';
import { env, isEnvSuperAdminEmail } from '../../config/env';
import { db } from '../../db/client';
import {
  auditLogs,
  authSessions,
  passwordResetTokens,
  twoFactorChallenges,
  userProfiles,
  users,
  userVerificationCodes,
} from '../../db/schema';
import { AppError, ConflictError, UnauthorizedError } from '../../lib/app-error';
import { SESSION_TTL_MS } from '../../lib/cookies';
import {
  generateOpaqueToken,
  generateVerificationCode,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../lib/crypto';
import { sendPasswordResetEmail, sendVerificationCodeEmail } from '../../lib/mailer';
import { logger } from '../../lib/logger';
import { generateRecoveryCodes, generateTotpSecret, totpUri, verifyTotp } from '../../lib/totp';
import { normalizeWhatsAppTarget, sendWhatsAppMessage } from '../../lib/whatsapp';
import { getPlatformSettings } from '../admin/platform-settings.service';
import { createNotification } from '../notifications/notification.service';

export interface SessionMeta {
  ip?: string;
  userAgent?: string;
}

type UserRow = typeof users.$inferSelect;
type UserProfileRow = typeof userProfiles.$inferSelect;

const VERIFICATION_TTL_MS = 10 * 60_000;

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');

  if (!local || !domain) {
    return email;
  }

  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(1, local.length - visible.length))}@${domain}`;
}

export function toAuthUser(
  user: UserRow,
  profile?: Pick<UserProfileRow, 'phone' | 'phoneVerifiedAt'> | null,
): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: profile?.phone ?? null,
    emailVerified: user.emailVerifiedAt !== null,
    phoneVerified: profile?.phoneVerifiedAt != null,
    status: user.status,
    isSuperAdmin: user.isSuperAdmin,
    isEnvSuperAdmin: user.isSuperAdmin && isEnvSuperAdminEmail(user.email),
    canCreateOrganization: user.canCreateOrganization,
    maxOrganizations: user.maxOrganizations ?? null,
    maxActiveEvents: user.maxActiveEvents ?? null,
    twoFactorEnabled: user.twoFactorEnabledAt !== null,
    twoFactorEmailEnabled: user.twoFactorEmailEnabledAt !== null,
    rejectionReason: user.rejectionReason,
    suspensionReason: user.suspensionReason,
    createdAt: user.createdAt.toISOString(),
  };
}

async function getUserWithProfile(userId: string): Promise<{
  user: UserRow;
  profile: UserProfileRow | null;
} | null> {
  const rows = await db
    .select({ user: users, profile: userProfiles })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  const row = rows[0];

  return row ? { user: row.user, profile: row.profile } : null;
}

async function getAuthUserById(userId: string): Promise<AuthUser> {
  const result = await getUserWithProfile(userId);

  if (!result) {
    throw new UnauthorizedError();
  }

  return toAuthUser(result.user, result.profile);
}

async function writeVerificationCode(input: {
  userId: string;
  purpose: 'email_verify' | 'email_change' | 'phone_verify' | 'two_factor_email';
  target: string;
}): Promise<{ code: string; expiresAt: Date }> {
  const code = generateVerificationCode();
  const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);
  const purposes =
    input.purpose === 'email_verify' || input.purpose === 'email_change'
      ? (['email_verify', 'email_change'] as const)
      : ([input.purpose] as const);

  await db.transaction(async (tx) => {
    await tx
      .delete(userVerificationCodes)
      .where(
        and(
          eq(userVerificationCodes.userId, input.userId),
          inArray(userVerificationCodes.purpose, [...purposes]),
          isNull(userVerificationCodes.consumedAt),
        ),
      );
    await tx.insert(userVerificationCodes).values({
      userId: input.userId,
      purpose: input.purpose,
      target: input.target,
      codeHash: sha256Hex(code),
      expiresAt,
    });
  });

  return { code, expiresAt };
}

async function consumeVerificationCode(input: {
  userId: string;
  purpose: 'email_verify' | 'email_change' | 'phone_verify' | 'two_factor_email';
  code: string;
}): Promise<{ target: string }> {
  const rows = await db
    .select()
    .from(userVerificationCodes)
    .where(
      and(
        eq(userVerificationCodes.userId, input.userId),
        eq(userVerificationCodes.purpose, input.purpose),
        isNull(userVerificationCodes.consumedAt),
        gt(userVerificationCodes.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(userVerificationCodes.createdAt))
    .limit(1);
  const row = rows[0];

  if (!row || row.codeHash !== sha256Hex(input.code.trim())) {
    throw new AppError(
      400,
      'INVALID_VERIFICATION_CODE',
      'Kode verifikasi tidak valid atau sudah kedaluwarsa.',
    );
  }

  await db
    .update(userVerificationCodes)
    .set({ consumedAt: new Date() })
    .where(eq(userVerificationCodes.id, row.id));

  return { target: row.target };
}

export async function createSession(userId: string, meta: SessionMeta): Promise<string> {
  const token = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(authSessions).values({
    userId,
    tokenHash: sha256Hex(token),
    expiresAt,
    ip: meta.ip ?? null,
    userAgent: meta.userAgent ?? null,
  });

  return token;
}

export async function registerUser(
  input: RegisterRequest,
  meta: SessionMeta,
): Promise<{ user: AuthUser; token: string }> {
  const existingRows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);

  if (existingRows.length > 0) {
    throw new ConflictError('EMAIL_TAKEN', 'Email sudah terdaftar. Silakan gunakan email lain.');
  }

  const passwordHash = await hashPassword(input.password);
  const insertedRows = await db
    .insert(users)
    .values({
      name: input.name,
      email: input.email,
      passwordHash,
      status: 'pending',
    })
    .returning();

  const user = insertedRows[0];

  if (!user) {
    throw new Error('Gagal membuat akun.');
  }

  const token = await createSession(user.id, meta);

  const superAdminRows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.isSuperAdmin, true));

  await Promise.all(
    superAdminRows.map((superAdmin) =>
      createNotification({
        userId: superAdmin.id,
        type: 'user.registration.pending',
        title: 'Pendaftar baru menunggu moderasi',
        message: `${user.name} (${user.email}) mendaftar dan menunggu persetujuan.`,
        url: '/admin/users/moderation',
      }),
    ),
  );

  return { user: toAuthUser(user), token };
}

export type LoginResult =
  | { user: AuthUser; token: string }
  | {
      requiresTwoFactor: true;
      challengeToken: string;
      method: 'totp' | 'email';
      emailHint?: string;
      emailTwoFactorAvailable: boolean;
    };

export async function loginUser(input: LoginRequest, meta: SessionMeta): Promise<LoginResult> {
  const rows = await db
    .select({ user: users, profile: userProfiles })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.email, input.email))
    .limit(1);

  const row = rows[0];
  const user = row?.user;

  if (!user) {
    throw new UnauthorizedError('Email atau password salah.');
  }

  const validPassword = await verifyPassword(user.passwordHash, input.password);

  if (!validPassword) {
    throw new UnauthorizedError('Email atau password salah.');
  }

  if (user.twoFactorEnabledAt || user.twoFactorEmailEnabledAt) {
    const method: 'totp' | 'email' = user.twoFactorEnabledAt ? 'totp' : 'email';
    const challengeToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    let codeHash: string | null = null;
    let lastSentAt: Date | null = null;

    if (method === 'email') {
      const code = generateVerificationCode();
      codeHash = sha256Hex(code);
      lastSentAt = new Date();
      const sent = await sendVerificationCodeEmail({
        to: user.email,
        name: user.name,
        code,
        purpose: 'two_factor_login',
      });

      if (!sent) {
        throw new AppError(
          502,
          'EMAIL_DELIVERY_FAILED',
          'Kode verifikasi email 2FA tidak dapat dikirim. Hubungi administrator.',
        );
      }
    }

    await db.insert(twoFactorChallenges).values({
      userId: user.id,
      tokenHash: sha256Hex(challengeToken),
      method,
      codeHash,
      lastSentAt,
      expiresAt,
    });

    return {
      requiresTwoFactor: true,
      challengeToken,
      method,
      ...(method === 'email' ? { emailHint: maskEmail(user.email) } : {}),
      emailTwoFactorAvailable: user.twoFactorEmailEnabledAt !== null,
    };
  }

  const token = await createSession(user.id, meta);

  return { user: toAuthUser(user, row.profile), token };
}

export async function sendTwoFactorLoginEmail(
  challengeToken: string,
  request: Request,
): Promise<{ emailHint: string }> {
  const rows = await db
    .select({ challenge: twoFactorChallenges, user: users })
    .from(twoFactorChallenges)
    .innerJoin(users, eq(twoFactorChallenges.userId, users.id))
    .where(
      and(
        eq(twoFactorChallenges.tokenHash, sha256Hex(challengeToken)),
        isNull(twoFactorChallenges.consumedAt),
        gt(twoFactorChallenges.expiresAt, new Date()),
      ),
    )
    .limit(1);
  const row = rows[0];

  if (!row) {
    throw new UnauthorizedError('Sesi verifikasi 2FA tidak valid atau sudah kedaluwarsa.');
  }
  if (!row.user.twoFactorEmailEnabledAt) {
    throw new ConflictError('EMAIL_2FA_NOT_ENABLED', 'Verifikasi email 2FA belum aktif.');
  }

  const code = generateVerificationCode();
  await db
    .update(twoFactorChallenges)
    .set({
      method: 'email',
      codeHash: sha256Hex(code),
      lastSentAt: new Date(),
    })
    .where(eq(twoFactorChallenges.id, row.challenge.id));

  const sent = await sendVerificationCodeEmail({
    to: row.user.email,
    name: row.user.name,
    code,
    purpose: 'two_factor_login',
  });

  if (!sent) {
    throw new AppError(
      502,
      'EMAIL_DELIVERY_FAILED',
      'Kode verifikasi tidak dapat dikirim ke email. Coba lagi nanti.',
    );
  }

  await db.insert(auditLogs).values({
    actorId: row.user.id,
    organizationId: null,
    entityType: 'user',
    entityId: row.user.id,
    action: 'user.two_factor.email_sent',
    afterData: { method: 'email', ip: request.ip ?? null },
    ip: request.ip ?? null,
    userAgent: request.get('user-agent') ?? null,
  });

  return { emailHint: maskEmail(row.user.email) };
}

export async function verifyTwoFactorLogin(
  challengeToken: string,
  code: string,
  meta: SessionMeta,
  request: Request,
): Promise<{ user: AuthUser; token: string }> {
  const rows = await db
    .select({ challenge: twoFactorChallenges, user: users })
    .from(twoFactorChallenges)
    .innerJoin(users, eq(twoFactorChallenges.userId, users.id))
    .where(
      and(
        eq(twoFactorChallenges.tokenHash, sha256Hex(challengeToken)),
        isNull(twoFactorChallenges.consumedAt),
        gt(twoFactorChallenges.expiresAt, new Date()),
      ),
    )
    .limit(1);
  const row = rows[0];

  if (!row) {
    throw new UnauthorizedError('Sesi verifikasi 2FA tidak valid atau sudah kedaluwarsa.');
  }

  if (
    !row.user.twoFactorSecret &&
    !row.user.twoFactorEnabledAt &&
    !row.user.twoFactorEmailEnabledAt
  ) {
    throw new UnauthorizedError('Sesi verifikasi 2FA tidak valid atau sudah kedaluwarsa.');
  }

  const normalizedCode = code.trim();
  const recoveryHash = sha256Hex(normalizedCode.toUpperCase());
  const usedRecovery =
    row.user.twoFactorEnabledAt !== null &&
    row.user.twoFactorRecoveryCodeHashes.includes(recoveryHash);
  const validTotp =
    Boolean(row.user.twoFactorSecret && row.user.twoFactorEnabledAt) &&
    verifyTotp(row.user.twoFactorSecret!, normalizedCode);
  const validEmailCode =
    row.challenge.codeHash !== null && row.challenge.codeHash === sha256Hex(normalizedCode);

  if (!validTotp && !usedRecovery && !validEmailCode) {
    throw new UnauthorizedError('Kode verifikasi tidak valid.');
  }

  const now = new Date();
  const method = validEmailCode ? 'email' : usedRecovery ? 'recovery_code' : 'totp';

  await db.transaction(async (tx) => {
    await tx
      .update(twoFactorChallenges)
      .set({ consumedAt: now })
      .where(eq(twoFactorChallenges.id, row.challenge.id));

    if (usedRecovery) {
      await tx
        .update(users)
        .set({
          twoFactorRecoveryCodeHashes: row.user.twoFactorRecoveryCodeHashes.filter(
            (hash) => hash !== recoveryHash,
          ),
          updatedAt: now,
        })
        .where(eq(users.id, row.user.id));
    }

    await tx.insert(auditLogs).values({
      actorId: row.user.id,
      organizationId: null,
      entityType: 'user',
      entityId: row.user.id,
      action: 'user.two_factor.login',
      afterData: { method },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  const token = await createSession(row.user.id, meta);
  const result = await getUserWithProfile(row.user.id);

  if (!result) {
    throw new UnauthorizedError();
  }

  return {
    user: toAuthUser(result.user, result.profile),
    token,
  };
}

export async function startTwoFactorSetup(actor: AuthUser): Promise<{
  secret: string;
  otpauthUrl: string;
  qrImageDataUrl: string;
}> {
  const rows = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
  const user = rows[0];

  if (!user) {
    throw new UnauthorizedError();
  }
  if (user.twoFactorEnabledAt) {
    throw new ConflictError('TWO_FACTOR_ALREADY_ENABLED', '2FA sudah aktif.');
  }

  const secret = generateTotpSecret();
  await db
    .update(users)
    .set({ twoFactorSecret: secret, updatedAt: new Date() })
    .where(eq(users.id, user.id));

  const settings = await getPlatformSettings();
  const otpauthUrl = totpUri(secret, user.email, settings.platformName);
  const qrImageDataUrl = await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 260 });

  return { secret, otpauthUrl, qrImageDataUrl };
}

export async function enableTwoFactor(
  actor: AuthUser,
  code: string,
  request: Request,
): Promise<{ recoveryCodes: string[] }> {
  const rows = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
  const user = rows[0];

  if (!user?.twoFactorSecret) {
    throw new ConflictError('TWO_FACTOR_SETUP_MISSING', 'Mulai pengaturan 2FA terlebih dahulu.');
  }
  if (user.twoFactorEnabledAt) {
    throw new ConflictError('TWO_FACTOR_ALREADY_ENABLED', '2FA sudah aktif.');
  }
  if (!verifyTotp(user.twoFactorSecret, code)) {
    throw new AppError(400, 'INVALID_2FA_CODE', 'Kode 2FA tidak valid.');
  }

  const recoveryCodes = generateRecoveryCodes();
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        twoFactorEnabledAt: now,
        twoFactorRecoveryCodeHashes: recoveryCodes.map((recoveryCode) => sha256Hex(recoveryCode)),
        updatedAt: now,
      })
      .where(eq(users.id, user.id));

    await tx.insert(auditLogs).values({
      actorId: user.id,
      organizationId: null,
      entityType: 'user',
      entityId: user.id,
      action: 'user.two_factor.enable',
      afterData: { recoveryCodes: recoveryCodes.length },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  return { recoveryCodes };
}

export async function disableTwoFactor(
  actor: AuthUser,
  password: string,
  code: string,
  request: Request,
): Promise<void> {
  const rows = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
  const user = rows[0];

  if (!user || !user.twoFactorEnabledAt || !user.twoFactorSecret) {
    throw new ConflictError('TWO_FACTOR_NOT_ENABLED', '2FA belum aktif.');
  }
  if (!(await verifyPassword(user.passwordHash, password))) {
    throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Password saat ini salah.');
  }

  const recoveryHash = sha256Hex(code.trim().toUpperCase());
  const validCode =
    verifyTotp(user.twoFactorSecret, code) ||
    user.twoFactorRecoveryCodeHashes.includes(recoveryHash);

  if (!validCode) {
    throw new AppError(400, 'INVALID_2FA_CODE', 'Kode 2FA tidak valid.');
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        twoFactorSecret: null,
        twoFactorEnabledAt: null,
        twoFactorRecoveryCodeHashes: [],
        updatedAt: now,
      })
      .where(eq(users.id, user.id));

    await tx.insert(auditLogs).values({
      actorId: user.id,
      organizationId: null,
      entityType: 'user',
      entityId: user.id,
      action: 'user.two_factor.disable',
      afterData: { enabled: false },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });
}

export async function getSessionUser(token: string | undefined): Promise<AuthUser | null> {
  if (!token) {
    return null;
  }

  const rows = await db
    .select({
      sessionId: authSessions.id,
      lastUsedAt: authSessions.lastUsedAt,
      id: users.id,
      name: users.name,
      email: users.email,
      phone: userProfiles.phone,
      phoneVerifiedAt: userProfiles.phoneVerifiedAt,
      emailVerifiedAt: users.emailVerifiedAt,
      status: users.status,
      isSuperAdmin: users.isSuperAdmin,
      canCreateOrganization: users.canCreateOrganization,
      maxOrganizations: users.maxOrganizations,
      maxActiveEvents: users.maxActiveEvents,
      twoFactorEnabled: users.twoFactorEnabledAt,
      twoFactorEmailEnabled: users.twoFactorEmailEnabledAt,
      rejectionReason: users.rejectionReason,
      suspensionReason: users.suspensionReason,
      createdAt: users.createdAt,
    })
    .from(authSessions)
    .innerJoin(users, eq(authSessions.userId, users.id))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(
      and(
        eq(authSessions.tokenHash, sha256Hex(token)),
        isNull(authSessions.revokedAt),
        gt(authSessions.expiresAt, new Date()),
      ),
    )
    .limit(1);

  const user = rows[0];

  if (!user) {
    return null;
  }

  const {
    twoFactorEnabled,
    twoFactorEmailEnabled,
    emailVerifiedAt,
    phoneVerifiedAt,
    sessionId,
    lastUsedAt,
    ...rest
  } = user;

  const now = new Date();
  const idleTimeoutMs = env.SESSION_IDLE_TIMEOUT_MINUTES * 60_000;
  const idleMs = now.getTime() - lastUsedAt.getTime();

  if (idleMs > idleTimeoutMs) {
    await db.update(authSessions).set({ revokedAt: now }).where(eq(authSessions.id, sessionId));
    return null;
  }

  // Throttle last-used updates to avoid a write on every API request.
  if (idleMs > 5 * 60_000) {
    await db.update(authSessions).set({ lastUsedAt: now }).where(eq(authSessions.id, sessionId));
  }

  return {
    ...rest,
    isEnvSuperAdmin: rest.isSuperAdmin && isEnvSuperAdminEmail(rest.email),
    maxOrganizations: user.maxOrganizations ?? null,
    maxActiveEvents: user.maxActiveEvents ?? null,
    emailVerified: emailVerifiedAt !== null,
    phoneVerified: phoneVerifiedAt !== null,
    twoFactorEnabled: twoFactorEnabled !== null,
    twoFactorEmailEnabled: twoFactorEmailEnabled !== null,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function updateProfile(
  actor: AuthUser,
  input: UpdateProfileRequest,
  request: Request,
): Promise<AuthUser> {
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.update(users).set({ name: input.name, updatedAt: now }).where(eq(users.id, actor.id));

    await tx.insert(auditLogs).values({
      actorId: actor.id,
      organizationId: null,
      entityType: 'user',
      entityId: actor.id,
      action: 'user.profile.update',
      afterData: { name: input.name },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  return getAuthUserById(actor.id);
}

export async function requestEmailVerification(
  actor: AuthUser,
  input: ChangeEmailRequest,
  request: Request,
): Promise<{ email: string; purpose: 'email_verify' | 'email_change'; sent: boolean }> {
  const result = await getUserWithProfile(actor.id);

  if (!result) {
    throw new UnauthorizedError();
  }

  if (!(await verifyPassword(result.user.passwordHash, input.password))) {
    throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Password saat ini salah.');
  }

  const target = input.email.trim().toLowerCase();
  const changingEmail = target !== result.user.email.toLowerCase();
  const purpose = changingEmail ? 'email_change' : 'email_verify';

  if (!changingEmail && result.user.emailVerifiedAt !== null) {
    throw new ConflictError('EMAIL_ALREADY_VERIFIED', 'Email sudah diverifikasi.');
  }

  if (changingEmail) {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, target), ne(users.id, actor.id)))
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictError('EMAIL_TAKEN', 'Email sudah digunakan akun lain.');
    }
  }

  const { code, expiresAt } = await writeVerificationCode({
    userId: actor.id,
    purpose,
    target,
  });

  const sent = await sendVerificationCodeEmail({
    to: target,
    name: result.user.name,
    code,
    purpose,
  });

  if (!sent) {
    throw new AppError(
      502,
      'EMAIL_DELIVERY_FAILED',
      'Kode verifikasi tidak dapat dikirim ke email. Coba lagi nanti.',
    );
  }

  await db.insert(auditLogs).values({
    actorId: actor.id,
    organizationId: null,
    entityType: 'user',
    entityId: actor.id,
    action: changingEmail ? 'user.email_change_request' : 'user.email_verify_request',
    afterData: { email: target, expiresAt: expiresAt.toISOString() },
    ip: request.ip ?? null,
    userAgent: request.get('user-agent') ?? null,
  });

  return { email: target, purpose, sent: true };
}

export async function verifyEmailVerification(
  actor: AuthUser,
  code: string,
  request: Request,
): Promise<AuthUser> {
  const result = await getUserWithProfile(actor.id);

  if (!result) {
    throw new UnauthorizedError();
  }

  const rows = await db
    .select()
    .from(userVerificationCodes)
    .where(
      and(
        eq(userVerificationCodes.userId, actor.id),
        inArray(userVerificationCodes.purpose, ['email_verify', 'email_change']),
        isNull(userVerificationCodes.consumedAt),
        gt(userVerificationCodes.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(userVerificationCodes.createdAt))
    .limit(1);
  const row = rows[0];

  if (!row || row.codeHash !== sha256Hex(code.trim())) {
    throw new AppError(
      400,
      'INVALID_VERIFICATION_CODE',
      'Kode verifikasi tidak valid atau sudah kedaluwarsa.',
    );
  }

  if (row.purpose === 'email_verify' && row.target !== result.user.email.toLowerCase()) {
    throw new AppError(
      400,
      'INVALID_VERIFICATION_CODE',
      'Email akun sudah berubah. Kirim ulang kode.',
    );
  }

  if (row.purpose === 'email_change') {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, row.target), ne(users.id, actor.id)))
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictError('EMAIL_TAKEN', 'Email sudah digunakan akun lain.');
    }
  }

  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(userVerificationCodes)
      .set({ consumedAt: now })
      .where(
        and(
          eq(userVerificationCodes.userId, actor.id),
          inArray(userVerificationCodes.purpose, ['email_verify', 'email_change']),
          isNull(userVerificationCodes.consumedAt),
        ),
      );

    await tx
      .update(users)
      .set({
        ...(row.purpose === 'email_change' ? { email: row.target } : {}),
        emailVerifiedAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, actor.id));

    await tx.insert(auditLogs).values({
      actorId: actor.id,
      organizationId: null,
      entityType: 'user',
      entityId: actor.id,
      action: row.purpose === 'email_change' ? 'user.email_change' : 'user.email_verify',
      afterData: { email: row.target },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  return getAuthUserById(actor.id);
}

export async function updatePhone(
  actor: AuthUser,
  input: UpdatePhoneRequest,
  request: Request,
): Promise<{ phone: string; sent: boolean; alreadyVerified: boolean }> {
  const target = normalizeWhatsAppTarget(input.phone);

  if (!target) {
    throw new AppError(400, 'INVALID_PHONE', 'Nomor WhatsApp tidak valid.');
  }

  const phone = `+${target}`;
  const result = await getUserWithProfile(actor.id);

  if (!result) {
    throw new UnauthorizedError();
  }

  if (result.profile?.phone === phone && result.profile.phoneVerifiedAt !== null) {
    return { phone, sent: true, alreadyVerified: true };
  }

  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .insert(userProfiles)
      .values({
        userId: actor.id,
        phone,
        phoneVerifiedAt: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: { phone, phoneVerifiedAt: null, updatedAt: now },
      });

    await tx.insert(auditLogs).values({
      actorId: actor.id,
      organizationId: null,
      entityType: 'user',
      entityId: actor.id,
      action: 'user.phone_update',
      afterData: { phone },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  const { code, expiresAt } = await writeVerificationCode({
    userId: actor.id,
    purpose: 'phone_verify',
    target: phone,
  });

  const sent = await sendWhatsAppMessage({
    to: phone,
    message: [
      `Halo ${result.user.name},`,
      '',
      `Kode verifikasi WhatsApp ${await platformName()}: ${code}`,
      '',
      'Kode berlaku selama 10 menit. Abaikan pesan ini jika Anda tidak memintanya.',
    ].join('\n'),
  });

  await db.insert(auditLogs).values({
    actorId: actor.id,
    organizationId: null,
    entityType: 'user',
    entityId: actor.id,
    action: 'user.phone_verify_request',
    afterData: { phone, expiresAt: expiresAt.toISOString(), sent },
    ip: request.ip ?? null,
    userAgent: request.get('user-agent') ?? null,
  });

  return { phone, sent, alreadyVerified: false };
}

export async function sendPhoneVerification(
  actor: AuthUser,
  request: Request,
): Promise<{ phone: string; sent: true }> {
  const result = await getUserWithProfile(actor.id);

  if (!result?.profile?.phone) {
    throw new AppError(400, 'PHONE_MISSING', 'Tambahkan nomor WhatsApp terlebih dahulu.');
  }
  if (result.profile.phoneVerifiedAt !== null) {
    throw new ConflictError('PHONE_ALREADY_VERIFIED', 'Nomor WhatsApp sudah diverifikasi.');
  }

  const { code, expiresAt } = await writeVerificationCode({
    userId: actor.id,
    purpose: 'phone_verify',
    target: result.profile.phone,
  });

  const sent = await sendWhatsAppMessage({
    to: result.profile.phone,
    message: [
      `Halo ${result.user.name},`,
      '',
      `Kode verifikasi WhatsApp ${await platformName()}: ${code}`,
      '',
      'Kode berlaku selama 10 menit. Abaikan pesan ini jika Anda tidak memintanya.',
    ].join('\n'),
  });

  if (!sent) {
    throw new AppError(
      502,
      'WHATSAPP_DELIVERY_FAILED',
      'Kode verifikasi tidak dapat dikirim ke WhatsApp. Pastikan integrasi WhatsApp aktif.',
    );
  }

  await db.insert(auditLogs).values({
    actorId: actor.id,
    organizationId: null,
    entityType: 'user',
    entityId: actor.id,
    action: 'user.phone_verify_request',
    afterData: { phone: result.profile.phone, expiresAt: expiresAt.toISOString() },
    ip: request.ip ?? null,
    userAgent: request.get('user-agent') ?? null,
  });

  return { phone: result.profile.phone, sent: true };
}

export async function verifyPhoneVerification(
  actor: AuthUser,
  code: string,
  request: Request,
): Promise<AuthUser> {
  const result = await getUserWithProfile(actor.id);

  if (!result?.profile?.phone) {
    throw new AppError(400, 'PHONE_MISSING', 'Tambahkan nomor WhatsApp terlebih dahulu.');
  }

  const verification = await consumeVerificationCode({
    userId: actor.id,
    purpose: 'phone_verify',
    code,
  });

  if (verification.target !== result.profile.phone) {
    throw new AppError(
      400,
      'INVALID_VERIFICATION_CODE',
      'Nomor WhatsApp sudah berubah. Kirim ulang kode.',
    );
  }

  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(userProfiles)
      .set({ phoneVerifiedAt: now, updatedAt: now })
      .where(eq(userProfiles.userId, actor.id));

    await tx.insert(auditLogs).values({
      actorId: actor.id,
      organizationId: null,
      entityType: 'user',
      entityId: actor.id,
      action: 'user.phone_verify',
      afterData: { phone: result.profile!.phone },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  return getAuthUserById(actor.id);
}

export async function sendTwoFactorEmailSetupCode(
  actor: AuthUser,
  request: Request,
): Promise<{ sent: true; emailHint: string }> {
  const result = await getUserWithProfile(actor.id);

  if (!result) {
    throw new UnauthorizedError();
  }
  if (result.user.emailVerifiedAt === null) {
    throw new ConflictError(
      'EMAIL_NOT_VERIFIED',
      'Verifikasi email terlebih dahulu sebelum mengaktifkan 2FA email.',
    );
  }
  if (result.user.twoFactorEmailEnabledAt !== null) {
    throw new ConflictError('EMAIL_2FA_ALREADY_ENABLED', 'Verifikasi email 2FA sudah aktif.');
  }

  const { code, expiresAt } = await writeVerificationCode({
    userId: actor.id,
    purpose: 'two_factor_email',
    target: result.user.email.toLowerCase(),
  });

  const sent = await sendVerificationCodeEmail({
    to: result.user.email,
    name: result.user.name,
    code,
    purpose: 'two_factor_email',
  });

  if (!sent) {
    throw new AppError(
      502,
      'EMAIL_DELIVERY_FAILED',
      'Kode verifikasi tidak dapat dikirim ke email. Coba lagi nanti.',
    );
  }

  await db.insert(auditLogs).values({
    actorId: actor.id,
    organizationId: null,
    entityType: 'user',
    entityId: actor.id,
    action: 'user.two_factor.email_setup',
    afterData: { expiresAt: expiresAt.toISOString() },
    ip: request.ip ?? null,
    userAgent: request.get('user-agent') ?? null,
  });

  return { sent: true, emailHint: maskEmail(result.user.email) };
}

export async function enableTwoFactorEmail(
  actor: AuthUser,
  code: string,
  request: Request,
): Promise<AuthUser> {
  const result = await getUserWithProfile(actor.id);

  if (!result) {
    throw new UnauthorizedError();
  }
  if (result.user.emailVerifiedAt === null) {
    throw new ConflictError(
      'EMAIL_NOT_VERIFIED',
      'Verifikasi email terlebih dahulu sebelum mengaktifkan 2FA email.',
    );
  }

  const verification = await consumeVerificationCode({
    userId: actor.id,
    purpose: 'two_factor_email',
    code,
  });

  if (verification.target !== result.user.email.toLowerCase()) {
    throw new AppError(
      400,
      'INVALID_VERIFICATION_CODE',
      'Email akun sudah berubah. Kirim ulang kode.',
    );
  }

  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ twoFactorEmailEnabledAt: now, updatedAt: now })
      .where(eq(users.id, actor.id));

    await tx.insert(auditLogs).values({
      actorId: actor.id,
      organizationId: null,
      entityType: 'user',
      entityId: actor.id,
      action: 'user.two_factor.email_enable',
      afterData: { enabled: true },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  return getAuthUserById(actor.id);
}

export async function disableTwoFactorEmail(
  actor: AuthUser,
  password: string,
  request: Request,
): Promise<AuthUser> {
  const result = await getUserWithProfile(actor.id);

  if (!result) {
    throw new UnauthorizedError();
  }
  if (result.user.twoFactorEmailEnabledAt === null) {
    throw new ConflictError('EMAIL_2FA_NOT_ENABLED', 'Verifikasi email 2FA belum aktif.');
  }
  if (!(await verifyPassword(result.user.passwordHash, password))) {
    throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Password saat ini salah.');
  }

  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ twoFactorEmailEnabledAt: null, updatedAt: now })
      .where(eq(users.id, actor.id));

    await tx.insert(auditLogs).values({
      actorId: actor.id,
      organizationId: null,
      entityType: 'user',
      entityId: actor.id,
      action: 'user.two_factor.email_disable',
      afterData: { enabled: false },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  return getAuthUserById(actor.id);
}

async function platformName(): Promise<string> {
  try {
    const settings = await getPlatformSettings();
    return settings.platformName;
  } catch {
    return 'EventPlatform';
  }
}

export async function requestPasswordReset(
  input: ForgotPasswordRequest,
  request: Request,
): Promise<void> {
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);
  const user = rows[0];

  if (!user) {
    return;
  }

  const token = generateOpaqueToken();
  const tokenHash = sha256Hex(token);
  const expiresAt = new Date(Date.now() + 60 * 60_000);

  await db.transaction(async (tx) => {
    await tx
      .delete(passwordResetTokens)
      .where(and(eq(passwordResetTokens.userId, user.id), isNull(passwordResetTokens.usedAt)));
    await tx.insert(passwordResetTokens).values({
      userId: user.id,
      tokenHash,
      expiresAt,
    });
    await tx.insert(auditLogs).values({
      actorId: null,
      organizationId: null,
      entityType: 'user',
      entityId: user.id,
      action: 'user.password_reset_request',
      afterData: { expiresAt: expiresAt.toISOString() },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  try {
    await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl: `${env.APP_URL}/reset-password?token=${encodeURIComponent(token)}`,
    });
  } catch (error) {
    // Jangan bocorkan keberadaan akun atau kegagalan email ke response.
    // Token tetap tersimpan agar admin dapat membantu lewat kanal support.
    logger.error({ err: error, email: user.email }, 'password_reset_email_failed');
  }
}

export async function resetPassword(input: ResetPasswordRequest, request: Request): Promise<void> {
  const tokenHash = sha256Hex(input.token);
  const rows = await db
    .select({ token: passwordResetTokens, user: users })
    .from(passwordResetTokens)
    .innerJoin(users, eq(passwordResetTokens.userId, users.id))
    .where(
      and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  const row = rows[0];

  if (!row) {
    throw new AppError(
      400,
      'INVALID_RESET_TOKEN',
      'Token reset password tidak valid atau sudah kedaluwarsa.',
    );
  }

  const passwordHash = await hashPassword(input.password);
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash, updatedAt: now }).where(eq(users.id, row.user.id));
    await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(eq(passwordResetTokens.id, row.token.id));
    await tx
      .update(authSessions)
      .set({ revokedAt: now })
      .where(and(eq(authSessions.userId, row.user.id), isNull(authSessions.revokedAt)));
    await tx.insert(auditLogs).values({
      actorId: row.user.id,
      organizationId: null,
      entityType: 'user',
      entityId: row.user.id,
      action: 'user.password_reset',
      afterData: { sessionsRevoked: true },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });
}

export async function verifyCurrentPassword(actor: AuthUser, password: string): Promise<void> {
  const rows = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, actor.id))
    .limit(1);
  const user = rows[0];

  if (!user) {
    throw new UnauthorizedError();
  }

  if (!(await verifyPassword(user.passwordHash, password))) {
    throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Password saat ini tidak valid.');
  }
}

export async function changePassword(
  actor: AuthUser,
  input: ChangePasswordRequest,
  currentSessionToken: string | undefined,
  request: Request,
): Promise<void> {
  const rows = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
  const user = rows[0];

  if (!user) {
    throw new UnauthorizedError();
  }

  const validCurrentPassword = await verifyPassword(user.passwordHash, input.currentPassword);
  if (!validCurrentPassword) {
    throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Password saat ini salah.');
  }

  if (await verifyPassword(user.passwordHash, input.newPassword)) {
    throw new AppError(
      400,
      'PASSWORD_UNCHANGED',
      'Password baru harus berbeda dari password saat ini.',
    );
  }

  const passwordHash = await hashPassword(input.newPassword);
  const now = new Date();
  const currentTokenHash = currentSessionToken ? sha256Hex(currentSessionToken) : null;
  const sessionConditions = [eq(authSessions.userId, user.id), isNull(authSessions.revokedAt)];

  if (currentTokenHash) {
    sessionConditions.push(ne(authSessions.tokenHash, currentTokenHash));
  }

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        passwordHash,
        mustChangePassword: false,
        updatedAt: now,
      })
      .where(eq(users.id, user.id));

    await tx
      .update(authSessions)
      .set({ revokedAt: now })
      .where(and(...sessionConditions));

    await tx
      .delete(passwordResetTokens)
      .where(and(eq(passwordResetTokens.userId, user.id), isNull(passwordResetTokens.usedAt)));

    await tx.insert(auditLogs).values({
      actorId: user.id,
      organizationId: null,
      entityType: 'user',
      entityId: user.id,
      action: 'user.password_change',
      afterData: {
        keptCurrentSession: Boolean(currentTokenHash),
        sessionsRevoked: true,
      },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });
}

export async function revokeSession(token: string | undefined): Promise<void> {
  if (!token) {
    return;
  }

  await db
    .update(authSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(authSessions.tokenHash, sha256Hex(token)), isNull(authSessions.revokedAt)));
}
