export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type TaskStatus =
  | 'TODO'
  | 'IN_PROGRESS'
  | 'PENDING_REVIEW'
  | 'COMPLETED'
  | 'ON_HOLD'
  | 'REJECTED';

export interface TaskItem {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  startDate: string;
  dueDate: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  project: { id: string; code: string; name: string };
  creator: { id: string; email: string };
  assignee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
  } | null;
  _count?: { comments: number };
}

export interface TaskCommentItem {
  id: string;
  taskId: string;
  content: string;
  createdAt: string;
  author: {
    id: string;
    email: string;
    role: string;
    employee: { firstName: string; lastName: string } | null;
  };
}

export interface TaskStatusHistoryItem {
  id: string;
  fromStatus: TaskStatus | null;
  toStatus: TaskStatus;
  remarks: string | null;
  changedAt: string;
  changedBy: {
    id: string;
    email: string;
    employee: { firstName: string; lastName: string } | null;
  };
}
