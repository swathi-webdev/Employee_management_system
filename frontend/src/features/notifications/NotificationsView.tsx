'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useRealtime, useRealtimeRefresh } from '@/hooks/useRealtime';
import { systemService } from '@/services/systemService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { NotificationItem } from '@/types/system';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

export function NotificationsView() {
  const { refreshUnreadCount } = useRealtime();
  const initialCached = peekApiCache<{ items: NotificationItem[]; unreadCount: number }>(
    '/notifications?limit=40'
  )?.data;
  const [items, setItems] = useState<NotificationItem[]>(initialCached?.items ?? []);
  const [unreadCount, setUnreadCount] = useState(initialCached?.unreadCount ?? 0);
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await systemService.listNotifications({ limit: 40 });
      setItems(res.data.items);
      setUnreadCount(res.data.unreadCount);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load notifications');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(Boolean(initialCached));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadData]);

  useRealtimeRefresh('*', () => {
    void loadData(true);
  });

  async function handleMarkRead(id: string) {
    setError(null);
    try {
      await systemService.markNotificationRead(id);
      await Promise.all([loadData(true), refreshUnreadCount()]);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update notification');
    }
  }

  async function handleMarkAllRead() {
    setError(null);
    try {
      await systemService.markAllNotificationsRead();
      await Promise.all([loadData(true), refreshUnreadCount()]);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to mark all read');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">Notifications</h1>
          <p className="text-sm text-[#82747A]">
            {unreadCount} unread notification{unreadCount === 1 ? '' : 's'}
          </p>
        </div>
        {unreadCount > 0 && (
          <Button variant="outline" onClick={handleMarkAllRead}>
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </Button>
        )}
      </div>

      <ErrorAlert message={error} />

      <Card>
        {loading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState
            title="No notifications"
            description="Project assignments, task updates, and approval decisions will appear here."
          />
        ) : (
          <div className="divide-y divide-[#E8DDD6]">
            {items.map((n) => (
              <div
                key={n.id}
                className={`flex flex-wrap items-center justify-between gap-3 py-3.5 transition-colors hover:bg-[#FAF0F1] ${
                  n.isRead ? 'opacity-75' : 'rounded-lg bg-[#F4E5E9]/55 px-3'
                }`}
              >
                <div className="flex items-start gap-3">
                  <Bell className="mt-0.5 h-4 w-4 text-[#641E32]" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#30242A]">{n.title}</span>
                      {!n.isRead && <Badge tone="indigo">New</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs text-[#82747A]">{n.message}</p>
                    <p className="mt-1 text-[11px] text-[#82747A]">
                      {new Date(n.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>
                {!n.isRead && (
                  <Button size="sm" variant="outline" onClick={() => handleMarkRead(n.id)}>
                    Mark Read
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
