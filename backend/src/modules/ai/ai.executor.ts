import { AiConfirmationStatus, AiToolExecutionStatus, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AuthContextUser } from '../../types/express.js';
import { AppError } from '../../utils/appError.js';
import { assertToolAuthorized } from './ai.permissions.js';
import { executeAiTool, ToolRuntimeMeta } from './ai.tools.js';
import {
  AiExecutionSummary,
  AiPlannedStep,
  AiResultTable,
  AiStepExecutionOutcome,
  AiSummaryCard
} from './ai.types.js';

const STEP_REF_REGEX = /^\$step\.(\d+)\.([a-zA-Z0-9_]+)$/;

function resolveArgValue(
  value: unknown,
  stepOutputs: Map<number, Record<string, unknown>>
): unknown {
  if (typeof value === 'string') {
    const match = STEP_REF_REGEX.exec(value.trim());
    if (match) {
      const idx = Number(match[1]);
      const field = match[2]!;
      const refMap = stepOutputs.get(idx);
      if (refMap && refMap[field] !== undefined) {
        return refMap[field];
      }
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveArgValue(item, stepOutputs));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = resolveArgValue(v, stepOutputs);
    }
    return out;
  }
  return value;
}

function extractRefOutputs(resultData: unknown, explicitRefs?: Record<string, unknown>): Record<string, unknown> {
  const refs: Record<string, unknown> = { ...(explicitRefs ?? {}) };
  if (resultData && typeof resultData === 'object' && !Array.isArray(resultData)) {
    const obj = resultData as Record<string, unknown>;
    if (typeof obj.id === 'string') refs.id = obj.id;
    if (typeof obj.code === 'string') refs.code = obj.code;
    if (typeof obj.name === 'string') refs.name = obj.name;
  }
  return refs;
}

export async function executePlanSteps(params: {
  actor: AuthContextUser;
  conversationId: string;
  confirmationId?: string;
  messageId?: string;
  steps: AiPlannedStep[];
  meta: ToolRuntimeMeta;
  priorOutcomes?: Map<number, { outcome: AiStepExecutionOutcome; refs: Record<string, unknown> }>;
}): Promise<{
  summary: AiExecutionSummary;
  summaryCards: AiSummaryCard[];
  tables: AiResultTable[];
}> {
  const { actor, conversationId, confirmationId, messageId, steps, meta, priorOutcomes } = params;

  const sortedSteps = [...steps].sort((a, b) => a.stepIndex - b.stepIndex);
  const stepOutputs = new Map<number, Record<string, unknown>>();
  const stepStatusMap = new Map<number, 'SUCCESS' | 'FAILED' | 'SKIPPED'>();
  const outcomes: AiStepExecutionOutcome[] = [];
  const summaryCards: AiSummaryCard[] = [];
  const tables: AiResultTable[] = [];

  for (const step of sortedSteps) {
    const prior = priorOutcomes?.get(step.stepIndex);
    if (prior && prior.outcome.status === 'SUCCESS') {
      stepOutputs.set(step.stepIndex, prior.refs);
      stepStatusMap.set(step.stepIndex, 'SUCCESS');
      outcomes.push(prior.outcome);
      continue;
    }

    const failedDep = (step.dependsOn ?? []).find((depIdx) => {
      const depStatus = stepStatusMap.get(depIdx);
      return depStatus === 'FAILED' || depStatus === 'SKIPPED';
    });

    if (failedDep !== undefined) {
      const reason = `Skipped because dependency step ${failedDep + 1} did not succeed.`;
      stepStatusMap.set(step.stepIndex, 'SKIPPED');
      outcomes.push({
        stepIndex: step.stepIndex,
        toolName: step.toolName,
        title: step.title,
        status: 'SKIPPED',
        error: reason
      });
      await prisma.aiToolExecution.create({
        data: {
          conversationId,
          messageId: messageId ?? null,
          confirmationId: confirmationId ?? null,
          stepIndex: step.stepIndex,
          toolName: step.toolName,
          argsJson: step.args as Prisma.InputJsonValue,
          status: AiToolExecutionStatus.SKIPPED,
          errorMessage: reason
        }
      });
      continue;
    }

    const resolvedArgs = resolveArgValue(step.args, stepOutputs) as Record<string, unknown>;

    try {
      assertToolAuthorized(actor, step.toolName);
      const output = await executeAiTool(actor, step.toolName, resolvedArgs, meta);
      const refs = extractRefOutputs(output.data, output.refOutputs);
      stepOutputs.set(step.stepIndex, refs);
      stepStatusMap.set(step.stepIndex, 'SUCCESS');

      if (output.summaryCards) summaryCards.push(...output.summaryCards);
      if (output.tables) tables.push(...output.tables);

      outcomes.push({
        stepIndex: step.stepIndex,
        toolName: step.toolName,
        title: step.title,
        status: 'SUCCESS',
        summary: output.summary,
        data: output.data
      });

      await prisma.aiToolExecution.create({
        data: {
          conversationId,
          messageId: messageId ?? null,
          confirmationId: confirmationId ?? null,
          stepIndex: step.stepIndex,
          toolName: step.toolName,
          argsJson: resolvedArgs as Prisma.InputJsonValue,
          status: AiToolExecutionStatus.SUCCESS,
          resultJson: { summary: output.summary, refs } as Prisma.InputJsonValue
        }
      });
    } catch (err) {
      const errorMessage =
        err instanceof AppError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Operation failed';

      stepStatusMap.set(step.stepIndex, 'FAILED');
      outcomes.push({
        stepIndex: step.stepIndex,
        toolName: step.toolName,
        title: step.title,
        status: 'FAILED',
        error: errorMessage
      });

      await prisma.aiToolExecution.create({
        data: {
          conversationId,
          messageId: messageId ?? null,
          confirmationId: confirmationId ?? null,
          stepIndex: step.stepIndex,
          toolName: step.toolName,
          argsJson: resolvedArgs as Prisma.InputJsonValue,
          status: AiToolExecutionStatus.FAILED,
          errorMessage
        }
      });
    }
  }

  const succeededCount = outcomes.filter((o) => o.status === 'SUCCESS').length;
  const failedCount = outcomes.filter((o) => o.status === 'FAILED').length;
  const skippedCount = outcomes.filter((o) => o.status === 'SKIPPED').length;

  let overallStatus: AiConfirmationStatus = AiConfirmationStatus.EXECUTED;
  if (failedCount > 0 || skippedCount > 0) {
    overallStatus =
      succeededCount > 0
        ? AiConfirmationStatus.PARTIAL_SUCCESS
        : AiConfirmationStatus.FAILED;
  }

  return {
    summary: {
      confirmationId: confirmationId ?? '',
      overallStatus,
      totalSteps: outcomes.length,
      succeededCount,
      failedCount,
      skippedCount,
      canRetryFailed: failedCount > 0 || skippedCount > 0,
      steps: outcomes
    },
    summaryCards,
    tables
  };
}
