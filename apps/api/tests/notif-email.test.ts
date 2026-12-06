import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env';
import { sendEmailNotification } from '../src/lib/notif';

const notifMocks = vi.hoisted(() => ({
  send: vi.fn(),
}));

vi.mock('@tes123id/notif-sdk', () => ({
  NotifClient: class {
    send = notifMocks.send;
    listSessions = vi.fn();
  },
  NotifApiError: class NotifApiError extends Error {
    status = 0;
  },
}));

afterEach(() => {
  delete env.NOTIF_API_URL;
  delete env.NOTIF_API_KEY;
  notifMocks.send.mockReset();
});

describe('Notif email delivery', () => {
  it('skips email when the Notif System is not configured', async () => {
    await expect(
      sendEmailNotification({
        to: 'user@example.com',
        subject: 'Subject',
        text: 'Text',
        html: '<p>Text</p>',
      }),
    ).resolves.toBe(false);
    expect(notifMocks.send).not.toHaveBeenCalled();
  });

  it('sends email through the selected Notif session', async () => {
    env.NOTIF_API_URL = 'https://notif.example.com';
    env.NOTIF_API_KEY = 'ns_test';
    notifMocks.send.mockResolvedValue({ logId: 'log-1', status: 'QUEUED', sessionId: 'email-1' });

    await expect(
      sendEmailNotification({
        to: 'user@example.com',
        subject: 'Subject',
        text: 'Plain text',
        html: '<p>Plain text</p>',
        sessionId: 'email-session-1',
      }),
    ).resolves.toBe(true);

    expect(notifMocks.send).toHaveBeenCalledWith({
      sessionId: 'email-session-1',
      target: 'user@example.com',
      subject: 'Subject',
      message: 'Plain text',
      html: '<p>Plain text</p>',
    });
  });

  it('falls back to the EMAIL channel when no session is selected', async () => {
    env.NOTIF_API_URL = 'https://notif.example.com';
    env.NOTIF_API_KEY = 'ns_test';
    notifMocks.send.mockResolvedValue({ logId: 'log-2', status: 'QUEUED', sessionId: 'email-1' });

    await expect(
      sendEmailNotification({
        to: 'user@example.com',
        subject: 'Subject',
        text: 'Plain text',
        html: '<p>Plain text</p>',
      }),
    ).resolves.toBe(true);

    expect(notifMocks.send).toHaveBeenCalledWith({
      channel: 'EMAIL',
      target: 'user@example.com',
      subject: 'Subject',
      message: 'Plain text',
      html: '<p>Plain text</p>',
    });
  });
});
