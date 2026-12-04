import React, { Suspense } from 'react';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { TaskWorkspace } from '@/features/tasks/TaskWorkspace';

export default function EmployeeTasksPage() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <TaskWorkspace mode="EMPLOYEE" />
    </Suspense>
  );
}
