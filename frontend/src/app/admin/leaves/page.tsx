'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { useRealtimeRefresh } from '@/hooks/useRealtime';
import { useToast } from '@/hooks/useToast';
import { employeeService } from '@/services/employeeService';
import { leaveService } from '@/services/leaveService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { LeaveRequestItem, RequestStatus } from '@/types/leave';
import type { EmployeeRecord } from '@/types/organization';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Select } from '@/components/ui/Select';

export default function AdminLeavesPage() {
  const { showToast } = useToast();
  const initialRequests = peekApiCache<LeaveRequestItem[]>('/leaves/requests?limit=50')?.data;
  const initialEmps = peekApiCache<EmployeeRecord[]>('/employees?limit=100')?.data;
  const hasInitialCache = Boolean(initialRequests && initialEmps);

  const [requests, setRequests] = useState<LeaveRequestItem[]>(initialRequests ?? []);
  const [employees, setEmployees] = useState<EmployeeRecord[]>(initialEmps ?? []);
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<RequestStatus | ''>('');
  const [remarksMap, setRemarksMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(!hasInitialCache);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [leaveRes, empRes] = await Promise.all([
        leaveService.listRequests({
          employeeId: employeeFilter || undefined,
          status: statusFilter,
          limit: 50
        }),
        employeeService.list({ limit: 100 })
      ]);
      setRequests(leaveRes.data);
      setEmployees(empRes.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load leave requests');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [employeeFilter, statusFilter]);

  useEffect(() => {
    void loadAll(hasInitialCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadAll]);

  useRealtimeRefresh(['LEAVE_REQUEST'], () => {
    void loadAll(true);
  });

  const employeeSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        employeeId: string;
        name: string;
        code: string;
        totalRequests: number;
        approvedDays: number;
        pendingCount: number;
        rejectedCount: number;
      }
    >();

    for (const r of requests) {
      const existing = map.get(r.employee.id) ?? {
        employeeId: r.employee.id,
        name: `${r.employee.firstName} ${r.employee.lastName}`,
        code: r.employee.employeeCode,
        totalRequests: 0,
        approvedDays: 0,
        pendingCount: 0,
        rejectedCount: 0
      };
      existing.totalRequests += 1;
      if (r.status === 'APPROVED') existing.approvedDays += Number(r.totalDays);
      if (r.status === 'PENDING') existing.pendingCount += 1;
      if (r.status === 'REJECTED') existing.rejectedCount += 1;
      map.set(r.employee.id, existing);
    }

    return Array.from(map.values());
  }, [requests]);

  async function handleReview(id: string, decision: 'approve' | 'reject') {
    setError(null);
    try {
      const remarks = remarksMap[id] ?? null;
      if (decision === 'approve') {
        await leaveService.approveRequest(id, remarks);
        showToast({ title: 'Leave Approved', tone: 'success' });
      } else {
        await leaveService.rejectRequest(id, remarks);
        showToast({ title: 'Leave Rejected', tone: 'warning' });
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : `Failed to ${decision} request`);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">Leave Management</h1>
          <p className="text-sm text-[#82747A]">
            Employee-based leave overview and approvals. Approved leaves deduct balances
            transactionally.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="w-56">
            <Select
              id="leave-employee-filter"
              aria-label="Filter leaves by employee"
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
              id="leave-status-filter"
              aria-label="Filter leaves by status"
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
        <Card title="Employee Leave Summary">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="border-b border-[#E8DDD6] bg-[#F4E5E9] font-semibold uppercase text-[#641E32]">
                <tr>
                  <th className="px-3 py-2.5">Employee</th>
                  <th className="px-3 py-2.5">Requests</th>
                  <th className="px-3 py-2.5">Approved Days</th>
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
                      {row.approvedDays}d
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

      <Card title="Leave Requests">
        {loading ? (
          <LoadingSpinner />
        ) : requests.length === 0 ? (
          <EmptyState
            title="No leave requests"
            description="Employee leave requests will appear here for approval."
          />
        ) : (
          <div className="space-y-3">
            {requests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] p-4 text-sm transition-colors hover:bg-[#FAF0F1]/60"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#30242A]">
                      {req.employee.firstName} {req.employee.lastName} ({req.employee.employeeCode})
                    </span>
                    <Badge tone="indigo">{req.leaveType.name}</Badge>
                    <Badge
                      tone={
                        req.status === 'APPROVED'
                          ? 'green'
                          : req.status === 'REJECTED'
                            ? 'red'
                            : req.status === 'CANCELLED'
                              ? 'slate'
                              : 'amber'
                      }
                    >
                      {req.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#82747A]">
                    {req.startDate.slice(0, 10)} &rarr; {req.endDate.slice(0, 10)} (
                    {Number(req.totalDays)} day(s))
                  </p>
                  <p className="text-xs text-[#30242A]">Reason: {req.reason}</p>
                  {req.adminRemarks && (
                    <p className="text-xs text-[#641E32]">Remarks: {req.adminRemarks}</p>
                  )}
                </div>

                {req.status === 'PENDING' && (
                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <input
                      aria-label={`Admin remarks for ${req.employee.firstName} ${req.employee.lastName}`}
                      type="text"
                      placeholder="Admin remarks..."
                      value={remarksMap[req.id] ?? ''}
                      onChange={(e) =>
                        setRemarksMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] px-2.5 py-1.5 text-xs text-[#30242A] placeholder-[#82747A] focus:border-[#8F344B] focus:outline-none sm:w-auto"
                    />
                    <Button size="sm" variant="success" onClick={() => handleReview(req.id, 'approve')}>
                      <Check className="h-3.5 w-3.5" /> Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => handleReview(req.id, 'reject')}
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
