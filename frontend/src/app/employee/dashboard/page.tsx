'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Briefcase, CalendarCheck2, Clock, MessageSquareMore, Plus, RefreshCw } from 'lucide-react';
import { useRealtimeRefresh } from '@/hooks/useRealtime';
import { reportService } from '@/services/reportService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { EmployeeDashboardReport } from '@/types/report';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { KpiCard } from '@/components/ui/KpiCard';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

export default function EmployeeDashboardPage() {
  const initialCached = peekApiCache<EmployeeDashboardReport>('/reports/employee-dashboard')?.data ?? null;
  const [data, setData] = useState<EmployeeDashboardReport | null>(initialCached);
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const res = await reportService.getEmployeeDashboard();
      setData(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load dashboard');
    } finally {
      if (!silent) setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(Boolean(initialCached));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadDashboard]);

  useRealtimeRefresh('*', () => {
    void loadDashboard(true);
  });

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">Employee Dashboard</h1>
          <p className="text-sm text-[#82747A]">
            Overview of your assigned projects, tasks, attendance, and leave balances.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/employee/leaves?new=1"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#641E32] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#491526]"
          >
            <Plus className="h-3.5 w-3.5" />
            Leave
          </Link>
          <Link
            href="/employee/permissions?new=1"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#F4E5E9] px-3 py-1.5 text-xs font-medium text-[#641E32] transition hover:bg-[#EAD3D9]"
          >
            <Plus className="h-3.5 w-3.5" />
            Permission
          </Link>
          <Button size="sm" variant="outline" onClick={() => loadDashboard(true)}>
            <RefreshCw className={`h-3.5 w-3.5 transition-transform ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      <ErrorAlert message={error} />

      {data && (
        <>
          <div className="stagger-children grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Assigned Projects"
              value={data.assignedProjectsCount}
              icon={Briefcase}
              tone="indigo"
            >
              <Link
                href="/employee/projects"
                className="mt-2 inline-block text-xs font-medium text-[#641E32] hover:underline"
              >
                View Projects &rarr;
              </Link>
            </KpiCard>

            <KpiCard
              label="Open Follow-ups"
              value={data.openFollowupsCount}
              icon={MessageSquareMore}
              tone="violet"
            >
              <Link
                href="/employee/followups"
                className="mt-2 inline-block text-xs font-medium text-[#641E32] hover:underline"
              >
                Open Follow-ups &rarr;
              </Link>
            </KpiCard>

            <KpiCard
              label="Today's Attendance"
              icon={Clock}
              tone={data.todayAttendance ? 'emerald' : 'amber'}
            >
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge tone={data.todayAttendance ? 'green' : 'amber'}>
                  {data.todayAttendance?.status ?? 'NOT PUNCHED IN'}
                </Badge>
                {data.todayAttendance?.workMinutes ? (
                  <span className="text-xs font-semibold text-[#641E32] tabular-nums">
                    {(data.todayAttendance.workMinutes / 60).toFixed(2)}h
                  </span>
                ) : null}
              </div>
              <Link
                href="/employee/attendance"
                className="mt-2 inline-block text-xs font-medium text-[#641E32] hover:underline"
              >
                Manage Attendance &rarr;
              </Link>
            </KpiCard>

            <KpiCard label="Leave Balances" icon={CalendarCheck2} tone="indigo">
              <div className="mt-2 space-y-1 text-xs">
                {data.leaveBalances.slice(0, 3).map((b) => (
                  <div key={b.code} className="flex justify-between">
                    <span className="text-[#82747A]">{b.code}</span>
                    <span className="font-semibold text-[#30242A] tabular-nums">
                      {b.remainingDays} / {b.allocatedDays}
                    </span>
                  </div>
                ))}
              </div>
            </KpiCard>
          </div>

          <Card title="My Tasks by Status">
            <div className="h-60 w-full min-w-0 sm:h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.tasksByStatus}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8DDD6" />
                  <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#82747A' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#82747A' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFDFC',
                      borderColor: '#E8DDD6',
                      borderRadius: '10px',
                      color: '#30242A'
                    }}
                  />
                  <Bar
                    dataKey="count"
                    fill="#641E32"
                    radius={[6, 6, 0, 0]}
                    isAnimationActive={true}
                    animationDuration={750}
                    animationEasing="ease-out"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
