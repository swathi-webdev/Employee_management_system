import { Prisma, ProjectStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

const projectSelect = {
  id: true,
  code: true,
  name: true,
  description: true,
  status: true,
  startDate: true,
  endDate: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: {
      members: true,
      tasks: true
    }
  }
} satisfies Prisma.ProjectSelect;

const memberSelect = {
  id: true,
  projectId: true,
  employeeId: true,
  projectRole: true,
  assignedAt: true,
  employee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      designation: true,
      department: {
        select: { id: true, name: true, code: true }
      }
    }
  }
} satisfies Prisma.ProjectMemberSelect;

export const projectsRepository = {
  async findMany(params: {
    search?: string;
    status?: ProjectStatus;
    employeeId?: string;
    skip: number;
    take: number;
  }) {
    const where: Prisma.ProjectWhereInput = {
      deletedAt: null,
      ...(params.status ? { status: params.status } : {}),
      ...(params.employeeId
        ? { members: { some: { employeeId: params.employeeId } } }
        : {}),
      ...(params.search
        ? {
            OR: [
              { code: { contains: params.search, mode: 'insensitive' } },
              { name: { contains: params.search, mode: 'insensitive' } }
            ]
          }
        : {})
    };

    const [items, total] = await Promise.all([
      prisma.project.findMany({
        where,
        select: projectSelect,
        orderBy: [{ createdAt: 'desc' }],
        skip: params.skip,
        take: params.take
      }),
      prisma.project.count({ where })
    ]);

    return { items, total };
  },

  findById(id: string) {
    return prisma.project.findFirst({
      where: { id, deletedAt: null },
      select: {
        ...projectSelect,
        members: {
          select: memberSelect,
          orderBy: { assignedAt: 'asc' }
        }
      }
    });
  },

  findByCode(code: string) {
    return prisma.project.findUnique({ where: { code } });
  },

  async generateNextCode(): Promise<string> {
    const existing = await prisma.project.findMany({
      where: { code: { startsWith: 'PRJ-' } },
      select: { code: true }
    });

    let maxNum = 0;
    for (const row of existing) {
      const match = /^PRJ-(\d+)$/.exec(row.code);
      if (match) {
        const num = Number.parseInt(match[1]!, 10);
        if (Number.isFinite(num) && num > maxNum) {
          maxNum = num;
        }
      }
    }

    let nextNum = maxNum + 1;
    while (nextNum < maxNum + 1000) {
      const candidate = `PRJ-${String(nextNum).padStart(4, '0')}`;
      const taken = existing.some((row) => row.code === candidate);
      if (!taken) {
        return candidate;
      }
      nextNum += 1;
    }

    return `PRJ-${Date.now().toString().slice(-6)}`;
  },

  async isMember(projectId: string, employeeId: string): Promise<boolean> {
    const member = await prisma.projectMember.findUnique({
      where: {
        projectId_employeeId: { projectId, employeeId }
      },
      select: { id: true }
    });
    return Boolean(member);
  },

  create(data: Prisma.ProjectCreateInput) {
    return prisma.project.create({
      data,
      select: projectSelect
    });
  },

  update(id: string, data: Prisma.ProjectUpdateInput) {
    return prisma.project.update({
      where: { id },
      data,
      select: projectSelect
    });
  },

  softDelete(id: string) {
    return prisma.project.update({
      where: { id },
      data: { deletedAt: new Date() }
    });
  },

  listMembers(projectId: string) {
    return prisma.projectMember.findMany({
      where: { projectId },
      select: memberSelect,
      orderBy: { assignedAt: 'asc' }
    });
  },

  addMember(projectId: string, employeeId: string, projectRole: string, assignedById: string) {
    return prisma.projectMember.create({
      data: {
        projectId,
        employeeId,
        projectRole,
        assignedById
      },
      select: memberSelect
    });
  },

  removeMember(projectId: string, employeeId: string) {
    return prisma.projectMember.delete({
      where: {
        projectId_employeeId: { projectId, employeeId }
      }
    });
  }
};
