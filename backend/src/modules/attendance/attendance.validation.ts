import { AttendanceStatus, LatePermissionStatus } from '@prisma/client';
import { z } from 'zod';

export const lateRequestIdParamSchema = z.object({
  id: z.string().uuid('Invalid late punch request ID')
});

export const listAttendanceQuerySchema = z.object({
  employeeId: z.string().uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  status: z.nativeEnum(AttendanceStatus).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional()
});

export const createLatePunchRequestSchema = z
  .object({
    targetDate: z.coerce.date(),
    requestedWindowStart: z.coerce.date(),
    requestedWindowEnd: z.coerce.date(),
    reason: z.string().trim().min(2, 'Please provide a reason (at least 2 characters)').max(1000)
  })
  .refine((v) => v.requestedWindowEnd > v.requestedWindowStart, {
    path: ['requestedWindowEnd'],
    message: 'Window end time must be after window start time'
  });

export const listLateRequestsQuerySchema = z.object({
  employeeId: z.string().uuid().optional(),
  status: z.nativeEnum(LatePermissionStatus).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional()
});

export const reviewLatePunchSchema = z.object({
  adminRemarks: z.string().trim().max(1000).optional().nullable(),
  approvedUntil: z.coerce.date().optional()
});

export type ListAttendanceQuery = z.infer<typeof listAttendanceQuerySchema>;
export type CreateLatePunchRequestInput = z.infer<typeof createLatePunchRequestSchema>;
export type ListLateRequestsQuery = z.infer<typeof listLateRequestsQuerySchema>;
export type ReviewLatePunchInput = z.infer<typeof reviewLatePunchSchema>;
