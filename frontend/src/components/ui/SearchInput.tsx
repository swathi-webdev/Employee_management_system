'use client';

import React from 'react';
import { Search, X } from 'lucide-react';

export function SearchInput({
  id,
  name,
  value,
  onChange,
  onClear,
  placeholder = 'Search...',
  ariaLabel,
  className = ''
}: {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#82747A]" />
      <input
        id={id}
        name={name ?? id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        className="w-full rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] py-2 pr-8 pl-9 text-sm text-[#30242A] placeholder-[#82747A] transition focus:border-[#8F344B] focus:outline-none focus:ring-2 focus:ring-[#F4E5E9]"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            if (onClear) onClear();
            else onChange('');
          }}
          aria-label="Clear search"
          className="absolute inset-y-0 right-1.5 flex items-center rounded-md px-1.5 text-[#82747A] transition hover:text-[#641E32]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
