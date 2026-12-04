'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Archive, Pencil, Plus, Sparkles, UserMinus, Users } from 'lucide-react';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useRealtimeRefresh } from '@/hooks/useRealtime';
import { useToast } from '@/hooks/useToast';
import { employeeService } from '@/services/employeeService';
import { projectService } from '@/services/projectService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { PaginationMeta } from '@/types/api';
import type { EmployeeRecord } from '@/types/organization';
import type { Project, ProjectMember, ProjectStatus } from '@/types/project';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';

const projectSchema = z
  .object({
    code: z.string().trim().max(40).optional(),
    name: z.string().trim().min(2, 'Name required').max(160),
    description: z.string().trim().max(2000).optional(),
    status: z.enum(['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED']),
    startDate: z.string().min(1, 'Start date required'),
    endDate: z.string().optional()
  })
  .refine((v) => !v.endDate || v.endDate >= v.startDate, {
    path: ['endDate'],
    message: 'End date must be on or after start date'
  });

type ProjectFormValues = z.infer<typeof projectSchema>;

const statusTone: Record<ProjectStatus, 'indigo' | 'green' | 'amber' | 'purple' | 'slate'> = {
  PLANNED: 'purple',
  ACTIVE: 'green',
  ON_HOLD: 'amber',
  COMPLETED: 'indigo',
  ARCHIVED: 'slate'
};

export default function AdminProjectsPage() {
  const { showToast } = useToast();
  const initialRes = peekApiCache<Project[]>('/projects?page=1&limit=15');
  const hasInitialCache = Boolean(initialRes);
  const [projects, setProjects] = useState<Project[]>(initialRes?.data ?? []);
  const [meta, setMeta] = useState<PaginationMeta>(
    initialRes?.meta ?? {
      page: 1,
      limit: 15,
      total: 0,
      totalPages: 1
    }
  );
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | ''>('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(!hasInitialCache);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [createMemberIds, setCreateMemberIds] = useState<string[]>([]);

  const [memberModalProject, setMemberModalProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [selectedRole, setSelectedRole] = useState('MEMBER');
  const [assigningMembers, setAssigningMembers] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Project | null>(null);
  const [archiving, setArchiving] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting }
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      status: 'ACTIVE',
      startDate: new Date().toISOString().slice(0, 10)
    }
  });

  const loadProjects = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await projectService.list({
        search: debouncedSearch || undefined,
        status: statusFilter,
        page,
        limit: 15
      });
      setProjects(res.data);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load projects');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [debouncedSearch, statusFilter, page]);

  useEffect(() => {
    void loadProjects(hasInitialCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadProjects]);

  useRealtimeRefresh(['PROJECT', 'TASK'], () => {
    void loadProjects(true);
  });

  async function suggestNextProjectCode() {
    const fallbackCode = `PRJ-${String(meta.total + 1).padStart(4, '0')}`;
    try {
      const res = await projectService.getNextCode();
      setValue('code', res.data.code, { shouldValidate: true });
    } catch {
      setValue('code', fallbackCode, { shouldValidate: true });
    }
  }

  function openCreate() {
    setEditing(null);
    setFormError(null);
    setCreateMemberIds([]);
    const fallbackCode = `PRJ-${String(meta.total + 1).padStart(4, '0')}`;
    reset({
      code: fallbackCode,
      name: '',
      description: '',
      status: 'ACTIVE',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: ''
    });
    setModalOpen(true);
    void suggestNextProjectCode();
    if (employees.length === 0) {
      void employeeService
        .list({ status: 'ACTIVE', limit: 100 })
        .then((eRes) => setEmployees(eRes.data))
        .catch(() => {});
    }
  }

  function openEdit(project: Project) {
    setEditing(project);
    setFormError(null);
    setCreateMemberIds([]);
    reset({
      code: project.code,
      name: project.name,
      description: project.description ?? '',
      status: project.status,
      startDate: project.startDate.slice(0, 10),
      endDate: project.endDate ? project.endDate.slice(0, 10) : ''
    });
    setModalOpen(true);
  }

  async function onSubmit(values: ProjectFormValues) {
    setFormError(null);
    try {
      const trimmedCode = values.code?.trim().toUpperCase();
      const payload = {
        ...values,
        ...(trimmedCode ? { code: trimmedCode } : {}),
        description: values.description || null,
        endDate: values.endDate || null
      };
      if (editing) {
        await projectService.update(editing.id, payload);
        showToast({ title: 'Project Updated', message: values.name, tone: 'success' });
      } else {
        const createdRes = await projectService.create(payload);
        for (const empId of createMemberIds) {
          await projectService.addMember(createdRes.data.id, {
            employeeId: empId,
            projectRole: 'MEMBER'
          });
        }
        showToast({ title: 'Project Created', message: values.name, tone: 'success' });
      }
      setModalOpen(false);
      setCreateMemberIds([]);
      await loadProjects();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Failed to save project');
    }
  }

  const assignedMemberIdSet = useMemo(
    () => new Set(members.map((m) => m.employeeId)),
    [members]
  );

  const availableEmployees = useMemo(
    () => employees.filter((e) => !assignedMemberIdSet.has(e.id)),
    [employees, assignedMemberIdSet]
  );

  async function openMembers(project: Project) {
    setMemberModalProject(project);
    setMemberError(null);
    setSelectedEmpIds([]);
    setSelectedRole('MEMBER');
    try {
      const [mRes, eRes] = await Promise.all([
        projectService.listMembers(project.id),
        employeeService.list({ status: 'ACTIVE', limit: 100 })
      ]);
      setMembers(mRes.data);
      setEmployees(eRes.data);
    } catch (err) {
      setMemberError(err instanceof ApiClientError ? err.message : 'Failed to load members');
    }
  }

  function toggleMemberSelection(employeeId: string) {
    setSelectedEmpIds((prev) =>
      prev.includes(employeeId) ? prev.filter((id) => id !== employeeId) : [...prev, employeeId]
    );
  }

  function toggleCreateMemberSelection(employeeId: string) {
    setCreateMemberIds((prev) =>
      prev.includes(employeeId) ? prev.filter((id) => id !== employeeId) : [...prev, employeeId]
    );
  }

  async function handleAddMembers(e: React.FormEvent) {
    e.preventDefault();
    if (!memberModalProject || selectedEmpIds.length === 0) return;
    setMemberError(null);
    setAssigningMembers(true);
    try {
      const role = selectedRole.trim() || 'MEMBER';
      for (const empId of selectedEmpIds) {
        await projectService.addMember(memberModalProject.id, {
          employeeId: empId,
          projectRole: role
        });
      }
      const mRes = await projectService.listMembers(memberModalProject.id);
      setMembers(mRes.data);
      setSelectedEmpIds([]);
      await loadProjects();
    } catch (err) {
      setMemberError(err instanceof ApiClientError ? err.message : 'Failed to assign employees');
    } finally {
      setAssigningMembers(false);
    }
  }

  async function handleRemoveMember(employeeId: string) {
    if (!memberModalProject) return;
    setMemberError(null);
    try {
      await projectService.removeMember(memberModalProject.id, employeeId);
      const mRes = await projectService.listMembers(memberModalProject.id);
      setMembers(mRes.data);
      await loadProjects();
    } catch (err) {
      setMemberError(err instanceof ApiClientError ? err.message : 'Failed to remove member');
    }
  }

  async function handleConfirmArchive() {
    if (!archiveTarget) return;
    setError(null);
    setArchiving(true);
    try {
      await projectService.archive(archiveTarget.id);
      showToast({
        title: 'Project Archived',
        message: archiveTarget.name,
        tone: 'warning'
      });
      setArchiveTarget(null);
      await loadProjects();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to archive project');
    } finally {
      setArchiving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">Projects</h1>
          <p className="text-sm text-[#82747A]">
            Create projects, manage timelines, and assign team members.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          New Project
        </Button>
      </div>

      <ErrorAlert message={error} />

      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <SearchInput
            id="admin-project-search"
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search project code or name..."
            ariaLabel="Search projects by code or name"
            className="sm:col-span-2"
          />
          <Select
            id="admin-project-status-filter"
            aria-label="Filter projects by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as ProjectStatus | '');
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="PLANNED">Planned</option>
            <option value="ACTIVE">Active</option>
            <option value="ON_HOLD">On Hold</option>
            <option value="COMPLETED">Completed</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : projects.length === 0 ? (
          <EmptyState
            title="No projects found"
            description="Create a project and assign employees to begin tracking tasks."
            action={
              <Button size="sm" onClick={openCreate}>
                Create Project
              </Button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-[#E8DDD6] bg-[#F4E5E9] text-xs font-semibold uppercase text-[#641E32]">
                  <tr>
                    <th className="px-3 py-3">Project</th>
                    <th className="px-3 py-3">Schedule</th>
                    <th className="px-3 py-3">Team / Tasks</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DDD6]">
                  {projects.map((prj) => (
                    <tr key={prj.id} className="transition-colors hover:bg-[#FAF0F1]">
                      <td className="px-3 py-3">
                        <div className="font-medium text-[#30242A]">{prj.name}</div>
                        <div className="font-mono text-xs text-[#641E32]">{prj.code}</div>
                      </td>
                      <td className="px-3 py-3 text-xs text-[#82747A]">
                        {prj.startDate.slice(0, 10)} &rarr;{' '}
                        {prj.endDate ? prj.endDate.slice(0, 10) : 'Ongoing'}
                      </td>
                      <td className="px-3 py-3 text-xs text-[#30242A]">
                        {prj._count.members} members &middot; {prj._count.tasks} tasks
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={statusTone[prj.status]}>{prj.status}</Badge>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => openMembers(prj)}>
                            <Users className="h-3.5 w-3.5" />
                            Members
                          </Button>
                          <Button size="sm" variant="warning" onClick={() => openEdit(prj)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setArchiveTarget(prj)}
                            aria-label={`Archive ${prj.name}`}
                          >
                            <Archive className="h-3.5 w-3.5" />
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
        open={modalOpen}
        title={editing ? 'Edit Project' : 'Create Project'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          <ErrorAlert message={formError} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Input
                label="Project Code"
                placeholder="PRJ-0001 (auto-generated)"
                error={errors.code?.message}
                {...register('code')}
              />
              {!editing && (
                <button
                  type="button"
                  onClick={suggestNextProjectCode}
                  className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#641E32] hover:text-[#491526] hover:underline"
                >
                  <Sparkles className="h-3 w-3" /> Auto-generate code
                </button>
              )}
            </div>
            <Select label="Status" {...register('status')}>
              <option value="PLANNED">Planned</option>
              <option value="ACTIVE">Active</option>
              <option value="ON_HOLD">On Hold</option>
              <option value="COMPLETED">Completed</option>
              <option value="ARCHIVED">Archived</option>
            </Select>
          </div>
          <Input
            label="Project Name"
            placeholder="Core Platform Upgrade"
            error={errors.name?.message}
            {...register('name')}
          />
          <Input
            label="Description"
            placeholder="Scope and deliverables"
            error={errors.description?.message}
            {...register('description')}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Start Date"
              type="date"
              error={errors.startDate?.message}
              {...register('startDate')}
            />
            <Input
              label="End Date"
              type="date"
              error={errors.endDate?.message}
              {...register('endDate')}
            />
          </div>
          {!editing && employees.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#30242A]">
                  Assign Employees ({createMemberIds.length} selected)
                </span>
                <div className="flex gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCreateMemberIds(employees.map((e) => e.id))}
                    className="font-medium text-[#641E32] hover:underline"
                  >
                    Select All
                  </button>
                  {createMemberIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCreateMemberIds([])}
                      className="font-medium text-[#82747A] hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-[#E8DDD6] bg-[#F8F3EF] p-2">
                {employees.map((emp) => {
                  const checked = createMemberIds.includes(emp.id);
                  return (
                    <label
                      key={emp.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-[#FFFDFC]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCreateMemberSelection(emp.id)}
                        className="h-3.5 w-3.5 rounded border-[#E8DDD6] text-[#641E32] accent-[#641E32] focus:ring-[#8F344B]"
                      />
                      <span className="text-[#30242A]">
                        {emp.employeeCode} - {emp.firstName} {emp.lastName}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {editing ? 'Save Changes' : 'Create Project'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(memberModalProject)}
        title={`Project Team: ${memberModalProject?.name ?? ''}`}
        onClose={() => setMemberModalProject(null)}
      >
        <div className="space-y-4">
          <ErrorAlert message={memberError} />

          <form onSubmit={handleAddMembers} className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#30242A]">
                Select Employees ({selectedEmpIds.length} selected)
              </span>
              {availableEmployees.length > 0 && (
                <div className="flex gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSelectedEmpIds(availableEmployees.map((e) => e.id))}
                    className="font-medium text-[#641E32] hover:underline"
                  >
                    Select All
                  </button>
                  {selectedEmpIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedEmpIds([])}
                      className="font-medium text-[#82747A] hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-[#E8DDD6] bg-[#F8F3EF] p-2">
              {availableEmployees.length === 0 ? (
                <p className="py-2 text-center text-xs text-[#82747A]">
                  All active employees are already assigned to this project.
                </p>
              ) : (
                availableEmployees.map((emp) => {
                  const checked = selectedEmpIds.includes(emp.id);
                  return (
                    <label
                      key={emp.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-[#FFFDFC]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMemberSelection(emp.id)}
                        className="h-3.5 w-3.5 rounded border-[#E8DDD6] text-[#641E32] accent-[#641E32] focus:ring-[#8F344B]"
                      />
                      <span className="font-medium text-[#30242A]">
                        {emp.employeeCode} - {emp.firstName} {emp.lastName}
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <Input
                placeholder="Role (e.g. MEMBER, LEAD)"
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
              />
              <Button
                type="submit"
                loading={assigningMembers}
                disabled={selectedEmpIds.length === 0}
                className="sm:col-span-2"
              >
                {selectedEmpIds.length > 1
                  ? `Assign ${selectedEmpIds.length} Employees`
                  : 'Assign Employee'}
              </Button>
            </div>
          </form>

          <div className="divide-y divide-[#E8DDD6] border-t border-[#E8DDD6]">
            {members.length === 0 ? (
              <p className="py-4 text-center text-xs text-[#82747A]">
                No employees assigned to this project yet.
              </p>
            ) : (
              members.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <p className="font-medium text-[#30242A]">
                      {m.employee.firstName} {m.employee.lastName}
                    </p>
                    <p className="text-xs text-[#82747A]">
                      {m.employee.employeeCode} &middot; {m.projectRole}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleRemoveMember(m.employeeId)}
                  >
                    <UserMinus className="h-4 w-4 text-[#B91C1C]" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive Project"
        message={`Archive project "${archiveTarget?.name ?? ''}"? Archived projects remain readable in historical records.`}
        confirmLabel="Yes, Archive"
        tone="danger"
        loading={archiving}
        onConfirm={handleConfirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
