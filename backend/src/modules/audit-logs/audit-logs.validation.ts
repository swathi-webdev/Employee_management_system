import { z } from 'zod';

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const listAuditLogsQuerySchema = z.object({
  action: z.string().trim().optional(),
  entityType: z.string().trim().optional(),
  actorUserId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export const updateSettingsSchema = z.object({
  organizationName: z.string().trim().min(2).max(160).optional(),
  timezone: z
    .string()
    .trim()
    .refine(isValidTimeZone, 'Invalid IANA timezone (e.g. Asia/Kolkata)')
    .optional(),
  punchInCutoffTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Cutoff time must be HH:MM')
    .optional(),
  lateGraceMinutes: z.coerce.number().int().min(0).max(120).optional()
});

export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
