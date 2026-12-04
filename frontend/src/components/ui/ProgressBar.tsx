'use client';

import React from 'react';

type ProgressTone = 'burgundy' | 'success' | 'warning' | 'danger';

const toneBarClasses: Record<ProgressTone, string> = {
  burgundy: 'bg-[#641E32]',
  success: 'bg-[#198754]',
  warning: 'bg-[#FFC107]',
  danger: 'bg-[#DC3545]'
};

export function ProgressBar({
  value,
  max = 100,
  tone = 'burgundy',
  label,
  showValue = false
}: {
  value: number;
  max?: number;
  tone?: ProgressTone;
  label?: string;
  showValue?: boolean;
}) {
  const safeMax = max > 0 ? max : 100;
  const pct = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));

  return (
    <div className="space-y-1">
      {(label || showValue) && (
        <div className="flex items-center justify-between text-[11px] text-[#82747A]">
          {label && <span>{label}</span>}
          {showValue && <span className="font-semibold text-[#30242A] tabular-nums">{pct}%</span>}
        </div>
      )}
      <div className="h-2 w-full overflow-hidden rounded-full bg-[#F4E5E9]">
        <div
          className={`animate-progress-grow h-full rounded-full transition-all duration-500 ${toneBarClasses[tone]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
