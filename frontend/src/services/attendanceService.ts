import { apiClient } from '@/services/apiClient';
import type {
  AttendanceRecord,
  AttendanceStatus,
  LatePermissionStatus,
  LatePunchRequest,
  TodayAttendanceStatus
} from '@/types/attendance';

export const attendanceService = {
  getToday() {
    return apiClient.get<TodayAttendanceStatus>('/attendance/today');
  },

  punchIn() {
    return apiClient.post<AttendanceRecord>('/attendance/punch-in');
  },

  punchOut() {
    return apiClient.post<AttendanceRecord>('/attendance/punch-out');
  },

  list(params?: {
    employeeId?: string;
    from?: string;
    to?: string;
    status?: AttendanceStatus | '';
    page?: number;
    limit?: number;
  }) {
    const sp = new URLSearchParams();
    if (params?.employeeId) sp.set('employeeId', params.employeeId);
    if (params?.from) sp.set('from', params.from);
    if (params?.to) sp.set('to', params.to);
    if (params?.status) sp.set('status', params.status);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return apiClient.get<AttendanceRecord[]>(`/attendance${qs ? `?${qs}` : ''}`);
  },

  createLateRequest(payload: {
    targetDate: string;
    requestedWindowStart: string;
    requestedWindowEnd: string;
    reason: string;
  }) {
    return apiClient.post<LatePunchRequest>('/attendance/late-requests', payload);
  },

  listLateRequests(params?: {
    status?: LatePermissionStatus | '';
    page?: number;
    limit?: number;
  }) {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return apiClient.get<LatePunchRequest[]>(
      `/attendance/late-requests${qs ? `?${qs}` : ''}`
    );
  },

  approveLateRequest(id: string, payload: { adminRemarks?: string | null; approvedUntil?: string }) {
    return apiClient.patch<LatePunchRequest>(`/attendance/late-requests/${id}/approve`, payload);
  },

  rejectLateRequest(id: string, payload: { adminRemarks?: string | null }) {
    return apiClient.patch<LatePunchRequest>(`/attendance/late-requests/${id}/reject`, payload);
  }
};
