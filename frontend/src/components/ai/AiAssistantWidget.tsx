'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  Download,
  History,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
  XCircle
} from 'lucide-react';
import { ApiClientError } from '@/services/apiClient';
import { aiService } from '@/services/aiService';
import type {
  AiConfirmationPayload,
  AiConversationSummary,
  AiExecutionSummary,
  AiMessageItem,
  AiResultTable,
  AiSummaryCard,
  AiWorkspaceContext
} from '@/types/ai';
import type { SafeUser } from '@/types/auth';

const FALLBACK_ADMIN_PROMPTS = [
  "Show today's attendance overview",
  'Show pending leave and permission requests',
  'Create a new project called Customer Portal, assign existing employees, create five tasks, and set the project status to active.',
  'Show overdue tasks'
];

const FALLBACK_EMPLOYEE_PROMPTS = [
  'Show my assigned projects',
  'Show my overdue tasks',
  'Show my attendance status',
  'Generate my monthly performance report'
];

function downloadTableCsv(table: AiResultTable) {
  const escapeCell = (val: string | number | boolean | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const header = table.columns.map((c) => escapeCell(c.label)).join(',');
  const lines = table.rows.map((row) =>
    table.columns.map((c) => escapeCell(row[c.key])).join(',')
  );
  const csv = [header, ...lines].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = table.exportFileName ?? 'ems-report.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const METRIC_TONE_CLASS: Record<NonNullable<AiSummaryCard['metrics'][number]['tone']>, string> = {
  primary: 'text-[#641E32] bg-[#F4E5E9]/70 border-[#EAD3D9]',
  success: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  warning: 'text-amber-800 bg-amber-50 border-amber-200',
  danger: 'text-rose-800 bg-rose-50 border-rose-200',
  neutral: 'text-[#30242A] bg-[#FAF6F3] border-[#E8DDD6]'
};

function SummaryCardBlock({ card }: { card: AiSummaryCard }) {
  return (
    <div className="rounded-xl border border-[#E8DDD6] bg-[#FFFDFC] p-3 shadow-2xs">
      <div className="mb-2">
        <p className="text-xs font-semibold text-[#30242A]">{card.title}</p>
        {card.subtitle && <p className="text-[11px] text-[#82747A]">{card.subtitle}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {card.metrics.map((m, idx) => (
          <div
            key={`${m.label}-${idx}`}
            className={`rounded-lg border px-2.5 py-2 ${
              METRIC_TONE_CLASS[m.tone ?? 'neutral']
            }`}
          >
            <p className="text-[10px] font-medium uppercase tracking-wide opacity-80">{m.label}</p>
            <p className="mt-0.5 text-sm font-bold">{m.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function ResultTableBlock({ table }: { table: AiResultTable }) {
  return (
    <div className="overflow-hidden rounded-xl border border-[#E8DDD6] bg-[#FFFDFC] shadow-2xs">
      <div className="flex items-center justify-between gap-2 border-b border-[#E8DDD6] bg-[#FAF6F3] px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-[#30242A]">{table.title}</p>
          {table.subtitle && <p className="truncate text-[10px] text-[#82747A]">{table.subtitle}</p>}
        </div>
        {table.exportFileName && table.rows.length > 0 && (
          <button
            type="button"
            onClick={() => downloadTableCsv(table)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E8DDD6] bg-white px-2 py-1 text-[10px] font-medium text-[#641E32] transition hover:bg-[#F4E5E9]"
          >
            <Download className="h-3 w-3" />
            CSV
          </button>
        )}
      </div>
      {table.rows.length === 0 ? (
        <p className="px-3 py-3 text-xs text-[#82747A]">No matching records.</p>
      ) : (
        <div className="max-h-56 overflow-x-auto overflow-y-auto">
          <table className="min-w-full divide-y divide-[#E8DDD6] text-left text-[11px]">
            <thead className="sticky top-0 bg-[#FAF6F3] text-[#6C5B62]">
              <tr>
                {table.columns.map((col) => (
                  <th key={col.key} className="whitespace-nowrap px-2.5 py-1.5 font-semibold">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0E8E2] bg-[#FFFDFC]">
              {table.rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-[#FAF0F1]">
                  {table.columns.map((col) => (
                    <td
                      key={col.key}
                      className="max-w-[180px] truncate whitespace-nowrap px-2.5 py-1.5 text-[#30242A]"
                      title={String(row[col.key] ?? '')}
                    >
                      {row[col.key] === null || row[col.key] === undefined ? '-' : String(row[col.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ExecutionSummaryBlock({
  summary,
  busy,
  onRetryFailed
}: {
  summary: AiExecutionSummary;
  busy: boolean;
  onRetryFailed?: () => void;
}) {
  const badgeTone =
    summary.overallStatus === 'EXECUTED'
      ? 'bg-emerald-100 text-emerald-800'
      : summary.overallStatus === 'PARTIAL_SUCCESS'
        ? 'bg-amber-100 text-amber-800'
        : 'bg-rose-100 text-rose-800';

  return (
    <div className="rounded-xl border border-[#E8DDD6] bg-[#FFFDFC] p-3 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0E8E2] pb-2">
        <span className="text-xs font-semibold text-[#30242A]">Execution Summary</span>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeTone}`}>
          {summary.overallStatus.replace('_', ' ')} ({summary.succeededCount}/{summary.totalSteps})
        </span>
      </div>
      <div className="mt-2 space-y-1.5">
        {summary.steps.map((step) => (
          <div
            key={step.stepIndex}
            className="flex items-start gap-2 rounded-lg border border-[#F0E8E2] bg-[#FAF6F3]/80 px-2.5 py-1.5 text-[11px]"
          >
            {step.status === 'SUCCESS' ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            ) : step.status === 'FAILED' ? (
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
            ) : (
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium text-[#30242A]">
                Step {step.stepIndex + 1}: {step.title}
              </p>
              {step.summary && <p className="text-[#6C5B62]">{step.summary}</p>}
              {step.error && <p className="font-medium text-rose-700">{step.error}</p>}
            </div>
          </div>
        ))}
      </div>
      {summary.canRetryFailed && onRetryFailed && (
        <button
          type="button"
          disabled={busy}
          onClick={onRetryFailed}
          className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[#641E32] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#491526] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
          Retry Failed Steps
        </button>
      )}
    </div>
  );
}

function ConfirmationCardBlock({
  confirmation,
  busy,
  onConfirm,
  onCancel
}: {
  confirmation: AiConfirmationPayload;
  busy: boolean;
  onConfirm: (id: string, retryFailedOnly?: boolean) => void;
  onCancel: (id: string) => void;
}) {
  const isPending = confirmation.status === 'PENDING';
  return (
    <div className="rounded-xl border border-[#D9A6A9] bg-[#FAF6F3] p-3 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#641E32]">
          <Sparkles className="h-3.5 w-3.5" />
          Execution Plan ({confirmation.steps.length} step{confirmation.steps.length === 1 ? '' : 's'})
        </span>
        <span className="rounded-full bg-[#F4E5E9] px-2 py-0.5 text-[10px] font-semibold text-[#641E32]">
          {confirmation.status}
        </span>
      </div>

      <ol className="mt-2 space-y-1.5">
        {confirmation.steps.map((step) => (
          <li
            key={step.stepIndex}
            className="flex items-start gap-2 rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] px-2.5 py-1.5 text-[11px]"
          >
            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#641E32] text-[10px] font-bold text-white">
              {step.stepIndex + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[#30242A]">{step.title}</p>
              {step.description && <p className="text-[#82747A]">{step.description}</p>}
            </div>
          </li>
        ))}
      </ol>

      {isPending && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(confirmation.id, false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#641E32] px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-[#491526] disabled:opacity-60"
          >
            <Check className="h-3.5 w-3.5" />
            {busy ? 'Executing...' : 'Confirm & Execute'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onCancel(confirmation.id)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] px-3 py-1.5 text-xs font-medium text-[#6C5B62] transition hover:bg-[#F4E5E9] hover:text-[#641E32] disabled:opacity-60"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

export function AiAssistantWidget({
  user,
  onMutationApplied
}: {
  user: SafeUser;
  onMutationApplied?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [conversations, setConversations] = useState<AiConversationSummary[]>([]);
  const [workspaceContext, setWorkspaceContext] = useState<AiWorkspaceContext | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<AiMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [generating, setGenerating] = useState(false);
  const [streamingStage, setStreamingStage] = useState<string>('Checking live workspace...');
  const [streamingText, setStreamingText] = useState<string>('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const isAdmin = user.role === 'ADMIN';
  const displayName = user.employee
    ? `${user.employee.firstName} ${user.employee.lastName}`
    : user.email;
  const suggestedPrompts = useMemo(
    () =>
      workspaceContext?.suggestedPrompts?.length
        ? workspaceContext.suggestedPrompts
        : isAdmin
          ? FALLBACK_ADMIN_PROMPTS
          : FALLBACK_EMPLOYEE_PROMPTS,
    [isAdmin, workspaceContext]
  );

  const scrollToBottom = useCallback(() => {
    window.requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    });
  }, []);

  useEffect(() => {
    if (open) {
      scrollToBottom();
    }
  }, [open, messages.length, generating, streamingText, scrollToBottom]);

  const loadWorkspaceContext = useCallback(async () => {
    try {
      const res = await aiService.getContext();
      setWorkspaceContext(res.data);
    } catch {
      // Keep fallback context on transient error
    }
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const res = await aiService.listConversations({ limit: 20 });
      setConversations(res.data);
    } catch {
      // Non-blocking history fetch
    }
  }, []);

  useEffect(() => {
    if (open) {
      void Promise.all([loadConversations(), loadWorkspaceContext()]);
      window.setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [open, loadConversations, loadWorkspaceContext]);

  async function handleSelectConversation(id: string) {
    setErrorMsg(null);
    try {
      const res = await aiService.getConversation(id);
      setActiveConversationId(res.data.id);
      setMessages(res.data.messages);
      setHistoryOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to load conversation');
    }
  }

  async function handleDeleteConversation(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await aiService.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        setActiveConversationId(undefined);
        setMessages([]);
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to delete conversation');
    }
  }

  function handleClearConversation() {
    if (generating) {
      abortRef.current?.abort();
      setGenerating(false);
    }
    setActiveConversationId(undefined);
    setMessages([]);
    setErrorMsg(null);
    setLastFailedMessage(null);
    setHistoryOpen(false);
    inputRef.current?.focus();
  }

  function handleStopGeneration() {
    if (!generating) return;
    abortRef.current?.abort();
    abortRef.current = null;
    setGenerating(false);
    setMessages((prev) => [
      ...prev,
      {
        id: `stopped-${Date.now()}`,
        conversationId: activeConversationId ?? 'local',
        role: 'ASSISTANT',
        content: 'Generation stopped by user.',
        status: 'STOPPED',
        metadata: null,
        createdAt: new Date().toISOString()
      }
    ]);
  }

  async function sendMessage(rawText?: string) {
    const trimmed = (rawText ?? input).trim();
    if (!trimmed || generating) return;

    setErrorMsg(null);
    setLastFailedMessage(null);
    if (!rawText) setInput('');

    const optimisticUserMsg: AiMessageItem = {
      id: `temp-user-${Date.now()}`,
      conversationId: activeConversationId ?? 'pending',
      role: 'USER',
      content: trimmed,
      status: 'COMPLETED',
      metadata: null,
      createdAt: new Date().toISOString()
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    setGenerating(true);
    setStreamingStage('Checking live workspace...');
    setStreamingText('');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const data = await aiService.chatStream(
        {
          ...(activeConversationId ? { conversationId: activeConversationId } : {}),
          message: trimmed
        },
        {
          onStatus: (stage) => setStreamingStage(stage),
          onChunk: (chunk) => setStreamingText((prev) => prev + chunk)
        },
        controller.signal
      );

      const { conversation, userMessage, assistantMessage } = data;
      setActiveConversationId(conversation.id);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUserMsg.id),
        userMessage,
        assistantMessage
      ]);
      void loadConversations();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const msg =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Unable to reach AI assistant. Please try again.';
      setErrorMsg(msg);
      setLastFailedMessage(trimmed);
    } finally {
      abortRef.current = null;
      setGenerating(false);
      setStreamingText('');
    }
  }

  async function handleConfirmAction(confirmationId: string, retryFailedOnly = false) {
    setActionBusyId(confirmationId);
    setErrorMsg(null);
    try {
      const res = await aiService.confirmAction(confirmationId, retryFailedOnly);
      const { confirmation, assistantMessage } = res.data;
      setMessages((prev) => [
        ...prev.map((m) =>
          m.metadata?.confirmation?.id === confirmationId
            ? {
                ...m,
                metadata: {
                  ...m.metadata,
                  confirmation
                }
              }
            : m
        ),
        assistantMessage
      ]);
      onMutationApplied?.();
      void Promise.all([loadConversations(), loadWorkspaceContext()]);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to execute action plan');
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleCancelAction(confirmationId: string) {
    setActionBusyId(confirmationId);
    setErrorMsg(null);
    try {
      const res = await aiService.cancelAction(confirmationId);
      const { confirmation, assistantMessage } = res.data;
      setMessages((prev) => [
        ...prev.map((m) =>
          m.metadata?.confirmation?.id === confirmationId
            ? {
                ...m,
                metadata: {
                  ...m.metadata,
                  confirmation
                }
              }
            : m
        ),
        assistantMessage
      ]);
      void loadConversations();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to cancel action plan');
    } finally {
      setActionBusyId(null);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open AI Assistant"
        className="group fixed right-4 bottom-4 z-40 flex items-center gap-2.5 rounded-full border border-[#8F344B]/40 bg-[#641E32] px-4 py-3 text-sm font-medium text-white shadow-[0_12px_32px_rgba(73,21,38,0.34)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#491526] active:scale-95 sm:right-5 sm:bottom-5"
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
        </span>
        <Bot className="h-4 w-4 text-[#F4E5E9] transition-transform duration-200 group-hover:scale-110" />
        <span>{isAdmin ? 'Admin AI' : 'AI Assistant'}</span>
      </button>
    );
  }

  const panelSizeClass = expanded
    ? 'inset-0 h-[100dvh] w-full sm:inset-auto sm:right-5 sm:bottom-5 sm:h-[min(86vh,760px)] sm:w-[min(92vw,860px)] sm:rounded-2xl'
    : 'inset-0 h-[100dvh] w-full sm:inset-auto sm:right-5 sm:bottom-5 sm:h-[min(78vh,620px)] sm:w-[420px] md:w-[460px] sm:rounded-2xl';

  return (
    <section
      aria-label="AI Assistant Chat Panel"
      className={`animate-modal-in fixed z-50 flex flex-col overflow-hidden border border-[#E8DDD6] bg-[#FFFDFC] shadow-[0_20px_60px_rgba(48,36,42,0.22)] ${panelSizeClass}`}
    >
      {/* AI Assistant Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#641E32] bg-[#491526] px-4 py-3 text-white">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#641E32] text-[#F4E5E9]">
            <Bot className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-sm font-semibold">
                {isAdmin ? 'EMS Admin Copilot' : 'EMS Work Assistant'}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    generating ? 'animate-pulse bg-amber-300' : 'bg-emerald-400'
                  }`}
                />
                {generating ? 'Thinking' : 'Online'}
              </span>
            </div>
            <p className="truncate text-[11px] text-[#D9A6A9]">
              {isAdmin ? 'Full Authorized Admin Control' : 'Personal Work & Attendance Copilot'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setHistoryOpen((prev) => !prev)}
            title="Conversation History"
            aria-label="Conversation History"
            className={`rounded-lg p-1.5 transition ${
              historyOpen ? 'bg-[#8F344B] text-white' : 'text-[#D9A6A9] hover:bg-[#641E32] hover:text-white'
            }`}
          >
            <History className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleClearConversation}
            title="New / Clear Conversation"
            aria-label="Clear Conversation"
            className="rounded-lg p-1.5 text-[#D9A6A9] transition hover:bg-[#641E32] hover:text-white"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            title={expanded ? 'Compact Panel' : 'Expand Workspace'}
            aria-label={expanded ? 'Compact Panel' : 'Expand Workspace'}
            className="hidden rounded-lg p-1.5 text-[#D9A6A9] transition hover:bg-[#641E32] hover:text-white sm:inline-flex"
          >
            {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            title="Minimize"
            aria-label="Minimize AI Assistant"
            className="rounded-lg p-1.5 text-[#D9A6A9] transition hover:bg-[#641E32] hover:text-white"
          >
            <Minus className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Body: optional Conversation History drawer + Messages */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden bg-[#F8F3EF]/60">
        {historyOpen && (
          <aside className="absolute inset-y-0 left-0 z-20 flex w-64 flex-col border-r border-[#E8DDD6] bg-[#FFFDFC] shadow-lg">
            <div className="flex items-center justify-between border-b border-[#E8DDD6] px-3 py-2.5">
              <span className="text-xs font-semibold text-[#30242A]">Conversation History</span>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="rounded p-1 text-[#82747A] hover:bg-[#F4E5E9] hover:text-[#641E32]"
                aria-label="Close history"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto p-2">
              {conversations.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-[#82747A]">
                  No saved conversations yet.
                </p>
              ) : (
                conversations.map((conv) => (
                  <div
                    key={conv.id}
                    onClick={() => void handleSelectConversation(conv.id)}
                    className={`group flex cursor-pointer items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition ${
                      activeConversationId === conv.id
                        ? 'bg-[#F4E5E9] text-[#641E32]'
                        : 'text-[#30242A] hover:bg-[#FAF0F1]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{conv.title}</p>
                      <p className="mt-0.5 truncate text-[10px] text-[#82747A]">
                        {new Date(conv.updatedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => void handleDeleteConversation(conv.id, e)}
                      aria-label="Delete conversation"
                      className="rounded p-1 text-[#82747A] opacity-70 hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}

        {/* Messages Scroll Area */}
        <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-4">
          {/* Welcome Message & Suggested Prompts */}
          {messages.length === 0 && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-[#E8DDD6] bg-[#FFFDFC] p-4 shadow-2xs">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#641E32]">
                  <Sparkles className="h-4 w-4" />
                  Welcome, {displayName}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#6C5B62]">
                  {isAdmin
                    ? 'I can execute single or multi-step workflows across employees, projects, tasks, follow-ups, attendance, leave & permission approvals, and reports.'
                    : 'I can help you check your assigned projects and tasks, create or update tasks in your projects, check attendance or request late punch-in, apply for leave or permission, and view your reports.'}
                </p>
                {workspaceContext && (
                  <p className="mt-2 rounded-lg bg-[#FAF6F3] px-2.5 py-1.5 text-[11px] font-medium text-[#641E32]">
                    {workspaceContext.welcomeMessage}
                  </p>
                )}
              </div>

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#82747A]">
                  Suggested Prompts
                </p>
                <div className="flex flex-wrap gap-2">
                  {suggestedPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="rounded-xl border border-[#EAD3D9] bg-[#FFFDFC] px-3 py-1.5 text-left text-xs text-[#641E32] transition hover:border-[#D9A6A9] hover:bg-[#F4E5E9]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {messages.map((msg) => {
            const isUser = msg.role === 'USER';
            const meta = msg.metadata;
            return (
              <div
                key={msg.id}
                className={`flex flex-col gap-2 ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap shadow-2xs ${
                    isUser
                      ? 'rounded-br-sm bg-[#641E32] text-white'
                      : msg.status === 'STOPPED'
                        ? 'rounded-bl-sm border border-amber-200 bg-amber-50 text-amber-900'
                        : 'rounded-bl-sm border border-[#E8DDD6] bg-[#FFFDFC] text-[#30242A]'
                  }`}
                >
                  {msg.content}
                </div>

                {!isUser && meta?.summaryCards && meta.summaryCards.length > 0 && (
                  <div className="w-full space-y-2">
                    {meta.summaryCards.map((card, i) => (
                      <SummaryCardBlock key={i} card={card} />
                    ))}
                  </div>
                )}

                {!isUser && meta?.tables && meta.tables.length > 0 && (
                  <div className="w-full space-y-2">
                    {meta.tables.map((tbl, i) => (
                      <ResultTableBlock key={i} table={tbl} />
                    ))}
                  </div>
                )}

                {!isUser && meta?.confirmation && (
                  <div className="w-full">
                    <ConfirmationCardBlock
                      confirmation={meta.confirmation}
                      busy={actionBusyId === meta.confirmation.id}
                      onConfirm={(id, retry) => void handleConfirmAction(id, retry)}
                      onCancel={(id) => void handleCancelAction(id)}
                    />
                  </div>
                )}

                {!isUser && meta?.executionSummary && (
                  <div className="w-full">
                    <ExecutionSummaryBlock
                      summary={meta.executionSummary}
                      busy={actionBusyId === meta.executionSummary.confirmationId}
                      onRetryFailed={() =>
                        void handleConfirmAction(meta.executionSummary!.confirmationId, true)
                      }
                    />
                  </div>
                )}

                {!isUser && meta?.suggestedPrompts && meta.suggestedPrompts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {meta.suggestedPrompts.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => void sendMessage(sp)}
                        className="rounded-lg border border-[#EAD3D9] bg-[#FFFDFC] px-2.5 py-1 text-[11px] text-[#641E32] hover:bg-[#F4E5E9]"
                      >
                        {sp}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {generating && (
            <div className="max-w-[90%] rounded-2xl rounded-bl-sm border border-[#E8DDD6] bg-[#FFFDFC] px-3.5 py-2.5 text-xs text-[#30242A] shadow-2xs">
              {streamingText ? (
                <div className="whitespace-pre-wrap leading-relaxed">
                  {streamingText}
                  <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-[#641E32] align-middle" />
                </div>
              ) : (
                <div className="flex items-center gap-2 text-[#82747A]">
                  <span className="flex gap-1">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#641E32]" />
                    <span
                      className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#641E32]"
                      style={{ animationDelay: '120ms' }}
                    />
                    <span
                      className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#641E32]"
                      style={{ animationDelay: '240ms' }}
                    />
                  </span>
                  <span>{streamingStage}</span>
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
              {lastFailedMessage && (
                <button
                  type="button"
                  onClick={() => void sendMessage(lastFailedMessage)}
                  className="shrink-0 rounded-md bg-rose-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-rose-700"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input Footer (sticks above mobile keyboard cleanly) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="shrink-0 border-t border-[#E8DDD6] bg-[#FFFDFC] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            placeholder={
              isAdmin
                ? 'Ask AI to manage employees, projects, tasks, attendance, approvals...'
                : 'Ask AI about your projects, tasks, attendance, leaves, or reports...'
            }
            className="max-h-28 min-h-[40px] flex-1 resize-none rounded-xl border border-[#E8DDD6] bg-[#FAF6F3] px-3 py-2 text-xs text-[#30242A] placeholder:text-[#82747A] focus:border-[#8F344B] focus:bg-white focus:outline-none"
          />

          {generating ? (
            <button
              type="button"
              onClick={handleStopGeneration}
              aria-label="Stop generation"
              title="Stop generation"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-medium text-white transition hover:bg-rose-700"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send message"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#641E32] px-3.5 text-xs font-medium text-white transition hover:bg-[#491526] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          )}
        </div>
        {messages.length > 0 && (
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#82747A]">
            <span>Enter to send · Shift+Enter for new line</span>
            <button
              type="button"
              onClick={handleClearConversation}
              className="font-medium text-[#641E32] hover:underline"
            >
              Clear conversation
            </button>
          </div>
        )}
      </form>
    </section>
  );
}
