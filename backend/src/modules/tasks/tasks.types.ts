import { TaskPriority, TaskStatus } from '@prisma/client';

export interface TaskDTO {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  startDate: Date;
  dueDate: Date;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  project: {
    id: string;
    code: string;
    name: string;
  };
  creator: {
    id: string;
    email: string;
  };
  assignee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
  } | null;
  _count?: {
    comments: number;
  };
}
