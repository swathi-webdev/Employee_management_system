'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus } from 'lucide-react';
import { useRealtimeRefresh } from '@/hooks/useRealtime';
import { useToast } from '@/hooks/useToast';
import { permissionService } from '@/services/permissionService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { PermissionRequestItem } from '@/types/permission';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';

const schema = z
  .object({
    requestDate: z.string().min(1, 'Date is required'),
    startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Valid start time required'),
    endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Valid end time required'),
    reason: z.string().trim().min(5, 'Reason must be at least 5 characters')
  })
  .refine((v) => v.endTime > v.startTime, {
    path: ['endTime'],
    message: 'End time must be after start time'
  });

type FormValues = z.infer<typeof schema>;

function getDefaultLaptopDateAndTimes() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const end = new Date(now.getTime() + 60 * 60 * 1000);
  const startHH = String(now.getHours()).padStart(2, '0');
  const startMin = String(now.getMinutes()).padStart(2, '0');
  const endHH = String(end.getHours()).padStart(2, '0');
  const endMin = String(end.getMinutes()).padStart(2, '0');
  return {
    requestDate: `${yyyy}-${mm}-${dd}`,
    startTime: `${startHH}:${startMin}`,
    endTime: `${endHH}:${endMin}`
  };
}

function EmployeePermissionsContent() {
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const initialItems = peekApiCache<PermissionRequestItem[]>('/permissions?limit=30')?.data;
  const hasInitialCache = Boolean(initialItems);
  const [items, setItems] = useState<PermissionRequestItem[]>(initialItems ?? []);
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
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: getDefaultLaptopDateAndTimes()
  });

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await permissionService.list({ limit: 30 });
      setItems(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load permissions');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(hasInitialCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadData]);

  useRealtimeRefresh(['PERMISSION_REQUEST'], () => {
    void loadData(true);
  });

  async function onSubmit(values: FormValues) {
    setFormError(null);
    try {
      await permissionService.submit(values);
      setModalOpen(false);
      reset();
      showToast({
        title: 'Permission Request Submitted',
        message: 'Your short permission request has been submitted.',
        tone: 'success'
      });
      await loadData();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Failed to submit request');
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTargetId) return;
    setError(null);
    setCancelling(true);
    try {
      await permissionService.cancel(cancelTargetId);
      setCancelTargetId(null);
      showToast({
        title: 'Permission Request Cancelled',
        message: 'Your pending permission request was cancelled.',
        tone: 'info'
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to cancel request');
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">Permission Requests</h1>
          <p className="text-sm text-[#82747A]">
            Request date-and-time-scoped short permissions and view approval history.
          </p>
        </div>
        <Button
          onClick={() => {
            setFormError(null);
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Request Permission
        </Button>
      </div>

      <ErrorAlert message={error} />

      <Card>
        {loading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState
            title="No permission requests"
            description="Your submitted time-scoped permission requests will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="border-b border-[#E8DDD6] bg-[#F4E5E9] text-xs font-semibold uppercase text-[#641E32]">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Time Window</th>
                  <th className="px-3 py-2.5">Duration</th>
                  <th className="px-3 py-2.5">Reason</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DDD6]">
                {items.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-[#FAF0F1]">
                    <td className="px-3 py-2.5 font-medium text-[#30242A]">
                      {item.requestDate.slice(0, 10)}
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      {item.startTime} - {item.endTime}
                    </td>
                    <td className="px-3 py-2.5 text-xs">{item.durationMinutes} mins</td>
                    <td className="px-3 py-2.5 text-xs">
                      <div>{item.reason}</div>
                      {item.adminRemarks && (
                        <div className="text-[#641E32]">Remarks: {item.adminRemarks}</div>
                      )}
                    </td>
                    <td className="py-2.5 pr-4">
                      <Badge
                        tone={
                          item.status === 'APPROVED'
                            ? 'green'
                            : item.status === 'REJECTED'
                              ? 'red'
                              : item.status === 'CANCELLED'
                                ? 'slate'
                                : 'amber'
                        }
                      >
                        {item.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {item.status === 'PENDING' && (
                        <Button size="sm" variant="danger" onClick={() => setCancelTargetId(item.id)}>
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

      <Modal open={modalOpen} title="Request Permission" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <ErrorAlert message={formError} />
          <Input
            label="Date"
            type="date"
            error={errors.requestDate?.message}
            {...register('requestDate')}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Start Time"
              type="time"
              error={errors.startTime?.message}
              {...register('startTime')}
            />
            <Input
              label="End Time"
              type="time"
              error={errors.endTime?.message}
              {...register('endTime')}
            />
          </div>
          <Input
            label="Reason"
            placeholder="Reason for short permission..."
            error={errors.reason?.message}
            {...register('reason')}
          />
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
        title="Cancel Permission Request"
        message="Are you sure you want to cancel this pending permission request?"
        confirmLabel="Yes, Cancel Request"
        tone="danger"
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTargetId(null)}
      />
    </div>
  );
}

export default function EmployeePermissionsPage() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <EmployeePermissionsContent />
    </Suspense>
  );
}
