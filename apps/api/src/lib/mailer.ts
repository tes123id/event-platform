import nodemailer from 'nodemailer';
import { env, isProduction } from '../config/env';
import { logger } from './logger';

const transporter = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth:
        env.SMTP_USER && env.SMTP_PASSWORD
          ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
          : undefined,
    })
  : null;

export async function sendPasswordResetEmail(input: {
  to: string;
  name: string;
  resetUrl: string;
}): Promise<void> {
  if (!transporter) {
    if (isProduction) {
      logger.error({ email: input.to }, 'smtp_not_configured_password_reset_email_not_sent');
      return;
    }

    logger.warn(
      { email: input.to, resetUrl: input.resetUrl },
      'smtp_not_configured_password_reset_link_logged',
    );
    return;
  }

  await transporter.sendMail({
    from: env.SMTP_FROM,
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
    html: `
      <p>Halo ${input.name},</p>
      <p>Kami menerima permintaan reset password untuk akun Anda.</p>
      <p><a href="${input.resetUrl}">Buat password baru</a></p>
      <p>Tautan berlaku selama 60 menit. Abaikan email ini jika Anda tidak meminta reset password.</p>
    `,
  });
}
