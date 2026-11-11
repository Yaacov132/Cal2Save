'use client';

import React from 'react';
import { ArrowUpRight, ArrowDownRight, Wallet } from 'lucide-react';
import { useApp } from '@/context/TransactionContext';

export default function HeroBanner() {
  const { totalIncome, totalExpenses, netSavings } = useApp();

  return (
    <div className="bg-white border border-slate-100 rounded-2xl px-6 py-4 shadow-sm relative overflow-hidden shrink-0 w-full">
      <div className="absolute top-0 right-0 w-48 h-48 bg-blue-50 rounded-full blur-3xl -translate-y-1/2 translate-x-1/4" />
      <div className="absolute bottom-0 left-0 w-48 h-48 bg-emerald-50 rounded-full blur-3xl translate-y-1/2 -translate-x-1/4" />
      <div className="grid grid-cols-3 divide-x divide-x-reverse divide-slate-100 relative z-10">
        <div className="px-4 first:pr-0">
          <p className="text-xs text-slate-500 font-bold mb-1 flex items-center">
            <ArrowDownRight size={14} className="text-emerald-500 ml-1" /> הכנסות
          </p>
          <h2 dir="ltr" className="text-xl md:text-3xl font-bold text-slate-900 text-right tracking-tight">₪{totalIncome.toLocaleString()}</h2>
        </div>
        <div className="px-4">
          <p className="text-xs text-slate-500 font-bold mb-1 flex items-center">
            <ArrowUpRight size={14} className="text-rose-500 ml-1" /> הוצאות
          </p>
          <h2 dir="ltr" className="text-xl md:text-3xl font-bold text-slate-900 text-right tracking-tight">₪{totalExpenses.toLocaleString()}</h2>
        </div>
        <div className="px-4 last:pl-0">
          <p className="text-xs text-slate-500 font-bold mb-1 flex items-center">
            <Wallet size={14} className="text-blue-600 ml-1" /> חיסכון נטו
          </p>
          <h2 dir="ltr" className={`text-xl md:text-3xl font-bold text-right tracking-tight ${netSavings < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {netSavings < 0 ? '-' : ''}₪{Math.abs(netSavings).toLocaleString()}
          </h2>
        </div>
      </div>
    </div>
  );
}
