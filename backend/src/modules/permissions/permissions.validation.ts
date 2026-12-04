import { RequestStatus } from '@prisma/client';
import { z } from 'zod';

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export const permissionIdParamSchema = z.object({
  id: z.string().uuid('Invalid permission request ID')
});

export const listPermissionsQuerySchema = z.object({
  employeeId: z.string().uuid().optional(),
  status: z.nativeEnum(RequestStatus).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export const createPermissionRequestSchema = z
  .object({
    requestDate: z.coerce.date(),
    startTime: z.string().regex(timeRegex, 'Start time must be HH:MM'),
    endTime: z.string().regex(timeRegex, 'End time must be HH:MM'),
    reason: z.string().trim().min(5, 'Reason must be at least 5 characters').max(1000)
  })
  .refine((v) => timeToMinutes(v.endTime) > timeToMinutes(v.startTime), {
    path: ['endTime'],
    message: 'End time must be after start time'
  });

export const reviewPermissionSchema = z.object({
  adminRemarks: z.string().trim().max(1000).optional().nullable()
});

export type ListPermissionsQuery = z.infer<typeof listPermissionsQuerySchema>;
export type CreatePermissionRequestInput = z.infer<typeof createPermissionRequestSchema>;
export type ReviewPermissionInput = z.infer<typeof reviewPermissionSchema>;
