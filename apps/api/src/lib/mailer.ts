import type { RegistrationStatus } from '@event-platform/shared';
import { getPlatformSettings } from '../modules/admin/platform-settings.service';
import { logger } from './logger';
import { sendEmailNotification } from './notif';

interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

async function sendMail(message: MailMessage): Promise<boolean> {
  let platformName = 'EventPlatform';
  let sessionId = '';

  try {
    const settings = await getPlatformSettings();
    platformName = settings.platformName;
    sessionId = settings.emailSessionId;
  } catch (error) {
    logger.error({ err: error }, 'platform_branding_read_failed');
  }

  const brandedMessage: MailMessage = {
    ...message,
    subject: message.subject.replaceAll('EventPlatform', platformName),
    text: message.text.replaceAll('EventPlatform', platformName),
    html: message.html.replaceAll('EventPlatform', platformName),
  };

  return sendEmailNotification({
    to: brandedMessage.to,
    subject: brandedMessage.subject,
    text: brandedMessage.text,
    html: brandedMessage.html,
    sessionId: sessionId || undefined,
  });
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

function formatDate(value: Date, options: Intl.DateTimeFormatOptions): string {
  try {
    return new Intl.DateTimeFormat('id-ID', options).format(value);
  } catch {
    return value.toISOString();
  }
}

function emailLayout(input: { title: string; body: string }): string {
  return `
    <div style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
      <div style="margin:0 auto;max-width:560px;border:1px solid #e2e8f0;border-radius:16px;background:#ffffff;padding:28px;">
        <p style="margin:0 0 20px;font-size:13px;font-weight:700;letter-spacing:0.08em;color:#2563eb;text-transform:uppercase;">EventPlatform</p>
        <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;">${escapeHtml(input.title)}</h1>
        ${input.body}
        <p style="margin:24px 0 0;border-top:1px solid #e2e8f0;padding-top:16px;font-size:12px;line-height:1.6;color:#64748b;">
          Email ini dikirim otomatis oleh EventPlatform. Jangan membalas email ini.
        </p>
      </div>
    </div>
  `;
}

export async function sendPasswordResetEmail(input: {
  to: string;
  name: string;
  resetUrl: string;
}): Promise<void> {
  await sendMail({
    to: input.to,
    subject: 'Reset password EventPlatform',
    text: [
      `Halo ${input.name},`,
      '',
      'Kami menerima permintaan reset password untuk akun Anda.',
      `Buka tautan berikut untuk membuat password baru: ${input.resetUrl}`,
      '',
      'Tautan berlaku selama 60 menit. Abaikan email ini jika Anda tidak meminta reset password.',
    ].join('\n'),
    html: emailLayout({
      title: 'Reset password',
      body: `
        <p style="margin:0 0 14px;line-height:1.7;">Halo ${escapeHtml(input.name)},</p>
        <p style="margin:0 0 14px;line-height:1.7;">Kami menerima permintaan reset password untuk akun Anda.</p>
        <p style="margin:0 0 20px;">
          <a href="${escapeHtml(input.resetUrl)}" style="display:inline-block;border-radius:10px;background:#2563eb;padding:12px 18px;color:#ffffff;text-decoration:none;font-weight:600;">Buat password baru</a>
        </p>
        <p style="margin:0;line-height:1.7;color:#475569;">Tautan berlaku selama 60 menit. Abaikan email ini jika Anda tidak meminta reset password.</p>
      `,
    }),
  });
}

export async function sendOrganizationInvitationEmail(input: {
  to: string;
  organizationName: string;
  inviterName: string;
  roleKey: string;
  roleName: string;
  inviteUrl: string;
  expiresAt: Date;
}): Promise<boolean> {
  const expiresAt = formatDate(input.expiresAt, { dateStyle: 'long' });

  return sendMail({
    to: input.to,
    subject: `Undangan bergabung dengan ${input.organizationName}`,
    text: [
      `Halo,`,
      '',
      `${input.inviterName} mengundang Anda bergabung dengan ${input.organizationName} sebagai ${input.roleName}.`,
      `Terima undangan: ${input.inviteUrl}`,
      '',
      `Tautan berlaku sampai ${expiresAt}. Masuk atau daftar menggunakan email ini untuk menerima undangan.`,
    ].join('\n'),
    html: emailLayout({
      title: `Undangan bergabung dengan ${input.organizationName}`,
      body: `
        <p style="margin:0 0 14px;line-height:1.7;">Halo,</p>
        <p style="margin:0 0 14px;line-height:1.7;">
          <strong>${escapeHtml(input.inviterName)}</strong> mengundang Anda bergabung dengan
          <strong>${escapeHtml(input.organizationName)}</strong> sebagai
          <strong>${escapeHtml(input.roleName)}</strong>.
        </p>
        <p style="margin:0 0 20px;">
          <a href="${escapeHtml(input.inviteUrl)}" style="display:inline-block;border-radius:10px;background:#2563eb;padding:12px 18px;color:#ffffff;text-decoration:none;font-weight:600;">Terima undangan</a>
        </p>
        <p style="margin:0;line-height:1.7;color:#475569;">
          Tautan berlaku sampai ${escapeHtml(expiresAt)}. Masuk atau daftar menggunakan email ini
          untuk menerima undangan.
        </p>
      `,
    }),
  });
}

export async function sendRegistrationStatusEmail(input: {
  to: string;
  participantName: string;
  eventName: string;
  eventStartsAt: Date;
  timezone: string;
  registrationNumber: string;
  status: RegistrationStatus;
  ticketUrl?: string | null;
  reason?: string | null;
}): Promise<boolean> {
  const eventDate = formatDate(input.eventStartsAt, {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: input.timezone,
  });
  const content = registrationEmailContent(input.status);
  const reason =
    input.reason && (input.status === 'rejected' || input.status === 'cancelled')
      ? input.reason
      : null;

  return sendMail({
    to: input.to,
    subject: `${content.subject} — ${input.eventName}`,
    text: [
      `Halo ${input.participantName},`,
      '',
      content.intro,
      '',
      `Event: ${input.eventName}`,
      `Jadwal: ${eventDate}`,
      `Nomor registrasi: ${input.registrationNumber}`,
      ...(reason ? [`Alasan: ${reason}`] : []),
      ...(content.showTicket && input.ticketUrl ? [`Tiket: ${input.ticketUrl}`] : []),
      '',
      input.status === 'rejected' || input.status === 'cancelled'
        ? 'Hubungi penyelenggara event jika Anda membutuhkan klarifikasi.'
        : 'Simpan email ini sebagai bukti registrasi Anda.',
    ].join('\n'),
    html: emailLayout({
      title: content.title,
      body: `
        <p style="margin:0 0 14px;line-height:1.7;">Halo ${escapeHtml(input.participantName)},</p>
        <p style="margin:0 0 18px;line-height:1.7;">${escapeHtml(content.intro)}</p>
        <div style="margin:0 0 18px;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc;padding:16px;">
          <p style="margin:0 0 8px;font-size:16px;font-weight:700;">${escapeHtml(input.eventName)}</p>
          <p style="margin:0 0 6px;line-height:1.6;color:#475569;">${escapeHtml(eventDate)}</p>
          <p style="margin:0;line-height:1.6;color:#475569;">No. registrasi: <strong>${escapeHtml(input.registrationNumber)}</strong></p>
          ${
            reason
              ? `<p style="margin:10px 0 0;line-height:1.6;color:#b91c1c;">Alasan: ${escapeHtml(reason)}</p>`
              : ''
          }
        </div>
        ${
          content.showTicket && input.ticketUrl
            ? `<p style="margin:0 0 20px;">
                 <a href="${escapeHtml(input.ticketUrl)}" style="display:inline-block;border-radius:10px;background:#2563eb;padding:12px 18px;color:#ffffff;text-decoration:none;font-weight:600;">Buka tiket digital</a>
               </p>`
            : ''
        }
        <p style="margin:0;line-height:1.7;color:#475569;">
          ${
            input.status === 'rejected' || input.status === 'cancelled'
              ? 'Hubungi penyelenggara event jika Anda membutuhkan klarifikasi.'
              : 'Simpan email ini sebagai bukti registrasi Anda.'
          }
        </p>
      `,
    }),
  });
}

export async function sendCertificateIssuedEmail(input: {
  to: string;
  participantName: string;
  eventName: string;
  certificateTitle: string;
  certificateUrl: string;
}): Promise<boolean> {
  return sendMail({
    to: input.to,
    subject: `${input.certificateTitle} — ${input.eventName}`,
    text: [
      `Halo ${input.participantName},`,
      '',
      `${input.certificateTitle} untuk event ${input.eventName} sudah tersedia.`,
      `Buka sertifikat: ${input.certificateUrl}`,
      '',
      'Simpan tautan ini untuk mengunduh atau mencetak sertifikat Anda.',
    ].join('\n'),
    html: emailLayout({
      title: input.certificateTitle,
      body: `
        <p style="margin:0 0 14px;line-height:1.7;">Halo ${escapeHtml(input.participantName)},</p>
        <p style="margin:0 0 18px;line-height:1.7;">
          ${escapeHtml(input.certificateTitle)} untuk event
          <strong>${escapeHtml(input.eventName)}</strong> sudah tersedia.
        </p>
        <p style="margin:0 0 20px;">
          <a href="${escapeHtml(input.certificateUrl)}" style="display:inline-block;border-radius:10px;background:#2563eb;padding:12px 18px;color:#ffffff;text-decoration:none;font-weight:600;">Buka sertifikat</a>
        </p>
        <p style="margin:0;line-height:1.7;color:#475569;">Simpan tautan ini untuk mengunduh atau mencetak sertifikat Anda.</p>
      `,
    }),
  });
}

export async function sendEventAnnouncementEmail(input: {
  to: string;
  participantName: string;
  eventName: string;
  subject: string;
  message: string;
}): Promise<boolean> {
  const messageHtml = escapeHtml(input.message).replace(/\n/g, '<br />');

  return sendMail({
    to: input.to,
    subject: `${input.subject} — ${input.eventName}`,
    text: [
      `Halo ${input.participantName},`,
      '',
      input.message,
      '',
      `Event: ${input.eventName}`,
    ].join('\n'),
    html: emailLayout({
      title: input.subject,
      body: `
        <p style="margin:0 0 14px;line-height:1.7;">Halo ${escapeHtml(input.participantName)},</p>
        <p style="margin:0 0 14px;line-height:1.7;">${messageHtml}</p>
        <p style="margin:0;line-height:1.7;color:#475569;">Event: <strong>${escapeHtml(input.eventName)}</strong></p>
      `,
    }),
  });
}

export async function sendVerificationCodeEmail(input: {
  to: string;
  name: string;
  code: string;
  purpose: 'email_verify' | 'email_change' | 'two_factor_email' | 'two_factor_login';
}): Promise<boolean> {
  const content = {
    email_verify: {
      subject: 'Verifikasi email akun',
      title: 'Verifikasi email',
      intro: 'Masukkan kode berikut untuk memverifikasi alamat email akun Anda.',
    },
    email_change: {
      subject: 'Verifikasi email baru',
      title: 'Verifikasi email baru',
      intro: 'Masukkan kode berikut untuk mengonfirmasi perubahan email akun Anda.',
    },
    two_factor_email: {
      subject: 'Aktifkan verifikasi email 2FA',
      title: 'Aktifkan 2FA email',
      intro: 'Masukkan kode berikut untuk mengaktifkan verifikasi email dua faktor.',
    },
    two_factor_login: {
      subject: 'Kode verifikasi login',
      title: 'Kode verifikasi login',
      intro: 'Masukkan kode berikut untuk menyelesaikan proses login Anda.',
    },
  }[input.purpose];

  return sendMail({
    to: input.to,
    subject: `${content.subject} EventPlatform`,
    text: [
      `Halo ${input.name},`,
      '',
      content.intro,
      '',
      `Kode verifikasi: ${input.code}`,
      '',
      'Kode berlaku selama 10 menit. Abaikan email ini jika Anda tidak memintanya.',
    ].join('\n'),
    html: emailLayout({
      title: content.title,
      body: `
        <p style="margin:0 0 14px;line-height:1.7;">Halo ${escapeHtml(input.name)},</p>
        <p style="margin:0 0 18px;line-height:1.7;">${escapeHtml(content.intro)}</p>
        <p style="margin:0 0 18px;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc;padding:16px;text-align:center;">
          <span style="font-family:monospace;font-size:30px;font-weight:700;letter-spacing:0.24em;">${escapeHtml(input.code)}</span>
        </p>
        <p style="margin:0;line-height:1.7;color:#475569;">Kode berlaku selama 10 menit. Abaikan email ini jika Anda tidak memintanya.</p>
      `,
    }),
  });
}

function registrationEmailContent(status: RegistrationStatus): {
  subject: string;
  title: string;
  intro: string;
  showTicket: boolean;
} {
  switch (status) {
    case 'confirmed':
      return {
        subject: 'Tiket event Anda',
        title: 'Registrasi dikonfirmasi',
        intro:
          'Registrasi Anda telah dikonfirmasi. Tiket digital dapat dibuka melalui tautan di bawah ini.',
        showTicket: true,
      };
    case 'rejected':
      return {
        subject: 'Registrasi event ditolak',
        title: 'Registrasi ditolak',
        intro: 'Mohon maaf, registrasi Anda untuk event ini belum dapat disetujui.',
        showTicket: false,
      };
    case 'cancelled':
      return {
        subject: 'Registrasi event dibatalkan',
        title: 'Registrasi dibatalkan',
        intro: 'Registrasi Anda untuk event ini telah dibatalkan.',
        showTicket: false,
      };
    case 'waitlisted':
      return {
        subject: 'Registrasi event menunggu',
        title: 'Registrasi masuk daftar tunggu',
        intro: 'Registrasi Anda masuk ke daftar tunggu event ini.',
        showTicket: false,
      };
    case 'pending':
    default:
      return {
        subject: 'Registrasi event diterima',
        title: 'Registrasi diterima',
        intro:
          'Registrasi Anda sudah diterima dan sedang menunggu persetujuan penyelenggara. Kami akan mengirim email lagi setelah statusnya diperbarui.',
        showTicket: false,
      };
  }
}
