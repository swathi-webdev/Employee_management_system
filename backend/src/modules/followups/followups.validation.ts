import { FollowupStatus, TaskPriority } from '@prisma/client';
import { z } from 'zod';

export const followupIdParamSchema = z.object({
  id: z.string().uuid('Invalid follow-up ID')
});

export const listFollowupsQuerySchema = z.object({
  projectId: z.string().uuid().optional(),
  assigneeId: z.string().uuid().optional(),
  status: z.nativeEnum(FollowupStatus).optional(),
  priority: z.nativeEnum(TaskPriority).optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export const createFollowupSchema = z.object({
  projectId: z.string().uuid('Valid project is required'),
  assigneeId: z.string().uuid('Valid assignee is required').optional(),
  title: z.string().trim().min(2, 'Title is required').max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
  dueDate: z.coerce.date(),
  remarks: z.string().trim().max(1000).optional().nullable()
});

export const updateFollowupSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  assigneeId: z.string().uuid().optional(),
  priority: z.nativeEnum(TaskPriority).optional(),
  status: z.nativeEnum(FollowupStatus).optional(),
  dueDate: z.coerce.date().optional(),
  remarks: z.string().trim().max(1000).optional().nullable()
});

export type ListFollowupsQuery = z.infer<typeof listFollowupsQuerySchema>;
export type CreateFollowupInput = z.infer<typeof createFollowupSchema>;
export type UpdateFollowupInput = z.infer<typeof updateFollowupSchema>;
