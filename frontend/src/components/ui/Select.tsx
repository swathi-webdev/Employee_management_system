import React from 'react';

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, id, className = '', children, ...props }, ref) => {
    const selectId = id ?? props.name;
    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={selectId} className="block text-sm font-medium text-[#30242A]">
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={selectId}
          className={`w-full rounded-lg border bg-[#FFFDFC] px-3 py-2 text-sm text-[#30242A] transition focus:outline-none focus:ring-2 ${
            error
              ? 'border-[#B91C1C] focus:border-[#B91C1C] focus:ring-[#FEE2E2]'
              : 'border-[#E8DDD6] focus:border-[#8F344B] focus:ring-[#F4E5E9]'
          } ${className}`}
          {...props}
        >
          {children}
        </select>
        {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
      </div>
    );
  }
);

Select.displayName = 'Select';
