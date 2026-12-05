'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CalendarRange,
  Check,
  Clock,
  UserCheck,
  UserX,
  Users,
  X
} from 'lucide-react';
import { useRealtimeRefresh } from '@/hooks/useRealtime';
import { useToast } from '@/hooks/useToast';
import { attendanceService } from '@/services/attendanceService';
import { employeeService } from '@/services/employeeService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { AttendanceRecord, LatePunchRequest } from '@/types/attendance';
import type { EmployeeRecord } from '@/types/organization';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { KpiCard } from '@/components/ui/KpiCard';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

type AttendanceTab = 'DAILY' | 'MONTHLY' | 'LATE_REQUESTS';

function formatLocalDate(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatLocalMonth(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${yyyy}-${mm}`;
}

function formatDurationMinutes(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '0h 00m';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

function getMonthDateBounds(monthStr: string): { from: string; to: string; elapsedDays: number } {
  const [yStr, mStr] = monthStr.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const lastDay = new Date(year, month, 0).getDate();
  const from = `${yStr}-${mStr}-01`;
  const to = `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`;

  const now = new Date();
  const currentMonth = formatLocalMonth(now);
  let effectiveEndDay = lastDay;
  if (monthStr === currentMonth) {
    effectiveEndDay = now.getDate();
  } else if (monthStr > currentMonth) {
    effectiveEndDay = 0;
  }

  let weekdays = 0;
  for (let d = 1; d <= effectiveEndDay; d++) {
    const dayOfWeek = new Date(year, month - 1, d).getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      weekdays += 1;
    }
  }

  return { from, to, elapsedDays: weekdays };
}

export default function AdminAttendancePage() {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<AttendanceTab>('DAILY');
  const [selectedDate, setSelectedDate] = useState(() => formatLocalDate(new Date()));
  const [selectedMonth, setSelectedMonth] = useState(() => formatLocalMonth(new Date()));
  const monthBounds = useMemo(() => getMonthDateBounds(selectedMonth), [selectedMonth]);

  const initialEmps = peekApiCache<EmployeeRecord[]>('/employees?status=ACTIVE&limit=100')?.data;
  const initialDaily = peekApiCache<AttendanceRecord[]>(
    `/attendance?from=${selectedDate}&to=${selectedDate}&limit=500`
  )?.data;
  const initialMonthly = peekApiCache<AttendanceRecord[]>(
    `/attendance?from=${monthBounds.from}&to=${monthBounds.to}&limit=1000`
  )?.data;
  const initialLate = peekApiCache<LatePunchRequest[]>('/attendance/late-requests?limit=50')?.data;
  const hasInitialCache = Boolean(initialEmps && initialDaily && initialLate);

  const [employees, setEmployees] = useState<EmployeeRecord[]>(initialEmps ?? []);
  const [dailyRecords, setDailyRecords] = useState<AttendanceRecord[]>(initialDaily ?? []);
  const [monthlyRecords, setMonthlyRecords] = useState<AttendanceRecord[]>(initialMonthly ?? []);
  const [monthlyLoadedKey, setMonthlyLoadedKey] = useState<string | null>(
    initialMonthly ? `${monthBounds.from}:${monthBounds.to}` : null
  );
  const [monthlyLoading, setMonthlyLoading] = useState(false);
  const [lateRequests, setLateRequests] = useState<LatePunchRequest[]>(initialLate ?? []);
  const [remarksMap, setRemarksMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(!hasInitialCache);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [empRes, dailyRes, lateRes] = await Promise.all([
        employeeService.list({ status: 'ACTIVE', limit: 100 }),
        attendanceService.list({
          from: selectedDate,
          to: selectedDate,
          limit: 500
        }),
        attendanceService.listLateRequests({ limit: 50 })
      ]);
      setEmployees(empRes.data);
      setDailyRecords(dailyRes.data);
      setLateRequests(lateRes.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load attendance data');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedDate]);

  const loadMonthly = useCallback(async (silent = false) => {
    const key = `${monthBounds.from}:${monthBounds.to}`;
    if (!silent) setMonthlyLoading(true);
    try {
      const monthlyRes = await attendanceService.list({
        from: monthBounds.from,
        to: monthBounds.to,
        limit: 1000
      });
      setMonthlyRecords(monthlyRes.data);
      setMonthlyLoadedKey(key);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load monthly attendance');
    } finally {
      if (!silent) setMonthlyLoading(false);
    }
  }, [monthBounds.from, monthBounds.to]);

  useEffect(() => {
    void loadAll(hasInitialCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadAll]);

  useEffect(() => {
    if (activeTab !== 'MONTHLY') return;
    const key = `${monthBounds.from}:${monthBounds.to}`;
    if (monthlyLoadedKey === key) return;
    void loadMonthly(Boolean(peekApiCache(`/attendance?from=${monthBounds.from}&to=${monthBounds.to}&limit=1000`)));
  }, [activeTab, monthBounds.from, monthBounds.to, monthlyLoadedKey, loadMonthly]);

  useRealtimeRefresh(['LATE_PUNCH_REQUEST', 'ATTENDANCE'], () => {
    void loadAll(true);
    if (activeTab === 'MONTHLY') {
      void loadMonthly(true);
    }
  });

  const dailyRows = useMemo(() => {
    const byEmployee = new Map<string, AttendanceRecord>();
    for (const rec of dailyRecords) {
      byEmployee.set(rec.employeeId, rec);
    }

    return employees.map((emp) => {
      const record = byEmployee.get(emp.id) ?? null;
      const isPresent = Boolean(record);
      return {
        employee: emp,
        record,
        isPresent,
        isLate: Boolean(record?.isLate),
        workMinutes: record?.workMinutes ?? 0
      };
    });
  }, [employees, dailyRecords]);

  const dailySummary = useMemo(() => {
    const total = dailyRows.length;
    const present = dailyRows.filter((r) => r.isPresent).length;
    const absent = Math.max(0, total - present);
    const late = dailyRows.filter((r) => r.isLate).length;
    return { total, present, absent, late };
  }, [dailyRows]);

  const monthlyRows = useMemo(() => {
    const statsByEmp = new Map<
      string,
      { presentDays: number; lateDays: number; totalWorkMinutes: number }
    >();

    for (const rec of monthlyRecords) {
      const prev = statsByEmp.get(rec.employeeId) ?? {
        presentDays: 0,
        lateDays: 0,
        totalWorkMinutes: 0
      };
      prev.presentDays += 1;
      if (rec.isLate) prev.lateDays += 1;
      prev.totalWorkMinutes += rec.workMinutes ?? 0;
      statsByEmp.set(rec.employeeId, prev);
    }

    return employees.map((emp) => {
      const stat = statsByEmp.get(emp.id) ?? {
        presentDays: 0,
        lateDays: 0,
        totalWorkMinutes: 0
      };
      const absentDays = Math.max(0, monthBounds.elapsedDays - stat.presentDays);
      return {
        employee: emp,
        presentDays: stat.presentDays,
        lateDays: stat.lateDays,
        absentDays,
        totalWorkMinutes: stat.totalWorkMinutes
      };
    });
  }, [employees, monthlyRecords, monthBounds.elapsedDays]);

  const monthlySummary = useMemo(() => {
    const totalPresent = monthlyRows.reduce((sum, r) => sum + r.presentDays, 0);
    const totalAbsent = monthlyRows.reduce((sum, r) => sum + r.absentDays, 0);
    const totalMinutes = monthlyRows.reduce((sum, r) => sum + r.totalWorkMinutes, 0);
    return {
      workingDays: monthBounds.elapsedDays,
      totalPresent,
      totalAbsent,
      totalHours: (totalMinutes / 60).toFixed(1)
    };
  }, [monthlyRows, monthBounds.elapsedDays]);

  const pendingLateCount = useMemo(
    () => lateRequests.filter((r) => r.status === 'PENDING').length,
    [lateRequests]
  );

  async function handleReview(id: string, decision: 'approve' | 'reject') {
    setError(null);
    try {
      const adminRemarks = remarksMap[id] ?? null;
      if (decision === 'approve') {
        await attendanceService.approveLateRequest(id, { adminRemarks });
        showToast({ title: 'Late Request Approved', tone: 'success' });
      } else {
        await attendanceService.rejectLateRequest(id, { adminRemarks });
        showToast({ title: 'Late Request Rejected', tone: 'warning' });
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
          <h1 className="text-2xl font-semibold text-[#30242A]">
            Attendance &amp; Late Approvals
          </h1>
        </div>

        <div className="flex w-full flex-wrap items-center gap-1.5 rounded-xl border border-[#E8DDD6] bg-[#FFFDFC] p-1 sm:w-auto sm:gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('DAILY')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === 'DAILY'
                ? 'bg-[#641E32] text-white'
                : 'text-[#82747A] hover:bg-[#F4E5E9] hover:text-[#641E32]'
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Daily Wise
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('MONTHLY')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === 'MONTHLY'
                ? 'bg-[#641E32] text-white'
                : 'text-[#82747A] hover:bg-[#F4E5E9] hover:text-[#641E32]'
            }`}
          >
            <CalendarRange className="h-3.5 w-3.5" />
            Monthly Wise
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('LATE_REQUESTS')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === 'LATE_REQUESTS'
                ? 'bg-[#641E32] text-white'
                : 'text-[#82747A] hover:bg-[#F4E5E9] hover:text-[#641E32]'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Late Requests
            {pendingLateCount > 0 && (
              <span className="rounded-full bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E]">
                {pendingLateCount}
              </span>
            )}
          </button>
        </div>
      </div>

      <ErrorAlert message={error} />

      {loading ? (
        <LoadingSpinner />
      ) : activeTab === 'DAILY' ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[18px] font-semibold text-[#30242A]">
              Daily Attendance ({selectedDate})
            </h2>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              {selectedDate !== formatLocalDate(new Date()) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedDate(formatLocalDate(new Date()))}
                >
                  Today
                </Button>
              )}
              <input
                id="admin-attendance-date"
                aria-label="Select daily attendance date"
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] px-3 py-1.5 text-sm text-[#30242A] focus:border-[#8F344B] focus:outline-none focus:ring-2 focus:ring-[#F4E5E9] sm:w-auto"
              />
            </div>
          </div>

          <div className="stagger-children grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Active Employees"
              value={dailySummary.total}
              icon={Users}
              tone="indigo"
            />
            <KpiCard
              label="Present"
              value={dailySummary.present}
              icon={UserCheck}
              tone="emerald"
            />
            <KpiCard label="Absent" value={dailySummary.absent} icon={UserX} tone="rose" />
            <KpiCard label="Late Punch-In" value={dailySummary.late} icon={Clock} tone="amber" />
          </div>

          <Card title={`Daily Present / Absent Sheet — ${selectedDate}`}>
            {dailyRows.length === 0 ? (
              <EmptyState
                title="No active employees"
                description="Provision active employees to track daily attendance."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="border-b border-[#E8DDD6] bg-[#F4E5E9] text-xs font-semibold uppercase text-[#641E32]">
                    <tr>
                      <th className="px-3 py-2.5">Employee</th>
                      <th className="px-3 py-2.5">Punch In</th>
                      <th className="px-3 py-2.5">Punch Out</th>
                      <th className="px-3 py-2.5">Working Hours</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8DDD6]">
                    {dailyRows.map(({ employee, record, isPresent }) => (
                      <tr key={employee.id} className="transition-colors hover:bg-[#FAF0F1]">
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-[#30242A]">
                            {employee.firstName} {employee.lastName}
                          </div>
                          <div className="text-xs text-[#82747A]">{employee.employeeCode}</div>
                        </td>
                        <td className="px-3 py-2.5 text-xs tabular-nums">
                          {record ? new Date(record.punchInAt).toLocaleTimeString() : '-'}
                        </td>
                        <td className="px-3 py-2.5 text-xs tabular-nums">
                          {record?.punchOutAt
                            ? new Date(record.punchOutAt).toLocaleTimeString()
                            : '-'}
                        </td>
                        <td className="px-3 py-2.5 text-xs font-medium text-[#641E32] tabular-nums">
                          {record?.workMinutes ? formatDurationMinutes(record.workMinutes) : '-'}
                        </td>
                        <td className="px-3 py-2.5">
                          {isPresent ? (
                            <Badge tone={record?.isLate ? 'amber' : 'green'}>
                              {record?.status === 'OPEN' ? 'PRESENT (OPEN)' : record?.status}
                            </Badge>
                          ) : (
                            <Badge tone="red">ABSENT</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : activeTab === 'MONTHLY' ? (
        monthlyLoading && monthlyRecords.length === 0 ? (
          <LoadingSpinner />
        ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[18px] font-semibold text-[#30242A]">
              Monthly Attendance ({selectedMonth})
            </h2>
            <input
              id="admin-attendance-month"
              aria-label="Select monthly attendance month"
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] px-3 py-1.5 text-sm text-[#30242A] focus:border-[#8F344B] focus:outline-none focus:ring-2 focus:ring-[#F4E5E9] sm:w-auto"
            />
          </div>

          <div className="stagger-children grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Weekdays Elapsed"
              value={monthlySummary.workingDays}
              icon={CalendarRange}
              tone="indigo"
            />
            <KpiCard
              label="Total Present Days"
              value={monthlySummary.totalPresent}
              icon={UserCheck}
              tone="emerald"
            />
            <KpiCard
              label="Total Absent Days"
              value={monthlySummary.totalAbsent}
              icon={UserX}
              tone="rose"
            />
            <KpiCard
              label="Total Working Hours"
              value={`${monthlySummary.totalHours}h`}
              icon={Clock}
              tone="violet"
            />
          </div>

          <Card
            title={`Monthly Employee Present / Absent & Hours — ${selectedMonth}`}
            subtitle={`Absent days are calculated against ${monthlySummary.workingDays} elapsed weekdays in ${selectedMonth}.`}
          >
            {monthlyRows.length === 0 ? (
              <EmptyState
                title="No active employees"
                description="Provision active employees to track monthly attendance."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="border-b border-[#E8DDD6] bg-[#F4E5E9] text-xs font-semibold uppercase text-[#641E32]">
                    <tr>
                      <th className="px-3 py-2.5">Employee</th>
                      <th className="px-3 py-2.5">Present Days</th>
                      <th className="px-3 py-2.5">Late Days</th>
                      <th className="px-3 py-2.5">Absent Days</th>
                      <th className="px-3 py-2.5">Working Hours</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8DDD6]">
                    {monthlyRows.map((row) => (
                      <tr key={row.employee.id} className="transition-colors hover:bg-[#FAF0F1]">
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-[#30242A]">
                            {row.employee.firstName} {row.employee.lastName}
                          </div>
                          <div className="text-xs text-[#82747A]">
                            {row.employee.employeeCode}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge tone="green">{row.presentDays}</Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge tone={row.lateDays > 0 ? 'amber' : 'slate'}>
                            {row.lateDays}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge tone={row.absentDays > 0 ? 'red' : 'slate'}>
                            {row.absentDays}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 text-xs font-semibold text-[#641E32] tabular-nums">
                          {formatDurationMinutes(row.totalWorkMinutes)} (
                          {(row.totalWorkMinutes / 60).toFixed(2)}h)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
        )
      ) : (
        <Card title="Late Punch-In Requests">
          {lateRequests.length === 0 ? (
            <EmptyState
              title="No late punch-in requests"
              description="Pending and historical late punch-in requests will appear here."
            />
          ) : (
            <div className="space-y-3">
              {lateRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] p-4 text-sm transition-colors hover:bg-[#FAF0F1]/60"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#30242A]">
                        {req.employee
                          ? `${req.employee.firstName} ${req.employee.lastName} (${req.employee.employeeCode})`
                          : req.employeeId}
                      </span>
                      <Badge
                        tone={
                          req.status === 'APPROVED'
                            ? 'green'
                            : req.status === 'REJECTED'
                              ? 'red'
                              : 'amber'
                        }
                      >
                        {req.status}
                      </Badge>
                      {req.consumed && <Badge tone="indigo">Consumed</Badge>}
                    </div>
                    <p className="text-xs text-[#82747A]">
                      Date: {req.targetDate.slice(0, 10)} | Window:{' '}
                      {new Date(req.requestedWindowStart).toLocaleTimeString()} -{' '}
                      {new Date(req.requestedWindowEnd).toLocaleTimeString()}
                    </p>
                    <p className="text-xs text-[#30242A]">Reason: {req.reason}</p>
                  </div>

                  {req.status === 'PENDING' && (
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                      <input
                        aria-label={`Remarks for ${req.employee?.firstName ?? 'employee'} late punch request`}
                        type="text"
                        placeholder="Remarks..."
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
      )}
    </div>
  );
}
