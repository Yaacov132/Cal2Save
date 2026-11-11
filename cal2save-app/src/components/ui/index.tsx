'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';

/* =========================================================================
   1. C2SButton - Studio-Grade Fintech Interactive Button
   ========================================================================= */

export interface C2SButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  icon?: React.ReactNode;
  iconPosition?: 'start' | 'end';
}

export const C2SButton = React.forwardRef<HTMLButtonElement, C2SButtonProps>(
  (
    {
      children,
      variant = 'primary',
      size = 'md',
      isLoading = false,
      icon,
      iconPosition = 'start',
      className = '',
      disabled,
      ...props
    },
    ref
  ) => {
    // Sizing tokens with strict 44px min touch target on mobile
    const sizeClasses = {
      sm: 'min-h-[40px] sm:min-h-[38px] px-3.5 py-1.5 text-xs font-bold rounded-xl gap-1.5',
      md: 'min-h-[46px] sm:min-h-[44px] px-4 py-2.5 text-sm font-bold rounded-xl gap-2',
      lg: 'min-h-[52px] sm:min-h-[48px] px-6 py-3 text-base font-extrabold rounded-2xl gap-2.5',
    }[size];

    // Surface and color variants adhering to Cal2Save design tokens
    const variantClasses = {
      primary:
        'bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white shadow-sm hover:shadow-md border border-blue-500/30 focus-visible:ring-blue-500',
      secondary:
        'bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-800 border border-slate-200/90 focus-visible:ring-slate-400',
      outline:
        'bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-700 border border-slate-200 hover:border-slate-300 shadow-2xs focus-visible:ring-blue-500',
      ghost:
        'bg-transparent hover:bg-slate-100 active:bg-slate-200 text-slate-600 hover:text-slate-900 focus-visible:ring-slate-400',
      danger:
        'bg-rose-50 hover:bg-rose-100 active:bg-rose-200 text-rose-700 border border-rose-200 hover:border-rose-300 focus-visible:ring-rose-500',
    }[variant];

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={`c2s-btn-tap inline-flex items-center justify-center select-none cursor-pointer text-center whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-offset-2 transition-all ${sizeClasses} ${variantClasses} ${
          disabled || isLoading ? 'opacity-50 pointer-events-none cursor-not-allowed' : ''
        } ${className}`}
        {...props}
      >
        {isLoading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>{children}</span>
          </>
        ) : (
          <>
            {icon && iconPosition === 'start' && <span className="shrink-0">{icon}</span>}
            <span>{children}</span>
            {icon && iconPosition === 'end' && <span className="shrink-0">{icon}</span>}
          </>
        )}
      </button>
    );
  }
);
C2SButton.displayName = 'C2SButton';

/* =========================================================================
   2. C2SInput - Refined Input Field with Focus Rings & Error States
   ========================================================================= */

export interface C2SInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  startIcon?: React.ReactNode;
  endIcon?: React.ReactNode;
  currencyPrefix?: string;
}

export const C2SInput = React.forwardRef<HTMLInputElement, C2SInputProps>(
  ({ label, helperText, error, startIcon, endIcon, currencyPrefix, className = '', id, ...props }, ref) => {
    const inputId = id || (label ? `input-${label.replace(/\s+/g, '-')}` : undefined);

    return (
      <div className="w-full space-y-1.5 text-right">
        {label && (
          <label htmlFor={inputId} className="block text-xs font-bold text-slate-700 tracking-tight">
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {startIcon && (
            <div className="absolute right-3.5 flex items-center pointer-events-none text-slate-400">
              {startIcon}
            </div>
          )}
          {currencyPrefix && (
            <div className="absolute right-3.5 flex items-center pointer-events-none text-slate-500 font-bold text-sm">
              {currencyPrefix}
            </div>
          )}
          <input
            ref={ref}
            id={inputId}
            className={`w-full min-h-[46px] rounded-xl bg-white border text-sm text-slate-900 placeholder:text-slate-400 transition-all outline-none focus:ring-2 ${
              startIcon || currencyPrefix ? 'pr-10' : 'pr-3.5'
            } ${endIcon ? 'pl-10' : 'pl-3.5'} ${
              error
                ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/20'
                : 'border-slate-200/90 hover:border-slate-300 focus:border-blue-500 focus:ring-blue-500/15'
            } ${className}`}
            {...props}
          />
          {endIcon && (
            <div className="absolute left-3.5 flex items-center pointer-events-none text-slate-400">
              {endIcon}
            </div>
          )}
        </div>
        {error ? (
          <p className="text-xs font-medium text-rose-600 flex items-center gap-1 mt-1">
            <span>{error}</span>
          </p>
        ) : helperText ? (
          <p className="text-xs text-slate-400 mt-1">{helperText}</p>
        ) : null}
      </div>
    );
  }
);
C2SInput.displayName = 'C2SInput';

/* =========================================================================
   3. C2SCard - Elevated Surface Container with Layered Shadows
   ========================================================================= */

export interface C2SCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'elevated' | 'flat' | 'subtle' | 'interactive';
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export const C2SCard = React.forwardRef<HTMLDivElement, C2SCardProps>(
  ({ children, variant = 'elevated', padding = 'md', className = '', ...props }, ref) => {
    const variantClasses = {
      elevated: 'bg-white border border-slate-200/80 shadow-[0_2px_12px_-3px_rgba(15,23,42,0.06)]',
      flat: 'bg-white border border-slate-200/90',
      subtle: 'bg-slate-50/80 border border-slate-200/60',
      interactive:
        'bg-white border border-slate-200/80 shadow-xs hover:shadow-md hover:border-slate-300 active:scale-[0.99] transition-all cursor-pointer',
    }[variant];

    const paddingClasses = {
      none: '',
      sm: 'p-3 sm:p-4',
      md: 'p-4 sm:p-5',
      lg: 'p-5 sm:p-6',
    }[padding];

    return (
      <div
        ref={ref}
        className={`rounded-2xl transition-all duration-150 ${variantClasses} ${paddingClasses} ${className}`}
        {...props}
      >
        {children}
      </div>
    );
  }
);
C2SCard.displayName = 'C2SCard';

/* =========================================================================
   4. C2SBadge - Semantic Financial Signal Pill
   ========================================================================= */

export interface C2SBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'growth' | 'alert' | 'action' | 'neutral';
  withDot?: boolean;
}

export function C2SBadge({
  children,
  variant = 'neutral',
  withDot = true,
  className = '',
  ...props
}: C2SBadgeProps) {
  const variantStyles = {
    growth: {
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
      dot: 'bg-emerald-500',
    },
    alert: {
      badge: 'bg-rose-50 text-rose-700 border-rose-200/80',
      dot: 'bg-rose-500',
    },
    action: {
      badge: 'bg-blue-50 text-blue-700 border-blue-200/80',
      dot: 'bg-blue-500',
    },
    neutral: {
      badge: 'bg-slate-100 text-slate-700 border-slate-200/80',
      dot: 'bg-slate-400',
    },
  }[variant];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${variantStyles.badge} ${className}`}
      {...props}
    >
      {withDot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${variantStyles.dot}`} />}
      <span>{children}</span>
    </span>
  );
}

/* =========================================================================
   5. C2SSkeleton - Shimmer Geometry Loader
   ========================================================================= */

export interface C2SSkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string;
}

export function C2SSkeleton({ className = '', ...props }: C2SSkeletonProps) {
  return (
    <div
      className={`animate-pulse bg-slate-200/70 rounded-xl ${className}`}
      aria-hidden="true"
      {...props}
    />
  );
}

/* =========================================================================
   6. C2SEmptyState - Studio-Grade Empty Content Placeholder
   ========================================================================= */

export interface C2SEmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: {
    label: string;
    onClick: () => void;
    icon?: React.ReactNode;
  };
  className?: string;
}

export function C2SEmptyState({
  icon,
  title,
  description,
  action,
  className = '',
}: C2SEmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center p-8 sm:p-10 rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 ${className}`}
    >
      <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex items-center justify-center text-slate-500 mb-4">
        {icon}
      </div>
      <h3 className="text-base font-extrabold text-slate-800 tracking-tight mb-1">{title}</h3>
      <p className="text-xs sm:text-sm text-slate-500 font-medium max-w-sm leading-relaxed mb-5">
        {description}
      </p>
      {action && (
        <C2SButton
          variant="primary"
          size="md"
          onClick={action.onClick}
          icon={action.icon}
        >
          {action.label}
        </C2SButton>
      )}
    </div>
  );
}
