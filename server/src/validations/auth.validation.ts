import { z } from 'zod';

export const displayNameSchema = z.string().trim().min(2).max(24);
const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

// bcrypt only reads the first 72 bytes of a password.
const newPasswordSchema = z
  .string()
  .min(8, 'must be at least 8 characters')
  .regex(/\p{Lu}/u, 'needs a capital letter')
  .regex(/\p{Ll}/u, 'needs a small letter')
  .regex(/\d/, 'needs a number')
  .regex(/[^\p{L}\p{N}\s]/u, 'needs a special character, such as ! or #')
  .refine((value) => Buffer.byteLength(value) <= 72, 'must be at most 72 bytes');
/** User id, then 32 random bytes in base64url. */
const tokenSchema = z.string().regex(/^[0-9a-f]{24}\.[\w-]{43}$/, 'This link is incomplete');

export const registerSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  displayName: displayNameSchema,
});

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(200) });

export const guestSchema = z.object({ displayName: displayNameSchema });

export const verifyEmailSchema = z.object({ token: tokenSchema });
export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({ token: tokenSchema, password: newPasswordSchema });

export const renameSchema = z.object({ displayName: displayNameSchema });
export const changeEmailSchema = z.object({ email: emailSchema, password: z.string().min(1).max(200) });
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  password: newPasswordSchema,
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ChangeEmailInput = z.infer<typeof changeEmailSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
