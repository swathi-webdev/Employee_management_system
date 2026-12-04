'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { authService } from '@/services/authService';
import { ApiClientError } from '@/services/apiClient';
import { Button } from '@/components/ui/Button';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { AnimatedBackground } from '@/components/ui/AnimatedBackground';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

const activateSchema = z
  .object({
    token: z.string().min(16, 'Valid activation token is required'),
    newPassword: z
      .string()
      .min(8, 'Must be at least 8 characters')
      .regex(/[A-Z]/, 'Include at least one uppercase letter')
      .regex(/[a-z]/, 'Include at least one lowercase letter')
      .regex(/[0-9]/, 'Include at least one digit'),
    confirmPassword: z.string().min(1, 'Confirm your password')
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match'
  });

type FormValues = z.infer<typeof activateSchema>;

function ActivateAccountForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setUser } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({
    resolver: zodResolver(activateSchema),
    defaultValues: {
      token: searchParams.get('token') ?? ''
    }
  });

  async function onSubmit(values: FormValues) {
    setServerError(null);
    try {
      const user = await authService.activate({
        token: values.token,
        newPassword: values.newPassword
      });
      setUser(user);
      router.replace(user.role === 'ADMIN' ? '/admin/dashboard' : '/employee/dashboard');
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : 'Activation failed');
    }
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-[#E8DDD6] bg-[#FFFDFC] p-8 shadow-[0_6px_24px_rgba(48,36,42,0.08)]">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F4E5E9] text-[#641E32]">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-[#30242A]">Activate Account</h1>
          <p className="text-xs text-[#82747A]">Set your password to complete onboarding</p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <ErrorAlert message={serverError} />
        <Input
          label="Activation Token"
          placeholder="Paste activation token"
          error={errors.token?.message}
          {...register('token')}
        />
        <Input
          label="New Password"
          type="password"
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <Input
          label="Confirm Password"
          type="password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <Button type="submit" loading={isSubmitting} className="w-full">
          Activate &amp; Sign In
        </Button>
      </form>
    </div>
  );
}

export default function ActivatePage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F8F3EF] px-4 py-12">
      <AnimatedBackground variant="auth" />
      <div className="animate-fade-up relative z-10 w-full max-w-md">
        <Suspense fallback={<LoadingSpinner />}>
          <ActivateAccountForm />
        </Suspense>
      </div>
    </main>
  );
}
