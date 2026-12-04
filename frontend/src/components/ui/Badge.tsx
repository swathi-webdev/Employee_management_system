import React from 'react';

type BadgeTone = 'indigo' | 'purple' | 'green' | 'amber' | 'red' | 'slate' | 'blue';

const toneClasses: Record<BadgeTone, string> = {
  indigo: 'bg-[#F4E5E9] text-[#641E32]',
  purple: 'bg-[#FAF0F1] text-[#8F344B] border border-[#E8DDD6]',
  blue: 'bg-[#DBEAFE] text-[#1E40AF]',
  green: 'bg-[#DCFCE7] text-[#166534]',
  amber: 'bg-[#FEF3C7] text-[#92400E]',
  red: 'bg-[#FEE2E2] text-[#991B1B]',
  slate: 'bg-[#F1ECE9] text-[#5C4F55]'
};

export function Badge({
  tone = 'indigo',
  children,
  className = ''
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${toneClasses[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
