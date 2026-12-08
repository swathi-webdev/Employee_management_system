import {
  AttendanceStatus,
  EmployeeStatus,
  LatePermissionStatus,
  ProjectStatus,
  RequestStatus,
  TaskStatus
} from '@prisma/client';
import { prisma } from '../../config/prisma.js';

export const reportsRepository = {
  async getAdminDashboardCounts(todayDateUtc: Date) {
    const todayStart = new Date(todayDateUtc);

    const [
      employeesByStatus,
      projectsByStatus,
      tasksByStatus,
      overdueTasks,
      todayAttendance,
      pendingLateRequests,
      pendingLeaves,
      pendingPermissions
    ] = await Promise.all([
      prisma.employee.groupBy({
        by: ['status'],
        where: { deletedAt: null },
        _count: { _all: true }
      }),
      prisma.project.groupBy({
        by: ['status'],
        where: { deletedAt: null },
        _count: { _all: true }
      }),
      prisma.task.groupBy({
        by: ['status'],
        where: { project: { deletedAt: null } },
        _count: { _all: true }
      }),
      prisma.task.count({
        where: {
          project: { deletedAt: null },
          dueDate: { lt: todayStart },
          status: { notIn: [TaskStatus.COMPLETED, TaskStatus.REJECTED] }
        }
      }),
      prisma.attendance.findMany({
        where: { attendanceDate: todayDateUtc },
        select: { status: true, isLate: true }
      }),
      prisma.attendancePermission.count({
        where: { targetDate: todayDateUtc, status: LatePermissionStatus.PENDING }
      }),
      prisma.leaveRequest.count({ where: { status: RequestStatus.PENDING } }),
      prisma.permissionRequest.count({ where: { status: RequestStatus.PENDING } })
    ]);

    const activeEmployees =
      employeesByStatus.find((row) => row.status === EmployeeStatus.ACTIVE)?._count._all ?? 0;
    const inactiveEmployees =
      employeesByStatus.find((row) => row.status === EmployeeStatus.INACTIVE)?._count._all ?? 0;
    const totalEmployees = activeEmployees + inactiveEmployees;

    return {
      totalEmployees,
      activeEmployees,
      inactiveEmployees,
      projectsByStatus,
      tasksByStatus,
      overdueTasks,
      todayAttendance,
      pendingLateRequests,
      pendingLeaves,
      pendingPermissions
    };
  },

  async getProjectWithTasksAndMembers(projectId: string) {
    return prisma.project.findFirst({
      where: { id: projectId, deletedAt: null },
      include: {
        members: {
          include: {
            employee: {
              select: {
                id: true,
                employeeCode: true,
                firstName: true,
                lastName: true,
                designation: true
              }
            }
          }
        },
        tasks: {
          select: {
            id: true,
            status: true,
            priority: true,
            dueDate: true,
            assigneeId: true,
            completedAt: true
          }
        }
      }
    });
  },

  async getEmployeeReportData(employeeId: string, fromDate: Date, toDate: Date) {
    const [employee, memberships, tasks, attendanceRecords, leaveRequests, permissionRequests] =
      await Promise.all([
        prisma.employee.findFirst({
          where: { id: employeeId, deletedAt: null },
          select: {
            id: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
            designation: true,
            status: true,
            department: { select: { id: true, name: true, code: true } }
          }
        }),
        prisma.projectMember.findMany({
          where: { employeeId, project: { deletedAt: null } },
          include: {
            project: {
              select: {
                id: true,
                code: true,
                name: true,
                status: true,
                startDate: true,
                endDate: true
              }
            }
          }
        }),
        prisma.task.findMany({
          where: {
            assigneeId: employeeId,
            project: { deletedAt: null },
            startDate: { lte: toDate },
            dueDate: { gte: fromDate }
          },
          select: {
            id: true,
            status: true,
            priority: true,
            dueDate: true,
            completedAt: true
          }
        }),
        prisma.attendance.findMany({
          where: {
            employeeId,
            attendanceDate: { gte: fromDate, lte: toDate }
          },
          orderBy: { attendanceDate: 'desc' }
        }),
        prisma.leaveRequest.findMany({
          where: {
            employeeId,
            startDate: { lte: toDate },
            endDate: { gte: fromDate }
          },
          include: {
            leaveType: { select: { id: true, code: true, name: true } }
          },
          orderBy: { startDate: 'desc' }
        }),
        prisma.permissionRequest.findMany({
          where: {
            employeeId,
            requestDate: { gte: fromDate, lte: toDate }
          },
          orderBy: { requestDate: 'desc' }
        })
      ]);

    return {
      employee,
      memberships,
      tasks,
      attendanceRecords,
      leaveRequests,
      permissionRequests
    };
  },

  async getEmployeeDashboardSummary(employeeId: string, todayDateUtc: Date) {
    const [assignedProjectsCount, tasksByStatus, todayAttendance, leaveBalances, openFollowups] =
      await Promise.all([
        prisma.projectMember.count({
          where: { employeeId, project: { deletedAt: null } }
        }),
        prisma.task.groupBy({
          by: ['status'],
          where: { assigneeId: employeeId, project: { deletedAt: null } },
          _count: { _all: true }
        }),
        prisma.attendance.findUnique({
          where: { employeeId_attendanceDate: { employeeId, attendanceDate: todayDateUtc } }
        }),
        prisma.leaveBalance.findMany({
          where: { employeeId, year: todayDateUtc.getUTCFullYear() },
          include: { leaveType: { select: { code: true, name: true } } }
        }),
        prisma.followup.count({
          where: { assigneeId: employeeId, status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING'] } }
        })
      ]);

    return {
      assignedProjectsCount,
      tasksByStatus,
      todayAttendance,
      leaveBalances,
      openFollowups,
      attendanceStatuses: AttendanceStatus,
      projectStatuses: ProjectStatus
    };
  }
};
