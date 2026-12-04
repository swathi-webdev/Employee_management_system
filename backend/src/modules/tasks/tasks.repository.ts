import { Prisma, TaskPriority, TaskStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

const taskSelect = {
  id: true,
  projectId: true,
  title: true,
  description: true,
  priority: true,
  status: true,
  startDate: true,
  dueDate: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  project: {
    select: { id: true, code: true, name: true }
  },
  creator: {
    select: { id: true, email: true }
  },
  assignee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true
    }
  },
  _count: {
    select: { comments: true }
  }
} satisfies Prisma.TaskSelect;

export const tasksRepository = {
  async findMany(params: {
    projectId?: string;
    assigneeId?: string;
    status?: TaskStatus;
    priority?: TaskPriority;
    overdueOnly?: boolean;
    search?: string;
    memberEmployeeId?: string;
    skip: number;
    take: number;
  }) {
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    const where: Prisma.TaskWhereInput = {
      project: {
        deletedAt: null,
        ...(params.memberEmployeeId
          ? { members: { some: { employeeId: params.memberEmployeeId } } }
          : {})
      },
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.assigneeId ? { assigneeId: params.assigneeId } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.priority ? { priority: params.priority } : {}),
      ...(params.overdueOnly
        ? {
            dueDate: { lt: todayStart },
            status: { notIn: [TaskStatus.COMPLETED, TaskStatus.REJECTED] }
          }
        : {}),
      ...(params.search
        ? {
            OR: [
              { title: { contains: params.search, mode: 'insensitive' } },
              { description: { contains: params.search, mode: 'insensitive' } }
            ]
          }
        : {})
    };

    const [items, total] = await Promise.all([
      prisma.task.findMany({
        where,
        select: taskSelect,
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
        skip: params.skip,
        take: params.take
      }),
      prisma.task.count({ where })
    ]);

    return { items, total };
  },

  findById(id: string) {
    return prisma.task.findUnique({
      where: { id },
      select: taskSelect
    });
  },

  createWithHistory(data: {
    projectId: string;
    title: string;
    description: string | null;
    creatorId: string;
    assigneeId: string | null;
    priority: TaskPriority;
    status: TaskStatus;
    startDate: Date;
    dueDate: Date;
    completedAt: Date | null;
  }) {
    return prisma.$transaction(async (tx) => {
      const task = await tx.task.create({
        data,
        select: taskSelect
      });

      await tx.taskStatusHistory.create({
        data: {
          taskId: task.id,
          fromStatus: null,
          toStatus: data.status,
          changedById: data.creatorId,
          remarks: 'Task created'
        }
      });

      return task;
    });
  },

  update(id: string, data: Prisma.TaskUpdateInput) {
    return prisma.task.update({
      where: { id },
      data,
      select: taskSelect
    });
  },

  updateStatusWithHistory(params: {
    taskId: string;
    fromStatus: TaskStatus;
    toStatus: TaskStatus;
    completedAt: Date | null;
    changedById: string;
    remarks: string | null;
  }) {
    return prisma.$transaction(async (tx) => {
      const task = await tx.task.update({
        where: { id: params.taskId },
        data: {
          status: params.toStatus,
          completedAt: params.completedAt
        },
        select: taskSelect
      });

      await tx.taskStatusHistory.create({
        data: {
          taskId: params.taskId,
          fromStatus: params.fromStatus,
          toStatus: params.toStatus,
          changedById: params.changedById,
          remarks: params.remarks
        }
      });

      return task;
    });
  },

  listHistory(taskId: string) {
    return prisma.taskStatusHistory.findMany({
      where: { taskId },
      include: {
        changedBy: {
          select: {
            id: true,
            email: true,
            employee: { select: { firstName: true, lastName: true } }
          }
        }
      },
      orderBy: { changedAt: 'desc' }
    });
  },

  listComments(taskId: string) {
    return prisma.taskComment.findMany({
      where: { taskId },
      include: {
        author: {
          select: {
            id: true,
            email: true,
            role: true,
            employee: { select: { firstName: true, lastName: true } }
          }
        }
      },
      orderBy: { createdAt: 'asc' }
    });
  },

  addComment(taskId: string, authorId: string, content: string) {
    return prisma.taskComment.create({
      data: { taskId, authorId, content },
      include: {
        author: {
          select: {
            id: true,
            email: true,
            role: true,
            employee: { select: { firstName: true, lastName: true } }
          }
        }
      }
    });
  }
};
