'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { API_BASE_URL, invalidateApiCache } from '@/services/apiClient';
import { systemService } from '@/services/systemService';
import type { Role } from '@/types/auth';

export type RealtimeResource =
  | 'NOTIFICATION'
  | 'LEAVE_REQUEST'
  | 'PERMISSION_REQUEST'
  | 'LATE_PUNCH_REQUEST'
  | 'ATTENDANCE'
  | 'FOLLOWUP'
  | 'TASK'
  | 'PROJECT'
  | 'SYNC';

export interface RealtimeEvent {
  id: string;
  type: string;
  resource: RealtimeResource;
  entityId?: string;
  title?: string;
  message?: string;
  timestamp: string;
}

export interface LiveToast {
  id: string;
  title: string;
  message: string;
  resource: RealtimeResource;
  href: string;
  createdAt: number;
}

type Listener = (event: RealtimeEvent) => void;

interface RealtimeContextValue {
  connected: boolean;
  unreadCount: number;
  refreshUnreadCount: () => Promise<void>;
  toasts: LiveToast[];
  dismissToast: (id: string) => void;
  subscribe: (resources: RealtimeResource[] | '*', listener: Listener) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue | undefined>(undefined);

function resolveResourceHref(portal: Role, resource: RealtimeResource): string {
  const prefix = portal === 'ADMIN' ? '/admin' : '/employee';
  switch (resource) {
    case 'LEAVE_REQUEST':
      return `${prefix}/leaves`;
    case 'PERMISSION_REQUEST':
      return `${prefix}/permissions`;
    case 'LATE_PUNCH_REQUEST':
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

function playSubtleNotificationChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  } catch {
    // Ignore autoplay restrictions before user interaction
  }
}

export function RealtimeProvider({
  portal,
  children
}: {
  portal: Role;
  children: React.ReactNode;
}) {
  const [connected, setConnected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toasts, setToasts] = useState<LiveToast[]>([]);

  const listenersRef = useRef<Set<{ resources: RealtimeResource[] | '*'; fn: Listener }>>(
    new Set()
  );
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const hasConnectedOnceRef = useRef(false);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (event: RealtimeEvent) => {
      if (!event.title || !event.message) return;
      const toast: LiveToast = {
        id: event.id,
        title: event.title,
        message: event.message,
        resource: event.resource,
        href: resolveResourceHref(portal, event.resource),
        createdAt: Date.now()
      };
      setToasts((prev) => [toast, ...prev.filter((t) => t.id !== toast.id)].slice(0, 4));
      const timer = window.setTimeout(() => {
        dismissToast(toast.id);
      }, 6500);
      toastTimersRef.current.set(toast.id, timer);
      playSubtleNotificationChime();
    },
    [dismissToast, portal]
  );

  const refreshUnreadCount = useCallback(async () => {
    try {
      const res = await systemService.listNotifications({ unreadOnly: true, limit: 1 });
      setUnreadCount(res.data.unreadCount);
    } catch {
      // Ignore transient errors
    }
  }, []);

  const dispatchEvent = useCallback((event: RealtimeEvent) => {
    for (const entry of listenersRef.current) {
      if (
        entry.resources === '*' ||
        event.resource === 'SYNC' ||
        entry.resources.includes(event.resource)
      ) {
        try {
          entry.fn(event);
        } catch {
          // Keep dispatching to remaining subscribers
        }
      }
    }
  }, []);

  const subscribe = useCallback(
    (resources: RealtimeResource[] | '*', fn: Listener) => {
      const entry = { resources, fn };
      listenersRef.current.add(entry);
      return () => {
        listenersRef.current.delete(entry);
      };
    },
    []
  );

  useEffect(() => {
    let active = true;
    let retryDelayMs = 1000;
    let reconnectTimer: number | null = null;
    let currentAbort: AbortController | null = null;

    const handleSseBlock = (rawBlock: string) => {
      const normalized = rawBlock.replace(/\r\n/g, '\n');
      let eventName = 'message';
      const dataLines: string[] = [];

      for (const line of normalized.split('\n')) {
        if (!line || line.startsWith(':')) continue;
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart());
        }
      }

      if (dataLines.length === 0) return;
      const dataStr = dataLines.join('\n');

      try {
        if (eventName === 'connected') {
          const payload = JSON.parse(dataStr) as { unreadCount?: number };
          if (typeof payload.unreadCount === 'number') {
            setUnreadCount(payload.unreadCount);
          }
          if (hasConnectedOnceRef.current) {
            dispatchEvent({
              id: `sync-${Date.now()}`,
              type: 'STREAM_RECONNECTED',
              resource: 'SYNC',
              timestamp: new Date().toISOString()
            });
          }
          hasConnectedOnceRef.current = true;
          return;
        }

        const event = JSON.parse(dataStr) as RealtimeEvent;
        invalidateApiCache();
        if (event.title && event.message) {
          setUnreadCount((prev) => prev + 1);
          pushToast(event);
          void refreshUnreadCount();
        } else if (event.resource === 'NOTIFICATION') {
          void refreshUnreadCount();
        }
        dispatchEvent(event);
      } catch {
        // Ignore malformed frame
      }
    };

    const connect = async () => {
      if (!active) return;
      currentAbort = new AbortController();

      try {
        const response = await fetch(`${API_BASE_URL}/notifications/stream`, {
          method: 'GET',
          headers: {
            Accept: 'text/event-stream',
            'X-EMS-Portal': portal
          },
          credentials: 'include',
          cache: 'no-store',
          signal: currentAbort.signal
        });

        if (response.status === 401 || response.status === 403) {
          setConnected(false);
          return;
        }

        if (!response.ok || !response.body) {
          throw new Error(`Stream failed with status ${response.status}`);
        }

        setConnected(true);
        retryDelayMs = 1000;

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (active) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split(/\r?\n\r?\n/);
          buffer = blocks.pop() ?? '';
          for (const block of blocks) {
            if (block.trim()) {
              handleSseBlock(block);
            }
          }
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      } finally {
        if (active) {
          setConnected(false);
          reconnectTimer = window.setTimeout(() => {
            retryDelayMs = Math.min(10000, retryDelayMs * 2);
            void connect();
          }, retryDelayMs);
        }
      }
    };

    void refreshUnreadCount();
    void connect();

    return () => {
      active = false;
      currentAbort?.abort();
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
    };
  }, [portal, dispatchEvent, pushToast, refreshUnreadCount]);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  useEffect(() => {
    let lastSyncAt = Date.now();
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastSyncAt < 3000) return;
      lastSyncAt = now;
      void refreshUnreadCount();
      dispatchEvent({
        id: `focus-sync-${now}`,
        type: 'WINDOW_FOCUS_SYNC',
        resource: 'SYNC',
        timestamp: new Date(now).toISOString()
      });
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [dispatchEvent, refreshUnreadCount]);

  const value = useMemo(
    () => ({
      connected,
      unreadCount,
      refreshUnreadCount,
      toasts,
      dismissToast,
      subscribe
    }),
    [connected, unreadCount, refreshUnreadCount, toasts, dismissToast, subscribe]
  );

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) {
    throw new Error('useRealtime must be used inside RealtimeProvider');
  }
  return ctx;
}

export function useRealtimeRefresh(
  resources: RealtimeResource[] | '*',
  onRefresh: (event: RealtimeEvent) => void
) {
  const { subscribe } = useRealtime();
  const callbackRef = useRef(onRefresh);
  callbackRef.current = onRefresh;

  const resourceKey = resources === '*' ? '*' : resources.join(',');

  useEffect(() => {
    const parsed: RealtimeResource[] | '*' =
      resourceKey === '*' ? '*' : (resourceKey.split(',').filter(Boolean) as RealtimeResource[]);
    return subscribe(parsed, (event) => {
      callbackRef.current(event);
    });
  }, [subscribe, resourceKey]);
}
