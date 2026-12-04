import { ProjectStatus, Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { projectsRepository } from '../src/modules/projects/projects.repository.js';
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

describe('Projects & Assignments API', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('scopes project listing to assigned employeeId when caller is EMPLOYEE', async () => {
    const empId = '22222222-2222-4222-8222-222222222222';
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.EMPLOYEE,
      employeeId: empId
    });
    mockAuthUser(Role.EMPLOYEE, empId);

    const findManySpy = vi.spyOn(projectsRepository, 'findMany').mockResolvedValueOnce({
      items: [],
      total: 0
    });

    const app = createApp();
    const res = await request(app).get('/api/v1/projects').set('Cookie', [`ems_session=${token}`]);

    expect(res.status).toBe(200);
    expect(findManySpy).toHaveBeenCalledWith(expect.objectContaining({ employeeId: empId }));
  });

  it('blocks EMPLOYEE from viewing a project they are not assigned to', async () => {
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
      name: 'Secret Project',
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
      .get('/api/v1/projects/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
      .set('Cookie', [`ems_session=${token}`]);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PROJECT_ACCESS_DENIED');
  });

  it('rejects project creation when endDate is before startDate', async () => {
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.ADMIN
    });
    mockAuthUser(Role.ADMIN);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', [`ems_session=${token}`, 'ems_csrf=csrf123'])
      .set('X-CSRF-Token', 'csrf123')
      .send({
        code: 'PRJ-BAD',
        name: 'Invalid Range',
        startDate: '2026-05-10',
        endDate: '2026-05-01'
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
