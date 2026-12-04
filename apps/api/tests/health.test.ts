import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { pool } from '../src/db/client';

afterAll(async () => {
  await pool.end();
});

describe('health endpoints', () => {
  it('returns liveness information', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        status: 'ok',
        service: 'event-platform-api',
      },
    });
    expect(response.body.data.timestamp).toEqual(expect.any(String));
    expect(response.body.data.uptimeSeconds).toEqual(expect.any(Number));
    expect(response.headers['x-request-id']).toBeTruthy();
  });

  it('returns a consistent 404 envelope', async () => {
    const response = await request(app).get('/tidak-ada');

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: 'NOT_FOUND',
      },
    });
  });
});
