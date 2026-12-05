import { and, eq, gt, isNull, ne } from 'drizzle-orm';
import QRCode from 'qrcode';
import type {
  AuthUser,
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginRequest,
  RegisterRequest,
  ResetPasswordRequest,
} from '@event-platform/shared';
import type { Request } from 'express';
import { env } from '../../config/env';
import { db } from '../../db/client';
import {
  auditLogs,
  authSessions,
  passwordResetTokens,
  twoFactorChallenges,
  users,
} from '../../db/schema';
import { AppError, ConflictError, UnauthorizedError } from '../../lib/app-error';
import { SESSION_TTL_MS } from '../../lib/cookies';
import { generateOpaqueToken, hashPassword, sha256Hex, verifyPassword } from '../../lib/crypto';
import { sendPasswordResetEmail } from '../../lib/mailer';
import { logger } from '../../lib/logger';
import { generateRecoveryCodes, generateTotpSecret, totpUri, verifyTotp } from '../../lib/totp';
import { getPlatformSettings } from '../admin/platform-settings.service';

interface SessionMeta {
  ip?: string;
  userAgent?: string;
}

type UserRow = typeof users.$inferSelect;

export function toAuthUser(user: UserRow): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    status: user.status,
    isSuperAdmin: user.isSuperAdmin,
    canCreateOrganization: user.canCreateOrganization,
    twoFactorEnabled: user.twoFactorEnabledAt !== null,
    rejectionReason: user.rejectionReason,
    suspensionReason: user.suspensionReason,
    createdAt: user.createdAt.toISOString(),
  };
}

async function createSession(userId: string, meta: SessionMeta): Promise<string> {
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

  return { user: toAuthUser(user), token };
}

export type LoginResult =
  { user: AuthUser; token: string } | { requiresTwoFactor: true; challengeToken: string };

export async function loginUser(input: LoginRequest, meta: SessionMeta): Promise<LoginResult> {
  const rows = await db.select().from(users).where(eq(users.email, input.email)).limit(1);

  const user = rows[0];

  if (!user) {
    throw new UnauthorizedError('Email atau password salah.');
  }

  const validPassword = await verifyPassword(user.passwordHash, input.password);

  if (!validPassword) {
    throw new UnauthorizedError('Email atau password salah.');
  }

  if (user.isSuperAdmin && user.twoFactorEnabledAt) {
    const challengeToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + 5 * 60_000);

    await db.insert(twoFactorChallenges).values({
      userId: user.id,
      tokenHash: sha256Hex(challengeToken),
      expiresAt,
    });

    return { requiresTwoFactor: true, challengeToken };
  }

  const token = await createSession(user.id, meta);

  return { user: toAuthUser(user), token };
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

  if (!row || !row.user.twoFactorSecret || !row.user.twoFactorEnabledAt) {
    throw new UnauthorizedError('Sesi verifikasi 2FA tidak valid atau sudah kedaluwarsa.');
  }

  const recoveryHash = sha256Hex(code.trim().toUpperCase());
  const usedRecovery = row.user.twoFactorRecoveryCodeHashes.includes(recoveryHash);
  const validCode = verifyTotp(row.user.twoFactorSecret, code) || usedRecovery;

  if (!validCode) {
    throw new UnauthorizedError('Kode 2FA tidak valid.');
  }

  const now = new Date();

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
      afterData: { method: usedRecovery ? 'recovery_code' : 'totp' },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  const token = await createSession(row.user.id, meta);

  return {
    user: toAuthUser({
      ...row.user,
      twoFactorRecoveryCodeHashes: row.user.twoFactorRecoveryCodeHashes,
    }),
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
      id: users.id,
      name: users.name,
      email: users.email,
      status: users.status,
      isSuperAdmin: users.isSuperAdmin,
      canCreateOrganization: users.canCreateOrganization,
      twoFactorEnabled: users.twoFactorEnabledAt,
      rejectionReason: users.rejectionReason,
      suspensionReason: users.suspensionReason,
      createdAt: users.createdAt,
    })
    .from(authSessions)
    .innerJoin(users, eq(authSessions.userId, users.id))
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

  const { twoFactorEnabled, ...rest } = user;

  return {
    ...rest,
    twoFactorEnabled: twoFactorEnabled !== null,
    createdAt: user.createdAt.toISOString(),
  };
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
