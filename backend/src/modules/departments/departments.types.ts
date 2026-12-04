export interface DepartmentDTO {
  id: string;
  name: string;
  code: string;
  description: string | null;
  managerId: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  manager: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
  } | null;
  _count?: {
    employees: number;
  };
}
