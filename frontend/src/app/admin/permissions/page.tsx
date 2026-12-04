'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { useRealtimeRefresh } from '@/hooks/useRealtime';
import { useToast } from '@/hooks/useToast';
import { employeeService } from '@/services/employeeService';
import { permissionService } from '@/services/permissionService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { RequestStatus } from '@/types/leave';
import type { EmployeeRecord } from '@/types/organization';
import type { PermissionRequestItem } from '@/types/permission';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Select } from '@/components/ui/Select';

export default function AdminPermissionsPage() {
  const { showToast } = useToast();
  const initialPerms = peekApiCache<PermissionRequestItem[]>('/permissions?limit=50')?.data;
  const initialEmps = peekApiCache<EmployeeRecord[]>('/employees?limit=100')?.data;
  const hasInitialCache = Boolean(initialPerms && initialEmps);

  const [items, setItems] = useState<PermissionRequestItem[]>(initialPerms ?? []);
  const [employees, setEmployees] = useState<EmployeeRecord[]>(initialEmps ?? []);
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<RequestStatus | ''>('');
  const [remarksMap, setRemarksMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(!hasInitialCache);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [permRes, empRes] = await Promise.all([
        permissionService.list({
          employeeId: employeeFilter || undefined,
          status: statusFilter,
          limit: 50
        }),
        employeeService.list({ limit: 100 })
      ]);
      setItems(permRes.data);
      setEmployees(empRes.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load permissions');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [employeeFilter, statusFilter]);

  useEffect(() => {
    void loadData(hasInitialCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadData]);

  useRealtimeRefresh(['PERMISSION_REQUEST'], () => {
    void loadData(true);
  });

  const employeeSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        employeeId: string;
        name: string;
        code: string;
        totalRequests: number;
        approvedMinutes: number;
        pendingCount: number;
        rejectedCount: number;
      }
    >();

    for (const item of items) {
      const existing = map.get(item.employee.id) ?? {
        employeeId: item.employee.id,
        name: `${item.employee.firstName} ${item.employee.lastName}`,
        code: item.employee.employeeCode,
        totalRequests: 0,
        approvedMinutes: 0,
        pendingCount: 0,
        rejectedCount: 0
      };
      existing.totalRequests += 1;
      if (item.status === 'APPROVED') existing.approvedMinutes += item.durationMinutes;
      if (item.status === 'PENDING') existing.pendingCount += 1;
      if (item.status === 'REJECTED') existing.rejectedCount += 1;
      map.set(item.employee.id, existing);
    }

    return Array.from(map.values());
  }, [items]);

  async function handleReview(id: string, decision: 'approve' | 'reject') {
    setError(null);
    try {
      const remarks = remarksMap[id] ?? null;
      if (decision === 'approve') {
        await permissionService.approve(id, remarks);
        showToast({ title: 'Permission Approved', tone: 'success' });
      } else {
        await permissionService.reject(id, remarks);
        showToast({ title: 'Permission Rejected', tone: 'warning' });
      }
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : `Failed to ${decision} request`);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">Permission Management</h1>
          <p className="text-sm text-[#82747A]">
            Employee-based overview and approvals for date-and-time-scoped permission requests.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="w-56">
            <Select
              id="permission-employee-filter"
              aria-label="Filter permissions by employee"
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
            >
              <option value="">All Employees</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} - {emp.firstName} {emp.lastName}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-44">
            <Select
              id="permission-status-filter"
              aria-label="Filter permissions by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as RequestStatus | '')}
            >
              <option value="">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </Select>
          </div>
        </div>
      </div>

      <ErrorAlert message={error} />

      {!loading && employeeSummary.length > 0 && (
        <Card title="Employee Permission Summary">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="border-b border-[#E8DDD6] bg-[#F4E5E9] font-semibold uppercase text-[#641E32]">
                <tr>
                  <th className="px-3 py-2.5">Employee</th>
                  <th className="px-3 py-2.5">Requests</th>
                  <th className="px-3 py-2.5">Approved Minutes</th>
                  <th className="px-3 py-2.5">Pending</th>
                  <th className="px-3 py-2.5">Rejected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DDD6]">
                {employeeSummary.map((row) => (
                  <tr key={row.employeeId} className="transition-colors hover:bg-[#FAF0F1]">
                    <td className="px-3 py-2.5 font-medium text-[#30242A]">
                      {row.name} ({row.code})
                    </td>
                    <td className="px-3 py-2.5">{row.totalRequests}</td>
                    <td className="px-3 py-2.5 font-semibold text-[#15803D]">
                      {row.approvedMinutes} mins
                    </td>
                    <td className="px-3 py-2.5 text-[#B45309]">{row.pendingCount}</td>
                    <td className="px-3 py-2.5 text-[#B91C1C]">{row.rejectedCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card title="Permission Requests">
        {loading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState
            title="No permission requests"
            description="Submitted employee permission requests will appear here."
          />
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] p-4 text-sm transition-colors hover:bg-[#FAF0F1]/60"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#30242A]">
                      {item.employee.firstName} {item.employee.lastName} (
                      {item.employee.employeeCode})
                    </span>
                    <Badge
                      tone={
                        item.status === 'APPROVED'
                          ? 'green'
                          : item.status === 'REJECTED'
                            ? 'red'
                            : item.status === 'CANCELLED'
                              ? 'slate'
                              : 'amber'
                      }
                    >
                      {item.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#82747A]">
                    {item.requestDate.slice(0, 10)} &middot; {item.startTime} - {item.endTime} (
                    {item.durationMinutes} mins)
                  </p>
                  <p className="text-xs text-[#30242A]">Reason: {item.reason}</p>
                  {item.adminRemarks && (
                    <p className="text-xs text-[#641E32]">Remarks: {item.adminRemarks}</p>
                  )}
                </div>

                {item.status === 'PENDING' && (
                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <input
                      aria-label={`Admin remarks for ${item.employee.firstName} ${item.employee.lastName}`}
                      type="text"
                      placeholder="Remarks..."
                      value={remarksMap[item.id] ?? ''}
                      onChange={(e) =>
                        setRemarksMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] px-2.5 py-1.5 text-xs text-[#30242A] placeholder-[#82747A] focus:border-[#8F344B] focus:outline-none sm:w-auto"
                    />
                    <Button size="sm" variant="success" onClick={() => handleReview(item.id, 'approve')}>
                      <Check className="h-3.5 w-3.5" /> Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => handleReview(item.id, 'reject')}
                    >
                      <X className="h-3.5 w-3.5" /> Reject
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
