import type {
  AuthUser,
  CreateCustomFieldRequest,
  EventCustomField,
  UpdateCustomFieldRequest,
} from '@event-platform/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import { auditLogs, eventCustomFields } from '../../db/schema';
import { AppError, ConflictError, NotFoundError } from '../../lib/app-error';
import { ensureEventWritable, eventAuditValues, type EventAccess } from './event.service';
import { toEventCustomField } from './event.mappers';

type CustomFieldRow = typeof eventCustomFields.$inferSelect;

function validateOptions(fieldType: string, options: string[] | undefined): void {
  if ((fieldType === 'select' || fieldType === 'radio') && (!options || options.length === 0)) {
    throw new AppError(
      422,
      'FIELD_OPTIONS_REQUIRED',
      'Field select/radio membutuhkan minimal satu opsi.',
    );
  }
}

async function findField(eventId: string, fieldId: string): Promise<CustomFieldRow> {
  const rows = await db
    .select()
    .from(eventCustomFields)
    .where(and(eq(eventCustomFields.id, fieldId), eq(eventCustomFields.eventId, eventId)))
    .limit(1);
  const field = rows[0];

  if (!field) {
    throw new NotFoundError('Custom field tidak ditemukan.');
  }

  return field;
}

export async function listEventCustomFields(eventId: string): Promise<EventCustomField[]> {
  const rows = await db
    .select()
    .from(eventCustomFields)
    .where(eq(eventCustomFields.eventId, eventId))
    .orderBy(asc(eventCustomFields.sortOrder), asc(eventCustomFields.createdAt));

  return rows.map(toEventCustomField);
}

export async function createEventCustomField(
  actor: AuthUser,
  access: EventAccess,
  input: CreateCustomFieldRequest,
  request?: Request,
): Promise<EventCustomField> {
  ensureEventWritable(access);
  validateOptions(input.fieldType, input.options);

  const existingRows = await db
    .select({ id: eventCustomFields.id })
    .from(eventCustomFields)
    .where(
      and(
        eq(eventCustomFields.eventId, access.event.id),
        eq(eventCustomFields.fieldKey, input.fieldKey),
      ),
    )
    .limit(1);

  if (existingRows.length > 0) {
    throw new ConflictError('FIELD_KEY_TAKEN', 'Field key sudah digunakan pada event ini.');
  }

  const maxRows = await db
    .select({
      max: sql<number>`coalesce(max(${eventCustomFields.sortOrder}), 0)`,
    })
    .from(eventCustomFields)
    .where(eq(eventCustomFields.eventId, access.event.id));
  const nextOrder = input.sortOrder ?? Number(maxRows[0]?.max ?? 0) + 1;

  const created = await db.transaction(async (tx) => {
    const rows = await tx
      .insert(eventCustomFields)
      .values({
        eventId: access.event.id,
        label: input.label,
        fieldKey: input.fieldKey,
        fieldType: input.fieldType,
        options: input.options ?? [],
        isRequired: input.isRequired,
        sortOrder: nextOrder,
      })
      .returning();
    const field = rows[0];

    if (!field) {
      throw new Error('Gagal membuat custom field.');
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_custom_field',
        entityId: field.id,
        action: 'event.custom_field.create',
        afterData: {
          label: field.label,
          fieldKey: field.fieldKey,
          fieldType: field.fieldType,
        },
        request,
      }),
    );

    return field;
  });

  return toEventCustomField(created);
}

export async function updateEventCustomField(
  actor: AuthUser,
  access: EventAccess,
  fieldId: string,
  input: UpdateCustomFieldRequest,
  request?: Request,
): Promise<EventCustomField> {
  ensureEventWritable(access);

  const field = await findField(access.event.id, fieldId);

  if (!field.isActive) {
    throw new ConflictError('FIELD_ARCHIVED', 'Custom field sudah diarsipkan.');
  }

  const nextType = input.fieldType ?? field.fieldType;
  const nextOptions = input.options ?? field.options;
  validateOptions(nextType, nextOptions);

  if (input.fieldKey !== undefined && input.fieldKey !== field.fieldKey) {
    const existingRows = await db
      .select({ id: eventCustomFields.id })
      .from(eventCustomFields)
      .where(
        and(
          eq(eventCustomFields.eventId, access.event.id),
          eq(eventCustomFields.fieldKey, input.fieldKey),
        ),
      )
      .limit(1);

    if (existingRows.length > 0) {
      throw new ConflictError('FIELD_KEY_TAKEN', 'Field key sudah digunakan pada event ini.');
    }
  }

  const update: Partial<CustomFieldRow> = {
    updatedAt: new Date(),
  };

  if (input.label !== undefined) update.label = input.label;
  if (input.fieldKey !== undefined) update.fieldKey = input.fieldKey;
  if (input.fieldType !== undefined) update.fieldType = input.fieldType;
  if (input.options !== undefined) update.options = input.options;
  if (input.isRequired !== undefined) update.isRequired = input.isRequired;
  if (input.sortOrder !== undefined) update.sortOrder = input.sortOrder;

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(eventCustomFields)
      .set(update)
      .where(eq(eventCustomFields.id, field.id))
      .returning();
    const updatedField = rows[0];

    if (!updatedField) {
      throw new NotFoundError('Custom field tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_custom_field',
        entityId: updatedField.id,
        action: 'event.custom_field.update',
        beforeData: {
          label: field.label,
          fieldKey: field.fieldKey,
          fieldType: field.fieldType,
        },
        afterData: {
          label: updatedField.label,
          fieldKey: updatedField.fieldKey,
          fieldType: updatedField.fieldType,
        },
        request,
      }),
    );

    return updatedField;
  });

  return toEventCustomField(updated);
}

export async function archiveEventCustomField(
  actor: AuthUser,
  access: EventAccess,
  fieldId: string,
  request?: Request,
): Promise<EventCustomField> {
  ensureEventWritable(access);

  const field = await findField(access.event.id, fieldId);

  if (!field.isActive) {
    throw new ConflictError('FIELD_ARCHIVED', 'Custom field sudah diarsipkan.');
  }

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(eventCustomFields)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(eventCustomFields.id, field.id))
      .returning();
    const archived = rows[0];

    if (!archived) {
      throw new NotFoundError('Custom field tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_custom_field',
        entityId: archived.id,
        action: 'event.custom_field.archive',
        beforeData: { isActive: true, fieldKey: field.fieldKey },
        afterData: { isActive: false, fieldKey: field.fieldKey },
        request,
      }),
    );

    return archived;
  });

  return toEventCustomField(updated);
}
