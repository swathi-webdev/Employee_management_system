'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { History, Plus, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useRealtimeRefresh } from '@/hooks/useRealtime';
import { useToast } from '@/hooks/useToast';
import { employeeService } from '@/services/employeeService';
import { projectService } from '@/services/projectService';
import { taskService } from '@/services/taskService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { PaginationMeta } from '@/types/api';
import type { EmployeeRecord } from '@/types/organization';
import type { Project, ProjectMember } from '@/types/project';
import type {
  TaskItem,
  TaskPriority,
  TaskStatus,
  TaskStatusHistoryItem
} from '@/types/task';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal, type ModalOriginRect } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';

interface TaskDraft {
  key: string;
  projectId: string;
  title: string;
  extraTitles: string[];
  description: string;
  assigneeIds: string[];
  priority: TaskPriority;
  startDate: string;
  dueDate: string;
}

function makeDraft(overrides?: Partial<TaskDraft>): TaskDraft {
  const today = new Date().toISOString().slice(0, 10);
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    projectId: overrides?.projectId ?? '',
    title: overrides?.title ?? '',
    extraTitles: overrides?.extraTitles ?? [],
    description: overrides?.description ?? '',
    assigneeIds: overrides?.assigneeIds ?? [],
    priority: overrides?.priority ?? 'MEDIUM',
    startDate: overrides?.startDate ?? today,
    dueDate: overrides?.dueDate ?? today
  };
}

function resolveDraftTitles(draft: TaskDraft): string[] {
  const lines = draft.extraTitles.map((t) => t.trim()).filter(Boolean);
  const current = draft.title.trim();
  if (current) {
    lines.push(current);
  }
  return lines;
}

const statusTone: Record<TaskStatus, 'slate' | 'indigo' | 'purple' | 'green' | 'amber' | 'red'> = {
  TODO: 'slate',
  IN_PROGRESS: 'indigo',
  PENDING_REVIEW: 'purple',
  COMPLETED: 'green',
  ON_HOLD: 'amber',
  REJECTED: 'red'
};

const priorityTone: Record<TaskPriority, 'slate' | 'indigo' | 'amber' | 'red'> = {
  LOW: 'slate',
  MEDIUM: 'indigo',
  HIGH: 'amber',
  CRITICAL: 'red'
};

export function TaskWorkspace({ mode }: { mode: 'ADMIN' | 'EMPLOYEE' }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const searchParams = useSearchParams();
  const initialProjectId = searchParams.get('projectId') ?? '';

  const initialTasksRes = !initialProjectId
    ? peekApiCache<TaskItem[]>('/tasks?page=1&limit=15')
    : null;
  const initialProjectsRes = peekApiCache<Project[]>('/projects?limit=100');
  const initialEmpsRes =
    mode === 'ADMIN' ? peekApiCache<EmployeeRecord[]>('/employees?status=ACTIVE&limit=100') : null;
  const hasInitialCache = Boolean(
    initialTasksRes && initialProjectsRes && (mode !== 'ADMIN' || initialEmpsRes)
  );

  const [tasks, setTasks] = useState<TaskItem[]>(initialTasksRes?.data ?? []);
  const [projects, setProjects] = useState<Project[]>(initialProjectsRes?.data ?? []);
  const [activeEmployees, setActiveEmployees] = useState<EmployeeRecord[]>(
    initialEmpsRes?.data ?? []
  );
  const [projectMembers, setProjectMembers] = useState<ProjectMember[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>(
    initialTasksRes?.meta ?? {
      page: 1,
      limit: 15,
      total: 0,
      totalPages: 1
    }
  );

  const [projectFilter, setProjectFilter] = useState(initialProjectId);
  const [statusFilter, setStatusFilter] = useState<TaskStatus | ''>('');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | ''>('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(!hasInitialCache);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [drafts, setDrafts] = useState<TaskDraft[]>(() => [
    makeDraft({ projectId: initialProjectId })
  ]);
  const [creatingTasks, setCreatingTasks] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [detailTask, setDetailTask] = useState<TaskItem | null>(null);
  const [detailOriginRect, setDetailOriginRect] = useState<ModalOriginRect | null>(null);
  const [history, setHistory] = useState<TaskStatusHistoryItem[]>([]);
  const [statusRemarks, setStatusRemarks] = useState('');
  const [detailError, setDetailError] = useState<string | null>(null);

  const primaryProjectId = drafts[0]?.projectId ?? '';

  const employeeSelfLabel = user?.employee
    ? `${user.employee.employeeCode} - ${user.employee.firstName} ${user.employee.lastName}`
    : (user?.email ?? 'Current Employee');

  const assigneeOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const m of projectMembers) {
      map.set(m.employeeId, {
        id: m.employeeId,
        label: `${m.employee.employeeCode} - ${m.employee.firstName} ${m.employee.lastName}`
      });
    }
    for (const emp of activeEmployees) {
      if (!map.has(emp.id)) {
        map.set(emp.id, {
          id: emp.id,
          label: `${emp.employeeCode} - ${emp.firstName} ${emp.lastName}`
        });
      }
    }
    return Array.from(map.values());
  }, [projectMembers, activeEmployees]);

  const loadTasksAndProjects = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [taskRes, projectRes, empRes] = await Promise.all([
        taskService.list({
          projectId: projectFilter || undefined,
          status: statusFilter,
          priority: priorityFilter,
          search: debouncedSearch || undefined,
          page,
          limit: 15
        }),
        projectService.list({ limit: 100 }),
        mode === 'ADMIN'
          ? employeeService.list({ status: 'ACTIVE', limit: 100 })
          : Promise.resolve(null)
      ]);
      setTasks(taskRes.data);
      if (taskRes.meta) setMeta(taskRes.meta);
      setProjects(projectRes.data);
      if (empRes) setActiveEmployees(empRes.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load tasks');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [mode, projectFilter, statusFilter, priorityFilter, debouncedSearch, page]);

  useEffect(() => {
    void loadTasksAndProjects(hasInitialCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadTasksAndProjects]);

  useRealtimeRefresh(['TASK', 'PROJECT'], () => {
    void loadTasksAndProjects(true);
  });

  useEffect(() => {
    if (!primaryProjectId) {
      setProjectMembers([]);
      return;
    }
    projectService
      .listMembers(primaryProjectId)
      .then((res) => setProjectMembers(res.data))
      .catch(() => setProjectMembers([]));
  }, [primaryProjectId]);

  function openCreateModal(seed?: { projectId?: string; assigneeId?: string }) {
    setFormError(null);
    const defaultProjectId = seed?.projectId ?? projectFilter ?? projects[0]?.id ?? '';
    setDrafts([
      makeDraft({
        projectId: defaultProjectId,
        assigneeIds: mode === 'ADMIN' && seed?.assigneeId ? [seed.assigneeId] : []
      })
    ]);
    setCreateOpen(true);
  }

  function addDraftRow() {
    setDrafts((prev) => {
      const last = prev[prev.length - 1];
      return [
        ...prev,
        makeDraft({
          projectId: last?.projectId ?? projectFilter ?? projects[0]?.id ?? '',
          assigneeIds: last?.assigneeIds ?? [],
          priority: last?.priority ?? 'MEDIUM',
          startDate: last?.startDate,
          dueDate: last?.dueDate
        })
      ];
    });
  }

  function updateDraft(key: string, patch: Partial<TaskDraft>) {
    setDrafts((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function addTaskTitleLine(key: string) {
    setDrafts((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        const trimmed = item.title.trim();
        if (!trimmed) return item;
        return {
          ...item,
          title: '',
          extraTitles: [...item.extraTitles, trimmed]
        };
      })
    );
  }

  function removeTaskTitleLine(key: string, index: number) {
    setDrafts((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        return {
          ...item,
          extraTitles: item.extraTitles.filter((_, idx) => idx !== index)
        };
      })
    );
  }

  function toggleDraftAssignee(key: string, employeeId: string) {
    setDrafts((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        const exists = item.assigneeIds.includes(employeeId);
        return {
          ...item,
          assigneeIds: exists
            ? item.assigneeIds.filter((id) => id !== employeeId)
            : [...item.assigneeIds, employeeId]
        };
      })
    );
  }

  function removeDraft(key: string) {
    setDrafts((prev) => (prev.length <= 1 ? prev : prev.filter((item) => item.key !== key)));
  }

  const totalTasksToCreate = useMemo(
    () =>
      drafts.reduce((sum, d) => {
        const titleCount = Math.max(1, resolveDraftTitles(d).length);
        const assigneeCount = mode === 'ADMIN' ? Math.max(1, d.assigneeIds.length) : 1;
        return sum + titleCount * assigneeCount;
      }, 0),
    [drafts, mode]
  );

  async function onCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const prepared: Array<{ draft: TaskDraft; titles: string[]; targets: Array<string | null> }> =
      [];

    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i]!;
      const label = drafts.length > 1 ? `Group #${i + 1}: ` : '';
      if (!d.projectId) {
        setFormError(`${label}Please select a project.`);
        return;
      }
      const titles = resolveDraftTitles(d);
      if (titles.length === 0 || titles.some((t) => t.length < 2)) {
        setFormError(`${label}Each task title must be at least 2 characters.`);
        return;
      }
      if (!d.startDate || !d.dueDate || d.dueDate < d.startDate) {
        setFormError(`${label}Due date must be on or after start date.`);
        return;
      }
      const targets: Array<string | null> =
        mode === 'ADMIN' ? (d.assigneeIds.length > 0 ? d.assigneeIds : [null]) : [null];
      prepared.push({ draft: d, titles, targets });
    }

    setCreatingTasks(true);
    try {
      for (const item of prepared) {
        for (const title of item.titles) {
          for (const assigneeId of item.targets) {
            await taskService.create({
              projectId: item.draft.projectId,
              title,
              description: item.draft.description.trim() || null,
              assigneeId,
              priority: item.draft.priority,
              status: 'TODO',
              startDate: item.draft.startDate,
              dueDate: item.draft.dueDate
            });
          }
        }
      }
      setCreateOpen(false);
      setDrafts([makeDraft({ projectId: projectFilter || '' })]);
      showToast({
        title: totalTasksToCreate > 1 ? 'Tasks Created' : 'Task Created',
        message: 'Task list has been updated.',
        tone: 'success'
      });
      await loadTasksAndProjects();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Failed to create task');
    } finally {
      setCreatingTasks(false);
    }
  }

  async function openTaskDetail(task: TaskItem, sourceEl?: HTMLElement | null) {
    if (sourceEl) {
      const r = sourceEl.getBoundingClientRect();
      setDetailOriginRect({ left: r.left, top: r.top, width: r.width, height: r.height });
    } else {
      setDetailOriginRect(null);
    }
    setDetailTask(task);
    setDetailError(null);
    setStatusRemarks('');
    try {
      const hRes = await taskService.listHistory(task.id);
      setHistory(hRes.data);
    } catch (err) {
      setDetailError(err instanceof ApiClientError ? err.message : 'Failed to load task details');
    }
  }

  async function handleStatusChange(newStatus: TaskStatus) {
    if (!detailTask) return;
    setDetailError(null);
    try {
      const res = await taskService.updateStatus(detailTask.id, {
        status: newStatus,
        remarks: statusRemarks || null
      });
      setDetailTask(res.data);
      setStatusRemarks('');
      showToast({
        title: 'Task Status Updated',
        message: `Moved to ${newStatus}`,
        tone: 'success'
      });
      const hRes = await taskService.listHistory(detailTask.id);
      setHistory(hRes.data);
      await loadTasksAndProjects();
    } catch (err) {
      setDetailError(err instanceof ApiClientError ? err.message : 'Failed to update status');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">
            {mode === 'ADMIN' ? 'All-Project Task Monitoring' : 'My Project Tasks'}
          </h1>
          <p className="text-sm text-[#82747A]">
            {mode === 'ADMIN'
              ? 'Monitor tasks, priorities, and status history across all projects.'
              : 'Create and update tasks inside your assigned projects throughout the day.'}
          </p>
        </div>
        <Button onClick={() => openCreateModal()}>
          <Plus className="h-4 w-4" />
          New Task
        </Button>
      </div>

      <ErrorAlert message={error} />

      <Card>
        <div className="mb-4 grid gap-3 md:grid-cols-4">
          <SearchInput
            id="task-search"
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search tasks..."
            ariaLabel="Search tasks"
          />
          <Select
            id="task-project-filter"
            aria-label="Filter tasks by project"
            value={projectFilter}
            onChange={(e) => {
              setProjectFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} - {p.name}
              </option>
            ))}
          </Select>
          <Select
            id="task-status-filter"
            aria-label="Filter tasks by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as TaskStatus | '');
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="TODO">To Do</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="PENDING_REVIEW">Pending Review</option>
            <option value="COMPLETED">Completed</option>
            <option value="ON_HOLD">On Hold</option>
            <option value="REJECTED">Rejected</option>
          </Select>
          <Select
            id="task-priority-filter"
            aria-label="Filter tasks by priority"
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value as TaskPriority | '');
              setPage(1);
            }}
          >
            <option value="">All Priorities</option>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="CRITICAL">Critical</option>
          </Select>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : tasks.length === 0 ? (
          <EmptyState
            title="No tasks found"
            description="Create a task in an assigned project or adjust your filters."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-[#E8DDD6] bg-[#F4E5E9] text-xs font-semibold uppercase text-[#641E32]">
                  <tr>
                    <th className="px-3 py-3">Task</th>
                    <th className="px-3 py-3">Project</th>
                    <th className="px-3 py-3">Assignee</th>
                    <th className="px-3 py-3">Priority</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Due Date</th>
                    <th className="px-3 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DDD6]">
                  {tasks.map((task) => (
                    <tr key={task.id} className="transition-colors hover:bg-[#FAF0F1]">
                      <td className="px-3 py-3">
                        <div className="font-medium text-[#30242A]">{task.title}</div>
                      </td>
                      <td className="px-3 py-3 text-xs font-medium text-[#641E32]">
                        {task.project.code}
                      </td>
                      <td className="px-3 py-3 text-xs text-[#30242A]">
                        {task.assignee
                          ? `${task.assignee.employeeCode} - ${task.assignee.firstName} ${task.assignee.lastName}`
                          : 'Unassigned'}
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={priorityTone[task.priority]}>{task.priority}</Badge>
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={statusTone[task.status]}>{task.status}</Badge>
                      </td>
                      <td className="px-3 py-3 text-xs text-[#82747A]">
                        {task.dueDate.slice(0, 10)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            title="Add another task to this project"
                            aria-label={`Add task to ${task.project.code}`}
                            onClick={() =>
                              openCreateModal({
                                projectId: task.projectId,
                                assigneeId: task.assignee?.id ?? ''
                              })
                            }
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={(e) =>
                              openTaskDetail(task, e.currentTarget.closest('tr') ?? e.currentTarget)
                            }
                          >
                            Open
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              total={meta.total}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>

      <Modal
        open={createOpen}
        title={totalTasksToCreate > 1 ? `Create Tasks (${totalTasksToCreate})` : 'Create Task'}
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={onCreateSubmit} className="space-y-4">
          <ErrorAlert message={formError} />
          <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
            {drafts.map((draft, idx) => (
              <div
                key={draft.key}
                className="space-y-3 rounded-xl border border-[#E8DDD6] bg-[#F8F3EF] p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[#641E32]">
                    Task {drafts.length > 1 ? `#${idx + 1}` : 'Details'}
                  </span>
                  {drafts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeDraft(draft.key)}
                      aria-label={`Remove task ${idx + 1}`}
                      className="rounded-md p-1 text-[#82747A] transition hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <Select
                  label="Project"
                  value={draft.projectId}
                  onChange={(e) => updateDraft(draft.key, { projectId: e.target.value })}
                >
                  <option value="">Select project...</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} - {p.name}
                    </option>
                  ))}
                </Select>

                <div className="space-y-2">
                  <label className="block space-y-1">
                    <span className="block text-xs font-medium text-[#30242A]">Task Title</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Implement API endpoint"
                        value={draft.title}
                        onChange={(e) => updateDraft(draft.key, { title: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addTaskTitleLine(draft.key);
                          }
                        }}
                        className="w-full rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] px-3 py-2 text-sm text-[#30242A] placeholder-[#82747A]/80 transition focus:border-[#8F344B] focus:outline-none focus:ring-2 focus:ring-[#F4E5E9]"
                      />
                      <button
                        type="button"
                        onClick={() => addTaskTitleLine(draft.key)}
                        title="Add task title line"
                        aria-label="Add task title line"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#641E32] text-white transition hover:bg-[#491526]"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </label>

                  {draft.extraTitles.length > 0 && (
                    <ol className="space-y-1.5 rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] p-2.5">
                      {draft.extraTitles.map((lineTitle, lineIdx) => (
                        <li
                          key={`${lineIdx}-${lineTitle}`}
                          className="flex items-center justify-between gap-2 rounded-md bg-[#F8F3EF] px-2.5 py-1.5 text-xs text-[#30242A]"
                        >
                          <span className="min-w-0 flex-1 break-words">
                            <span className="mr-1.5 font-semibold text-[#641E32]">
                              {lineIdx + 1}.
                            </span>
                            {lineTitle}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeTaskTitleLine(draft.key, lineIdx)}
                            aria-label={`Remove task line ${lineIdx + 1}`}
                            className="shrink-0 rounded p-0.5 text-[#82747A] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                <Input
                  label="Description"
                  placeholder="Task details..."
                  value={draft.description}
                  onChange={(e) => updateDraft(draft.key, { description: e.target.value })}
                />

                {mode === 'ADMIN' ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#30242A]">
                        Assignees ({draft.assigneeIds.length} selected)
                      </span>
                      {assigneeOptions.length > 0 && (
                        <div className="flex gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft(draft.key, {
                                assigneeIds: assigneeOptions.map((opt) => opt.id)
                              })
                            }
                            className="font-medium text-[#641E32] hover:underline"
                          >
                            Select All
                          </button>
                          {draft.assigneeIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => updateDraft(draft.key, { assigneeIds: [] })}
                              className="font-medium text-[#82747A] hover:underline"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] p-2">
                      {assigneeOptions.length === 0 ? (
                        <p className="py-1 text-center text-xs text-[#82747A]">
                          No active employees available.
                        </p>
                      ) : (
                        assigneeOptions.map((opt) => {
                          const checked = draft.assigneeIds.includes(opt.id);
                          return (
                            <label
                              key={opt.id}
                              className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-[#FAF0F1]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleDraftAssignee(draft.key, opt.id)}
                                className="h-3.5 w-3.5 rounded border-[#E8DDD6] text-[#641E32] accent-[#641E32] focus:ring-[#8F344B]"
                              />
                              <span className="text-[#30242A]">{opt.label}</span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                ) : (
                  <Input label="Assignee" value={employeeSelfLabel} readOnly disabled />
                )}

                <div className="grid gap-3 sm:grid-cols-3">
                  <Select
                    label="Priority"
                    value={draft.priority}
                    onChange={(e) =>
                      updateDraft(draft.key, { priority: e.target.value as TaskPriority })
                    }
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="CRITICAL">Critical</option>
                  </Select>
                  <Input
                    label="Start Date"
                    type="date"
                    value={draft.startDate}
                    onChange={(e) => updateDraft(draft.key, { startDate: e.target.value })}
                  />
                  <Input
                    label="Due Date"
                    type="date"
                    value={draft.dueDate}
                    onChange={(e) => updateDraft(draft.key, { dueDate: e.target.value })}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E8DDD6] pt-3">
            <Button type="button" size="sm" variant="secondary" onClick={addDraftRow}>
              <Plus className="h-4 w-4" />
              Add More Task
            </Button>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={creatingTasks}>
                {totalTasksToCreate > 1 ? `Create ${totalTasksToCreate} Tasks` : 'Create Task'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(detailTask)}
        title={detailTask?.title ?? 'Task Details'}
        originRect={detailOriginRect}
        onClose={() => setDetailTask(null)}
      >
        {detailTask && (
          <div className="space-y-5">
            <ErrorAlert message={detailError} />
            <div className="rounded-lg border border-[#E8DDD6] bg-[#F8F3EF] p-3 text-xs text-[#82747A]">
              <p>
                <strong className="text-[#30242A]">Project:</strong> {detailTask.project.code} -{' '}
                {detailTask.project.name}
              </p>
              <p className="mt-1">
                <strong className="text-[#30242A]">Assignee:</strong>{' '}
                {detailTask.assignee
                  ? `${detailTask.assignee.employeeCode} - ${detailTask.assignee.firstName} ${detailTask.assignee.lastName}`
                  : 'Unassigned'}
              </p>
              <p className="mt-1">
                <strong className="text-[#30242A]">Description:</strong>{' '}
                {detailTask.description ?? 'None'}
              </p>
              {detailTask.completedAt && (
                <p className="mt-1 text-[#15803D]">
                  Completed at: {new Date(detailTask.completedAt).toLocaleString()}
                </p>
              )}
            </div>

            <div className="space-y-2 border-t border-[#E8DDD6] pt-3">
              <p className="text-xs font-semibold uppercase text-[#82747A]">Update Status</p>
              <Input
                placeholder="Optional transition remarks..."
                value={statusRemarks}
                onChange={(e) => setStatusRemarks(e.target.value)}
              />
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    'TODO',
                    'IN_PROGRESS',
                    'PENDING_REVIEW',
                    'COMPLETED',
                    'ON_HOLD',
                    'REJECTED'
                  ] as TaskStatus[]
                ).map((st) => {
                  const activeVariant =
                    st === 'REJECTED'
                      ? 'danger'
                      : st === 'ON_HOLD'
                        ? 'warning'
                        : st === 'COMPLETED'
                          ? 'success'
                          : 'primary';
                  return (
                    <Button
                      key={st}
                      size="sm"
                      variant={detailTask.status === st ? activeVariant : 'outline'}
                      onClick={() => handleStatusChange(st)}
                    >
                      {st}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 border-t border-[#E8DDD6] pt-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-[#82747A]">
                <History className="h-3.5 w-3.5 text-[#641E32]" />
                Status History
              </div>
              <div className="max-h-36 space-y-1.5 overflow-y-auto text-xs">
                {history.map((h) => (
                  <div key={h.id} className="flex justify-between rounded bg-[#F8F3EF] px-2.5 py-1.5">
                    <span>
                      {h.fromStatus ? `${h.fromStatus} -> ` : ''}
                      <strong>{h.toStatus}</strong>
                      {h.remarks ? ` (${h.remarks})` : ''}
                    </span>
                    <span className="text-[#82747A]">
                      {new Date(h.changedAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
