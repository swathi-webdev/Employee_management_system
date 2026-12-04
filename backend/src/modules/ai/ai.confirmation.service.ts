import {
  AiConfirmationStatus,
  AiMessageRole,
  AiMessageStatus,
  Prisma
} from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AuthContextUser } from '../../types/express.js';
import { AppError } from '../../utils/appError.js';
import { executePlanSteps } from './ai.executor.js';
import { ToolRuntimeMeta } from './ai.tools.js';
import {
  AiConfirmationPayload,
  AiExecutionSummary,
  AiMessageDTO,
  AiMessageMetadata,
  AiPlannedStep,
  AiStepExecutionOutcome
} from './ai.types.js';

const CONFIRMATION_TTL_MS = 30 * 60 * 1000;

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

export const aiConfirmationService = {
  async createConfirmation(params: {
    conversationId: string;
    userId: string;
    messageId?: string;
    summary: string;
    steps: AiPlannedStep[];
  }): Promise<AiConfirmationPayload> {
    const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);
    const created = await prisma.aiConfirmation.create({
      data: {
        conversationId: params.conversationId,
        userId: params.userId,
        messageId: params.messageId ?? null,
        summary: params.summary,
        planJson: params.steps as unknown as Prisma.InputJsonValue,
        status: AiConfirmationStatus.PENDING,
        expiresAt
      }
    });

    return {
      id: created.id,
      status: created.status,
      summary: created.summary,
      expiresAt: created.expiresAt.toISOString(),
      steps: params.steps,
      executionSummary: null
    };
  },

  async confirmAction(
    actor: AuthContextUser,
    confirmationId: string,
    retryFailedOnly: boolean,
    meta: ToolRuntimeMeta
  ): Promise<{
    confirmation: AiConfirmationPayload;
    executionSummary: AiExecutionSummary;
    assistantMessage: AiMessageDTO;
  }> {
    const record = await prisma.aiConfirmation.findUnique({
      where: { id: confirmationId },
      include: {
        conversation: {
          select: { id: true, userId: true, portalRole: true, deletedAt: true }
        }
      }
    });

    if (!record || record.conversation.deletedAt) {
      throw new AppError(404, 'CONFIRMATION_NOT_FOUND', 'Action confirmation record not found');
    }

    if (record.userId !== actor.id || record.conversation.portalRole !== actor.role) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot confirm another user or portal action');
    }

    if (record.status === AiConfirmationStatus.EXECUTED) {
      throw new AppError(
        409,
        'CONFIRMATION_ALREADY_EXECUTED',
        'This action plan has already been executed. Duplicate execution prevented.'
      );
    }

    if (record.status === AiConfirmationStatus.CANCELLED) {
      throw new AppError(
        409,
        'CONFIRMATION_CANCELLED',
        'This action plan was cancelled and cannot be executed.'
      );
    }

    if (record.status === AiConfirmationStatus.EXPIRED || record.expiresAt < new Date()) {
      await prisma.aiConfirmation.update({
        where: { id: record.id },
        data: { status: AiConfirmationStatus.EXPIRED }
      });
      throw new AppError(
        410,
        'CONFIRMATION_EXPIRED',
        'This confirmation has expired. Please re-send your request.'
      );
    }

    if (
      (record.status === AiConfirmationStatus.PARTIAL_SUCCESS ||
        record.status === AiConfirmationStatus.FAILED) &&
      !retryFailedOnly
    ) {
      throw new AppError(
        409,
        'CONFIRMATION_REQUIRES_RETRY_FLAG',
        'This action plan already ran with partial or failed results. Use retryFailedOnly to retry remaining steps safely.'
      );
    }

    const steps = (record.planJson as unknown as AiPlannedStep[]) ?? [];
    const priorOutcomes = new Map<
      number,
      { outcome: AiStepExecutionOutcome; refs: Record<string, unknown> }
    >();

    if (
      retryFailedOnly &&
      (record.status === AiConfirmationStatus.PARTIAL_SUCCESS ||
        record.status === AiConfirmationStatus.FAILED)
    ) {
      const priorSummary = record.executionSummary as AiExecutionSummary | null;
      const priorExecutions = await prisma.aiToolExecution.findMany({
        where: { confirmationId: record.id, status: 'SUCCESS' },
        orderBy: { executedAt: 'desc' }
      });
      const refsByStep = new Map<number, Record<string, unknown>>();
      for (const exec of priorExecutions) {
        if (!refsByStep.has(exec.stepIndex)) {
          const rJson = (exec.resultJson as { refs?: Record<string, unknown> } | null) ?? {};
          refsByStep.set(exec.stepIndex, rJson.refs ?? {});
        }
      }
      for (const stepOutcome of priorSummary?.steps ?? []) {
        if (stepOutcome.status === 'SUCCESS') {
          priorOutcomes.set(stepOutcome.stepIndex, {
            outcome: stepOutcome,
            refs: refsByStep.get(stepOutcome.stepIndex) ?? {}
          });
        }
      }
    }

    const { summary, summaryCards, tables } = await executePlanSteps({
      actor,
      conversationId: record.conversationId,
      confirmationId: record.id,
      steps,
      meta,
      priorOutcomes: priorOutcomes.size > 0 ? priorOutcomes : undefined
    });

    await prisma.aiConfirmation.update({
      where: { id: record.id },
      data: {
        status: summary.overallStatus,
        confirmedAt: record.confirmedAt ?? new Date(),
        executionSummary: summary as unknown as Prisma.InputJsonValue
      }
    });

    const lines: string[] = [];
    if (summary.overallStatus === AiConfirmationStatus.EXECUTED) {
      lines.push(`Completed all ${summary.totalSteps} step(s) successfully.`);
    } else if (summary.overallStatus === AiConfirmationStatus.PARTIAL_SUCCESS) {
      lines.push(
        `Partial execution completed: ${summary.succeededCount} succeeded, ${summary.failedCount} failed, ${summary.skippedCount} skipped. You can retry the failed steps below.`
      );
    } else {
      lines.push(
        `Execution failed (${summary.failedCount} failed, ${summary.skippedCount} skipped). Review the error details below.`
      );
    }

    for (const s of summary.steps) {
      if (s.status === 'SUCCESS') {
        lines.push(`- Step ${s.stepIndex + 1} (${s.title}): ${s.summary ?? 'Done'}`);
      } else if (s.status === 'FAILED') {
        lines.push(`- Step ${s.stepIndex + 1} (${s.title}) FAILED: ${s.error}`);
      } else {
        lines.push(`- Step ${s.stepIndex + 1} (${s.title}) SKIPPED: ${s.error}`);
      }
    }

    const assistantMsg = await prisma.aiMessage.create({
      data: {
        conversationId: record.conversationId,
        role: AiMessageRole.ASSISTANT,
        content: lines.join('\n'),
        status: AiMessageStatus.COMPLETED,
        metadata: {
          executionSummary: summary,
          ...(summaryCards.length > 0 ? { summaryCards } : {}),
          ...(tables.length > 0 ? { tables } : {})
        } as unknown as Prisma.InputJsonValue
      }
    });

    await prisma.aiConversation.update({
      where: { id: record.conversationId },
      data: { updatedAt: new Date() }
    });

    return {
      confirmation: {
        id: record.id,
        status: summary.overallStatus,
        summary: record.summary,
        expiresAt: record.expiresAt.toISOString(),
        steps,
        executionSummary: summary
      },
      executionSummary: summary,
      assistantMessage: toMessageDto(assistantMsg)
    };
  },

  async cancelAction(
    actor: AuthContextUser,
    confirmationId: string
  ): Promise<{
    confirmation: AiConfirmationPayload;
    assistantMessage: AiMessageDTO;
  }> {
    const record = await prisma.aiConfirmation.findUnique({
      where: { id: confirmationId },
      include: {
        conversation: {
          select: { id: true, userId: true, portalRole: true, deletedAt: true }
        }
      }
    });

    if (!record || record.conversation.deletedAt) {
      throw new AppError(404, 'CONFIRMATION_NOT_FOUND', 'Action confirmation record not found');
    }

    if (record.userId !== actor.id || record.conversation.portalRole !== actor.role) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot cancel another user or portal action');
    }

    if (record.status !== AiConfirmationStatus.PENDING) {
      throw new AppError(
        409,
        'CONFIRMATION_NOT_PENDING',
        `Cannot cancel action plan because its status is already ${record.status}.`
      );
    }

    const updated = await prisma.aiConfirmation.update({
      where: { id: record.id },
      data: {
        status: AiConfirmationStatus.CANCELLED,
        cancelledAt: new Date()
      }
    });

    const assistantMsg = await prisma.aiMessage.create({
      data: {
        conversationId: record.conversationId,
        role: AiMessageRole.ASSISTANT,
        content: `Cancelled planned workflow: "${record.summary}". No changes were applied.`,
        status: AiMessageStatus.COMPLETED
      }
    });

    await prisma.aiConversation.update({
      where: { id: record.conversationId },
      data: { updatedAt: new Date() }
    });

    return {
      confirmation: {
        id: updated.id,
        status: updated.status,
        summary: updated.summary,
        expiresAt: updated.expiresAt.toISOString(),
        steps: (updated.planJson as unknown as AiPlannedStep[]) ?? [],
        executionSummary: null
      },
      assistantMessage: toMessageDto(assistantMsg)
    };
  }
};
