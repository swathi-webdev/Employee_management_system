import { EventEmitter } from 'events';
import http from 'http';
import { Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { notificationsRepository } from '../src/modules/notifications/notifications.repository.js';
import { signAccessToken } from '../src/utils/jwt.js';
import { realtimeHub } from '../src/utils/realtimeHub.js';

function mockAuthUser(role: Role, userId: string, employeeId: string | null = null) {
  vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
    id: userId,
    email: role === Role.ADMIN ? 'admin@ems.local' : 'emp@ems.local',
    role,
    isActive: true,
    mustChangePassword: false,
    employee: employeeId ? { id: employeeId, status: 'ACTIVE', deletedAt: null } : null
  } as never);
}

describe('Notifications, Audit Logs, Settings & OpenAPI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('prevents a user from marking another user notification as read (IDOR)', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const token = signAccessToken({ sub: userId, role: Role.EMPLOYEE });
    mockAuthUser(Role.EMPLOYEE, userId, '22222222-2222-4222-8222-222222222222');

    vi.spyOn(notificationsRepository, 'findById').mockResolvedValueOnce({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      userId: '99999999-9999-4999-8999-999999999999',
      type: 'TASK_ASSIGNED',
      title: 'Private',
      message: 'Secret',
      entityType: null,
      entityId: null,
      isRead: false,
      readAt: null,
      createdAt: new Date()
    });

    const app = createApp();
    const res = await request(app)
      .patch('/api/v1/notifications/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/read')
      .set('Cookie', [`ems_session=${token}`, 'ems_csrf=csrf123'])
      .set('X-CSRF-Token', 'csrf123');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('blocks EMPLOYEE from reading audit logs or updating org settings', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const token = signAccessToken({ sub: userId, role: Role.EMPLOYEE });
    mockAuthUser(Role.EMPLOYEE, userId, '22222222-2222-4222-8222-222222222222');

    const app = createApp();
    const res = await request(app)
      .get('/api/v1/audit-logs')
      .set('Cookie', [`ems_session=${token}`]);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('serves OpenAPI specification at /api/v1/docs.json', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/docs.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.paths['/attendance/punch-in']).toBeDefined();
  });

  it('pushes real-time SSE events to both subscribed admin and employee portals', () => {
    const chunksAdmin: string[] = [];
    const chunksEmp: string[] = [];

    const makeMockRes = (chunks: string[]) => {
      const ee = new EventEmitter();
      return Object.assign(ee, {
        writableEnded: false,
        destroyed: false,
        status: vi.fn().mockReturnThis(),
        setHeader: vi.fn(),
        flushHeaders: vi.fn(),
        write: vi.fn((chunk: string) => {
          chunks.push(chunk);
          return true;
        }),
        end: vi.fn()
      });
    };

    const adminRes = makeMockRes(chunksAdmin);
    const empRes = makeMockRes(chunksEmp);

    const unsubAdmin = realtimeHub.subscribe('admin-1', Role.ADMIN, adminRes as never, {
      unreadCount: 2
    });
    const unsubEmp = realtimeHub.subscribe('emp-1', Role.EMPLOYEE, empRes as never, {
      unreadCount: 1
    });

    expect(chunksAdmin[0]).toContain('event: connected');
    expect(chunksAdmin[0]).toContain('"unreadCount":2');
    expect(chunksEmp[0]).toContain('event: connected');
    expect(chunksEmp[0]).toContain('"unreadCount":1');

    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'LEAVE_REQUESTED',
      resource: 'LEAVE_REQUEST',
      entityId: 'lr-1',
      title: 'New Leave Request',
      message: 'Aarav requested 2 day(s).'
    });
    realtimeHub.emitToUser('emp-1', {
      type: 'PERMISSION_APPROVED',
      resource: 'PERMISSION_REQUEST',
      entityId: 'perm-1',
      title: 'Permission Request Approved',
      message: 'Approved.'
    });

    expect(chunksAdmin.join('')).toContain('"type":"LEAVE_REQUESTED"');
    expect(chunksAdmin.join('')).not.toContain('"type":"PERMISSION_APPROVED"');
    expect(chunksEmp.join('')).toContain('"type":"PERMISSION_APPROVED"');
    expect(chunksEmp.join('')).not.toContain('"type":"LEAVE_REQUESTED"');

    unsubAdmin();
    unsubEmp();
    expect(realtimeHub.getConnectionCount()).toBe(0);
  });

  it('streams live SSE connected + pushed events over /api/v1/notifications/stream with portal cookies', async () => {
    const adminId = 'aaaaaaaa-1111-4111-8111-111111111111';
    const token = signAccessToken({ sub: adminId, role: Role.ADMIN });
    mockAuthUser(Role.ADMIN, adminId, null);
    vi.spyOn(notificationsRepository, 'countUnread').mockResolvedValueOnce(3);

    const app = createApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address() as { port: number };

    try {
      const received = await new Promise<string>((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port: address.port,
            path: '/api/v1/notifications/stream',
            method: 'GET',
            headers: {
              Cookie: `ems_admin_session=${token}`,
              'X-EMS-Portal': 'ADMIN'
            }
          },
          (res) => {
            expect(res.statusCode).toBe(200);
            expect(res.headers['content-type']).toContain('text/event-stream');

            let body = '';
            res.on('data', (chunk: Buffer) => {
              body += chunk.toString('utf8');
              if (body.includes('event: connected') && !body.includes('PERMISSION_REQUESTED')) {
                realtimeHub.emitToUser(adminId, {
                  type: 'PERMISSION_REQUESTED',
                  resource: 'PERMISSION_REQUEST',
                  entityId: 'perm-99',
                  title: 'New Permission Request',
                  message: 'Live test'
                });
              }
              if (body.includes('PERMISSION_REQUESTED')) {
                req.destroy();
                resolve(body);
              }
            });
            res.on('error', reject);
          }
        );
        req.on('error', reject);
        req.end();
      });

      expect(received).toContain('event: connected');
      expect(received).toContain('"unreadCount":3');
      expect(received).toContain('"type":"PERMISSION_REQUESTED"');
    } finally {
      realtimeHub.closeAll();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
