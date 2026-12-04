import { AttendanceStatus, LatePermissionStatus, Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { attendanceRepository } from '../src/modules/attendance/attendance.repository.js';
import { attendanceService } from '../src/modules/attendance/attendance.service.js';
import { isAfterCutoff } from '../src/utils/timezone.js';

const employeeActor = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'emp@ems.local',
  role: Role.EMPLOYEE,
  isActive: true,
  mustChangePassword: false,
  employeeId: '22222222-2222-4222-8222-222222222222'
};

describe('Attendance & Late Punch-In Rules', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(attendanceRepository, 'getOrgConfig').mockResolvedValue({
      timezone: 'Asia/Kolkata',
      punchInCutoffTime: '10:00',
      lateGraceMinutes: 0
    });
  });

  it('evaluates 10:00 AM cutoff accurately in Asia/Kolkata from UTC timestamps', () => {
    expect(isAfterCutoff(new Date('2026-12-02T04:29:00.000Z'), 'Asia/Kolkata', '10:00').afterCutoff).toBe(false);
    expect(isAfterCutoff(new Date('2026-12-02T04:30:45.000Z'), 'Asia/Kolkata', '10:00').afterCutoff).toBe(false);
    expect(isAfterCutoff(new Date('2026-12-02T04:31:00.000Z'), 'Asia/Kolkata', '10:00').afterCutoff).toBe(true);
  });

  it('allows punch-in before cutoff when no session exists', async () => {
    const createMock = vi.fn().mockResolvedValue({
      id: 'att-1',
      employeeId: employeeActor.employeeId,
      attendanceDate: new Date('2026-12-02T00:00:00.000Z'),
      punchInAt: new Date('2026-12-02T04:15:00.000Z'),
      punchOutAt: null,
      isLate: false,
      status: AttendanceStatus.OPEN
    });

    vi.spyOn(attendanceRepository, 'runSerializable').mockImplementation(async (fn) => {
      const tx = {
        attendance: { findUnique: vi.fn().mockResolvedValue(null), create: createMock },
        attendancePermission: { findFirst: vi.fn(), update: vi.fn() },
        auditLog: { create: vi.fn().mockResolvedValue({}) }
      };
      return fn(tx as never);
    });

    const result = await attendanceService.punchIn(
      employeeActor,
      {},
      new Date('2026-12-02T04:15:00.000Z') // 09:45 IST
    );

    expect(result.isLate).toBe(false);
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it('blocks ordinary punch-in after 10:00 AM IST without approval', async () => {
    vi.spyOn(attendanceRepository, 'runSerializable').mockImplementation(async (fn) => {
      const tx = {
        attendance: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
        attendancePermission: { findFirst: vi.fn().mockResolvedValue(null), update: vi.fn() },
        auditLog: { create: vi.fn() }
      };
      return fn(tx as never);
    });

    await expect(
      attendanceService.punchIn(
        employeeActor,
        {},
        new Date('2026-12-02T04:45:00.000Z') // 10:15 IST
      )
    ).rejects.toMatchObject({ statusCode: 403, code: 'LATE_PUNCH_BLOCKED' });
  });

  it('allows late punch-in within approved window and marks permission consumed', async () => {
    const permitUpdate = vi.fn().mockResolvedValue({});
    const attCreate = vi.fn().mockResolvedValue({
      id: 'att-2',
      isLate: true,
      latePermissionId: 'perm-1',
      status: AttendanceStatus.OPEN
    });

    vi.spyOn(attendanceRepository, 'runSerializable').mockImplementation(async (fn) => {
      const tx = {
        attendance: { findUnique: vi.fn().mockResolvedValue(null), create: attCreate },
        attendancePermission: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'perm-1',
            status: LatePermissionStatus.APPROVED,
            consumed: false,
            requestedWindowStart: new Date('2026-12-02T04:30:00.000Z'),
            requestedWindowEnd: new Date('2026-12-02T06:00:00.000Z'),
            approvedUntil: new Date('2026-12-02T06:00:00.000Z')
          }),
          update: permitUpdate
        },
        auditLog: { create: vi.fn().mockResolvedValue({}) }
      };
      return fn(tx as never);
    });

    const result = await attendanceService.punchIn(
      employeeActor,
      {},
      new Date('2026-12-02T05:00:00.000Z') // 10:30 IST inside window
    );

    expect(result.isLate).toBe(true);
    expect(permitUpdate).toHaveBeenCalledWith({
      where: { id: 'perm-1' },
      data: { consumed: true }
    });
  });

  it('rejects late punch-in when approved window has expired', async () => {
    vi.spyOn(attendanceRepository, 'runSerializable').mockImplementation(async (fn) => {
      const tx = {
        attendance: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
        attendancePermission: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'perm-1',
            status: LatePermissionStatus.APPROVED,
            consumed: false,
            requestedWindowStart: new Date('2026-12-02T04:30:00.000Z'),
            requestedWindowEnd: new Date('2026-12-02T04:45:00.000Z'),
            approvedUntil: new Date('2026-12-02T04:45:00.000Z')
          }),
          update: vi.fn()
        },
        auditLog: { create: vi.fn() }
      };
      return fn(tx as never);
    });

    await expect(
      attendanceService.punchIn(
        employeeActor,
        {},
        new Date('2026-12-02T05:00:00.000Z') // 10:30 IST after 10:15 IST window end
      )
    ).rejects.toMatchObject({ statusCode: 403, code: 'LATE_PUNCH_WINDOW_EXPIRED' });
  });

  it('extends approvedUntil from approval time when admin approves after requested window', async () => {
    vi.spyOn(attendanceRepository, 'findLateRequestById').mockResolvedValue({
      id: 'perm-1',
      employeeId: employeeActor.employeeId,
      targetDate: new Date('2026-12-02T00:00:00.000Z'),
      requestedWindowStart: new Date(Date.now() - 40 * 60 * 1000),
      requestedWindowEnd: new Date(Date.now() - 25 * 60 * 1000),
      status: LatePermissionStatus.PENDING,
      employee: {
        id: employeeActor.employeeId,
        userId: employeeActor.id,
        employeeCode: 'EMP-0001',
        firstName: 'Aarav',
        lastName: 'Sharma'
      }
    } as never);

    const updateSpy = vi
      .spyOn(attendanceRepository, 'updateLateRequest')
      .mockResolvedValue({ id: 'perm-1', status: LatePermissionStatus.APPROVED } as never);

    const { prisma } = await import('../src/config/prisma.js');
    vi.spyOn(prisma.notification, 'create').mockResolvedValue({} as never);
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValue({} as never);

    await attendanceService.approveLateRequest(
      'admin-user-id',
      'perm-1',
      { adminRemarks: 'Approved' },
      {}
    );

    const updateArg = updateSpy.mock.calls[0]?.[1] as { approvedUntil?: Date };
    expect(updateArg.approvedUntil).toBeInstanceOf(Date);
    expect(updateArg.approvedUntil!.getTime()).toBeGreaterThan(Date.now() + 10 * 60 * 1000);
  });

  it('prevents duplicate punch-in on the same date', async () => {
    vi.spyOn(attendanceRepository, 'runSerializable').mockImplementation(async (fn) => {
      const tx = {
        attendance: {
          findUnique: vi.fn().mockResolvedValue({ id: 'existing-att' })
        }
      };
      return fn(tx as never);
    });

    await expect(
      attendanceService.punchIn(employeeActor, {}, new Date('2026-12-02T04:00:00.000Z'))
    ).rejects.toMatchObject({ statusCode: 409, code: 'DUPLICATE_PUNCH_IN' });
  });

  it('allows punch-out after 10:00 AM and blocks duplicate punch-out', async () => {
    const updateMock = vi.fn().mockResolvedValue({
      id: 'att-1',
      workMinutes: 510,
      status: AttendanceStatus.PRESENT
    });

    vi.spyOn(attendanceRepository, 'runSerializable').mockImplementationOnce(async (fn) => {
      const tx = {
        attendance: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'att-1',
            punchInAt: new Date('2026-12-02T04:00:00.000Z'),
            punchOutAt: null,
            isLate: false
          }),
          update: updateMock
        },
        auditLog: { create: vi.fn().mockResolvedValue({}) }
      };
      return fn(tx as never);
    });

    const punchedOut = await attendanceService.punchOut(
      employeeActor,
      {},
      new Date('2026-12-02T12:30:00.000Z') // 18:00 IST
    );
    expect(punchedOut.workMinutes).toBe(510);

    vi.spyOn(attendanceRepository, 'runSerializable').mockImplementationOnce(async (fn) => {
      const tx = {
        attendance: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'att-1',
            punchInAt: new Date('2026-12-02T04:00:00.000Z'),
            punchOutAt: new Date('2026-12-02T12:30:00.000Z'),
            isLate: false
          })
        }
      };
      return fn(tx as never);
    });

    await expect(
      attendanceService.punchOut(employeeActor, {}, new Date('2026-12-02T13:00:00.000Z'))
    ).rejects.toMatchObject({ statusCode: 409, code: 'DUPLICATE_PUNCH_OUT' });
  });
});
