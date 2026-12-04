import { ProjectStatus } from '@prisma/client';
import { z } from 'zod';

export const projectIdParamSchema = z.object({
  id: z.string().uuid('Invalid project ID')
});

export const projectMemberParamSchema = z.object({
  id: z.string().uuid('Invalid project ID'),
  employeeId: z.string().uuid('Invalid employee ID')
});

export const listProjectsQuerySchema = z.object({
  search: z.string().trim().optional(),
  status: z.nativeEnum(ProjectStatus).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export const createProjectSchema = z
  .object({
    code: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z
        .string()
        .trim()
        .min(2, 'Project code is required')
        .max(40)
        .transform((v) => v.toUpperCase())
        .optional()
    ),
    name: z.string().trim().min(2, 'Project name is required').max(160),
    description: z.string().trim().max(2000).optional().nullable(),
    status: z.nativeEnum(ProjectStatus).default(ProjectStatus.PLANNED),
    startDate: z.coerce.date(),
    endDate: z.coerce.date().optional().nullable()
  })
  .refine((v) => !v.endDate || v.endDate >= v.startDate, {
    path: ['endDate'],
    message: 'End date must be on or after start date'
  });

export const updateProjectSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .transform((v) => v.toUpperCase())
      .optional(),
    name: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(2000).optional().nullable(),
    status: z.nativeEnum(ProjectStatus).optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional().nullable()
  })
  .refine(
    (v) => !(v.startDate && v.endDate && v.endDate < v.startDate),
    {
      path: ['endDate'],
      message: 'End date must be on or after start date'
    }
  );

export const addProjectMemberSchema = z.object({
  employeeId: z.string().uuid('Valid employeeId is required'),
  projectRole: z.string().trim().min(2).max(60).default('MEMBER')
});

export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type AddProjectMemberInput = z.infer<typeof addProjectMemberSchema>;
