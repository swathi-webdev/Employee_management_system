'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus } from 'lucide-react';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useRealtimeRefresh } from '@/hooks/useRealtime';
import { useToast } from '@/hooks/useToast';
import { employeeService } from '@/services/employeeService';
import { followupService } from '@/services/followupService';
import { projectService } from '@/services/projectService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { FollowupItem, FollowupStatus } from '@/types/followup';
import type { EmployeeRecord } from '@/types/organization';
import type { Project } from '@/types/project';
import type { TaskPriority } from '@/types/task';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal, type ModalOriginRect } from '@/components/ui/Modal';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';

const createSchema = z.object({
  projectId: z.string().uuid('Select a project'),
  assigneeId: z.string().optional(),
  title: z.string().trim().min(2, 'Title required').max(200),
  description: z.string().trim().max(2000).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  dueDate: z.string().min(1, 'Due date required'),
  remarks: z.string().trim().max(1000).optional()
});

type CreateFormValues = z.infer<typeof createSchema>;

const statusTone: Record<FollowupStatus, 'indigo' | 'purple' | 'amber' | 'green' | 'slate'> = {
  OPEN: 'purple',
  IN_PROGRESS: 'indigo',
  WAITING: 'amber',
  COMPLETED: 'green',
  CANCELLED: 'slate'
};

export function FollowupWorkspace({ mode }: { mode: 'ADMIN' | 'EMPLOYEE' }) {
  const { showToast } = useToast();
  const initialFollowups = peekApiCache<FollowupItem[]>('/followups?limit=40')?.data;
  const initialProjects = peekApiCache<Project[]>('/projects?limit=100')?.data;
  const initialEmps =
    mode === 'ADMIN'
      ? peekApiCache<EmployeeRecord[]>('/employees?status=ACTIVE&limit=100')?.data
      : undefined;
  const hasInitialCache = Boolean(
    initialFollowups && initialProjects && (mode !== 'ADMIN' || initialEmps)
  );

  const [followups, setFollowups] = useState<FollowupItem[]>(initialFollowups ?? []);
  const [projects, setProjects] = useState<Project[]>(initialProjects ?? []);
  const [employees, setEmployees] = useState<EmployeeRecord[]>(initialEmps ?? []);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [statusFilter, setStatusFilter] = useState<FollowupStatus | ''>('');
  const [loading, setLoading] = useState(!hasInitialCache);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<FollowupItem | null>(null);
  const [editOriginRect, setEditOriginRect] = useState<ModalOriginRect | null>(null);
  const [editStatus, setEditStatus] = useState<FollowupStatus>('OPEN');
  const [editRemarks, setEditRemarks] = useState('');

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting }
  } = useForm<CreateFormValues>({
    resolver: zodResolver(createSchema),
    defaultValues: {
      priority: 'MEDIUM',
      dueDate: new Date().toISOString().slice(0, 10)
    }
  });

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [fRes, pRes] = await Promise.all([
        followupService.list({
          search: debouncedSearch || undefined,
          status: statusFilter,
          limit: 40
        }),
        projectService.list({ limit: 100 })
      ]);
      setFollowups(fRes.data);
      setProjects(pRes.data);

      if (mode === 'ADMIN') {
        const eRes = await employeeService.list({ status: 'ACTIVE', limit: 100 });
        setEmployees(eRes.data);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load follow-ups');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [mode, debouncedSearch, statusFilter]);

  useEffect(() => {
    void loadData(hasInitialCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadData]);

  useRealtimeRefresh(['FOLLOWUP', 'PROJECT'], () => {
    void loadData(true);
  });

  async function onCreateSubmit(values: CreateFormValues) {
    setFormError(null);
    if (mode === 'ADMIN' && !values.assigneeId) {
      setFormError('Please select an assignee.');
      return;
    }

    try {
      await followupService.create({
        projectId: values.projectId,
        ...(mode === 'ADMIN' && values.assigneeId ? { assigneeId: values.assigneeId } : {}),
        title: values.title,
        priority: values.priority,
        dueDate: values.dueDate,
        description: values.description || null,
        remarks: values.remarks || null
      });
      setCreateOpen(false);
      reset();
      showToast({
        title: 'Follow-up Created',
        message: values.title,
        tone: 'success'
      });
      await loadData();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Failed to create follow-up');
    }
  }

  function openUpdate(item: FollowupItem, sourceEl?: HTMLElement | null) {
    if (sourceEl) {
      const r = sourceEl.getBoundingClientRect();
      setEditOriginRect({ left: r.left, top: r.top, width: r.width, height: r.height });
    } else {
      setEditOriginRect(null);
    }
    setEditingItem(item);
    setEditStatus(item.status);
    setEditRemarks(item.remarks ?? '');
    setFormError(null);
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editingItem) return;
    setFormError(null);
    try {
      await followupService.update(editingItem.id, {
        status: editStatus,
        remarks: editRemarks || null
      });
      setEditingItem(null);
      showToast({
        title: 'Follow-up Updated',
        message: `Status set to ${editStatus}`,
        tone: 'success'
      });
      await loadData();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Failed to update follow-up');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">
            {mode === 'ADMIN' ? 'Follow-up Management' : 'Assigned Follow-ups'}
          </h1>
          <p className="text-sm text-[#82747A]">
            {mode === 'ADMIN'
              ? 'Create and assign project follow-ups with due dates and priority.'
              : 'Update progress status and remarks on your assigned follow-ups.'}
          </p>
        </div>
        <Button
          onClick={() => {
            setFormError(null);
            setCreateOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          New Follow-up
        </Button>
      </div>

      <ErrorAlert message={error} />

      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <SearchInput
            id="followup-search"
            value={search}
            onChange={setSearch}
            placeholder="Search follow-ups or remarks..."
            ariaLabel="Search follow-ups or remarks"
            className="sm:col-span-2"
          />
          <Select
            id="followup-status-filter"
            aria-label="Filter follow-ups by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as FollowupStatus | '')}
          >
            <option value="">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="WAITING">Waiting</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </Select>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : followups.length === 0 ? (
          <EmptyState
            title="No follow-ups found"
            description="Follow-up action items linked to projects will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-[#E8DDD6] bg-[#F4E5E9] text-xs font-semibold uppercase text-[#641E32]">
                <tr>
                  <th className="px-3 py-2.5">Follow-up</th>
                  <th className="px-3 py-2.5">Project</th>
                  <th className="px-3 py-2.5">Assignee</th>
                  <th className="px-3 py-2.5">Priority</th>
                  <th className="px-3 py-2.5">Due Date</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DDD6]">
                {followups.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-[#FAF0F1]">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-[#30242A]">{item.title}</div>
                      {item.remarks && (
                        <div className="text-xs text-[#82747A]">Remarks: {item.remarks}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs font-medium text-[#641E32]">
                      {item.project.code}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[#30242A]">
                      {item.assignee.firstName} {item.assignee.lastName}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={item.priority === 'CRITICAL' ? 'red' : 'indigo'}>
                        {item.priority as TaskPriority}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[#82747A]">
                      {item.dueDate.slice(0, 10)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={statusTone[item.status]}>{item.status}</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Button
                        size="sm"
                        variant="warning"
                        onClick={(e) =>
                          openUpdate(item, e.currentTarget.closest('tr') ?? e.currentTarget)
                        }
                      >
                        Update
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={createOpen}
        title={mode === 'ADMIN' ? 'Assign Follow-up' : 'Create Follow-up'}
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleSubmit(onCreateSubmit)} className="space-y-3.5">
          <ErrorAlert message={formError} />
          <Select label="Project" error={errors.projectId?.message} {...register('projectId')}>
            <option value="">Select project...</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} - {p.name}
              </option>
            ))}
          </Select>
          {mode === 'ADMIN' ? (
            <Select label="Assignee" error={errors.assigneeId?.message} {...register('assigneeId')}>
              <option value="">Select employee...</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode} - {e.firstName} {e.lastName}
                </option>
              ))}
            </Select>
          ) : (
            <p className="rounded-lg border border-[#E8DDD6] bg-[#F4E5E9] px-3 py-2 text-xs text-[#641E32]">
              Assigned automatically to your account within your project. Admins will be notified.
            </p>
          )}
          <Input
            label="Title"
            placeholder="Client deployment sign-off"
            error={errors.title?.message}
            {...register('title')}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Priority" {...register('priority')}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </Select>
            <Input
              label="Due Date"
              type="date"
              error={errors.dueDate?.message}
              {...register('dueDate')}
            />
          </div>
          <Input label="Initial Remarks" {...register('remarks')} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {mode === 'ADMIN' ? 'Assign Follow-up' : 'Create Follow-up'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editingItem)}
        title={`Update Follow-up: ${editingItem?.title ?? ''}`}
        originRect={editOriginRect}
        onClose={() => setEditingItem(null)}
      >
        <form onSubmit={handleUpdate} className="space-y-4">
          <ErrorAlert message={formError} />
          <Select
            label="Status"
            value={editStatus}
            onChange={(e) => setEditStatus(e.target.value as FollowupStatus)}
          >
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="WAITING">Waiting</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </Select>
          <Input
            label="Remarks"
            value={editRemarks}
            onChange={(e) => setEditRemarks(e.target.value)}
            placeholder="Progress notes..."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditingItem(null)}>
              Cancel
            </Button>
            <Button type="submit">Save Update</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
