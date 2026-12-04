import { ProjectStatus, RequestStatus, Role, TaskStatus } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { attendanceRepository } from '../src/modules/attendance/attendance.repository.js';
import { reportsRepository } from '../src/modules/reports/reports.repository.js';
import {
  calculateCompletionRate,
  reportsService,
  resolveReportDateRange
} from '../src/modules/reports/reports.service.js';

const empActor = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'emp@ems.local',
  role: Role.EMPLOYEE,
  isActive: true,
  mustChangePassword: false,
  employeeId: '22222222-2222-4222-8222-222222222222'
};

describe('Reports & Formulas', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(attendanceRepository, 'getOrgConfig').mockResolvedValue({
      timezone: 'Asia/Kolkata',
      punchInCutoffTime: '10:00',
      lateGraceMinutes: 0
    });
  });

  it('computes completion rate and date ranges accurately', () => {
    expect(calculateCompletionRate(0, 0)).toBe(0);
    expect(calculateCompletionRate(3, 4)).toBe(75);
    expect(calculateCompletionRate(2, 3)).toBe(66.67);

    const today = new Date('2026-12-15T00:00:00.000Z');
    const weekly = resolveReportDateRange({ period: 'weekly' }, today);
    expect(weekly.fromDate.toISOString().slice(0, 10)).toBe('2026-12-09');
    expect(weekly.toDate.toISOString().slice(0, 10)).toBe('2026-12-15');
  });

  it('blocks EMPLOYEE from viewing another employee report (IDOR protection)', async () => {
    await expect(
      reportsService.getEmployeeReport(empActor, '33333333-3333-4333-8333-333333333333', {
        period: 'monthly'
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });

  it('calculates project progress and employee-wise contribution from DB records', async () => {
    vi.spyOn(reportsRepository, 'getProjectWithTasksAndMembers').mockResolvedValueOnce({
      id: 'prj-1',
      code: 'PRJ-01',
      name: 'Portal',
      description: null,
      status: ProjectStatus.ACTIVE,
      startDate: new Date('2026-01-01'),
      endDate: null,
      members: [
        {
          employeeId: 'emp-1',
          projectRole: 'LEAD',
          employee: {
            id: 'emp-1',
            employeeCode: 'EMP-01',
            firstName: 'Aarav',
            lastName: 'Sharma',
            designation: 'Lead'
          }
        }
      ],
      tasks: [
        {
          id: 't1',
          status: TaskStatus.COMPLETED,
          dueDate: new Date('2026-12-20'),
          assigneeId: 'emp-1'
        },
        {
          id: 't2',
          status: TaskStatus.IN_PROGRESS,
          dueDate: new Date('2026-01-05'),
          assigneeId: 'emp-1'
        }
      ]
    } as never);

    const report = await reportsService.getProjectReport('prj-1');
    expect(report.summary.totalTasks).toBe(2);
    expect(report.summary.completedTasks).toBe(1);
    expect(report.summary.progressPercent).toBe(50);
    expect(report.employeeContribution[0].completionRate).toBe(50);
  });

  it('calculates employee working hours and leave/permission totals', async () => {
    vi.spyOn(reportsRepository, 'getEmployeeReportData').mockResolvedValueOnce({
      employee: {
        id: empActor.employeeId,
        employeeCode: 'EMP-01',
        firstName: 'Aarav',
        lastName: 'Sharma',
        designation: 'Engineer',
        status: 'ACTIVE',
        department: null
      },
      memberships: [],
      tasks: [
        {
          id: 't1',
          status: TaskStatus.COMPLETED,
          dueDate: new Date('2026-12-20')
        }
      ],
      attendanceRecords: [
        { id: 'a1', workMinutes: 480, isLate: false },
        { id: 'a2', workMinutes: 450, isLate: true }
      ],
      leaveRequests: [
        { id: 'l1', status: RequestStatus.APPROVED, totalDays: 2 },
        { id: 'l2', status: RequestStatus.REJECTED, totalDays: 5 }
      ],
      permissionRequests: [{ id: 'p1', status: RequestStatus.APPROVED, durationMinutes: 60 }]
    } as never);

    const report = await reportsService.getEmployeeReport(empActor, empActor.employeeId, {
      period: 'monthly'
    });

    expect(report.tasks.completionRate).toBe(100);
    expect(report.attendance.totalWorkMinutes).toBe(930);
    expect(report.attendance.totalWorkHours).toBe(15.5);
    expect(report.attendance.lateDays).toBe(1);
    expect(report.leaves.approvedDays).toBe(2);
    expect(report.permissions.approvedMinutes).toBe(60);
  });
});
