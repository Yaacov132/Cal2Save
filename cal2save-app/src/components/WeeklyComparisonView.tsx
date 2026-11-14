'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  TrendingDown,
  TrendingUp,
  ChevronRight,
  ChevronLeft,
  BarChart3,
  Activity,
  Edit2,
  Trash2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Filter
} from 'lucide-react';
import type { Transaction } from '@/context/TransactionContext';

interface WeeklyComparisonViewProps {
  allTransactions: Transaction[];
  onEditTx?: (tx: Transaction) => void;
  onDeleteTx?: (tx: Transaction) => void;
}

const HEBREW_DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const HEBREW_DAY_FULL = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

const CATEGORY_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#ef4444',
  '#8b5cf6', '#ec4899', '#06b6d4', '#f97316', '#14b8a6'
];

function toLocalMidnight(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function getSundayOfWeek(d: Date): Date {
  const day = d.getDay(); // 0 = Sunday
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

function formatShortDate(d: Date): string {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatBarAmount(val: number): string {
  if (val >= 10000) return `₪${(val / 1000).toFixed(0)}k`;
  if (val >= 1000) return `₪${(val / 1000).toFixed(1)}k`;
  return `₪${Math.round(val).toLocaleString()}`;
}

interface WeekBucket {
  index: number;
  start: Date;
  end: Date;
  label: string;
  shortRange: string;
  isCurrentWeek: boolean;
  isLastWeek: boolean;
  total: number;
  dailyTotals: number[]; // length 7 (Sun..Sat)
  categoryTotals: Record<string, number>;
  transactions: Transaction[];
}

export default function WeeklyComparisonView({
  allTransactions,
  onEditTx,
  onDeleteTx,
}: WeeklyComparisonViewProps) {
  const [weekOffset, setWeekOffset] = useState(0); // 0 = ends at current week
  const [selectedWeekPos, setSelectedWeekPos] = useState<number>(7); // 0..7, default 7 (newest week in window)
  const [excludeFixed, setExcludeFixed] = useState(false);
  const [showAllTx, setShowAllTx] = useState(false);

  const today = useMemo(() => toLocalMidnight(new Date()), []);
  const currentWeekSunday = useMemo(() => getSundayOfWeek(today), [today]);
  const todayDayIndex = today.getDay(); // 0..6

  // Build 8-week buckets + 1 extra prior week for delta comparison on index 0
  const { weeks, priorWeekToWindow, avgPreviousWeeks, maxWeekTotal } = useMemo(() => {
    const anchorSunday = addDays(currentWeekSunday, -weekOffset * 7);
    const numWeeks = 8;

    // Create buckets for indices -1 .. 7 (9 buckets total)
    const buckets: WeekBucket[] = [];
    for (let i = -1; i < numWeeks; i++) {
      const start = addDays(anchorSunday, -(numWeeks - 1 - i) * 7);
      const end = addDays(start, 6);
      const isCurrentWeek = start.getTime() === currentWeekSunday.getTime();
      const isLastWeek = start.getTime() === addDays(currentWeekSunday, -7).getTime();

      let label = `${formatShortDate(start)} - ${formatShortDate(end)}`;
      if (isCurrentWeek) label = 'השבוע';
      else if (isLastWeek) label = 'שבוע שעבר';

      buckets.push({
        index: i,
        start,
        end,
        label,
        shortRange: `${formatShortDate(start)}–${formatShortDate(end)}`,
        isCurrentWeek,
        isLastWeek,
        total: 0,
        dailyTotals: [0, 0, 0, 0, 0, 0, 0],
        categoryTotals: {},
        transactions: [],
      });
    }

    const windowStartMs = buckets[0].start.getTime();
    const windowEndMs = addDays(buckets[buckets.length - 1].end, 1).getTime();
    const msPerDay = 24 * 60 * 60 * 1000;

    (allTransactions || []).forEach((t) => {
      if (t.type !== 'expense') return;
      if (excludeFixed && t.isFixed) return;
      if (!t.date) return;

      const parsed = new Date(t.date);
      if (isNaN(parsed.getTime())) return;
      const localDay = toLocalMidnight(parsed);
      const ms = localDay.getTime();

      if (ms < windowStartMs || ms >= windowEndMs) return;

      const daysFromStart = Math.round((ms - windowStartMs) / msPerDay);
      const bucketIdx = Math.floor(daysFromStart / 7);
      const dayOfWeek = localDay.getDay();

      if (bucketIdx >= 0 && bucketIdx < buckets.length) {
        const b = buckets[bucketIdx];
        b.total += t.amount;
        b.dailyTotals[dayOfWeek] += t.amount;
        const cat = t.category || 'כללי';
        b.categoryTotals[cat] = (b.categoryTotals[cat] || 0) + t.amount;
        b.transactions.push(t);
      }
    });

    // Sort transactions in each bucket descending by date
    buckets.forEach((b) => {
      b.transactions.sort((a, bTx) => new Date(bTx.date).getTime() - new Date(a.date).getTime());
    });

    const priorBucket = buckets[0];
    const visibleWeeks = buckets.slice(1); // length 8

    // Average of previous 7 weeks (excluding newest week if it's current incomplete week)
    const weeksForAvg = visibleWeeks[7].isCurrentWeek ? visibleWeeks.slice(0, 7) : visibleWeeks;
    const nonZeroAvgWeeks = weeksForAvg.filter((w) => w.total > 0);
    const avg =
      nonZeroAvgWeeks.length > 0
        ? nonZeroAvgWeeks.reduce((sum, w) => sum + w.total, 0) / nonZeroAvgWeeks.length
        : 0;

    const maxTotal = Math.max(...visibleWeeks.map((w) => w.total), avg, 100);

    return {
      weeks: visibleWeeks,
      priorWeekToWindow: priorBucket,
      avgPreviousWeeks: Math.round(avg),
      maxWeekTotal: maxTotal,
    };
  }, [allTransactions, currentWeekSunday, weekOffset, excludeFixed]);

  const selectedWeek = weeks[selectedWeekPos] || weeks[7];
  const prevCompareWeek = selectedWeekPos > 0 ? weeks[selectedWeekPos - 1] : priorWeekToWindow;

  // Delta vs previous week
  const diffVsPrev = selectedWeek.total - prevCompareWeek.total;
  const pctVsPrev =
    prevCompareWeek.total > 0
      ? Math.round((diffVsPrev / prevCompareWeek.total) * 100)
      : selectedWeek.total > 0
      ? 100
      : 0;

  // Delta vs 7/8-week average
  const diffVsAvg = selectedWeek.total - avgPreviousWeeks;
  const pctVsAvg =
    avgPreviousWeeks > 0 ? Math.round((diffVsAvg / avgPreviousWeeks) * 100) : 0;

  // Same-day pace comparison (Sunday..Today vs Sunday..SameDay of previous week)
  const sameDayPace = useMemo(() => {
    if (!selectedWeek.isCurrentWeek) return null;
    const daysElapsed = todayDayIndex + 1;
    const thisWeekToDate = selectedWeek.dailyTotals
      .slice(0, daysElapsed)
      .reduce((s, v) => s + v, 0);
    const prevWeekToDate = prevCompareWeek.dailyTotals
      .slice(0, daysElapsed)
      .reduce((s, v) => s + v, 0);
    const diff = thisWeekToDate - prevWeekToDate;
    const pct =
      prevWeekToDate > 0
        ? Math.round((diff / prevWeekToDate) * 100)
        : thisWeekToDate > 0
        ? 100
        : 0;
    return {
      daysElapsed,
      thisWeekToDate,
      prevWeekToDate,
      diff,
      pct,
    };
  }, [selectedWeek, prevCompareWeek, todayDayIndex]);

  // Highest spending day in selected week
  const peakDay = useMemo(() => {
    let maxVal = 0;
    let maxIdx = 0;
    selectedWeek.dailyTotals.forEach((val, idx) => {
      if (val > maxVal) {
        maxVal = val;
        maxIdx = idx;
      }
    });
    return { dayName: HEBREW_DAY_FULL[maxIdx], amount: maxVal };
  }, [selectedWeek]);

  const maxDailyInSelected = Math.max(...selectedWeek.dailyTotals, 1);

  // Top categories in selected week with delta vs prevCompareWeek
  const topCategories = useMemo(() => {
    return Object.entries(selectedWeek.categoryTotals)
      .map(([name, amount], idx) => {
        const prevAmt = prevCompareWeek.categoryTotals[name] || 0;
        const delta = amount - prevAmt;
        const share = selectedWeek.total > 0 ? Math.round((amount / selectedWeek.total) * 100) : 0;
        return {
          name,
          amount,
          prevAmt,
          delta,
          share,
          color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
        };
      })
      .sort((a, b) => b.amount - a.amount);
  }, [selectedWeek, prevCompareWeek]);

  const avgLineBottomPct = maxWeekTotal > 0 ? Math.min((avgPreviousWeeks / maxWeekTotal) * 100, 100) : 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Controls Bar */}
      <div className="bg-white border border-slate-200/80 p-4 sm:p-5 rounded-3xl shadow-[var(--c2s-shadow-sm)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <BarChart3 size={20} />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-800 leading-tight">
              השוואה שבועית (8 שבועות אחרונים)
            </h2>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              מעקב קצב הוצאות מיום ראשון עד שבת • לחץ על שבוע בגרף לפירוט
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
          {/* Fixed expenses toggle */}
          <button
            type="button"
            onClick={() => setExcludeFixed((v) => !v)}
            className={`c2s-btn-tap min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-all cursor-pointer ${
              excludeFixed
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
            title="השווה רק הוצאות שוטפות ומשתנות ללא שכר דירה/חשבונות קבועים"
          >
            <Filter size={13} />
            <span>{excludeFixed ? 'משתנות בלבד (ללא קבועות)' : 'כל ההוצאות'}</span>
          </button>

          {/* Window shift controls */}
          <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => {
                setWeekOffset((o) => o + 4);
                setSelectedWeekPos(7);
              }}
              className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg hover:bg-white text-slate-600 transition-colors cursor-pointer c2s-btn-tap"
              title="4 שבועות אחורה"
              aria-label="4 שבועות אחורה"
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              onClick={() => {
                setWeekOffset(0);
                setSelectedWeekPos(7);
              }}
              disabled={weekOffset === 0}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors inline-flex items-center gap-1 ${
                weekOffset === 0
                  ? 'text-blue-600 cursor-default'
                  : 'text-slate-700 hover:bg-white cursor-pointer'
              }`}
              title="חזור לשבוע הנוכחי"
            >
              {weekOffset > 0 && <RotateCcw size={12} />}
              <span>{weekOffset === 0 ? 'עדכני' : `לפני ${weekOffset} שב׳`}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setWeekOffset((o) => Math.max(0, o - 4));
                setSelectedWeekPos(7);
              }}
              disabled={weekOffset === 0}
              className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg hover:bg-white text-slate-600 disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed c2s-btn-tap"
              title="4 שבועות קדימה"
              aria-label="4 שבועות קדימה"
            >
              <ChevronLeft size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Selected Week Total */}
        <div className="bg-white border border-blue-200/90 p-4 rounded-3xl shadow-[var(--c2s-shadow-xs)] relative overflow-hidden">
          <div className="flex items-center justify-between gap-1 mb-1">
            <span className="text-xs font-bold text-slate-500 truncate">
              {selectedWeek.isCurrentWeek ? 'הוצאות השבוע' : `שבוע ${selectedWeek.shortRange}`}
            </span>
            {selectedWeek.isCurrentWeek && (
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-100 shrink-0">
                נוכחי
              </span>
            )}
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums" dir="ltr">
            ₪{selectedWeek.total.toLocaleString()}
          </p>
          <div className="mt-2 flex items-center gap-1 text-[11px] font-bold">
            {prevCompareWeek.total === 0 && selectedWeek.total === 0 ? (
              <span className="text-slate-400">אין נתונים להשוואה</span>
            ) : diffVsPrev <= 0 ? (
              <span className="text-emerald-600 inline-flex items-center gap-1">
                <TrendingDown size={13} className="shrink-0" />
                <span>{Math.abs(pctVsPrev)}% פחות משבוע קודם</span>
              </span>
            ) : (
              <span className="text-rose-600 inline-flex items-center gap-1">
                <TrendingUp size={13} className="shrink-0" />
                <span>{pctVsPrev}% יותר משבוע קודם</span>
              </span>
            )}
          </div>
        </div>

        {/* Card 2: Previous Week */}
        <div className="bg-white border border-slate-200/80 p-4 rounded-3xl shadow-[var(--c2s-shadow-xs)]">
          <span className="text-xs font-bold text-slate-500 block mb-1 truncate">
            {prevCompareWeek.isLastWeek ? 'שבוע שעבר' : `שבוע קודם (${prevCompareWeek.shortRange})`}
          </span>
          <p className="text-xl sm:text-2xl font-black text-slate-800 tabular-nums" dir="ltr">
            ₪{prevCompareWeek.total.toLocaleString()}
          </p>
          <p className="mt-2 text-[11px] font-bold text-slate-500 tabular-nums">
            הפרש:{' '}
            <span
              className={diffVsPrev <= 0 ? 'text-emerald-600' : 'text-rose-600'}
              dir="ltr"
            >
              {diffVsPrev > 0 ? '+' : ''}
              {diffVsPrev < 0 ? '-' : ''}₪{Math.abs(Math.round(diffVsPrev)).toLocaleString()}
            </span>
          </p>
        </div>

        {/* Card 3: Weekly Average */}
        <div className="bg-white border border-slate-200/80 p-4 rounded-3xl shadow-[var(--c2s-shadow-xs)]">
          <span className="text-xs font-bold text-slate-500 block mb-1 truncate">
            ממוצע שבועי (תקופתי)
          </span>
          <p className="text-xl sm:text-2xl font-black text-slate-800 tabular-nums" dir="ltr">
            ₪{avgPreviousWeeks.toLocaleString()}
          </p>
          <p className="mt-2 text-[11px] font-bold">
            {avgPreviousWeeks === 0 ? (
              <span className="text-slate-400">ממתין לנתונים נוספים</span>
            ) : diffVsAvg <= 0 ? (
              <span className="text-emerald-600">
                {Math.abs(pctVsAvg)}% מתחת לממוצע
              </span>
            ) : (
              <span className="text-amber-600">
                {pctVsAvg}% מעל הממוצע
              </span>
            )}
          </p>
        </div>

        {/* Card 4: Same-Day Pace OR Peak Day */}
        {sameDayPace ? (
          <div className="bg-gradient-to-br from-slate-50 to-blue-50/60 border border-blue-200/70 p-4 rounded-3xl shadow-[var(--c2s-shadow-xs)]">
            <span className="text-xs font-bold text-blue-800 block mb-1 truncate">
              קצב הוגן (א׳–{HEBREW_DAYS[todayDayIndex]})
            </span>
            <p className="text-xl sm:text-2xl font-black text-blue-700 tabular-nums" dir="ltr">
              ₪{sameDayPace.thisWeekToDate.toLocaleString()}
            </p>
            <p className="mt-2 text-[11px] font-bold text-slate-600">
              לעומת <span className="tabular-nums font-black" dir="ltr">₪{sameDayPace.prevWeekToDate.toLocaleString()}</span> באותם {sameDayPace.daysElapsed} ימים
              {sameDayPace.prevWeekToDate > 0 && (
                <span className={`mr-1 ${sameDayPace.diff <= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  ({sameDayPace.diff <= 0 ? '↓' : '↑'}{Math.abs(sameDayPace.pct)}%)
                </span>
              )}
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200/80 p-4 rounded-3xl shadow-[var(--c2s-shadow-xs)]">
            <span className="text-xs font-bold text-slate-500 block mb-1 truncate">
              יום השיא בשבוע הנבחר
            </span>
            <p className="text-xl sm:text-2xl font-black text-slate-800 tabular-nums" dir="ltr">
              ₪{peakDay.amount.toLocaleString()}
            </p>
            <p className="mt-2 text-[11px] font-bold text-slate-500">
              {peakDay.amount > 0 ? `יום ${peakDay.dayName}` : 'אין הוצאות בשבוע זה'}
            </p>
          </div>
        )}
      </div>

      {/* Main 8-Week Comparison Bar Chart */}
      <div className="bg-white border border-slate-200/80 p-4 sm:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
          <div>
            <h3 className="text-base sm:text-lg font-black text-slate-800 flex items-center gap-2">
              <CalendarIcon size={18} className="text-blue-600 shrink-0" />
              <span>מגמת הוצאות לפי שבועות</span>
            </h3>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              לחץ על כל עמודה כדי לצפות בפירוט הימים, הקטגוריות והעסקאות של אותו שבוע
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs font-bold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-blue-600 inline-block" />
              שבוע נבחר
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-slate-300 inline-block" />
              שבועות אחרים
            </span>
            {avgPreviousWeeks > 0 && (
              <span className="inline-flex items-center gap-1.5 text-amber-600">
                <span className="w-4 border-t-2 border-dashed border-amber-500 inline-block" />
                ממוצע (₪{avgPreviousWeeks.toLocaleString()})
              </span>
            )}
          </div>
        </div>

        {/* Chart Area - LTR chronological order (oldest left -> newest right) */}
        <div className="overflow-x-auto hide-scrollbar pb-2 pt-10" dir="ltr">
          <div className="h-64 flex items-end justify-between gap-2 sm:gap-4 border-b border-slate-200 pb-2 relative min-w-[540px] md:min-w-full">
            {/* Subtle background grid lines */}
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none pb-8 opacity-25">
              <div className="border-t border-slate-300 w-full" />
              <div className="border-t border-slate-300 w-full" />
              <div className="border-t border-slate-300 w-full" />
              <div className="border-t border-slate-300 w-full" />
            </div>

            {/* Dashed Average Reference Line */}
            {avgPreviousWeeks > 0 && (
              <div
                className="absolute left-0 right-0 border-t-2 border-dashed border-amber-400/90 pointer-events-none z-10 transition-all duration-500"
                style={{ bottom: `calc(${avgLineBottomPct * 0.78}% + 28px)` }}
              />
            )}

            {weeks.map((w, idx) => {
              const heightPct = maxWeekTotal > 0 ? (w.total / maxWeekTotal) * 100 : 0;
              const isSelected = idx === selectedWeekPos;

              return (
                <button
                  key={w.shortRange}
                  type="button"
                  onClick={() => {
                    setSelectedWeekPos(idx);
                    setShowAllTx(false);
                  }}
                  className="flex-1 flex flex-col items-center justify-end h-full relative z-20 group cursor-pointer focus:outline-none min-w-[54px]"
                >
                  {/* Top Value Label */}
                  <div className="h-[78%] w-full flex items-end justify-center px-1">
                    <div
                      className={`w-full max-w-[38px] rounded-t-xl transition-all duration-500 relative flex justify-center ${
                        isSelected
                          ? 'bg-gradient-to-t from-blue-600 to-indigo-500 shadow-md shadow-blue-500/25 ring-2 ring-blue-400/50'
                          : w.isCurrentWeek
                          ? 'bg-blue-400/80 hover:bg-blue-500'
                          : 'bg-slate-200 hover:bg-blue-300'
                      }`}
                      style={{
                        height: w.total > 0 ? `${Math.max(heightPct, 5)}%` : '4px',
                      }}
                    >
                      {w.total > 0 && (
                        <span
                          className={`absolute -top-6 left-1/2 -translate-x-1/2 text-[10px] sm:text-xs font-black whitespace-nowrap tabular-nums select-none ${
                            isSelected ? 'text-blue-700' : 'text-slate-600'
                          }`}
                        >
                          {formatBarAmount(w.total)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* X-axis Labels */}
                  <div className="mt-2 text-center leading-tight">
                    <span
                      className={`block text-[10px] sm:text-xs font-black whitespace-nowrap ${
                        isSelected
                          ? 'text-blue-700'
                          : w.isCurrentWeek
                          ? 'text-blue-600'
                          : 'text-slate-600'
                      }`}
                    >
                      {w.isCurrentWeek ? 'השבוע' : w.isLastWeek ? 'שעבר' : formatShortDate(w.start)}
                    </span>
                    <span className="block text-[9px] text-slate-400 font-medium tabular-nums">
                      {w.isCurrentWeek || w.isLastWeek ? w.shortRange : formatShortDate(w.end)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selected Week Breakdown: Daily Bars + Top Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daily Spending Breakdown (Sun - Sat) */}
        <div className="bg-white border border-slate-200/80 p-5 sm:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)]">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                <Activity size={18} className="text-blue-600" />
                <span>פירוט יומי ({selectedWeek.label})</span>
              </h3>
              <p className="text-xs text-slate-500 font-medium mt-0.5 tabular-nums">
                {selectedWeek.shortRange} • סה״כ ₪{selectedWeek.total.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {HEBREW_DAY_FULL.map((dayName, dIdx) => {
              const dayTotal = selectedWeek.dailyTotals[dIdx];
              const pct = maxDailyInSelected > 0 ? (dayTotal / maxDailyInSelected) * 100 : 0;
              const isTodayBar = selectedWeek.isCurrentWeek && dIdx === todayDayIndex;
              const isFutureDay = selectedWeek.isCurrentWeek && dIdx > todayDayIndex;

              return (
                <div key={dayName} className="flex items-center gap-3">
                  <div className="w-16 shrink-0 flex items-center gap-1.5">
                    <span
                      className={`text-xs font-bold ${
                        isTodayBar
                          ? 'text-blue-600 font-black'
                          : isFutureDay
                          ? 'text-slate-300'
                          : 'text-slate-700'
                      }`}
                    >
                      {dayName}
                    </span>
                    {isTodayBar && (
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" title="היום" />
                    )}
                  </div>

                  <div className="flex-1 h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        isTodayBar
                          ? 'bg-blue-600'
                          : dayTotal > 0
                          ? 'bg-blue-400'
                          : 'bg-transparent'
                      }`}
                      style={{ width: `${dayTotal > 0 ? Math.max(pct, 4) : 0}%` }}
                    />
                  </div>

                  <div className="w-20 text-left shrink-0">
                    <span
                      className={`text-xs font-black tabular-nums ${
                        dayTotal > 0 ? 'text-slate-800' : 'text-slate-300'
                      }`}
                      dir="ltr"
                    >
                      ₪{dayTotal.toLocaleString()}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top Categories in Selected Week vs Previous Week */}
        <div className="bg-white border border-slate-200/80 p-5 sm:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-base font-black text-slate-800">
                  קטגוריות מובילות בשבוע הנבחר
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  בהשוואה לשבוע שלפניו ({prevCompareWeek.shortRange})
                </p>
              </div>
              <span className="text-xs font-bold text-slate-400 tabular-nums">
                {selectedWeek.transactions.length} תנועות
              </span>
            </div>

            {topCategories.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-sm font-medium">
                לא נרשמו הוצאות בשבוע זה.
              </div>
            ) : (
              <div className="space-y-3.5">
                {topCategories.slice(0, 6).map((cat) => (
                  <div key={cat.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="font-bold text-slate-800 truncate">{cat.name}</span>
                        <span className="text-[11px] text-slate-400 font-medium tabular-nums shrink-0">
                          ({cat.share}%)
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {cat.prevAmt > 0 && cat.delta !== 0 && (
                          <span
                            className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ${
                              cat.delta < 0
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                            dir="ltr"
                          >
                            {cat.delta > 0 ? '+' : '-'}₪{Math.abs(Math.round(cat.delta)).toLocaleString()}
                          </span>
                        )}
                        <span className="font-black text-slate-900 tabular-nums" dir="ltr">
                          ₪{cat.amount.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${cat.share}%`, backgroundColor: cat.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Selected Week Transactions List */}
      <div className="bg-white border border-slate-200/80 p-5 sm:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)]">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-black text-slate-800">
            פירוט הוצאות בשבוע ({selectedWeek.label})
          </h3>
          <span className="text-xs font-bold text-slate-500 tabular-nums">
            סה״כ {selectedWeek.transactions.length} תנועות
          </span>
        </div>

        {selectedWeek.transactions.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-6 font-medium">
            אין הוצאות מתועדות בשבוע זה.
          </p>
        ) : (
          <>
            <div className="divide-y divide-slate-100">
              {(showAllTx
                ? selectedWeek.transactions
                : selectedWeek.transactions.slice(0, 8)
              ).map((t) => {
                const txDate = new Date(t.date);
                const dayLabel = !isNaN(txDate.getTime())
                  ? `יום ${HEBREW_DAY_FULL[txDate.getDay()]}`
                  : '';
                return (
                  <div
                    key={t.id}
                    className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 px-2 rounded-xl transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-800 truncate">
                        {t.merchant || t.note || t.category}
                      </p>
                      <p className="text-[11px] text-slate-400 font-medium mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span className="text-slate-600 font-bold">{t.category}</span>
                        <span>•</span>
                        <span>{dayLabel}</span>
                        <span dir="ltr" className="tabular-nums">
                          {txDate.toLocaleDateString('he-IL')}
                        </span>
                        {t.isFixed && (
                          <span className="bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded text-[10px] font-bold">
                            קבוע
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-sm font-black text-rose-600 tabular-nums ml-1" dir="ltr">
                        -₪{t.amount.toLocaleString()}
                      </span>
                      {onEditTx && (
                        <button
                          type="button"
                          onClick={() => onEditTx(t)}
                          className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                          title="עריכת תנועה"
                          aria-label="עריכת תנועה"
                        >
                          <Edit2 size={14} />
                        </button>
                      )}
                      {onDeleteTx && (
                        <button
                          type="button"
                          onClick={() => onDeleteTx(t)}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          title="מחיקת תנועה"
                          aria-label="מחיקת תנועה"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedWeek.transactions.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAllTx((v) => !v)}
                className="w-full min-h-[42px] mt-3 py-2 text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-xl transition-colors flex items-center justify-center gap-1 cursor-pointer c2s-btn-tap"
              >
                <span>
                  {showAllTx
                    ? 'הצג פחות'
                    : `הצג את כל ${selectedWeek.transactions.length} התנועות`}
                </span>
                {showAllTx ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
