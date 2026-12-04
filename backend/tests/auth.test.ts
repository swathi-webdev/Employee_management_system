import { Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { authRepository } from '../src/modules/auth/auth.repository.js';
import { hashPassword } from '../src/utils/crypto.js';
import { signAccessToken } from '../src/utils/jwt.js';

describe('Auth & RBAC API', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('logs in valid user, sets HttpOnly session cookie and CSRF cookie, and omits passwordHash', async () => {
    const passwordHash = await hashPassword('Admin@12345');
    const mockUser = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'admin@ems.local',
      passwordHash,
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: false,
      activationTokenHash: null,
      activationExpiresAt: null,
      lastLoginAt: null,
      employee: null
    };

    vi.spyOn(authRepository, 'findByEmail').mockResolvedValueOnce(mockUser);
    vi.spyOn(authRepository, 'updateLastLogin').mockResolvedValueOnce({
      ...mockUser,
      lastLoginAt: new Date()
    });
    vi.spyOn(authRepository, 'createAuditLog').mockResolvedValueOnce({} as never);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@ems.local', password: 'Admin@12345' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('admin@ems.local');
    expect(res.body.data.user.passwordHash).toBeUndefined();

    const cookies = res.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('ems_session=') && c.includes('HttpOnly'))).toBe(true);
    expect(cookies.some((c) => c.startsWith('ems_csrf='))).toBe(true);
  });

  it('rejects invalid credentials with 401', async () => {
    const passwordHash = await hashPassword('Admin@12345');
    vi.spyOn(authRepository, 'findByEmail').mockResolvedValueOnce({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'admin@ems.local',
      passwordHash,
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: false,
      activationTokenHash: null,
      activationExpiresAt: null,
      lastLoginAt: null,
      employee: null
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@ems.local', password: 'WrongPassword' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects unauthenticated access to /auth/me', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
  });

  it('enforces CSRF header on state-changing requests', async () => {
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.ADMIN
    });

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'admin@ems.local',
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: false,
      employee: null
    } as never);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', [`ems_session=${token}`, 'ems_csrf=csrf123']);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_INVALID');
  });

  it('blocks EMPLOYEE from accessing ADMIN reset-password endpoint', async () => {
    const token = signAccessToken({
      sub: '22222222-2222-4222-8222-222222222222',
      role: Role.EMPLOYEE,
      employeeId: '33333333-3333-4333-8333-333333333333'
    });

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: '22222222-2222-4222-8222-222222222222',
      email: 'emp@ems.local',
      role: Role.EMPLOYEE,
      isActive: true,
      mustChangePassword: false,
      employee: {
        id: '33333333-3333-4333-8333-333333333333',
        status: 'ACTIVE',
        deletedAt: null
      }
    } as never);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/auth/reset-password')
      .set('Cookie', [`ems_session=${token}`, 'ems_csrf=csrf123'])
      .set('X-CSRF-Token', 'csrf123')
      .send({
        userId: '11111111-1111-4111-8111-111111111111',
        mode: 'TEMPORARY_PASSWORD'
      });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('blocks protected endpoints when mustChangePassword is true', async () => {
    const token = signAccessToken({
      sub: '22222222-2222-4222-8222-222222222222',
      role: Role.ADMIN
    });

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: '22222222-2222-4222-8222-222222222222',
      email: 'admin@ems.local',
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: true,
      employee: null
    } as never);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/auth/reset-password')
      .set('Cookie', [`ems_session=${token}`, 'ems_csrf=csrf123'])
      .set('X-CSRF-Token', 'csrf123')
      .send({
        userId: '11111111-1111-4111-8111-111111111111',
        mode: 'TEMPORARY_PASSWORD'
      });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it('registers an admin account in non-production and sets auth cookies', async () => {
    const passwordHash = await hashPassword('StrongPass123');
    const mockAdmin = {
      id: '44444444-4444-4444-8444-444444444444',
      email: 'newadmin@ems.local',
      passwordHash,
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: false,
      activationTokenHash: null,
      activationExpiresAt: null,
      lastLoginAt: null,
      employee: null
    };

    vi.spyOn(authRepository, 'findByEmail').mockResolvedValueOnce(null);
    vi.spyOn(authRepository, 'createAdminUser').mockResolvedValueOnce(mockAdmin);
    vi.spyOn(authRepository, 'updateLastLogin').mockResolvedValueOnce({
      ...mockAdmin,
      lastLoginAt: new Date()
    });
    vi.spyOn(authRepository, 'createAuditLog').mockResolvedValueOnce({} as never);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/auth/register-admin')
      .send({ email: 'newadmin@ems.local', password: 'StrongPass123' });

    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe(Role.ADMIN);
    expect(res.body.data.user.email).toBe('newadmin@ems.local');
    const cookies = res.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('ems_session='))).toBe(true);
    expect(cookies.some((c) => c.startsWith('ems_csrf='))).toBe(true);
  });

  it('allows authenticated ADMIN to create another admin account with auto-generated temp password', async () => {
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.ADMIN
    });

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'admin@ems.local',
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: false,
      employee: null
    } as never);
    vi.spyOn(authRepository, 'findByEmail').mockResolvedValueOnce(null);
    vi.spyOn(authRepository, 'createAdminUser').mockResolvedValueOnce({
      id: '55555555-5555-4555-8555-555555555555',
      email: 'opsadmin@ems.local',
      passwordHash: 'hashed',
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: true,
      activationTokenHash: null,
      activationExpiresAt: null,
      lastLoginAt: null,
      employee: null
    });
    vi.spyOn(authRepository, 'createAuditLog').mockResolvedValueOnce({} as never);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/auth/admin-users')
      .set('Cookie', [`ems_session=${token}`, 'ems_csrf=csrf123'])
      .set('X-CSRF-Token', 'csrf123')
      .send({ email: 'opsadmin@ems.local' });

    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe('opsadmin@ems.local');
    expect(res.body.data.temporaryPassword).toBeTruthy();
  });

  it('keeps Admin and Employee portal cookies isolated across simultaneous sessions', async () => {
    const adminToken = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: Role.ADMIN
    });
    const empToken = signAccessToken({
      sub: '22222222-2222-4222-8222-222222222222',
      role: Role.EMPLOYEE,
      employeeId: '33333333-3333-4333-8333-333333333333'
    });

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'admin@ems.local',
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: false,
      employee: null
    } as never);
    vi.spyOn(authRepository, 'findById').mockResolvedValueOnce({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'admin@ems.local',
      passwordHash: 'hashed',
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: false,
      activationTokenHash: null,
      activationExpiresAt: null,
      lastLoginAt: null,
      employee: null
    });

    const app = createApp();
    const adminRes = await request(app)
      .get('/api/v1/auth/me')
      .set('X-EMS-Portal', 'ADMIN')
      .set('Cookie', [`ems_admin_session=${adminToken}`, `ems_employee_session=${empToken}`]);

    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.user.role).toBe(Role.ADMIN);

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: '22222222-2222-4222-8222-222222222222',
      email: 'emp@ems.local',
      role: Role.EMPLOYEE,
      isActive: true,
      mustChangePassword: false,
      employee: {
        id: '33333333-3333-4333-8333-333333333333',
        status: 'ACTIVE',
        deletedAt: null
      }
    } as never);
    vi.spyOn(authRepository, 'findById').mockResolvedValueOnce({
      id: '22222222-2222-4222-8222-222222222222',
      email: 'emp@ems.local',
      passwordHash: 'hashed',
      role: Role.EMPLOYEE,
      isActive: true,
      mustChangePassword: false,
      activationTokenHash: null,
      activationExpiresAt: null,
      lastLoginAt: null,
      employee: {
        id: '33333333-3333-4333-8333-333333333333',
        employeeCode: 'EMP-0001',
        firstName: 'Aarav',
        lastName: 'Sharma',
        designation: 'Engineer',
        status: 'ACTIVE',
        deletedAt: null,
        department: null
      }
    });

    const empRes = await request(app)
      .get('/api/v1/auth/me')
      .set('X-EMS-Portal', 'EMPLOYEE')
      .set('Cookie', [`ems_admin_session=${adminToken}`, `ems_employee_session=${empToken}`]);

    expect(empRes.status).toBe(200);
    expect(empRes.body.data.user.role).toBe(Role.EMPLOYEE);
  });
});
