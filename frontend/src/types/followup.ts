import type { TaskPriority } from './task';

export type FollowupStatus = 'OPEN' | 'IN_PROGRESS' | 'WAITING' | 'COMPLETED' | 'CANCELLED';

export interface FollowupItem {
  id: string;
  projectId: string;
  assigneeId: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: FollowupStatus;
  dueDate: string;
  remarks: string | null;
  completedAt: string | null;
  createdAt: string;
  project: { id: string; code: string; name: string };
  assignee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
  };
}
