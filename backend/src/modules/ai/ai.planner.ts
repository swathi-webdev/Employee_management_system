import { ProjectStatus, Role, TaskPriority, TaskStatus } from '@prisma/client';
import { env } from '../../config/env.js';
import { AuthContextUser } from '../../types/express.js';
import { getAllowedToolsForRole } from './ai.permissions.js';
import { AiPendingIntent, AiPlannedStep, AiResultTable } from './ai.types.js';

export interface PlannerContext {
  actor: AuthContextUser;
  message: string;
  history: Array<{
    role: string;
    content: string;
    missingFields?: string[];
    pendingIntent?: AiPendingIntent;
  }>;
  employees: Array<{ id: string; employeeCode: string; firstName: string; lastName: string; email: string }>;
  projects: Array<{ id: string; code: string; name: string; status: ProjectStatus }>;
  leaveTypes: Array<{ id: string; code: string; name: string }>;
  todayDate: string;
  cutoffInfo: {
    cutoffTime: string;
    timezone: string;
    isAfterCutoff: boolean;
    hasPunchedInToday: boolean;
    hasPunchedOutToday: boolean;
    hasApprovedLateRequest: boolean;
  } | null;
}

export interface PlannerDecision {
  kind: 'READ' | 'CONFIRM_PLAN' | 'CLARIFY' | 'ANSWER' | 'FORBIDDEN';
  provider: string;
  reply: string;
  steps: AiPlannedStep[];
  missingFields?: string[];
  pendingIntent?: AiPendingIntent;
  suggestedPrompts?: string[];
  tables?: AiResultTable[];
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10
};

function isoDateOffset(baseIso: string, offsetDays: number): string {
  const d = new Date(`${baseIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function extractCount(text: string): number | null {
  const digitMatch = /\b(\d+)\s+(?:new\s+)?tasks?\b/i.exec(text);
  if (digitMatch) return Math.min(15, Math.max(1, Number(digitMatch[1])));
  const wordMatch = /\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:new\s+)?tasks?\b/i.exec(text);
  if (wordMatch) return NUMBER_WORDS[wordMatch[1]!.toLowerCase()] ?? null;
  return null;
}

function extractQuotedOrNamed(pattern: RegExp, text: string): string | undefined {
  const m = pattern.exec(text);
  if (!m) return undefined;
  return (m[1] ?? m[2] ?? '').trim().replace(/[.,;!?]+$/, '');
}

function findMentionedEmployees(
  text: string,
  employees: PlannerContext['employees']
): PlannerContext['employees'] {
  const lower = text.toLowerCase();
  const matched: PlannerContext['employees'] = [];
  for (const emp of employees) {
    const full = `${emp.firstName} ${emp.lastName}`.toLowerCase();
    const first = emp.firstName.toLowerCase();
    const code = emp.employeeCode.toLowerCase();
    const firstRegex = new RegExp(`\\b${escapeRegex(first)}\\b`, 'i');
    if (
      lower.includes(full) ||
      lower.includes(code) ||
      lower.includes(emp.email.toLowerCase()) ||
      (first.length >= 2 && firstRegex.test(text))
    ) {
      matched.push(emp);
    }
  }
  return matched;
}

function findMentionedProject(
  text: string,
  projects: PlannerContext['projects']
): PlannerContext['projects'][number] | undefined {
  const lower = text.toLowerCase();
  return [...projects]
    .sort((a, b) => b.name.length - a.name.length)
    .find(
      (p) => lower.includes(p.name.toLowerCase()) || lower.includes(p.code.toLowerCase())
    );
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractRemarks(text: string): string | undefined {
  const m = /(?:with\s+remarks?|remarks?|note|reason)\s*[:-]?\s*["']?([^"'\n.]+)["']?/i.exec(text);
  return m?.[1]?.trim();
}

function extractPriority(text: string): TaskPriority | undefined {
  if (/\bcritical\b|\burgent\b|\bpriority\s*[:=]\s*critical\b/i.test(text)) return TaskPriority.CRITICAL;
  if (/\bhigh\s+priority\b|\bpriority\s*(?:to|[:=])?\s*high\b/i.test(text)) return TaskPriority.HIGH;
  if (/\blow\s+priority\b|\bpriority\s*(?:to|[:=])?\s*low\b/i.test(text)) return TaskPriority.LOW;
  if (/\bmedium\s+priority\b|\bpriority\s*(?:to|[:=])?\s*medium\b/i.test(text)) return TaskPriority.MEDIUM;
  return undefined;
}

function extractProjectStatus(text: string): ProjectStatus | undefined {
  if (
    /\bstatus\s*(?:to|[:=])?\s*(?:active|in[\s_-]?progress|inprogress)\b/i.test(text) ||
    /\bset\b.*\bactive\b|\bmark\b.*\bactive\b/i.test(text)
  ) {
    return ProjectStatus.ACTIVE;
  }
  if (/\bon[\s_-]?hold\b|\bstatus\s*(?:to|[:=])?\s*on[\s_-]?hold\b/i.test(text)) return ProjectStatus.ON_HOLD;
  if (/\bcompleted\b|\bstatus\s*(?:to|[:=])?\s*completed\b/i.test(text)) return ProjectStatus.COMPLETED;
  if (/\bplanned\b|\bstatus\s*(?:to|[:=])?\s*planned\b/i.test(text)) return ProjectStatus.PLANNED;
  if (/\barchived\b|\bstatus\s*(?:to|[:=])?\s*archived\b/i.test(text)) return ProjectStatus.ARCHIVED;
  return undefined;
}

function extractDates(text: string, todayDate: string): { startDate: string; endDate: string } {
  const isoMatches = text.match(/\b\d{4}-\d{2}-\d{2}\b/g);
  if (isoMatches && isoMatches.length >= 2) {
    return { startDate: isoMatches[0]!, endDate: isoMatches[1]! };
  }
  if (isoMatches && isoMatches.length === 1) {
    return { startDate: isoMatches[0]!, endDate: isoMatches[0]! };
  }
  if (/\btomorrow\b/i.test(text)) {
    const tmr = isoDateOffset(todayDate, 1);
    return { startDate: tmr, endDate: tmr };
  }
  if (/\bnext week\b/i.test(text)) {
    const start = isoDateOffset(todayDate, 7);
    return { startDate: start, endDate: start };
  }
  return { startDate: todayDate, endDate: todayDate };
}

function extractTimes(text: string): { startTime?: string; endTime?: string } {
  const m = /\b([01]?\d|2[0-3]):([0-5]\d)\s*(?:to|-)\s*([01]?\d|2[0-3]):([0-5]\d)\b/i.exec(text);
  if (m) {
    return {
      startTime: `${m[1]!.padStart(2, '0')}:${m[2]!}`,
      endTime: `${m[3]!.padStart(2, '0')}:${m[4]!}`
    };
  }
  return {};
}

function extractUnmatchedAssignees(text: string, matchedEmployees: PlannerContext['employees']): string[] {
  const assignMatch =
    /(?:assigned\s+(?:to\s+)?(?:employees?|members?)?\s*[:=]?|assign(?:\s+to)?(?:\s+(?:employees?|members?))?\s*[:=]?)\s+([a-zA-Z0-9_.,\s&-]+?)(?=\s*(?:,?\s*(?:create|add|set|and\s+set|with|to\s+project|status\s*[:=]|priority\s*[:=]|due\s*[:=])|$))/i.exec(
      text
    );
  if (!assignMatch) return [];
  const rawSegment = assignMatch[1]!;
  const tokens = rawSegment
    .split(/\s*(?:,|&|\band\b)\s*/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !/^(employees?|members?|to|the|project|it)$/i.test(t));

  const unmatched: string[] = [];
  for (const token of tokens) {
    const found = matchedEmployees.some(
      (e) =>
        `${e.firstName} ${e.lastName}`.toLowerCase() === token.toLowerCase() ||
        e.firstName.toLowerCase() === token.toLowerCase() ||
        e.employeeCode.toLowerCase() === token.toLowerCase()
    );
    if (!found) unmatched.push(token);
  }
  return unmatched;
}

async function tryExternalLlmPlanner(ctx: PlannerContext): Promise<PlannerDecision | null> {
  const provider = env.AI_PROVIDER;
  if (provider === 'local') return null;

  const useOpenAi =
    (provider === 'openai' || provider === 'auto') && Boolean(env.OPENAI_API_KEY?.trim());
  const useGemini =
    !useOpenAi &&
    (provider === 'gemini' || provider === 'auto') &&
    Boolean(env.GEMINI_API_KEY?.trim());

  if (!useOpenAi && !useGemini) return null;

  const allowedTools = getAllowedToolsForRole(ctx.actor.role);
  const systemPrompt = [
    `You are the built-in Enterprise EMS AI Copilot for a ${ctx.actor.role} user.`,
    `Today's organization date is ${ctx.todayDate}.`,
    `Strict RBAC: ONLY select tools from the allowed list below. Never fabricate data.`,
    `If the user is an EMPLOYEE asking for Admin operations or another employee's private data, set kind="FORBIDDEN" and explain why.`,
    `If required parameters are missing, set kind="CLARIFY" and ask clearly with missingFields.`,
    `If all operations are read-only (READ), set kind="READ".`,
    `If any operation mutates data (WRITE), set kind="CONFIRM_PLAN" with ordered steps. For dependent multi-step workflows, use "$step.0.id" and dependsOn: [0].`,
    `Allowed tools:\n${allowedTools.map((t) => `- ${t.name} [${t.category}]: ${t.description} Params: ${t.parameterSchemaSummary}`).join('\n')}`,
    `Known active projects: ${ctx.projects.slice(0, 30).map((p) => `${p.name} (${p.code}, ${p.status})`).join('; ') || 'none'}`,
    ctx.actor.role === Role.ADMIN
      ? `Known employees: ${ctx.employees.slice(0, 40).map((e) => `${e.firstName} ${e.lastName} (${e.employeeCode}, ${e.email})`).join('; ') || 'none'}`
      : `Current employee ID: ${ctx.actor.employeeId ?? 'none'}`,
    `Leave types: ${ctx.leaveTypes.map((l) => `${l.name} (${l.code})`).join(', ')}`,
    `Respond ONLY with valid JSON matching: { "kind": "READ"|"CONFIRM_PLAN"|"CLARIFY"|"ANSWER"|"FORBIDDEN", "reply": string, "missingFields"?: string[], "steps": [{ "stepIndex": number, "toolName": string, "title": string, "description": string, "args": object, "dependsOn"?: number[] }] }`
  ].join('\n\n');

  const messages = [
    { role: 'system', content: systemPrompt },
    ...ctx.history.slice(-8).map((h) => ({
      role: h.role.toLowerCase() === 'assistant' ? 'assistant' : 'user',
      content: h.content
    })),
    { role: 'user', content: ctx.message }
  ];

  try {
    let rawText = '';
    if (useOpenAi) {
      const res = await fetch(`${env.OPENAI_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.OPENAI_API_KEY}`
        },
        body: JSON.stringify({
          model: env.AI_MODEL,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages
        }),
        signal: AbortSignal.timeout(env.AI_REQUEST_TIMEOUT_MS)
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = json.choices?.[0]?.message?.content ?? '';
    } else if (useGemini) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY!)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: messages
            .filter((m) => m.role !== 'system')
            .map((m) => ({
              role: m.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: m.content }]
            })),
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json'
          }
        }),
        signal: AbortSignal.timeout(env.AI_REQUEST_TIMEOUT_MS)
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    }

    if (!rawText) return null;
    const parsed = JSON.parse(rawText) as Partial<PlannerDecision>;
    if (!parsed.kind || !parsed.reply) return null;

    const allowedNames = new Set(allowedTools.map((t) => t.name));
    const steps: AiPlannedStep[] = (Array.isArray(parsed.steps) ? parsed.steps : []).map(
      (s, idx) => ({
        stepIndex: typeof s.stepIndex === 'number' ? s.stepIndex : idx,
        toolName: String(s.toolName ?? ''),
        title: String(s.title ?? s.toolName ?? `Step ${idx + 1}`),
        description: String(s.description ?? ''),
        args: (s.args && typeof s.args === 'object' ? s.args : {}) as Record<string, unknown>,
        ...(Array.isArray(s.dependsOn) ? { dependsOn: s.dependsOn } : {})
      })
    );

    if (steps.some((s) => !allowedNames.has(s.toolName))) {
      return {
        kind: 'FORBIDDEN',
        provider: useOpenAi ? `openai:${env.AI_MODEL}` : `gemini:${env.GEMINI_MODEL}`,
        reply: 'That request includes operations outside your role permissions.',
        steps: []
      };
    }

    return {
      kind: parsed.kind,
      provider: useOpenAi ? `openai:${env.AI_MODEL}` : `gemini:${env.GEMINI_MODEL}`,
      reply: parsed.reply,
      steps,
      missingFields: parsed.missingFields
    };
  } catch {
    return null;
  }
}

function extractProjectName(text: string): string | undefined {
  const keyValueMatch = /\b(?:project\s*name|name)\s*[:=]\s*["']?([^"'\n,]+?)["']?(?=\s*(?:status\b|assign(?:ed)?\b|create\b|add\b|priority\b|due\b|start\b|end\b|,|$))/i.exec(
    text
  );
  if (keyValueMatch?.[1]) {
    const cleaned = keyValueMatch[1].trim().replace(/[.,;!?]+$/, '');
    if (cleaned) return cleaned;
  }

  const namedFirst = /\bproject\s+(?:called|named)\s+["']?([^"',\n]+?)["']?(?=\s*(?:,|and\s+(?:assign|create|set)|assign(?:ed)?|create|set|with|status|$))/i.exec(
    text
  );
  if (namedFirst?.[1]) {
    return namedFirst[1].trim().replace(/[.,;!?]+$/, '');
  }

  const directCreate = /\b(?:create|add|start|make|setup|new)\s+(?:a\s+)?(?:new\s+)?project\s+(?:(?:called|named)\s+)?["']?([^"',\n]+?)["']?(?=\s*(?:,|and\s+(?:assign|create|set)|assign(?:ed)?|create|set|with|status|$))/i.exec(
    text
  );
  const candidate = directCreate?.[1]?.trim().replace(/[.,;!?]+$/, '');
  if (
    !candidate ||
    /^(?:additional\s+details|with|for|project|name|status|assigned)$/i.test(candidate) ||
    /^(?:project\s*name|status|assigned)\s*[:=]/i.test(candidate)
  ) {
    return undefined;
  }
  return candidate;
}

function isExistingEmployeesPhrase(text: string): boolean {
  return /\b(?:these|all|current|active|available)\s+(?:existing\s+)?(?:employees?|staff|members?|team)\b|\bexisting\s+employees?\b|\beveryone\b/i.test(
    text
  );
}

function buildActiveEmployeesTable(
  employees: PlannerContext['employees'],
  title = 'Active Employees in Database'
): AiResultTable {
  return {
    title,
    columns: [
      { key: 'code', label: 'Code' },
      { key: 'name', label: 'Name' },
      { key: 'email', label: 'Email' }
    ],
    rows: employees.slice(0, 20).map((e) => ({
      code: e.employeeCode,
      name: `${e.firstName} ${e.lastName}`,
      email: e.email
    }))
  };
}

interface ProjectWorkflowDraft {
  projectName?: string;
  wantsAssignMembers: boolean;
  wantsCreateTasks: boolean;
  taskCount?: number;
  explicitTaskTitles?: string[];
  priority?: TaskPriority;
  targetStatus?: ProjectStatus;
  employeeIds?: string[];
  skipMembers?: boolean;
}

function buildCreateProjectWorkflowDecision(
  ctx: PlannerContext,
  draft: ProjectWorkflowDraft,
  sourceText: string
): PlannerDecision {
  const projectName = draft.projectName?.trim();
  if (!projectName) {
    const sampleEmployees = ctx.employees.slice(0, 2).map((e) => e.firstName);
    const assigneeHint =
      sampleEmployees.length >= 2
        ? `${sampleEmployees[0]} and ${sampleEmployees[1]}`
        : sampleEmployees[0] ?? 'existing employees';
    return {
      kind: 'CLARIFY',
      provider: 'built-in-planner',
      reply:
        'To create a project, please provide the Project Name. You can also include status (ACTIVE or PLANNED), team members to assign, and initial tasks.',
      steps: [],
      missingFields: ['projectName'],
      pendingIntent: {
        intent: 'CREATE_PROJECT_WORKFLOW',
        draft: draft as unknown as Record<string, unknown>,
        missingFields: ['projectName']
      },
      tables: ctx.employees.length > 0 ? [buildActiveEmployeesTable(ctx.employees)] : undefined,
      suggestedPrompts: [
        `Create project Customer Portal status: ACTIVE assigned to ${assigneeHint}`,
        `Create a new project called Customer Portal, assign ${assigneeHint}, create 3 tasks, and set status to active`
      ]
    };
  }

  const existingDup = ctx.projects.find(
    (p) => p.name.toLowerCase() === projectName.toLowerCase()
  );
  if (existingDup) {
    return {
      kind: 'CLARIFY',
      provider: 'built-in-planner',
      reply: `Project "${existingDup.name}" (${existingDup.code}) already exists in the database. Please provide a different project name.`,
      steps: [],
      missingFields: ['projectName'],
      pendingIntent: {
        intent: 'CREATE_PROJECT_WORKFLOW',
        draft: { ...draft, projectName: undefined } as unknown as Record<string, unknown>,
        missingFields: ['projectName']
      },
      suggestedPrompts: [`${existingDup.name} Phase 2`]
    };
  }

  let matchedEmployees: PlannerContext['employees'] = [];
  if (!draft.skipMembers && draft.wantsAssignMembers) {
    if (draft.employeeIds && draft.employeeIds.length > 0) {
      const idSet = new Set(draft.employeeIds);
      matchedEmployees = ctx.employees.filter((e) => idSet.has(e.id));
    } else if (isExistingEmployeesPhrase(sourceText)) {
      matchedEmployees = ctx.employees;
      if (matchedEmployees.length === 0) {
        return {
          kind: 'CLARIFY',
          provider: 'built-in-planner',
          reply:
            'There are currently 0 active employees in the database to assign. Would you like to create the project without assigning members first?',
          steps: [],
          missingFields: ['employeeNames'],
          pendingIntent: {
            intent: 'CREATE_PROJECT_WORKFLOW',
            draft: draft as unknown as Record<string, unknown>,
            missingFields: ['employeeNames']
          },
          suggestedPrompts: ['Skip assigning members and create project']
        };
      }
    } else {
      matchedEmployees = findMentionedEmployees(sourceText, ctx.employees);
      const unmatchedNames = extractUnmatchedAssignees(sourceText, matchedEmployees);
      if (unmatchedNames.length > 0) {
        const hasEmployees = ctx.employees.length > 0;
        const empPreview = hasEmployees
          ? `Active employees in database: ${ctx.employees.slice(0, 10).map((e) => `${e.firstName} ${e.lastName} (${e.employeeCode})`).join(', ')}.`
          : 'There are currently no active employees in the database.';
        return {
          kind: 'CLARIFY',
          provider: 'built-in-planner',
          reply: `Could not find active employee(s): ${unmatchedNames.join(', ')}. ${empPreview} Reply with valid employee names, "use existing employees", or "skip".`,
          steps: [],
          missingFields: ['employeeNames'],
          pendingIntent: {
            intent: 'CREATE_PROJECT_WORKFLOW',
            draft: draft as unknown as Record<string, unknown>,
            missingFields: ['employeeNames']
          },
          tables: hasEmployees ? [buildActiveEmployeesTable(ctx.employees)] : undefined,
          suggestedPrompts: hasEmployees
            ? ['Use existing employees', 'Skip assigning members']
            : ['Skip assigning members']
        };
      }
    }
  }

  const steps: AiPlannedStep[] = [];
  const initialStatus =
    draft.targetStatus && !draft.wantsCreateTasks && matchedEmployees.length === 0
      ? draft.targetStatus
      : ProjectStatus.PLANNED;

  steps.push({
    stepIndex: 0,
    toolName: 'create_project',
    title: `Create project "${projectName}"`,
    description: `Create new project "${projectName}" starting ${ctx.todayDate}`,
    args: {
      name: projectName,
      status: initialStatus,
      startDate: ctx.todayDate
    }
  });

  const assignStepIndices: number[] = [];
  for (const emp of matchedEmployees) {
    const idx = steps.length;
    assignStepIndices.push(idx);
    steps.push({
      stepIndex: idx,
      toolName: 'assign_project_member',
      title: `Assign ${emp.firstName} ${emp.lastName}`,
      description: `Assign ${emp.firstName} ${emp.lastName} (${emp.employeeCode}) to "${projectName}"`,
      args: {
        projectId: '$step.0.id',
        employeeId: emp.id,
        employeeName: `${emp.firstName} ${emp.lastName}`,
        projectRole: 'MEMBER'
      },
      dependsOn: [0]
    });
  }

  if (draft.wantsCreateTasks) {
    const count = draft.taskCount ?? 3;
    const priority = draft.priority ?? TaskPriority.MEDIUM;
    const due = isoDateOffset(ctx.todayDate, 7);
    const taskItems: Array<Record<string, unknown>> = [];

    if (draft.explicitTaskTitles && draft.explicitTaskTitles.length > 0) {
      draft.explicitTaskTitles.forEach((title, i) => {
        const assignee =
          matchedEmployees.length > 0 ? matchedEmployees[i % matchedEmployees.length] : undefined;
        taskItems.push({
          title,
          priority,
          startDate: ctx.todayDate,
          dueDate: due,
          ...(assignee
            ? { assigneeId: assignee.id, assigneeName: `${assignee.firstName} ${assignee.lastName}` }
            : {})
        });
      });
    } else {
      const defaultTemplates = [
        'Requirements & Scope Sign-off',
        'Architecture & Database Setup',
        'Core Feature Implementation',
        'Integration & QA Verification',
        'Deployment & Documentation'
      ];
      for (let i = 0; i < count; i++) {
        const assignee =
          matchedEmployees.length > 0 ? matchedEmployees[i % matchedEmployees.length] : undefined;
        const title = defaultTemplates[i] ?? `${projectName} Task ${i + 1}`;
        taskItems.push({
          title,
          priority,
          startDate: ctx.todayDate,
          dueDate: due,
          ...(assignee
            ? { assigneeId: assignee.id, assigneeName: `${assignee.firstName} ${assignee.lastName}` }
            : {})
        });
      }
    }

    if (taskItems.length > 0) {
      steps.push({
        stepIndex: steps.length,
        toolName: 'create_multiple_tasks',
        title: `Create ${taskItems.length} task(s) in "${projectName}"`,
        description: `Create ${taskItems.length} initial task(s)${matchedEmployees.length > 0 ? ' assigned across team members' : ''}`,
        args: {
          projectId: '$step.0.id',
          tasks: taskItems
        },
        dependsOn: [0, ...assignStepIndices]
      });
    }
  }

  if (draft.targetStatus && steps.length > 1) {
    steps.push({
      stepIndex: steps.length,
      toolName: 'update_project',
      title: `Set project status to ${draft.targetStatus}`,
      description: `Set "${projectName}" status to ${draft.targetStatus} after setup`,
      args: {
        projectId: '$step.0.id',
        status: draft.targetStatus
      },
      dependsOn: [0]
    });
  }

  return {
    kind: 'CONFIRM_PLAN',
    provider: 'built-in-planner',
    reply: `Prepared a ${steps.length}-step execution plan for "${projectName}"${matchedEmployees.length > 0 ? ` with ${matchedEmployees.length} employee(s)` : ''}. Click Confirm & Execute to run in dependency order.`,
    steps
  };
}

function buildClarificationForPendingHistory(ctx: PlannerContext): PlannerDecision | null {
  const lastAssistant = [...ctx.history].reverse().find((h) => h.role === 'ASSISTANT');
  if (!lastAssistant) return null;

  const pending = lastAssistant.pendingIntent;
  if (pending?.intent === 'CREATE_PROJECT_WORKFLOW') {
    const draft = { ...(pending.draft as unknown as ProjectWorkflowDraft) };
    const replyText = ctx.message.trim();

    if (pending.missingFields.includes('projectName')) {
      draft.projectName = replyText.replace(/^["']|["']$/g, '').trim();
      return buildCreateProjectWorkflowDecision(ctx, draft, replyText);
    }

    if (pending.missingFields.includes('employeeNames')) {
      if (/\bskip\b|\bno\s+members?\b|\bwithout\b/i.test(replyText)) {
        draft.skipMembers = true;
        return buildCreateProjectWorkflowDecision(ctx, draft, replyText);
      }
      if (isExistingEmployeesPhrase(replyText)) {
        draft.employeeIds = ctx.employees.map((e) => e.id);
        return buildCreateProjectWorkflowDecision(ctx, draft, replyText);
      }
      const newlyMatched = findMentionedEmployees(replyText, ctx.employees);
      if (newlyMatched.length > 0) {
        draft.employeeIds = newlyMatched.map((e) => e.id);
        return buildCreateProjectWorkflowDecision(ctx, draft, replyText);
      }
      return buildCreateProjectWorkflowDecision(ctx, draft, `assign ${replyText}`);
    }
  }

  if (!lastAssistant.missingFields || lastAssistant.missingFields.length === 0) {
    return null;
  }
  const prevUser = [...ctx.history].reverse().find((h) => h.role === 'USER');
  if (!prevUser) return null;

  let combinedMessage = `${prevUser.content}. ${ctx.message}`;
  if (lastAssistant.missingFields.includes('projectName')) {
    combinedMessage = `${prevUser.content} called "${ctx.message.trim()}"`;
  } else if (lastAssistant.missingFields.includes('taskTitle')) {
    combinedMessage = `${prevUser.content} called "${ctx.message.trim()}"`;
  }
  return runBuiltInRulePlanner({ ...ctx, message: combinedMessage, history: [] });
}

function runBuiltInRulePlanner(ctx: PlannerContext): PlannerDecision {
  const text = ctx.message.trim();
  const lower = text.toLowerCase();
  const isAdmin = ctx.actor.role === Role.ADMIN;

  // 0. Check if employee tries to access Admin-only actions or another employee's private info
  if (!isAdmin) {
    const adminForbiddenPatterns = [
      /\bcreate\s+(?:a\s+)?(?:new\s+)?employee\b/i,
      /\badd\s+(?:a\s+)?(?:new\s+)?employee\b/i,
      /\bdelete\s+employee\b|\bdeactivate\s+employee\b|\bactivate\s+employee\b/i,
      /\breset\s+.*password\b|\bgenerate\s+.*credentials\b/i,
      /\bapprove\s+(?:leave|permission|late)\b|\breject\s+(?:leave|permission|late)\b/i,
      /\b(?:create|add)\s+(?:a\s+)?(?:new\s+)?project\b|\barchive\s+project\b|\bdelete\s+project\b/i,
      /\bassign\s+.*to\s+project\b|\bremove\s+.*from\s+project\b/i,
      /\ball\s+employees\b|\bother\s+employees\b|\beveryone'?s\s+(?:attendance|leave|salary|report)\b/i
    ];
    if (adminForbiddenPatterns.some((re) => re.test(text))) {
      return {
        kind: 'FORBIDDEN',
        provider: 'built-in-planner',
        reply:
          'Access denied: Employees cannot perform administrator operations (such as managing employees, creating/archiving projects, approving requests, or viewing other employees’ private records).',
        steps: [],
        suggestedPrompts: ['Show my assigned projects', 'Show my tasks', 'Apply for leave']
      };
    }

    const otherEmployees = ctx.employees.filter((e) => e.id !== ctx.actor.employeeId);
    const mentionedOther = findMentionedEmployees(text, otherEmployees);
    if (
      mentionedOther.length > 0 &&
      /\b(attendance|leave|permission|report|profile|salary|password|details)\b/i.test(text)
    ) {
      return {
        kind: 'FORBIDDEN',
        provider: 'built-in-planner',
        reply:
          'Access denied: Employees can only view their own attendance, leave, permission, and performance records.',
        steps: []
      };
    }
  }

  // 1. MULTI-ACTION WORKFLOW DETECTION (e.g., Create project + assign members + create tasks + set status)
  const wantsCreateProject =
    isAdmin &&
    /\b(?:create|add|start|make|setup|new)\b.*\bproject\b/i.test(text);
  const wantsAssignMembers =
    isAdmin &&
    (/\bassign(?:ed)?\b/i.test(text) || /\badd\s+members?\b/i.test(text) || isExistingEmployeesPhrase(text));
  const taskCount = extractCount(text);
  const wantsCreateTasks =
    /\bcreate\b.*\btasks?\b|\badd\b.*\btasks?\b|\btasks?\s*:/i.test(text) || taskCount !== null;
  const targetProjectStatus = extractProjectStatus(text);

  if (
    wantsCreateProject &&
    (wantsAssignMembers || wantsCreateTasks || targetProjectStatus !== undefined)
  ) {
    const explicitListMatch = /tasks?\s*:\s*([^\n.]+)/i.exec(text);
    const explicitTaskTitles = explicitListMatch
      ? explicitListMatch[1]!
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

    return buildCreateProjectWorkflowDecision(
      ctx,
      {
        projectName: extractProjectName(text),
        wantsAssignMembers,
        wantsCreateTasks,
        taskCount: taskCount ?? undefined,
        explicitTaskTitles,
        priority: extractPriority(text),
        targetStatus: targetProjectStatus
      },
      text
    );
  }

  // 2. ADMIN: APPROVALS (LEAVE / PERMISSION / LATE PUNCH-IN)
  if (isAdmin && /\b(approve|reject)\b/i.test(text)) {
    const isApprove = /\bapprove\b/i.test(text);
    const remarks = extractRemarks(text);
    const matchedEmp = findMentionedEmployees(text, ctx.employees)[0];

    if (/\blate\b|\bpunch/i.test(text)) {
      const toolName = isApprove ? 'approve_late_punch_request' : 'reject_late_punch_request';
      return {
        kind: 'CONFIRM_PLAN',
        provider: 'built-in-planner',
        reply: `Please confirm to ${isApprove ? 'approve' : 'reject'} the pending late punch-in request${matchedEmp ? ` for ${matchedEmp.firstName} ${matchedEmp.lastName}` : ''}.`,
        steps: [
          {
            stepIndex: 0,
            toolName,
            title: `${isApprove ? 'Approve' : 'Reject'} late punch-in request`,
            description: `${isApprove ? 'Approve' : 'Reject'} pending late request${matchedEmp ? ` for ${matchedEmp.firstName} ${matchedEmp.lastName}` : ''}`,
            args: {
              ...(matchedEmp ? { employeeName: `${matchedEmp.firstName} ${matchedEmp.lastName}` } : {}),
              ...(remarks ? { adminRemarks: remarks } : {})
            }
          }
        ]
      };
    }

    if (/\bpermission\b/i.test(text)) {
      const toolName = isApprove ? 'approve_permission_request' : 'reject_permission_request';
      return {
        kind: 'CONFIRM_PLAN',
        provider: 'built-in-planner',
        reply: `Please confirm to ${isApprove ? 'approve' : 'reject'} the pending permission request${matchedEmp ? ` for ${matchedEmp.firstName} ${matchedEmp.lastName}` : ''}.`,
        steps: [
          {
            stepIndex: 0,
            toolName,
            title: `${isApprove ? 'Approve' : 'Reject'} permission request`,
            description: `${isApprove ? 'Approve' : 'Reject'} pending permission request${matchedEmp ? ` for ${matchedEmp.firstName} ${matchedEmp.lastName}` : ''}`,
            args: {
              ...(matchedEmp ? { employeeName: `${matchedEmp.firstName} ${matchedEmp.lastName}` } : {}),
              ...(remarks ? { adminRemarks: remarks } : {})
            }
          }
        ]
      };
    }

    if (/\bleave\b/i.test(text)) {
      const toolName = isApprove ? 'approve_leave_request' : 'reject_leave_request';
      return {
        kind: 'CONFIRM_PLAN',
        provider: 'built-in-planner',
        reply: `Please confirm to ${isApprove ? 'approve' : 'reject'} the pending leave request${matchedEmp ? ` for ${matchedEmp.firstName} ${matchedEmp.lastName}` : ''}.`,
        steps: [
          {
            stepIndex: 0,
            toolName,
            title: `${isApprove ? 'Approve' : 'Reject'} leave request`,
            description: `${isApprove ? 'Approve' : 'Reject'} pending leave request${matchedEmp ? ` for ${matchedEmp.firstName} ${matchedEmp.lastName}` : ''}`,
            args: {
              ...(matchedEmp ? { employeeName: `${matchedEmp.firstName} ${matchedEmp.lastName}` } : {}),
              ...(remarks ? { adminRemarks: remarks } : {})
            }
          }
        ]
      };
    }

    const actionWord = isApprove ? 'Approve' : 'Reject';
    const empSuffix = matchedEmp ? ` for ${matchedEmp.firstName}` : '';
    return {
      kind: 'CLARIFY',
      provider: 'built-in-planner',
      reply: `Which type of pending request would you like to ${isApprove ? 'approve' : 'reject'}: Leave, Permission, or Late Punch-In?`,
      steps: [],
      missingFields: ['requestType'],
      suggestedPrompts: [
        `${actionWord} leave request${empSuffix}`,
        `${actionWord} permission request${empSuffix}`,
        `${actionWord} late punch request${empSuffix}`
      ]
    };
  }

  // 3. ATTENDANCE: PUNCH IN / PUNCH OUT / LATE REQUEST (EMPLOYEE) & OVERVIEW (ADMIN)
  if (!isAdmin && /\bpunch[\s_-]?in\b/i.test(text) && !/\blate\b.*\brequest\b|\bsubmit\b.*\blate\b/i.test(text)) {
    if (ctx.cutoffInfo?.hasPunchedInToday) {
      return {
        kind: 'READ',
        provider: 'built-in-planner',
        reply: 'Checking your attendance session for today...',
        steps: [
          {
            stepIndex: 0,
            toolName: 'get_my_attendance',
            title: 'Check today attendance',
            description: 'Display your current punch-in status',
            args: {}
          }
        ]
      };
    }

    if (ctx.cutoffInfo?.isAfterCutoff && !ctx.cutoffInfo.hasApprovedLateRequest) {
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `Normal Punch In is only available until ${ctx.cutoffInfo.cutoffTime} ${ctx.cutoffInfo.timezone}. Because it is past the cutoff and you do not have an approved late punch-in request for today, Punch In is blocked. Would you like me to submit a late punch-in request for admin approval? If yes, please share your reason.`,
        steps: [],
        missingFields: ['latePunchReason'],
        suggestedPrompts: ['Submit late punch-in request: Traffic delay']
      };
    }

    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: 'Please confirm to Punch In for today.',
      steps: [
        {
          stepIndex: 0,
          toolName: 'punch_in_self',
          title: 'Punch In for today',
          description: 'Record your attendance punch-in',
          args: {}
        }
      ]
    };
  }

  if (!isAdmin && /\bpunch[\s_-]?out\b/i.test(text)) {
    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: 'Please confirm to Punch Out for today.',
      steps: [
        {
          stepIndex: 0,
          toolName: 'punch_out_self',
          title: 'Punch Out for today',
          description: 'Close your active attendance session',
          args: {}
        }
      ]
    };
  }

  if (!isAdmin && /\blate\b.*\b(request|punch)\b/i.test(text)) {
    const reason =
      extractRemarks(text) ??
      extractQuotedOrNamed(/(?:for|because)\s+["']?([^"'\n.]+)["']?/i, text);
    if (!reason) {
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply:
          'Please provide a reason for your late punch-in request (optional: expected time range). Example query below:',
        steps: [],
        missingFields: ['reason'],
        suggestedPrompts: [
          'Submit late punch-in request, reason: Traffic delay',
          'Submit late punch-in request 10:15 to 18:30, reason: Public transit delay'
        ]
      };
    }
    const { startTime, endTime } = extractTimes(text);
    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: 'Please confirm to submit your late punch-in request for admin approval.',
      steps: [
        {
          stepIndex: 0,
          toolName: 'submit_late_punch_request',
          title: 'Submit late punch-in request',
          description: `Request late punch-in approval for ${ctx.todayDate} (${reason})`,
          args: {
            targetDate: ctx.todayDate,
            ...(startTime ? { startTime } : {}),
            ...(endTime ? { endTime } : {}),
            reason
          }
        }
      ]
    };
  }

  // 4. EMPLOYEE: APPLY LEAVE / PERMISSION
  if (!isAdmin && /\b(apply|submit|request)\b.*\bleave\b/i.test(text)) {
    const { startDate, endDate } = extractDates(text, ctx.todayDate);
    const matchedType =
      ctx.leaveTypes.find((t) => lower.includes(t.name.toLowerCase()) || lower.includes(t.code.toLowerCase())) ??
      ctx.leaveTypes[0];
    const reason = extractRemarks(text) ?? matchedType?.name ?? 'Personal leave';

    if (!/\b\d{4}-\d{2}-\d{2}\b|\btoday\b|\btomorrow\b|\bnext week\b/i.test(text)) {
      const availableTypes = ctx.leaveTypes.map((t) => `${t.name} (${t.code})`).join(', ');
      const primaryType = ctx.leaveTypes[0]?.name ?? 'Casual Leave';
      const secondaryType = ctx.leaveTypes[1]?.name ?? 'Sick Leave';
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `Please specify the date(s), leave type${availableTypes ? ` (${availableTypes})` : ''}, and reason for your leave application.`,
        steps: [],
        missingFields: ['leaveDates'],
        suggestedPrompts: [
          `Apply ${primaryType} for tomorrow, reason: Family event`,
          `Apply ${secondaryType} for ${ctx.todayDate}, reason: Medical appointment`
        ]
      };
    }

    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: `Please confirm your ${matchedType?.name ?? 'Leave'} application from ${startDate} to ${endDate}.`,
      steps: [
        {
          stepIndex: 0,
          toolName: 'apply_leave',
          title: `Apply ${matchedType?.name ?? 'Leave'}`,
          description: `${startDate} to ${endDate} · Reason: ${reason}`,
          args: {
            leaveType: matchedType?.code ?? 'CL',
            startDate,
            endDate,
            reason
          }
        }
      ]
    };
  }

  if (!isAdmin && /\b(apply|submit|request)\b.*\bpermission\b/i.test(text)) {
    const { startDate } = extractDates(text, ctx.todayDate);
    const { startTime, endTime } = extractTimes(text);
    const reason = extractRemarks(text) ?? 'Personal work';
    if (!startTime || !endTime) {
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply:
          'Please specify the date, start/end time (HH:MM), and reason for your permission request.',
        steps: [],
        missingFields: ['permissionTimeRange'],
        suggestedPrompts: [
          'Apply permission today 14:00 to 15:30, reason: Doctor appointment',
          'Apply permission tomorrow 10:00 to 11:30, reason: Personal bank work'
        ]
      };
    }
    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: `Please confirm your permission request on ${startDate} (${startTime} - ${endTime}).`,
      steps: [
        {
          stepIndex: 0,
          toolName: 'apply_permission',
          title: 'Submit permission request',
          description: `${startDate} ${startTime}-${endTime} · ${reason}`,
          args: { requestDate: startDate, startTime, endTime, reason }
        }
      ]
    };
  }

  // 5. ADMIN: EMPLOYEE CREATE / UPDATE / STATUS / RESET PASSWORD
  if (isAdmin && !wantsCreateProject && /\b(create|add)\s+(?:a\s+)?(?:new\s+)?employee\b/i.test(text)) {
    const email = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)?.[0];
    const code = text.match(/\bEMP-[A-Z0-9-]+\b/i)?.[0]?.toUpperCase();
    const nameMatch = /(?:named?|called)\s+([A-Z][a-z]+)\s+([A-Z][a-z]+)/.exec(text);
    const firstName = nameMatch?.[1] ?? extractQuotedOrNamed(/first\s*name\s*[:=]\s*([^\s,]+)/i, text);
    const lastName = nameMatch?.[2] ?? extractQuotedOrNamed(/last\s*name\s*[:=]\s*([^\s,]+)/i, text);
    const designation = extractQuotedOrNamed(/designation\s*[:=]?\s*["']?([^"',\n]+)["']?/i, text) ?? 'Software Engineer';

    if (!email || !firstName || !lastName || !code) {
      const missing: string[] = [];
      if (!firstName || !lastName) missing.push('Full Name (e.g. Priya Sharma)');
      if (!email) missing.push('Work Email');
      if (!code) missing.push('Employee Code (e.g. EMP-0025)');
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `To create a new employee, please provide the missing required fields: ${missing.join(', ')}. Optional: Designation and Department.`,
        steps: [],
        missingFields: ['employeeCreateDetails'],
        suggestedPrompts: [
          'Create employee named Priya Sharma, email priya.sharma@company.com, code EMP-0025, designation Software Engineer',
          'Add employee named Karthik Raja, email karthik@company.com, code EMP-0026, designation QA Analyst'
        ]
      };
    }

    const emailConflict = ctx.employees.find((e) => e.email.toLowerCase() === email.toLowerCase());
    if (emailConflict) {
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `An employee with email "${email}" already exists (${emailConflict.firstName} ${emailConflict.lastName}, ${emailConflict.employeeCode}). Please provide a unique work email.`,
        steps: [],
        missingFields: ['employeeCreateDetails'],
        suggestedPrompts: [
          `Create employee named ${firstName} ${lastName}, email ${firstName.toLowerCase()}.${lastName.toLowerCase()}2@company.com, code ${code}, designation ${designation}`
        ]
      };
    }

    const codeConflict = ctx.employees.find((e) => e.employeeCode.toUpperCase() === code.toUpperCase());
    if (codeConflict) {
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `Employee code "${code}" is already assigned to ${codeConflict.firstName} ${codeConflict.lastName}. Please use a different employee code.`,
        steps: [],
        missingFields: ['employeeCreateDetails'],
        suggestedPrompts: [
          `Create employee named ${firstName} ${lastName}, email ${email}, code EMP-0099, designation ${designation}`
        ]
      };
    }

    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: `Please confirm creating employee ${firstName} ${lastName} (${code}, ${email}) with secure temporary credentials.`,
      steps: [
        {
          stepIndex: 0,
          toolName: 'create_employee',
          title: `Create employee ${firstName} ${lastName}`,
          description: `${code} · ${email} · ${designation}`,
          args: {
            firstName,
            lastName,
            email,
            employeeCode: code,
            designation,
            credentialMode: 'TEMPORARY_PASSWORD'
          }
        }
      ]
    };
  }

  if (isAdmin && /\b(deactivate|activate)\b/i.test(text)) {
    const emp = findMentionedEmployees(text, ctx.employees)[0];
    if (!emp) {
      const sampleName = ctx.employees[0]?.firstName ?? 'Swathi';
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: 'Which employee would you like to activate or deactivate? Choose an employee below or specify their name/code.',
        steps: [],
        missingFields: ['employeeName'],
        tables: ctx.employees.length > 0 ? [buildActiveEmployeesTable(ctx.employees)] : undefined,
        suggestedPrompts: [`Deactivate employee ${sampleName}`, `Activate employee ${sampleName}`]
      };
    }
    const status = /\bdeactivate\b/i.test(text) ? 'INACTIVE' : 'ACTIVE';
    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: `Please confirm changing ${emp.firstName} ${emp.lastName} (${emp.employeeCode}) status to ${status}.`,
      steps: [
        {
          stepIndex: 0,
          toolName: 'update_employee_status',
          title: `Set ${emp.firstName} ${emp.lastName} to ${status}`,
          description: `Change status of ${emp.employeeCode} to ${status}`,
          args: { employeeId: emp.id, status }
        }
      ]
    };
  }

  if (isAdmin && /\breset\b.*\bpassword\b|\bcredentials\b/i.test(text)) {
    const emp = findMentionedEmployees(text, ctx.employees)[0];
    if (!emp) {
      const sampleName = ctx.employees[0]?.firstName ?? 'Swathi';
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: 'Which employee needs a password reset or new login credentials? Please specify their name or employee code.',
        steps: [],
        missingFields: ['employeeName'],
        tables: ctx.employees.length > 0 ? [buildActiveEmployeesTable(ctx.employees)] : undefined,
        suggestedPrompts: [`Reset password for ${sampleName}`]
      };
    }
    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: `Please confirm resetting the password for ${emp.firstName} ${emp.lastName} (${emp.email}).`,
      steps: [
        {
          stepIndex: 0,
          toolName: 'reset_employee_password',
          title: `Reset password for ${emp.firstName} ${emp.lastName}`,
          description: 'Generate a new secure temporary password',
          args: { employeeId: emp.id, mode: 'TEMPORARY_PASSWORD' }
        }
      ]
    };
  }

  if (isAdmin && /\b(update|edit|change)\b.*\bemployee\b/i.test(text)) {
    const emp = findMentionedEmployees(text, ctx.employees)[0];
    const designation = extractQuotedOrNamed(/designation\s*[:=]?\s*["']?([^"',\n]+)["']?/i, text);
    if (!emp) {
      const sampleEmp = ctx.employees[0]?.firstName ?? 'Swathi';
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: 'Which employee would you like to update, and what change should be applied (e.g. designation or status)?',
        steps: [],
        missingFields: ['employeeName', 'employeeUpdateFields'],
        tables: ctx.employees.length > 0 ? [buildActiveEmployeesTable(ctx.employees)] : undefined,
        suggestedPrompts: [
          `Update employee ${sampleEmp} designation Senior Engineer`,
          `Deactivate employee ${sampleEmp}`
        ]
      };
    }
    if (!designation) {
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `What would you like to update for ${emp.firstName} ${emp.lastName} (e.g. new designation, activate/deactivate, or password reset)?`,
        steps: [],
        missingFields: ['employeeUpdateFields'],
        suggestedPrompts: [
          `Update employee ${emp.firstName} designation Senior Engineer`,
          `Deactivate employee ${emp.firstName}`,
          `Reset password for ${emp.firstName}`
        ]
      };
    }
    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: `Please confirm updating ${emp.firstName} ${emp.lastName} designation to "${designation}".`,
      steps: [
        {
          stepIndex: 0,
          toolName: 'update_employee',
          title: `Update ${emp.firstName} ${emp.lastName}`,
          description: `Set designation to ${designation}`,
          args: { employeeId: emp.id, designation }
        }
      ]
    };
  }

  // 6. SINGLE PROJECT CREATE / ARCHIVE / UPDATE / MEMBER ASSIGN
  if (isAdmin && wantsCreateProject) {
    return buildCreateProjectWorkflowDecision(
      ctx,
      {
        projectName: extractProjectName(text),
        wantsAssignMembers: false,
        wantsCreateTasks: false,
        targetStatus: targetProjectStatus
      },
      text
    );
  }

  if (isAdmin && /\b(archive|delete)\b.*\bproject\b/i.test(text)) {
    const proj = findMentionedProject(text, ctx.projects);
    if (!proj) {
      const sampleProj = ctx.projects[0]?.name ?? 'Employee Portal';
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `Which project would you like to archive? Existing projects: ${ctx.projects.slice(0, 8).map((p) => p.name).join(', ') || 'none'}.`,
        steps: [],
        missingFields: ['projectName'],
        suggestedPrompts: [`Archive project "${sampleProj}"`]
      };
    }
    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: `Please confirm archiving project "${proj.name}" (${proj.code}).`,
      steps: [
        {
          stepIndex: 0,
          toolName: 'archive_project',
          title: `Archive project "${proj.name}"`,
          description: `Archive ${proj.code}`,
          args: { projectId: proj.id }
        }
      ]
    };
  }

  if (isAdmin && /\b(update|edit|change)\b.*\bproject\b/i.test(text)) {
    const proj = findMentionedProject(text, ctx.projects);
    if (!proj) {
      const sampleProj = ctx.projects[0]?.name ?? 'Customer Portal';
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `Which project would you like to update, and what new status should it have (PLANNED, ACTIVE, ON_HOLD, COMPLETED)?`,
        steps: [],
        missingFields: ['projectName', 'status'],
        suggestedPrompts: [`Update project "${sampleProj}" status to ACTIVE`]
      };
    }
    if (targetProjectStatus === undefined) {
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `What update would you like to apply to project "${proj.name}" (current status: ${proj.status})?`,
        steps: [],
        missingFields: ['status'],
        suggestedPrompts: [
          `Set project "${proj.name}" status to ACTIVE`,
          `Set project "${proj.name}" status to COMPLETED`
        ]
      };
    }
    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: `Please confirm updating "${proj.name}" status to ${targetProjectStatus}.`,
      steps: [
        {
          stepIndex: 0,
          toolName: 'update_project',
          title: `Update "${proj.name}" to ${targetProjectStatus}`,
          description: `Change project status from ${proj.status} to ${targetProjectStatus}`,
          args: { projectId: proj.id, status: targetProjectStatus }
        }
      ]
    };
  }

  if (isAdmin && targetProjectStatus !== undefined && /\bproject\b/i.test(text)) {
    const proj = findMentionedProject(text, ctx.projects);
    if (proj) {
      return {
        kind: 'CONFIRM_PLAN',
        provider: 'built-in-planner',
        reply: `Please confirm updating "${proj.name}" status to ${targetProjectStatus}.`,
        steps: [
          {
            stepIndex: 0,
            toolName: 'update_project',
            title: `Update "${proj.name}" to ${targetProjectStatus}`,
            description: `Change project status from ${proj.status} to ${targetProjectStatus}`,
            args: { projectId: proj.id, status: targetProjectStatus }
          }
        ]
      };
    }
  }

  // 7. CREATE TASK(S) / UPDATE TASK / CREATE FOLLOWUP
  if (wantsCreateTasks) {
    const mentionedProjName = extractQuotedOrNamed(
      /\b(?:in|for|on)\s+project\s+["']?([^"',\n]+)["']?/i,
      text
    );
    const matchedProj = findMentionedProject(text, ctx.projects);
    if (!isAdmin && mentionedProjName && !matchedProj) {
      return {
        kind: 'FORBIDDEN',
        provider: 'built-in-planner',
        reply: `Project "${mentionedProjName}" is not in your assigned projects. Employees can only create tasks inside projects assigned to them.${
          ctx.projects.length > 0
            ? ` Your assigned projects: ${ctx.projects.map((p) => p.name).join(', ')}.`
            : ''
        }`,
        steps: []
      };
    }

    const proj = matchedProj ?? ctx.projects[0];
    if (!proj) {
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: isAdmin
          ? 'No active project was found in the database. Please create a project first, or create a project and tasks together.'
          : 'You are not assigned to any projects yet. Ask an administrator to assign you to a project before creating tasks.',
        steps: [],
        missingFields: ['projectName'],
        suggestedPrompts: isAdmin
          ? [
              'Create a new project called Customer Portal, assign existing employees, create 3 tasks, and set status to active'
            ]
          : ['Show my assigned projects']
      };
    }

    const explicitListMatch = /tasks?\s*:\s*([^\n.]+)/i.exec(text);
    const priority = extractPriority(text) ?? TaskPriority.MEDIUM;
    const due = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] ?? isoDateOffset(ctx.todayDate, 7);
    const emp = isAdmin ? findMentionedEmployees(text, ctx.employees)[0] : undefined;

    if (taskCount && taskCount > 1) {
      const titles = explicitListMatch
        ? explicitListMatch[1]!.split(',').map((s) => s.trim()).filter(Boolean)
        : Array.from({ length: taskCount }, (_, i) => `${proj.name} Task ${i + 1}`);
      return {
        kind: 'CONFIRM_PLAN',
        provider: 'built-in-planner',
        reply: `Please confirm creating ${titles.length} tasks in "${proj.name}".`,
        steps: [
          {
            stepIndex: 0,
            toolName: isAdmin ? 'create_multiple_tasks' : 'create_multiple_my_tasks',
            title: `Create ${titles.length} tasks in "${proj.name}"`,
            description: titles.join(', '),
            args: {
              projectId: proj.id,
              tasks: titles.map((title) => ({
                title,
                priority,
                startDate: ctx.todayDate,
                dueDate: due,
                ...(emp ? { assigneeId: emp.id } : {})
              }))
            }
          }
        ]
      };
    }

    const titleFromKey = /\b(?:task\s*name|title)\s*[:=]\s*["']?([^"'\n,]+?)["']?(?=\s*(?:project\b|priority\b|assign(?:ed)?\b|due\b|status\b|,|$))/i.exec(
      text
    )?.[1]?.trim();
    const title =
      titleFromKey ||
      extractQuotedOrNamed(
        /(?:task\s+(?:called|named|titled)\s+["']?([^"',\n]+)["']?|(?:create|add)\s+(?:a\s+)?(?:new\s+)?task\s+["']?([^"',\n]+?)["']?(?=\s*(?:in\s+|for\s+|due\s+|priority|assign(?:ed)?|$)))/i,
        text
      );
    if (!title) {
      const assigneeSample = ctx.employees[0]?.firstName;
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `Please specify the task title (and optional priority, due date, or assignee) to create inside "${proj.name}".`,
        steps: [],
        missingFields: ['taskTitle'],
        suggestedPrompts: [
          `Add task "Design Login Page" in project "${proj.name}" priority HIGH${isAdmin && assigneeSample ? ` assigned to ${assigneeSample}` : ''}`,
          `Create 3 tasks in project "${proj.name}": Setup UI, Build API, Write Tests`
        ]
      };
    }

    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: `Please confirm creating task "${title}" in "${proj.name}".`,
      steps: [
        {
          stepIndex: 0,
          toolName: isAdmin ? 'create_task' : 'create_my_task',
          title: `Create task "${title}"`,
          description: `Project: ${proj.name} · Priority: ${priority}`,
          args: {
            projectId: proj.id,
            title,
            priority,
            startDate: ctx.todayDate,
            dueDate: due,
            ...(emp ? { assigneeId: emp.id } : {})
          }
        }
      ]
    };
  }

  if (/\b(mark|update|set|move)\b.*\btask\b/i.test(text)) {
    const statusMap: Array<[RegExp, TaskStatus]> = [
      [/\bcompleted?\b|\bdone\b/i, TaskStatus.COMPLETED],
      [/\bin[\s_-]?progress\b/i, TaskStatus.IN_PROGRESS],
      [/\bpending[\s_-]?review\b|\breview\b/i, TaskStatus.PENDING_REVIEW],
      [/\bon[\s_-]?hold\b/i, TaskStatus.ON_HOLD],
      [/\breject(?:ed)?\b/i, TaskStatus.REJECTED],
      [/\btodo\b/i, TaskStatus.TODO]
    ];
    const matchedStatus = statusMap.find(([re]) => re.test(text))?.[1];
    const taskTitle = extractQuotedOrNamed(
      /task\s+["']?([^"',\n]+?)["']?(?=\s*(?:to|as|status|priority|due|$))/i,
      text
    );
    if (!taskTitle) {
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply:
          'Which task would you like to update, and what should change (status, priority, or due date)?',
        steps: [],
        missingFields: ['taskTitle', 'taskUpdateFields'],
        suggestedPrompts: [
          'Mark task "Login Page" as COMPLETED',
          'Update task "API Integration" priority HIGH due 2026-12-15'
        ]
      };
    }
    if (matchedStatus) {
      return {
        kind: 'CONFIRM_PLAN',
        provider: 'built-in-planner',
        reply: `Please confirm updating task "${taskTitle}" to ${matchedStatus}.`,
        steps: [
          {
            stepIndex: 0,
            toolName: isAdmin ? 'update_task_status' : 'update_my_task_status',
            title: `Move "${taskTitle}" to ${matchedStatus}`,
            description: `Update task status to ${matchedStatus}`,
            args: { taskTitle, status: matchedStatus }
          }
        ]
      };
    }

    const updatedPriority = extractPriority(text);
    const isoDate = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
    if (updatedPriority || isoDate) {
      return {
        kind: 'CONFIRM_PLAN',
        provider: 'built-in-planner',
        reply: `Please confirm updating task "${taskTitle}".`,
        steps: [
          {
            stepIndex: 0,
            toolName: isAdmin ? 'update_task' : 'update_my_task',
            title: `Update task "${taskTitle}"`,
            description: [
              updatedPriority ? `Priority: ${updatedPriority}` : '',
              isoDate ? `Due: ${isoDate}` : ''
            ]
              .filter(Boolean)
              .join(' · '),
            args: {
              taskTitle,
              ...(updatedPriority ? { priority: updatedPriority } : {}),
              ...(isoDate ? { dueDate: isoDate } : {})
            }
          }
        ]
      };
    }

    return {
      kind: 'CLARIFY',
      provider: 'built-in-planner',
      reply: `What would you like to update on task "${taskTitle}" (status, priority, or due date)?`,
      steps: [],
      missingFields: ['taskUpdateFields'],
      suggestedPrompts: [
        `Mark task "${taskTitle}" as IN_PROGRESS`,
        `Mark task "${taskTitle}" as COMPLETED`,
        `Update task "${taskTitle}" priority HIGH`
      ]
    };
  }

  // 7B. ASSIGN / REMOVE PROJECT MEMBERS & CREATE / UPDATE FOLLOWUPS
  if (isAdmin && /\bassign\b/i.test(text) && /\bproject\b/i.test(text) && !wantsCreateProject) {
    const proj = findMentionedProject(text, ctx.projects);
    const emps = isExistingEmployeesPhrase(text)
      ? ctx.employees
      : findMentionedEmployees(text, ctx.employees);
    if (!proj) {
      const sampleProj = ctx.projects[0]?.name ?? 'Employee Portal';
      const sampleEmp = ctx.employees[0]?.firstName ?? 'Swathi';
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `Which project should I assign employees to? Existing projects: ${ctx.projects.slice(0, 8).map((p) => p.name).join(', ') || 'none'}.`,
        steps: [],
        missingFields: ['projectName'],
        suggestedPrompts: [`Assign ${sampleEmp} to project "${sampleProj}"`]
      };
    }
    if (emps.length === 0) {
      const sampleEmp = ctx.employees[0]?.firstName ?? 'Swathi';
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `Which active employee(s) should I assign to "${proj.name}"?`,
        steps: [],
        missingFields: ['employeeNames'],
        tables: ctx.employees.length > 0 ? [buildActiveEmployeesTable(ctx.employees)] : undefined,
        suggestedPrompts: [
          `Assign ${sampleEmp} to project "${proj.name}"`,
          `Assign existing employees to project "${proj.name}"`
        ]
      };
    }
    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: `Please confirm assigning ${emps.length} employee(s) to "${proj.name}".`,
      steps: emps.map((emp, idx) => ({
        stepIndex: idx,
        toolName: 'assign_project_member',
        title: `Assign ${emp.firstName} ${emp.lastName}`,
        description: `Add ${emp.employeeCode} to "${proj.name}"`,
        args: { projectId: proj.id, employeeId: emp.id, projectRole: 'MEMBER' }
      }))
    };
  }

  if (isAdmin && /\bremove\b/i.test(text) && /\bproject\b/i.test(text)) {
    const proj = findMentionedProject(text, ctx.projects);
    const emp = findMentionedEmployees(text, ctx.employees)[0];
    if (proj && emp) {
      return {
        kind: 'CONFIRM_PLAN',
        provider: 'built-in-planner',
        reply: `Please confirm removing ${emp.firstName} ${emp.lastName} from "${proj.name}".`,
        steps: [
          {
            stepIndex: 0,
            toolName: 'remove_project_member',
            title: `Remove ${emp.firstName} ${emp.lastName}`,
            description: `Remove from "${proj.name}"`,
            args: { projectId: proj.id, employeeId: emp.id }
          }
        ]
      };
    }
  }

  if (/\b(?:create|add)\b.*\bfollow[\s-]?up\b/i.test(text)) {
    const proj = findMentionedProject(text, ctx.projects) ?? ctx.projects[0];
    const title = extractQuotedOrNamed(
      /follow[\s-]?up\s+(?:called|named|titled)?\s*["']?([^"',\n]+?)["']?(?=\s*(?:in\s+|for\s+|due\s+|assign|$))/i,
      text
    );
    if (!proj) {
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: isAdmin
          ? 'Please specify which project this follow-up belongs to.'
          : 'You must be assigned to a project before creating a follow-up.',
        steps: [],
        missingFields: ['projectName'],
        suggestedPrompts: isAdmin ? ['List projects'] : ['Show my assigned projects']
      };
    }
    if (!title) {
      const sampleEmp = ctx.employees[0]?.firstName;
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `What is the title of the follow-up to create in "${proj.name}"?`,
        steps: [],
        missingFields: ['followupTitle'],
        suggestedPrompts: [
          `Create follow-up "Client Sign-off" in project "${proj.name}"${isAdmin && sampleEmp ? ` assigned to ${sampleEmp}` : ''}`
        ]
      };
    }
    const emp = isAdmin ? findMentionedEmployees(text, ctx.employees)[0] : undefined;
    if (isAdmin && !emp) {
      const sampleEmp = ctx.employees[0]?.firstName ?? 'Swathi';
      return {
        kind: 'CLARIFY',
        provider: 'built-in-planner',
        reply: `Which employee should follow-up "${title}" be assigned to?`,
        steps: [],
        missingFields: ['employeeName'],
        tables: ctx.employees.length > 0 ? [buildActiveEmployeesTable(ctx.employees)] : undefined,
        suggestedPrompts: [`Create follow-up "${title}" in project "${proj.name}" assigned to ${sampleEmp}`]
      };
    }
    return {
      kind: 'CONFIRM_PLAN',
      provider: 'built-in-planner',
      reply: `Please confirm creating follow-up "${title}" in "${proj.name}".`,
      steps: [
        {
          stepIndex: 0,
          toolName: isAdmin ? 'create_followup' : 'create_my_followup',
          title: `Create follow-up "${title}"`,
          description: `Project: ${proj.name}`,
          args: {
            projectId: proj.id,
            title,
            priority: extractPriority(text) ?? TaskPriority.MEDIUM,
            dueDate: text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] ?? isoDateOffset(ctx.todayDate, 3),
            ...(emp ? { assigneeId: emp.id } : {})
          }
        }
      ]
    };
  }

  // 8. READ QUERIES: COMBINED PENDING APPROVALS, POLICY QUESTIONS, REPORTS, ATTENDANCE, LEAVES, PERMISSIONS, TASKS, FOLLOWUPS, PROJECTS, EMPLOYEES
  if (
    isAdmin &&
    /\bpending\b/i.test(text) &&
    (/\bapproval/i.test(text) ||
      (/\bleave/i.test(text) && /\bpermission/i.test(text)) ||
      /\brequests?\b/i.test(text) && !/\blate\b/i.test(text))
  ) {
    return {
      kind: 'READ',
      provider: 'built-in-planner',
      reply: 'Here are all pending leave, permission, and late punch-in requests.',
      steps: [
        {
          stepIndex: 0,
          toolName: 'list_leave_requests',
          title: 'Pending leave requests',
          description: 'Fetch pending leave requests',
          args: { status: 'PENDING' }
        },
        {
          stepIndex: 1,
          toolName: 'list_permission_requests',
          title: 'Pending permission requests',
          description: 'Fetch pending permission requests',
          args: { status: 'PENDING' }
        },
        {
          stepIndex: 2,
          toolName: 'list_late_punch_requests',
          title: 'Pending late punch-in requests',
          description: 'Fetch pending late punch-in requests',
          args: { status: 'PENDING' }
        }
      ]
    };
  }

  if (/\battendance\b|\bpresent\b|\babsent\b|\bpunch\b|\bcutoff\b|\bwho\s+is\s+(?:working|in|here)\b/i.test(text)) {
    if (!isAdmin) {
      return {
        kind: 'READ',
        provider: 'built-in-planner',
        reply: 'Here is your attendance status and recent history.',
        steps: [
          {
            stepIndex: 0,
            toolName: 'get_my_attendance',
            title: 'Get my attendance',
            description: 'Fetch today status and recent records',
            args: {}
          }
        ]
      };
    }

    if (/\blate\b.*\brequest/i.test(text)) {
      return {
        kind: 'READ',
        provider: 'built-in-planner',
        reply: 'Here are the late punch-in requests.',
        steps: [
          {
            stepIndex: 0,
            toolName: 'list_late_punch_requests',
            title: 'List late punch-in requests',
            description: 'Fetch pending/all late punch requests',
            args: { status: /\bpending\b/i.test(text) ? 'PENDING' : undefined }
          }
        ]
      };
    }

    const filter = /\babsent\b/i.test(text)
      ? 'absent'
      : /\bpresent\b/i.test(text)
        ? 'present'
        : /\blate\b/i.test(text)
          ? 'late'
          : 'all';
    return {
      kind: 'READ',
      provider: 'built-in-planner',
      reply: `Here is today's attendance overview (${filter}).`,
      steps: [
        {
          stepIndex: 0,
          toolName: 'get_today_attendance_overview',
          title: "Today's attendance overview",
          description: `Show ${filter} attendance records for today`,
          args: { filter }
        }
      ]
    };
  }

  if (/\bleave\b/i.test(text)) {
    if (!isAdmin) {
      return {
        kind: 'READ',
        provider: 'built-in-planner',
        reply: 'Here are your leave balances and leave history.',
        steps: [
          {
            stepIndex: 0,
            toolName: 'list_my_leave_history',
            title: 'My leave balances & history',
            description: 'Fetch leave types, balances, and requests',
            args: {}
          }
        ]
      };
    }
    const matchedEmp = findMentionedEmployees(text, ctx.employees)[0];
    if (/\bbalance\b/i.test(text) && matchedEmp) {
      return {
        kind: 'READ',
        provider: 'built-in-planner',
        reply: `Here is the leave balance for ${matchedEmp.firstName} ${matchedEmp.lastName}.`,
        steps: [
          {
            stepIndex: 0,
            toolName: 'get_leave_balance',
            title: 'Get employee leave balance',
            description: `Leave balance for ${matchedEmp.firstName} ${matchedEmp.lastName}`,
            args: { employeeId: matchedEmp.id }
          }
        ]
      };
    }
    return {
      kind: 'READ',
      provider: 'built-in-planner',
      reply: 'Here are the leave requests.',
      steps: [
        {
          stepIndex: 0,
          toolName: 'list_leave_requests',
          title: 'List leave requests',
          description: 'Fetch leave requests',
          args: {
            ...(matchedEmp ? { employeeName: `${matchedEmp.firstName} ${matchedEmp.lastName}` } : {}),
            ...(/\bpending\b/i.test(text) ? { status: 'PENDING' } : {})
          }
        }
      ]
    };
  }

  if (/\bpermission\b/i.test(text)) {
    if (!isAdmin) {
      return {
        kind: 'READ',
        provider: 'built-in-planner',
        reply: 'Here is your permission request history.',
        steps: [
          {
            stepIndex: 0,
            toolName: 'list_my_permission_history',
            title: 'My permission history',
            description: 'Fetch permission requests',
            args: {}
          }
        ]
      };
    }
    const matchedEmp = findMentionedEmployees(text, ctx.employees)[0];
    return {
      kind: 'READ',
      provider: 'built-in-planner',
      reply: 'Here are the permission requests.',
      steps: [
        {
          stepIndex: 0,
          toolName: 'list_permission_requests',
          title: 'List permission requests',
          description: 'Fetch permission requests',
          args: {
            ...(matchedEmp ? { employeeName: `${matchedEmp.firstName} ${matchedEmp.lastName}` } : {}),
            ...(/\bpending\b/i.test(text) ? { status: 'PENDING' } : {})
          }
        }
      ]
    };
  }

  if (/\bfollow[\s-]?up/i.test(text)) {
    return {
      kind: 'READ',
      provider: 'built-in-planner',
      reply: 'Here are the follow-ups.',
      steps: [
        {
          stepIndex: 0,
          toolName: isAdmin ? 'list_followups' : 'list_my_followups',
          title: 'List follow-ups',
          description: 'Fetch follow-up items',
          args: {
            overdueOnly: /\boverdue\b/i.test(text),
            upcomingOnly: /\bupcoming\b/i.test(text)
          }
        }
      ]
    };
  }

  if (/\breport\b|\bsummary\b|\bperformance\b|\bprogress\b/i.test(text)) {
    const proj = findMentionedProject(text, ctx.projects);
    if (!isAdmin) {
      const period = /\bdaily\b/i.test(text)
        ? 'daily'
        : /\bweekly\b/i.test(text)
          ? 'weekly'
          : 'monthly';
      return {
        kind: 'READ',
        provider: 'built-in-planner',
        reply: 'Here is your report.',
        steps: [
          {
            stepIndex: 0,
            toolName: 'generate_my_report',
            title: 'Generate my report',
            description: 'Generate personal performance or project report',
            args: {
              period,
              ...(proj ? { projectName: proj.name } : {})
            }
          }
        ]
      };
    }

    const emp = findMentionedEmployees(text, ctx.employees)[0];
    const reportType = proj
      ? 'project'
      : emp
        ? 'employee'
        : /\btask\b/i.test(text)
          ? 'task'
          : 'overview';
    return {
      kind: 'READ',
      provider: 'built-in-planner',
      reply: `Here is the ${reportType} report.`,
      steps: [
        {
          stepIndex: 0,
          toolName: 'generate_admin_report',
          title: `Generate ${reportType} report`,
          description: `Run ${reportType} report`,
          args: {
            reportType,
            ...(proj ? { projectId: proj.id } : {}),
            ...(emp ? { employeeId: emp.id } : {})
          }
        }
      ]
    };
  }

  if (/\btasks?\b/i.test(text)) {
    const proj = findMentionedProject(text, ctx.projects);
    const overdue = /\boverdue\b/i.test(text);
    const status = /\bcompleted\b/i.test(text)
      ? 'COMPLETED'
      : /\bpending\b|\btodo\b/i.test(text)
        ? 'TODO'
        : undefined;
    return {
      kind: 'READ',
      provider: 'built-in-planner',
      reply: overdue ? 'Here are the overdue tasks.' : 'Here are the matching tasks.',
      steps: [
        {
          stepIndex: 0,
          toolName: isAdmin ? 'list_tasks' : 'list_my_tasks',
          title: overdue ? 'List overdue tasks' : 'List tasks',
          description: 'Query tasks',
          args: {
            ...(proj ? { projectId: proj.id } : {}),
            ...(overdue ? { overdue: true } : {}),
            ...(status ? { status } : {})
          }
        }
      ]
    };
  }

  if (/\bprojects?\b/i.test(text)) {
    const proj = findMentionedProject(text, ctx.projects);
    if (isAdmin && proj) {
      return {
        kind: 'READ',
        provider: 'built-in-planner',
        reply: `Here are the details and progress for "${proj.name}".`,
        steps: [
          {
            stepIndex: 0,
            toolName: 'get_project_details',
            title: `Project details: ${proj.name}`,
            description: 'Fetch project report and team progress',
            args: { projectId: proj.id }
          }
        ]
      };
    }
    return {
      kind: 'READ',
      provider: 'built-in-planner',
      reply: isAdmin ? 'Here are the organization projects.' : 'Here are your assigned projects.',
      steps: [
        {
          stepIndex: 0,
          toolName: isAdmin ? 'list_projects' : 'list_my_projects',
          title: isAdmin ? 'List projects' : 'List my projects',
          description: 'Fetch projects',
          args: {}
        }
      ]
    };
  }

  if (isAdmin && /\bemployees?\b|\bstaff\b|\bteam\b/i.test(text)) {
    const emp = findMentionedEmployees(text, ctx.employees)[0];
    if (emp) {
      return {
        kind: 'READ',
        provider: 'built-in-planner',
        reply: `Here are the details for ${emp.firstName} ${emp.lastName}.`,
        steps: [
          {
            stepIndex: 0,
            toolName: 'get_employee_details',
            title: `Employee details: ${emp.firstName} ${emp.lastName}`,
            description: 'Fetch employee profile',
            args: { employeeId: emp.id }
          }
        ]
      };
    }
    return {
      kind: 'READ',
      provider: 'built-in-planner',
      reply: 'Here is the employee directory.',
      steps: [
        {
          stepIndex: 0,
          toolName: 'list_employees',
          title: 'List employees',
          description: 'Fetch active and inactive employees',
          args: {}
        }
      ]
    };
  }

  if (isAdmin && /\bdepartments?\b/i.test(text)) {
    return {
      kind: 'READ',
      provider: 'built-in-planner',
      reply: 'Here are the departments.',
      steps: [
        {
          stepIndex: 0,
          toolName: 'list_departments',
          title: 'List departments',
          description: 'Fetch all departments',
          args: {}
        }
      ]
    };
  }

  // 9. DIRECT ENTITY OR ANALYTICAL / GREETING / GENERAL PROMPT ANALYSIS
  const directProject = findMentionedProject(text, ctx.projects);
  if (directProject) {
    return isAdmin
      ? {
          kind: 'READ',
          provider: 'built-in-planner',
          reply: `Here is the live status and progress for "${directProject.name}".`,
          steps: [
            {
              stepIndex: 0,
              toolName: 'get_project_details',
              title: `Project details: ${directProject.name}`,
              description: 'Fetch live project metrics and team contribution',
              args: { projectId: directProject.id }
            }
          ]
        }
      : {
          kind: 'READ',
          provider: 'built-in-planner',
          reply: `Here is your progress on "${directProject.name}".`,
          steps: [
            {
              stepIndex: 0,
              toolName: 'generate_my_report',
              title: `My report: ${directProject.name}`,
              description: 'Fetch personal project report',
              args: { projectName: directProject.name }
            }
          ]
        };
  }

  if (isAdmin) {
    const directEmp = findMentionedEmployees(text, ctx.employees)[0];
    if (directEmp) {
      return {
        kind: 'READ',
        provider: 'built-in-planner',
        reply: `Here is the live profile and performance summary for ${directEmp.firstName} ${directEmp.lastName}.`,
        steps: [
          {
            stepIndex: 0,
            toolName: 'get_employee_details',
            title: `Employee details: ${directEmp.firstName} ${directEmp.lastName}`,
            description: 'Fetch employee details',
            args: { employeeId: directEmp.id }
          },
          {
            stepIndex: 1,
            toolName: 'generate_admin_report',
            title: `Performance report: ${directEmp.firstName} ${directEmp.lastName}`,
            description: 'Fetch monthly performance report',
            args: { reportType: 'employee', employeeId: directEmp.id, period: 'monthly' }
          }
        ]
      };
    }
  }

  // General workspace update, greeting, status check, or analytical prompt -> always query live DB
  const isConversationalOrOverview =
    /^(?:hi|hello|hey|good\s+(?:morning|afternoon|evening)|help|start|status|overview|dashboard|update|stats)\b/i.test(
      text
    ) ||
    /\b(?:overview|dashboard|update|status|what(?:'s| is)\s+(?:happening|pending|new)|how\s+many|what\s+can\s+you\s+do|focus|today|work|help)\b/i.test(
      text
    );

  if (isConversationalOrOverview || text.length >= 2) {
    if (isAdmin) {
      const sampleNames = ctx.employees.slice(0, 2).map((e) => e.firstName);
      const dynamicProjectPrompt =
        sampleNames.length >= 2
          ? `Create a new project called Customer Portal, assign ${sampleNames[0]} and ${sampleNames[1]}, create five tasks, and set the project status to active.`
          : 'Create a new project called Customer Portal, assign existing employees, create five tasks, and set the project status to active.';

      return {
        kind: 'READ',
        provider: 'built-in-planner',
        reply: `Analyzed your prompt ("${text.slice(0, 80)}"). Here is your live organization snapshot:`,
        steps: [
          {
            stepIndex: 0,
            toolName: 'generate_admin_report',
            title: 'Live organization snapshot',
            description: 'Fetch current employees, projects, tasks, attendance, and pending approvals',
            args: { reportType: 'overview' }
          }
        ],
        suggestedPrompts: [
          "Show today's attendance overview",
          'Show pending leave and permission requests',
          dynamicProjectPrompt,
          'Show overdue tasks'
        ]
      };
    }

    return {
      kind: 'READ',
      provider: 'built-in-planner',
      reply: `Analyzed your prompt ("${text.slice(0, 80)}"). Here is your live personal workspace snapshot:`,
      steps: [
        {
          stepIndex: 0,
          toolName: 'get_my_attendance',
          title: 'My attendance status',
          description: 'Fetch today punch status and cutoff info',
          args: {}
        },
        {
          stepIndex: 1,
          toolName: 'list_my_tasks',
          title: 'My tasks',
          description: 'Fetch assigned tasks',
          args: {}
        }
      ],
      suggestedPrompts: [
        'Show my assigned projects',
        'Show my overdue tasks',
        'Show my leave balances',
        'Generate my monthly performance report'
      ]
    };
  }

  return {
    kind: 'ANSWER',
    provider: 'built-in-planner',
    reply: isAdmin
      ? `Live workspace has ${ctx.employees.length} active employee(s) and ${ctx.projects.length} project(s). Ask anything about employees, projects, tasks, attendance, approvals, or reports.`
      : `You have ${ctx.projects.length} assigned project(s). Ask about your tasks, attendance, leaves, permissions, or reports.`,
    steps: []
  };
}

export async function planUserRequest(ctx: PlannerContext): Promise<PlannerDecision> {
  const llmResult = await tryExternalLlmPlanner(ctx);
  if (llmResult) return llmResult;

  const continued = buildClarificationForPendingHistory(ctx);
  if (continued) return continued;

  return runBuiltInRulePlanner(ctx);
}
