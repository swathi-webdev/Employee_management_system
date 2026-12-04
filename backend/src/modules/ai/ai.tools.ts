import {
  EmployeeStatus,
  FollowupStatus,
  LatePermissionStatus,
  ProjectStatus,
  RequestStatus,
  Role,
  TaskPriority,
  TaskStatus
} from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AuthContextUser } from '../../types/express.js';
import { AppError } from '../../utils/appError.js';
import { getOrgLocalParts } from '../../utils/timezone.js';
import { attendanceRepository } from '../attendance/attendance.repository.js';
import { attendanceService } from '../attendance/attendance.service.js';
import { authService } from '../auth/auth.service.js';
import { departmentsService } from '../departments/departments.service.js';
import { employeesService } from '../employees/employees.service.js';
import { followupsService } from '../followups/followups.service.js';
import { leavesService } from '../leaves/leaves.service.js';
import { permissionsService } from '../permissions/permissions.service.js';
import { projectsService } from '../projects/projects.service.js';
import { reportsService } from '../reports/reports.service.js';
import { tasksService } from '../tasks/tasks.service.js';
import { assertToolAuthorized } from './ai.permissions.js';
import { AiResultTable, AiToolExecutionOutput } from './ai.types.js';

export interface ToolRuntimeMeta {
  ipAddress?: string;
  userAgent?: string;
}

function asString(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;
}

function asDate(v: unknown, fallback?: Date): Date {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v;
  if (typeof v === 'string' && v.trim()) {
    const d = new Date(v.trim());
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (fallback) return fallback;
  throw new AppError(400, 'INVALID_DATE', `Invalid or missing date value: ${String(v)}`);
}

function todayDateOnly(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '-';
  if (typeof d === 'string') return d.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return '-';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

function parseProjectStatus(v: unknown): ProjectStatus | undefined {
  const s = asString(v)?.toUpperCase().replace(/[\s-]+/g, '_');
  if (!s) return undefined;
  if (s in ProjectStatus) return ProjectStatus[s as keyof typeof ProjectStatus];
  return undefined;
}

function parseTaskStatus(v: unknown): TaskStatus | undefined {
  const s = asString(v)?.toUpperCase().replace(/[\s-]+/g, '_');
  if (!s) return undefined;
  if (s === 'DONE') return TaskStatus.COMPLETED;
  if (s === 'REVIEW') return TaskStatus.PENDING_REVIEW;
  if (s in TaskStatus) return TaskStatus[s as keyof typeof TaskStatus];
  return undefined;
}

function parseTaskPriority(v: unknown): TaskPriority | undefined {
  const s = asString(v)?.toUpperCase();
  if (!s) return undefined;
  if (s === 'URGENT') return TaskPriority.CRITICAL;
  if (s in TaskPriority) return TaskPriority[s as keyof typeof TaskPriority];
  return undefined;
}

function parseFollowupStatus(v: unknown): FollowupStatus | undefined {
  const s = asString(v)?.toUpperCase().replace(/[\s-]+/g, '_');
  if (!s) return undefined;
  if (s === 'DONE') return FollowupStatus.COMPLETED;
  if (s in FollowupStatus) return FollowupStatus[s as keyof typeof FollowupStatus];
  return undefined;
}

export async function resolveEmployeeByRef(ref: { employeeId?: unknown; query?: unknown }) {
  const id = asString(ref.employeeId);
  if (id) {
    const emp = await prisma.employee.findFirst({
      where: { id, deletedAt: null },
      include: { user: { select: { id: true, email: true, role: true, isActive: true } }, department: true }
    });
    if (!emp) throw new AppError(404, 'EMPLOYEE_NOT_FOUND', `Employee ${id} not found`);
    return emp;
  }

  const q = asString(ref.query);
  if (!q) {
    throw new AppError(400, 'EMPLOYEE_REQUIRED', 'Please specify an employee name, code, or email');
  }

  const normalized = q.toLowerCase();
  const candidates = await prisma.employee.findMany({
    where: { deletedAt: null },
    include: { user: { select: { id: true, email: true, role: true, isActive: true } }, department: true },
    take: 100
  });

  const exactMatch = candidates.find((e) => {
    const full = `${e.firstName} ${e.lastName}`.toLowerCase();
    return (
      e.employeeCode.toLowerCase() === normalized ||
      e.user.email.toLowerCase() === normalized ||
      full === normalized ||
      e.firstName.toLowerCase() === normalized ||
      e.lastName.toLowerCase() === normalized
    );
  });
  if (exactMatch) return exactMatch;

  const partial = candidates.filter((e) => {
    const full = `${e.firstName} ${e.lastName}`.toLowerCase();
    return (
      full.includes(normalized) ||
      e.employeeCode.toLowerCase().includes(normalized) ||
      e.user.email.toLowerCase().includes(normalized)
    );
  });
  if (partial.length === 1) return partial[0]!;
  if (partial.length > 1) {
    const names = partial.map((e) => `${e.firstName} ${e.lastName} (${e.employeeCode})`).join(', ');
    throw new AppError(409, 'AMBIGUOUS_EMPLOYEE', `Multiple employees match "${q}": ${names}`);
  }
  throw new AppError(404, 'EMPLOYEE_NOT_FOUND', `No employee found matching "${q}"`);
}

export async function resolveProjectByRef(
  actor: AuthContextUser,
  ref: { projectId?: unknown; projectName?: unknown }
) {
  const id = asString(ref.projectId);
  if (id) {
    return projectsService.getById(actor, id);
  }
  const name = asString(ref.projectName);
  if (!name) {
    throw new AppError(400, 'PROJECT_REQUIRED', 'Please specify a project name or code');
  }

  const list = await projectsService.list(actor, { search: name, limit: 25 });
  const normalized = name.toLowerCase();
  const exact = list.items.find(
    (p) => p.name.toLowerCase() === normalized || p.code.toLowerCase() === normalized
  );
  if (exact) return exact;
  if (list.items.length === 1) return list.items[0]!;
  if (list.items.length > 1) {
    throw new AppError(
      409,
      'AMBIGUOUS_PROJECT',
      `Multiple projects match "${name}": ${list.items.map((p) => `${p.name} (${p.code})`).join(', ')}`
    );
  }
  throw new AppError(404, 'PROJECT_NOT_FOUND', `No project found matching "${name}"`);
}

async function resolveDepartmentByRef(ref: { departmentId?: unknown; departmentName?: unknown }) {
  const id = asString(ref.departmentId);
  if (id) return departmentsService.getById(id);
  const name = asString(ref.departmentName);
  if (!name) return null;
  const list = await departmentsService.list({ search: name, limit: 25 });
  const normalized = name.toLowerCase();
  const exact = list.items.find(
    (d) => d.name.toLowerCase() === normalized || d.code.toLowerCase() === normalized
  );
  if (exact) return exact;
  if (list.items.length === 1) return list.items[0]!;
  throw new AppError(404, 'DEPARTMENT_NOT_FOUND', `Department "${name}" not found`);
}

async function resolveTaskByRef(
  actor: AuthContextUser,
  ref: { taskId?: unknown; taskTitle?: unknown }
) {
  const id = asString(ref.taskId);
  if (id) return tasksService.getById(actor, id);
  const title = asString(ref.taskTitle);
  if (!title) throw new AppError(400, 'TASK_REQUIRED', 'Please specify a task ID or title');

  const list = await tasksService.list(actor, { search: title, limit: 25 });
  const normalized = title.toLowerCase();
  const exact = list.items.find((t) => t.title.toLowerCase() === normalized);
  if (exact) return exact;
  if (list.items.length === 1) return list.items[0]!;
  if (list.items.length > 1) {
    throw new AppError(
      409,
      'AMBIGUOUS_TASK',
      `Multiple tasks match "${title}": ${list.items.map((t) => `${t.title} [${t.project.name}]`).join(', ')}`
    );
  }
  throw new AppError(404, 'TASK_NOT_FOUND', `No task found matching "${title}"`);
}

async function resolveFollowupByRef(
  actor: AuthContextUser,
  ref: { followupId?: unknown; followupTitle?: unknown }
) {
  const id = asString(ref.followupId);
  if (id) return followupsService.getById(actor, id);
  const title = asString(ref.followupTitle);
  if (!title) {
    throw new AppError(400, 'FOLLOWUP_REQUIRED', 'Please specify a follow-up ID or title');
  }
  const list = await followupsService.list(actor, { search: title, limit: 25 });
  const normalized = title.toLowerCase();
  const exact = list.items.find((f) => f.title.toLowerCase() === normalized);
  if (exact) return exact;
  if (list.items.length === 1) return list.items[0]!;
  throw new AppError(404, 'FOLLOWUP_NOT_FOUND', `No follow-up found matching "${title}"`);
}

function parseHhMm(input: string): { hours: number; minutes: number } {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(input.trim());
  if (!match) {
    throw new AppError(400, 'INVALID_TIME_FORMAT', `Time "${input}" must be in HH:MM (24h) format`);
  }
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

function buildDateTimeForTodayOrTarget(targetDate: Date, hhmm: string): Date {
  const { hours, minutes } = parseHhMm(hhmm);
  const d = new Date(
    Date.UTC(
      targetDate.getUTCFullYear(),
      targetDate.getUTCMonth(),
      targetDate.getUTCDate(),
      hours,
      minutes,
      0
    )
  );
  // Adjust IST (+05:30) or org offset roughly if needed; keep consistent Date for window comparison
  return d;
}

export async function executeAiTool(
  actor: AuthContextUser,
  toolName: string,
  args: Record<string, unknown>,
  meta: ToolRuntimeMeta
): Promise<AiToolExecutionOutput> {
  assertToolAuthorized(actor, toolName);

  switch (toolName) {
    // =========================================================================
    // ADMIN: EMPLOYEES & DEPARTMENTS
    // =========================================================================
    case 'list_employees': {
      const statusRaw = asString(args.status)?.toUpperCase();
      const status =
        statusRaw === 'ACTIVE' || statusRaw === 'INACTIVE'
          ? (statusRaw as EmployeeStatus)
          : undefined;
      const res = await employeesService.list({
        search: asString(args.search),
        status,
        departmentId: asString(args.departmentId),
        limit: typeof args.limit === 'number' ? Math.min(100, args.limit) : 50
      });
      const table: AiResultTable = {
        title: 'Employees',
        exportFileName: 'employees.csv',
        columns: [
          { key: 'code', label: 'Code' },
          { key: 'name', label: 'Name' },
          { key: 'email', label: 'Email' },
          { key: 'designation', label: 'Designation' },
          { key: 'department', label: 'Department' },
          { key: 'status', label: 'Status' }
        ],
        rows: res.items.map((e) => ({
          code: e.employeeCode,
          name: `${e.firstName} ${e.lastName}`,
          email: e.user.email,
          designation: e.designation,
          department: e.department?.name ?? '-',
          status: e.status
        }))
      };
      return {
        summary: `Found ${res.meta.total} employee(s) (showing ${res.items.length}).`,
        data: res.items,
        summaryCards: [
          {
            title: 'Employee Directory',
            metrics: [
              { label: 'Total Matching', value: res.meta.total, tone: 'primary' },
              {
                label: 'Active',
                value: res.items.filter((e) => e.status === 'ACTIVE').length,
                tone: 'success'
              }
            ]
          }
        ],
        tables: [table]
      };
    }

    case 'get_employee_details': {
      const emp = await resolveEmployeeByRef({
        employeeId: args.employeeId,
        query: args.query ?? args.employeeName
      });
      const details = await employeesService.getById(actor, emp.id);
      return {
        summary: `Employee ${details.firstName} ${details.lastName} (${details.employeeCode}) — ${details.designation}.`,
        data: details,
        summaryCards: [
          {
            title: `${details.firstName} ${details.lastName}`,
            subtitle: `${details.employeeCode} · ${details.user.email}`,
            metrics: [
              { label: 'Status', value: details.status, tone: details.status === 'ACTIVE' ? 'success' : 'danger' },
              { label: 'Designation', value: details.designation },
              { label: 'Department', value: details.department?.name ?? 'Unassigned' },
              { label: 'Join Date', value: fmtDate(details.joinDate) }
            ]
          }
        ]
      };
    }

    case 'list_departments': {
      const res = await departmentsService.list({ search: asString(args.search), limit: 50 });
      return {
        summary: `Found ${res.items.length} department(s).`,
        data: res.items,
        tables: [
          {
            title: 'Departments',
            exportFileName: 'departments.csv',
            columns: [
              { key: 'code', label: 'Code' },
              { key: 'name', label: 'Name' },
              { key: 'active', label: 'Active' }
            ],
            rows: res.items.map((d) => ({
              code: d.code,
              name: d.name,
              active: d.isActive ? 'Yes' : 'No'
            }))
          }
        ]
      };
    }

    case 'create_employee': {
      let departmentId = asString(args.departmentId) ?? null;
      if (!departmentId && asString(args.departmentName)) {
        const dept = await resolveDepartmentByRef({ departmentName: args.departmentName });
        departmentId = dept?.id ?? null;
      }
      const modeRaw = asString(args.credentialMode)?.toUpperCase();
      const credentialMode =
        modeRaw === 'CUSTOM_PASSWORD' || modeRaw === 'ACTIVATION_LINK'
          ? modeRaw
          : 'TEMPORARY_PASSWORD';

      const result = await employeesService.create(
        actor.id,
        {
          firstName: asString(args.firstName) ?? 'Employee',
          lastName: asString(args.lastName) ?? 'User',
          email: (asString(args.email) ?? '').toLowerCase(),
          employeeCode: (asString(args.employeeCode) ?? '').toUpperCase(),
          designation: asString(args.designation) ?? 'Software Engineer',
          phone: asString(args.phone) ?? null,
          departmentId,
          joinDate: asDate(args.joinDate, todayDateOnly()),
          credentialMode,
          initialPassword: asString(args.initialPassword),
          mustChangePassword: typeof args.mustChangePassword === 'boolean' ? args.mustChangePassword : true
        },
        meta
      );

      const credLabel =
        result.issuedCredentials.mode === 'ACTIVATION_LINK'
          ? `Activation Token: ${result.issuedCredentials.activationToken}`
          : `Temporary Password: ${result.issuedCredentials.temporaryPassword}`;

      return {
        summary: `Created employee ${result.employee.firstName} ${result.employee.lastName} (${result.employee.employeeCode}). ${credLabel}`,
        data: result,
        summaryCards: [
          {
            title: 'Employee Created',
            subtitle: result.employee.user.email,
            metrics: [
              { label: 'Code', value: result.employee.employeeCode, tone: 'primary' },
              { label: 'Credential Mode', value: result.issuedCredentials.mode },
              { label: 'Issued Credential', value: credLabel, tone: 'success' }
            ]
          }
        ],
        refOutputs: { id: result.employee.id, userId: result.employee.userId }
      };
    }

    case 'update_employee': {
      const emp = await resolveEmployeeByRef({
        employeeId: args.employeeId,
        query: args.employeeQuery ?? args.employeeName
      });
      let departmentId = asString(args.departmentId);
      if (!departmentId && asString(args.departmentName)) {
        const dept = await resolveDepartmentByRef({ departmentName: args.departmentName });
        departmentId = dept?.id;
      }
      const updated = await employeesService.update(
        actor.id,
        emp.id,
        {
          ...(asString(args.firstName) ? { firstName: asString(args.firstName) } : {}),
          ...(asString(args.lastName) ? { lastName: asString(args.lastName) } : {}),
          ...(asString(args.email) ? { email: asString(args.email)!.toLowerCase() } : {}),
          ...(asString(args.designation) ? { designation: asString(args.designation) } : {}),
          ...(args.phone !== undefined ? { phone: asString(args.phone) ?? null } : {}),
          ...(departmentId !== undefined ? { departmentId } : {})
        },
        meta
      );
      return {
        summary: `Updated employee ${updated.firstName} ${updated.lastName} (${updated.employeeCode}).`,
        data: updated
      };
    }

    case 'update_employee_status': {
      const emp = await resolveEmployeeByRef({
        employeeId: args.employeeId,
        query: args.employeeQuery ?? args.employeeName
      });
      const statusRaw = asString(args.status)?.toUpperCase();
      if (statusRaw !== 'ACTIVE' && statusRaw !== 'INACTIVE') {
        throw new AppError(400, 'INVALID_STATUS', 'Status must be ACTIVE or INACTIVE');
      }
      const updated = await employeesService.updateStatus(
        actor.id,
        emp.id,
        { status: statusRaw as EmployeeStatus },
        meta
      );
      return {
        summary: `${updated.firstName} ${updated.lastName} (${updated.employeeCode}) is now ${updated.status}.`,
        data: updated
      };
    }

    case 'reset_employee_password': {
      const emp = await resolveEmployeeByRef({
        employeeId: args.employeeId,
        query: args.employeeQuery ?? args.employeeName
      });
      const modeRaw = asString(args.mode)?.toUpperCase();
      const mode =
        modeRaw === 'CUSTOM_PASSWORD' || modeRaw === 'ACTIVATION_LINK'
          ? modeRaw
          : 'TEMPORARY_PASSWORD';
      const result = await authService.adminResetPassword(
        actor.id,
        {
          userId: emp.userId,
          mode,
          newPassword: asString(args.newPassword),
          mustChangePassword: true
        },
        meta
      );
      return {
        summary:
          mode === 'ACTIVATION_LINK'
            ? `Generated activation link token for ${result.email}: ${result.activationToken}`
            : `Reset password for ${result.email}. New temporary password: ${result.temporaryPassword}`,
        data: result
      };
    }

    // =========================================================================
    // ADMIN: PROJECTS
    // =========================================================================
    case 'list_projects': {
      const res = await projectsService.list(actor, {
        search: asString(args.search),
        status: parseProjectStatus(args.status),
        limit: 50
      });
      return {
        summary: `Found ${res.meta.total} project(s).`,
        data: res.items,
        tables: [
          {
            title: 'Projects',
            exportFileName: 'projects.csv',
            columns: [
              { key: 'code', label: 'Code' },
              { key: 'name', label: 'Project' },
              { key: 'status', label: 'Status' },
              { key: 'startDate', label: 'Start Date' },
              { key: 'members', label: 'Members' },
              { key: 'tasks', label: 'Tasks' }
            ],
            rows: res.items.map((p) => ({
              code: p.code,
              name: p.name,
              status: p.status,
              startDate: fmtDate(p.startDate),
              members: p._count?.members ?? 0,
              tasks: p._count?.tasks ?? 0
            }))
          }
        ]
      };
    }

    case 'get_project_details': {
      const proj = await resolveProjectByRef(actor, {
        projectId: args.projectId,
        projectName: args.projectName
      });
      const report = await reportsService.getProjectReport(proj.id);
      return {
        summary: `Project ${report.project.name} (${report.project.code}) is ${report.project.status} with ${report.summary.progressPercent}% task completion (${report.summary.completedTasks}/${report.summary.totalTasks} tasks).`,
        data: report,
        summaryCards: [
          {
            title: `${report.project.name} (${report.project.code})`,
            subtitle: `Status: ${report.project.status}`,
            metrics: [
              { label: 'Progress', value: `${report.summary.progressPercent}%`, tone: 'primary' },
              { label: 'Members', value: report.summary.memberCount },
              { label: 'Completed Tasks', value: `${report.summary.completedTasks}/${report.summary.totalTasks}`, tone: 'success' },
              { label: 'Overdue', value: report.summary.overdueTasks, tone: report.summary.overdueTasks > 0 ? 'danger' : 'neutral' }
            ]
          }
        ],
        tables: report.employeeContribution.length > 0
          ? [
              {
                title: 'Project Team Contribution',
                exportFileName: `${report.project.code}-progress.csv`,
                columns: [
                  { key: 'name', label: 'Member' },
                  { key: 'role', label: 'Project Role' },
                  { key: 'assigned', label: 'Assigned' },
                  { key: 'completed', label: 'Completed' },
                  { key: 'rate', label: 'Completion %' }
                ],
                rows: report.employeeContribution.map((m) => ({
                  name: m.name,
                  role: m.projectRole,
                  assigned: m.assignedTasks,
                  completed: m.completedTasks,
                  rate: `${m.completionRate}%`
                }))
              }
            ]
          : undefined
      };
    }

    case 'create_project': {
      const name = asString(args.name);
      if (!name) throw new AppError(400, 'PROJECT_NAME_REQUIRED', 'Project name is required');
      const startDate = asDate(args.startDate, todayDateOnly());
      const endDate = args.endDate ? asDate(args.endDate) : null;
      const status = parseProjectStatus(args.status) ?? ProjectStatus.PLANNED;
      const created = await projectsService.create(
        actor.id,
        {
          code: asString(args.code)?.toUpperCase(),
          name,
          description: asString(args.description) ?? null,
          status,
          startDate,
          endDate
        },
        meta
      );
      return {
        summary: `Created project "${created.name}" (${created.code}) with status ${created.status}.`,
        data: created,
        refOutputs: { id: created.id, code: created.code, name: created.name }
      };
    }

    case 'update_project': {
      const proj = await resolveProjectByRef(actor, {
        projectId: args.projectId,
        projectName: args.projectName
      });
      const updated = await projectsService.update(
        actor.id,
        proj.id,
        {
          ...(asString(args.name) ? { name: asString(args.name) } : {}),
          ...(args.description !== undefined ? { description: asString(args.description) ?? null } : {}),
          ...(args.status !== undefined ? { status: parseProjectStatus(args.status) } : {}),
          ...(args.startDate !== undefined ? { startDate: asDate(args.startDate) } : {}),
          ...(args.endDate !== undefined ? { endDate: args.endDate ? asDate(args.endDate) : null } : {})
        },
        meta
      );
      return {
        summary: `Updated project "${updated.name}" (${updated.code}) — status: ${updated.status}.`,
        data: updated,
        refOutputs: { id: updated.id, status: updated.status }
      };
    }

    case 'archive_project': {
      const proj = await resolveProjectByRef(actor, {
        projectId: args.projectId,
        projectName: args.projectName
      });
      await projectsService.remove(actor.id, proj.id, meta);
      return {
        summary: `Archived project "${proj.name}" (${proj.code}).`,
        data: { id: proj.id, code: proj.code }
      };
    }

    case 'assign_project_member': {
      const proj = await resolveProjectByRef(actor, {
        projectId: args.projectId,
        projectName: args.projectName
      });
      const emp = await resolveEmployeeByRef({
        employeeId: args.employeeId,
        query: args.employeeName
      });
      const roleLabel = asString(args.projectRole) ?? 'MEMBER';
      const member = await projectsService.addMember(
        actor.id,
        proj.id,
        { employeeId: emp.id, projectRole: roleLabel },
        meta
      );
      return {
        summary: `Assigned ${emp.firstName} ${emp.lastName} to project "${proj.name}" as ${roleLabel}.`,
        data: member,
        refOutputs: { employeeId: emp.id, projectId: proj.id }
      };
    }

    case 'remove_project_member': {
      const proj = await resolveProjectByRef(actor, {
        projectId: args.projectId,
        projectName: args.projectName
      });
      const emp = await resolveEmployeeByRef({
        employeeId: args.employeeId,
        query: args.employeeName
      });
      await projectsService.removeMember(actor.id, proj.id, emp.id, meta);
      return {
        summary: `Removed ${emp.firstName} ${emp.lastName} from project "${proj.name}".`,
        data: { projectId: proj.id, employeeId: emp.id }
      };
    }

    // =========================================================================
    // TASKS (ADMIN & EMPLOYEE)
    // =========================================================================
    case 'list_tasks':
    case 'list_my_tasks': {
      let projectId = asString(args.projectId);
      if (!projectId && asString(args.projectName)) {
        const proj = await resolveProjectByRef(actor, { projectName: args.projectName });
        projectId = proj.id;
      }
      let assigneeId: string | undefined;
      if (actor.role === Role.ADMIN && asString(args.assigneeName)) {
        const emp = await resolveEmployeeByRef({ query: args.assigneeName });
        assigneeId = emp.id;
      }
      const res = await tasksService.list(actor, {
        projectId,
        assigneeId,
        status: parseTaskStatus(args.status),
        priority: parseTaskPriority(args.priority),
        overdue: args.overdue === true || args.overdue === 'true' ? 'true' : undefined,
        search: asString(args.search),
        limit: 50
      });
      return {
        summary: `Found ${res.meta.total} task(s).`,
        data: res.items,
        tables: [
          {
            title: actor.role === Role.ADMIN ? 'Tasks' : 'My Tasks',
            exportFileName: 'tasks.csv',
            columns: [
              { key: 'title', label: 'Task' },
              { key: 'project', label: 'Project' },
              { key: 'assignee', label: 'Assignee' },
              { key: 'priority', label: 'Priority' },
              { key: 'status', label: 'Status' },
              { key: 'dueDate', label: 'Due Date' }
            ],
            rows: res.items.map((t) => ({
              title: t.title,
              project: t.project.name,
              assignee: t.assignee ? `${t.assignee.firstName} ${t.assignee.lastName}` : 'Unassigned',
              priority: t.priority,
              status: t.status,
              dueDate: fmtDate(t.dueDate)
            }))
          }
        ]
      };
    }

    case 'create_task':
    case 'create_my_task': {
      const proj = await resolveProjectByRef(actor, {
        projectId: args.projectId,
        projectName: args.projectName
      });
      const title = asString(args.title);
      if (!title) throw new AppError(400, 'TASK_TITLE_REQUIRED', 'Task title is required');

      let assigneeId: string | null = null;
      if (actor.role === Role.ADMIN) {
        if (asString(args.assigneeId) || asString(args.assigneeName)) {
          const emp = await resolveEmployeeByRef({
            employeeId: args.assigneeId,
            query: args.assigneeName
          });
          assigneeId = emp.id;
        }
      }

      const startDate = asDate(args.startDate, todayDateOnly());
      const dueDate = asDate(args.dueDate, addDays(startDate, 7));

      const task = await tasksService.create(
        actor,
        {
          projectId: proj.id,
          title,
          description: asString(args.description) ?? null,
          assigneeId,
          priority: parseTaskPriority(args.priority) ?? TaskPriority.MEDIUM,
          status: parseTaskStatus(args.status) ?? TaskStatus.TODO,
          startDate,
          dueDate
        },
        meta
      );
      return {
        summary: `Created task "${task.title}" in "${proj.name}" (Priority: ${task.priority}, Due: ${fmtDate(task.dueDate)}).`,
        data: task,
        refOutputs: { id: task.id, projectId: proj.id }
      };
    }

    case 'create_multiple_tasks':
    case 'create_multiple_my_tasks': {
      const proj = await resolveProjectByRef(actor, {
        projectId: args.projectId,
        projectName: args.projectName
      });
      const rawTasks = Array.isArray(args.tasks) ? args.tasks : [];
      if (rawTasks.length === 0) {
        throw new AppError(400, 'TASKS_REQUIRED', 'At least one task item is required');
      }

      const createdTasks = [];
      for (const item of rawTasks) {
        const entry = (item ?? {}) as Record<string, unknown>;
        const title = asString(entry.title);
        if (!title) continue;
        let assigneeId: string | null = null;
        if (actor.role === Role.ADMIN && (asString(entry.assigneeId) || asString(entry.assigneeName))) {
          const emp = await resolveEmployeeByRef({
            employeeId: entry.assigneeId,
            query: entry.assigneeName
          });
          assigneeId = emp.id;
        }
        const startDate = asDate(entry.startDate, todayDateOnly());
        const dueDate = asDate(entry.dueDate, addDays(startDate, 7));
        const created = await tasksService.create(
          actor,
          {
            projectId: proj.id,
            title,
            description: asString(entry.description) ?? null,
            assigneeId,
            priority: parseTaskPriority(entry.priority) ?? TaskPriority.MEDIUM,
            status: parseTaskStatus(entry.status) ?? TaskStatus.TODO,
            startDate,
            dueDate
          },
          meta
        );
        createdTasks.push(created);
      }

      return {
        summary: `Created ${createdTasks.length} task(s) in project "${proj.name}".`,
        data: createdTasks,
        tables: [
          {
            title: `Created Tasks (${proj.name})`,
            columns: [
              { key: 'title', label: 'Task' },
              { key: 'assignee', label: 'Assignee' },
              { key: 'priority', label: 'Priority' },
              { key: 'dueDate', label: 'Due Date' }
            ],
            rows: createdTasks.map((t) => ({
              title: t.title,
              assignee: t.assignee ? `${t.assignee.firstName} ${t.assignee.lastName}` : 'Unassigned',
              priority: t.priority,
              dueDate: fmtDate(t.dueDate)
            }))
          }
        ]
      };
    }

    case 'update_task':
    case 'update_my_task': {
      const task = await resolveTaskByRef(actor, {
        taskId: args.taskId,
        taskTitle: args.taskTitle ?? args.titleQuery
      });
      let assigneeId: string | undefined;
      if (actor.role === Role.ADMIN && (asString(args.assigneeId) || asString(args.assigneeName))) {
        const emp = await resolveEmployeeByRef({
          employeeId: args.assigneeId,
          query: args.assigneeName
        });
        assigneeId = emp.id;
      }
      const updated = await tasksService.update(
        actor,
        task.id,
        {
          ...(asString(args.title) ? { title: asString(args.title) } : {}),
          ...(args.description !== undefined ? { description: asString(args.description) ?? null } : {}),
          ...(args.priority !== undefined ? { priority: parseTaskPriority(args.priority) } : {}),
          ...(args.dueDate !== undefined ? { dueDate: asDate(args.dueDate) } : {}),
          ...(assigneeId !== undefined ? { assigneeId } : {})
        },
        meta
      );
      return {
        summary: `Updated task "${updated.title}" (Priority: ${updated.priority}, Due: ${fmtDate(updated.dueDate)}).`,
        data: updated
      };
    }

    case 'update_task_status':
    case 'update_my_task_status': {
      const task = await resolveTaskByRef(actor, {
        taskId: args.taskId,
        taskTitle: args.taskTitle
      });
      const status = parseTaskStatus(args.status);
      if (!status) throw new AppError(400, 'INVALID_TASK_STATUS', 'Valid task status is required');
      const updated = await tasksService.updateStatus(
        actor,
        task.id,
        { status, remarks: asString(args.remarks) ?? null },
        meta
      );
      return {
        summary: `Task "${updated.title}" moved to ${updated.status}.`,
        data: updated
      };
    }

    // =========================================================================
    // FOLLOW-UPS (ADMIN & EMPLOYEE)
    // =========================================================================
    case 'list_followups':
    case 'list_my_followups': {
      let projectId = asString(args.projectId);
      if (!projectId && asString(args.projectName)) {
        const proj = await resolveProjectByRef(actor, { projectName: args.projectName });
        projectId = proj.id;
      }
      const res = await followupsService.list(actor, {
        projectId,
        status: parseFollowupStatus(args.status),
        search: asString(args.search),
        limit: 50
      });
      const today = todayDateOnly();
      let items = res.items;
      if (args.overdueOnly === true) {
        items = items.filter(
          (f) => f.dueDate < today && f.status !== FollowupStatus.COMPLETED && f.status !== FollowupStatus.CANCELLED
        );
      } else if (args.upcomingOnly === true) {
        items = items.filter(
          (f) => f.dueDate >= today && f.status !== FollowupStatus.COMPLETED && f.status !== FollowupStatus.CANCELLED
        );
      }
      return {
        summary: `Found ${items.length} follow-up(s).`,
        data: items,
        tables: [
          {
            title: actor.role === Role.ADMIN ? 'Follow-ups' : 'My Follow-ups',
            exportFileName: 'followups.csv',
            columns: [
              { key: 'title', label: 'Title' },
              { key: 'project', label: 'Project' },
              { key: 'assignee', label: 'Assignee' },
              { key: 'priority', label: 'Priority' },
              { key: 'status', label: 'Status' },
              { key: 'dueDate', label: 'Due Date' }
            ],
            rows: items.map((f) => ({
              title: f.title,
              project: f.project.name,
              assignee: `${f.assignee.firstName} ${f.assignee.lastName}`,
              priority: f.priority,
              status: f.status,
              dueDate: fmtDate(f.dueDate)
            }))
          }
        ]
      };
    }

    case 'create_followup':
    case 'create_my_followup': {
      const proj = await resolveProjectByRef(actor, {
        projectId: args.projectId,
        projectName: args.projectName
      });
      const title = asString(args.title);
      if (!title) throw new AppError(400, 'FOLLOWUP_TITLE_REQUIRED', 'Follow-up title is required');

      let assigneeId: string | undefined;
      if (actor.role === Role.ADMIN) {
        const emp = await resolveEmployeeByRef({
          employeeId: args.assigneeId,
          query: args.assigneeName
        });
        assigneeId = emp.id;
      }

      const created = await followupsService.create(
        actor,
        {
          projectId: proj.id,
          assigneeId,
          title,
          description: asString(args.description) ?? null,
          priority: parseTaskPriority(args.priority) ?? TaskPriority.MEDIUM,
          dueDate: asDate(args.dueDate, addDays(todayDateOnly(), 3)),
          remarks: asString(args.remarks) ?? null
        },
        meta
      );
      return {
        summary: `Created follow-up "${created.title}" in "${proj.name}" due ${fmtDate(created.dueDate)}.`,
        data: created
      };
    }

    case 'update_followup': {
      const existing = await resolveFollowupByRef(actor, {
        followupId: args.followupId,
        followupTitle: args.followupTitle
      });
      const updated = await followupsService.update(
        actor,
        existing.id,
        {
          ...(args.status !== undefined ? { status: parseFollowupStatus(args.status) } : {}),
          ...(args.remarks !== undefined ? { remarks: asString(args.remarks) ?? null } : {}),
          ...(args.priority !== undefined ? { priority: parseTaskPriority(args.priority) } : {}),
          ...(args.dueDate !== undefined ? { dueDate: asDate(args.dueDate) } : {})
        },
        meta
      );
      return {
        summary: `Updated follow-up "${updated.title}" — status: ${updated.status}.`,
        data: updated
      };
    }

    // =========================================================================
    // ADMIN: ATTENDANCE, LEAVES & PERMISSIONS
    // =========================================================================
    case 'get_today_attendance_overview': {
      const config = await attendanceRepository.getOrgConfig();
      const localParts = getOrgLocalParts(new Date(), config.timezone);
      const [activeEmployees, todayRecords, pendingLate] = await Promise.all([
        prisma.employee.findMany({
          where: { deletedAt: null, status: 'ACTIVE' },
          include: { department: { select: { name: true } } },
          orderBy: { firstName: 'asc' }
        }),
        prisma.attendance.findMany({
          where: { attendanceDate: localParts.dateOnlyUtc },
          include: { employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } } }
        }),
        prisma.attendancePermission.count({ where: { status: LatePermissionStatus.PENDING } })
      ]);

      const byEmp = new Map(todayRecords.map((r) => [r.employeeId, r]));
      const filter = asString(args.filter)?.toLowerCase() ?? 'all';

      const combinedRows = activeEmployees.map((emp) => {
        const rec = byEmp.get(emp.id);
        const state = !rec ? 'ABSENT' : rec.isLate ? 'LATE' : rec.status;
        return {
          code: emp.employeeCode,
          name: `${emp.firstName} ${emp.lastName}`,
          department: emp.department?.name ?? '-',
          status: state,
          punchIn: rec ? fmtDateTime(rec.punchInAt) : '-',
          punchOut: rec?.punchOutAt ? fmtDateTime(rec.punchOutAt) : '-',
          workMinutes: rec?.workMinutes ?? 0
        };
      });

      const filteredRows = combinedRows.filter((row) => {
        if (filter === 'present') return row.status !== 'ABSENT';
        if (filter === 'absent') return row.status === 'ABSENT';
        if (filter === 'late') return row.status === 'LATE' || row.status === 'LATE_PRESENT';
        return true;
      });

      const presentCount = combinedRows.filter((r) => r.status !== 'ABSENT').length;
      const lateCount = combinedRows.filter((r) => r.status === 'LATE' || r.status === 'LATE_PRESENT').length;
      const absentCount = combinedRows.length - presentCount;

      return {
        summary: `Today (${localParts.dateString}): ${presentCount} present (${lateCount} late), ${absentCount} not punched in, ${pendingLate} pending late request(s).`,
        data: { date: localParts.dateString, rows: filteredRows },
        summaryCards: [
          {
            title: `Today's Attendance (${localParts.dateString})`,
            subtitle: `Cutoff: ${config.punchInCutoffTime} ${config.timezone}`,
            metrics: [
              { label: 'Present / Punched In', value: presentCount, tone: 'success' },
              { label: 'Absent / Not Punched In', value: absentCount, tone: absentCount > 0 ? 'warning' : 'neutral' },
              { label: 'Late', value: lateCount, tone: lateCount > 0 ? 'danger' : 'neutral' },
              { label: 'Pending Late Requests', value: pendingLate, tone: 'primary' }
            ]
          }
        ],
        tables: [
          {
            title: `Attendance (${filter.toUpperCase()})`,
            exportFileName: `attendance-${localParts.dateString}.csv`,
            columns: [
              { key: 'code', label: 'Code' },
              { key: 'name', label: 'Employee' },
              { key: 'department', label: 'Department' },
              { key: 'status', label: 'Status' },
              { key: 'punchIn', label: 'Punch In' },
              { key: 'punchOut', label: 'Punch Out' }
            ],
            rows: filteredRows
          }
        ]
      };
    }

    case 'list_attendance_records': {
      let employeeId: string | undefined;
      if (asString(args.employeeName)) {
        const emp = await resolveEmployeeByRef({ query: args.employeeName });
        employeeId = emp.id;
      }
      const res = await attendanceService.list(actor, {
        employeeId,
        from: args.from ? asDate(args.from) : undefined,
        to: args.to ? asDate(args.to) : undefined,
        limit: 50
      });
      return {
        summary: `Found ${res.meta.total} attendance record(s).`,
        data: res.items,
        tables: [
          {
            title: 'Attendance Records',
            exportFileName: 'attendance-records.csv',
            columns: [
              { key: 'date', label: 'Date' },
              { key: 'employee', label: 'Employee' },
              { key: 'status', label: 'Status' },
              { key: 'punchIn', label: 'Punch In' },
              { key: 'punchOut', label: 'Punch Out' },
              { key: 'minutes', label: 'Work Mins' }
            ],
            rows: res.items.map((a) => ({
              date: fmtDate(a.attendanceDate),
              employee: `${a.employee.firstName} ${a.employee.lastName}`,
              status: a.status,
              punchIn: fmtDateTime(a.punchInAt),
              punchOut: fmtDateTime(a.punchOutAt),
              minutes: a.workMinutes ?? 0
            }))
          }
        ]
      };
    }

    case 'list_late_punch_requests': {
      const statusRaw = asString(args.status)?.toUpperCase();
      const status =
        statusRaw && statusRaw in LatePermissionStatus
          ? LatePermissionStatus[statusRaw as keyof typeof LatePermissionStatus]
          : undefined;
      const res = await attendanceService.listLateRequests(actor, { status, limit: 50 });
      return {
        summary: `Found ${res.meta.total} late punch-in request(s).`,
        data: res.items,
        tables: [
          {
            title: 'Late Punch-In Requests',
            exportFileName: 'late-punch-requests.csv',
            columns: [
              { key: 'employee', label: 'Employee' },
              { key: 'targetDate', label: 'Date' },
              { key: 'status', label: 'Status' },
              { key: 'reason', label: 'Reason' }
            ],
            rows: res.items.map((r) => ({
              employee: `${r.employee.firstName} ${r.employee.lastName}`,
              targetDate: fmtDate(r.targetDate),
              status: r.status,
              reason: r.reason
            }))
          }
        ]
      };
    }

    case 'approve_late_punch_request':
    case 'reject_late_punch_request': {
      let requestId = asString(args.requestId);
      if (!requestId) {
        let empId: string | undefined;
        if (asString(args.employeeName)) {
          const emp = await resolveEmployeeByRef({ query: args.employeeName });
          empId = emp.id;
        }
        const pending = await attendanceService.listLateRequests(actor, {
          employeeId: empId,
          status: LatePermissionStatus.PENDING,
          limit: 5
        });
        if (pending.items.length === 0) {
          throw new AppError(404, 'LATE_REQUEST_NOT_FOUND', 'No matching pending late punch-in request found');
        }
        requestId = pending.items[0]!.id;
      }
      const isApprove = toolName === 'approve_late_punch_request';
      const updated = isApprove
        ? await attendanceService.approveLateRequest(
            actor.id,
            requestId,
            { adminRemarks: asString(args.adminRemarks) ?? null },
            meta
          )
        : await attendanceService.rejectLateRequest(
            actor.id,
            requestId,
            { adminRemarks: asString(args.adminRemarks) ?? null },
            meta
          );
      return {
        summary: `${isApprove ? 'Approved' : 'Rejected'} late punch-in request for ${updated.employee.firstName} ${updated.employee.lastName}.`,
        data: updated
      };
    }

    case 'list_leave_requests': {
      let employeeId: string | undefined;
      if (asString(args.employeeName)) {
        const emp = await resolveEmployeeByRef({ query: args.employeeName });
        employeeId = emp.id;
      }
      const statusRaw = asString(args.status)?.toUpperCase();
      const status =
        statusRaw && statusRaw in RequestStatus
          ? RequestStatus[statusRaw as keyof typeof RequestStatus]
          : undefined;
      const res = await leavesService.listRequests(actor, { employeeId, status, limit: 50 });
      return {
        summary: `Found ${res.meta.total} leave request(s).`,
        data: res.items,
        tables: [
          {
            title: 'Leave Requests',
            exportFileName: 'leave-requests.csv',
            columns: [
              { key: 'employee', label: 'Employee' },
              { key: 'type', label: 'Leave Type' },
              { key: 'dates', label: 'Dates' },
              { key: 'days', label: 'Days' },
              { key: 'status', label: 'Status' },
              { key: 'reason', label: 'Reason' }
            ],
            rows: res.items.map((l) => ({
              employee: `${l.employee.firstName} ${l.employee.lastName}`,
              type: l.leaveType.name,
              dates: `${fmtDate(l.startDate)} to ${fmtDate(l.endDate)}`,
              days: Number(l.totalDays),
              status: l.status,
              reason: l.reason
            }))
          }
        ]
      };
    }

    case 'get_leave_balance': {
      const emp = await resolveEmployeeByRef({
        employeeId: args.employeeId,
        query: args.employeeName
      });
      const balances = await leavesService.listBalances(actor, {
        employeeId: emp.id,
        year: typeof args.year === 'number' ? args.year : undefined
      });
      return {
        summary: `Leave balances for ${emp.firstName} ${emp.lastName} (${emp.employeeCode}).`,
        data: balances,
        tables: [
          {
            title: `Leave Balance — ${emp.firstName} ${emp.lastName}`,
            exportFileName: `leave-balance-${emp.employeeCode}.csv`,
            columns: [
              { key: 'type', label: 'Leave Type' },
              { key: 'allocated', label: 'Allocated' },
              { key: 'used', label: 'Used' },
              { key: 'remaining', label: 'Remaining' }
            ],
            rows: balances.map((b) => ({
              type: b.leaveType.name,
              allocated: Number(b.allocatedDays),
              used: Number(b.usedDays),
              remaining: Number(b.allocatedDays) - Number(b.usedDays)
            }))
          }
        ]
      };
    }

    case 'approve_leave_request':
    case 'reject_leave_request': {
      let requestId = asString(args.requestId);
      if (!requestId) {
        let empId: string | undefined;
        if (asString(args.employeeName)) {
          const emp = await resolveEmployeeByRef({ query: args.employeeName });
          empId = emp.id;
        }
        const pending = await leavesService.listRequests(actor, {
          employeeId: empId,
          status: RequestStatus.PENDING,
          limit: 5
        });
        if (pending.items.length === 0) {
          throw new AppError(404, 'LEAVE_REQUEST_NOT_FOUND', 'No matching pending leave request found');
        }
        requestId = pending.items[0]!.id;
      }
      const isApprove = toolName === 'approve_leave_request';
      const updated = isApprove
        ? await leavesService.approveRequest(
            actor.id,
            requestId,
            { adminRemarks: asString(args.adminRemarks) ?? null },
            meta
          )
        : await leavesService.rejectRequest(
            actor.id,
            requestId,
            { adminRemarks: asString(args.adminRemarks) ?? null },
            meta
          );
      return {
        summary: `${isApprove ? 'Approved' : 'Rejected'} ${updated.employee.firstName} ${updated.employee.lastName}'s ${updated.leaveType.name} request (${Number(updated.totalDays)} day(s)).`,
        data: updated
      };
    }

    case 'list_permission_requests': {
      let employeeId: string | undefined;
      if (asString(args.employeeName)) {
        const emp = await resolveEmployeeByRef({ query: args.employeeName });
        employeeId = emp.id;
      }
      const statusRaw = asString(args.status)?.toUpperCase();
      const status =
        statusRaw && statusRaw in RequestStatus
          ? RequestStatus[statusRaw as keyof typeof RequestStatus]
          : undefined;
      const res = await permissionsService.list(actor, { employeeId, status, limit: 50 });
      return {
        summary: `Found ${res.meta.total} permission request(s).`,
        data: res.items,
        tables: [
          {
            title: 'Permission Requests',
            exportFileName: 'permission-requests.csv',
            columns: [
              { key: 'employee', label: 'Employee' },
              { key: 'date', label: 'Date' },
              { key: 'window', label: 'Window' },
              { key: 'mins', label: 'Minutes' },
              { key: 'status', label: 'Status' },
              { key: 'reason', label: 'Reason' }
            ],
            rows: res.items.map((p) => ({
              employee: `${p.employee.firstName} ${p.employee.lastName}`,
              date: fmtDate(p.requestDate),
              window: `${p.startTime} - ${p.endTime}`,
              mins: p.durationMinutes,
              status: p.status,
              reason: p.reason
            }))
          }
        ]
      };
    }

    case 'approve_permission_request':
    case 'reject_permission_request': {
      let requestId = asString(args.requestId);
      if (!requestId) {
        let empId: string | undefined;
        if (asString(args.employeeName)) {
          const emp = await resolveEmployeeByRef({ query: args.employeeName });
          empId = emp.id;
        }
        const pending = await permissionsService.list(actor, {
          employeeId: empId,
          status: RequestStatus.PENDING,
          limit: 5
        });
        if (pending.items.length === 0) {
          throw new AppError(404, 'PERMISSION_NOT_FOUND', 'No matching pending permission request found');
        }
        requestId = pending.items[0]!.id;
      }
      const decision = toolName === 'approve_permission_request' ? 'APPROVED' : 'REJECTED';
      const updated = await permissionsService.review(
        actor.id,
        requestId,
        decision,
        { adminRemarks: asString(args.adminRemarks) ?? null },
        meta
      );
      return {
        summary: `${decision === 'APPROVED' ? 'Approved' : 'Rejected'} permission request for ${updated.employee.firstName} ${updated.employee.lastName} (${fmtDate(updated.requestDate)} ${updated.startTime}-${updated.endTime}).`,
        data: updated
      };
    }

    case 'generate_admin_report': {
      const reportType = (asString(args.reportType) ?? 'overview').toLowerCase();
      if (reportType === 'project') {
        const proj = await resolveProjectByRef(actor, {
          projectId: args.projectId,
          projectName: args.projectName
        });
        return executeAiTool(actor, 'get_project_details', { projectId: proj.id }, meta);
      }

      if (reportType === 'employee') {
        const emp = await resolveEmployeeByRef({
          employeeId: args.employeeId,
          query: args.employeeName
        });
        const periodRaw = (asString(args.period) ?? 'monthly').toLowerCase();
        const period =
          periodRaw === 'daily' || periodRaw === 'weekly' || periodRaw === 'custom'
            ? periodRaw
            : 'monthly';
        const report = await reportsService.getEmployeeReport(actor, emp.id, {
          period,
          from: args.from ? asDate(args.from) : undefined,
          to: args.to ? asDate(args.to) : undefined
        });
        return {
          summary: `Performance report for ${report.employee.firstName} ${report.employee.lastName} (${report.filter.from} to ${report.filter.to}): ${report.tasks.completionRate}% task completion, ${report.attendance.totalWorkHours}h worked.`,
          data: report,
          summaryCards: [
            {
              title: `${report.employee.firstName} ${report.employee.lastName} — Performance Report`,
              subtitle: `${report.filter.from} to ${report.filter.to}`,
              metrics: [
                { label: 'Task Completion', value: `${report.tasks.completionRate}%`, tone: 'primary' },
                { label: 'Completed / Total', value: `${report.tasks.completed}/${report.tasks.total}`, tone: 'success' },
                { label: 'Work Hours', value: `${report.attendance.totalWorkHours}h` },
                { label: 'Approved Leave Days', value: report.leaves.approvedDays }
              ]
            }
          ],
          tables: [
            {
              title: 'Assigned Projects',
              exportFileName: `${report.employee.employeeCode}-report.csv`,
              columns: [
                { key: 'code', label: 'Code' },
                { key: 'name', label: 'Project' },
                { key: 'status', label: 'Status' },
                { key: 'role', label: 'Role' }
              ],
              rows: report.assignedProjects.map((p) => ({
                code: p.code,
                name: p.name,
                status: p.status,
                role: p.projectRole
              }))
            }
          ]
        };
      }

      if (reportType === 'attendance') {
        return executeAiTool(actor, 'list_attendance_records', args, meta);
      }
      if (reportType === 'leave') {
        return executeAiTool(actor, 'list_leave_requests', args, meta);
      }
      if (reportType === 'permission') {
        return executeAiTool(actor, 'list_permission_requests', args, meta);
      }
      if (reportType === 'task') {
        return executeAiTool(actor, 'list_tasks', args, meta);
      }

      const dash = await reportsService.getAdminDashboard();
      return {
        summary: `Organization Summary: ${dash.employees.active}/${dash.employees.total} active employees, ${dash.projects.total} projects, ${dash.tasks.total} tasks (${dash.tasks.overdue} overdue), ${dash.todayAttendance.punchedIn} punched in today.`,
        data: dash,
        summaryCards: [
          {
            title: 'Organization Operational Summary',
            subtitle: `${dash.todayAttendance.date} (${dash.todayAttendance.timezone})`,
            metrics: [
              { label: 'Active Employees', value: `${dash.employees.active}/${dash.employees.total}`, tone: 'primary' },
              { label: 'Projects', value: dash.projects.total },
              { label: 'Overdue Tasks', value: dash.tasks.overdue, tone: dash.tasks.overdue > 0 ? 'danger' : 'success' },
              { label: 'Punched In Today', value: dash.todayAttendance.punchedIn, tone: 'success' },
              { label: 'Pending Leaves', value: dash.pendingApprovals.leaves, tone: dash.pendingApprovals.leaves > 0 ? 'warning' : 'neutral' },
              { label: 'Pending Permissions', value: dash.pendingApprovals.permissions, tone: dash.pendingApprovals.permissions > 0 ? 'warning' : 'neutral' }
            ]
          }
        ]
      };
    }

    // =========================================================================
    // EMPLOYEE: PERSONAL WORK ASSISTANT
    // =========================================================================
    case 'list_my_projects': {
      const res = await projectsService.list(actor, {
        search: asString(args.search) ?? asString(args.projectName),
        status: parseProjectStatus(args.status),
        limit: 50
      });
      const progressRows = await Promise.all(
        res.items.slice(0, 15).map(async (p) => {
          const rep = await reportsService.getProjectReport(p.id);
          return {
            code: p.code,
            name: p.name,
            status: p.status,
            progress: `${rep.summary.progressPercent}%`,
            tasks: `${rep.summary.completedTasks}/${rep.summary.totalTasks}`
          };
        })
      );
      return {
        summary: `You are assigned to ${res.meta.total} project(s).`,
        data: progressRows,
        tables: [
          {
            title: 'My Assigned Projects',
            exportFileName: 'my-projects.csv',
            columns: [
              { key: 'code', label: 'Code' },
              { key: 'name', label: 'Project' },
              { key: 'status', label: 'Status' },
              { key: 'progress', label: 'Progress' },
              { key: 'tasks', label: 'Completed/Total' }
            ],
            rows: progressRows
          }
        ]
      };
    }

    case 'get_my_attendance': {
      const [today, history] = await Promise.all([
        attendanceService.getTodayStatus(actor),
        attendanceService.list(actor, {
          from: args.from ? asDate(args.from) : undefined,
          to: args.to ? asDate(args.to) : undefined,
          limit: 15
        })
      ]);
      const sessionStatus = today.attendance
        ? today.attendance.punchOutAt
          ? `Completed (${today.attendance.workMinutes ?? 0} mins)`
          : 'Punched In (Open)'
        : today.isAfterCutoff
          ? today.lateRequest
            ? `After Cutoff · Late Request ${today.lateRequest.status}`
            : 'After Cutoff (Late Punch Request Required)'
          : 'Ready to Punch In';

      return {
        summary: `Today (${today.organizationDate}): ${sessionStatus}. Cutoff is ${today.cutoffTime} ${today.timezone}.`,
        data: { today, history: history.items },
        summaryCards: [
          {
            title: `My Attendance (${today.organizationDate})`,
            subtitle: `Cutoff: ${today.cutoffTime} ${today.timezone}`,
            metrics: [
              { label: 'Today Status', value: sessionStatus, tone: today.attendance ? 'success' : today.isAfterCutoff ? 'warning' : 'primary' },
              { label: 'Punch In', value: today.attendance ? fmtDateTime(today.attendance.punchInAt) : '-' },
              { label: 'Punch Out', value: today.attendance?.punchOutAt ? fmtDateTime(today.attendance.punchOutAt) : '-' }
            ]
          }
        ],
        tables: [
          {
            title: 'Recent Attendance History',
            exportFileName: 'my-attendance.csv',
            columns: [
              { key: 'date', label: 'Date' },
              { key: 'status', label: 'Status' },
              { key: 'punchIn', label: 'Punch In' },
              { key: 'punchOut', label: 'Punch Out' },
              { key: 'minutes', label: 'Minutes' }
            ],
            rows: history.items.map((a) => ({
              date: fmtDate(a.attendanceDate),
              status: a.status,
              punchIn: fmtDateTime(a.punchInAt),
              punchOut: fmtDateTime(a.punchOutAt),
              minutes: a.workMinutes ?? 0
            }))
          }
        ]
      };
    }

    case 'punch_in_self': {
      const record = await attendanceService.punchIn(actor, meta);
      return {
        summary: `Punched in at ${fmtDateTime(record.punchInAt)}.`,
        data: record
      };
    }

    case 'punch_out_self': {
      const record = await attendanceService.punchOut(actor, meta);
      return {
        summary: `Punched out at ${fmtDateTime(record.punchOutAt)}. Total worked: ${record.workMinutes ?? 0} minutes.`,
        data: record
      };
    }

    case 'submit_late_punch_request': {
      const config = await attendanceRepository.getOrgConfig();
      const now = new Date();
      const localParts = getOrgLocalParts(now, config.timezone);
      const targetDate = args.targetDate ? asDate(args.targetDate) : localParts.dateOnlyUtc;

      const startTimeStr = asString(args.startTime);
      const endTimeStr = asString(args.endTime);
      const requestedWindowStart = startTimeStr
        ? buildDateTimeForTodayOrTarget(targetDate, startTimeStr)
        : now;
      const requestedWindowEnd = endTimeStr
        ? buildDateTimeForTodayOrTarget(targetDate, endTimeStr)
        : new Date(requestedWindowStart.getTime() + 15 * 60 * 1000);

      const created = await attendanceService.createLateRequest(
        actor,
        {
          targetDate,
          requestedWindowStart,
          requestedWindowEnd,
          reason: asString(args.reason) ?? 'Late arrival punch-in request'
        },
        meta
      );
      return {
        summary: `Submitted late punch-in request for ${fmtDate(created.targetDate)} (Status: ${created.status}). Admin approval is required before punching in.`,
        data: created
      };
    }

    case 'list_my_leave_history': {
      const [types, balances, requests] = await Promise.all([
        leavesService.listLeaveTypes(),
        leavesService.listBalances(actor, {}),
        leavesService.listRequests(actor, { limit: 30 })
      ]);
      return {
        summary: `You have ${requests.items.length} leave request(s) and ${balances.length} leave balance record(s).`,
        data: { types, balances, requests: requests.items },
        tables: [
          {
            title: 'My Leave Balances',
            columns: [
              { key: 'type', label: 'Leave Type' },
              { key: 'allocated', label: 'Allocated' },
              { key: 'used', label: 'Used' },
              { key: 'remaining', label: 'Remaining' }
            ],
            rows: balances.map((b) => ({
              type: `${b.leaveType.name} (${b.leaveType.code})`,
              allocated: Number(b.allocatedDays),
              used: Number(b.usedDays),
              remaining: Number(b.allocatedDays) - Number(b.usedDays)
            }))
          },
          {
            title: 'My Leave History',
            exportFileName: 'my-leaves.csv',
            columns: [
              { key: 'type', label: 'Type' },
              { key: 'dates', label: 'Dates' },
              { key: 'days', label: 'Days' },
              { key: 'status', label: 'Status' },
              { key: 'reason', label: 'Reason' }
            ],
            rows: requests.items.map((r) => ({
              type: r.leaveType.name,
              dates: `${fmtDate(r.startDate)} to ${fmtDate(r.endDate)}`,
              days: Number(r.totalDays),
              status: r.status,
              reason: r.reason
            }))
          }
        ]
      };
    }

    case 'apply_leave': {
      const types = await leavesService.listLeaveTypes();
      const query = (asString(args.leaveType) ?? asString(args.leaveTypeCode) ?? 'CL').toLowerCase();
      const matched =
        types.find((t) => t.code.toLowerCase() === query || t.name.toLowerCase() === query) ??
        types.find((t) => t.name.toLowerCase().includes(query)) ??
        types[0];
      if (!matched) {
        throw new AppError(404, 'LEAVE_TYPE_NOT_FOUND', 'No active leave types configured');
      }
      const startDate = asDate(args.startDate, todayDateOnly());
      const endDate = asDate(args.endDate, startDate);
      const created = await leavesService.submitRequest(
        actor,
        {
          leaveTypeId: matched.id,
          startDate,
          endDate,
          reason: asString(args.reason) ?? matched.name
        },
        meta
      );
      return {
        summary: `Submitted ${matched.name} request for ${fmtDate(created.startDate)} to ${fmtDate(created.endDate)} (${Number(created.totalDays)} day(s), Status: ${created.status}).`,
        data: created
      };
    }

    case 'list_my_permission_history': {
      const res = await permissionsService.list(actor, { limit: 30 });
      return {
        summary: `You have ${res.meta.total} permission request(s).`,
        data: res.items,
        tables: [
          {
            title: 'My Permission History',
            exportFileName: 'my-permissions.csv',
            columns: [
              { key: 'date', label: 'Date' },
              { key: 'window', label: 'Time' },
              { key: 'minutes', label: 'Minutes' },
              { key: 'status', label: 'Status' },
              { key: 'reason', label: 'Reason' }
            ],
            rows: res.items.map((p) => ({
              date: fmtDate(p.requestDate),
              window: `${p.startTime} - ${p.endTime}`,
              minutes: p.durationMinutes,
              status: p.status,
              reason: p.reason
            }))
          }
        ]
      };
    }

    case 'apply_permission': {
      const requestDate = asDate(args.requestDate, todayDateOnly());
      const startTime = asString(args.startTime) ?? '14:00';
      const endTime = asString(args.endTime) ?? '15:00';
      const created = await permissionsService.submit(
        actor,
        {
          requestDate,
          startTime,
          endTime,
          reason: asString(args.reason) ?? 'Personal permission request'
        },
        meta
      );
      return {
        summary: `Submitted permission request for ${fmtDate(created.requestDate)} (${created.startTime}-${created.endTime}, ${created.durationMinutes} mins, Status: ${created.status}).`,
        data: created
      };
    }

    case 'generate_my_report': {
      if (!actor.employeeId) {
        throw new AppError(403, 'EMPLOYEE_PROFILE_REQUIRED', 'Employee profile required');
      }
      if (asString(args.projectName)) {
        const proj = await resolveProjectByRef(actor, { projectName: args.projectName });
        const rep = await reportsService.getProjectReport(proj.id);
        const myRow = rep.employeeContribution.find((m) => m.employeeId === actor.employeeId);
        return {
          summary: myRow
            ? `Your progress on "${rep.project.name}": ${myRow.completedTasks}/${myRow.assignedTasks} tasks completed (${myRow.completionRate}%). Overall project progress: ${rep.summary.progressPercent}%.`
            : `Project "${rep.project.name}" overall progress: ${rep.summary.progressPercent}%.`,
          data: rep,
          summaryCards: [
            {
              title: `${rep.project.name} — My Project Report`,
              metrics: [
                { label: 'Project Progress', value: `${rep.summary.progressPercent}%`, tone: 'primary' },
                { label: 'My Assigned Tasks', value: myRow?.assignedTasks ?? 0 },
                { label: 'My Completed', value: myRow?.completedTasks ?? 0, tone: 'success' },
                { label: 'My Completion %', value: `${myRow?.completionRate ?? 0}%` }
              ]
            }
          ]
        };
      }

      const periodRaw = (asString(args.period) ?? 'monthly').toLowerCase();
      const period =
        periodRaw === 'daily' || periodRaw === 'weekly' || periodRaw === 'custom'
          ? periodRaw
          : 'monthly';
      const report = await reportsService.getEmployeeReport(actor, actor.employeeId, {
        period,
        from: args.from ? asDate(args.from) : undefined,
        to: args.to ? asDate(args.to) : undefined
      });
      return {
        summary: `Your ${period} report (${report.filter.from} to ${report.filter.to}): ${report.tasks.completed}/${report.tasks.total} tasks completed (${report.tasks.completionRate}%), ${report.attendance.totalWorkHours}h worked.`,
        data: report,
        summaryCards: [
          {
            title: 'My Performance & Attendance Report',
            subtitle: `${report.filter.from} to ${report.filter.to}`,
            metrics: [
              { label: 'Task Completion', value: `${report.tasks.completionRate}%`, tone: 'primary' },
              { label: 'Completed / Total', value: `${report.tasks.completed}/${report.tasks.total}`, tone: 'success' },
              { label: 'Overdue Tasks', value: report.tasks.overdue, tone: report.tasks.overdue > 0 ? 'danger' : 'neutral' },
              { label: 'Work Hours', value: `${report.attendance.totalWorkHours}h` }
            ]
          }
        ],
        tables: [
          {
            title: 'My Assigned Projects',
            exportFileName: 'my-project-report.csv',
            columns: [
              { key: 'code', label: 'Code' },
              { key: 'name', label: 'Project' },
              { key: 'status', label: 'Status' },
              { key: 'role', label: 'Role' }
            ],
            rows: report.assignedProjects.map((p) => ({
              code: p.code,
              name: p.name,
              status: p.status,
              role: p.projectRole
            }))
          }
        ]
      };
    }

    default:
      throw new AppError(400, 'AI_UNKNOWN_TOOL', `Unsupported AI tool: ${toolName}`);
  }
}
