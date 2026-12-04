import { Role, EmployeeStatus } from '@prisma/client';

export interface SafeEmployeeSummary {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  designation: string;
  status: EmployeeStatus;
  department: {
    id: string;
    name: string;
    code: string;
  } | null;
}

export interface SafeUserDTO {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  employee: SafeEmployeeSummary | null;
}

export interface LoginResult {
  user: SafeUserDTO;
  accessToken: string;
  csrfToken: string;
}

export interface AdminResetPasswordResult {
  userId: string;
  email: string;
  temporaryPassword?: string;
  activationToken?: string;
  activationExpiresAt?: Date;
}

export interface CreateAdminUserResult {
  user: SafeUserDTO;
  temporaryPassword?: string;
}
