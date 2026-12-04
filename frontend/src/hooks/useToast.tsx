'use client';

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface AppToast {
  id: string;
  title: string;
  message?: string;
  tone: ToastTone;
  durationMs: number;
}

interface ToastContextValue {
  showToast: (input: {
    title: string;
    message?: string;
    tone?: ToastTone;
    durationMs?: number;
  }) => void;
  dismissAppToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const TONE_STYLES: Record<
  ToastTone,
  {
    iconBg: string;
    bar: string;
    border: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  success: {
    iconBg: 'bg-[#198754] text-white',
    bar: 'bg-[#198754]',
    border: 'border-[#BBF7D0]',
    Icon: CheckCircle2
  },
  error: {
    iconBg: 'bg-[#DC3545] text-white',
    bar: 'bg-[#DC3545]',
    border: 'border-[#FECACA]',
    Icon: AlertCircle
  },
  warning: {
    iconBg: 'bg-[#FFC107] text-[#30242A]',
    bar: 'bg-[#E0A800]',
    border: 'border-[#FDE68A]',
    Icon: AlertTriangle
  },
  info: {
    iconBg: 'bg-[#641E32] text-white',
    bar: 'bg-[#641E32]',
    border: 'border-[#E8DDD6]',
    Icon: Info
  }
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<AppToast[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissAppToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({
      title,
      message,
      tone = 'success',
      durationMs = 4200
    }: {
      title: string;
      message?: string;
      tone?: ToastTone;
      durationMs?: number;
    }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const entry: AppToast = { id, title, message, tone, durationMs };
      setToasts((prev) => [entry, ...prev].slice(0, 4));
      const timer = window.setTimeout(() => {
        dismissAppToast(id);
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    [dismissAppToast]
  );

  const value = useMemo(() => ({ showToast, dismissAppToast }), [showToast, dismissAppToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed right-3 bottom-4 left-3 z-[60] flex flex-col gap-2.5 sm:right-5 sm:bottom-5 sm:left-auto sm:w-96"
        >
          {toasts.map((toast) => {
            const style = TONE_STYLES[toast.tone];
            const Icon = style.Icon;
            return (
              <div
                key={toast.id}
                role="status"
                className={`animate-pop-in pointer-events-auto relative overflow-hidden rounded-xl border ${style.border} bg-[#FFFDFC] p-3.5 shadow-[0_12px_32px_rgba(48,36,42,0.16)]`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${style.iconBg}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#30242A]">{toast.title}</p>
                    {toast.message && (
                      <p className="mt-0.5 text-xs text-[#82747A]">{toast.message}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissAppToast(toast.id)}
                    aria-label="Dismiss popup"
                    className="rounded-lg p-1 text-[#82747A] transition hover:bg-[#F4E5E9] hover:text-[#641E32]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div
                  className={`animate-toast-progress absolute inset-x-0 bottom-0 h-0.5 ${style.bar}`}
                  style={{ '--toast-duration': `${toast.durationMs}ms` } as React.CSSProperties}
                />
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
}
