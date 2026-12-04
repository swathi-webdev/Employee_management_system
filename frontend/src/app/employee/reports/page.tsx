'use client';

import React from 'react';
import { useAuth } from '@/hooks/useAuth';
import { EmployeeReportView } from '@/features/reports/EmployeeReportView';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

export default function EmployeeReportsPage() {
  const { user, loading } = useAuth();
  const employeeId = user?.employee?.id;

  if (loading) {
    return <LoadingSpinner label="Loading employee report..." />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#30242A]">My Performance &amp; Attendance Report</h1>
        <p className="text-sm text-[#82747A]">
          Track your task completion rate, working hours, and leave/permission history.
        </p>
      </div>
      {employeeId ? (
        <EmployeeReportView employeeId={employeeId} />
      ) : (
        <Card>
          <EmptyState
            title="Data not found"
            description="No employee report data is available for your account."
          />
        </Card>
      )}
    </div>
  );
}
