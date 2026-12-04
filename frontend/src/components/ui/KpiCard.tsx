'use client';

import React, { useRef, useState } from 'react';
import { AnimatedNumber } from './AnimatedNumber';

type KpiTone = 'indigo' | 'violet' | 'emerald' | 'rose' | 'amber';

const TONE_CLASSES: Record<KpiTone, { valueText: string }> = {
  indigo: { valueText: 'text-[#30242A]' },
  violet: { valueText: 'text-[#641E32]' },
  emerald: { valueText: 'text-[#15803D]' },
  rose: { valueText: 'text-[#DC3545]' },
  amber: { valueText: 'text-[#B45309]' }
};

export function KpiCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'indigo',
  tilt = true,
  children
}: {
  label: string;
  value?: React.ReactNode;
  subtext?: React.ReactNode;
  icon: React.ComponentType<{ className?: string }>;
  tone?: KpiTone;
  tilt?: boolean;
  children?: React.ReactNode;
}) {
  const styles = TONE_CLASSES[tone];
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [tiltStyle, setTiltStyle] = useState({ rx: 0, ry: 0, sx: 50, sy: 50, active: false });

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!tilt || e.pointerType !== 'mouse' || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 8; // +/- 4deg horizontal tilt
    const rx = (0.5 - py) * 7; // +/- 3.5deg vertical tilt
    setTiltStyle({
      rx,
      ry,
      sx: px * 100,
      sy: py * 100,
      active: true
    });
  }

  function handlePointerLeave() {
    setTiltStyle((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  }

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{
        transform: tiltStyle.active
          ? `perspective(900px) rotateX(${tiltStyle.rx.toFixed(2)}deg) rotateY(${tiltStyle.ry.toFixed(2)}deg) translateY(-2px)`
          : 'perspective(900px) rotateX(0deg) rotateY(0deg) translateY(0px)'
      }}
      className="group relative flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-xl border border-[#E8DDD6] bg-[#FFFDFC] p-5 shadow-[0_1px_3px_rgba(48,36,42,0.06)] transition-[transform,border-color,box-shadow] duration-200 ease-out hover:border-[#D9A6A9] hover:shadow-[0_12px_26px_rgba(100,30,50,0.11)]"
    >
      {/* Subtle cursor-following spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: tiltStyle.active ? 1 : 0,
          background: `radial-gradient(240px circle at ${tiltStyle.sx}% ${tiltStyle.sy}%, rgba(143, 52, 75, 0.11), transparent 72%)`
        }}
      />

      <div className="relative z-10 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#82747A]">{label}</p>
          {value !== undefined && (
            <p className={`mt-2 text-[30px] font-bold leading-tight tabular-nums ${styles.valueText}`}>
              <AnimatedNumber value={value} />
            </p>
          )}
        </div>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F4E5E9] text-[#641E32] transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3">
          <Icon className="h-5 w-5" />
        </div>
      </div>
      {subtext && <p className="relative z-10 mt-2.5 text-xs text-[#82747A]">{subtext}</p>}
      {children && <div className="relative z-10">{children}</div>}
    </div>
  );
}
