'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useAdvisorUnread } from '@/hooks/useAdvisorUnread';
import { Menu, Plus, ArrowRight, LogIn } from 'lucide-react';
import { useSidebar } from '@/context/SidebarContext';
import { useAuth } from '@/context/AuthContext';
import Logo from '@/components/Logo';
import UserProfileModal from '@/components/UserProfileModal';
import ThemeToggleButton from '@/components/ThemeToggleButton';

export interface UnifiedHeaderProps {
  /** Page title shown below the top navbar */
  title?: React.ReactNode;
  /** Subtitle or metadata below the title */
  subtitle?: React.ReactNode;
  /** Icon badge next to the page title */
  icon?: React.ReactNode;
  /** Controls placed on the left side of the title bar (e.g. Month Navigator) */
  controls?: React.ReactNode;
  /** Callback for the Plus (+) action button in the top navbar */
  onAdd?: () => void;
  /** Text label for the Plus button (e.g. "הוסף", "יעד חדש") */
  addLabel?: string;
  /** Tooltip/title for the Plus button */
  addTitle?: string;
  /** Custom action slot on the left of the top navbar (rendered instead of onAdd) */
  action?: React.ReactNode;
  /** If provided, renders a back button instead of the hamburger menu */
  backHref?: string;
  /** If provided, back button calls this function instead of routing */
  onBack?: () => void;
  /** Optional extra classes on the root container */
  className?: string;
  /** If true, keeps controls on the same row as the title even on small screens */
  inlineControls?: boolean;
  /** If true, shows user profile avatar pill on the left when no action/onAdd is provided */
  showProfilePill?: boolean;
}

export default function UnifiedHeader({
  title,
  subtitle,
  icon,
  controls,
  onAdd,
  addLabel,
  addTitle,
  action,
  backHref,
  onBack,
  className = '',
  inlineControls = false,
  showProfilePill = false,
}: UnifiedHeaderProps) {
  const { toggle } = useSidebar();
  const advisorUnread = useAdvisorUnread();
  const { user } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);

  return (
    <div className={`w-full space-y-3 sm:space-y-4 ${className}`}>
      {/* 1. Top Navbar: Branded, Balanced, Centered Logo via 3-Column Grid (ZERO overlaps) */}
      <header className="w-full bg-white/95 backdrop-blur-md border border-slate-200/80 px-2.5 py-2 sm:px-4 sm:py-2.5 rounded-2xl shadow-[0_2px_12px_-3px_rgba(15,23,42,0.05)] grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 min-h-[58px] sm:min-h-[62px]">
        {/* Right Side (RTL Start): Hamburger Menu or Back Button */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 justify-self-start">
          {backHref ? (
            <Link
              href={backHref}
              className="c2s-btn-tap min-w-[44px] min-h-[44px] p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 active:scale-95 text-slate-700 transition-all shrink-0 cursor-pointer flex items-center justify-center focus-visible:ring-2 focus-visible:ring-blue-500/30 outline-none"
              aria-label="חזרה"
              title="חזרה"
            >
              <ArrowRight size={20} className="text-slate-700" />
            </Link>
          ) : onBack ? (
            <button
              onClick={onBack}
              className="c2s-btn-tap min-w-[44px] min-h-[44px] p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 active:scale-95 text-slate-700 transition-all shrink-0 cursor-pointer flex items-center justify-center focus-visible:ring-2 focus-visible:ring-blue-500/30 outline-none"
              aria-label="חזרה"
              title="חזרה"
            >
              <ArrowRight size={20} className="text-slate-700" />
            </button>
          ) : (
            <button
              onClick={toggle}
              className="relative c2s-btn-tap min-w-[44px] min-h-[44px] p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 active:scale-95 text-slate-700 transition-all shrink-0 cursor-pointer flex items-center justify-center focus-visible:ring-2 focus-visible:ring-blue-500/30 outline-none"
              aria-label="תפריט ניווט"
              title="תפריט ניווט"
            >
              <Menu size={20} className="text-slate-700" />
              {advisorUnread && (
                <span className="absolute top-1.5 left-1.5 w-2.5 h-2.5 rounded-full bg-rose-600 ring-2 ring-white" aria-label="יש עדכון חדש מהיועץ" />
              )}
            </button>
          )}
          <ThemeToggleButton variant="icon" />
        </div>

        {/* Center: Exact Same Branded Logo on All Pages (Dedicated Grid Track — Always Free & Clear) */}
        <div className="flex items-center justify-center select-none pointer-events-auto justify-self-center px-1">
          <Logo size="lg" asLink={true} />
        </div>

        {/* Left Side (RTL End): Plus (+) Button or Custom Actions */}
        <div className="flex items-center gap-2 min-w-0 justify-self-end justify-end">
          {action ? (
            action
          ) : onAdd ? (
            <button
              onClick={onAdd}
              className="c2s-btn-tap min-h-[44px] flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white px-3.5 py-2 rounded-xl font-bold text-xs sm:text-sm shadow-sm transition-all cursor-pointer whitespace-nowrap focus-visible:ring-2 focus-visible:ring-blue-500/40 outline-none"
              title={addTitle || addLabel || 'הוסף'}
            >
              <Plus size={18} className="shrink-0 stroke-[2.5]" />
              {addLabel && <span className="hidden sm:inline">{addLabel}</span>}
            </button>
          ) : showProfilePill ? (
            user ? (
              <button
                onClick={() => setProfileOpen(true)}
                className="c2s-btn-tap min-h-[44px] flex items-center gap-2 p-1.5 pl-3 rounded-full bg-slate-50 hover:bg-slate-100 border border-slate-200/90 transition-colors cursor-pointer group focus-visible:ring-2 focus-visible:ring-blue-500/30 outline-none"
                title="פרופיל אישי"
              >
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-xs">
                  {user.displayName?.charAt(0) || user.email?.charAt(0) || 'U'}
                </div>
                <span className="text-xs font-bold text-slate-700 hidden sm:inline-block max-w-[110px] truncate">
                  {user.displayName}
                </span>
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
              </button>
            ) : (
              <Link
                href="/auth"
                className="c2s-btn-tap min-h-[44px] flex items-center gap-1.5 text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 px-3.5 py-2 rounded-xl transition-colors"
              >
                <LogIn size={15} />
                <span className="hidden sm:inline">התחברות</span>
              </Link>
            )
          ) : null}
        </div>
      </header>

      {/* 2. Below Header Bar: Page Title & Contextual Controls (Wrap-safe Flex Layout) */}
      {(title || subtitle || controls) && (
        <div
          className={`flex ${
            controls && !inlineControls
              ? 'flex-col sm:flex-row sm:items-center sm:justify-between'
              : 'flex-wrap items-center justify-between'
          } gap-2.5 sm:gap-3 px-1 py-0.5 sm:py-1`}
        >
          {/* Title & Icon & Subtitle */}
          {(title || subtitle) && (
            <div
              className={`flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 ${
                inlineControls ? 'basis-[155px]' : 'w-full sm:w-auto'
              }`}
            >
              {icon && (
                <div className="w-10 h-10 sm:w-11 sm:h-11 p-2 sm:p-2.5 rounded-2xl bg-white border border-slate-200/80 shadow-[0_1px_3px_0_rgba(15,23,42,0.05)] shrink-0 flex items-center justify-center">
                  {icon}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h1 className="text-base sm:text-xl md:text-2xl font-black text-slate-800 tracking-tight leading-snug line-clamp-2 break-words">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs sm:text-sm text-slate-500 font-medium truncate mt-0.5">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Contextual Controls (e.g. Date Navigator or Trip Action Buttons below header) */}
          {controls && (
            <div
              className={`flex items-center gap-2 shrink-0 max-w-full ${
                inlineControls ? 'justify-end ms-auto flex-wrap' : 'w-full sm:w-auto justify-between sm:justify-end'
              }`}
            >
              {controls}
            </div>
          )}
        </div>
      )}

      {profileOpen && (
        <UserProfileModal isOpen={profileOpen} onClose={() => setProfileOpen(false)} />
      )}
    </div>
  );
}
