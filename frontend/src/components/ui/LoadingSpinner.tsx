import React from 'react';

export function LoadingSpinner({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-sm text-[#82747A]">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#641E32] border-t-transparent" />
      <span>{label}</span>
    </div>
  );
}
