import type { OrganizationParticipant, ParticipantMergeRequest } from '@event-platform/shared';
import { and, asc, count, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import { auditLogs, participants, registrations } from '../../db/schema';
import { AppError, ConflictError, NotFoundError } from '../../lib/app-error';
import type { OrganizationAccess } from './organization.service';

interface ParticipantListQuery {
  search?: string;
  page: number;
  limit: number;
}

function ensureWritable(access: OrganizationAccess): void {
  if (access.organization.status !== 'active') {
    throw new AppError(
      403,
      access.organization.status === 'suspended'
        ? 'ORGANIZATION_SUSPENDED'
        : 'ORGANIZATION_ARCHIVED',
      'Organisasi tidak aktif sehingga data peserta tidak dapat diubah.',
    );
  }
}

function searchCondition(search?: string): SQL | undefined {
  if (!search) {
    return undefined;
  }

  const pattern = `%${search}%`;
  return or(
    ilike(participants.name, pattern),
    sql`${participants.email}::text ILIKE ${pattern}`,
    ilike(participants.phone, pattern),
    ilike(participants.institution, pattern),
  );
}

export async function listOrganizationParticipants(
  access: OrganizationAccess,
  query: ParticipantListQuery,
): Promise<{ items: OrganizationParticipant[]; total: number }> {
  const where = and(
    eq(participants.organizationId, access.organization.id),
    searchCondition(query.search),
  );
  const offset = (query.page - 1) * query.limit;

  const [rows, totalRows] = await Promise.all([
    db
      .select({
        participant: participants,
        registrationCount: sql<number>`count(${registrations.id})`,
      })
      .from(participants)
      .leftJoin(registrations, eq(registrations.participantId, participants.id))
      .where(where)
      .groupBy(participants.id)
      .orderBy(asc(participants.name))
      .limit(query.limit)
      .offset(offset),
    db.select({ count: count() }).from(participants).where(where),
  ]);

  return {
    items: rows.map((row) => ({
      id: row.participant.id,
      name: row.participant.name,
      email: row.participant.email,
      phone: row.participant.phone,
      institution: row.participant.institution,
      registrationCount: Number(row.registrationCount),
      createdAt: row.participant.createdAt.toISOString(),
    })),
    total: Number(totalRows[0]?.count ?? 0),
  };
}

export async function mergeOrganizationParticipants(
  actorId: string,
  access: OrganizationAccess,
  input: ParticipantMergeRequest,
  request?: Request,
): Promise<{ movedRegistrations: number }> {
  ensureWritable(access);

  if (input.sourceParticipantId === input.targetParticipantId) {
    throw new AppError(422, 'INVALID_MERGE', 'Peserta sumber dan tujuan harus berbeda.');
  }

  const rows = await db
    .select()
    .from(participants)
    .where(
      and(
        eq(participants.organizationId, access.organization.id),
        inArray(participants.id, [input.sourceParticipantId, input.targetParticipantId]),
      ),
    );
  const source = rows.find((row) => row.id === input.sourceParticipantId);
  const target = rows.find((row) => row.id === input.targetParticipantId);

  if (!source || !target) {
    throw new NotFoundError('Peserta tidak ditemukan pada organisasi ini.');
  }

  const registrationRows = await db
    .select({
      id: registrations.id,
      eventId: registrations.eventId,
      participantId: registrations.participantId,
    })
    .from(registrations)
    .where(inArray(registrations.participantId, [source.id, target.id]));
  const targetEventIds = new Set(
    registrationRows.filter((row) => row.participantId === target.id).map((row) => row.eventId),
  );
  const sourceRows = registrationRows.filter((row) => row.participantId === source.id);
  const conflict = sourceRows.some((row) => targetEventIds.has(row.eventId));

  if (conflict) {
    throw new ConflictError(
      'PARTICIPANT_MERGE_CONFLICT',
      'Kedua peserta memiliki registrasi pada event yang sama. Selesaikan duplikasi registrasi terlebih dahulu.',
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .update(registrations)
      .set({ participantId: target.id })
      .where(eq(registrations.participantId, source.id));

    await tx
      .update(participants)
      .set({
        email: target.email ?? source.email,
        phone: target.phone ?? source.phone,
        institution: target.institution ?? source.institution,
        updatedAt: new Date(),
      })
      .where(eq(participants.id, target.id));

    await tx.delete(participants).where(eq(participants.id, source.id));

    await tx.insert(auditLogs).values({
      actorId,
      organizationId: access.organization.id,
      entityType: 'participant',
      entityId: target.id,
      action: 'participant.merge',
      beforeData: {
        sourceParticipantId: source.id,
        targetParticipantId: target.id,
        sourceName: source.name,
        targetName: target.name,
      },
      afterData: {
        movedRegistrations: sourceRows.length,
        sourceDeleted: true,
      },
      ip: request?.ip ?? null,
      userAgent: request?.get('user-agent') ?? null,
    });
  });

  return { movedRegistrations: sourceRows.length };
}
