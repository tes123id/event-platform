import { eq } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import { auditLogs, organizations, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const notificationMocks = vi.hoisted(() => ({
  emails: [] as string[],
  whatsappTargets: [] as string[],
}));

vi.mock('../src/lib/mailer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/mailer')>();

  return {
    ...actual,
    sendRegistrationStatusEmail: vi.fn(async (input: { to: string }): Promise<boolean> => {
      notificationMocks.emails.push(input.to);
      return true;
    }),
  };
});

vi.mock('../src/lib/whatsapp', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/whatsapp')>();

  return {
    ...actual,
    sendWhatsAppMessage: vi.fn(async (input: { to: string }): Promise<boolean> => {
      notificationMocks.whatsappTargets.push(input.to);
      return true;
    }),
  };
});

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const ownerEmail = `reg-owner-${suffix}@example.com`;
const ownerAgent = request.agent(app);

let organizationId: string | undefined;
let eventId: string | undefined;
let userId: string | undefined;
let confirmedRegistrationId: string | undefined;
let confirmedToken: string | undefined;
let pendingRegistrationId: string | undefined;

beforeEach(() => {
  notificationMocks.emails.length = 0;
  notificationMocks.whatsappTargets.length = 0;
});

async function login() {
  const response = await ownerAgent
    .post('/api/v1/auth/login')
    .send({ email: ownerEmail, password });
  expect(response.status).toBe(200);
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values({
      name: 'REG Owner',
      email: ownerEmail,
      passwordHash,
      status: 'approved',
      approvedAt: new Date(),
      canCreateOrganization: true,
    })
    .returning();
  userId = created[0]?.id;
  expect(userId).toBeTruthy();
  await login();

  const organization = await ownerAgent.post('/api/v1/organizations').send({
    name: 'REG Registration Organization',
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;

  const event = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
    name: 'REG Registration Event',
    locationType: 'physical',
    locationName: 'Aula REG',
    timezone: 'Asia/Jakarta',
    startsAt: '2027-08-01T02:00:00.000Z',
    endsAt: '2027-08-01T08:00:00.000Z',
    capacity: 100,
    registrationType: 'closed',
    registrationApprovalMode: 'manual_approval',
    visibility: 'private',
  });
  expect(event.status).toBe(201);
  eventId = event.body.data.event.id;

  const session = await ownerAgent.post(`/api/v1/events/${eventId}/sessions`).send({
    name: 'Session REG',
    startsAt: '2027-08-01T02:30:00.000Z',
    endsAt: '2027-08-01T04:00:00.000Z',
  });
  expect(session.status).toBe(201);

  const publish = await ownerAgent.post(`/api/v1/events/${eventId}/publish`);
  expect(publish.status).toBe(200);
});

afterAll(async () => {
  if (organizationId) {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  }
  if (userId) {
    await db.delete(users).where(eq(users.id, userId));
  }
  await pool.end();
});

describe('participants, registrations, QR, and import', () => {
  it('creates a confirmed manual registration with QR', async () => {
    const response = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
      name: 'Peserta Confirmed',
      email: `confirmed-${suffix}@example.com`,
      phone: '081234567890',
      institution: 'Institusi REG',
      status: 'confirmed',
    });

    expect(response.status).toBe(201);
    expect(response.body.data.registration).toMatchObject({
      participantName: 'Peserta Confirmed',
      status: 'confirmed',
      qrActive: true,
    });
    expect(response.body.data.registration.registrationNumber).toContain('REG');

    confirmedRegistrationId = response.body.data.registration.id;
  });

  it('creates a manual registration without email or phone and still issues a QR', async () => {
    const response = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
      name: 'Tanpa Kontak',
      email: '',
      phone: '   ',
      status: 'confirmed',
    });

    expect(response.status).toBe(201);
    expect(response.body.data.registration).toMatchObject({
      participantName: 'Tanpa Kontak',
      participantEmail: null,
      participantPhone: null,
      status: 'confirmed',
      qrActive: true,
    });
    expect(notificationMocks.emails).toHaveLength(0);
    expect(notificationMocks.whatsappTargets).toHaveLength(0);

    const qr = await ownerAgent.get(
      `/api/v1/events/${eventId}/registrations/${response.body.data.registration.id}/qr`,
    );
    expect(qr.status).toBe(200);
    expect(qr.body.data.qr.qrImageDataUrl).toContain('data:image/png;base64,');
    expect(qr.body.data.qr.ticketUrl).toContain('/q/');
  });

  it('sends ticket notifications by default and skips them when sendTicket is false', async () => {
    const silentEmail = `silent-${suffix}@example.com`;
    const silentPhone = '081200009991';
    const silent = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
      name: 'Tanpa Kirim Tiket',
      email: silentEmail,
      phone: silentPhone,
      status: 'confirmed',
      sendTicket: false,
    });

    expect(silent.status).toBe(201);
    expect(silent.body.data.registration.qrActive).toBe(true);
    expect(notificationMocks.emails).not.toContain(silentEmail);
    expect(notificationMocks.whatsappTargets).not.toContain(silentPhone);

    const sentEmail = `sent-${suffix}@example.com`;
    const sentPhone = '081200009992';
    const sent = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
      name: 'Kirim Tiket Default',
      email: sentEmail,
      phone: sentPhone,
      status: 'confirmed',
    });

    expect(sent.status).toBe(201);
    expect(notificationMocks.emails).toContain(sentEmail);
    expect(notificationMocks.whatsappTargets).toContain(sentPhone);
  });

  it('rejects duplicate email registration on the same event', async () => {
    const response = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
      name: 'Duplikat',
      email: `confirmed-${suffix}@example.com`,
      phone: '0899999999',
      status: 'confirmed',
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DUPLICATE_REGISTRATION');
  });

  it('creates a pending registration without a QR, then approves it', async () => {
    const pending = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
      name: 'Peserta Pending',
      email: `pending-${suffix}@example.com`,
      phone: '081234567891',
      status: 'pending',
    });

    expect(pending.status).toBe(201);
    expect(pending.body.data.registration.qrActive).toBe(false);
    pendingRegistrationId = pending.body.data.registration.id;

    const approve = await ownerAgent.post(
      `/api/v1/events/${eventId}/registrations/${pendingRegistrationId}/approve`,
    );
    expect(approve.status).toBe(200);
    expect(approve.body.data.registration.qrActive).toBe(true);
  });

  it('bulk approves and rejects pending registrations', async () => {
    const first = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
      name: 'Bulk Pending A',
      email: `bulk-a-${suffix}@example.com`,
      status: 'pending',
    });
    const second = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
      name: 'Bulk Pending B',
      email: `bulk-b-${suffix}@example.com`,
      status: 'pending',
    });
    const third = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
      name: 'Bulk Pending C',
      email: `bulk-c-${suffix}@example.com`,
      status: 'pending',
    });

    const approve = await ownerAgent
      .post(`/api/v1/events/${eventId}/registrations/bulk-approve`)
      .send({
        registrationIds: [
          first.body.data.registration.id,
          second.body.data.registration.id,
          pendingRegistrationId,
        ],
      });

    expect(approve.status).toBe(200);
    expect(approve.body.data.result).toMatchObject({
      requested: 3,
      updated: 2,
      skipped: 1,
      failed: 0,
    });

    const reject = await ownerAgent
      .post(`/api/v1/events/${eventId}/registrations/bulk-reject`)
      .send({
        registrationIds: [third.body.data.registration.id],
        reason: 'Kuota sesi sudah penuh',
      });

    expect(reject.status).toBe(200);
    expect(reject.body.data.result).toMatchObject({
      requested: 1,
      updated: 1,
      skipped: 0,
      failed: 0,
    });

    const rejected = await ownerAgent.get(
      `/api/v1/events/${eventId}/registrations/${third.body.data.registration.id}`,
    );
    expect(rejected.body.data.registration).toMatchObject({
      status: 'rejected',
      rejectionReason: 'Kuota sesi sudah penuh',
    });
  });

  it('returns registration detail and an active QR ticket', async () => {
    const detail = await ownerAgent.get(
      `/api/v1/events/${eventId}/registrations/${confirmedRegistrationId}`,
    );
    expect(detail.status).toBe(200);
    expect(detail.body.data.registration.answers).toEqual([]);

    const qr = await ownerAgent.get(
      `/api/v1/events/${eventId}/registrations/${confirmedRegistrationId}/qr`,
    );
    expect(qr.status).toBe(200);
    expect(qr.body.data.qr.qrImageDataUrl).toContain('data:image/png;base64,');
    expect(qr.body.data.qr.ticketUrl).toContain('/q/');

    confirmedToken = (qr.body.data.qr.ticketUrl as string).split('/q/')[1];
    expect(confirmedToken).toBeTruthy();

    const ticket = await request(app).get(`/api/v1/public/tickets/${confirmedToken}`);
    expect(ticket.status).toBe(200);
    expect(ticket.body.data.ticket).toMatchObject({
      participant: { name: 'Peserta Confirmed' },
      status: 'confirmed',
    });
    expect(ticket.body.data.ticket.sessions).toHaveLength(1);
  });

  it('reissues QR and revokes the previous token', async () => {
    const oldToken = confirmedToken;
    const reissue = await ownerAgent.post(
      `/api/v1/events/${eventId}/registrations/${confirmedRegistrationId}/qr/reissue`,
    );

    expect(reissue.status).toBe(200);
    expect(reissue.body.data.qr.ticketUrl).toContain('/q/');

    const newToken = (reissue.body.data.qr.ticketUrl as string).split('/q/')[1];
    expect(newToken).toBeTruthy();
    expect(newToken).not.toBe(oldToken);
    confirmedToken = newToken;

    const oldTicket = await request(app).get(`/api/v1/public/tickets/${oldToken}`);
    expect(oldTicket.status).toBe(410);

    const newTicket = await request(app).get(`/api/v1/public/tickets/${newToken}`);
    expect(newTicket.status).toBe(200);
  });

  it('revokes the QR when a registration is cancelled', async () => {
    const cancel = await ownerAgent
      .post(`/api/v1/events/${eventId}/registrations/${confirmedRegistrationId}/cancel`)
      .send({ reason: 'Uji pembatalan' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.registration.status).toBe('cancelled');
    expect(cancel.body.data.registration.qrActive).toBe(false);

    const oldTicket = await request(app).get(`/api/v1/public/tickets/${confirmedToken}`);
    expect(oldTicket.status).toBe(410);
    expect(oldTicket.body.error.code).toBe('QR_REVOKED');
  });

  it('uploads, previews, and commits a participant import idempotently', async () => {
    const csv = [
      'name,email,phone,institution',
      `Import Valid,import-valid-${suffix}@example.com,081200000001,Institusi Import`,
      `Import Duplicate,pending-${suffix}@example.com,081200000002,Institusi Duplikat`,
      `,import-invalid-${suffix}@example.com,081200000003,Institusi Invalid`,
    ].join('\n');

    const preview = await ownerAgent
      .post(`/api/v1/events/${eventId}/participants/import`)
      .attach('file', Buffer.from(csv), 'peserta.csv');

    expect(preview.status).toBe(201);
    expect(preview.body.data.import).toMatchObject({
      totalRows: 3,
      validRows: 1,
      invalidRows: 1,
      duplicateRows: 1,
    });

    const importId = preview.body.data.import.id as string;
    const commit = await ownerAgent.post(
      `/api/v1/events/${eventId}/participants/import/${importId}/commit`,
    );

    expect(commit.status).toBe(200);
    expect(commit.body.data.import.status).toBe('committed');
    expect(commit.body.data.import.createdRows).toBe(1);

    const secondCommit = await ownerAgent.post(
      `/api/v1/events/${eventId}/participants/import/${importId}/commit`,
    );
    expect(secondCommit.status).toBe(200);
    expect(secondCommit.body.data.import.createdRows).toBe(1);

    const list = await ownerAgent.get(`/api/v1/events/${eventId}/participants?limit=100`);
    expect(list.status).toBe(200);
    expect(list.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          participantName: 'Import Valid',
          source: 'import',
          status: 'confirmed',
        }),
      ]),
    );
  });

  it('accepts import rows without email or phone and can skip notifications for the batch', async () => {
    const csv = [
      'name,email,phone,institution',
      'Import Tanpa Kontak,,,Institusi Kontak Kosong',
      `Import Notif Mati,import-muted-${suffix}@example.com,081200000101,Institusi Muted`,
    ].join('\n');

    const preview = await ownerAgent
      .post(`/api/v1/events/${eventId}/participants/import`)
      .attach('file', Buffer.from(csv), 'peserta-tanpa-kontak.csv');

    expect(preview.status).toBe(201);
    expect(preview.body.data.import).toMatchObject({
      totalRows: 2,
      validRows: 2,
      invalidRows: 0,
      duplicateRows: 0,
    });

    const rows = preview.body.data.import.rows as Array<{
      errors: string[];
      normalizedData: Record<string, unknown>;
    }>;
    expect(rows.every((row) => row.errors.length === 0)).toBe(true);
    expect(rows[0]?.normalizedData).toMatchObject({ email: null, phone: null });

    const importId = preview.body.data.import.id as string;
    const commit = await ownerAgent
      .post(`/api/v1/events/${eventId}/participants/import/${importId}/commit`)
      .send({ sendNotification: false });

    expect(commit.status).toBe(200);
    expect(commit.body.data.import.createdRows).toBe(2);
    expect(notificationMocks.emails).toHaveLength(0);
    expect(notificationMocks.whatsappTargets).toHaveLength(0);

    const list = await ownerAgent.get(
      `/api/v1/events/${eventId}/participants?limit=100&search=Import%20Tanpa%20Kontak`,
    );
    expect(list.status).toBe(200);
    expect(list.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          participantName: 'Import Tanpa Kontak',
          participantEmail: null,
          participantPhone: null,
          source: 'import',
          status: 'confirmed',
        }),
      ]),
    );
  });

  it('sends ticket notifications for imported participants by default', async () => {
    const email = `import-notif-${suffix}@example.com`;
    const phone = '081200000102';
    const csv = [
      'name,email,phone,institution',
      `Import Notif Aktif,${email},${phone},Institusi Notif`,
      'Import Notif Tanpa Kontak,,,Institusi Notif',
    ].join('\n');

    const preview = await ownerAgent
      .post(`/api/v1/events/${eventId}/participants/import`)
      .attach('file', Buffer.from(csv), 'peserta-notif.csv');
    expect(preview.status).toBe(201);
    expect(preview.body.data.import.validRows).toBe(2);

    const importId = preview.body.data.import.id as string;
    const commit = await ownerAgent.post(
      `/api/v1/events/${eventId}/participants/import/${importId}/commit`,
    );

    expect(commit.status).toBe(200);
    expect(commit.body.data.import.createdRows).toBe(2);
    expect(notificationMocks.emails).toEqual([email]);
    expect(notificationMocks.whatsappTargets).toEqual([phone]);

    const secondCommit = await ownerAgent.post(
      `/api/v1/events/${eventId}/participants/import/${importId}/commit`,
    );
    expect(secondCommit.status).toBe(200);
    expect(notificationMocks.emails).toEqual([email]);
    expect(notificationMocks.whatsappTargets).toEqual([phone]);
  });

  it('accepts an XLSX import file', async () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Peserta');
    worksheet.addRow(['name', 'email', 'phone', 'institution']);
    worksheet.addRow([
      'Peserta XLSX',
      `xlsx-${suffix}@example.com`,
      '081200000004',
      'Institusi XLSX',
    ]);

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const response = await ownerAgent
      .post(`/api/v1/events/${eventId}/participants/import`)
      .attach('file', buffer, 'peserta.xlsx');

    expect(response.status).toBe(201);
    expect(response.body.data.import.validRows).toBe(1);
  });

  it('downloads an import template', async () => {
    const template = await ownerAgent.get(
      `/api/v1/events/${eventId}/participants/import/template?format=csv`,
    );
    expect(template.status).toBe(200);
    expect(template.headers['content-type']).toContain('text/csv');
    expect(template.text).toContain('"name","email","phone","institution"');
  });

  it('lists active participant QR codes for batch downloads', async () => {
    const response = await ownerAgent.get(`/api/v1/events/${eventId}/participants/qr-batch`);

    expect(response.status).toBe(200);
    const items = response.body.data.items as Array<{
      registrationId: string;
      participantName: string;
      registrationNumber: string;
      ticketUrl: string;
      qrImageDataUrl: string;
    }>;

    expect(items.length).toBeGreaterThan(0);
    expect(items.some((item) => item.registrationId === confirmedRegistrationId)).toBe(false);
    expect(items.some((item) => item.participantName === 'Bulk Pending C')).toBe(false);
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ participantName: 'Tanpa Kontak' }),
        expect.objectContaining({ participantName: 'Peserta Pending' }),
      ]),
    );

    for (const item of items) {
      expect(item.registrationNumber).toBeTruthy();
      expect(item.qrImageDataUrl).toContain('data:image/png;base64,');
      expect(item.ticketUrl).toContain('/q/');
    }
  });
});
