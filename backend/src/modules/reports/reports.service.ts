import {
  AttendanceStatus,
  ProjectStatus,
  RequestStatus,
  Role,
  TaskStatus
} from '@prisma/client';
import { AuthContextUser } from '../../types/express.js';
import { AppError } from '../../utils/appError.js';
import { getOrgLocalParts } from '../../utils/timezone.js';
import { attendanceRepository } from '../attendance/attendance.repository.js';
import { reportsRepository } from './reports.repository.js';
import { EmployeeReportQuery } from './reports.validation.js';

export function resolveReportDateRange(
  query: EmployeeReportQuery,
  todayDateUtc: Date
): { fromDate: Date; toDate: Date } {
  const end = new Date(todayDateUtc);
  const start = new Date(todayDateUtc);

  if (query.period === 'custom' && query.from && query.to) {
    return {
      fromDate: new Date(
        Date.UTC(query.from.getUTCFullYear(), query.from.getUTCMonth(), query.from.getUTCDate())
      ),
      toDate: new Date(
        Date.UTC(query.to.getUTCFullYear(), query.to.getUTCMonth(), query.to.getUTCDate())
      )
    };
  }

  if (query.period === 'daily') {
    return { fromDate: start, toDate: end };
  }

  if (query.period === 'weekly') {
    start.setUTCDate(start.getUTCDate() - 6);
    return { fromDate: start, toDate: end };
  }

  // monthly: from 1st day of current month to today
  start.setUTCDate(1);
  return { fromDate: start, toDate: end };
}

export function calculateCompletionRate(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((completed / total) * 10000) / 100;
}

export const reportsService = {
  async getAdminDashboard() {
    const config = await attendanceRepository.getOrgConfig();
    const localParts = getOrgLocalParts(new Date(), config.timezone);
    const raw = await reportsRepository.getAdminDashboardCounts(localParts.dateOnlyUtc);

    const projectStatusMap = new Map<ProjectStatus, number>();
    for (const row of raw.projectsByStatus) {
      projectStatusMap.set(row.status, row._count._all);
    }

    const projectBreakdown = Object.values(ProjectStatus).map((status) => ({
      status,
      count: projectStatusMap.get(status) ?? 0
    }));
    const totalProjects = projectBreakdown.reduce((sum, item) => sum + item.count, 0);

    const taskStatusMap = new Map<TaskStatus, number>();
    for (const row of raw.tasksByStatus) {
      taskStatusMap.set(row.status, row._count._all);
    }
    const taskBreakdown = Object.values(TaskStatus).map((status) => ({
      status,
      count: taskStatusMap.get(status) ?? 0
    }));
    const totalTasks = taskBreakdown.reduce((sum, item) => sum + item.count, 0);

    const presentCount = raw.todayAttendance.filter(
      (a) => a.status === AttendanceStatus.PRESENT
    ).length;
    const latePresentCount = raw.todayAttendance.filter(
      (a) => a.status === AttendanceStatus.LATE_PRESENT || a.isLate
    ).length;
    const openSessionCount = raw.todayAttendance.filter(
      (a) => a.status === AttendanceStatus.OPEN
    ).length;
    const punchedInToday = raw.todayAttendance.length;

    return {
      employees: {
        total: raw.totalEmployees,
        active: raw.activeEmployees,
        inactive: raw.inactiveEmployees
      },
      projects: {
        total: totalProjects,
        byStatus: projectBreakdown
      },
      tasks: {
        total: totalTasks,
        overdue: raw.overdueTasks,
        byStatus: taskBreakdown
      },
      todayAttendance: {
        date: localParts.dateString,
        timezone: config.timezone,
        punchedIn: punchedInToday,
        present: presentCount,
        latePresent: latePresentCount,
        openSessions: openSessionCount,
        notPunchedIn: Math.max(0, raw.activeEmployees - punchedInToday),
        pendingLateRequests: raw.pendingLateRequests
      },
      pendingApprovals: {
        leaves: raw.pendingLeaves,
        permissions: raw.pendingPermissions,
        latePunchIns: raw.pendingLateRequests
      }
    };
  },

  async getProjectReport(projectId: string) {
    const project = await reportsRepository.getProjectWithTasksAndMembers(projectId);
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }

    const config = await attendanceRepository.getOrgConfig();
    const todayUtc = getOrgLocalParts(new Date(), config.timezone).dateOnlyUtc;

    const statusCounts = new Map<TaskStatus, number>();
    for (const st of Object.values(TaskStatus)) statusCounts.set(st, 0);

    let overdueTasks = 0;
    for (const task of project.tasks) {
      statusCounts.set(task.status, (statusCounts.get(task.status) ?? 0) + 1);
      if (
        task.dueDate < todayUtc &&
        task.status !== TaskStatus.COMPLETED &&
        task.status !== TaskStatus.REJECTED
      ) {
        overdueTasks += 1;
      }
    }

    const totalTasks = project.tasks.length;
    const completedTasks = statusCounts.get(TaskStatus.COMPLETED) ?? 0;
    const progressPercent = calculateCompletionRate(completedTasks, totalTasks);

    const employeeContribution = project.members.map((member) => {
      const memberTasks = project.tasks.filter((t) => t.assigneeId === member.employeeId);
      const assignedCount = memberTasks.length;
      const completedCount = memberTasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
      const inProgressCount = memberTasks.filter(
        (t) => t.status === TaskStatus.IN_PROGRESS
      ).length;
      const overdueCount = memberTasks.filter(
        (t) =>
          t.dueDate < todayUtc &&
          t.status !== TaskStatus.COMPLETED &&
          t.status !== TaskStatus.REJECTED
      ).length;

      return {
        employeeId: member.employee.id,
        employeeCode: member.employee.employeeCode,
        name: `${member.employee.firstName} ${member.employee.lastName}`,
        designation: member.employee.designation,
        projectRole: member.projectRole,
        assignedTasks: assignedCount,
        completedTasks: completedCount,
        inProgressTasks: inProgressCount,
        overdueTasks: overdueCount,
        completionRate: calculateCompletionRate(completedCount, assignedCount)
      };
    });

    return {
      project: {
        id: project.id,
        code: project.code,
        name: project.name,
        description: project.description,
        status: project.status,
        startDate: project.startDate,
        endDate: project.endDate
      },
      summary: {
        memberCount: project.members.length,
        totalTasks,
        completedTasks,
        overdueTasks,
        progressPercent
      },
      tasksByStatus: Object.values(TaskStatus).map((status) => ({
        status,
        count: statusCounts.get(status) ?? 0
      })),
      employeeContribution,
      formulas: {
        progressPercent: '(completedTasks / totalTasks) * 100',
        completionRate: '(employeeCompletedTasks / employeeAssignedTasks) * 100'
      }
    };
  },

  async getEmployeeReport(
    actor: AuthContextUser,
    employeeId: string,
    query: EmployeeReportQuery
  ) {
    if (actor.role === Role.EMPLOYEE && actor.employeeId !== employeeId) {
      throw new AppError(403, 'FORBIDDEN', 'Employees can only view their own report');
    }

    const config = await attendanceRepository.getOrgConfig();
    const todayUtc = getOrgLocalParts(new Date(), config.timezone).dateOnlyUtc;
    const { fromDate, toDate } = resolveReportDateRange(query, todayUtc);

    const data = await reportsRepository.getEmployeeReportData(employeeId, fromDate, toDate);
    if (!data.employee) {
      throw new AppError(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found');
    }

    const statusCounts = new Map<TaskStatus, number>();
    for (const st of Object.values(TaskStatus)) statusCounts.set(st, 0);

    let overdueTasks = 0;
    for (const t of data.tasks) {
      statusCounts.set(t.status, (statusCounts.get(t.status) ?? 0) + 1);
      if (
        t.dueDate < todayUtc &&
        t.status !== TaskStatus.COMPLETED &&
        t.status !== TaskStatus.REJECTED
      ) {
        overdueTasks += 1;
      }
    }

    const totalTasks = data.tasks.length;
    const completedTasks = statusCounts.get(TaskStatus.COMPLETED) ?? 0;
    const taskCompletionRate = calculateCompletionRate(completedTasks, totalTasks);

    const totalWorkMinutes = data.attendanceRecords.reduce(
      (sum, rec) => sum + (rec.workMinutes ?? 0),
      0
    );
    const totalWorkHours = Math.round((totalWorkMinutes / 60) * 100) / 100;
    const lateDays = data.attendanceRecords.filter((rec) => rec.isLate).length;

    const approvedLeaveDays = data.leaveRequests
      .filter((l) => l.status === RequestStatus.APPROVED)
      .reduce((sum, l) => sum + Number(l.totalDays), 0);

    const approvedPermissionMinutes = data.permissionRequests
      .filter((p) => p.status === RequestStatus.APPROVED)
      .reduce((sum, p) => sum + p.durationMinutes, 0);

    return {
      employee: data.employee,
      filter: {
        period: query.period,
        from: fromDate.toISOString().slice(0, 10),
        to: toDate.toISOString().slice(0, 10)
      },
      assignedProjects: data.memberships.map((m) => ({
        ...m.project,
        projectRole: m.projectRole
      })),
      tasks: {
        total: totalTasks,
        completed: completedTasks,
        overdue: overdueTasks,
        completionRate: taskCompletionRate,
        byStatus: Object.values(TaskStatus).map((status) => ({
          status,
          count: statusCounts.get(status) ?? 0
        }))
      },
      attendance: {
        daysRecorded: data.attendanceRecords.length,
        lateDays,
        totalWorkMinutes,
        totalWorkHours,
        records: data.attendanceRecords
      },
      leaves: {
        approvedDays: approvedLeaveDays,
        history: data.leaveRequests
      },
      permissions: {
        approvedMinutes: approvedPermissionMinutes,
        history: data.permissionRequests
      },
      formulas: {
        taskCompletionRate: '(completedTasks / totalTasks) * 100',
        totalWorkHours: 'SUM(attendance.workMinutes) / 60'
      }
    };
  },

  async getEmployeeDashboard(actor: AuthContextUser) {
    if (!actor.employeeId) {
      throw new AppError(403, 'EMPLOYEE_PROFILE_REQUIRED', 'Employee profile required');
    }
    const config = await attendanceRepository.getOrgConfig();
    const localParts = getOrgLocalParts(new Date(), config.timezone);
    const summary = await reportsRepository.getEmployeeDashboardSummary(
      actor.employeeId,
      localParts.dateOnlyUtc
    );

    const taskMap = new Map<TaskStatus, number>();
    for (const row of summary.tasksByStatus) {
      taskMap.set(row.status, row._count._all);
    }

    const tasksByStatus = Object.values(TaskStatus).map((status) => ({
      status,
      count: taskMap.get(status) ?? 0
    }));

    return {
      employeeId: actor.employeeId,
      organizationDate: localParts.dateString,
      assignedProjectsCount: summary.assignedProjectsCount,
      openFollowupsCount: summary.openFollowups,
      todayAttendance: summary.todayAttendance,
      tasksByStatus,
      leaveBalances: summary.leaveBalances.map((b) => ({
        code: b.leaveType.code,
        name: b.leaveType.name,
        allocatedDays: Number(b.allocatedDays),
        usedDays: Number(b.usedDays),
        remainingDays: Number(b.allocatedDays) - Number(b.usedDays)
      }))
    };
  }
};
