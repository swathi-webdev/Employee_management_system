'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { KeyRound } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { authService } from '@/services/authService';
import { ApiClientError } from '@/services/apiClient';
import { Button } from '@/components/ui/Button';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { AnimatedBackground } from '@/components/ui/AnimatedBackground';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8, 'Must be at least 8 characters')
      .regex(/[A-Z]/, 'Include at least one uppercase letter')
      .regex(/[a-z]/, 'Include at least one lowercase letter')
      .regex(/[0-9]/, 'Include at least one digit'),
    confirmPassword: z.string().min(1, 'Please confirm your new password')
  })
  .refine((val) => val.newPassword === val.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match'
  });

type FormValues = z.infer<typeof changePasswordSchema>;

export default function ChangePasswordPage() {
  const router = useRouter();
  const { user, loading, setUser } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({
    resolver: zodResolver(changePasswordSchema)
  });

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F3EF]">
        <LoadingSpinner />
      </div>
    );
  }

  async function onSubmit(values: FormValues) {
    setServerError(null);
    try {
      const updated = await authService.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword
      });
      setUser(updated);
      router.replace(updated.role === 'ADMIN' ? '/admin/dashboard' : '/employee/dashboard');
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : 'Failed to update password'
      );
    }
  }

  const dashboardHref = user.role === 'ADMIN' ? '/admin/dashboard' : '/employee/dashboard';

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F8F3EF] px-4 py-12">
      <AnimatedBackground variant="auth" />
      <div className="animate-fade-up relative z-10 w-full max-w-md rounded-2xl border border-[#E8DDD6] bg-[#FFFDFC]/95 p-8 shadow-[0_14px_40px_rgba(48,36,42,0.1)] backdrop-blur-xs">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F4E5E9] text-[#641E32]">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-[#30242A]">
              {user.mustChangePassword ? 'Set Your New Password' : 'Change Password'}
            </h1>
            <p className="text-xs text-[#82747A]">{user.email}</p>
          </div>
        </div>

        {user.mustChangePassword && (
          <div className="mb-4 rounded-lg bg-[#F4E5E9] px-3.5 py-2.5 text-xs text-[#641E32]">
            First-login security requirement: update your temporary password before accessing the
            workspace.
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <ErrorAlert message={serverError} />

          <Input
            label="Current / Temporary Password"
            type="password"
            error={errors.currentPassword?.message}
            {...register('currentPassword')}
          />

          <Input
            label="New Password"
            type="password"
            error={errors.newPassword?.message}
            {...register('newPassword')}
          />

          <Input
            label="Confirm New Password"
            type="password"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />

          <div className="flex items-center gap-3 pt-1">
            <Button type="submit" loading={isSubmitting} className="flex-1">
              Update Password
            </Button>
            {!user.mustChangePassword && (
              <Link
                href={dashboardHref}
                className="rounded-lg border border-[#E8DDD6] px-4 py-2 text-sm font-medium text-[#82747A] hover:bg-[#F4E5E9] hover:text-[#641E32]"
              >
                Cancel
              </Link>
            )}
          </div>
        </form>
      </div>
    </main>
  );
}
