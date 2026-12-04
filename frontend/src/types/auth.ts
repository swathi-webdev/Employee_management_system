export type Role = 'ADMIN' | 'EMPLOYEE';
export type EmployeeStatus = 'ACTIVE' | 'INACTIVE';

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

export interface SafeUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  employee: SafeEmployeeSummary | null;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterAdminPayload {
  email: string;
  password: string;
}

export interface CreateAdminUserPayload {
  email: string;
  password?: string;
  mustChangePassword?: boolean;
}

export interface CreateAdminUserResponse {
  user: SafeUser;
  temporaryPassword?: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface ActivateAccountPayload {
  token: string;
  newPassword: string;
}
