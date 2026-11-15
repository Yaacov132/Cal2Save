'use client';

import React from 'react';
import { ArrowUpRight, ArrowDownRight, Wallet, Calendar, Bell, SlidersHorizontal } from 'lucide-react';
import { useApp } from '@/context/TransactionContext';
import { usePaydayReminder, PaydaySetupModal } from '@/components/PaydayReminder';

export default function HeroBanner() {
  const { totalIncome, totalExpenses, netSavings } = useApp();
  const {
    config,
    status,
    isConfigured,
    isAutoDetected,
    saveConfig,
    isModalOpen,
    setIsModalOpen,
  } = usePaydayReminder();

  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:px-6 sm:py-5 shadow-[var(--c2s-shadow-sm)] relative overflow-hidden shrink-0 w-full">
      <div className="absolute top-0 right-0 w-48 h-48 bg-blue-50/80 rounded-full blur-3xl -translate-y-1/2 translate-x-1/4 pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-48 h-48 bg-emerald-50/80 rounded-full blur-3xl translate-y-1/2 -translate-x-1/4 pointer-events-none" />
      <div className="grid grid-cols-3 divide-x divide-x-reverse divide-slate-100 relative z-10">
        <div className="px-2.5 sm:px-5 first:pr-0">
          <p className="text-[11px] sm:text-xs text-slate-500 font-bold mb-1.5 flex items-center gap-1.5">
            <span className="w-5 h-5 rounded-md bg-emerald-50 text-emerald-600 inline-flex items-center justify-center shrink-0">
              <ArrowDownRight size={13} />
            </span>
            <span className="truncate">הכנסות</span>
          </p>
          <h2 dir="ltr" className="text-lg sm:text-2xl md:text-3xl font-black text-slate-900 text-right tracking-tight tabular-nums">
            ₪{totalIncome.toLocaleString()}
          </h2>
        </div>
        <div className="px-2.5 sm:px-5">
          <p className="text-[11px] sm:text-xs text-slate-500 font-bold mb-1.5 flex items-center gap-1.5">
            <span className="w-5 h-5 rounded-md bg-rose-50 text-rose-600 inline-flex items-center justify-center shrink-0">
              <ArrowUpRight size={13} />
            </span>
            <span className="truncate">הוצאות</span>
          </p>
          <h2 dir="ltr" className="text-lg sm:text-2xl md:text-3xl font-black text-slate-900 text-right tracking-tight tabular-nums">
            ₪{totalExpenses.toLocaleString()}
          </h2>
        </div>
        <div className="px-2.5 sm:px-5 last:pl-0">
          <p className="text-[11px] sm:text-xs text-slate-500 font-bold mb-1.5 flex items-center gap-1.5">
            <span className="w-5 h-5 rounded-md bg-blue-50 text-blue-600 inline-flex items-center justify-center shrink-0">
              <Wallet size={13} />
            </span>
            <span className="truncate">חיסכון נטו</span>
          </p>
          <h2 dir="ltr" className={`text-lg sm:text-2xl md:text-3xl font-black text-right tracking-tight tabular-nums ${netSavings < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {netSavings < 0 ? '-' : ''}₪{Math.abs(netSavings).toLocaleString()}
          </h2>
        </div>
      </div>

      {/* Payday Countdown Strip */}
      <div className="border-t border-slate-100 mt-3.5 pt-3 relative z-10">
        {isConfigured ? (
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl border transition-all text-right group ${
              status.isToday
                ? 'bg-emerald-50/90 border-emerald-200 hover:bg-emerald-50'
                : status.isReminderActive
                  ? 'bg-amber-50/80 border-amber-200 hover:bg-amber-50'
                  : 'bg-slate-50/80 border-slate-200/70 hover:bg-slate-100/80'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 ${
                  status.isToday
                    ? 'bg-emerald-600 text-white'
                    : status.isReminderActive
                      ? 'bg-amber-500 text-white'
                      : 'bg-blue-50 text-blue-600'
                }`}
              >
                {status.isReminderActive ? <Bell size={14} /> : <Calendar size={14} />}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs sm:text-sm font-black text-slate-900 truncate">
                    {status.countdownText}
                  </span>
                  <span className="text-[11px] font-bold text-slate-500">
                    ({status.formattedDate})
                  </span>
                  {isAutoDetected && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-600 border border-blue-100">
                      זוהה אוטומטית
                    </span>
                  )}
                </div>
                <div className="mt-1.5 w-36 sm:w-48 h-1.5 bg-slate-200/70 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      status.isToday ? 'bg-emerald-500' : status.isReminderActive ? 'bg-amber-500' : 'bg-blue-600'
                    }`}
                    style={{ width: `${status.cycleProgressPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {config.expectedAmount ? (
                <span dir="ltr" className="hidden sm:inline-block text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-lg tabular-nums">
                  ₪{config.expectedAmount.toLocaleString()}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 group-hover:text-blue-600 transition-colors">
                <SlidersHorizontal size={12} />
                <span>ערוך</span>
              </span>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50/80 border border-dashed border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-all text-right group"
          >
            <span className="flex items-center gap-2 text-xs font-bold text-slate-600 min-w-0 truncate">
              <Calendar size={14} className="text-blue-600 shrink-0" />
              <span className="truncate">מתי נכנסת המשכורת? הגדר יום משכורת לספירה לאחור</span>
            </span>
            <span className="text-[11px] font-black text-blue-600 shrink-0 group-hover:underline">
              + הגדר תאריך
            </span>
          </button>
        )}
      </div>

      <PaydaySetupModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        initialConfig={config}
        onSave={saveConfig}
      />
    </div>
  );
}
