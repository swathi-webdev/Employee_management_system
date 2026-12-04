export type ProjectStatus = 'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'ARCHIVED';

export interface ProjectMember {
  id: string;
  projectId: string;
  employeeId: string;
  projectRole: string;
  assignedAt: string;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    designation: string;
    department: { id: string; name: string; code: string } | null;
  };
}

export interface Project {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  startDate: string;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
  _count: {
    members: number;
    tasks: number;
  };
  members?: ProjectMember[];
}
