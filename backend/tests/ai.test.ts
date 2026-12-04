import {
  AiConfirmationStatus,
  AiMessageRole,
  AiMessageStatus,
  ProjectStatus,
  Role
} from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { aiConfirmationService } from '../src/modules/ai/ai.confirmation.service.js';
import { executePlanSteps } from '../src/modules/ai/ai.executor.js';
import { assertToolAuthorized, getAllowedToolsForRole } from '../src/modules/ai/ai.permissions.js';
import { planUserRequest } from '../src/modules/ai/ai.planner.js';
import * as aiTools from '../src/modules/ai/ai.tools.js';
import { attendanceRepository } from '../src/modules/attendance/attendance.repository.js';
import { leavesService } from '../src/modules/leaves/leaves.service.js';
import { permissionsService } from '../src/modules/permissions/permissions.service.js';
import { reportsService } from '../src/modules/reports/reports.service.js';
import { signAccessToken } from '../src/utils/jwt.js';

const adminActor = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'admin@ems.local',
  role: Role.ADMIN,
  isActive: true,
  mustChangePassword: false,
  employeeId: null
};

const employeeActor = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'swathi@ems.local',
  role: Role.EMPLOYEE,
  isActive: true,
  mustChangePassword: false,
  employeeId: '33333333-3333-4333-8333-333333333333'
};

describe('AI Chatbot Module', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('enforces strict role-based tool restrictions between ADMIN and EMPLOYEE', () => {
    const adminTools = getAllowedToolsForRole(Role.ADMIN).map((t) => t.name);
    const empTools = getAllowedToolsForRole(Role.EMPLOYEE).map((t) => t.name);

    expect(adminTools).toContain('create_employee');
    expect(adminTools).toContain('approve_leave_request');
    expect(adminTools).toContain('create_project');

    expect(empTools).not.toContain('create_employee');
    expect(empTools).not.toContain('approve_leave_request');
    expect(empTools).not.toContain('create_project');
    expect(empTools).toContain('list_my_projects');
    expect(empTools).toContain('apply_leave');

    expect(() => assertToolAuthorized(employeeActor, 'create_employee')).toThrowError();
    expect(() => assertToolAuthorized(employeeActor, 'approve_leave_request')).toThrowError();
    expect(() => assertToolAuthorized(adminActor, 'create_project')).not.toThrow();
  });

  it('blocks employee prompts attempting admin operations or other employees private records', async () => {
    const decision1 = await planUserRequest({
      actor: employeeActor,
      message: 'Create a new employee named John Doe',
      history: [],
      employees: [
        {
          id: '44444444-4444-4444-8444-444444444444',
          employeeCode: 'EMP-0002',
          firstName: 'Kumar',
          lastName: 'R',
          email: 'kumar@ems.local'
        }
      ],
      projects: [],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });
    expect(decision1.kind).toBe('FORBIDDEN');
    expect(decision1.steps).toHaveLength(0);

    const decision2 = await planUserRequest({
      actor: employeeActor,
      message: "Show Kumar's attendance and leave report",
      history: [],
      employees: [
        {
          id: '44444444-4444-4444-8444-444444444444',
          employeeCode: 'EMP-0002',
          firstName: 'Kumar',
          lastName: 'R',
          email: 'kumar@ems.local'
        }
      ],
      projects: [],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });
    expect(decision2.kind).toBe('FORBIDDEN');
  });

  it('parses multi-action Admin prompt into ordered dependency execution plan', async () => {
    const swathiId = '33333333-3333-4333-8333-333333333333';
    const kumarId = '44444444-4444-4444-8444-444444444444';

    const decision = await planUserRequest({
      actor: adminActor,
      message:
        'Create a new project called Employee Portal, assign Swathi and Kumar, create five tasks, and set the project status to active.',
      history: [],
      employees: [
        {
          id: swathiId,
          employeeCode: 'EMP-0001',
          firstName: 'Swathi',
          lastName: 'K',
          email: 'swathi@ems.local'
        },
        {
          id: kumarId,
          employeeCode: 'EMP-0002',
          firstName: 'Kumar',
          lastName: 'R',
          email: 'kumar@ems.local'
        }
      ],
      projects: [],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });

    expect(decision.kind).toBe('CONFIRM_PLAN');
    expect(decision.steps.map((s) => s.toolName)).toEqual([
      'create_project',
      'assign_project_member',
      'assign_project_member',
      'create_multiple_tasks',
      'update_project'
    ]);
    expect(decision.steps[0]?.args.name).toBe('Employee Portal');
    expect(decision.steps[1]?.args.projectId).toBe('$step.0.id');
    expect(decision.steps[1]?.args.employeeId).toBe(swathiId);
    expect(decision.steps[2]?.args.employeeId).toBe(kumarId);
    expect((decision.steps[3]?.args.tasks as unknown[]).length).toBe(5);
    expect(decision.steps[4]?.args.status).toBe(ProjectStatus.ACTIVE);
  });

  it('handles missing information and continues seamlessly in the next turn', async () => {
    const firstTurn = await planUserRequest({
      actor: adminActor,
      message: 'Create a new project',
      history: [],
      employees: [],
      projects: [],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });
    expect(firstTurn.kind).toBe('CLARIFY');
    expect(firstTurn.missingFields).toContain('projectName');

    const secondTurn = await planUserRequest({
      actor: adminActor,
      message: 'Employee Portal',
      history: [
        { role: 'USER', content: 'Create a new project' },
        {
          role: 'ASSISTANT',
          content: firstTurn.reply,
          missingFields: firstTurn.missingFields
        }
      ],
      employees: [],
      projects: [],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });
    expect(secondTurn.kind).toBe('CONFIRM_PLAN');
    expect(secondTurn.steps[0]?.toolName).toBe('create_project');
    expect(secondTurn.steps[0]?.args.name).toBe('Employee Portal');
  });

  it('resolves "existing employees" and continues pending project workflow when employee names did not match', async () => {
    const priyaId = '77777777-7777-4777-8777-777777777777';
    const arunId = '88888888-8888-4888-8888-888888888888';
    const liveEmployees = [
      {
        id: priyaId,
        employeeCode: 'EMP-0010',
        firstName: 'Priya',
        lastName: 'Nair',
        email: 'priya@ems.local'
      },
      {
        id: arunId,
        employeeCode: 'EMP-0011',
        firstName: 'Arun',
        lastName: 'Kumar',
        email: 'arun@ems.local'
      }
    ];

    const turn1 = await planUserRequest({
      actor: adminActor,
      message:
        'Create a new project called Employee Portal, assign Swathi and Ravi, create five tasks, and set the project status to active.',
      history: [],
      employees: liveEmployees,
      projects: [],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });

    expect(turn1.kind).toBe('CLARIFY');
    expect(turn1.pendingIntent?.intent).toBe('CREATE_PROJECT_WORKFLOW');
    expect(turn1.tables?.[0]?.rows.length).toBe(2);

    const turn2 = await planUserRequest({
      actor: adminActor,
      message: 'these existing employees',
      history: [
        { role: 'USER', content: 'Create a new project called Employee Portal...' },
        {
          role: 'ASSISTANT',
          content: turn1.reply,
          missingFields: turn1.missingFields,
          pendingIntent: turn1.pendingIntent
        }
      ],
      employees: liveEmployees,
      projects: [],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });

    expect(turn2.kind).toBe('CONFIRM_PLAN');
    expect(turn2.steps[0]?.toolName).toBe('create_project');
    expect(turn2.steps[1]?.args.employeeId).toBe(priyaId);
    expect(turn2.steps[2]?.args.employeeId).toBe(arunId);
    expect((turn2.steps[3]?.args.tasks as unknown[]).length).toBe(5);
    expect(turn2.steps[4]?.args.status).toBe(ProjectStatus.ACTIVE);
  });

  it('validates employee project membership before planning task creation', async () => {
    const unassigned = await planUserRequest({
      actor: employeeActor,
      message: 'Create a task called Update UI in project Secret Alpha',
      history: [],
      employees: [],
      projects: [
        {
          id: '99999999-9999-4999-8999-999999999999',
          code: 'PRJ-01',
          name: 'Assigned Portal',
          status: ProjectStatus.ACTIVE
        }
      ],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });

    expect(unassigned.kind).toBe('FORBIDDEN');
    expect(unassigned.reply).toContain('not in your assigned projects');
  });

  it('analyzes general, greeting, pending-approval, and entity-name prompts with live read plans', async () => {
    const priyaId = '77777777-7777-4777-8777-777777777777';
    const projId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

    const adminGreeting = await planUserRequest({
      actor: adminActor,
      message: 'hi give me a quick update',
      history: [],
      employees: [],
      projects: [],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });
    expect(adminGreeting.kind).toBe('READ');
    expect(adminGreeting.steps[0]?.toolName).toBe('generate_admin_report');

    const pendingAll = await planUserRequest({
      actor: adminActor,
      message: 'Show pending leave and permission requests',
      history: [],
      employees: [],
      projects: [],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });
    expect(pendingAll.kind).toBe('READ');
    expect(pendingAll.steps.map((s) => s.toolName)).toEqual([
      'list_leave_requests',
      'list_permission_requests',
      'list_late_punch_requests'
    ]);

    const directEmp = await planUserRequest({
      actor: adminActor,
      message: 'Priya',
      history: [],
      employees: [
        {
          id: priyaId,
          employeeCode: 'EMP-0010',
          firstName: 'Priya',
          lastName: 'Nair',
          email: 'priya@ems.local'
        }
      ],
      projects: [],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });
    expect(directEmp.kind).toBe('READ');
    expect(directEmp.steps.map((s) => s.toolName)).toEqual([
      'get_employee_details',
      'generate_admin_report'
    ]);

    const empGeneral = await planUserRequest({
      actor: employeeActor,
      message: 'what should I focus on today?',
      history: [],
      employees: [],
      projects: [{ id: projId, code: 'PRJ-01', name: 'Assigned Portal', status: ProjectStatus.ACTIVE }],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });
    expect(empGeneral.kind).toBe('READ');
    expect(empGeneral.steps.map((s) => s.toolName)).toEqual([
      'get_my_attendance',
      'list_my_tasks'
    ]);
  });

  it('parses key:value add-project prompt with status:inprogress and assigned employees', async () => {
    const aaravId = '77777777-7777-4777-8777-777777777771';
    const swathiId = '88888888-8888-4888-8888-888888888881';

    const decision = await planUserRequest({
      actor: adminActor,
      message: 'in that add project project name:K3 status:inprogress assigned to employee aarav,swathi',
      history: [],
      employees: [
        {
          id: aaravId,
          employeeCode: 'EMP-0001',
          firstName: 'Aarav',
          lastName: 'M',
          email: 'aarav@ems.local'
        },
        {
          id: swathiId,
          employeeCode: 'EMP-0002',
          firstName: 'Swathi',
          lastName: 'K',
          email: 'swathi@ems.local'
        }
      ],
      projects: [{ id: 'p-1', code: 'PRJ-001', name: 'KTG HR', status: ProjectStatus.ACTIVE }],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: null
    });

    expect(decision.kind).toBe('CONFIRM_PLAN');
    expect(decision.steps.map((s) => s.toolName)).toEqual([
      'create_project',
      'assign_project_member',
      'assign_project_member',
      'update_project'
    ]);
    expect(decision.steps[0]?.args.name).toBe('K3');
    expect(decision.steps[1]?.args.employeeId).toBe(aaravId);
    expect(decision.steps[2]?.args.employeeId).toBe(swathiId);
    expect(decision.steps[3]?.args.status).toBe(ProjectStatus.ACTIVE);
  });

  it('enforces 10:00 AM attendance cutoff and blocks AI bypass for employees', async () => {
    const decision = await planUserRequest({
      actor: employeeActor,
      message: 'Punch in now',
      history: [],
      employees: [],
      projects: [],
      leaveTypes: [],
      todayDate: '2026-12-03',
      cutoffInfo: {
        cutoffTime: '10:00',
        timezone: 'Asia/Kolkata',
        isAfterCutoff: true,
        hasPunchedInToday: false,
        hasPunchedOutToday: false,
        hasApprovedLateRequest: false
      }
    });

    expect(decision.kind).toBe('CLARIFY');
    expect(decision.steps).toHaveLength(0);
    expect(decision.reply).toContain('10:00');
    expect(decision.missingFields).toContain('latePunchReason');

    // Direct tool invocation also strictly enforces attendanceService cutoff rules
    vi.spyOn(attendanceRepository, 'getOrgConfig').mockResolvedValue({
      timezone: 'Asia/Kolkata',
      punchInCutoffTime: '10:00',
      lateGraceMinutes: 0
    });
    vi.spyOn(attendanceRepository, 'runSerializable').mockImplementation(async (fn) => {
      const tx = {
        attendance: { findUnique: vi.fn().mockResolvedValue(null) },
        attendancePermission: { findFirst: vi.fn().mockResolvedValue(null) }
      };
      return fn(tx as never);
    });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T05:30:00.000Z')); // 11:00 IST
    try {
      await expect(
        aiTools.executeAiTool(employeeActor, 'punch_in_self', {}, {})
      ).rejects.toMatchObject({ statusCode: 403, code: 'LATE_PUNCH_BLOCKED' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('handles partial execution failures safely and retries only failed steps without duplicating succeeded steps', async () => {
    const createExecMock = vi
      .spyOn(prisma.aiToolExecution, 'create')
      .mockResolvedValue({} as never);
    const execSpy = vi.spyOn(aiTools, 'executeAiTool');

    // Initial run: step 0 succeeds, step 1 fails, step 2 depends on step 1 -> skipped
    execSpy
      .mockResolvedValueOnce({
        summary: 'Created project "Employee Portal"',
        data: { id: 'proj-1', code: 'PRJ-0010', name: 'Employee Portal' },
        refOutputs: { id: 'proj-1' }
      })
      .mockRejectedValueOnce(new Error('Member assignment service timeout'));

    const steps = [
      {
        stepIndex: 0,
        toolName: 'create_project',
        title: 'Create project',
        description: 'Create project',
        args: { name: 'Employee Portal' }
      },
      {
        stepIndex: 1,
        toolName: 'assign_project_member',
        title: 'Assign Swathi',
        description: 'Assign Swathi',
        args: { projectId: '$step.0.id', employeeId: employeeActor.employeeId },
        dependsOn: [0]
      },
      {
        stepIndex: 2,
        toolName: 'update_project',
        title: 'Activate project',
        description: 'Activate project',
        args: { projectId: '$step.0.id', status: 'ACTIVE' },
        dependsOn: [1]
      }
    ];

    const firstRun = await executePlanSteps({
      actor: adminActor,
      conversationId: 'conv-1',
      confirmationId: 'conf-1',
      steps,
      meta: {}
    });

    expect(firstRun.summary.overallStatus).toBe(AiConfirmationStatus.PARTIAL_SUCCESS);
    expect(firstRun.summary.succeededCount).toBe(1);
    expect(firstRun.summary.failedCount).toBe(1);
    expect(firstRun.summary.skippedCount).toBe(1);
    expect(firstRun.summary.canRetryFailed).toBe(true);
    expect(firstRun.summary.steps[2]?.status).toBe('SKIPPED');
    expect(createExecMock).toHaveBeenCalledTimes(3);

    // Retry failed only: step 0 must NOT be executed again!
    execSpy.mockReset();
    execSpy
      .mockResolvedValueOnce({
        summary: 'Assigned Swathi',
        data: { id: 'mem-1' }
      })
      .mockResolvedValueOnce({
        summary: 'Updated project status to ACTIVE',
        data: { id: 'proj-1', status: 'ACTIVE' }
      });

    const priorOutcomes = new Map([
      [
        0,
        {
          outcome: firstRun.summary.steps[0]!,
          refs: { id: 'proj-1' }
        }
      ]
    ]);

    const retryRun = await executePlanSteps({
      actor: adminActor,
      conversationId: 'conv-1',
      confirmationId: 'conf-1',
      steps,
      meta: {},
      priorOutcomes
    });

    expect(execSpy).toHaveBeenCalledTimes(2);
    expect(retryRun.summary.overallStatus).toBe(AiConfirmationStatus.EXECUTED);
    expect(retryRun.summary.succeededCount).toBe(3);
    expect(retryRun.summary.failedCount).toBe(0);
  });

  it('supports leave and permission approval tools and accurate report generation', async () => {
    vi.spyOn(leavesService, 'approveRequest').mockResolvedValue({
      id: 'leave-1',
      totalDays: 2,
      leaveType: { name: 'Casual Leave' },
      employee: { firstName: 'Swathi', lastName: 'K' }
    } as never);
    vi.spyOn(permissionsService, 'review').mockResolvedValue({
      id: 'perm-1',
      requestDate: new Date('2026-12-03T00:00:00Z'),
      startTime: '14:00',
      endTime: '15:00',
      employee: { firstName: 'Swathi', lastName: 'K' }
    } as never);
    vi.spyOn(reportsService, 'getAdminDashboard').mockResolvedValue({
      employees: { total: 10, active: 9, inactive: 1 },
      projects: { total: 4, byStatus: [] },
      tasks: { total: 20, overdue: 2, byStatus: [] },
      todayAttendance: {
        date: '2026-12-03',
        timezone: 'Asia/Kolkata',
        punchedIn: 7,
        present: 6,
        latePresent: 1,
        openSessions: 2,
        notPunchedIn: 2,
        pendingLateRequests: 1
      },
      pendingApprovals: { leaves: 2, permissions: 1, latePunchIns: 1 }
    } as never);

    const leaveRes = await aiTools.executeAiTool(
      adminActor,
      'approve_leave_request',
      { requestId: 'leave-1', adminRemarks: 'Approved' },
      {}
    );
    expect(leaveRes.summary).toContain('Approved Swathi K');

    const permRes = await aiTools.executeAiTool(
      adminActor,
      'approve_permission_request',
      { requestId: 'perm-1', adminRemarks: 'Approved' },
      {}
    );
    expect(permRes.summary).toContain('Approved permission request for Swathi K');

    const reportRes = await aiTools.executeAiTool(
      adminActor,
      'generate_admin_report',
      { reportType: 'overview' },
      {}
    );
    expect(reportRes.summary).toContain('9/10 active employees');
    expect(reportRes.summaryCards?.[0]?.metrics[0]?.value).toBe('9/10');
  });

  it('protects /api/v1/ai endpoints, checks CSRF, prevents duplicate execution, and enforces ownership', async () => {
    const app = createApp();

    // Unauthenticated rejected
    const unauth = await request(app).get('/api/v1/ai/conversations');
    expect(unauth.status).toBe(401);

    // Authenticated Admin + CSRF
    const adminToken = signAccessToken({ sub: adminActor.id, role: Role.ADMIN });
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: adminActor.id,
      email: adminActor.email,
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: false,
      employee: null
    } as never);

    // Prevent duplicate execution on already EXECUTED confirmation
    const confId = '55555555-5555-4555-8555-555555555555';
    vi.spyOn(prisma.aiConfirmation, 'findUnique').mockResolvedValueOnce({
      id: confId,
      conversationId: '66666666-6666-4666-8666-666666666666',
      userId: adminActor.id,
      status: AiConfirmationStatus.EXECUTED,
      expiresAt: new Date(Date.now() + 60000),
      planJson: [],
      conversation: {
        id: '66666666-6666-4666-8666-666666666666',
        userId: adminActor.id,
        portalRole: Role.ADMIN,
        deletedAt: null
      }
    } as never);

    const dupRes = await request(app)
      .post('/api/v1/ai/confirm-action')
      .set('Cookie', [`ems_session=${adminToken}`, 'ems_csrf=csrf-tok-123'])
      .set('X-CSRF-Token', 'csrf-tok-123')
      .send({ confirmationId: confId });

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('CONFIRMATION_ALREADY_EXECUTED');

    // Ownership check on cancel-action
    vi.spyOn(prisma.aiConfirmation, 'findUnique').mockResolvedValueOnce({
      id: confId,
      conversationId: '66666666-6666-4666-8666-666666666666',
      userId: employeeActor.id, // belongs to someone else!
      status: AiConfirmationStatus.PENDING,
      expiresAt: new Date(Date.now() + 60000),
      planJson: [],
      conversation: {
        id: '66666666-6666-4666-8666-666666666666',
        userId: employeeActor.id,
        portalRole: Role.EMPLOYEE,
        deletedAt: null
      }
    } as never);

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: adminActor.id,
      email: adminActor.email,
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: false,
      employee: null
    } as never);

    const foreignCancel = await request(app)
      .post('/api/v1/ai/cancel-action')
      .set('Cookie', [`ems_session=${adminToken}`, 'ems_csrf=csrf-tok-123'])
      .set('X-CSRF-Token', 'csrf-tok-123')
      .send({ confirmationId: confId });

    expect(foreignCancel.status).toBe(403);

    // Valid cancel action
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: adminActor.id,
      email: adminActor.email,
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: false,
      employee: null
    } as never);
    vi.spyOn(prisma.aiConfirmation, 'findUnique').mockResolvedValueOnce({
      id: confId,
      conversationId: '66666666-6666-4666-8666-666666666666',
      userId: adminActor.id,
      summary: 'Create project X',
      status: AiConfirmationStatus.PENDING,
      expiresAt: new Date(Date.now() + 60000),
      planJson: [],
      conversation: {
        id: '66666666-6666-4666-8666-666666666666',
        userId: adminActor.id,
        portalRole: Role.ADMIN,
        deletedAt: null
      }
    } as never);
    vi.spyOn(prisma.aiConfirmation, 'update').mockResolvedValueOnce({
      id: confId,
      summary: 'Create project X',
      status: AiConfirmationStatus.CANCELLED,
      expiresAt: new Date(Date.now() + 60000),
      planJson: []
    } as never);
    vi.spyOn(prisma.aiMessage, 'create').mockResolvedValueOnce({
      id: 'msg-1',
      conversationId: '66666666-6666-4666-8666-666666666666',
      role: AiMessageRole.ASSISTANT,
      content: 'Cancelled planned workflow',
      status: AiMessageStatus.COMPLETED,
      metadata: null,
      createdAt: new Date()
    } as never);
    vi.spyOn(prisma.aiConversation, 'update').mockResolvedValueOnce({} as never);

    const cancelOk = await request(app)
      .post('/api/v1/ai/cancel-action')
      .set('Cookie', [`ems_session=${adminToken}`, 'ems_csrf=csrf-tok-123'])
      .set('X-CSRF-Token', 'csrf-tok-123')
      .send({ confirmationId: confId });

    expect(cancelOk.status).toBe(200);
    expect(cancelOk.body.data.confirmation.status).toBe('CANCELLED');
  });

  it('asks the user clearly and provides example suggestedPrompts when details are missing', async () => {
    const employees = [
      {
        id: '77777777-7777-4777-8777-777777777771',
        employeeCode: 'EMP-0001',
        firstName: 'Aarav',
        lastName: 'M',
        email: 'aarav@ems.local'
      }
    ];
    const projects = [{ id: 'p-1', code: 'PRJ-001', name: 'KTG HR', status: ProjectStatus.ACTIVE }];
    const leaveTypes = [
      { code: 'CL', name: 'Casual Leave' },
      { code: 'SL', name: 'Sick Leave' }
    ];

    const incompleteAdminPrompts = [
      'add project',
      'create employee',
      'update project',
      'update employee',
      'create task',
      'update task',
      'assign project',
      'create followup',
      'approve request'
    ];

    for (const msg of incompleteAdminPrompts) {
      const res = await planUserRequest({
        actor: adminActor,
        message: msg,
        history: [],
        employees,
        projects,
        leaveTypes,
        todayDate: '2026-12-03',
        cutoffInfo: null
      });
      expect(res.kind).toBe('CLARIFY');
      expect(res.reply.length).toBeGreaterThan(15);
      expect(res.suggestedPrompts && res.suggestedPrompts.length).toBeGreaterThan(0);
    }

    const incompleteEmployeePrompts = ['apply leave', 'apply permission', 'submit late punch request'];
    for (const msg of incompleteEmployeePrompts) {
      const res = await planUserRequest({
        actor: employeeActor,
        message: msg,
        history: [],
        employees,
        projects,
        leaveTypes,
        todayDate: '2026-12-03',
        cutoffInfo: null
      });
      expect(res.kind).toBe('CLARIFY');
      expect(res.reply.length).toBeGreaterThan(15);
      expect(res.suggestedPrompts && res.suggestedPrompts.length).toBeGreaterThan(0);
    }
  });
});

// Keep reference used in type check
void aiConfirmationService;
