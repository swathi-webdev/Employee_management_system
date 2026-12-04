import React from 'react';
import { AlertCircle } from 'lucide-react';

export function ErrorAlert({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-sm text-[#991B1B]"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
      <span>{message}</span>
    </div>
  );
}
