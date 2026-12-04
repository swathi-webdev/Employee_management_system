import React from 'react';

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = ''
}: {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`animate-fade-up min-w-0 overflow-hidden rounded-xl border border-[#E8DDD6] bg-[#FFFDFC] shadow-[0_1px_3px_rgba(48,36,42,0.06)] transition-all duration-200 hover:border-[#DECFC6] hover:shadow-[0_4px_14px_rgba(48,36,42,0.07)] ${className}`}
    >
      {(title || subtitle || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E8DDD6] px-4 py-3.5 sm:gap-3 sm:px-5 sm:py-4">
          <div className="min-w-0 flex-1">
            {title && (
              <h2 className="text-[18px] font-semibold leading-snug text-[#30242A]">{title}</h2>
            )}
            {subtitle && <p className="mt-0.5 text-xs text-[#82747A]">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </div>
  );
}
