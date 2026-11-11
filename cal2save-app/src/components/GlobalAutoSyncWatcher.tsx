'use client';

import React from 'react';
import { useAutoTransactions } from '@/hooks/useAutoTransactions';
import { CheckCircle2, AlertCircle, X, Sparkles } from 'lucide-react';

export default function GlobalAutoSyncWatcher() {
  const { toast, clearToast } = useAutoTransactions();

  if (!toast) return null;

  return (
    <div 
      className="fixed top-5 left-1/2 -translate-x-1/2 z-[9999] w-[92%] max-w-md animate-in fade-in slide-in-from-top-4 duration-300 pointer-events-auto dir-rtl text-right"
    >
      <div 
        className={`p-4 rounded-2xl shadow-2xl backdrop-blur-md border flex items-center justify-between gap-3 text-white ${
          toast.type === 'success'
            ? 'bg-emerald-950/90 border-emerald-500/60 shadow-emerald-900/30'
            : toast.type === 'duplicate'
            ? 'bg-amber-950/90 border-amber-500/60 shadow-amber-900/30'
            : 'bg-blue-950/90 border-blue-500/60 shadow-blue-900/30'
        }`}
      >
        <div className="flex items-center gap-3">
          <div 
            className={`p-2.5 rounded-xl shrink-0 ${
              toast.type === 'success'
                ? 'bg-emerald-500/20 text-emerald-400'
                : toast.type === 'duplicate'
                ? 'bg-amber-500/20 text-amber-400'
                : 'bg-blue-500/20 text-blue-400'
            }`}
          >
            {toast.type === 'success' ? (
              <Sparkles size={20} className="animate-spin-slow" />
            ) : (
              <AlertCircle size={20} />
            )}
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                {toast.type === 'success' ? '⚡ סנכרון אנדרואיד אוטומטי' : 'סנכרון אנדרואיד'}
              </span>
            </div>
            <p className="text-xs sm:text-sm font-bold text-white mt-0.5 leading-tight">
              {toast.message}
            </p>
          </div>
        </div>

        <button
          onClick={clearToast}
          className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors shrink-0"
          aria-label="סגור התראה"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
