import { attendanceService } from '@/services/attendanceService';
import { authService } from '@/services/authService';
import { departmentService } from '@/services/departmentService';
import { employeeService } from '@/services/employeeService';
import { followupService } from '@/services/followupService';
import { leaveService } from '@/services/leaveService';
import { permissionService } from '@/services/permissionService';
import { projectService } from '@/services/projectService';
import { reportService } from '@/services/reportService';
import { systemService } from '@/services/systemService';
import { taskService } from '@/services/taskService';
import type { Role } from '@/types/auth';

const PREFETCH_COOLDOWN_MS = 10000;
const recentPrefetches = new Map<string, number>();

function todayLocalDate(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

const ROUTE_PREFETCHERS: Record<string, () => Promise<unknown>> = {
  '/admin/dashboard': () => reportService.getAdminDashboard(),
  '/admin/employees': () =>
    Promise.all([
      employeeService.list({ status: '', page: 1, limit: 15 }),
      departmentService.list({ limit: 100 }),
      authService.listAdminUsers(),
    ]),
  '/admin/departments': () => departmentService.list({ page: 1, limit: 15 }),
  '/admin/projects': () => projectService.list({ status: '', page: 1, limit: 15 }),
  '/admin/tasks': () =>
    Promise.all([
      taskService.list({ status: '', priority: '', page: 1, limit: 15 }),
      projectService.list({ limit: 100 }),
      employeeService.list({ status: 'ACTIVE', limit: 100 }),
    ]),
  '/admin/followups': () =>
    Promise.all([
      followupService.list({ status: '', limit: 40 }),
      projectService.list({ limit: 100 }),
      employeeService.list({ status: 'ACTIVE', limit: 100 }),
    ]),
  '/admin/attendance': () => {
    const today = todayLocalDate();
    return Promise.all([
      employeeService.list({ status: 'ACTIVE', limit: 100 }),
      attendanceService.list({ from: today, to: today, limit: 500 }),
      attendanceService.listLateRequests({ limit: 50 }),
    ]);
  },
  '/admin/leaves': () =>
    Promise.all([
      leaveService.listRequests({ status: '', limit: 50 }),
      employeeService.list({ limit: 100 }),
    ]),
  '/admin/permissions': () =>
    Promise.all([
      permissionService.list({ status: '', limit: 50 }),
      employeeService.list({ limit: 100 }),
    ]),
  '/admin/reports': () =>
    Promise.all([projectService.list({ limit: 100 }), employeeService.list({ limit: 100 })]),
  '/admin/notifications': () => systemService.listNotifications({ limit: 40 }),

  '/employee/dashboard': () => reportService.getEmployeeDashboard(),
  '/employee/projects': () => projectService.list({ status: '', limit: 50 }),
  '/employee/tasks': () =>
    Promise.all([
      taskService.list({ status: '', priority: '', page: 1, limit: 15 }),
      projectService.list({ limit: 100 }),
    ]),
  '/employee/attendance': () =>
    Promise.all([
      attendanceService.list({ limit: 20 }),
      attendanceService.listLateRequests({ limit: 10 }),
    ]),
  '/employee/followups': () =>
    Promise.all([
      followupService.list({ status: '', limit: 40 }),
      projectService.list({ limit: 100 }),
    ]),
  '/employee/leaves': () =>
    Promise.all([
      leaveService.listTypes(),
      leaveService.listBalances(),
      leaveService.listRequests({ limit: 30 }),
    ]),
  '/employee/permissions': () => permissionService.list({ limit: 30 }),
  '/employee/notifications': () => systemService.listNotifications({ limit: 40 }),
  '/employee/profile': () => employeeService.getMyProfile(),
};

/**
 * Warm-prefetches primary GET queries for a target route on hover/focus/press
 * so navigating into the page resolves immediately from the API client cache.
 */
export function prefetchRouteData(href: string): void {
  const fetcher = ROUTE_PREFETCHERS[href];
  if (!fetcher) return;

  const now = Date.now();
  const lastAt = recentPrefetches.get(href) ?? 0;
  if (now - lastAt < PREFETCH_COOLDOWN_MS) return;

  recentPrefetches.set(href, now);
  void fetcher().catch(() => {
    recentPrefetches.delete(href);
  });
}

const ADMIN_WARM_ROUTES = [
  '/admin/dashboard',
  '/admin/projects',
  '/admin/tasks',
];

const EMPLOYEE_WARM_ROUTES = [
  '/employee/dashboard',
  '/employee/projects',
  '/employee/tasks',
];

/**
 * Gently warms only core portal routes in production after idle so initial load
 * and DB connections are not saturated by prefetching every admin/employee page.
 * All other routes still prefetch on hover/focus via prefetchRouteData().
 */
export function warmPortalApiCache(role: Role, employeeId?: string): () => void {
  if (process.env.NODE_ENV !== 'production') {
    return () => undefined;
  }

  let cancelled = false;
  const routes = role === 'ADMIN' ? ADMIN_WARM_ROUTES : EMPLOYEE_WARM_ROUTES;
  const timers: number[] = [];

  const startTimer = window.setTimeout(() => {
    routes.forEach((href, index) => {
      const t = window.setTimeout(() => {
        if (!cancelled) {
          prefetchRouteData(href);
        }
      }, index * 250);
      timers.push(t);
    });

    if (role === 'EMPLOYEE' && employeeId) {
      const reportTimer = window.setTimeout(() => {
        if (!cancelled) {
          void reportService.getEmployeeReport(employeeId, { period: 'monthly' }).catch(() => undefined);
        }
      }, routes.length * 250);
      timers.push(reportTimer);
    }
  }, 1500);

  timers.push(startTimer);
  return () => {
    cancelled = true;
    for (const t of timers) {
      window.clearTimeout(t);
    }
  };
}
