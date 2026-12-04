'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useToast } from '@/hooks/useToast';
import { departmentService } from '@/services/departmentService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { PaginationMeta } from '@/types/api';
import type { Department } from '@/types/organization';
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

const departmentSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  code: z
    .string()
    .trim()
    .min(2, 'Code must be at least 2 characters')
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, 'Letters, numbers, - and _ only'),
  description: z.string().trim().max(500).optional()
});

type DeptFormValues = z.infer<typeof departmentSchema>;

export default function AdminDepartmentsPage() {
  const { showToast } = useToast();
  const initialRes = peekApiCache<Department[]>('/departments?page=1&limit=15');
  const hasInitialCache = Boolean(initialRes);
  const [departments, setDepartments] = useState<Department[]>(initialRes?.data ?? []);
  const [meta, setMeta] = useState<PaginationMeta>(
    initialRes?.meta ?? {
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 1
    }
  );
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(!hasInitialCache);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Department | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting }
  } = useForm<DeptFormValues>({
    resolver: zodResolver(departmentSchema)
  });

  const fetchDepartments = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await departmentService.list({
        search: debouncedSearch || undefined,
        page,
        limit: 15
      });
      setDepartments(res.data);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load departments');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [debouncedSearch, page]);

  useEffect(() => {
    void fetchDepartments(hasInitialCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchDepartments]);

  function openCreateModal() {
    setEditing(null);
    setFormError(null);
    reset({ name: '', code: '', description: '' });
    setModalOpen(true);
  }

  function openEditModal(dept: Department) {
    setEditing(dept);
    setFormError(null);
    reset({
      name: dept.name,
      code: dept.code,
      description: dept.description ?? ''
    });
    setModalOpen(true);
  }

  async function onSubmit(values: DeptFormValues) {
    setFormError(null);
    try {
      if (editing) {
        await departmentService.update(editing.id, {
          name: values.name,
          code: values.code.toUpperCase(),
          description: values.description || null
        });
        showToast({ title: 'Department Updated', message: values.name, tone: 'success' });
      } else {
        await departmentService.create({
          name: values.name,
          code: values.code.toUpperCase(),
          description: values.description || null
        });
        showToast({ title: 'Department Created', message: values.name, tone: 'success' });
      }
      setModalOpen(false);
      await fetchDepartments();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Failed to save department');
    }
  }

  async function handleToggleActive(dept: Department) {
    setError(null);
    try {
      await departmentService.update(dept.id, { isActive: !dept.isActive });
      showToast({
        title: dept.isActive ? 'Department Deactivated' : 'Department Activated',
        message: dept.name,
        tone: dept.isActive ? 'warning' : 'success'
      });
      await fetchDepartments();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update department');
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setError(null);
    setDeleting(true);
    try {
      await departmentService.remove(deleteTarget.id);
      showToast({
        title: 'Department Deleted',
        message: deleteTarget.name,
        tone: 'info'
      });
      setDeleteTarget(null);
      await fetchDepartments();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to delete department');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">Departments</h1>
          <p className="text-sm text-[#82747A]">
            Organize teams, department codes, and active employee structure.
          </p>
        </div>
        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          Add Department
        </Button>
      </div>

      <ErrorAlert message={error} />

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <SearchInput
            id="department-search"
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search code or name..."
            ariaLabel="Search departments by code or name"
            className="w-full max-w-xs"
          />
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : departments.length === 0 ? (
          <EmptyState
            title="No departments found"
            description="Create your first department to organize employee assignments."
            action={
              <Button onClick={openCreateModal} size="sm">
                Create Department
              </Button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead className="border-b border-[#E8DDD6] bg-[#F4E5E9] text-xs font-semibold uppercase text-[#641E32]">
                  <tr>
                    <th className="px-3 py-3">Code</th>
                    <th className="px-3 py-3">Name</th>
                    <th className="px-3 py-3">Employees</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DDD6]">
                  {departments.map((dept) => (
                    <tr key={dept.id} className="transition-colors hover:bg-[#FAF0F1]">
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-[#641E32]">
                        {dept.code}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-[#30242A]">{dept.name}</div>
                        {dept.description && (
                          <div className="text-xs text-[#82747A]">{dept.description}</div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-[#30242A]">{dept._count?.employees ?? 0}</td>
                      <td className="px-3 py-3">
                        <Badge tone={dept.isActive ? 'green' : 'slate'}>
                          {dept.isActive ? 'ACTIVE' : 'INACTIVE'}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="warning"
                            onClick={() => openEditModal(dept)}
                            aria-label={`Edit ${dept.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant={dept.isActive ? 'secondary' : 'success'}
                            onClick={() => handleToggleActive(dept)}
                          >
                            {dept.isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setDeleteTarget(dept)}
                            aria-label={`Delete ${dept.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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
        title={editing ? 'Edit Department' : 'Create Department'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <ErrorAlert message={formError} />
          <Input
            label="Department Code"
            placeholder="ENG"
            error={errors.code?.message}
            {...register('code')}
          />
          <Input
            label="Department Name"
            placeholder="Engineering"
            error={errors.name?.message}
            {...register('name')}
          />
          <Input
            label="Description"
            placeholder="Optional description"
            error={errors.description?.message}
            {...register('description')}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {editing ? 'Save Changes' : 'Create'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Department"
        message={`Are you sure you want to delete department "${deleteTarget?.name ?? ''}"?`}
        confirmLabel="Yes, Delete"
        tone="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
