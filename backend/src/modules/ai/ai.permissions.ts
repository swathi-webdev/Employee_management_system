import { Role } from '@prisma/client';
import { AuthContextUser } from '../../types/express.js';
import { AppError } from '../../utils/appError.js';
import { AiToolDefinition } from './ai.types.js';

export const AI_TOOL_REGISTRY: Record<string, AiToolDefinition> = {
  // ===== ADMIN: EMPLOYEES & DEPARTMENTS =====
  list_employees: {
    name: 'list_employees',
    description: 'List or search employees with status and department details.',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ search?: string, status?: ACTIVE|INACTIVE, departmentId?: uuid, limit?: number }'
  },
  get_employee_details: {
    name: 'get_employee_details',
    description: 'Get full details of a specific employee by ID, code, name, or email.',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ employeeId?: uuid, query?: string }'
  },
  list_departments: {
    name: 'list_departments',
    description: 'List all departments.',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ search?: string }'
  },
  create_employee: {
    name: 'create_employee',
    description: 'Create a new employee account with secure credentials or activation link.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary:
      '{ firstName, lastName, email, employeeCode, designation, joinDate?, departmentId?, departmentName?, phone?, credentialMode?: TEMPORARY_PASSWORD|CUSTOM_PASSWORD|ACTIVATION_LINK, initialPassword? }'
  },
  update_employee: {
    name: 'update_employee',
    description: 'Update employee details or assign department.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary:
      '{ employeeId?: uuid, employeeQuery?: string, firstName?, lastName?, email?, designation?, phone?, departmentId?, departmentName? }'
  },
  update_employee_status: {
    name: 'update_employee_status',
    description: 'Activate or deactivate an employee.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ employeeId?: uuid, employeeQuery?: string, status: ACTIVE|INACTIVE }'
  },
  reset_employee_password: {
    name: 'reset_employee_password',
    description: 'Reset employee password securely or issue an activation link.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary:
      '{ employeeId?: uuid, employeeQuery?: string, mode?: TEMPORARY_PASSWORD|CUSTOM_PASSWORD|ACTIVATION_LINK, newPassword? }'
  },

  // ===== ADMIN: PROJECTS =====
  list_projects: {
    name: 'list_projects',
    description: 'List or search all organization projects.',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ search?: string, status?: PLANNED|ACTIVE|ON_HOLD|COMPLETED|ARCHIVED }'
  },
  get_project_details: {
    name: 'get_project_details',
    description: 'Display project details, members, and progress metrics.',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ projectId?: uuid, projectName?: string }'
  },
  create_project: {
    name: 'create_project',
    description: 'Create a new project.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary:
      '{ name, code?, description?, status?: PLANNED|ACTIVE|ON_HOLD|COMPLETED, startDate?, endDate? }'
  },
  update_project: {
    name: 'update_project',
    description: 'Update project details or status.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ projectId?: uuid, projectName?: string, name?, description?, status?, startDate?, endDate? }'
  },
  archive_project: {
    name: 'archive_project',
    description: 'Archive / soft-delete a project according to business rules.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ projectId?: uuid, projectName?: string }'
  },
  assign_project_member: {
    name: 'assign_project_member',
    description: 'Assign an employee to a project.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ projectId?: uuid|"$step.N.id", projectName?: string, employeeId?: uuid, employeeName?: string, projectRole?: string }'
  },
  remove_project_member: {
    name: 'remove_project_member',
    description: 'Remove an employee assignment from a project.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ projectId?: uuid, projectName?: string, employeeId?: uuid, employeeName?: string }'
  },

  // ===== ADMIN: TASKS & FOLLOW-UPS =====
  list_tasks: {
    name: 'list_tasks',
    description: 'List, filter, or search tasks (including overdue/completed/pending).',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ projectId?, projectName?, assigneeName?, status?, priority?, overdue?: boolean, search? }'
  },
  create_task: {
    name: 'create_task',
    description: 'Create a task inside a project.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ projectId?: uuid|"$step.N.id", projectName?, title, description?, assigneeId?, assigneeName?, priority?, status?, startDate?, dueDate? }'
  },
  create_multiple_tasks: {
    name: 'create_multiple_tasks',
    description: 'Create multiple tasks in a project in one step.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ projectId?: uuid|"$step.N.id", projectName?, tasks: Array<{ title, description?, assigneeId?, assigneeName?, priority?, status?, startDate?, dueDate? }> }'
  },
  update_task: {
    name: 'update_task',
    description: 'Update task title, description, assignee, priority, or due date.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ taskId?, taskTitle?, title?, description?, assigneeId?, assigneeName?, priority?, dueDate? }'
  },
  update_task_status: {
    name: 'update_task_status',
    description: 'Update task status.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ taskId?, taskTitle?, status: TODO|IN_PROGRESS|PENDING_REVIEW|COMPLETED|ON_HOLD|REJECTED, remarks? }'
  },
  list_followups: {
    name: 'list_followups',
    description: 'List follow-ups including upcoming, overdue, and history.',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ projectId?, projectName?, status?, overdueOnly?: boolean, upcomingOnly?: boolean, search? }'
  },
  create_followup: {
    name: 'create_followup',
    description: 'Create and assign a project follow-up.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ projectId?, projectName?, assigneeId?, assigneeName?, title, description?, priority?, dueDate?, remarks? }'
  },
  update_followup: {
    name: 'update_followup',
    description: 'Update follow-up status, remarks, priority, or due date.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ followupId?, followupTitle?, status?, remarks?, priority?, dueDate? }'
  },

  // ===== ADMIN: ATTENDANCE, LEAVES, PERMISSIONS & REPORTS =====
  get_today_attendance_overview: {
    name: 'get_today_attendance_overview',
    description: "Display today's attendance, present, absent, late employees, and punch records.",
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ filter?: all|present|absent|late }'
  },
  list_attendance_records: {
    name: 'list_attendance_records',
    description: 'List punch-in and punch-out attendance records with date and employee filters.',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ employeeName?, from?, to?, status? }'
  },
  list_late_punch_requests: {
    name: 'list_late_punch_requests',
    description: 'Show pending or historical late punch-in requests.',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ status?: PENDING|APPROVED|REJECTED|EXPIRED }'
  },
  approve_late_punch_request: {
    name: 'approve_late_punch_request',
    description: 'Approve a pending late punch-in request.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ requestId?, employeeName?, adminRemarks?, approvedUntil? }'
  },
  reject_late_punch_request: {
    name: 'reject_late_punch_request',
    description: 'Reject a pending late punch-in request.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ requestId?, employeeName?, adminRemarks? }'
  },
  list_leave_requests: {
    name: 'list_leave_requests',
    description: 'Display pending or historical leave requests.',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ employeeName?, status?: PENDING|APPROVED|REJECTED|CANCELLED }'
  },
  get_leave_balance: {
    name: 'get_leave_balance',
    description: 'Display leave balance for an employee.',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ employeeId?, employeeName?, year? }'
  },
  approve_leave_request: {
    name: 'approve_leave_request',
    description: 'Approve a pending leave request with optional remarks.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ requestId?, employeeName?, adminRemarks? }'
  },
  reject_leave_request: {
    name: 'reject_leave_request',
    description: 'Reject a pending leave request with optional remarks.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ requestId?, employeeName?, adminRemarks? }'
  },
  list_permission_requests: {
    name: 'list_permission_requests',
    description: 'Display pending or historical permission requests.',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ employeeName?, status?: PENDING|APPROVED|REJECTED|CANCELLED }'
  },
  approve_permission_request: {
    name: 'approve_permission_request',
    description: 'Approve a pending permission request with optional remarks.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ requestId?, employeeName?, adminRemarks? }'
  },
  reject_permission_request: {
    name: 'reject_permission_request',
    description: 'Reject a pending permission request with optional remarks.',
    category: 'WRITE',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ requestId?, employeeName?, adminRemarks? }'
  },
  generate_admin_report: {
    name: 'generate_admin_report',
    description: 'Generate organization, project, employee performance, task, attendance, leave, or permission reports.',
    category: 'READ',
    allowedRoles: [Role.ADMIN],
    requiresConfirmation: false,
    parameterSchemaSummary:
      '{ reportType: overview|project|employee|task|attendance|leave|permission, projectName?, projectId?, employeeName?, employeeId?, period?: daily|weekly|monthly|custom, from?, to? }'
  },

  // ===== EMPLOYEE: PERSONAL WORK ASSISTANT =====
  list_my_projects: {
    name: 'list_my_projects',
    description: 'Show projects assigned to the current employee and their progress.',
    category: 'READ',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ search?, status?, projectName? }'
  },
  list_my_tasks: {
    name: 'list_my_tasks',
    description: 'Show tasks assigned to the current employee (including overdue filter).',
    category: 'READ',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ projectName?, status?, priority?, overdue?: boolean, search? }'
  },
  create_my_task: {
    name: 'create_my_task',
    description: 'Create a task in an assigned project for the current employee.',
    category: 'WRITE',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ projectId?, projectName?, title, description?, priority?, status?, startDate?, dueDate? }'
  },
  create_multiple_my_tasks: {
    name: 'create_multiple_my_tasks',
    description: 'Create multiple tasks in an assigned project for the current employee.',
    category: 'WRITE',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ projectId?, projectName?, tasks: Array<{ title, description?, priority?, startDate?, dueDate? }> }'
  },
  update_my_task: {
    name: 'update_my_task',
    description: 'Update title, description, priority, or due date of an assigned task.',
    category: 'WRITE',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ taskId?, taskTitle?, title?, description?, priority?, dueDate? }'
  },
  update_my_task_status: {
    name: 'update_my_task_status',
    description: 'Update status of an assigned task.',
    category: 'WRITE',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ taskId?, taskTitle?, status: TODO|IN_PROGRESS|PENDING_REVIEW|COMPLETED|ON_HOLD|REJECTED, remarks? }'
  },
  list_my_followups: {
    name: 'list_my_followups',
    description: 'Show follow-ups assigned to the current employee.',
    category: 'READ',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ status?, overdueOnly?: boolean }'
  },
  create_my_followup: {
    name: 'create_my_followup',
    description: 'Create a follow-up inside an assigned project.',
    category: 'WRITE',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ projectId?, projectName?, title, description?, priority?, dueDate?, remarks? }'
  },
  get_my_attendance: {
    name: 'get_my_attendance',
    description: "Show the current employee's attendance status, cutoff, and recent records.",
    category: 'READ',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ from?, to? }'
  },
  punch_in_self: {
    name: 'punch_in_self',
    description: 'Perform attendance Punch In while enforcing the 10:00 AM cutoff and approval rules.',
    category: 'WRITE',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: true,
    parameterSchemaSummary: '{}'
  },
  punch_out_self: {
    name: 'punch_out_self',
    description: 'Perform attendance Punch Out if an open Punch In exists for today.',
    category: 'WRITE',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: true,
    parameterSchemaSummary: '{}'
  },
  submit_late_punch_request: {
    name: 'submit_late_punch_request',
    description: 'Submit a late punch-in request for admin approval.',
    category: 'WRITE',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ targetDate?, startTime?, endTime?, reason }'
  },
  list_my_leave_history: {
    name: 'list_my_leave_history',
    description: "Show current employee's leave balances, leave types, and leave history.",
    category: 'READ',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: false,
    parameterSchemaSummary: '{}'
  },
  apply_leave: {
    name: 'apply_leave',
    description: 'Apply for leave.',
    category: 'WRITE',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ leaveType?, startDate, endDate, reason? }'
  },
  list_my_permission_history: {
    name: 'list_my_permission_history',
    description: "Show current employee's permission request history.",
    category: 'READ',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: false,
    parameterSchemaSummary: '{}'
  },
  apply_permission: {
    name: 'apply_permission',
    description: 'Apply for a short time permission.',
    category: 'WRITE',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: true,
    parameterSchemaSummary: '{ requestDate, startTime, endTime, reason }'
  },
  generate_my_report: {
    name: 'generate_my_report',
    description: "Generate the current employee's individual performance and project report.",
    category: 'READ',
    allowedRoles: [Role.EMPLOYEE],
    requiresConfirmation: false,
    parameterSchemaSummary: '{ period?: daily|weekly|monthly|custom, from?, to?, projectName? }'
  }
};

export function getAllowedToolsForRole(role: Role): AiToolDefinition[] {
  return Object.values(AI_TOOL_REGISTRY).filter((tool) => tool.allowedRoles.includes(role));
}

export function assertToolAuthorized(actor: AuthContextUser, toolName: string): AiToolDefinition {
  const tool = AI_TOOL_REGISTRY[toolName];
  if (!tool) {
    throw new AppError(400, 'AI_UNKNOWN_TOOL', `Unknown AI tool: ${toolName}`);
  }
  if (!tool.allowedRoles.includes(actor.role)) {
    throw new AppError(
      403,
      'AI_FORBIDDEN_TOOL',
      `Role ${actor.role} is not authorized to perform "${toolName}".`
    );
  }
  return tool;
}
