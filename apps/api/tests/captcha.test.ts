import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyTurnstileToken } from '../src/lib/captcha';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('turnstile verification', () => {
  it('allows requests when captcha is not configured', async () => {
    await expect(verifyTurnstileToken(undefined, '127.0.0.1', undefined)).resolves.toBe(true);
  });

  it('rejects requests without a token when captcha is configured', async () => {
    await expect(verifyTurnstileToken(undefined, '127.0.0.1', 'secret')).resolves.toBe(false);
  });

  it('verifies a valid token with Cloudflare', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(verifyTurnstileToken('captcha-token', '127.0.0.1', 'secret')).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('rejects an invalid token', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    await expect(verifyTurnstileToken('bad-token', '127.0.0.1', 'secret')).resolves.toBe(false);
  });
});
