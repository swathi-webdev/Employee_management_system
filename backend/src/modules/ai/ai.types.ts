import { AiConfirmationStatus, AiMessageRole, AiMessageStatus, Role } from '@prisma/client';

export type AiToolCategory = 'READ' | 'WRITE';

export interface AiToolDefinition {
  name: string;
  description: string;
  category: AiToolCategory;
  allowedRoles: Role[];
  requiresConfirmation: boolean;
  parameterSchemaSummary: string;
}

export interface AiSummaryMetric {
  label: string;
  value: string | number;
  tone?: 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
  hint?: string;
}

export interface AiSummaryCard {
  title: string;
  subtitle?: string;
  metrics: AiSummaryMetric[];
}

export interface AiResultTable {
  title: string;
  subtitle?: string;
  exportFileName?: string;
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, string | number | boolean | null>>;
}

export interface AiPlannedStep {
  stepIndex: number;
  toolName: string;
  title: string;
  description: string;
  args: Record<string, unknown>;
  dependsOn?: number[];
}

export interface AiStepExecutionOutcome {
  stepIndex: number;
  toolName: string;
  title: string;
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED';
  summary?: string;
  data?: unknown;
  error?: string;
}

export interface AiExecutionSummary {
  confirmationId: string;
  overallStatus: AiConfirmationStatus;
  totalSteps: number;
  succeededCount: number;
  failedCount: number;
  skippedCount: number;
  canRetryFailed: boolean;
  steps: AiStepExecutionOutcome[];
}

export interface AiConfirmationPayload {
  id: string;
  status: AiConfirmationStatus;
  summary: string;
  expiresAt: string;
  steps: AiPlannedStep[];
  executionSummary?: AiExecutionSummary | null;
}

export interface AiPendingIntent {
  intent:
    | 'CREATE_PROJECT_WORKFLOW'
    | 'CREATE_EMPLOYEE'
    | 'CREATE_TASK'
    | 'APPLY_LEAVE'
    | 'APPLY_PERMISSION'
    | 'LATE_PUNCH_REQUEST';
  draft: Record<string, unknown>;
  missingFields: string[];
}

export interface AiMessageMetadata {
  provider?: string;
  summaryCards?: AiSummaryCard[];
  tables?: AiResultTable[];
  confirmation?: AiConfirmationPayload;
  executionSummary?: AiExecutionSummary;
  suggestedPrompts?: string[];
  missingFields?: string[];
  pendingIntent?: AiPendingIntent;
}

export interface AiWorkspaceContextDTO {
  role: Role;
  todayDate: string;
  welcomeMessage: string;
  suggestedPrompts: string[];
  stats: {
    activeEmployeesCount?: number;
    projectsCount: number;
    pendingApprovalsCount?: number;
    assignedProjectsCount?: number;
  };
}

export interface AiMessageDTO {
  id: string;
  conversationId: string;
  role: AiMessageRole;
  content: string;
  status: AiMessageStatus;
  metadata: AiMessageMetadata | null;
  createdAt: string;
}

export interface AiConversationSummaryDTO {
  id: string;
  title: string;
  portalRole: Role;
  createdAt: string;
  updatedAt: string;
  lastMessagePreview?: string;
}

export interface AiConversationDetailDTO {
  id: string;
  title: string;
  portalRole: Role;
  createdAt: string;
  updatedAt: string;
  messages: AiMessageDTO[];
}

export interface AiChatResponseDTO {
  conversation: AiConversationSummaryDTO;
  userMessage: AiMessageDTO;
  assistantMessage: AiMessageDTO;
  confirmation?: AiConfirmationPayload;
}

export interface AiToolExecutionOutput {
  summary: string;
  data?: unknown;
  summaryCards?: AiSummaryCard[];
  tables?: AiResultTable[];
  refOutputs?: Record<string, unknown>;
}
