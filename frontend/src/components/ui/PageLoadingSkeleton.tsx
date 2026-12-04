import React from 'react';

export function PageLoadingSkeleton() {
  return (
    <div className="animate-fade-up space-y-6" aria-busy="true" aria-label="Loading page">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="animate-shimmer h-7 w-48 rounded-lg" />
          <div className="animate-shimmer h-4 w-72 rounded-md" />
        </div>
        <div className="animate-shimmer h-9 w-28 rounded-lg" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-[#E8DDD6] bg-[#FFFDFC] p-5 shadow-[0_1px_3px_rgba(48,36,42,0.06)]"
          >
            <div className="flex items-start justify-between">
              <div className="space-y-2.5">
                <div className="animate-shimmer h-3 w-20 rounded" />
                <div className="animate-shimmer h-8 w-16 rounded-md" />
              </div>
              <div className="animate-shimmer h-11 w-11 rounded-xl" />
            </div>
            <div className="animate-shimmer mt-3 h-3 w-32 rounded" />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-[#E8DDD6] bg-[#FFFDFC] p-5 shadow-[0_1px_3px_rgba(48,36,42,0.06)]">
        <div className="animate-shimmer mb-4 h-5 w-40 rounded" />
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="animate-shimmer h-10 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}
