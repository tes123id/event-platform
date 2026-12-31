import { z } from 'zod';
import { USER_STATUSES } from './constants';

export const authUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  status: z.enum(USER_STATUSES),
  isSuperAdmin: z.boolean(),
  isEnvSuperAdmin: z.boolean(),
  canCreateOrganization: z.boolean(),
  maxOrganizations: z.number().int().min(1).nullable(),
  maxActiveEvents: z.number().int().min(1).nullable(),
  phone: z.string().nullable(),
  emailVerified: z.boolean(),
  phoneVerified: z.boolean(),
  twoFactorEnabled: z.boolean(),
  twoFactorEmailEnabled: z.boolean(),
  rejectionReason: z.string().nullable().optional(),
  suspensionReason: z.string().nullable().optional(),
  createdAt: z.string(),
});

export type AuthUser = z.infer<typeof authUserSchema>;

export const registerRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(10, 'Password minimal 10 karakter.').max(128),
  termsAccepted: z.literal(true),
});

export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const loginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export const verifyPasswordRequestSchema = z.object({
  password: z.string().min(1, 'Password wajib diisi.'),
});

export type VerifyPasswordRequest = z.infer<typeof verifyPasswordRequestSchema>;

export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1, 'Password saat ini wajib diisi.'),
  newPassword: z.string().min(10, 'Password minimal 10 karakter.').max(128),
});

export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const updateProfileRequestSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter.').max(120),
});

export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;

export const phoneSchema = z
  .string()
  .trim()
  .min(6, 'Nomor WhatsApp minimal 6 digit.')
  .max(30)
  .regex(/^[+0-9 ()-]+$/, 'Nomor WhatsApp hanya boleh berisi angka, spasi, +, -, atau kurung.');

export const changeEmailRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email tidak valid.'),
  password: z.string().min(1, 'Password wajib diisi.'),
});

export type ChangeEmailRequest = z.infer<typeof changeEmailRequestSchema>;

export const updatePhoneRequestSchema = z.object({
  phone: phoneSchema,
});

export type UpdatePhoneRequest = z.infer<typeof updatePhoneRequestSchema>;

export const verificationCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Kode verifikasi harus 6 digit.');

export type VerificationCodeRequest = z.infer<typeof verificationCodeSchema>;

export const twoFactorEnableRequestSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Kode 2FA harus 6 digit.'),
});

export const twoFactorDisableRequestSchema = z.object({
  password: z.string().min(1),
  code: z.string().trim().min(6).max(32),
});

export const twoFactorLoginRequestSchema = z.object({
  challengeToken: z.string().min(20),
  code: z.string().trim().min(6).max(32),
});

export const twoFactorLoginEmailRequestSchema = z.object({
  challengeToken: z.string().min(20),
});

export const twoFactorEmailDisableRequestSchema = z.object({
  password: z.string().min(1, 'Password wajib diisi.'),
});

export type TwoFactorEnableRequest = z.infer<typeof twoFactorEnableRequestSchema>;
export type TwoFactorDisableRequest = z.infer<typeof twoFactorDisableRequestSchema>;
export type TwoFactorLoginRequest = z.infer<typeof twoFactorLoginRequestSchema>;

export const loginResultSchema = z.object({
  user: authUserSchema.optional(),
  requiresTwoFactor: z.boolean().optional(),
  challengeToken: z.string().optional(),
  method: z.enum(['totp', 'email']).optional(),
  emailHint: z.string().optional(),
  emailTwoFactorAvailable: z.boolean().optional(),
});

export type LoginResult = z.infer<typeof loginResultSchema>;

export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const forgotPasswordRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const resetPasswordRequestSchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: z.string().min(10, 'Password minimal 10 karakter.').max(128),
});

export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

export const authResponseSchema = z.object({
  user: authUserSchema,
});

export type AuthResponse = z.infer<typeof authResponseSchema>;

export const passkeyCredentialResponseSchema = z.object({
  id: z.string().min(1),
  rawId: z.string().min(1),
  type: z.string().min(1),
  response: z.record(z.string(), z.unknown()),
  clientExtensionResults: z.record(z.string(), z.unknown()).optional(),
});

export const passkeyRegistrationVerifyRequestSchema = z.object({
  challengeId: z.string().min(1),
  name: z.string().trim().min(1).max(80).optional(),
  response: passkeyCredentialResponseSchema,
});

export type PasskeyRegistrationVerifyRequest = z.infer<
  typeof passkeyRegistrationVerifyRequestSchema
>;

export const passkeyAuthenticationVerifyRequestSchema = z.object({
  challengeId: z.string().min(1),
  response: passkeyCredentialResponseSchema,
});

export type PasskeyAuthenticationVerifyRequest = z.infer<
  typeof passkeyAuthenticationVerifyRequestSchema
>;

export const passkeyLoginOptionsRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email().optional(),
});

export type PasskeyLoginOptionsRequest = z.infer<typeof passkeyLoginOptionsRequestSchema>;

export const passkeySummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  deviceType: z.string().nullable(),
  backedUp: z.boolean(),
  transports: z.array(z.string()),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});

export type PasskeySummary = z.infer<typeof passkeySummarySchema>;
