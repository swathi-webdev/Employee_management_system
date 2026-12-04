import { EmployeeStatus } from '@prisma/client';
import { z } from 'zod';
import { strongPasswordSchema } from '../auth/auth.validation.js';

export const employeeIdParamSchema = z.object({
  id: z.string().uuid('Invalid employee ID')
});

export const listEmployeesQuerySchema = z.object({
  search: z.string().trim().optional(),
  departmentId: z.string().uuid().optional(),
  status: z.nativeEnum(EmployeeStatus).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export const createEmployeeSchema = z
  .object({
    email: z.string().trim().email('Valid email is required').toLowerCase(),
    employeeCode: z
      .string()
      .trim()
      .min(2, 'Employee code is required')
      .max(40)
      .transform((v) => v.toUpperCase()),
    firstName: z.string().trim().min(1, 'First name is required').max(100),
    lastName: z.string().trim().min(1, 'Last name is required').max(100),
    designation: z.string().trim().min(2, 'Designation is required').max(120),
    phone: z.string().trim().max(30).optional().nullable(),
    departmentId: z.string().uuid('Invalid department ID').optional().nullable(),
    joinDate: z.coerce.date(),
    credentialMode: z
      .enum(['TEMPORARY_PASSWORD', 'CUSTOM_PASSWORD', 'ACTIVATION_LINK'])
      .default('TEMPORARY_PASSWORD'),
    initialPassword: strongPasswordSchema.optional(),
    mustChangePassword: z.boolean().optional()
  })
  .superRefine((val, ctx) => {
    if (val.credentialMode === 'CUSTOM_PASSWORD' && !val.initialPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['initialPassword'],
        message: 'Initial password is required when using custom password mode'
      });
    }
  });

export const updateEmployeeSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase().optional(),
  newPassword: strongPasswordSchema.optional(),
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  designation: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  joinDate: z.coerce.date().optional()
});

export const updateMyProfileSchema = z.object({
  phone: z.string().trim().max(30).optional().nullable()
});

export const updateEmployeeStatusSchema = z.object({
  status: z.nativeEnum(EmployeeStatus)
});

export type ListEmployeesQuery = z.infer<typeof listEmployeesQuerySchema>;
export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
export type UpdateMyProfileInput = z.infer<typeof updateMyProfileSchema>;
export type UpdateEmployeeStatusInput = z.infer<typeof updateEmployeeStatusSchema>;
