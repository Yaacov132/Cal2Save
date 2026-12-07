'use client';

import React, { useMemo, useState } from 'react';
import { PieChart, TrendingDown, TrendingUp, BarChart3 } from 'lucide-react';
import WeeklyComparisonView from '@/components/WeeklyComparisonView';
import type { Transaction } from '@/context/TransactionContext';
import type { AdvisorClientMonth } from '@/services/advisorClientsService';

/**
 * Analysis of a linked client's data for the advisor, in the style of the app's analytics page:
 * category pie, this month vs the previous month, and the weekly comparison.
 * Read-only: built only from what the client shares (advisor_links/{linkId}/months).
 */

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];

function prevMonthKey(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y || 2026, (m || 1) - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  return new Date(y, m - 1, 1).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
}

function coords(pct: number): [number, number] {
  return [Math.cos(2 * Math.PI * pct), Math.sin(2 * Math.PI * pct)];
}

const fmt = (n: number) => `₪${Math.round(n).toLocaleString()}`;

interface Props {
  month: string;
  view: AdvisorClientMonth | null;               // the month shown in the client file
  months: Record<string, AdvisorClientMonth>;    // every shared month
}

export default function AdvisorClientAnalysis({ month, view, months }: Props) {
  const [hovered, setHovered] = useState<string | null>(null);

  // ---- Pie: expense categories of the chosen month
  const cats = useMemo(() => (view?.categoryBreakdown || []).filter(c => c.amount > 0), [view]);
  const catTotal = cats.reduce((s, c) => s + c.amount, 0);
  const slices = useMemo(() => {
    let cumulative = 0;
    return cats.map((c, idx) => {
      const start = cumulative;
      const pct = catTotal > 0 ? c.amount / catTotal : 0;
      cumulative += pct;
      const color = COLORS[idx % COLORS.length];
      if (pct >= 0.9999) return { key: c.category, color, d: null as string | null };
      const [sx, sy] = coords(start);
      const [ex, ey] = coords(start + pct);
      return { key: c.category, color, d: `M ${sx} ${sy} A 1 1 0 ${pct > 0.5 ? 1 : 0} 1 ${ex} ${ey} L 0 0 Z` };
    });
  }, [cats, catTotal]);
  const hoveredCat = cats.find(c => c.category === hovered) || null;

  // ---- Month vs previous month
  const prevKey = prevMonthKey(month);
  const prev = months[prevKey] || null;
  const compare = useMemo(() => {
    const cur = new Map<string, number>((view?.categoryBreakdown || []).map(c => [c.category, c.amount]));
    const old = new Map<string, number>((prev?.categoryBreakdown || []).map(c => [c.category, c.amount]));
    const names = new Set<string>([...Array.from(cur.keys()), ...Array.from(old.keys())]);
    const rows = Array.from(names).map(name => {
      const c = cur.get(name) || 0;
      const p = old.get(name) || 0;
      return { name, current: c, prev: p, diff: c - p };
    });
    return {
      rises: rows.filter(r => r.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, 5),
      drops: rows.filter(r => r.diff < 0).sort((a, b) => a.diff - b.diff).slice(0, 5)
    };
  }, [view, prev]);
  const expDiff = (view?.totalExpenses || 0) - (prev?.totalExpenses || 0);
  const incDiff = (view?.totalIncome || 0) - (prev?.totalIncome || 0);
  const pctOf = (diff: number, base: number) => (base > 0 ? `${diff > 0 ? '+' : ''}${Math.round((diff / base) * 100)}%` : '');

  // ---- Weekly comparison: all shared transactions
  const allTransactions: Transaction[] = useMemo(() => {
    const out: Transaction[] = [];
    Object.values(months).forEach(m => {
      (m.transactions || []).forEach((t, idx) => {
        out.push({
          id: `${m.month}-${idx}`,
          amount: Number(t.amount) || 0,
          type: t.type === 'income' ? 'income' : 'expense',
          isFixed: Boolean(t.isFixed),
          category: t.category || 'שונות',
          date: t.date,
          paymentMethod: t.paymentMethod || '',
          merchant: t.description
        });
      });
    });
    return out;
  }, [months]);

  return (
    <div className="space-y-4">
      {/* Pie */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
          <PieChart size={16} className="text-blue-600" />
          <span>עוגת הוצאות לפי קטגוריה ({monthLabel(month)})</span>
        </h4>
        {cats.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-6">אין הוצאות בחודש הזה.</p>
        ) : (
          <div className="flex flex-col md:flex-row items-center gap-6">
            <div className="w-48 h-48 relative shrink-0">
              <svg viewBox="-1.15 -1.15 2.3 2.3" className="w-full h-full -rotate-90" style={{ overflow: 'visible' }}>
                {slices.map(s => s.d === null
                  ? <circle key={s.key} cx="0" cy="0" r="1" fill={s.color} />
                  : (
                    <path
                      key={s.key}
                      d={s.d}
                      fill={s.color}
                      opacity={hovered && hovered !== s.key ? 0.45 : 1}
                      onMouseEnter={() => setHovered(s.key)}
                      onMouseLeave={() => setHovered(null)}
                      style={{ cursor: 'pointer', transition: 'opacity 0.2s' }}
                    />
                  ))}
              </svg>
              <div className="absolute inset-0 m-auto w-28 h-28 bg-white rounded-full flex flex-col items-center justify-center shadow-sm pointer-events-none">
                <span className="text-[10px] font-bold text-slate-500 truncate max-w-[90px]">{hoveredCat ? hoveredCat.category : 'סה״כ הוצאות'}</span>
                <span className="text-base font-black text-slate-800 tabular-nums" dir="ltr">{fmt(hoveredCat ? hoveredCat.amount : catTotal)}</span>
              </div>
            </div>
            <div className="flex-1 w-full space-y-2">
              {cats.map((c, idx) => (
                <div key={c.category} onMouseEnter={() => setHovered(c.category)} onMouseLeave={() => setHovered(null)}>
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                      <span className="truncate">{c.category}</span>
                    </span>
                    <span className="tabular-nums text-slate-700 shrink-0" dir="ltr">
                      {fmt(c.amount)} <span className="text-slate-400 font-medium">({catTotal > 0 ? Math.round((c.amount / catTotal) * 100) : 0}%)</span>
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1">
                    <div className="h-full rounded-full" style={{ width: `${catTotal > 0 ? (c.amount / catTotal) * 100 : 0}%`, backgroundColor: COLORS[idx % COLORS.length] }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Month vs month */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
          <BarChart3 size={16} className="text-amber-600" />
          <span>{monthLabel(month)} מול {monthLabel(prevKey)}</span>
        </h4>
        {!prev ? (
          <p className="text-xs text-slate-400 text-center py-4">אין נתונים מהחודש הקודם להשוואה.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div className={`p-3 rounded-xl border ${expDiff > 0 ? 'bg-rose-50 border-rose-200' : 'bg-emerald-50 border-emerald-200'}`}>
                <span className="text-slate-500 font-bold block">הוצאות</span>
                <strong className="text-slate-900" dir="ltr">{fmt(view?.totalExpenses || 0)}</strong>
                <span className="text-slate-500"> לעומת </span><span dir="ltr">{fmt(prev.totalExpenses)}</span>
                <span className={`block font-black ${expDiff > 0 ? 'text-rose-600' : 'text-emerald-700'}`} dir="ltr">
                  {expDiff > 0 ? '+' : ''}{fmt(expDiff)} {pctOf(expDiff, prev.totalExpenses)}
                </span>
              </div>
              <div className={`p-3 rounded-xl border ${incDiff >= 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
                <span className="text-slate-500 font-bold block">הכנסות</span>
                <strong className="text-slate-900" dir="ltr">{fmt(view?.totalIncome || 0)}</strong>
                <span className="text-slate-500"> לעומת </span><span dir="ltr">{fmt(prev.totalIncome)}</span>
                <span className={`block font-black ${incDiff >= 0 ? 'text-emerald-700' : 'text-amber-700'}`} dir="ltr">
                  {incDiff > 0 ? '+' : ''}{fmt(incDiff)} {pctOf(incDiff, prev.totalIncome)}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <p className="text-[10.5px] font-bold text-slate-400 flex items-center gap-1"><TrendingUp size={12} className="text-rose-500" /> קטגוריות שעלו</p>
                {compare.rises.length === 0 && <p className="text-slate-400">אין</p>}
                {compare.rises.map(r => (
                  <div key={r.name} className="flex items-center justify-between gap-2 p-2 bg-rose-50/50 border border-rose-100 rounded-lg">
                    <span className="font-bold truncate">{r.name}</span>
                    <span className="tabular-nums text-rose-600 font-black shrink-0" dir="ltr">+{fmt(r.diff)}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-1.5">
                <p className="text-[10.5px] font-bold text-slate-400 flex items-center gap-1"><TrendingDown size={12} className="text-emerald-600" /> קטגוריות שירדו</p>
                {compare.drops.length === 0 && <p className="text-slate-400">אין</p>}
                {compare.drops.map(r => (
                  <div key={r.name} className="flex items-center justify-between gap-2 p-2 bg-emerald-50/50 border border-emerald-100 rounded-lg">
                    <span className="font-bold truncate">{r.name}</span>
                    <span className="tabular-nums text-emerald-700 font-black shrink-0" dir="ltr">-{fmt(Math.abs(r.diff))}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Weekly comparison (the same view as the app's analytics page, read-only) */}
      {allTransactions.length > 0 && (
        <WeeklyComparisonView allTransactions={allTransactions} />
      )}
    </div>
  );
}
