import { TaskPriority, TaskStatus } from '@prisma/client';
import { z } from 'zod';

export const taskIdParamSchema = z.object({
  id: z.string().uuid('Invalid task ID')
});

export const listTasksQuerySchema = z.object({
  projectId: z.string().uuid().optional(),
  assigneeId: z.string().uuid().optional(),
  status: z.nativeEnum(TaskStatus).optional(),
  priority: z.nativeEnum(TaskPriority).optional(),
  overdue: z.enum(['true', 'false']).optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export const createTaskSchema = z
  .object({
    projectId: z.string().uuid('Valid projectId is required'),
    title: z.string().trim().min(2, 'Task title is required').max(200),
    description: z.string().trim().max(4000).optional().nullable(),
    assigneeId: z.string().uuid().optional().nullable(),
    priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
    status: z.nativeEnum(TaskStatus).default(TaskStatus.TODO),
    startDate: z.coerce.date(),
    dueDate: z.coerce.date()
  })
  .refine((v) => v.dueDate >= v.startDate, {
    path: ['dueDate'],
    message: 'Due date must be on or after start date'
  });

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(4000).optional().nullable(),
    assigneeId: z.string().uuid().optional().nullable(),
    priority: z.nativeEnum(TaskPriority).optional(),
    startDate: z.coerce.date().optional(),
    dueDate: z.coerce.date().optional()
  })
  .refine((v) => !(v.startDate && v.dueDate && v.dueDate < v.startDate), {
    path: ['dueDate'],
    message: 'Due date must be on or after start date'
  });

export const updateTaskStatusSchema = z.object({
  status: z.nativeEnum(TaskStatus),
  remarks: z.string().trim().max(1000).optional().nullable()
});

export const createTaskCommentSchema = z.object({
  content: z.string().trim().min(1, 'Comment cannot be empty').max(2000)
});

export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type UpdateTaskStatusInput = z.infer<typeof updateTaskStatusSchema>;
export type CreateTaskCommentInput = z.infer<typeof createTaskCommentSchema>;
