'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Briefcase, CalendarCheck2, Clock, TrendingUp } from 'lucide-react';
import { reportService } from '@/services/reportService';
import { peekApiCache } from '@/services/apiClient';
import type { EmployeeReportData } from '@/types/report';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { KpiCard } from '@/components/ui/KpiCard';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Select } from '@/components/ui/Select';

export function EmployeeReportView({ employeeId }: { employeeId: string }) {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('monthly');
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const initialCached = employeeId
    ? peekApiCache<EmployeeReportData>(`/reports/employees/${employeeId}?period=monthly`)?.data ??
      null
    : null;
  const [report, setReport] = useState<EmployeeReportData | null>(initialCached);
  const [loading, setLoading] = useState(!initialCached);

  const loadReport = useCallback(async (silent = false) => {
    if (!employeeId) {
      setReport(null);
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const res = await reportService.getEmployeeReport(employeeId, {
        period,
        from: period === 'custom' ? from : undefined,
        to: period === 'custom' ? to : undefined
      });
      setReport(res.data ?? null);
    } catch {
      setReport(null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [employeeId, period, from, to]);

  useEffect(() => {
    if (period !== 'custom') {
      const hasCached = Boolean(
        employeeId && peekApiCache<EmployeeReportData>(`/reports/employees/${employeeId}?period=${period}`)
      );
      void loadReport(hasCached);
    }
  }, [employeeId, period, loadReport]);

  return (
    <div className="space-y-6">
      <Card title="Report Filter">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <Select
              label="Period"
              value={period}
              onChange={(e) =>
                setPeriod(e.target.value as 'daily' | 'weekly' | 'monthly' | 'custom')
              }
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="custom">Custom Range</option>
            </Select>
          </div>
          {period === 'custom' && (
            <>
              <Input
                label="From"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
              <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              <Button onClick={() => void loadReport()}>Apply Range</Button>
            </>
          )}
        </div>
      </Card>

      {loading ? (
        <LoadingSpinner />
      ) : !report ? (
        <Card>
          <EmptyState
            title="Data not found"
            description="No report data is available for this employee and selected date range."
          />
        </Card>
      ) : (
        <>
            <div className="stagger-children grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                label="Assigned Projects"
                value={report.assignedProjects.length}
                icon={Briefcase}
                tone="indigo"
              />
              <KpiCard
                label="Task Completion Rate"
                value={`${report.tasks.completionRate}%`}
                subtext={`${report.tasks.completed} / ${report.tasks.total} tasks`}
                icon={TrendingUp}
                tone="indigo"
              />
              <KpiCard
                label="Working Hours"
                value={`${report.attendance.totalWorkHours}h`}
                subtext={`${report.attendance.daysRecorded} days · ${report.attendance.lateDays} late`}
                icon={Clock}
                tone="violet"
              />
              <KpiCard
                label="Approved Leave / Perm"
                value={`${report.leaves.approvedDays}d`}
                subtext={`${report.permissions.approvedMinutes} permission mins`}
                icon={CalendarCheck2}
                tone="emerald"
              />
            </div>

            <Card
              title={`Tasks Breakdown (${report.filter.from} to ${report.filter.to})`}
            >
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.tasks.byStatus}>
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

            <div className="grid gap-6 lg:grid-cols-2">
              <Card title="Leave History">
                {report.leaves.history.length === 0 ? (
                  <p className="text-xs text-[#82747A]">No leave history in range.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {report.leaves.history.map((l) => (
                      <div key={l.id} className="flex justify-between border-b border-[#E8DDD6] pb-2">
                        <span>
                          {l.leaveType.name} ({l.startDate.slice(0, 10)} &rarr;{' '}
                          {l.endDate.slice(0, 10)})
                        </span>
                        <Badge tone={l.status === 'APPROVED' ? 'green' : 'slate'}>
                          {l.status} ({Number(l.totalDays)}d)
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card title="Permission History">
                {report.permissions.history.length === 0 ? (
                  <p className="text-xs text-[#82747A]">No permission history in range.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {report.permissions.history.map((p) => (
                      <div key={p.id} className="flex justify-between border-b border-[#E8DDD6] pb-2">
                        <span>
                          {p.requestDate.slice(0, 10)} ({p.startTime}-{p.endTime})
                        </span>
                        <Badge tone={p.status === 'APPROVED' ? 'green' : 'slate'}>
                          {p.status} ({p.durationMinutes}m)
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </>
      )}
    </div>
  );
}
