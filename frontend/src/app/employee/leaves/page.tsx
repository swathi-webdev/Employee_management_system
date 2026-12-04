'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus } from 'lucide-react';
import { useRealtimeRefresh } from '@/hooks/useRealtime';
import { useToast } from '@/hooks/useToast';
import { leaveService } from '@/services/leaveService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { LeaveBalance, LeaveRequestItem, LeaveType } from '@/types/leave';
import { Badge } from '@/components/ui/Badge';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Select } from '@/components/ui/Select';

const leaveSchema = z
  .object({
    leaveTypeId: z.string().uuid('Select leave type'),
    startDate: z.string().min(1, 'Start date required'),
    endDate: z.string().min(1, 'End date required'),
    reason: z.string().trim().max(1000).optional()
  })
  .refine((v) => v.endDate >= v.startDate, {
    path: ['endDate'],
    message: 'End date must be on or after start date'
  });

type FormValues = z.infer<typeof leaveSchema>;

function EmployeeLeavesContent() {
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const initialTypes = peekApiCache<LeaveType[]>('/leaves/types')?.data;
  const initialBalances = peekApiCache<LeaveBalance[]>('/leaves/balances')?.data;
  const initialRequests = peekApiCache<LeaveRequestItem[]>('/leaves/requests?limit=30')?.data;
  const hasInitialCache = Boolean(initialTypes && initialBalances && initialRequests);

  const [types, setTypes] = useState<LeaveType[]>(initialTypes ?? []);
  const [balances, setBalances] = useState<LeaveBalance[]>(initialBalances ?? []);
  const [requests, setRequests] = useState<LeaveRequestItem[]>(initialRequests ?? []);
  const [loading, setLoading] = useState(!hasInitialCache);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(() => searchParams.get('new') === '1');
  const [formError, setFormError] = useState<string | null>(null);
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({
    resolver: zodResolver(leaveSchema)
  });

  const selectedLeaveTypeId = watch('leaveTypeId');
  const selectedLeaveType = types.find((t) => t.id === selectedLeaveTypeId);
  const isOthersSelected =
    Boolean(selectedLeaveType) &&
    (selectedLeaveType?.code.toUpperCase() === 'OTH' ||
      selectedLeaveType?.name.trim().toLowerCase() === 'others');

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [tRes, bRes, rRes] = await Promise.all([
        leaveService.listTypes(),
        leaveService.listBalances(),
        leaveService.listRequests({ limit: 30 })
      ]);
      setTypes(tRes.data);
      setBalances(bRes.data);
      setRequests(rRes.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load leaves');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(hasInitialCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadAll]);

  useRealtimeRefresh(['LEAVE_REQUEST'], () => {
    void loadAll(true);
  });

  async function onSubmit(values: FormValues) {
    setFormError(null);
    const trimmedReason = values.reason?.trim() ?? '';
    if (isOthersSelected && trimmedReason.length < 3) {
      setFormError('Please specify a reason (at least 3 characters) when selecting Others.');
      return;
    }

    try {
      await leaveService.submitRequest({
        leaveTypeId: values.leaveTypeId,
        startDate: values.startDate,
        endDate: values.endDate,
        ...(isOthersSelected && trimmedReason ? { reason: trimmedReason } : {})
      });
      setModalOpen(false);
      reset();
      showToast({
        title: 'Leave Request Submitted',
        message: 'Your leave application has been sent for admin approval.',
        tone: 'success'
      });
      await loadAll();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Failed to submit leave request');
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTargetId) return;
    setError(null);
    setCancelling(true);
    try {
      await leaveService.cancelRequest(cancelTargetId);
      setCancelTargetId(null);
      showToast({
        title: 'Leave Request Cancelled',
        message: 'Your pending leave request was cancelled.',
        tone: 'info'
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to cancel leave');
    } finally {
      setCancelling(false);
    }
  }

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">Leave Management</h1>
          <p className="text-sm text-[#82747A]">
            Apply for leave and track balances. Balances update only after admin approval.
          </p>
        </div>
        <Button
          onClick={() => {
            setFormError(null);
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Apply Leave
        </Button>
      </div>

      <ErrorAlert message={error} />

      <div className="stagger-children grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {balances.map((b) => {
          const remaining = Number(b.allocatedDays) - Number(b.usedDays);
          return (
            <Card key={b.id} className="h-full">
              <p className="text-xs font-semibold uppercase text-[#641E32]">{b.leaveType.code}</p>
              <p className="mt-1 text-sm font-semibold text-[#30242A]">{b.leaveType.name}</p>
              <p className="mt-2 text-[30px] font-bold leading-tight text-[#30242A] tabular-nums">
                <AnimatedNumber value={remaining} />
              </p>
              <p className="mb-3 text-xs text-[#82747A]">
                Remaining of {Number(b.allocatedDays)} ({Number(b.usedDays)} used)
              </p>
              <ProgressBar
                value={remaining}
                max={Math.max(1, Number(b.allocatedDays))}
                tone="burgundy"
              />
            </Card>
          );
        })}
      </div>

      <Card title="Leave Request History">
        {requests.length === 0 ? (
          <EmptyState
            title="No leave requests"
            description="Your submitted leave requests and approval remarks will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead className="border-b border-[#E8DDD6] bg-[#F4E5E9] text-xs font-semibold uppercase text-[#641E32]">
                <tr>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Dates</th>
                  <th className="px-3 py-2.5">Days</th>
                  <th className="px-3 py-2.5">Reason</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DDD6]">
                {requests.map((r) => (
                  <tr key={r.id} className="transition-colors hover:bg-[#FAF0F1]">
                    <td className="px-3 py-2.5 font-medium text-[#30242A]">{r.leaveType.name}</td>
                    <td className="px-3 py-2.5 text-xs text-[#82747A]">
                      {r.startDate.slice(0, 10)} &rarr; {r.endDate.slice(0, 10)}
                    </td>
                    <td className="px-3 py-2.5">{Number(r.totalDays)}</td>
                    <td className="px-3 py-2.5 text-xs">
                      <div>{r.reason}</div>
                      {r.adminRemarks && (
                        <div className="text-[#641E32]">Remarks: {r.adminRemarks}</div>
                      )}
                    </td>
                    <td className="py-2.5 pr-4">
                      <Badge
                        tone={
                          r.status === 'APPROVED'
                            ? 'green'
                            : r.status === 'REJECTED'
                              ? 'red'
                              : r.status === 'CANCELLED'
                                ? 'slate'
                                : 'amber'
                        }
                      >
                        {r.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {r.status === 'PENDING' && (
                        <Button size="sm" variant="danger" onClick={() => setCancelTargetId(r.id)}>
                          Cancel
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} title="Apply for Leave" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <ErrorAlert message={formError} />
          <Select label="Leave Type" error={errors.leaveTypeId?.message} {...register('leaveTypeId')}>
            <option value="">Select leave type...</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.code})
              </option>
            ))}
          </Select>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Start Date"
              type="date"
              error={errors.startDate?.message}
              {...register('startDate')}
            />
            <Input
              label="End Date"
              type="date"
              error={errors.endDate?.message}
              {...register('endDate')}
            />
          </div>
          {isOthersSelected && (
            <div className="animate-fade-up">
              <Input
                label="Reason"
                placeholder="Enter reason for Others leave..."
                error={errors.reason?.message}
                {...register('reason')}
              />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Submit Request
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTargetId)}
        title="Cancel Leave Request"
        message="Are you sure you want to cancel this pending leave request?"
        confirmLabel="Yes, Cancel Request"
        tone="danger"
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTargetId(null)}
      />
    </div>
  );
}

export default function EmployeeLeavesPage() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <EmployeeLeavesContent />
    </Suspense>
  );
}
