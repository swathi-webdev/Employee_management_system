import { apiClient } from '@/services/apiClient';
import type {
  AdminDashboardReport,
  EmployeeDashboardReport,
  EmployeeReportData,
  ProjectReportData
} from '@/types/report';

export const reportService = {
  getAdminDashboard() {
    return apiClient.get<AdminDashboardReport>('/reports/admin-dashboard');
  },

  getEmployeeDashboard() {
    return apiClient.get<EmployeeDashboardReport>('/reports/employee-dashboard');
  },

  getProjectReport(projectId: string) {
    return apiClient.get<ProjectReportData>(`/reports/projects/${projectId}`);
  },

  getEmployeeReport(
    employeeId: string,
    params: {
      period: 'daily' | 'weekly' | 'monthly' | 'custom';
      from?: string;
      to?: string;
    }
  ) {
    const sp = new URLSearchParams({ period: params.period });
    if (params.period === 'custom' && params.from && params.to) {
      sp.set('from', params.from);
      sp.set('to', params.to);
    }
    return apiClient.get<EmployeeReportData>(`/reports/employees/${employeeId}?${sp.toString()}`);
  }
};
