import type { Request } from 'express';
import { db } from '../db/client';
import { auditLogs } from '../db/schema';

interface AuditLogInput {
  actorId?: string | null;
  organizationId?: string | null;
  entityType: string;
  entityId: string;
  action: string;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  request?: Request;
}

export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  await db.insert(auditLogs).values({
    actorId: input.actorId ?? null,
    organizationId: input.organizationId ?? null,
    entityType: input.entityType,
    entityId: input.entityId,
    action: input.action,
    beforeData: input.beforeData ?? null,
    afterData: input.afterData ?? null,
    ip: input.request?.ip ?? null,
    userAgent: input.request?.get('user-agent') ?? null,
  });
}
