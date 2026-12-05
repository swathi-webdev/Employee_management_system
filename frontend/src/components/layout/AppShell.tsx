'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CalendarCheck2,
  CheckCheck,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileCheck2,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareMore,
  PanelLeftClose,
  PanelLeftOpen,
  UserCircle2,
  Users,
  X
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { RealtimeProvider, useRealtime, useRealtimeRefresh } from '@/hooks/useRealtime';
import { systemService } from '@/services/systemService';
import { prefetchRouteData, warmPortalApiCache } from '@/lib/routePrefetch';
import type { Role, SafeUser } from '@/types/auth';
import type { NotificationItem } from '@/types/system';
import { AnimatedBackground } from '@/components/ui/AnimatedBackground';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

const AiAssistantWidget = dynamic(
  () => import('@/components/ai/AiAssistantWidget').then((mod) => mod.AiAssistantWidget),
  { ssr: false }
);

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_NAV: NavItem[] = [
  { href: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/admin/employees', label: 'Employees', icon: Users },
  { href: '/admin/departments', label: 'Departments', icon: Building2 },
  { href: '/admin/projects', label: 'Projects', icon: FolderKanban },
  { href: '/admin/tasks', label: 'Tasks', icon: CheckSquare },
  { href: '/admin/followups', label: 'Follow-ups', icon: MessageSquareMore },
  { href: '/admin/attendance', label: 'Attendance', icon: Clock },
  { href: '/admin/leaves', label: 'Leave Management', icon: CalendarCheck2 },
  { href: '/admin/permissions', label: 'Permissions', icon: FileCheck2 },
  { href: '/admin/reports', label: 'Reports', icon: BarChart3 },
  { href: '/admin/notifications', label: 'Notifications', icon: Bell }
];

const EMPLOYEE_NAV: NavItem[] = [
  { href: '/employee/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/employee/projects', label: 'My Projects', icon: Briefcase },
  { href: '/employee/tasks', label: 'My Tasks', icon: CheckSquare },
  { href: '/employee/attendance', label: 'Attendance', icon: Clock },
  { href: '/employee/followups', label: 'Follow-ups', icon: MessageSquareMore },
  { href: '/employee/leaves', label: 'Leave Management', icon: CalendarCheck2 },
  { href: '/employee/permissions', label: 'Permissions', icon: FileCheck2 },
  { href: '/employee/reports', label: 'My Report', icon: BarChart3 },
  { href: '/employee/notifications', label: 'Notifications', icon: Bell },
  { href: '/employee/profile', label: 'Profile', icon: UserCircle2 }
];

export function AppShell({
  requiredRole,
  children
}: {
  requiredRole: Role;
  children: React.ReactNode;
}) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [justLoggedIn, setJustLoggedIn] = useState(false);
  const [welcomePopup, setWelcomePopup] = useState<{ name: string; role: Role } | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace(requiredRole === 'ADMIN' ? '/admin/login' : '/employee/login');
      return;
    }
    if (user.role !== requiredRole) {
      router.replace(user.role === 'ADMIN' ? '/admin/dashboard' : '/employee/dashboard');
    }
  }, [loading, user, requiredRole, router]);

  useEffect(() => {
    if (typeof window === 'undefined' || !user) return;
    if (window.sessionStorage.getItem('ems_just_logged_in') === '1') {
      window.sessionStorage.removeItem('ems_just_logged_in');
      setJustLoggedIn(true);
    }
    const raw = window.sessionStorage.getItem('ems_welcome_toast');
    if (!raw) return;
    window.sessionStorage.removeItem('ems_welcome_toast');
    try {
      const parsed = JSON.parse(raw) as { name?: string; role?: Role };
      setWelcomePopup({
        name: parsed.name ?? user.email,
        role: parsed.role ?? user.role
      });
    } catch {
      setWelcomePopup({ name: user.email, role: user.role });
    }
  }, [user]);

  useEffect(() => {
    if (!welcomePopup) return;
    const timer = window.setTimeout(() => setWelcomePopup(null), 4500);
    return () => window.clearTimeout(timer);
  }, [welcomePopup]);

  if (loading || !user || user.role !== requiredRole) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F8F3EF]">
        <AnimatedBackground variant="workspace" showBottomWaves={false} />
        <div className="relative z-10">
          <LoadingSpinner label="Verifying session..." />
        </div>
      </div>
    );
  }

  async function handleLogout() {
    await logout();
    router.replace(requiredRole === 'ADMIN' ? '/admin/login' : '/employee/login');
  }

  return (
    <RealtimeProvider portal={requiredRole}>
      <AppShellLayout
        requiredRole={requiredRole}
        user={user}
        pathname={pathname}
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        justLoggedIn={justLoggedIn}
        welcomePopup={welcomePopup}
        setWelcomePopup={setWelcomePopup}
        onLogout={handleLogout}
      >
        {children}
      </AppShellLayout>
    </RealtimeProvider>
  );
}

function resolveNotificationTarget(role: Role, entityType: string | null): string {
  const prefix = role === 'ADMIN' ? '/admin' : '/employee';
  switch (entityType) {
    case 'LEAVE_REQUEST':
      return `${prefix}/leaves`;
    case 'PERMISSION_REQUEST':
      return `${prefix}/permissions`;
    case 'ATTENDANCE_PERMISSION':
    case 'ATTENDANCE':
      return `${prefix}/attendance`;
    case 'FOLLOWUP':
      return `${prefix}/followups`;
    case 'TASK':
      return `${prefix}/tasks`;
    case 'PROJECT':
      return `${prefix}/projects`;
    default:
      return `${prefix}/notifications`;
  }
}

function AppShellLayout({
  requiredRole,
  user,
  pathname,
  sidebarOpen,
  setSidebarOpen,
  justLoggedIn,
  welcomePopup,
  setWelcomePopup,
  onLogout,
  children
}: {
  requiredRole: Role;
  user: SafeUser;
  pathname: string;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  justLoggedIn: boolean;
  welcomePopup: { name: string; role: Role } | null;
  setWelcomePopup: (popup: { name: string; role: Role } | null) => void;
  onLogout: () => Promise<void>;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { unreadCount, refreshUnreadCount, toasts, dismissToast } = useRealtime();
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifItems, setNotifItems] = useState<NotificationItem[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [navigatingHref, setNavigatingHref] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNavigatingHref(null);
  }, [pathname]);

  useEffect(() => {
    if (!navigatingHref) return;
    const timeoutId = window.setTimeout(() => {
      setNavigatingHref(null);
    }, 6000);
    return () => window.clearTimeout(timeoutId);
  }, [navigatingHref]);

  const navItems = requiredRole === 'ADMIN' ? ADMIN_NAV : EMPLOYEE_NAV;
  const activeNavLabel =
    navItems.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
      ?.label ?? 'Workspace';

  const isProd = process.env.NODE_ENV === 'production';

  useEffect(() => {
    const cancelWarm = warmPortalApiCache(requiredRole, user.employee?.id);
    if (!isProd) {
      return () => {
        cancelWarm();
      };
    }

    let cancelled = false;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const timers: number[] = [];

    const runPrefetch = () => {
      if (cancelled) return;
      const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';
      const others = navItems.filter(
        (item) => currentPath !== item.href && !currentPath.startsWith(`${item.href}/`)
      );
      others.forEach((item, index) => {
        const id = window.setTimeout(() => {
          if (!cancelled) {
            router.prefetch(item.href);
          }
        }, index * 60);
        timers.push(id);
      });
    };

    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(runPrefetch, { timeout: 800 });
      return () => {
        cancelled = true;
        cancelWarm();
        timers.forEach((id) => window.clearTimeout(id));
        win.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = window.setTimeout(runPrefetch, 200);
    return () => {
      cancelled = true;
      cancelWarm();
      timers.forEach((id) => window.clearTimeout(id));
      window.clearTimeout(timerId);
    };
  }, [isProd, navItems, requiredRole, router, user.employee?.id]);
  const displayName = user.employee
    ? `${user.employee.firstName} ${user.employee.lastName}`
    : user.email;
  const notificationsHref =
    requiredRole === 'ADMIN' ? '/admin/notifications' : '/employee/notifications';

  const loadNotifDropdown = useCallback(async (silent = false) => {
    if (!silent) setNotifLoading(true);
    try {
      const res = await systemService.listNotifications({ limit: 15 });
      setNotifItems(res.data.items);
    } catch {
      // Keep existing list on transient error
    } finally {
      if (!silent) setNotifLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!notifOpen) return;
    void loadNotifDropdown();
  }, [notifOpen, loadNotifDropdown]);

  useRealtimeRefresh('*', () => {
    if (notifOpen) {
      void loadNotifDropdown(true);
    }
  });

  useEffect(() => {
    if (!notifOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') setNotifOpen(false);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [notifOpen]);

  function handleNotificationClick(item: NotificationItem) {
    setNotifOpen(false);
    const target = resolveNotificationTarget(requiredRole, item.entityType);
    if (pathname !== target) {
      setNavigatingHref(target);
      prefetchRouteData(target);
    }
    router.push(target);
    if (!item.isRead) {
      void systemService
        .markNotificationRead(item.id)
        .then(() => refreshUnreadCount())
        .catch(() => undefined);
    }
  }

  async function handleMarkAllNotifRead() {
    try {
      await systemService.markAllNotificationsRead();
      await Promise.all([loadNotifDropdown(true), refreshUnreadCount()]);
    } catch {
      // Ignore error
    }
  }

  return (
    <div className="relative flex min-h-screen w-full overflow-x-hidden bg-[#F8F3EF] text-[#30242A]">
      <AnimatedBackground variant="workspace" showBottomWaves={false} />

      {/* Live Toast Stack (Post-login Welcome + Instant Notifications / Approvals) */}
      {(welcomePopup || toasts.length > 0) && (
        <div className="fixed top-4 right-3 left-3 z-50 flex flex-col gap-2.5 sm:top-5 sm:right-5 sm:left-auto sm:w-96">
          {welcomePopup && (
            <div
              role="status"
              className="animate-pop-in relative flex items-start gap-3 overflow-hidden rounded-xl border border-[#E8DDD6] bg-[#FFFDFC] p-4 shadow-lg"
            >
              <div className="animate-check-pop flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#641E32] text-white">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#30242A]">Welcome, {welcomePopup.name}</p>
                <p className="mt-0.5 text-xs text-[#82747A]">
                  Signed in to {welcomePopup.role === 'ADMIN' ? 'Admin Console' : 'Employee Workspace'}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWelcomePopup(null)}
                className="rounded-lg p-1 text-[#82747A] transition hover:bg-[#F4E5E9] hover:text-[#641E32]"
                aria-label="Close welcome notification"
              >
                <X className="h-4 w-4" />
              </button>
              <div
                className="animate-toast-progress absolute inset-x-0 bottom-0 h-0.5 bg-[#641E32]"
                style={{ '--toast-duration': '4500ms' } as React.CSSProperties}
              />
            </div>
          )}

          {toasts.map((toast) => (
            <div
              key={toast.id}
              role="status"
              className="animate-pop-in relative flex items-start gap-3 overflow-hidden rounded-xl border border-[#E8DDD6] bg-[#FFFDFC] p-4 shadow-lg"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#641E32] text-white">
                <Bell className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <Link
                  href={toast.href}
                  onClick={() => dismissToast(toast.id)}
                  className="block text-sm font-semibold text-[#30242A] hover:text-[#641E32]"
                >
                  {toast.title}
                </Link>
                <p className="mt-0.5 text-xs text-[#82747A]">{toast.message}</p>
                <Link
                  href={toast.href}
                  onClick={() => dismissToast(toast.id)}
                  className="mt-1 inline-block text-[11px] font-semibold text-[#641E32] hover:underline"
                >
                  View details &rarr;
                </Link>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="rounded-lg p-1 text-[#82747A] transition hover:bg-[#F4E5E9] hover:text-[#641E32]"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
              <div
                className="animate-toast-progress absolute inset-x-0 bottom-0 h-0.5 bg-[#8F344B]"
                style={{ '--toast-duration': '6500ms' } as React.CSSProperties}
              />
            </div>
          ))}
        </div>
      )}

      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="animate-backdrop-in fixed inset-0 z-30 bg-[#30242A]/50 backdrop-blur-[2px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Deep Burgundy Sidebar (~250px, collapsible on desktop) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex max-w-[85vw] shrink-0 flex-col overflow-y-auto border-r border-[#3B101E] bg-[#491526] text-[#EBDDE1] shadow-lg transition-all duration-200 lg:static lg:translate-x-0 ${
          justLoggedIn ? 'lg:animate-sidebar-enter' : ''
        } ${
          sidebarCollapsed ? 'w-[250px] lg:w-[76px]' : 'w-[250px]'
        } ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#641E32] px-4">
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <span className="text-sm font-bold tracking-wider text-white">EMS PORTAL</span>
              <p className="truncate text-[11px] text-[#D9A6A9]">
                {requiredRole === 'ADMIN' ? 'Admin Console' : 'Employee Workspace'}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            className="hidden rounded-lg p-1.5 text-[#D9A6A9] transition hover:bg-[#641E32] hover:text-white lg:inline-flex"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1 text-[#D9A6A9] hover:bg-[#641E32] hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const isHighlighted = navigatingHref ? navigatingHref === item.href : active;
            const isNotificationsNav = item.href === notificationsHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                title={sidebarCollapsed ? item.label : undefined}
                onMouseEnter={() => {
                  router.prefetch(item.href);
                  prefetchRouteData(item.href);
                }}
                onFocus={() => {
                  router.prefetch(item.href);
                  prefetchRouteData(item.href);
                }}
                onPointerDown={(e) => {
                  if (e.button === 0 && !active) {
                    router.prefetch(item.href);
                    prefetchRouteData(item.href);
                  }
                }}
                onClick={() => {
                  setSidebarOpen(false);
                  if (!active) {
                    setNavigatingHref(item.href);
                  }
                }}
                className={`group flex items-center justify-between gap-2.5 rounded-lg px-3.5 py-2.5 text-[14px] font-medium transition-all duration-150 active:scale-[0.985] ${
                  sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''
                } ${
                  isHighlighted
                    ? 'bg-[#8F344B] text-white shadow-xs'
                    : 'text-[#EBDDE1] hover:bg-[#641E32] hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110 ${
                      isHighlighted ? 'text-white' : 'text-[#D9A6A9] group-hover:text-white'
                    }`}
                  />
                  <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                    {item.label}
                  </span>
                </span>
                {isNotificationsNav && unreadCount > 0 && (
                  <span
                    className={`rounded-full bg-[#D9A6A9] px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#491526] ${
                      sidebarCollapsed ? 'lg:hidden' : ''
                    }`}
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#641E32] p-3">
          {!sidebarCollapsed && (
            <div className="mb-2.5 rounded-lg bg-[#641E32]/70 px-3 py-2.5">
              <p className="truncate text-xs font-semibold text-white">{displayName}</p>
              <p className="truncate text-[11px] text-[#D9A6A9]">{user.email}</p>
            </div>
          )}
          <button
            type="button"
            onClick={onLogout}
            title="Sign Out"
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#EBDDE1] transition-colors hover:bg-[#641E32] hover:text-white ${
              sidebarCollapsed ? 'lg:justify-center' : ''
            }`}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0 text-[#D9A6A9]" />
            <span className={sidebarCollapsed ? 'lg:hidden' : ''}>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`relative z-10 flex min-w-0 flex-1 flex-col overflow-x-hidden ${
          justLoggedIn ? 'animate-workspace-reveal' : ''
        }`}
      >
        {navigatingHref && (
          <div
            aria-hidden="true"
            className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-[#F4E5E9]"
          >
            <div className="animate-nav-progress h-full w-1/2 rounded-full bg-[#641E32]" />
          </div>
        )}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-[#E8DDD6] bg-[#FFFDFC]/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-[#E8DDD6] p-2 text-[#30242A] hover:bg-[#F4E5E9] hover:text-[#641E32] lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="inline-flex shrink-0 items-center rounded-full bg-[#F4E5E9] px-3 py-1 text-xs font-semibold text-[#641E32]">
              {user.role}
            </span>
            <span className="hidden truncate text-xs font-medium text-[#82747A] sm:inline">
              / {activeNavLabel}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div ref={notifContainerRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-expanded={notifOpen}
                aria-haspopup="true"
                aria-label="Notifications"
                className="group relative rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] p-2 text-[#82747A] transition hover:bg-[#F4E5E9] hover:text-[#641E32]"
              >
                <Bell className="h-4 w-4 transition-transform duration-200 group-hover:rotate-12 group-hover:scale-110" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#641E32] px-1 text-[10px] font-bold leading-none text-white">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="animate-pop-in absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-[#E8DDD6] bg-[#FFFDFC] shadow-xl sm:w-96">
                  <div className="flex items-center justify-between border-b border-[#E8DDD6] px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold text-[#30242A]">Notifications</p>
                      <p className="text-[11px] text-[#82747A]">
                        {unreadCount} unread notification{unreadCount === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllNotifRead}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E8DDD6] px-2 py-1 text-[11px] font-medium text-[#641E32] hover:bg-[#F4E5E9]"
                        >
                          <CheckCheck className="h-3 w-3" />
                          Mark all read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        aria-label="Close notifications"
                        className="rounded-lg p-1 text-[#82747A] hover:bg-[#F4E5E9] hover:text-[#641E32]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="max-h-80 divide-y divide-[#E8DDD6] overflow-y-auto">
                    {notifLoading ? (
                      <div className="p-6 text-center text-xs text-[#82747A]">
                        Loading notifications...
                      </div>
                    ) : notifItems.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#82747A]">
                        No notifications yet.
                      </div>
                    ) : (
                      notifItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void handleNotificationClick(item)}
                          className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition hover:bg-[#FAF0F1] ${
                            item.isRead ? 'opacity-75' : 'bg-[#F4E5E9]/45'
                          }`}
                        >
                          <span
                            className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                              item.isRead ? 'bg-[#D9A6A9]' : 'bg-[#641E32]'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-[#30242A]">
                              {item.title}
                            </p>
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-[#82747A]">
                              {item.message}
                            </p>
                            <p className="mt-1 text-[10px] text-[#82747A]">
                              {new Date(item.createdAt).toLocaleString()}
                            </p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>

                  <div className="border-t border-[#E8DDD6] bg-[#F8F3EF] px-4 py-2.5 text-center">
                    <Link
                      href={notificationsHref}
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-semibold text-[#641E32] hover:underline"
                    >
                      View all notifications &rarr;
                    </Link>
                  </div>
                </div>
              )}
            </div>
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-[#30242A]">{displayName}</p>
              <p className="text-[11px] text-[#82747A]">
                {user.employee?.designation ?? 'System Administrator'}
              </p>
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-7">
          <div key={pathname} className="animate-page-enter">
            {children}
          </div>
        </main>
      </div>

      <AiAssistantWidget
        user={user}
        onMutationApplied={() => {
          void refreshUnreadCount();
          router.refresh();
        }}
      />
    </div>
  );
}
