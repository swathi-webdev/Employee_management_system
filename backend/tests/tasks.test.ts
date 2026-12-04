import { ProjectStatus, Role, TaskPriority, TaskStatus } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { projectsRepository } from '../src/modules/projects/projects.repository.js';
import { tasksRepository } from '../src/modules/tasks/tasks.repository.js';
import { signAccessToken } from '../src/utils/jwt.js';

function mockAuthUser(role: Role, employeeId: string | null = null) {
  vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
    id: '11111111-1111-4111-8111-111111111111',
    email: role === Role.ADMIN ? 'admin@ems.local' : 'emp@ems.local',
    role,
    isActive: true,
    mustChangePassword: false,
    employee: employeeId ? { id: employeeId, status: 'ACTIVE', deletedAt: null } : null
  } as never);
}

describe('Tasks API', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('prevents EMPLOYEE from creating a task in an unassigned project', async () => {
    const empId = '22222222-2222-4222-8222-222222222222';
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.EMPLOYEE,
      employeeId: empId
    });
    mockAuthUser(Role.EMPLOYEE, empId);

    vi.spyOn(projectsRepository, 'findById').mockResolvedValueOnce({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      code: 'PRJ-01',
      name: 'Alpha',
      description: null,
      status: ProjectStatus.ACTIVE,
      startDate: new Date(),
      endDate: null,
      createdById: '11111111-1111-4111-8111-111111111111',
      createdAt: new Date(),
      updatedAt: new Date(),
      _count: { members: 1, tasks: 0 },
      members: []
    });
    vi.spyOn(projectsRepository, 'isMember').mockResolvedValueOnce(false);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/tasks')
      .set('Cookie', [`ems_session=${token}`, 'ems_csrf=csrf123'])
      .set('X-CSRF-Token', 'csrf123')
      .send({
        projectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        title: 'Unauthorized task',
        startDate: '2026-06-01',
        dueDate: '2026-06-05'
      });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PROJECT_ACCESS_DENIED');
  });

  it('allows EMPLOYEE to create task in assigned project (no 10:00 AM cutoff restriction)', async () => {
    const empId = '22222222-2222-4222-8222-222222222222';
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.EMPLOYEE,
      employeeId: empId
    });
    mockAuthUser(Role.EMPLOYEE, empId);

    vi.spyOn(projectsRepository, 'findById').mockResolvedValueOnce({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      code: 'PRJ-01',
      name: 'Alpha',
      description: null,
      status: ProjectStatus.ACTIVE,
      startDate: new Date(),
      endDate: null,
      createdById: '11111111-1111-4111-8111-111111111111',
      createdAt: new Date(),
      updatedAt: new Date(),
      _count: { members: 1, tasks: 0 },
      members: []
    });
    vi.spyOn(projectsRepository, 'isMember').mockResolvedValueOnce(true);
    vi.spyOn(tasksRepository, 'createWithHistory').mockResolvedValueOnce({
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      projectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      title: 'Evening task entry',
      description: null,
      priority: TaskPriority.HIGH,
      status: TaskStatus.TODO,
      startDate: new Date('2026-06-01'),
      dueDate: new Date('2026-06-05'),
      completedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      project: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', code: 'PRJ-01', name: 'Alpha' },
      creator: { id: '11111111-1111-4111-8111-111111111111', email: 'emp@ems.local' },
      assignee: null,
      _count: { comments: 0 }
    });
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValueOnce({} as never);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/tasks')
      .set('Cookie', [`ems_session=${token}`, 'ems_csrf=csrf123'])
      .set('X-CSRF-Token', 'csrf123')
      .send({
        projectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        title: 'Evening task entry',
        priority: 'HIGH',
        startDate: '2026-06-01',
        dueDate: '2026-06-05'
      });

    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe('Evening task entry');
  });

  it('sets completedAt and records status history when moving task to COMPLETED', async () => {
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.ADMIN
    });
    mockAuthUser(Role.ADMIN);

    vi.spyOn(tasksRepository, 'findById').mockResolvedValueOnce({
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      projectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      title: 'Verify build',
      description: null,
      priority: TaskPriority.MEDIUM,
      status: TaskStatus.IN_PROGRESS,
      startDate: new Date('2026-06-01'),
      dueDate: new Date('2026-06-05'),
      completedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      project: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', code: 'PRJ-01', name: 'Alpha' },
      creator: { id: '11111111-1111-4111-8111-111111111111', email: 'admin@ems.local' },
      assignee: null,
      _count: { comments: 0 }
    });
    vi.spyOn(projectsRepository, 'findById').mockResolvedValueOnce({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      code: 'PRJ-01',
      name: 'Alpha',
      description: null,
      status: ProjectStatus.ACTIVE,
      startDate: new Date(),
      endDate: null,
      createdById: '11111111-1111-4111-8111-111111111111',
      createdAt: new Date(),
      updatedAt: new Date(),
      _count: { members: 1, tasks: 1 },
      members: []
    });
    const updateSpy = vi
      .spyOn(tasksRepository, 'updateStatusWithHistory')
      .mockResolvedValueOnce({
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        projectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        title: 'Verify build',
        description: null,
        priority: TaskPriority.MEDIUM,
        status: TaskStatus.COMPLETED,
        startDate: new Date('2026-06-01'),
        dueDate: new Date('2026-06-05'),
        completedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        project: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', code: 'PRJ-01', name: 'Alpha' },
        creator: { id: '11111111-1111-4111-8111-111111111111', email: 'admin@ems.local' },
        assignee: null,
        _count: { comments: 0 }
      });
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValueOnce({} as never);

    const app = createApp();
    const res = await request(app)
      .patch('/api/v1/tasks/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/status')
      .set('Cookie', [`ems_session=${token}`, 'ems_csrf=csrf123'])
      .set('X-CSRF-Token', 'csrf123')
      .send({ status: 'COMPLETED', remarks: 'All checks passed' });

    expect(res.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        fromStatus: TaskStatus.IN_PROGRESS,
        toStatus: TaskStatus.COMPLETED,
        completedAt: expect.any(Date)
      })
    );
  });

  it('scopes EMPLOYEE task list strictly to tasks assigned to the logged-in employee', async () => {
    const empId = '22222222-2222-4222-8222-222222222222';
    const otherEmpId = '99999999-9999-4999-8999-999999999999';
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.EMPLOYEE,
      employeeId: empId
    });
    mockAuthUser(Role.EMPLOYEE, empId);

    const findManySpy = vi
      .spyOn(tasksRepository, 'findMany')
      .mockResolvedValueOnce({ items: [], total: 0 });

    const app = createApp();
    const res = await request(app)
      .get(`/api/v1/tasks?assigneeId=${otherEmpId}`)
      .set('Cookie', [`ems_session=${token}`]);

    expect(res.status).toBe(200);
    expect(findManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        assigneeId: empId,
        memberEmployeeId: empId
      })
    );
  });
});
