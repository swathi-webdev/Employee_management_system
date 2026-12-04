import { z } from 'zod';

export const projectReportParamsSchema = z.object({
  projectId: z.string().uuid('Invalid project ID')
});

export const employeeReportParamsSchema = z.object({
  employeeId: z.string().uuid('Invalid employee ID')
});

export const employeeReportQuerySchema = z
  .object({
    period: z.enum(['daily', 'weekly', 'monthly', 'custom']).default('monthly'),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional()
  })
  .refine(
    (v) => v.period !== 'custom' || (Boolean(v.from) && Boolean(v.to) && v.to! >= v.from!),
    {
      path: ['to'],
      message: 'Custom period requires valid from and to dates (to >= from)'
    }
  );

export type EmployeeReportQuery = z.infer<typeof employeeReportQuerySchema>;
