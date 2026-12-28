import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env';
import { sendEmailNotification } from '../src/lib/notif';

const notifMocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
}));

vi.mock('@tes123.id/notification-sdk', () => ({
  Tes123Notification: class {
    sendEmail = notifMocks.sendEmail;
    listConnections = vi.fn();
  },
  NotificationApiError: class NotificationApiError extends Error {
    status = 0;
  },
}));

afterEach(() => {
  delete env.NOTIF_API_URL;
  delete env.NOTIF_API_KEY;
  notifMocks.sendEmail.mockReset();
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
    expect(notifMocks.sendEmail).not.toHaveBeenCalled();
  });

  it('sends email through the selected Notif connection', async () => {
    env.NOTIF_API_URL = 'https://notif.example.com';
    env.NOTIF_API_KEY = 'ns_test';
    notifMocks.sendEmail.mockResolvedValue({ reference: 'msg_1', status: 'queued' });

    await expect(
      sendEmailNotification({
        to: 'user@example.com',
        subject: 'Subject',
        text: 'Plain text',
        html: '<p>Plain text</p>',
        sessionId: 'email-session-1',
      }),
    ).resolves.toBe(true);

    expect(notifMocks.sendEmail).toHaveBeenCalledWith({
      connectionId: 'email-session-1',
      to: 'user@example.com',
      subject: 'Subject',
      body: 'Plain text',
      html: '<p>Plain text</p>',
    });
  });

  it('falls back to the default email connection when no connection is selected', async () => {
    env.NOTIF_API_URL = 'https://notif.example.com';
    env.NOTIF_API_KEY = 'ns_test';
    notifMocks.sendEmail.mockResolvedValue({ reference: 'msg_2', status: 'queued' });

    await expect(
      sendEmailNotification({
        to: 'user@example.com',
        subject: 'Subject',
        text: 'Plain text',
        html: '<p>Plain text</p>',
      }),
    ).resolves.toBe(true);

    expect(notifMocks.sendEmail).toHaveBeenCalledWith({
      to: 'user@example.com',
      subject: 'Subject',
      body: 'Plain text',
      html: '<p>Plain text</p>',
    });
  });
});
