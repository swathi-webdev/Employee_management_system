'use client';

import React, { useRef, useState } from 'react';

type Variant =
  | 'primary'
  | 'secondary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'alert'
  | 'info'
  | 'outline'
  | 'ghost';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  magnetic?: boolean;
}

interface Ripple {
  id: number;
  x: number;
  y: number;
  size: number;
}

const variantClasses: Record<Variant, string> = {
  primary:
    'bg-[#641E32] text-white hover:bg-[#491526] focus:ring-[#8F344B] shadow-[0_2px_6px_rgba(73,21,38,0.22)]',
  secondary:
    'bg-[#6C5B62] text-white hover:bg-[#54464C] focus:ring-[#82747A] shadow-[0_1px_2px_rgba(48,36,42,0.12)]',
  success:
    'bg-[#198754] text-white hover:bg-[#157347] focus:ring-[#198754] shadow-[0_1px_3px_rgba(25,135,84,0.2)]',
  warning:
    'bg-[#FFC107] text-[#30242A] hover:bg-[#E0A800] focus:ring-[#D97706] shadow-[0_1px_2px_rgba(180,83,9,0.15)]',
  danger:
    'bg-[#DC3545] text-white hover:bg-[#BB2D3B] focus:ring-[#DC3545] shadow-[0_1px_3px_rgba(220,53,69,0.2)]',
  alert:
    'bg-[#DC3545] text-white hover:bg-[#BB2D3B] focus:ring-[#DC3545] shadow-[0_1px_3px_rgba(220,53,69,0.2)]',
  info:
    'bg-[#0DCAF0] text-[#30242A] hover:bg-[#0BB5D8] focus:ring-[#0AA2C0] shadow-[0_1px_2px_rgba(13,202,240,0.18)]',
  outline:
    'border border-[#E8DDD6] bg-[#FFFDFC] text-[#30242A] hover:bg-[#F4E5E9] hover:border-[#D9A6A9] hover:text-[#641E32] focus:ring-[#8F344B]',
  ghost:
    'text-[#82747A] hover:bg-[#F4E5E9] hover:text-[#641E32] focus:ring-[#8F344B]'
};

const sizeClasses: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-sm',
  lg: 'px-5 py-2.5 text-sm'
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  magnetic,
  disabled,
  className = '',
  children,
  onPointerDown,
  onPointerMove,
  onPointerLeave,
  ...props
}: ButtonProps) {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const [magnetOffset, setMagnetOffset] = useState({ x: 0, y: 0 });
  const useMagnetic = magnetic ?? variant === 'primary';
  const isDisabled = Boolean(disabled || loading);

  function handlePointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    onPointerDown?.(e);
    if (isDisabled || !btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const rippleSize = Math.max(rect.width, rect.height) * 1.4;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const id = Date.now() + Math.random();
    setRipples((prev) => [...prev.slice(-3), { id, x, y, size: rippleSize }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 540);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    onPointerMove?.(e);
    if (!useMagnetic || isDisabled || e.pointerType !== 'mouse' || !btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) / rect.width - 0.5) * 7;
    const dy = ((e.clientY - rect.top) / rect.height - 0.5) * 5;
    setMagnetOffset({ x: dx, y: dy });
  }

  function handlePointerLeave(e: React.PointerEvent<HTMLButtonElement>) {
    onPointerLeave?.(e);
    if (magnetOffset.x !== 0 || magnetOffset.y !== 0) {
      setMagnetOffset({ x: 0, y: 0 });
    }
  }

  return (
    <button
      ref={btnRef}
      disabled={isDisabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={
        useMagnetic
          ? {
              transform: `translate3d(${magnetOffset.x.toFixed(2)}px, ${magnetOffset.y.toFixed(2)}px, 0)`
            }
          : undefined
      }
      className={`relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-lg font-medium transition-[background-color,color,border-color,box-shadow,transform] duration-150 active:scale-[0.97] focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60 ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {ripples.map((r) => (
        <span
          key={r.id}
          aria-hidden="true"
          className="animate-btn-ripple pointer-events-none absolute rounded-full bg-white/35"
          style={{
            left: r.x,
            top: r.y,
            width: r.size,
            height: r.size
          }}
        />
      ))}
      {loading && (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
    </button>
  );
}
