import { randomUUID } from 'node:crypto';
import { access, mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import type { BatchDownloadJob } from '@event-platform/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { env } from '../src/config/env';
import { db, pool } from '../src/db/client';
import { auditLogs, batchDownloadJobs, organizations, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';
import { cleanupExpiredBatchDownloadJobs } from '../src/modules/batch-downloads/batch-download.service';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const ownerEmail = `batch-owner-${suffix}@example.com`;
const ownerAgent = request.agent(app);
const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z8WQAAAAASUVORK5CYII=',
  'base64',
);
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');

function binaryParser(
  res: NodeJS.ReadableStream,
  callback: (error: Error | null, body?: Buffer) => void,
) {
  const chunks: Buffer[] = [];

  res.on('data', (chunk: Buffer | string) => {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  });
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

function readFirstZipEntry(zip: Buffer): { name: string; data: Buffer } {
  expect(zip.readUInt32LE(0)).toBe(0x04034b50);
  const nameLength = zip.readUInt16LE(26);
  const extraLength = zip.readUInt16LE(28);
  const size = zip.readUInt32LE(18);
  const name = zip.subarray(30, 30 + nameLength).toString('utf8');
  const dataStart = 30 + nameLength + extraLength;
  const data = zip.subarray(dataStart, dataStart + size);

  return { name, data };
}

function expectPngDimensions(data: Buffer, width: number, height: number) {
  expect(data.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  expect(data.readUInt32BE(16)).toBe(width);
  expect(data.readUInt32BE(20)).toBe(height);
}

function expectQrPng(data: Buffer) {
  expect(data.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  expect(width).toBe(height);
  expect(width).toBeGreaterThan(250);
  expect(width).toBeLessThanOrEqual(360);
}

async function waitForJob(jobId: string, timeoutMs = 20_000): Promise<BatchDownloadJob> {
  const startedAt = Date.now();

  for (;;) {
    const response = await ownerAgent.get(`/api/v1/events/${eventId}/batch-downloads/${jobId}`);
    expect(response.status).toBe(200);
    const job = response.body.data.job as BatchDownloadJob;

    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
      return job;
    }

    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`Job ${jobId} tidak selesai dalam batas waktu.`);
    }

    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function downloadJob(jobId: string) {
  return ownerAgent
    .get(`/api/v1/events/${eventId}/batch-downloads/${jobId}/download`)
    .buffer(true)
    .parse(binaryParser);
}

function templatePng(width = 320, height = 200): Buffer {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#0f172a';
  context.fillRect(0, 0, width, height);
  return canvas.toBuffer('image/png');
}

let organizationId: string | undefined;
let eventId: string;
let ownerId: string | undefined;
let registrationNumber: string | undefined;
let pendingRegistrationNumber: string | undefined;
const uploadedImageUrls: string[] = [];
const createdJobIds: string[] = [];

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values({
      name: 'Batch Owner',
      email: ownerEmail,
      passwordHash,
      status: 'approved',
      approvedAt: new Date(),
      canCreateOrganization: true,
    })
    .returning({ id: users.id });
  ownerId = created[0]?.id;
  const loginResponse = await ownerAgent
    .post('/api/v1/auth/login')
    .send({ email: ownerEmail, password });
  expect(loginResponse.status).toBe(200);

  const organization = await ownerAgent.post('/api/v1/organizations').send({
    name: `Batch Org ${suffix}`,
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;

  const event = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
    name: `Batch Event ${suffix}`,
    locationType: 'physical',
    locationName: 'Surabaya Convention Center',
    address: 'Surabaya',
    timezone: 'Asia/Jakarta',
    startsAt: '2027-10-01T02:00:00.000Z',
    endsAt: '2027-10-01T10:00:00.000Z',
    registrationType: 'closed',
    registrationApprovalMode: 'auto_confirm',
    visibility: 'private',
  });
  expect(event.status).toBe(201);
  eventId = event.body.data.event.id;

  const participant = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
    name: 'Peserta Batch',
    email: `batch-${suffix}@example.com`,
    status: 'confirmed',
  });
  expect(participant.status).toBe(201);
  registrationNumber = participant.body.data.registration.registrationNumber as string;

  const pending = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
    name: 'Peserta Pending Batch',
    email: `pending-batch-${suffix}@example.com`,
    status: 'pending',
  });
  expect(pending.status).toBe(201);
  pendingRegistrationNumber = pending.body.data.registration.registrationNumber as string;
});

afterAll(async () => {
  for (const url of uploadedImageUrls) {
    const relative = url.replace('/uploads/', '');
    await unlink(path.resolve(env.UPLOAD_DIR, relative)).catch(() => undefined);
  }

  for (const jobId of createdJobIds) {
    await unlink(path.resolve(env.BATCH_DOWNLOAD_DIR, `${jobId}.zip`)).catch(() => undefined);
  }

  if (organizationId) {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  }

  if (ownerId) {
    await db.delete(auditLogs).where(eq(auditLogs.entityId, ownerId));
    await db.delete(users).where(eq(users.id, ownerId));
  }

  await pool.end();
});

describe('batch download jobs', () => {
  it('requires authentication', async () => {
    const response = await request(app)
      .post(`/api/v1/events/${eventId}/batch-downloads`)
      .send({ type: 'qr' });

    expect(response.status).toBe(401);
  });

  it('returns not found for an invalid job identifier', async () => {
    const response = await ownerAgent.get(`/api/v1/events/${eventId}/batch-downloads/not-a-uuid`);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('validates the requested job type', async () => {
    const response = await ownerAgent
      .post(`/api/v1/events/${eventId}/batch-downloads`)
      .send({ type: 'csv' });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('creates and completes a QR batch download', async () => {
    const created = await ownerAgent
      .post(`/api/v1/events/${eventId}/batch-downloads`)
      .send({ type: 'qr' });

    expect(created.status).toBe(202);
    expect(created.body.data.job.totalCount).toBe(1);
    expect(['pending', 'processing']).toContain(created.body.data.job.status);
    createdJobIds.push(created.body.data.job.id);

    const job = await waitForJob(created.body.data.job.id);
    expect(job).toMatchObject({
      status: 'completed',
      totalCount: 1,
      processedCount: 1,
      failedCount: 0,
      errorMessage: null,
    });
    expect(job.filename).toMatch(/^qr-.*\.zip$/);
    expect(job.completedAt).toBeTruthy();

    const download = await downloadJob(job.id);
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toContain('application/zip');
    expect(download.headers['content-disposition']).toContain('attachment');
    expect(download.headers['content-disposition']).toContain(job.filename!);

    const zip = download.body as Buffer;
    const entry = readFirstZipEntry(zip);
    expect(entry.name).toBe(`qr-${registrationNumber}.png`);
    expectQrPng(entry.data);
    expect(zip.includes(Buffer.from(`qr-${pendingRegistrationNumber}.png`))).toBe(false);
  });

  it('rejects an invitation card job before a template is uploaded', async () => {
    const response = await ownerAgent
      .post(`/api/v1/events/${eventId}/batch-downloads`)
      .send({ type: 'invitation-card' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INVITATION_CARD_NOT_CONFIGURED');
  });

  it('renders personalized ticket cards on the server', async () => {
    const background = await ownerAgent
      .post(`/api/v1/events/${eventId}/ticket-card/background`)
      .attach('file', tinyPng, { filename: 'background.png', contentType: 'image/png' });
    expect(background.status).toBe(200);
    uploadedImageUrls.push(background.body.data.settings.backgroundImageUrl);

    const header = await ownerAgent
      .post(`/api/v1/events/${eventId}/ticket-card/header`)
      .attach('file', tinyPng, { filename: 'header.png', contentType: 'image/png' });
    expect(header.status).toBe(200);
    uploadedImageUrls.push(header.body.data.settings.headerImageUrl);

    const settings = await ownerAgent
      .patch(`/api/v1/events/${eventId}/ticket-card/settings`)
      .send({ accentColor: '#0F766E' });
    expect(settings.status).toBe(200);

    const created = await ownerAgent
      .post(`/api/v1/events/${eventId}/batch-downloads`)
      .send({ type: 'ticket' });
    expect(created.status).toBe(202);
    expect(created.body.data.job.totalCount).toBe(1);
    createdJobIds.push(created.body.data.job.id);

    const job = await waitForJob(created.body.data.job.id);
    expect(job).toMatchObject({
      status: 'completed',
      processedCount: 1,
      failedCount: 0,
    });
    expect(job.filename).toMatch(/^tiket-.*\.zip$/);

    const download = await downloadJob(job.id);
    expect(download.status).toBe(200);
    const entry = readFirstZipEntry(download.body as Buffer);
    expect(entry.name).toBe(`tiket-${registrationNumber}.png`);
    expectPngDimensions(entry.data, 1080, 1600);
  });

  it('renders invitation cards on the server using the uploaded template', async () => {
    const template = await ownerAgent
      .post(`/api/v1/events/${eventId}/invitation-cards/template`)
      .field('orientation', 'landscape')
      .attach('file', templatePng(), { filename: 'template.png', contentType: 'image/png' });
    expect(template.status).toBe(200);
    uploadedImageUrls.push(template.body.data.settings.templateUrl);

    const settings = await ownerAgent
      .patch(`/api/v1/events/${eventId}/invitation-cards/settings`)
      .send({
        accentColor: '#BE123C',
        panelColor: '#0F172A',
        textColor: '#F8FAFC',
        heading: 'Undangan Batch',
        panelPosition: 'top',
        qrPosition: 'left',
      });
    expect(settings.status).toBe(200);

    const created = await ownerAgent
      .post(`/api/v1/events/${eventId}/batch-downloads`)
      .send({ type: 'invitation-card' });
    expect(created.status).toBe(202);
    createdJobIds.push(created.body.data.job.id);

    const job = await waitForJob(created.body.data.job.id);
    expect(job).toMatchObject({
      status: 'completed',
      processedCount: 1,
      failedCount: 0,
    });
    expect(job.filename).toMatch(/^kartu-undangan-.*\.zip$/);

    const download = await downloadJob(job.id);
    expect(download.status).toBe(200);
    const entry = readFirstZipEntry(download.body as Buffer);
    expect(entry.name).toBe(`kartu-undangan-${registrationNumber}.png`);
    expectPngDimensions(entry.data, 320, 200);
  });

  it('cancels a pending job and refuses download before completion', async () => {
    const jobId = randomUUID();
    await db.insert(batchDownloadJobs).values({
      id: jobId,
      eventId,
      createdBy: ownerId!,
      type: 'qr',
      status: 'pending',
      totalCount: 1,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    const cancelled = await ownerAgent.post(
      `/api/v1/events/${eventId}/batch-downloads/${jobId}/cancel`,
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.job.status).toBe('cancelled');

    const download = await ownerAgent.get(
      `/api/v1/events/${eventId}/batch-downloads/${jobId}/download`,
    );
    expect(download.status).toBe(409);
    expect(download.body.error.code).toBe('DOWNLOAD_NOT_READY');
  });

  it('removes expired jobs and their files', async () => {
    const jobId = randomUUID();
    await db.insert(batchDownloadJobs).values({
      id: jobId,
      eventId,
      createdBy: ownerId!,
      type: 'qr',
      status: 'completed',
      totalCount: 1,
      processedCount: 1,
      filename: 'qr-expired.zip',
      completedAt: new Date(Date.now() - 48 * 60 * 60 * 1000),
      expiresAt: new Date(Date.now() - 60 * 1000),
    });

    const directory = path.resolve(env.BATCH_DOWNLOAD_DIR);
    const filePath = path.join(directory, `${jobId}.zip`);
    await mkdir(directory, { recursive: true });
    await writeFile(filePath, 'expired');

    await cleanupExpiredBatchDownloadJobs();

    await expect(access(filePath)).rejects.toThrow();
    const remaining = await db
      .select({ id: batchDownloadJobs.id })
      .from(batchDownloadJobs)
      .where(eq(batchDownloadJobs.id, jobId));
    expect(remaining).toHaveLength(0);
  });
});
