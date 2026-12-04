import { z } from 'zod';
import { USER_STATUSES } from './constants';

export const authUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  status: z.enum(USER_STATUSES),
  isSuperAdmin: z.boolean(),
  canCreateOrganization: z.boolean(),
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

export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1, 'Password saat ini wajib diisi.'),
  newPassword: z.string().min(10, 'Password minimal 10 karakter.').max(128),
});

export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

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
