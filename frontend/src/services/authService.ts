import { apiClient } from '@/services/apiClient';
import type {
  ActivateAccountPayload,
  ChangePasswordPayload,
  CreateAdminUserPayload,
  CreateAdminUserResponse,
  LoginPayload,
  RegisterAdminPayload,
  SafeUser
} from '@/types/auth';

export const authService = {
  async login(payload: LoginPayload): Promise<SafeUser> {
    const res = await apiClient.post<{ user: SafeUser }>('/auth/login', payload);
    return res.data.user;
  },

  async registerAdmin(payload: RegisterAdminPayload): Promise<SafeUser> {
    const res = await apiClient.post<{ user: SafeUser }>('/auth/register-admin', payload);
    return res.data.user;
  },

  async listAdminUsers(): Promise<SafeUser[]> {
    const res = await apiClient.get<SafeUser[]>('/auth/admin-users');
    return res.data;
  },

  async createAdminUser(payload: CreateAdminUserPayload): Promise<CreateAdminUserResponse> {
    const res = await apiClient.post<CreateAdminUserResponse>('/auth/admin-users', payload);
    return res.data;
  },

  async logout(): Promise<void> {
    await apiClient.post('/auth/logout');
  },

  async getMe(): Promise<SafeUser> {
    const res = await apiClient.get<{ user: SafeUser }>('/auth/me');
    return res.data.user;
  },

  async changePassword(payload: ChangePasswordPayload): Promise<SafeUser> {
    const res = await apiClient.post<{ user: SafeUser }>('/auth/change-password', payload);
    return res.data.user;
  },

  async activate(payload: ActivateAccountPayload): Promise<SafeUser> {
    const res = await apiClient.post<{ user: SafeUser }>('/auth/activate', payload);
    return res.data.user;
  }
};
