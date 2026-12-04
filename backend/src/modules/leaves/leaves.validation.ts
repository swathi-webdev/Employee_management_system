import { RequestStatus } from '@prisma/client';
import { z } from 'zod';

export const leaveIdParamSchema = z.object({
  id: z.string().uuid('Invalid leave request ID')
});

export const createLeaveTypeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2).max(80),
  defaultDaysPerYear: z.coerce.number().min(0).max(365),
  isPaid: z.boolean().default(true)
});

export const listLeaveBalancesQuerySchema = z.object({
  employeeId: z.string().uuid().optional(),
  year: z.coerce.number().int().min(2020).max(2100).optional()
});

export const listLeaveRequestsQuerySchema = z.object({
  employeeId: z.string().uuid().optional(),
  status: z.nativeEnum(RequestStatus).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export const createLeaveRequestSchema = z
  .object({
    leaveTypeId: z.string().uuid('Valid leave type is required'),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    reason: z.string().trim().max(1000).optional().default('')
  })
  .refine((v) => v.endDate >= v.startDate, {
    path: ['endDate'],
    message: 'End date must be on or after start date'
  });

export const reviewLeaveRequestSchema = z.object({
  adminRemarks: z.string().trim().max(1000).optional().nullable()
});

export type CreateLeaveTypeInput = z.infer<typeof createLeaveTypeSchema>;
export type ListLeaveBalancesQuery = z.infer<typeof listLeaveBalancesQuerySchema>;
export type ListLeaveRequestsQuery = z.infer<typeof listLeaveRequestsQuerySchema>;
export type CreateLeaveRequestInput = z.infer<typeof createLeaveRequestSchema>;
export type ReviewLeaveRequestInput = z.infer<typeof reviewLeaveRequestSchema>;
