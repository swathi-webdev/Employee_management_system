import {
  AiMessageRole,
  AiMessageStatus,
  LatePermissionStatus,
  Prisma,
  Role
} from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AuthContextUser } from '../../types/express.js';
import { AppError } from '../../utils/appError.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { getOrgLocalParts, isAfterCutoff } from '../../utils/timezone.js';
import { attendanceRepository } from '../attendance/attendance.repository.js';
import { aiConfirmationService } from './ai.confirmation.service.js';
import { executePlanSteps } from './ai.executor.js';
import { assertToolAuthorized } from './ai.permissions.js';
import { PlannerContext, planUserRequest } from './ai.planner.js';
import { ToolRuntimeMeta } from './ai.tools.js';
import {
  AiChatResponseDTO,
  AiConfirmationPayload,
  AiConversationDetailDTO,
  AiConversationSummaryDTO,
  AiMessageDTO,
  AiMessageMetadata,
  AiWorkspaceContextDTO
} from './ai.types.js';
import { AiChatInput, AiListConversationsQuery } from './ai.validation.js';

function toMessageDto(msg: {
  id: string;
  conversationId: string;
  role: AiMessageRole;
  content: string;
  status: AiMessageStatus;
  metadata: Prisma.JsonValue | null;
  createdAt: Date;
}): AiMessageDTO {
  return {
    id: msg.id,
    conversationId: msg.conversationId,
    role: msg.role,
    content: msg.content,
    status: msg.status,
    metadata: (msg.metadata as AiMessageMetadata | null) ?? null,
    createdAt: msg.createdAt.toISOString()
  };
}

function buildConversationTitle(message: string): string {
  const cleaned = message.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 64) return cleaned;
  return `${cleaned.slice(0, 61)}...`;
}

async function loadPlannerContext(
  actor: AuthContextUser,
  conversationId: string,
  message: string
): Promise<PlannerContext> {
  const config = await attendanceRepository.getOrgConfig();
  const now = new Date();
  const { afterCutoff, localParts } = isAfterCutoff(
    now,
    config.timezone,
    config.punchInCutoffTime,
    config.lateGraceMinutes
  );

  const [historyRows, projects, leaveTypes, employees, employeeAttendance] = await Promise.all([
    prisma.aiMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
      take: 14
    }),
    prisma.project.findMany({
      where: {
        deletedAt: null,
        ...(actor.role === Role.EMPLOYEE
          ? { members: { some: { employeeId: actor.employeeId ?? '__NONE__' } } }
          : {})
      },
      select: { id: true, code: true, name: true, status: true },
      orderBy: { updatedAt: 'desc' },
      take: 60
    }),
    prisma.leaveType.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true }
    }),
    actor.role === Role.ADMIN
      ? prisma.employee.findMany({
          where: { deletedAt: null, status: 'ACTIVE' },
          select: {
            id: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
            user: { select: { email: true } }
          },
          take: 100
        })
      : Promise.resolve([]),
    actor.role === Role.EMPLOYEE && actor.employeeId
      ? Promise.all([
          attendanceRepository.findByEmployeeAndDate(actor.employeeId, localParts.dateOnlyUtc),
          prisma.attendancePermission.findFirst({
            where: {
              employeeId: actor.employeeId,
              targetDate: localParts.dateOnlyUtc,
              status: LatePermissionStatus.APPROVED,
              consumed: false
            }
          })
        ])
      : Promise.resolve(null)
  ]);

  return {
    actor,
    message,
    history: historyRows.map((h) => {
      const meta = (h.metadata as AiMessageMetadata | null) ?? null;
      return {
        role: h.role,
        content: h.content,
        missingFields: meta?.missingFields,
        pendingIntent: meta?.pendingIntent
      };
    }),
    employees: employees.map((e) => ({
      id: e.id,
      employeeCode: e.employeeCode,
      firstName: e.firstName,
      lastName: e.lastName,
      email: e.user.email
    })),
    projects,
    leaveTypes,
    todayDate: localParts.dateString,
    cutoffInfo: employeeAttendance
      ? {
          cutoffTime: config.punchInCutoffTime,
          timezone: config.timezone,
          isAfterCutoff: afterCutoff,
          hasPunchedInToday: Boolean(employeeAttendance[0]),
          hasPunchedOutToday: Boolean(employeeAttendance[0]?.punchOutAt),
          hasApprovedLateRequest: Boolean(employeeAttendance[1])
        }
      : null
  };
}

export const aiService = {
  async getWorkspaceContext(actor: AuthContextUser): Promise<AiWorkspaceContextDTO> {
    const config = await attendanceRepository.getOrgConfig();
    const localParts = getOrgLocalParts(new Date(), config.timezone);

    if (actor.role === Role.ADMIN) {
      const [activeEmployees, projectsCount, pendingLeaves, pendingPermissions, pendingLate] =
        await Promise.all([
          prisma.employee.findMany({
            where: { deletedAt: null, status: 'ACTIVE' },
            select: { firstName: true, lastName: true, employeeCode: true },
            orderBy: { createdAt: 'asc' },
            take: 5
          }),
          prisma.project.count({ where: { deletedAt: null } }),
          prisma.leaveRequest.count({ where: { status: 'PENDING' } }),
          prisma.permissionRequest.count({ where: { status: 'PENDING' } }),
          prisma.attendancePermission.count({ where: { status: 'PENDING' } })
        ]);

      const activeEmployeesCount = await prisma.employee.count({
        where: { deletedAt: null, status: 'ACTIVE' }
      });

      const pendingApprovalsCount = pendingLeaves + pendingPermissions + pendingLate;
      const sampleNames = activeEmployees
        .slice(0, 2)
        .map((e) => e.firstName)
        .filter(Boolean);

      const multiProjectPrompt =
        sampleNames.length >= 2
          ? `Create a new project called Customer Portal, assign ${sampleNames[0]} and ${sampleNames[1]}, create five tasks, and set the project status to active.`
          : sampleNames.length === 1
            ? `Create a new project called Customer Portal, assign ${sampleNames[0]}, create five tasks, and set the project status to active.`
            : 'Create a new project called Customer Portal, create five tasks, and set the project status to active.';

      const suggestedPrompts = [
        "Show today's attendance overview",
        pendingApprovalsCount > 0
          ? `Show pending leave and permission requests (${pendingApprovalsCount} pending)`
          : 'Show pending leave requests',
        multiProjectPrompt,
        'Show overdue tasks'
      ];

      return {
        role: actor.role,
        todayDate: localParts.dateString,
        welcomeMessage: `Live workspace ready: ${activeEmployeesCount} active employee(s), ${projectsCount} project(s), and ${pendingApprovalsCount} pending approval(s).`,
        suggestedPrompts,
        stats: {
          activeEmployeesCount,
          projectsCount,
          pendingApprovalsCount
        }
      };
    }

    const assignedProjects = actor.employeeId
      ? await prisma.project.findMany({
          where: {
            deletedAt: null,
            members: { some: { employeeId: actor.employeeId } }
          },
          select: { name: true },
          take: 3
        })
      : [];

    const firstProjName = assignedProjects[0]?.name;
    const suggestedPrompts = [
      'Show my assigned projects',
      'Show my overdue tasks',
      firstProjName
        ? `Create 2 tasks in ${firstProjName}: API Integration, Unit Testing`
        : 'Show my attendance status',
      'Generate my monthly performance report'
    ];

    return {
      role: actor.role,
      todayDate: localParts.dateString,
      welcomeMessage: `Live workspace ready: ${assignedProjects.length} assigned project(s). Cutoff time is ${config.punchInCutoffTime} ${config.timezone}.`,
      suggestedPrompts,
      stats: {
        projectsCount: assignedProjects.length,
        assignedProjectsCount: assignedProjects.length
      }
    };
  },

  async listConversations(actor: AuthContextUser, query: AiListConversationsQuery) {
    const { page, limit, skip } = parsePagination(query as Record<string, unknown>);
    const where: Prisma.AiConversationWhereInput = {
      userId: actor.id,
      portalRole: actor.role,
      deletedAt: null
    };

    const [items, total] = await Promise.all([
      prisma.aiConversation.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip,
        take: limit,
        include: {
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { content: true }
          }
        }
      }),
      prisma.aiConversation.count({ where })
    ]);

    const summaries: AiConversationSummaryDTO[] = items.map((c) => ({
      id: c.id,
      title: c.title,
      portalRole: c.portalRole,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      lastMessagePreview: c.messages[0]?.content?.slice(0, 100)
    }));

    return {
      items: summaries,
      meta: buildPaginationMeta(total, page, limit)
    };
  },

  async getConversation(actor: AuthContextUser, id: string): Promise<AiConversationDetailDTO> {
    const conv = await prisma.aiConversation.findFirst({
      where: {
        id,
        userId: actor.id,
        portalRole: actor.role,
        deletedAt: null
      },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        confirmations: true
      }
    });

    if (!conv) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
    }

    const confirmationById = new Map(conv.confirmations.map((c) => [c.id, c]));

    const messages: AiMessageDTO[] = conv.messages.map((m) => {
      const dto = toMessageDto(m);
      if (dto.metadata?.confirmation?.id) {
        const liveConf = confirmationById.get(dto.metadata.confirmation.id);
        if (liveConf) {
          dto.metadata = {
            ...dto.metadata,
            confirmation: {
              ...dto.metadata.confirmation,
              status: liveConf.status,
              executionSummary:
                (liveConf.executionSummary as AiConfirmationPayload['executionSummary']) ?? null
            }
          };
        }
      }
      return dto;
    });

    return {
      id: conv.id,
      title: conv.title,
      portalRole: conv.portalRole,
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
      messages
    };
  },

  async deleteConversation(actor: AuthContextUser, id: string): Promise<void> {
    const conv = await prisma.aiConversation.findFirst({
      where: {
        id,
        userId: actor.id,
        portalRole: actor.role,
        deletedAt: null
      }
    });
    if (!conv) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
    }
    await prisma.aiConversation.update({
      where: { id: conv.id },
      data: { deletedAt: new Date() }
    });
  },

  async chat(
    actor: AuthContextUser,
    input: AiChatInput,
    meta: ToolRuntimeMeta,
    onProgress?: (stage: string) => void
  ): Promise<AiChatResponseDTO> {
    let conversation = input.conversationId
      ? await prisma.aiConversation.findFirst({
          where: {
            id: input.conversationId,
            userId: actor.id,
            portalRole: actor.role,
            deletedAt: null
          }
        })
      : null;

    if (input.conversationId && !conversation) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
    }

    if (!conversation) {
      conversation = await prisma.aiConversation.create({
        data: {
          userId: actor.id,
          portalRole: actor.role,
          title: buildConversationTitle(input.message)
        }
      });
    }

    const userMsg = await prisma.aiMessage.create({
      data: {
        conversationId: conversation.id,
        role: AiMessageRole.USER,
        content: input.message,
        status: AiMessageStatus.COMPLETED
      }
    });

    onProgress?.('Checking live workspace & authorization...');
    const ctx = await loadPlannerContext(actor, conversation.id, input.message);
    onProgress?.('Analyzing request...');
    const decision = await planUserRequest(ctx);

    let assistantContent = decision.reply;
    const metadata: AiMessageMetadata = {
      provider: decision.provider,
      ...(decision.suggestedPrompts ? { suggestedPrompts: decision.suggestedPrompts } : {}),
      ...(decision.missingFields ? { missingFields: decision.missingFields } : {}),
      ...(decision.pendingIntent ? { pendingIntent: decision.pendingIntent } : {}),
      ...(decision.tables && decision.tables.length > 0 ? { tables: decision.tables } : {})
    };
    let confirmation: AiConfirmationPayload | undefined;

    if (decision.kind === 'READ' && decision.steps.length > 0) {
      onProgress?.('Fetching live database records...');
      for (const step of decision.steps) {
        assertToolAuthorized(actor, step.toolName);
      }
      const { summary, summaryCards, tables } = await executePlanSteps({
        actor,
        conversationId: conversation.id,
        steps: decision.steps,
        meta
      });

      const stepSummaries = summary.steps
        .map((s) => (s.status === 'SUCCESS' ? s.summary : `Error (${s.title}): ${s.error}`))
        .filter(Boolean);
      if (stepSummaries.length > 0) {
        assistantContent = stepSummaries.join('\n');
      }
      if (summaryCards.length > 0) metadata.summaryCards = summaryCards;
      if (tables.length > 0) metadata.tables = tables;
    } else if (decision.kind === 'CONFIRM_PLAN' && decision.steps.length > 0) {
      for (const step of decision.steps) {
        assertToolAuthorized(actor, step.toolName);
      }

      const assistantMsg = await prisma.aiMessage.create({
        data: {
          conversationId: conversation.id,
          role: AiMessageRole.ASSISTANT,
          content: assistantContent,
          status: AiMessageStatus.COMPLETED,
          metadata: metadata as unknown as Prisma.InputJsonValue
        }
      });

      confirmation = await aiConfirmationService.createConfirmation({
        conversationId: conversation.id,
        userId: actor.id,
        messageId: assistantMsg.id,
        summary: buildConversationTitle(input.message),
        steps: decision.steps
      });

      metadata.confirmation = confirmation;
      const updatedAssistant = await prisma.aiMessage.update({
        where: { id: assistantMsg.id },
        data: { metadata: metadata as unknown as Prisma.InputJsonValue }
      });

      const updatedConv = await prisma.aiConversation.update({
        where: { id: conversation.id },
        data: { updatedAt: new Date() }
      });

      return {
        conversation: {
          id: updatedConv.id,
          title: updatedConv.title,
          portalRole: updatedConv.portalRole,
          createdAt: updatedConv.createdAt.toISOString(),
          updatedAt: updatedConv.updatedAt.toISOString(),
          lastMessagePreview: updatedAssistant.content.slice(0, 100)
        },
        userMessage: toMessageDto(userMsg),
        assistantMessage: toMessageDto(updatedAssistant),
        confirmation
      };
    }

    const assistantMsg = await prisma.aiMessage.create({
      data: {
        conversationId: conversation.id,
        role: AiMessageRole.ASSISTANT,
        content: assistantContent,
        status: AiMessageStatus.COMPLETED,
        metadata: metadata as unknown as Prisma.InputJsonValue
      }
    });

    const updatedConv = await prisma.aiConversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() }
    });

    return {
      conversation: {
        id: updatedConv.id,
        title: updatedConv.title,
        portalRole: updatedConv.portalRole,
        createdAt: updatedConv.createdAt.toISOString(),
        updatedAt: updatedConv.updatedAt.toISOString(),
        lastMessagePreview: assistantMsg.content.slice(0, 100)
      },
      userMessage: toMessageDto(userMsg),
      assistantMessage: toMessageDto(assistantMsg)
    };
  }
};
