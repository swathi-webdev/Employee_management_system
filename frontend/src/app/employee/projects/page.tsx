'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useRealtimeRefresh } from '@/hooks/useRealtime';
import { projectService } from '@/services/projectService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { Project, ProjectStatus } from '@/types/project';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';

const statusTone: Record<ProjectStatus, 'indigo' | 'green' | 'amber' | 'purple' | 'slate'> = {
  PLANNED: 'purple',
  ACTIVE: 'green',
  ON_HOLD: 'amber',
  COMPLETED: 'indigo',
  ARCHIVED: 'slate'
};

export default function EmployeeProjectsPage() {
  const initialProjects = peekApiCache<Project[]>('/projects?limit=50')?.data;
  const hasInitialCache = Boolean(initialProjects);
  const [projects, setProjects] = useState<Project[]>(initialProjects ?? []);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | ''>('');
  const [loading, setLoading] = useState(!hasInitialCache);
  const [error, setError] = useState<string | null>(null);

  const loadProjects = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await projectService.list({
        search: debouncedSearch || undefined,
        status: statusFilter,
        limit: 50
      });
      setProjects(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load assigned projects');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [debouncedSearch, statusFilter]);

  useEffect(() => {
    void loadProjects(hasInitialCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadProjects]);

  useRealtimeRefresh(['PROJECT', 'TASK'], () => {
    void loadProjects(true);
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#30242A]">Assigned Projects</h1>
        <p className="text-sm text-[#82747A]">
          Projects you are currently assigned to. You can create and manage tasks within these
          projects.
        </p>
      </div>

      <ErrorAlert message={error} />

      <div className="grid gap-3 sm:grid-cols-3">
        <SearchInput
          id="employee-project-search"
          value={search}
          onChange={setSearch}
          placeholder="Search assigned projects..."
          ariaLabel="Search assigned projects"
          className="sm:col-span-2"
        />
        <Select
          id="employee-project-status"
          aria-label="Filter assigned projects by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ProjectStatus | '')}
        >
          <option value="">All Statuses</option>
          <option value="PLANNED">Planned</option>
          <option value="ACTIVE">Active</option>
          <option value="ON_HOLD">On Hold</option>
          <option value="COMPLETED">Completed</option>
        </Select>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : projects.length === 0 ? (
        <EmptyState
          title="No assigned projects"
          description="You have not been assigned to any projects matching the filter."
        />
      ) : (
        <div className="stagger-children grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((prj) => (
            <Card key={prj.id} className="group h-full transition-transform duration-200 hover:-translate-y-0.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-mono text-xs font-semibold text-[#641E32]">
                    {prj.code}
                  </span>
                  <h2 className="mt-1 truncate text-base font-semibold text-[#30242A]">{prj.name}</h2>
                </div>
                <Badge tone={statusTone[prj.status]}>{prj.status}</Badge>
              </div>
              <p className="mt-2 line-clamp-2 text-xs text-[#82747A]">
                {prj.description ?? 'No description provided.'}
              </p>
              <div className="mt-4 flex items-center justify-between border-t border-[#E8DDD6] pt-3 text-xs text-[#82747A]">
                <span>
                  {prj._count.members} members &middot; {prj._count.tasks} tasks
                </span>
                <Link
                  href={`/employee/tasks?projectId=${prj.id}`}
                  className="inline-flex items-center gap-1 font-medium text-[#641E32] hover:text-[#491526]"
                >
                  View Tasks{' '}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
