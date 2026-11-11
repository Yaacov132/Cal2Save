'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plane, ArrowLeft, Calendar, AlertTriangle, ShieldCheck, Plus, Sparkles, ChevronLeft, ChevronRight, CheckCircle2 } from 'lucide-react';
import { useApp } from '@/context/TransactionContext';

export default function TravelBudgetWidget() {
  const { trips } = useApp();
  const router = useRouter();
  const tripsList = Array.isArray(trips) ? trips : [];

  const handleTravelNav = (e: React.MouseEvent) => {
    e.preventDefault();
    const prevPath = typeof window !== 'undefined' ? window.location.pathname : '';
    router.push('/travel');
    setTimeout(() => {
      if (typeof window !== 'undefined' && window.location.pathname === prevPath && prevPath !== '/travel') {
        window.location.href = '/travel';
      }
    }, 280);
  };

  // Determine active, upcoming, or latest trip
  const defaultTripIndex = useMemo(() => {
    if (tripsList.length === 0) return 0;
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    // 1. Ongoing trip
    const ongoingIdx = tripsList.findIndex(t => {
      if (!t.startDate || !t.endDate) return false;
      const s = new Date(t.startDate);
      const e = new Date(t.endDate);
      return now >= s && now <= e;
    });
    if (ongoingIdx !== -1) return ongoingIdx;

    // 2. Upcoming trip closest to now
    let closestUpcomingIdx = -1;
    let minDiff = Infinity;
    tripsList.forEach((t, idx) => {
      if (!t.startDate) return;
      const s = new Date(t.startDate);
      const diff = s.getTime() - now.getTime();
      if (diff >= 0 && diff < minDiff) {
        minDiff = diff;
        closestUpcomingIdx = idx;
      }
    });
    if (closestUpcomingIdx !== -1) return closestUpcomingIdx;

    // 3. Fallback to latest added trip
    return tripsList.length - 1;
  }, [tripsList]);

  const [selectedIdx, setSelectedIdx] = useState(defaultTripIndex);

  // Sync selected index if trips list changes
  React.useEffect(() => {
    if (selectedIdx >= tripsList.length) {
      setSelectedIdx(Math.max(0, tripsList.length - 1));
    }
  }, [tripsList.length, selectedIdx]);

  // If no trips exist
  if (tripsList.length === 0) {
    return (
      <div className="bg-gradient-to-r from-sky-50/80 via-blue-50/60 to-white border border-blue-100 rounded-3xl p-4 sm:p-5 shadow-xs transition-all">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0">
              <Plane size={24} className="rotate-[-45deg]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-black text-slate-800">
                  מצב תקציב חו״ל
                </h3>
                <span className="text-[10px] font-bold bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full border border-blue-200/60">
                  חדש
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 font-medium leading-relaxed">
                מתכננים חופשה? הגדירו יעד, סכום תקציב כולל ועקבו אחרי ההוצאות בחו״ל בזמן אמת.
              </p>
            </div>
          </div>

          <Link
            href="/travel"
            prefetch={false}
            onClick={handleTravelNav}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95 shrink-0 whitespace-nowrap cursor-pointer"
          >
            <Plus size={15} />
            <span>תכנן תקציב לנסיעה</span>
          </Link>
        </div>
      </div>
    );
  }

  const currentTrip = tripsList[selectedIdx] || tripsList[0];
  const expenses = Array.isArray(currentTrip.expenses) ? currentTrip.expenses : [];
  const budget = Number(currentTrip.budget) || 0;
  const totalSpent = expenses.reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0);
  const remaining = budget - totalSpent;
  const spentPct = budget > 0 ? Math.round((totalSpent / budget) * 100) : 0;
  const isOverBudget = remaining < 0;

  // Calculate dates & timing
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const startDate = currentTrip.startDate ? new Date(currentTrip.startDate) : null;
  const endDate = currentTrip.endDate ? new Date(currentTrip.endDate) : null;

  let tripStatus: { label: string; color: string; badgeBg: string } = {
    label: 'נסיעה מתוכננת',
    color: 'text-blue-700',
    badgeBg: 'bg-blue-50 border-blue-200'
  };

  let formattedDates = '';
  if (startDate && endDate) {
    formattedDates = `${startDate.toLocaleDateString('he-IL', { day: 'numeric', month: 'short' })} - ${endDate.toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    
    if (now >= startDate && now <= endDate) {
      const dayNum = Math.ceil((now.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      const totalDays = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      tripStatus = {
        label: `חופשה בעיצומה (יום ${dayNum} מתוך ${totalDays})`,
        color: 'text-emerald-700',
        badgeBg: 'bg-emerald-50 border-emerald-200'
      };
    } else if (now < startDate) {
      const daysUntil = Math.ceil((startDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      tripStatus = {
        label: `עוד ${daysUntil} ימים להמראה`,
        color: 'text-indigo-700',
        badgeBg: 'bg-indigo-50 border-indigo-200'
      };
    } else {
      tripStatus = {
        label: 'נסיעה שהסתיימה',
        color: 'text-slate-600',
        badgeBg: 'bg-slate-100 border-slate-200'
      };
    }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-sm space-y-4 transition-all">
      {/* Top Header Row */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-tr from-sky-500 via-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0">
            <Plane size={20} className="rotate-[-45deg]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-400">מצב תקציב חו״ל</span>
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${tripStatus.badgeBg} ${tripStatus.color}`}>
                {tripStatus.label}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-slate-800 truncate">
              {currentTrip.destination}
            </h3>
          </div>
        </div>

        {/* Trips Cycler (if more than 1 trip) and Link to Full Page */}
        <div className="flex items-center gap-2 shrink-0">
          {tripsList.length > 1 && (
            <div className="flex items-center bg-slate-100 rounded-xl p-0.5 border border-slate-200/80">
              <button
                onClick={() => setSelectedIdx(prev => (prev > 0 ? prev - 1 : tripsList.length - 1))}
                className="p-1 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white transition-all cursor-pointer"
                title="נסיעה קודמת"
              >
                <ChevronRight size={15} />
              </button>
              <span className="text-[11px] font-bold text-slate-600 px-1.5 select-none">
                {selectedIdx + 1}/{tripsList.length}
              </span>
              <button
                onClick={() => setSelectedIdx(prev => (prev < tripsList.length - 1 ? prev + 1 : 0))}
                className="p-1 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white transition-all cursor-pointer"
                title="נסיעה הבאה"
              >
                <ChevronLeft size={15} />
              </button>
            </div>
          )}

          <Link
            href="/travel"
            prefetch={false}
            onClick={handleTravelNav}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
            title="עבור למודול תקציב חו״ל המלא"
          >
            <span>לכל הנסיעות</span>
            <ArrowLeft size={13} />
          </Link>
        </div>
      </div>

      {/* Main Stats 3-Box Grid */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {/* Total Budget */}
        <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-2.5 sm:p-3 text-center">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400 block mb-0.5">
            תקציב יעד
          </span>
          <span className="text-sm sm:text-base md:text-lg font-black text-slate-800 block truncate" dir="ltr">
            ₪{budget.toLocaleString()}
          </span>
        </div>

        {/* Spent so far */}
        <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-2.5 sm:p-3 text-center">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400 block mb-0.5">
            הוצאות בפועל
          </span>
          <span className="text-sm sm:text-base md:text-lg font-black text-blue-600 block truncate" dir="ltr">
            ₪{totalSpent.toLocaleString()}
          </span>
        </div>

        {/* Remaining / Over Budget */}
        <div className={`border rounded-2xl p-2.5 sm:p-3 text-center ${
          isOverBudget ? 'bg-rose-50/80 border-rose-200 text-rose-700' : 'bg-emerald-50/80 border-emerald-200 text-emerald-700'
        }`}>
          <span className="text-[11px] sm:text-xs font-semibold block mb-0.5 opacity-80">
            {isOverBudget ? 'חריגה מתקציב' : 'יתרה לניצול'}
          </span>
          <span className="text-sm sm:text-base md:text-lg font-black block truncate" dir="ltr">
            {isOverBudget ? `-₪${Math.abs(remaining).toLocaleString()}` : `₪${remaining.toLocaleString()}`}
          </span>
        </div>
      </div>

      {/* Visual Progress Bar */}
      <div className="space-y-1.5">
        <div className="h-2.5 w-full bg-slate-100 rounded-full p-0.5 overflow-hidden border border-slate-200/70">
          <div
            className={`h-full rounded-full transition-all duration-700 ${
              isOverBudget
                ? 'bg-gradient-to-l from-rose-500 to-red-600'
                : spentPct > 80
                  ? 'bg-gradient-to-l from-amber-400 to-amber-500'
                  : 'bg-gradient-to-l from-blue-600 to-teal-400'
            }`}
            style={{ width: `${Math.min(spentPct, 100)}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
          <span>
            נוצלו {spentPct}% ({expenses.length} הוצאות מתועדות)
          </span>
          {formattedDates && (
            <span className="flex items-center gap-1 text-slate-500">
              <Calendar size={11} className="text-slate-400" />
              <span>{formattedDates}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
