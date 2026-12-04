'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { CheckCircle2, Loader2, LockKeyhole, ShieldCheck, ShieldPlus, UserCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { authService } from '@/services/authService';
import { ApiClientError, invalidateApiCache } from '@/services/apiClient';
import { AnimatedBackground } from '@/components/ui/AnimatedBackground';
import { prefetchRouteData, warmPortalApiCache } from '@/lib/routePrefetch';
import { Button } from '@/components/ui/Button';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Input } from '@/components/ui/Input';

export type PortalLoginMode = 'general' | 'admin' | 'employee';

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid work email'),
  password: z.string().min(1, 'Password is required')
});

const registerAdminSchema = z
  .object({
    email: z.string().trim().email('Please enter a valid work email'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Include at least one uppercase letter')
      .regex(/[a-z]/, 'Include at least one lowercase letter')
      .regex(/[0-9]/, 'Include at least one digit'),
    confirmPassword: z.string().min(1, 'Please confirm your password')
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match'
  });

async function storeBrowserPasswordCredential(
  email: string,
  password: string,
  displayName?: string
) {
  if (typeof window === 'undefined') return;
  try {
    const win = window as unknown as {
      PasswordCredential?: new (init: {
        id: string;
        password: string;
        name?: string;
      }) => Credential;
    };
    if (win.PasswordCredential && navigator.credentials?.store) {
      const cred = new win.PasswordCredential({
        id: email,
        password,
        name: displayName ?? email
      });
      await navigator.credentials.store(cred);
    }
  } catch {
    // Browser credential storage is optional; ignore unsupported contexts
  }
}

export function PortalAuthCard({ portalMode }: { portalMode: PortalLoginMode }) {
  const router = useRouter();
  const { setUser, logout } = useAuth();
  const [formView, setFormView] = useState<'signin' | 'register-admin'>('signin');
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loginSuccessState, setLoginSuccessState] = useState<{
    name: string;
    role: 'ADMIN' | 'EMPLOYEE';
  } | null>(null);

  const storageKey = `ems_saved_email_${portalMode}`;
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberLogin, setRememberLogin] = useState(true);
  const [loginErrors, setLoginErrors] = useState<{ email?: string; password?: string }>({});

  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [adminErrors, setAdminErrors] = useState<{
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [cardSpot, setCardSpot] = useState({ x: 50, y: 50, active: false });

  const allowAdminRegister = portalMode !== 'employee';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = window.localStorage.getItem(storageKey);
    if (saved) {
      setLoginEmail(saved);
    }
  }, [storageKey]);

  useEffect(() => {
    if (portalMode === 'admin') {
      router.prefetch('/admin/dashboard');
    } else if (portalMode === 'employee') {
      router.prefetch('/employee/dashboard');
    } else {
      router.prefetch('/admin/dashboard');
      router.prefetch('/employee/dashboard');
    }
  }, [portalMode, router]);

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const parsed = loginSchema.safeParse({
      email: loginEmail,
      password: loginPassword
    });
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors;
      setLoginErrors({
        email: fieldErrors.email?.[0],
        password: fieldErrors.password?.[0]
      });
      return;
    }

    setLoginErrors({});
    setSubmitting(true);
    try {
      const loggedInUser = await authService.login(parsed.data);

      if (portalMode === 'admin' && loggedInUser.role !== 'ADMIN') {
        await logout();
        setServerError(
          'This page is for Administrator accounts only. Please use the Employee Login page.'
        );
        return;
      }

      if (portalMode === 'employee' && loggedInUser.role !== 'EMPLOYEE') {
        await logout();
        setServerError(
          'This page is for Employee accounts only. Please use the Admin Login page.'
        );
        return;
      }

      const displayName = loggedInUser.employee
        ? `${loggedInUser.employee.firstName} ${loggedInUser.employee.lastName}`
        : loggedInUser.email;

      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem(
          'ems_welcome_toast',
          JSON.stringify({ name: displayName, role: loggedInUser.role })
        );
        window.sessionStorage.setItem('ems_just_logged_in', '1');
        if (rememberLogin) {
          window.localStorage.setItem(storageKey, parsed.data.email);
          void storeBrowserPasswordCredential(
            parsed.data.email,
            parsed.data.password,
            displayName
          );
        } else {
          window.localStorage.removeItem(storageKey);
        }
      }

      invalidateApiCache();
      setUser(loggedInUser);
      setLoginSuccessState({ name: displayName, role: loggedInUser.role });
      const targetHref =
        loggedInUser.role === 'ADMIN' ? '/admin/dashboard' : '/employee/dashboard';
      router.prefetch(targetHref);
      if (portalMode !== 'general') {
        prefetchRouteData(targetHref);
      }
      warmPortalApiCache(loggedInUser.role, loggedInUser.employee?.id);
      router.replace(targetHref);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.message);
      } else {
        setServerError(
          'Unable to reach the backend server. Ensure the API server is running and try again.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegisterAdminSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const parsed = registerAdminSchema.safeParse({
      email: adminEmail,
      password: adminPassword,
      confirmPassword: adminConfirmPassword
    });
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors;
      setAdminErrors({
        email: fieldErrors.email?.[0],
        password: fieldErrors.password?.[0],
        confirmPassword: fieldErrors.confirmPassword?.[0]
      });
      return;
    }

    setAdminErrors({});
    setSubmitting(true);
    try {
      const createdAdmin = await authService.registerAdmin({
        email: parsed.data.email,
        password: parsed.data.password
      });
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(storageKey, parsed.data.email);
        window.sessionStorage.setItem(
          'ems_welcome_toast',
          JSON.stringify({ name: createdAdmin.email, role: createdAdmin.role })
        );
        void storeBrowserPasswordCredential(
          parsed.data.email,
          parsed.data.password,
          createdAdmin.email
        );
      }
      setUser(createdAdmin);
      warmPortalApiCache(createdAdmin.role, createdAdmin.employee?.id);
      router.replace('/admin/dashboard');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.message);
      } else {
        setServerError(
          'Unable to reach the backend server. Ensure the API server is running and try again.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  const title =
    formView === 'register-admin'
      ? 'Create Admin Account'
      : portalMode === 'admin'
        ? 'Admin Sign In'
        : portalMode === 'employee'
          ? 'Employee Sign In'
          : 'Sign In';

  const subtitle =
    portalMode === 'admin'
      ? 'Administrator Console Access'
      : portalMode === 'employee'
        ? 'Employee Workspace Access'
        : 'Admin & Employee Portal Sign In';

  const Icon =
    formView === 'register-admin'
      ? ShieldPlus
      : portalMode === 'admin'
        ? ShieldCheck
        : portalMode === 'employee'
          ? UserCheck
          : LockKeyhole;

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F8F3EF] px-3 py-6 sm:px-4 sm:py-10">
      <AnimatedBackground variant="auth" />

      <div
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse') return;
          const rect = e.currentTarget.getBoundingClientRect();
          setCardSpot({
            x: ((e.clientX - rect.left) / rect.width) * 100,
            y: ((e.clientY - rect.top) / rect.height) * 100,
            active: true
          });
        }}
        onPointerLeave={() => setCardSpot((prev) => ({ ...prev, active: false }))}
        className="animate-modal-in relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#E8DDD6] bg-[#FFFDFC]/95 p-5 shadow-[0_14px_40px_rgba(48,36,42,0.11)] backdrop-blur-xs sm:p-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{
            opacity: cardSpot.active ? 1 : 0,
            background: `radial-gradient(280px circle at ${cardSpot.x}% ${cardSpot.y}%, rgba(143, 52, 75, 0.08), transparent 72%)`
          }}
        />
        <div className="relative z-10">
          {loginSuccessState ? (
            <div className="animate-fade-up py-8 text-center">
              <div className="animate-check-pop mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#641E32] text-white shadow-[0_10px_28px_rgba(100,30,50,0.28)]">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h2 className="text-xl font-semibold text-[#30242A]">
                Welcome, {loginSuccessState.name}
              </h2>
              <p className="mt-1 text-sm text-[#82747A]">
                Opening{' '}
                {loginSuccessState.role === 'ADMIN' ? 'Admin Console' : 'Employee Workspace'}...
              </p>
              <div className="mx-auto mt-5 h-1.5 w-48 overflow-hidden rounded-full bg-[#F4E5E9]">
                <div className="animate-progress-grow h-full w-full rounded-full bg-[#641E32]" />
              </div>
            </div>
          ) : (
            <>
              <div className="mb-6 flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#641E32] text-white shadow-sm transition-transform duration-200 hover:scale-105 hover:-rotate-3">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-xl font-semibold text-[#30242A]">{title}</h1>
                  <p className="text-xs text-[#82747A]">{subtitle}</p>
                </div>
              </div>

              {formView === 'signin' ? (
            <form
              key={`${portalMode}-signin`}
              method="post"
              autoComplete="on"
              onSubmit={handleLoginSubmit}
              className="stagger-children space-y-4"
              noValidate
            >
            <ErrorAlert message={serverError} />

            <Input
              id={`${portalMode}-signin-email`}
              name="username"
              label="Work Email"
              type="email"
              autoComplete="username"
              placeholder={portalMode === 'employee' ? 'employee@ems.local' : 'admin@ems.local'}
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              error={loginErrors.email}
            />

            <Input
              id={`${portalMode}-signin-password`}
              name="password"
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              error={loginErrors.password}
            />

            <label className="flex items-center gap-2 text-xs text-[#82747A]">
              <input
                type="checkbox"
                checked={rememberLogin}
                onChange={(e) => setRememberLogin(e.target.checked)}
                className="rounded border-[#E8DDD6] text-[#641E32] accent-[#641E32] focus:ring-[#8F344B]"
              />
              Remember my email
            </label>

            <Button type="submit" loading={submitting} className="w-full">
              {submitting ? 'Signing In...' : 'Sign In'}
            </Button>

            {submitting && (
              <div className="flex items-center justify-center gap-2 rounded-lg bg-[#F4E5E9] py-2 text-xs font-medium text-[#641E32]">
                <Loader2 className="h-4 w-4 animate-spin text-[#641E32]" />
                <span>Verifying credentials and loading workspace...</span>
              </div>
            )}

            {allowAdminRegister && (
              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setFormView('register-admin');
                    setServerError(null);
                    setLoginErrors({});
                  }}
                  className="text-xs font-semibold text-[#641E32] hover:text-[#491526] hover:underline"
                >
                  Create Admin Account
                </button>
              </div>
            )}
          </form>
        ) : (
          <form
            key="register-admin-form"
            method="post"
            autoComplete="on"
            onSubmit={handleRegisterAdminSubmit}
            className="space-y-4"
            noValidate
          >
            <ErrorAlert message={serverError} />

            <Input
              id="admin-email"
              name="username"
              label="Admin Work Email"
              type="email"
              autoComplete="username"
              placeholder="admin@company.com"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              error={adminErrors.email}
            />

            <Input
              id="admin-password"
              name="password"
              label="Password"
              type="password"
              autoComplete="new-password"
              placeholder="Min 8 chars, upper, lower & number"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              error={adminErrors.password}
            />

            <Input
              id="admin-confirm-password"
              name="confirmPassword"
              label="Confirm Password"
              type="password"
              autoComplete="new-password"
              placeholder="Re-enter password"
              value={adminConfirmPassword}
              onChange={(e) => setAdminConfirmPassword(e.target.value)}
              error={adminErrors.confirmPassword}
            />

            <Button type="submit" loading={submitting} className="w-full">
              {submitting ? 'Creating Account...' : 'Create Admin Account'}
            </Button>

            {submitting && (
              <div className="flex items-center justify-center gap-2 rounded-lg bg-[#F4E5E9] py-2 text-xs font-medium text-[#641E32]">
                <Loader2 className="h-4 w-4 animate-spin text-[#641E32]" />
                <span>Creating admin account and signing in...</span>
              </div>
            )}

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => {
                  setFormView('signin');
                  setServerError(null);
                  setAdminErrors({});
                }}
                className="text-xs font-semibold text-[#641E32] hover:text-[#491526] hover:underline"
              >
                Back to Sign In
              </button>
            </div>
          </form>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-xs text-[#82747A]">
          <Link
            href="/"
            prefetch={true}
            onMouseEnter={() => router.prefetch('/')}
            className="font-medium text-[#6C5B62] transition-colors hover:text-[#641E32] hover:underline"
          >
            &larr; Welcome
          </Link>
          {portalMode !== 'employee' && (
            <>
              <span>&middot;</span>
              {portalMode !== 'admin' && (
                <Link
                  href="/admin/login"
                  prefetch={true}
                  onMouseEnter={() => router.prefetch('/admin/login')}
                  className="font-medium text-[#641E32] hover:underline"
                >
                  Admin Login
                </Link>
              )}
              {portalMode === 'general' && <span>&middot;</span>}
              <Link
                href="/employee/login"
                prefetch={true}
                onMouseEnter={() => router.prefetch('/employee/login')}
                className="font-medium text-[#641E32] hover:underline"
              >
                Employee Login
              </Link>
            </>
          )}
          {portalMode === 'employee' && (
            <>
              <span>&middot;</span>
              <Link
                href="/admin/login"
                prefetch={true}
                onMouseEnter={() => router.prefetch('/admin/login')}
                className="font-medium text-[#641E32] hover:underline"
              >
                Admin Login
              </Link>
            </>
          )}
        </div>

        <p className="mt-4 rounded-lg bg-[#F4E5E9] px-3.5 py-2.5 text-xs text-[#641E32]">
          {formView === 'register-admin'
            ? 'Creates an Administrator account with full access to provision employee login credentials, projects, tasks, and attendance approvals.'
            : portalMode === 'employee'
              ? 'Use the work email and password provided by your administrator in the Admin Portal.'
              : portalMode === 'admin'
                ? 'Sign in to manage employees, credentials, projects, tasks, and attendance approvals.'
                : 'Sign in with your Admin or Employee work email and password. Employee credentials are created inside the Admin Portal.'}
        </p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
