import type { EmployeeStatus, Role } from './auth';

export interface Department {
  id: string;
  name: string;
  code: string;
  description: string | null;
  managerId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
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

export interface EmployeeRecord {
  id: string;
  userId: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  designation: string;
  phone: string | null;
  joinDate: string;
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
    lastLoginAt: string | null;
    currentPassword?: string | null;
  };
  createdAt: string;
  updatedAt: string;
}

export interface CreateEmployeeResponse {
  employee: EmployeeRecord;
  issuedCredentials: {
    mode: 'TEMPORARY_PASSWORD' | 'CUSTOM_PASSWORD' | 'ACTIVATION_LINK';
    temporaryPassword?: string;
    activationToken?: string;
    activationExpiresAt?: string;
  };
}
