import { z } from 'zod';

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one digit');

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required')
});

export const registerAdminSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: strongPasswordSchema,
  setupKey: z.string().trim().optional()
});

export const createAdminUserSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: strongPasswordSchema.optional(),
  mustChangePassword: z.boolean().optional()
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: strongPasswordSchema
});

export const activateAccountSchema = z.object({
  token: z.string().min(16, 'Valid activation token is required'),
  newPassword: strongPasswordSchema
});

export const adminResetPasswordSchema = z
  .object({
    userId: z.string().uuid('Valid userId is required'),
    mode: z
      .enum(['TEMPORARY_PASSWORD', 'CUSTOM_PASSWORD', 'ACTIVATION_LINK'])
      .default('TEMPORARY_PASSWORD'),
    newPassword: strongPasswordSchema.optional(),
    mustChangePassword: z.boolean().optional()
  })
  .superRefine((val, ctx) => {
    if (val.mode === 'CUSTOM_PASSWORD' && !val.newPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['newPassword'],
        message: 'New password is required when using custom password mode'
      });
    }
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterAdminInput = z.infer<typeof registerAdminSchema>;
export type CreateAdminUserInput = z.infer<typeof createAdminUserSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type ActivateAccountInput = z.infer<typeof activateAccountSchema>;
export type AdminResetPasswordInput = z.infer<typeof adminResetPasswordSchema>;
