import { RequestStatus, Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/config/prisma.js';
import { permissionsRepository } from '../src/modules/permissions/permissions.repository.js';
import { permissionsService } from '../src/modules/permissions/permissions.service.js';

const empActor = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'emp@ems.local',
  role: Role.EMPLOYEE,
  isActive: true,
  mustChangePassword: false,
  employeeId: '22222222-2222-4222-8222-222222222222'
};

describe('Permissions Workflow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('computes exact durationMinutes and creates date/time-scoped permission request', async () => {
    const createSpy = vi.spyOn(permissionsRepository, 'create').mockResolvedValueOnce({
      id: 'perm-1',
      durationMinutes: 90,
      status: RequestStatus.PENDING,
      employee: {
        id: empActor.employeeId,
        employeeCode: 'EMP-0001',
        firstName: 'Aarav',
        lastName: 'Sharma'
      }
    } as never);
    vi.spyOn(prisma.user, 'findMany').mockResolvedValueOnce([{ id: 'admin-1' }] as never);
    const adminNotifySpy = vi
      .spyOn(prisma.notification, 'createMany')
      .mockResolvedValueOnce({ count: 1 } as never);
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValueOnce({} as never);

    const res = await permissionsService.submit(
      empActor,
      {
        requestDate: new Date('2026-12-03'),
        startTime: '14:00',
        endTime: '15:30',
        reason: 'Medical appointment'
      },
      {}
    );

    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        startTime: '14:00',
        endTime: '15:30',
        durationMinutes: 90
      })
    );
    expect(res.status).toBe(RequestStatus.PENDING);
    expect(adminNotifySpy).toHaveBeenCalledTimes(1);
  });

  it('records decision history and notification on admin approval', async () => {
    vi.spyOn(permissionsRepository, 'findById').mockResolvedValueOnce({
      id: 'perm-1',
      employeeId: empActor.employeeId,
      requestDate: new Date('2026-12-03'),
      startTime: '14:00',
      endTime: '15:30',
      status: RequestStatus.PENDING,
      employee: { userId: empActor.id }
    } as never);
    vi.spyOn(permissionsRepository, 'update').mockResolvedValueOnce({
      id: 'perm-1',
      status: RequestStatus.APPROVED
    } as never);
    vi.spyOn(prisma.notification, 'create').mockResolvedValueOnce({} as never);
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValueOnce({} as never);

    const res = await permissionsService.review(
      'admin-1',
      'perm-1',
      'APPROVED',
      { adminRemarks: 'Approved for 90 mins' },
      {}
    );
    expect(res.status).toBe(RequestStatus.APPROVED);
  });
});
