import { EmployeeStatus, Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { departmentsRepository } from '../src/modules/departments/departments.repository.js';
import { employeesRepository } from '../src/modules/employees/employees.repository.js';
import { signAccessToken } from '../src/utils/jwt.js';

function mockAuthUser(role: Role, employeeId: string | null = null) {
  vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
    id: '11111111-1111-4111-8111-111111111111',
    email: role === Role.ADMIN ? 'admin@ems.local' : 'emp@ems.local',
    role,
    isActive: true,
    mustChangePassword: false,
    employee: employeeId
      ? { id: employeeId, status: 'ACTIVE', deletedAt: null }
      : null
  } as never);
}

describe('Departments & Employees API', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('prevents deleting a department that still has active employees', async () => {
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.ADMIN
    });
    mockAuthUser(Role.ADMIN);

    vi.spyOn(departmentsRepository, 'findById').mockResolvedValueOnce({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'Engineering',
      code: 'ENG',
      description: null,
      managerId: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      manager: null,
      _count: { employees: 2 }
    });
    vi.spyOn(departmentsRepository, 'countActiveEmployees').mockResolvedValueOnce(2);

    const app = createApp();
    const res = await request(app)
      .delete('/api/v1/departments/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
      .set('Cookie', [`ems_session=${token}`, 'ems_csrf=csrf123'])
      .set('X-CSRF-Token', 'csrf123');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DEPARTMENT_HAS_EMPLOYEES');
  });

  it('allows ADMIN to create an employee and returns issued temporary password without passwordHash', async () => {
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.ADMIN
    });
    mockAuthUser(Role.ADMIN);

    vi.spyOn(employeesRepository, 'findConflict').mockResolvedValueOnce([null, null]);
    vi.spyOn(employeesRepository, 'createWithUserAndBalances').mockResolvedValueOnce({
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      employeeCode: 'EMP-0002',
      firstName: 'Neha',
      lastName: 'Verma',
      designation: 'Product Engineer',
      phone: null,
      joinDate: new Date('2026-01-10T00:00:00.000Z'),
      status: EmployeeStatus.ACTIVE,
      departmentId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      department: null,
      user: {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        email: 'neha@ems.local',
        role: Role.EMPLOYEE,
        isActive: true,
        mustChangePassword: true,
        lastLoginAt: null
      }
    });
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValueOnce({} as never);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/employees')
      .set('Cookie', [`ems_session=${token}`, 'ems_csrf=csrf123'])
      .set('X-CSRF-Token', 'csrf123')
      .send({
        email: 'neha@ems.local',
        employeeCode: 'EMP-0002',
        firstName: 'Neha',
        lastName: 'Verma',
        designation: 'Product Engineer',
        joinDate: '2026-01-10'
      });

    expect(res.status).toBe(201);
    expect(res.body.data.employee.employeeCode).toBe('EMP-0002');
    expect(res.body.data.issuedCredentials.temporaryPassword).toBeTruthy();
    expect(res.body.data.employee.user.passwordHash).toBeUndefined();
  });

  it('prevents an EMPLOYEE from viewing another employee record (IDOR protection)', async () => {
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.EMPLOYEE,
      employeeId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    });
    mockAuthUser(Role.EMPLOYEE, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd');

    const app = createApp();
    const res = await request(app)
      .get('/api/v1/employees/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee')
      .set('Cookie', [`ems_session=${token}`]);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('allows ADMIN to create an employee with custom initial password credentials', async () => {
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.ADMIN
    });
    mockAuthUser(Role.ADMIN);

    vi.spyOn(employeesRepository, 'findConflict').mockResolvedValueOnce([null, null]);
    vi.spyOn(employeesRepository, 'createWithUserAndBalances').mockResolvedValueOnce({
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      employeeCode: 'EMP-0003',
      firstName: 'Riya',
      lastName: 'Patel',
      designation: 'QA Engineer',
      phone: null,
      joinDate: new Date('2026-02-01T00:00:00.000Z'),
      status: EmployeeStatus.ACTIVE,
      departmentId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      department: null,
      user: {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        email: 'riya@ems.local',
        role: Role.EMPLOYEE,
        isActive: true,
        mustChangePassword: false,
        lastLoginAt: null
      }
    });
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValueOnce({} as never);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/employees')
      .set('Cookie', [`ems_session=${token}`, 'ems_csrf=csrf123'])
      .set('X-CSRF-Token', 'csrf123')
      .send({
        email: 'riya@ems.local',
        employeeCode: 'EMP-0003',
        firstName: 'Riya',
        lastName: 'Patel',
        designation: 'QA Engineer',
        joinDate: '2026-02-01',
        credentialMode: 'CUSTOM_PASSWORD',
        initialPassword: 'CustomPass123',
        mustChangePassword: false
      });

    expect(res.status).toBe(201);
    expect(res.body.data.issuedCredentials.mode).toBe('CUSTOM_PASSWORD');
    expect(res.body.data.issuedCredentials.temporaryPassword).toBe('CustomPass123');
  });
});
