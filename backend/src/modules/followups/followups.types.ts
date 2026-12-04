import { FollowupStatus, TaskPriority } from '@prisma/client';

export interface FollowupDTO {
  id: string;
  projectId: string;
  assigneeId: string;
  createdById: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: FollowupStatus;
  dueDate: Date;
  remarks: string | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
