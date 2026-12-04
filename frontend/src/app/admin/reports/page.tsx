'use client';

import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { AlertTriangle, CheckSquare, TrendingUp, Users } from 'lucide-react';
import { employeeService } from '@/services/employeeService';
import { projectService } from '@/services/projectService';
import { reportService } from '@/services/reportService';
import { peekApiCache } from '@/services/apiClient';
import type { EmployeeRecord } from '@/types/organization';
import type { Project } from '@/types/project';
import type { ProjectReportData } from '@/types/report';
import { EmployeeReportView } from '@/features/reports/EmployeeReportView';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { KpiCard } from '@/components/ui/KpiCard';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Select } from '@/components/ui/Select';

export default function AdminReportsPage() {
  const initialProjects = peekApiCache<Project[]>('/projects?limit=100')?.data;
  const initialEmps = peekApiCache<EmployeeRecord[]>('/employees?limit=100')?.data;
  const hasInitialCache = Boolean(initialProjects && initialEmps);

  const [tab, setTab] = useState<'PROJECT' | 'EMPLOYEE'>('EMPLOYEE');
  const [projects, setProjects] = useState<Project[]>(initialProjects ?? []);
  const [employees, setEmployees] = useState<EmployeeRecord[]>(initialEmps ?? []);
  const [selectedProjectId, setSelectedProjectId] = useState(initialProjects?.[0]?.id ?? '');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(initialEmps?.[0]?.id ?? '');
  const [projectReport, setProjectReport] = useState<ProjectReportData | null>(null);
  const [loading, setLoading] = useState(!hasInitialCache);

  useEffect(() => {
    Promise.all([projectService.list({ limit: 100 }), employeeService.list({ limit: 100 })])
      .then(([pRes, eRes]) => {
        setProjects(pRes.data);
        setEmployees(eRes.data);
        setSelectedProjectId((prev) => prev || pRes.data[0]?.id || '');
        setSelectedEmployeeId((prev) => prev || eRes.data[0]?.id || '');
      })
      .catch(() => {
        if (!hasInitialCache) {
          setProjects([]);
          setEmployees([]);
        }
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (tab !== 'PROJECT' || !selectedProjectId) return;
    reportService
      .getProjectReport(selectedProjectId)
      .then((res) => setProjectReport(res.data ?? null))
      .catch(() => setProjectReport(null));
  }, [tab, selectedProjectId]);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">Reports</h1>
          <p className="text-sm text-[#82747A]">
            Project progress analytics and individual employee performance reports.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant={tab === 'EMPLOYEE' ? 'primary' : 'outline'}
            onClick={() => setTab('EMPLOYEE')}
          >
            Employee Report
          </Button>
          <Button
            variant={tab === 'PROJECT' ? 'primary' : 'outline'}
            onClick={() => setTab('PROJECT')}
          >
            Project Report
          </Button>
        </div>
      </div>

      {tab === 'PROJECT' ? (
        <div className="space-y-6">
          <div className="max-w-md">
            <Select
              label="Select Project"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} - {p.name}
                </option>
              ))}
            </Select>
          </div>

          {!projectReport ? (
            <Card>
              <EmptyState
                title="Data not found"
                description="No project report data is available."
              />
            </Card>
          ) : (
            <>
              <div className="stagger-children grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label="Progress"
                  value={`${projectReport.summary.progressPercent}%`}
                  icon={TrendingUp}
                  tone="indigo"
                />
                <KpiCard
                  label="Total Tasks"
                  value={projectReport.summary.totalTasks}
                  icon={CheckSquare}
                  tone="indigo"
                />
                <KpiCard
                  label="Overdue"
                  value={projectReport.summary.overdueTasks}
                  icon={AlertTriangle}
                  tone="rose"
                />
                <KpiCard
                  label="Team Members"
                  value={projectReport.summary.memberCount}
                  icon={Users}
                  tone="violet"
                />
              </div>

              <Card title="Project Completion Progress">
                <ProgressBar
                  label="Overall Task Completion"
                  value={projectReport.summary.progressPercent}
                  max={100}
                  tone="burgundy"
                  showValue
                />
              </Card>

              <Card title="Employee-Wise Contribution">
                <div className="h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={projectReport.employeeContribution}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E8DDD6" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#82747A' }} />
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
                        dataKey="assignedTasks"
                        name="Assigned"
                        fill="#D9A6A9"
                        radius={[4, 4, 0, 0]}
                        isAnimationActive={true}
                        animationDuration={700}
                      />
                      <Bar
                        dataKey="completedTasks"
                        name="Completed"
                        fill="#641E32"
                        radius={[4, 4, 0, 0]}
                        isAnimationActive={true}
                        animationDuration={800}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="max-w-md">
            <Select
              label="Select Employee"
              value={selectedEmployeeId}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode} - {e.firstName} {e.lastName}
                </option>
              ))}
            </Select>
          </div>
          {selectedEmployeeId ? (
            <EmployeeReportView employeeId={selectedEmployeeId} />
          ) : (
            <Card>
              <EmptyState
                title="Data not found"
                description="No employee report data is available."
              />
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
