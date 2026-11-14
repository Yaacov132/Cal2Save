'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { BarChart3, TrendingDown, TrendingUp, ArrowLeft } from 'lucide-react';
import type { Transaction } from '@/context/TransactionContext';

interface WeeklyPulseCardProps {
  allTransactions: Transaction[];
  onNavigate?: (path: string, e: React.MouseEvent) => void;
}

export default function WeeklyPulseCard({ allTransactions, onNavigate }: WeeklyPulseCardProps) {
  const { weeks, thisWeekTotal, lastWeekTotal, diffPct, maxVal } = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const currentSunday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay());

    const buckets = [3, 2, 1, 0].map((weeksAgo) => {
      const start = new Date(
        currentSunday.getFullYear(),
        currentSunday.getMonth(),
        currentSunday.getDate() - weeksAgo * 7
      );
      return {
        weeksAgo,
        startMs: start.getTime(),
        endMs: new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7).getTime(),
        label: weeksAgo === 0 ? 'השבוע' : weeksAgo === 1 ? 'שעבר' : `${weeksAgo}-`,
        total: 0,
      };
    });

    const windowStart = buckets[0].startMs;
    const windowEnd = buckets[3].endMs;

    (allTransactions || []).forEach((t) => {
      if (t.type !== 'expense' || !t.date) return;
      const d = new Date(t.date);
      if (isNaN(d.getTime())) return;
      const localMs = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      if (localMs < windowStart || localMs >= windowEnd) return;

      for (const b of buckets) {
        if (localMs >= b.startMs && localMs < b.endMs) {
          b.total += t.amount;
          break;
        }
      }
    });

    const thisW = buckets[3].total;
    const lastW = buckets[2].total;
    const pct = lastW > 0 ? Math.round(((thisW - lastW) / lastW) * 100) : thisW > 0 ? 100 : 0;
    const maxV = Math.max(...buckets.map((b) => b.total), 1);

    return {
      weeks: buckets,
      thisWeekTotal: thisW,
      lastWeekTotal: lastW,
      diffPct: pct,
      maxVal: maxV,
    };
  }, [allTransactions]);

  return (
    <Link
      href="/analytics?view=weekly"
      prefetch={false}
      onClick={(e) => onNavigate && onNavigate('/analytics?view=weekly', e)}
      className="block bg-white border border-slate-200/80 hover:border-blue-300 rounded-2xl p-4 shadow-[var(--c2s-shadow-xs)] hover:shadow-md transition-all group shrink-0 c2s-btn-tap"
    >
      <div className="flex items-center justify-between gap-4">
        {/* Right side: Weekly Summary */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <BarChart3 size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-black text-slate-800 tracking-tight">השוואה שבועית</h3>
              {(thisWeekTotal > 0 || lastWeekTotal > 0) && (
                <span
                  className={`inline-flex items-center gap-0.5 text-[10px] font-black px-2 py-0.5 rounded-full ${
                    diffPct <= 0
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                      : 'bg-rose-50 text-rose-700 border border-rose-200/70'
                  }`}
                >
                  {diffPct <= 0 ? <TrendingDown size={11} /> : <TrendingUp size={11} />}
                  <span>
                    {Math.abs(diffPct)}% {diffPct <= 0 ? 'פחות משבוע שעבר' : 'יותר משבוע שעבר'}
                  </span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 font-medium mt-1 tabular-nums truncate">
              השבוע: <span className="font-black text-slate-800" dir="ltr">₪{thisWeekTotal.toLocaleString()}</span>
              <span className="mx-1.5 text-slate-300">•</span>
              שבוע שעבר: <span className="font-bold text-slate-700" dir="ltr">₪{lastWeekTotal.toLocaleString()}</span>
            </p>
          </div>
        </div>

        {/* Left side: Mini 4-week sparkline + link arrow */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden xs:flex sm:flex items-end gap-1.5 h-10 px-2 py-1 bg-slate-50 rounded-xl border border-slate-100" dir="ltr">
            {weeks.map((w) => {
              const hPct = maxVal > 0 ? Math.max((w.total / maxVal) * 100, w.total > 0 ? 18 : 8) : 8;
              const isCurrent = w.weeksAgo === 0;
              return (
                <div key={w.weeksAgo} className="flex flex-col items-center justify-end h-full w-3">
                  <div
                    className={`w-full rounded-t-sm transition-all ${
                      isCurrent ? 'bg-blue-600' : 'bg-slate-300 group-hover:bg-blue-300'
                    }`}
                    style={{ height: `${hPct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 group-hover:translate-x-[-2px] transition-transform whitespace-nowrap">
            <span className="hidden sm:inline">לפירוט</span>
            <ArrowLeft size={15} />
          </span>
        </div>
      </div>
    </Link>
  );
}
