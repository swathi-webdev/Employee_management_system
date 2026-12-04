'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { CheckSquare, ClipboardList, FolderKanban, RefreshCw, Users } from 'lucide-react';
import { useRealtimeRefresh } from '@/hooks/useRealtime';
import { reportService } from '@/services/reportService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { AdminDashboardReport } from '@/types/report';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { KpiCard } from '@/components/ui/KpiCard';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ProgressBar } from '@/components/ui/ProgressBar';

const PIE_COLORS = ['#641E32', '#8F344B', '#D9A6A9', '#491526', '#82747A'];

export default function AdminDashboardPage() {
  const initialCached = peekApiCache<AdminDashboardReport>('/reports/admin-dashboard')?.data ?? null;
  const [data, setData] = useState<AdminDashboardReport | null>(initialCached);
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const res = await reportService.getAdminDashboard();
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
          <h1 className="text-2xl font-semibold text-[#30242A]">Admin Dashboard</h1>
          <p className="text-sm text-[#82747A]">
            Organization metrics across employees, projects, tasks, attendance, and approvals.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => loadDashboard(true)}>
          <RefreshCw className={`h-3.5 w-3.5 transition-transform ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <ErrorAlert message={error} />

      {data && (
        <>
          <div className="stagger-children grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Employees"
              value={data.employees.total}
              subtext={`${data.employees.active} active · ${data.employees.inactive} inactive`}
              icon={Users}
              tone="indigo"
            />
            <KpiCard
              label="Projects"
              value={data.projects.total}
              subtext="Tracked across all statuses"
              icon={FolderKanban}
              tone="indigo"
            />
            <KpiCard
              label="Tasks"
              value={data.tasks.total}
              subtext={
                <span className={data.tasks.overdue > 0 ? 'font-medium text-rose-600' : undefined}>
                  {data.tasks.overdue} overdue
                </span>
              }
              icon={CheckSquare}
              tone="violet"
            />
            <KpiCard
              label="Pending Requests"
              value={
                data.pendingApprovals.leaves +
                data.pendingApprovals.permissions +
                data.pendingApprovals.latePunchIns
              }
              subtext={`${data.pendingApprovals.leaves} leave · ${data.pendingApprovals.permissions} perm · ${data.pendingApprovals.latePunchIns} late punch`}
              icon={ClipboardList}
              tone="amber"
            />
          </div>

          <Card
            title={`Today's Attendance (${data.todayAttendance.date})`}
            subtitle={`Timezone: ${data.todayAttendance.timezone}`}
          >
            <div className="space-y-4">
              <div className="flex flex-wrap gap-3 text-sm">
                <Badge tone="indigo">Punched In: {data.todayAttendance.punchedIn}</Badge>
                <Badge tone="green">Present: {data.todayAttendance.present}</Badge>
                <Badge tone="amber">Late: {data.todayAttendance.latePresent}</Badge>
                <Badge tone="purple">Open Sessions: {data.todayAttendance.openSessions}</Badge>
                <Badge tone="slate">Not Punched In: {data.todayAttendance.notPunchedIn}</Badge>
              </div>
              <ProgressBar
                label="Daily Check-In Coverage"
                value={data.todayAttendance.punchedIn}
                max={Math.max(1, data.employees.active)}
                tone="burgundy"
                showValue
              />
            </div>
          </Card>

          <div className="grid min-w-0 gap-6 lg:grid-cols-2">
            <Card title="Tasks by Status">
              <div className="h-60 w-full min-w-0 sm:h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.tasks.byStatus}>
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

            <Card title="Projects by Status">
              <div className="h-60 w-full min-w-0 sm:h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.projects.byStatus}
                      dataKey="count"
                      nameKey="status"
                      cx="50%"
                      cy="50%"
                      outerRadius={95}
                      label
                      isAnimationActive={true}
                      animationDuration={800}
                      animationEasing="ease-out"
                    >
                      {data.projects.byStatus.map((entry, idx) => (
                        <Cell key={entry.status} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFDFC',
                        borderColor: '#E8DDD6',
                        borderRadius: '10px',
                        color: '#30242A'
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
