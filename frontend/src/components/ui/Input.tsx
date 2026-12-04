'use client';

import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, id, type, className = '', ...props }, ref) => {
    const inputId = id ?? props.name;
    const isPassword = type === 'password';
    const [showPassword, setShowPassword] = useState(false);
    const resolvedType = isPassword ? (showPassword ? 'text' : 'password') : type;

    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block text-sm font-medium text-[#30242A]">
            {label}
          </label>
        )}
        <div className="relative">
          <input
            ref={ref}
            id={inputId}
            type={resolvedType}
            className={`w-full rounded-lg border bg-[#FFFDFC] px-3 py-2 text-sm text-[#30242A] placeholder-[#82747A] transition focus:outline-none focus:ring-2 ${
              isPassword ? 'pr-10' : ''
            } ${
              error
                ? 'border-[#DC3545] focus:border-[#DC3545] focus:ring-[#FEE2E2]'
                : 'border-[#E8DDD6] focus:border-[#8F344B] focus:ring-[#F4E5E9]'
            } ${className}`}
            {...props}
          />
          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              tabIndex={-1}
              className="absolute inset-y-0 right-1.5 flex items-center rounded-md px-2 text-[#82747A] transition-transform duration-150 hover:scale-110 hover:text-[#641E32]"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4 transition-transform duration-150" />
              ) : (
                <Eye className="h-4 w-4 transition-transform duration-150" />
              )}
            </button>
          )}
        </div>
        {error && <p className="text-xs text-[#DC3545]">{error}</p>}
      </div>
    );
  }
);

Input.displayName = 'Input';
