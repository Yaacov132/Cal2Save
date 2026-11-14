'use client';

import React from 'react';
import Logo from '@/components/Logo';

export default function Loading() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center h-full w-full min-h-[65vh] p-4 select-none relative z-10" dir="rtl">
      <div className="flex flex-col items-center gap-5 animate-in fade-in duration-300">
        {/* App Icon Container */}
        <div className="relative">
          {/* Subtle Ambient Glow behind icon */}
          <div className="absolute inset-0 rounded-3xl bg-gradient-to-tr from-blue-600 to-emerald-500 blur-xl opacity-25 animate-pulse" />
          
          <div className="relative w-20 h-20 rounded-3xl bg-gradient-to-tr from-emerald-500 via-indigo-500 to-blue-600 p-0.5 shadow-xl">
            <div className="w-full h-full bg-white rounded-[22px] flex flex-col items-center justify-center shadow-inner">
              <span className="text-2xl font-black tracking-tight flex items-center justify-center select-none" dir="ltr">
                <span style={{ color: '#2E8B57' }}>C</span>
                <span className="c2s-logo-two text-slate-900">2</span>
                <span style={{ color: '#1565C0' }}>S</span>
              </span>
              <span className="text-[9px] font-bold text-slate-400 -mt-1 tracking-wider">
                Cal2Save
              </span>
            </div>
          </div>
        </div>

        {/* Logo Text & Tagline */}
        <div className="flex flex-col items-center gap-1">
          <Logo size="lg" asLink={false} />
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 mt-0.5">
            <span style={{ color: '#2E8B57' }} className="font-bold">חכם</span>
            <span>•</span>
            <span className="c2s-logo-two text-slate-900 font-bold">מהיר</span>
            <span>•</span>
            <span style={{ color: '#1565C0' }} className="font-bold">חסכוני</span>
          </div>
        </div>

        {/* Spinning loading animation underneath the logo */}
        <div className="flex flex-col items-center gap-2.5 mt-2">
          <div className="relative w-8 h-8 flex items-center justify-center">
            {/* Background ring */}
            <div className="absolute inset-0 rounded-full border-2 border-slate-200/80" />
            {/* Spinning gradient ring */}
            <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-blue-600 border-r-emerald-500 animate-spin" />
          </div>
          <span className="text-xs font-bold text-slate-500 tracking-wide animate-pulse">
            טוען...
          </span>
        </div>
      </div>
    </div>
  );
}
