import { ProjectStatus } from '@prisma/client';

export interface ProjectMemberDTO {
  id: string;
  projectId: string;
  employeeId: string;
  projectRole: string;
  assignedAt: Date;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    designation: string;
    department: { id: string; name: string; code: string } | null;
  };
}

export interface ProjectDTO {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  startDate: Date;
  endDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
  _count: {
    members: number;
    tasks: number;
  };
}
