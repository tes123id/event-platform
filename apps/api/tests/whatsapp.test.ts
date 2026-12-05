import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env';
import {
  announcementWhatsAppMessage,
  certificateWhatsAppMessage,
  isWhatsAppConfigured,
  normalizeWhatsAppTarget,
  registrationWhatsAppMessage,
  sendWhatsAppMessage,
} from '../src/lib/whatsapp';

const notifMocks = vi.hoisted(() => ({
  send: vi.fn(),
  sendBulk: vi.fn(),
}));

vi.mock('@tes123id/notif-sdk', () => ({
  NotifClient: class {
    send = notifMocks.send;
    sendBulk = notifMocks.sendBulk;
  },
  NotifApiError: class NotifApiError extends Error {
    status = 0;
  },
}));

vi.mock('../src/modules/admin/platform-settings.service', () => ({
  getPlatformSettings: vi.fn(async () => ({ whatsappEnabled: true })),
}));

describe('WhatsApp helpers', () => {
  it('normalizes Indonesian phone numbers to international targets', () => {
    expect(normalizeWhatsAppTarget('0812-3456-7890')).toBe('6281234567890');
    expect(normalizeWhatsAppTarget('+62 812 3456 7890')).toBe('6281234567890');
    expect(normalizeWhatsAppTarget('81234567890')).toBe('6281234567890');
    expect(normalizeWhatsAppTarget('+1 202 555 0123')).toBe('12025550123');
  });

  it('rejects phone numbers that are not usable as WhatsApp targets', () => {
    expect(normalizeWhatsAppTarget(null)).toBeNull();
    expect(normalizeWhatsAppTarget('')).toBeNull();
    expect(normalizeWhatsAppTarget('abc')).toBeNull();
    expect(normalizeWhatsAppTarget('123')).toBeNull();
  });

  it('builds registration messages with ticket and event details', () => {
    const message = registrationWhatsAppMessage({
      participantName: 'Budi',
      eventName: 'Konferensi Contoh',
      eventStartsAt: new Date('2027-01-02T03:00:00.000Z'),
      timezone: 'Asia/Jakarta',
      registrationNumber: 'EVT-00001',
      status: 'confirmed',
      ticketUrl: 'https://event.example.com/q/token',
    });

    expect(message).toContain('Budi');
    expect(message).toContain('Konferensi Contoh');
    expect(message).toContain('EVT-00001');
    expect(message).toContain('https://event.example.com/q/token');
  });

  it('builds announcement and certificate messages', () => {
    const announcement = announcementWhatsAppMessage({
      participantName: 'Siti',
      eventName: 'Workshop',
      subject: 'Informasi check-in',
      message: 'Check-in dibuka pukul 08.00.',
    });
    expect(announcement).toContain('*Informasi check-in*');
    expect(announcement).toContain('Check-in dibuka pukul 08.00.');

    const certificate = certificateWhatsAppMessage({
      participantName: 'Siti',
      eventName: 'Workshop',
      certificateTitle: 'Sertifikat Peserta',
      certificateUrl: 'https://event.example.com/certificates/code',
    });
    expect(certificate).toContain('Sertifikat Peserta');
    expect(certificate).toContain('https://event.example.com/certificates/code');
  });

  it('stays disabled when the Notif System is not configured', async () => {
    expect(isWhatsAppConfigured()).toBe(false);
    await expect(sendWhatsAppMessage({ to: '081234567890', message: 'Halo' })).resolves.toBe(false);
  });

  describe('when configured', () => {
    afterEach(() => {
      delete env.NOTIF_API_URL;
      delete env.NOTIF_API_KEY;
      notifMocks.send.mockReset();
      notifMocks.sendBulk.mockReset();
    });

    it('queues a single WhatsApp message with a normalized target', async () => {
      env.NOTIF_API_URL = 'https://notif.example.com';
      env.NOTIF_API_KEY = 'ns_test';
      notifMocks.send.mockResolvedValue({ logId: 'log-1', status: 'QUEUED', sessionId: 's-1' });

      await expect(
        sendWhatsAppMessage({ to: '0812-3456-7890', message: 'Halo peserta' }),
      ).resolves.toBe(true);
      expect(notifMocks.send).toHaveBeenCalledWith({
        channel: 'WHATSAPP',
        target: '6281234567890',
        message: 'Halo peserta',
      });
    });

    it('deduplicates bulk targets and skips invalid numbers', async () => {
      env.NOTIF_API_URL = 'https://notif.example.com';
      env.NOTIF_API_KEY = 'ns_test';
      notifMocks.sendBulk.mockResolvedValue({
        batchId: 'batch-1',
        total: 1,
        queued: [{ target: '6281234567890', logId: 'log-1', status: 'QUEUED' }],
        failed: [],
      });

      const whatsapp = await import('../src/lib/whatsapp');
      const result = await whatsapp.sendWhatsAppBulk([
        { to: '0812-3456-7890', message: 'Halo' },
        { to: '+62 812 3456 7890', message: 'Duplikat' },
        { to: 'abc', message: 'Tidak valid' },
      ]);

      expect(result).toEqual({ sent: 1, failed: 0, skipped: 2 });
      expect(notifMocks.sendBulk).toHaveBeenCalledWith({
        channel: 'WHATSAPP',
        items: [{ target: '6281234567890', message: 'Halo' }],
      });
    });
  });
});
