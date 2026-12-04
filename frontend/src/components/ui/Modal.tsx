'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

type ModalSize = 'sm' | 'md' | 'lg';

export interface ModalOriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const sizeClasses: Record<ModalSize, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl'
};

export function Modal({
  open,
  title,
  subtitle,
  size = 'md',
  originRect,
  onClose,
  children
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  size?: ModalSize;
  originRect?: ModalOriginRect | null;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  useLayoutEffect(() => {
    if (!open || !originRect || !panelRef.current) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const panel = panelRef.current;
    const dest = panel.getBoundingClientRect();
    if (dest.width === 0 || dest.height === 0) return;

    const dx = originRect.left + originRect.width / 2 - (dest.left + dest.width / 2);
    const dy = originRect.top + originRect.height / 2 - (dest.top + dest.height / 2);
    const sx = Math.max(0.35, Math.min(1, originRect.width / dest.width));
    const sy = Math.max(0.2, Math.min(1, originRect.height / dest.height));

    panel.animate(
      [
        {
          opacity: 0.4,
          transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`
        },
        {
          opacity: 1,
          transform: 'translate3d(0, 0, 0) scale(1, 1)'
        }
      ],
      {
        duration: 280,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        fill: 'both'
      }
    );
  }, [open, originRect]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#30242A]/50 p-2.5 backdrop-blur-[3px] sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`${originRect ? '' : 'animate-modal-in'} max-h-[92vh] w-full ${sizeClasses[size]} overflow-y-auto rounded-2xl border border-[#E8DDD6] bg-[#FFFDFC] shadow-[0_20px_50px_rgba(48,36,42,0.22)]`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E8DDD6] bg-[#FAF0F1]/55 px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <h3 className="text-[18px] font-semibold leading-snug text-[#30242A]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-[#82747A]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="shrink-0 rounded-lg p-1.5 text-[#82747A] transition-all duration-200 hover:rotate-90 hover:bg-[#F4E5E9] hover:text-[#641E32]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-4 sm:p-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}
