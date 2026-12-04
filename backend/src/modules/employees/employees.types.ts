import { EmployeeStatus, Role } from '@prisma/client';

export interface EmployeeDTO {
  id: string;
  userId: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  designation: string;
  phone: string | null;
  joinDate: Date;
  status: EmployeeStatus;
  departmentId: string | null;
  department: {
    id: string;
    name: string;
    code: string;
  } | null;
  user: {
    id: string;
    email: string;
    role: Role;
    isActive: boolean;
    mustChangePassword: boolean;
    lastLoginAt: Date | null;
    currentPassword?: string | null;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateEmployeeResult {
  employee: EmployeeDTO;
  issuedCredentials: {
    mode: 'TEMPORARY_PASSWORD' | 'CUSTOM_PASSWORD' | 'ACTIVATION_LINK';
    temporaryPassword?: string;
    activationToken?: string;
    activationExpiresAt?: Date;
  };
}
