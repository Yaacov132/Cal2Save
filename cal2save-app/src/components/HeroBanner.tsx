'use client';

import React from 'react';
import { ArrowUpRight, ArrowDownRight, Wallet } from 'lucide-react';
import { useApp } from '@/context/TransactionContext';

export default function HeroBanner() {
  const { totalIncome, totalExpenses, netSavings } = useApp();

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
    </div>
  );
}
