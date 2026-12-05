import type {
  AdminAuditLogQuery,
  AdminAuditLogResult,
  AuditLogEntry,
} from '@event-platform/shared';
import { and, count, desc, eq, gte, ilike, lt, or, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, organizations, users } from '../../db/schema';
import { parseReportRange } from '../reports/report.utils';

const MAX_EXPORT_ROWS = 10_000;

type AuditLogRow = {
  log: typeof auditLogs.$inferSelect;
  actorName: string | null;
  actorEmail: string | null;
  organizationName: string | null;
  organizationSlug: string | null;
};

function buildConditions(query: AdminAuditLogQuery) {
  const conditions = [];

  if (query.action) {
    conditions.push(ilike(auditLogs.action, `%${query.action}%`));
  }

  if (query.entityType) {
    conditions.push(eq(auditLogs.entityType, query.entityType));
  }

  if (query.organizationId) {
    conditions.push(eq(auditLogs.organizationId, query.organizationId));
  }

  if (query.search) {
    const pattern = `%${query.search}%`;
    conditions.push(
      or(
        ilike(auditLogs.action, pattern),
        ilike(auditLogs.entityType, pattern),
        ilike(auditLogs.entityId, pattern),
        ilike(users.name, pattern),
        sql`${users.email}::text ILIKE ${pattern}`,
        ilike(organizations.name, pattern),
      )!,
    );
  }

  const range = parseReportRange(query);
  if (range.start) {
    conditions.push(gte(auditLogs.createdAt, range.start));
  }
  if (range.endExclusive) {
    conditions.push(lt(auditLogs.createdAt, range.endExclusive));
  }

  return conditions.length > 0 ? and(...conditions) : undefined;
}

function toAuditLogEntry(row: AuditLogRow): AuditLogEntry {
  return {
    id: row.log.id,
    action: row.log.action,
    entityType: row.log.entityType,
    entityId: row.log.entityId,
    actor:
      row.log.actorId && row.actorName && row.actorEmail
        ? { id: row.log.actorId, name: row.actorName, email: row.actorEmail }
        : null,
    organization:
      row.log.organizationId && row.organizationName && row.organizationSlug
        ? {
            id: row.log.organizationId,
            name: row.organizationName,
            slug: row.organizationSlug,
          }
        : null,
    beforeData: row.log.beforeData,
    afterData: row.log.afterData,
    ip: row.log.ip,
    userAgent: row.log.userAgent,
    createdAt: row.log.createdAt.toISOString(),
  };
}

export async function listAdminAuditLogs(query: AdminAuditLogQuery): Promise<AdminAuditLogResult> {
  const where = buildConditions(query);
  const offset = (query.page - 1) * query.limit;

  const [rows, totalRows] = await Promise.all([
    db
      .select({
        log: auditLogs,
        actorName: users.name,
        actorEmail: users.email,
        organizationName: organizations.name,
        organizationSlug: organizations.slug,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorId, users.id))
      .leftJoin(organizations, eq(auditLogs.organizationId, organizations.id))
      .where(where)
      .orderBy(desc(auditLogs.createdAt))
      .limit(query.limit)
      .offset(offset),
    db
      .select({ count: count() })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorId, users.id))
      .leftJoin(organizations, eq(auditLogs.organizationId, organizations.id))
      .where(where),
  ]);

  const total = Number(totalRows[0]?.count ?? 0);

  return {
    items: rows.map(toAuditLogEntry),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function listAdminAuditLogsForExport(
  query: AdminAuditLogQuery,
): Promise<AuditLogEntry[]> {
  const rows = await db
    .select({
      log: auditLogs,
      actorName: users.name,
      actorEmail: users.email,
      organizationName: organizations.name,
      organizationSlug: organizations.slug,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.actorId, users.id))
    .leftJoin(organizations, eq(auditLogs.organizationId, organizations.id))
    .where(buildConditions(query))
    .orderBy(desc(auditLogs.createdAt))
    .limit(MAX_EXPORT_ROWS);

  return rows.map(toAuditLogEntry);
}
