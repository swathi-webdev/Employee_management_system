export interface StatusCount {
  status: string;
  count: number;
}

export interface AdminDashboardReport {
  employees: { total: number; active: number; inactive: number };
  projects: { total: number; byStatus: StatusCount[] };
  tasks: { total: number; overdue: number; byStatus: StatusCount[] };
  todayAttendance: {
    date: string;
    timezone: string;
    punchedIn: number;
    present: number;
    latePresent: number;
    openSessions: number;
    notPunchedIn: number;
    pendingLateRequests: number;
  };
  pendingApprovals: {
    leaves: number;
    permissions: number;
    latePunchIns: number;
  };
}

export interface EmployeeDashboardReport {
  employeeId: string;
  organizationDate: string;
  assignedProjectsCount: number;
  openFollowupsCount: number;
  todayAttendance: {
    id: string;
    punchInAt: string;
    punchOutAt: string | null;
    workMinutes?: number | null;
    status: string;
  } | null;
  tasksByStatus: StatusCount[];
  leaveBalances: {
    code: string;
    name: string;
    allocatedDays: number;
    usedDays: number;
    remainingDays: number;
  }[];
}

export interface ProjectReportData {
  project: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    status: string;
    startDate: string;
    endDate: string | null;
  };
  summary: {
    memberCount: number;
    totalTasks: number;
    completedTasks: number;
    overdueTasks: number;
    progressPercent: number;
  };
  tasksByStatus: StatusCount[];
  employeeContribution: {
    employeeId: string;
    employeeCode: string;
    name: string;
    designation: string;
    projectRole: string;
    assignedTasks: number;
    completedTasks: number;
    inProgressTasks: number;
    overdueTasks: number;
    completionRate: number;
  }[];
}

export interface EmployeeReportData {
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    designation: string;
    department: { id: string; name: string; code: string } | null;
  };
  filter: {
    period: 'daily' | 'weekly' | 'monthly' | 'custom';
    from: string;
    to: string;
  };
  assignedProjects: {
    id: string;
    code: string;
    name: string;
    status: string;
    projectRole: string;
  }[];
  tasks: {
    total: number;
    completed: number;
    overdue: number;
    completionRate: number;
    byStatus: StatusCount[];
  };
  attendance: {
    daysRecorded: number;
    lateDays: number;
    totalWorkMinutes: number;
    totalWorkHours: number;
    records: {
      id: string;
      attendanceDate: string;
      punchInAt: string;
      punchOutAt: string | null;
      workMinutes: number | null;
      status: string;
    }[];
  };
  leaves: {
    approvedDays: number;
    history: {
      id: string;
      startDate: string;
      endDate: string;
      totalDays: number;
      status: string;
      leaveType: { code: string; name: string };
    }[];
  };
  permissions: {
    approvedMinutes: number;
    history: {
      id: string;
      requestDate: string;
      startTime: string;
      endTime: string;
      durationMinutes: number;
      status: string;
    }[];
  };
}
