'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ChevronLeft, ThumbsUp, TrendingUp } from 'lucide-react';
import { buildDashboardInsights } from '@/lib/dashboardInsights';
import type { Transaction } from '@/context/TransactionContext';

export default function DashboardInsightsCard({
  transactions,
  budgets,
}: {
  transactions: Transaction[];
  budgets: { category: string; limit: number }[];
}) {
  const insights = useMemo(() => buildDashboardInsights(transactions, budgets), [transactions, budgets]);
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? insights : insights.slice(0, 4);

  return (
    <section className="bg-white border border-slate-200/90 rounded-3xl p-4 sm:p-5 shadow-[var(--c2s-shadow-sm)] space-y-3">
      <h2 className="text-sm sm:text-base font-black text-slate-900">תובנות חכמות</h2>

      {insights.length > 0 ? (
        <ul className="space-y-1">
          {visible.map((insight) => (
            <li key={insight.id}>
              <Link
                href={`/ai-advisor?q=${encodeURIComponent(insight.question)}`}
                className="c2s-btn-tap flex items-center gap-3 min-h-[48px] rounded-2xl px-2 py-1.5 hover:bg-slate-50"
              >
                {insight.tone === 'warning' ? (
                  <AlertTriangle size={17} className="shrink-0 text-amber-600" />
                ) : insight.tone === 'positive' ? (
                  <ThumbsUp size={17} className="shrink-0 text-emerald-600" />
                ) : (
                  <TrendingUp size={17} className="shrink-0 text-blue-600" />
                )}
                <span className="flex-1 min-w-0">
                  <span className="block text-xs sm:text-sm font-bold text-slate-800 break-words">{insight.text}</span>
                  <span className="block text-[11px] text-slate-500">{insight.basis}</span>
                </span>
                <ChevronLeft size={15} className="shrink-0 text-slate-400" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs sm:text-sm text-slate-500">
          עדיין אין מספיק נתונים לתובנות החודש. הוסף הוצאות או סרוק דוח.
        </p>
      )}

      {insights.length > 4 && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="c2s-btn-tap w-full min-h-[44px] rounded-2xl text-xs font-bold text-blue-700 hover:bg-blue-50"
        >
          {showAll ? 'הצג פחות' : `עוד ${insights.length - 4} תובנות`}
        </button>
      )}
    </section>
  );
}
