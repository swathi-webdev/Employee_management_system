import React from 'react';

export function EmptyState({
  title,
  description,
  action
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E8DDD6] bg-[#F8F3EF] px-6 py-12 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F4E5E9] p-2.5 text-[#641E32]">
        <span className="block h-full w-full rounded-full bg-[#D9A6A9]" />
      </div>
      <h3 className="text-sm font-semibold text-[#30242A]">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-[#82747A]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
