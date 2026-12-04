import { and, eq, gt, isNull } from 'drizzle-orm';
import type { AuthUser, LoginRequest, RegisterRequest } from '@event-platform/shared';
import { db } from '../../db/client';
import { authSessions, users } from '../../db/schema';
import { ConflictError, UnauthorizedError } from '../../lib/app-error';
import { SESSION_TTL_MS } from '../../lib/cookies';
import { generateOpaqueToken, hashPassword, sha256Hex, verifyPassword } from '../../lib/crypto';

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

export async function loginUser(
  input: LoginRequest,
  meta: SessionMeta,
): Promise<{ user: AuthUser; token: string }> {
  const rows = await db.select().from(users).where(eq(users.email, input.email)).limit(1);

  const user = rows[0];

  if (!user) {
    throw new UnauthorizedError('Email atau password salah.');
  }

  const validPassword = await verifyPassword(user.passwordHash, input.password);

  if (!validPassword) {
    throw new UnauthorizedError('Email atau password salah.');
  }

  const token = await createSession(user.id, meta);

  return { user: toAuthUser(user), token };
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

  return {
    ...user,
    createdAt: user.createdAt.toISOString(),
  };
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
