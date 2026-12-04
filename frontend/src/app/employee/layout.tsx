'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { AppShell } from '@/components/layout/AppShell';

export default function EmployeeLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === '/employee/login') {
    return <>{children}</>;
  }
  return <AppShell requiredRole="EMPLOYEE">{children}</AppShell>;
}
