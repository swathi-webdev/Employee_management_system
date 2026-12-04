import { FollowupStatus, Prisma, TaskPriority } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

const followupInclude = {
  project: { select: { id: true, code: true, name: true } },
  assignee: {
    select: {
      id: true,
      userId: true,
      employeeCode: true,
      firstName: true,
      lastName: true
    }
  },
  createdBy: { select: { id: true, email: true } }
} satisfies Prisma.FollowupInclude;

export const followupsRepository = {
  async findMany(params: {
    projectId?: string;
    assigneeId?: string;
    status?: FollowupStatus;
    priority?: TaskPriority;
    search?: string;
    skip: number;
    take: number;
  }) {
    const where: Prisma.FollowupWhereInput = {
      project: { deletedAt: null },
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.assigneeId ? { assigneeId: params.assigneeId } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.priority ? { priority: params.priority } : {}),
      ...(params.search
        ? {
            OR: [
              { title: { contains: params.search, mode: 'insensitive' } },
              { remarks: { contains: params.search, mode: 'insensitive' } }
            ]
          }
        : {})
    };

    const [items, total] = await Promise.all([
      prisma.followup.findMany({
        where,
        include: followupInclude,
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
        skip: params.skip,
        take: params.take
      }),
      prisma.followup.count({ where })
    ]);

    return { items, total };
  },

  findById(id: string) {
    return prisma.followup.findUnique({
      where: { id },
      include: followupInclude
    });
  },

  create(data: {
    projectId: string;
    assigneeId: string;
    createdById: string;
    title: string;
    description: string | null;
    priority: TaskPriority;
    dueDate: Date;
    remarks: string | null;
  }) {
    return prisma.followup.create({
      data,
      include: followupInclude
    });
  },

  update(id: string, data: Prisma.FollowupUpdateInput) {
    return prisma.followup.update({
      where: { id },
      data,
      include: followupInclude
    });
  }
};
