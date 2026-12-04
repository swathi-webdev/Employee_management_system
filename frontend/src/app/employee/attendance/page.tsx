'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, BellRing, Clock, LogIn, LogOut, X } from 'lucide-react';
import { useRealtimeRefresh } from '@/hooks/useRealtime';
import { useToast } from '@/hooks/useToast';
import { attendanceService } from '@/services/attendanceService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type {
  AttendanceRecord,
  LatePunchRequest,
  TodayAttendanceStatus
} from '@/types/attendance';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';

function formatWorkingHours(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '-';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m (${(minutes / 60).toFixed(2)}h)`;
}

function formatLocalDate(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatLocalTimeHHMM(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${min}`;
}

function isLaptopAfterCutoff(now: Date, cutoffHHMM: string): boolean {
  const [hStr, mStr] = cutoffHHMM.split(':');
  const cutoffMinutes = Number(hStr) * 60 + Number(mStr);
  if (Number.isNaN(cutoffMinutes)) return false;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return nowMinutes > cutoffMinutes;
}

function playAlertTone() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.08, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.2);
    });
  } catch {
    // Ignore audio context restrictions
  }
}

function showOutsideBrowserAlert(
  title: string,
  message: string,
  onInAppPopup?: (popup: { title: string; message: string }) => void
) {
  if (typeof window === 'undefined') return;
  playAlertTone();

  if ('Notification' in window) {
    if (Notification.permission === 'granted') {
      new Notification(title, { body: message, icon: '/images/login-wave-bg.jpg' });
    } else if (Notification.permission === 'default') {
      void Notification.requestPermission().then((perm) => {
        if (perm === 'granted') {
          new Notification(title, { body: message, icon: '/images/login-wave-bg.jpg' });
        }
      });
    }
  }

  onInAppPopup?.({ title, message });
}

export default function EmployeeAttendancePage() {
  const { showToast } = useToast();
  const initialHistory = peekApiCache<AttendanceRecord[]>('/attendance?limit=20')?.data;
  const initialLate = peekApiCache<LatePunchRequest[]>('/attendance/late-requests?limit=10')?.data;
  const hasInitialCache = Boolean(initialHistory && initialLate);

  const [today, setToday] = useState<TodayAttendanceStatus | null>(null);
  const [history, setHistory] = useState<AttendanceRecord[]>(initialHistory ?? []);
  const [lateRequests, setLateRequests] = useState<LatePunchRequest[]>(initialLate ?? []);
  const [loading, setLoading] = useState(!hasInitialCache);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [alertStatusMsg, setAlertStatusMsg] = useState<string | null>(null);
  const [alertPermission, setAlertPermission] = useState<NotificationPermission | 'unsupported'>(
    'default'
  );
  const [lateModalOpen, setLateModalOpen] = useState(false);
  const [alertPopup, setAlertPopup] = useState<{ title: string; message: string } | null>(null);
  const [confirmPunchOutOpen, setConfirmPunchOutOpen] = useState(false);

  const [laptopNow, setLaptopNow] = useState<Date>(() => new Date());
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [requestTimestamp, setRequestTimestamp] = useState<Date>(() => new Date());
  const [reason, setReason] = useState('');
  const [lateError, setLateError] = useState<string | null>(null);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [tRes, hRes, lRes] = await Promise.all([
        attendanceService.getToday(),
        attendanceService.list({ limit: 20 }),
        attendanceService.listLateRequests({ limit: 10 })
      ]);
      setToday(tRes.data);
      setHistory(hRes.data);
      setLateRequests(lRes.data);
      const nowMs = Date.now();
      setLaptopNow(new Date(nowMs));
      const serverMs = Date.parse(tRes.data.serverTimeUtc);
      if (!Number.isNaN(serverMs)) {
        setServerOffsetMs(serverMs - nowMs);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load attendance');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(hasInitialCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadAll]);

  useRealtimeRefresh(['LATE_PUNCH_REQUEST', 'ATTENDANCE'], () => {
    void loadAll(true);
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      setLaptopNow(new Date());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setAlertPermission('unsupported');
      return;
    }
    setAlertPermission(Notification.permission);
  }, []);

  const cutoffTime = today?.cutoffTime ?? '';
  const hasPunchedIn = Boolean(today?.attendance);
  const hasPunchedOut = Boolean(today?.attendance?.punchOutAt);
  const estimatedServerNowMs = laptopNow.getTime() + serverOffsetMs;
  const lateWindowStartMs = today?.lateRequest
    ? new Date(today.lateRequest.requestedWindowStart).getTime()
    : 0;
  const lateWindowEndMs = today?.lateRequest
    ? new Date(today.lateRequest.approvedUntil ?? today.lateRequest.requestedWindowEnd).getTime()
    : 0;
  const approvedLateExpired =
    today?.lateRequest?.status === 'APPROVED' &&
    !today.lateRequest.consumed &&
    estimatedServerNowMs > lateWindowEndMs;
  const approvedLateNotStarted =
    today?.lateRequest?.status === 'APPROVED' &&
    !today.lateRequest.consumed &&
    estimatedServerNowMs < lateWindowStartMs;
  const approvedLateAvailable =
    today?.lateRequest?.status === 'APPROVED' &&
    !today.lateRequest.consumed &&
    !approvedLateExpired &&
    !approvedLateNotStarted;
  const canSubmitLateRequest =
    !today?.lateRequest ||
    today.lateRequest.status === 'REJECTED' ||
    today.lateRequest.status === 'EXPIRED' ||
    approvedLateExpired;

  const afterCutoffByLaptop = cutoffTime
    ? isLaptopAfterCutoff(laptopNow, cutoffTime)
    : Boolean(today?.isAfterCutoff);
  const afterCutoff = afterCutoffByLaptop || Boolean(today?.isAfterCutoff);
  const punchInBlockedByCutoff = afterCutoff && !hasPunchedIn && !approvedLateAvailable;

  async function enableDesktopAlerts() {
    setAlertStatusMsg(null);
    playAlertTone();

    if (typeof window === 'undefined' || !('Notification' in window)) {
      setAlertPermission('unsupported');
      setAlertStatusMsg(
        'Desktop notifications are unavailable in this browser. Sound chime & popup alerts are active.'
      );
      return;
    }

    if (Notification.permission === 'denied') {
      setAlertPermission('denied');
      setAlertStatusMsg(
        'Notifications are blocked in Chrome. Click the icon to the left of the address bar -> Site settings -> Notifications -> Allow, then click this button again. Sound chime alerts remain active.'
      );
      return;
    }

    try {
      const perm = await Notification.requestPermission();
      setAlertPermission(perm);
      if (perm === 'granted') {
        new Notification('Attendance Alerts Enabled', {
          body: 'You will receive punch-in and punch-out alerts outside the browser window.',
          icon: '/images/login-wave-bg.jpg'
        });
        setAlertStatusMsg(
          'Outside browser alerts are enabled! A desktop notification and sound chime were triggered.'
        );
      } else {
        setAlertStatusMsg(
          'Browser notifications were not granted. Allow Notifications in Chrome site settings to display OS alerts outside the browser.'
        );
      }
    } catch {
      setAlertStatusMsg('Could not request browser notifications. Sound chime alerts remain active.');
    }
  }

  async function handlePunchIn() {
    setError(null);
    setSuccessMsg(null);
    setActionLoading(true);
    try {
      await attendanceService.punchIn();
      setSuccessMsg('Punched in successfully.');
      showToast({
        title: 'Punched In',
        message: 'Your active work session has started.',
        tone: 'success'
      });
      await loadAll();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Punch-in failed';
      setError(msg);
      showOutsideBrowserAlert('Punch-In Alert', msg, setAlertPopup);
    } finally {
      setActionLoading(false);
    }
  }

  async function handlePunchOut() {
    setError(null);
    setSuccessMsg(null);
    setActionLoading(true);
    try {
      await attendanceService.punchOut();
      setConfirmPunchOutOpen(false);
      setSuccessMsg('Punched out successfully.');
      showToast({
        title: 'Punched Out',
        message: 'Your attendance session has been recorded.',
        tone: 'success'
      });
      await loadAll();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Punch-out failed';
      setError(msg);
      setConfirmPunchOutOpen(false);
      showOutsideBrowserAlert('Punch-Out Alert', msg, setAlertPopup);
    } finally {
      setActionLoading(false);
    }
  }

  function openLateRequestModal() {
    setRequestTimestamp(new Date(Date.now() + serverOffsetMs));
    setLateError(null);
    setReason('');
    setLateModalOpen(true);
  }

  async function handleSubmitLateRequest(e: React.FormEvent) {
    e.preventDefault();
    setLateError(null);
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 2) {
      setLateError('Please provide a reason (at least 2 characters).');
      return;
    }
    try {
      const start = requestTimestamp;
      const end = new Date(start.getTime() + 15 * 60 * 1000);
      await attendanceService.createLateRequest({
        targetDate: formatLocalDate(start),
        requestedWindowStart: start.toISOString(),
        requestedWindowEnd: end.toISOString(),
        reason: trimmedReason
      });
      setLateModalOpen(false);
      setReason('');
      showToast({
        title: 'Late Punch-In Requested',
        message: 'Your request has been sent to Admin for approval.',
        tone: 'info'
      });
      await loadAll();
    } catch (err) {
      setLateError(err instanceof ApiClientError ? err.message : 'Failed to submit late request');
    }
  }

  if (loading) return <LoadingSpinner />;

  const requestDateDisplay = formatLocalDate(requestTimestamp);
  const requestStartDisplay = formatLocalTimeHHMM(requestTimestamp);
  const requestEndDisplay = formatLocalTimeHHMM(
    new Date(requestTimestamp.getTime() + 15 * 60 * 1000)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">Attendance</h1>
          <p className="text-sm text-[#82747A] tabular-nums">
            Laptop time: {laptopNow.toLocaleTimeString()} ({today?.timezone ?? 'Local'})
            {cutoffTime ? ` · Cutoff ${cutoffTime}` : ''}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant={alertPermission === 'granted' ? 'secondary' : 'outline'}
          onClick={enableDesktopAlerts}
          className="w-full sm:w-auto"
        >
          <BellRing className="h-4 w-4" />
          {alertPermission === 'granted'
            ? 'Outside Browser Alerts Active'
            : alertPermission === 'denied'
              ? 'Notifications Blocked (Check Settings)'
              : 'Enable Outside Browser Alerts'}
        </Button>
      </div>

      <ErrorAlert message={error} />
      {alertStatusMsg && (
        <div
          role="status"
          className="animate-pop-in flex items-start justify-between gap-3 rounded-lg border border-[#D9A6A9] bg-[#F4E5E9] px-4 py-3 text-sm text-[#641E32]"
        >
          <span>{alertStatusMsg}</span>
          <button
            type="button"
            onClick={() => setAlertStatusMsg(null)}
            aria-label="Dismiss alert status"
            className="rounded-md p-1 text-[#641E32] transition hover:bg-[#EAD3D9] hover:text-[#491526]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {successMsg && (
        <div
          role="status"
          className="animate-pop-in flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/95 px-4 py-3 text-sm font-medium text-emerald-800 shadow-sm"
        >
          <span>{successMsg}</span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="Close success notification"
            className="rounded-md p-1 text-emerald-600 transition hover:bg-emerald-100 hover:text-emerald-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {today && (
        <Card
          title={`Today: ${formatLocalDate(laptopNow)}`}
          subtitle={`Laptop Time: ${laptopNow.toLocaleString()}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Clock className="h-4 w-4 text-[#641E32]" />
                <span>
                  Status:{' '}
                  <Badge
                    tone={
                      hasPunchedOut
                        ? 'green'
                        : hasPunchedIn
                          ? 'indigo'
                          : punchInBlockedByCutoff
                            ? 'red'
                            : 'purple'
                    }
                  >
                    {today.attendance?.status ??
                      (punchInBlockedByCutoff ? 'CUTOFF PASSED' : 'NOT PUNCHED IN')}
                  </Badge>
                </span>
                {hasPunchedIn && !hasPunchedOut && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#166534]">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#198754] opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-[#198754]" />
                    </span>
                    Active Session
                  </span>
                )}
              </div>
              {today.attendance && (
                <p className="text-xs text-[#82747A] tabular-nums">
                  Punch In: {new Date(today.attendance.punchInAt).toLocaleTimeString()}
                  {today.attendance.punchOutAt
                    ? ` | Punch Out: ${new Date(today.attendance.punchOutAt).toLocaleTimeString()} | Working Hours: ${formatWorkingHours(today.attendance.workMinutes)}`
                    : ` | Working Hours (Elapsed): ${formatWorkingHours(
                        Math.max(
                          1,
                          Math.round(
                            (laptopNow.getTime() - new Date(today.attendance.punchInAt).getTime()) /
                              60000
                          )
                        )
                      )}`}
                </p>
              )}
              {today.lateRequest && (
                <p className="text-xs text-[#82747A]">
                  Late Request:{' '}
                  <Badge tone={approvedLateExpired || today.lateRequest.status === 'EXPIRED' ? 'red' : 'purple'}>
                    {approvedLateExpired ? 'EXPIRED' : today.lateRequest.status}
                  </Badge>
                  {today.lateRequest.status === 'APPROVED' && !today.lateRequest.consumed && (
                    <span className="ml-2">
                      ({approvedLateExpired ? 'Expired at' : 'Valid until'}{' '}
                      {new Date(
                        today.lateRequest.approvedUntil ?? today.lateRequest.requestedWindowEnd
                      ).toLocaleTimeString()}
                      )
                    </span>
                  )}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {!hasPunchedIn && !punchInBlockedByCutoff && (
                <Button variant="success" loading={actionLoading} onClick={handlePunchIn}>
                  <LogIn className="h-4 w-4" />
                  Punch In
                </Button>
              )}
              {!hasPunchedIn && punchInBlockedByCutoff && canSubmitLateRequest && (
                <Button variant="warning" onClick={openLateRequestModal}>
                  Request Punch-In
                </Button>
              )}
              {hasPunchedIn && !hasPunchedOut && (
                <Button
                  variant="warning"
                  loading={actionLoading}
                  onClick={() => setConfirmPunchOutOpen(true)}
                >
                  <LogOut className="h-4 w-4" />
                  Punch Out
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Recent Attendance History">
          {history.length === 0 ? (
            <EmptyState
              title="No attendance records"
              description="Your punch-in and punch-out history will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-xs">
                <thead className="border-b border-[#E8DDD6] bg-[#F4E5E9] font-semibold uppercase text-[#641E32]">
                  <tr>
                    <th className="px-3 py-2.5 whitespace-nowrap">Date</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">In</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Out</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Working Hours</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DDD6]">
                  {history.map((rec) => (
                    <tr key={rec.id} className="transition-colors hover:bg-[#FAF0F1]">
                      <td className="px-3 py-2.5 font-medium whitespace-nowrap text-[#30242A]">
                        {rec.attendanceDate.slice(0, 10)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                        {new Date(rec.punchInAt).toLocaleTimeString()}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                        {rec.punchOutAt ? new Date(rec.punchOutAt).toLocaleTimeString() : '-'}
                      </td>
                      <td className="px-3 py-2.5 font-medium whitespace-nowrap text-[#641E32] tabular-nums">
                        {formatWorkingHours(rec.workMinutes)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <Badge tone={rec.isLate ? 'amber' : 'green'}>{rec.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Late Punch-In Requests">
          {lateRequests.length === 0 ? (
            <EmptyState
              title="No late punch-in requests"
              description={
                cutoffTime
                  ? `If you arrive past the ${cutoffTime} cutoff, submit a punch-in request here.`
                  : 'If you arrive past the configured cutoff, submit a punch-in request here.'
              }
            />
          ) : (
            <div className="space-y-2.5">
              {lateRequests.map((req) => {
                const reqEndMs = new Date(req.approvedUntil ?? req.requestedWindowEnd).getTime();
                const isReqExpired =
                  req.status === 'EXPIRED' ||
                  (req.status === 'APPROVED' && !req.consumed && estimatedServerNowMs > reqEndMs);
                const displayStatus = isReqExpired ? 'EXPIRED' : req.status;

                return (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] p-3 text-xs transition-colors hover:bg-[#FAF0F1]/60"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[#30242A]">
                        {req.targetDate.slice(0, 10)}
                      </p>
                      <p className="mt-0.5 text-[#82747A]">
                        {new Date(req.requestedWindowStart).toLocaleTimeString()} &ndash;{' '}
                        {new Date(req.approvedUntil ?? req.requestedWindowEnd).toLocaleTimeString()}
                      </p>
                      <p className="mt-0.5 break-words text-[#82747A]">{req.reason}</p>
                      {req.adminRemarks && (
                        <p className="mt-1 break-words text-[#641E32]">Admin: {req.adminRemarks}</p>
                      )}
                    </div>
                    <Badge
                      tone={
                        displayStatus === 'APPROVED'
                          ? 'green'
                          : displayStatus === 'REJECTED' || displayStatus === 'EXPIRED'
                            ? 'red'
                            : 'amber'
                      }
                    >
                      {displayStatus}
                    </Badge>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <Modal
        open={lateModalOpen}
        title="Request Punch-In Approval"
        onClose={() => setLateModalOpen(false)}
      >
        <form onSubmit={handleSubmitLateRequest} className="space-y-4">
          <ErrorAlert message={lateError} />
          <div className="rounded-lg border border-[#E8DDD6] bg-[#F4E5E9] p-3 text-xs text-[#641E32]">
            System date &amp; time are captured automatically (15-minute window) and cannot be edited.
          </div>
          <Input label="Date" type="date" value={requestDateDisplay} readOnly disabled />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Current Time"
              type="time"
              value={requestStartDisplay}
              readOnly
              disabled
            />
            <Input
              label="Requested Window End (15 mins)"
              type="time"
              value={requestEndDisplay}
              readOnly
              disabled
            />
          </div>
          <Input
            label="Reason"
            placeholder="Describe why late punch-in is needed (min 2 chars)..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
          />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setLateModalOpen(false)}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button type="submit" className="w-full sm:w-auto">
              Submit Request
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmPunchOutOpen}
        title="Confirm Punch Out"
        message="Are you sure you want to punch out and end today's active work session?"
        confirmLabel="Yes, Punch Out"
        tone="warning"
        loading={actionLoading}
        onConfirm={handlePunchOut}
        onCancel={() => setConfirmPunchOutOpen(false)}
      />

      <Modal
        open={Boolean(alertPopup)}
        title={alertPopup?.title ?? 'Attendance Alert'}
        size="sm"
        onClose={() => setAlertPopup(null)}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#B45309]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <p className="pt-0.5 text-sm leading-relaxed text-[#30242A]">
              {alertPopup?.message}
            </p>
          </div>
          <div className="flex justify-end border-t border-[#E8DDD6] pt-3">
            <Button type="button" onClick={() => setAlertPopup(null)}>
              Got It
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
