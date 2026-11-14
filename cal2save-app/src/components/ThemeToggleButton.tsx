'use client';

import React from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { useTheme, ThemePreference } from '@/context/ThemeContext';
import { triggerHaptic } from '@/lib/haptics';

interface ThemeToggleButtonProps {
  variant?: 'icon' | 'pill' | 'segmented';
  className?: string;
}

export default function ThemeToggleButton({
  variant = 'icon',
  className = '',
}: ThemeToggleButtonProps) {
  const { preference, resolvedTheme, toggleTheme, setThemePreference } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const handleToggle = () => {
    triggerHaptic('selection');
    toggleTheme();
  };

  const handleSelect = (pref: ThemePreference) => {
    triggerHaptic('selection');
    setThemePreference(pref);
  };

  if (variant === 'segmented') {
    const options: { id: ThemePreference; label: string; icon: React.ReactNode }[] = [
      { id: 'light', label: 'בהיר', icon: <Sun size={14} /> },
      { id: 'dark', label: 'כהה', icon: <Moon size={14} /> },
      { id: 'system', label: 'מערכת', icon: <Monitor size={14} /> },
    ];

    return (
      <div
        role="group"
        aria-label="בחירת ערכת נושא לתצוגה"
        className={`inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80 gap-1 ${className}`}
      >
        {options.map((opt) => {
          const active = preference === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelect(opt.id)}
              aria-pressed={active}
              className={`c2s-btn-tap min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer flex-1 ${
                active
                  ? 'bg-white text-blue-600 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === 'pill') {
    return (
      <button
        type="button"
        onClick={handleToggle}
        aria-label={isDark ? 'עבור למצב תצוגה בהיר' : 'עבור למצב תצוגה חשוך'}
        title={isDark ? 'עבור למצב תצוגה בהיר' : 'עבור למצב תצוגה חשוך'}
        className={`c2s-btn-tap min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 border border-slate-200/80 text-slate-700 text-xs font-bold flex items-center justify-between gap-2 transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${className}`}
      >
        <span className="flex items-center gap-2">
          {isDark ? (
            <Moon size={16} className="text-indigo-400 shrink-0" />
          ) : (
            <Sun size={16} className="text-amber-500 shrink-0" />
          )}
          <span>{isDark ? 'מצב חשוך פעיל' : 'מצב תצוגה בהיר'}</span>
        </span>
        <span className="text-[11px] font-extrabold text-blue-600 bg-white px-2 py-0.5 rounded-lg border border-slate-200/70">
          {isDark ? 'עבור לבהיר' : 'עבור לחשוך'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? 'עבור למצב תצוגה בהיר' : 'עבור למצב תצוגה חשוך'}
      title={isDark ? 'עבור למצב בהיר' : 'עבור למצב חשוך'}
      className={`c2s-btn-tap min-w-[44px] min-h-[44px] p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 active:scale-[0.98] text-slate-700 transition-all shrink-0 cursor-pointer flex items-center justify-center focus-visible:ring-2 focus-visible:ring-blue-500/30 outline-none ${className}`}
    >
      {isDark ? (
        <Sun size={19} className="text-amber-400 transition-transform duration-200 rotate-0" />
      ) : (
        <Moon size={19} className="text-slate-700 transition-transform duration-200 rotate-0" />
      )}
      <span className="sr-only">
        {isDark ? 'עבור למצב תצוגה בהיר' : 'עבור למצב תצוגה חשוך'}
      </span>
    </button>
  );
}
