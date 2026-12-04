import { z } from 'zod';

export const uuidParamSchema = z.object({
  id: z.string().uuid('Invalid department ID')
});

export const listDepartmentsQuerySchema = z.object({
  search: z.string().trim().optional(),
  isActive: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export const createDepartmentSchema = z.object({
  name: z.string().trim().min(2, 'Department name must be at least 2 characters').max(120),
  code: z
    .string()
    .trim()
    .min(2, 'Code must be at least 2 characters')
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, 'Code may contain letters, numbers, - and _')
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().max(500).optional().nullable(),
  managerId: z.string().uuid('Invalid manager ID').optional().nullable()
});

export const updateDepartmentSchema = createDepartmentSchema.partial().extend({
  isActive: z.boolean().optional()
});

export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;
export type ListDepartmentsQuery = z.infer<typeof listDepartmentsQuerySchema>;
