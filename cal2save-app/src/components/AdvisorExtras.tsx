'use client';

import React, { useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import type { AdvisorAction } from '@/lib/aiAdvisorService';
import type { WeeklySummary } from '@/lib/weeklySummary';

const shekels = (n: number) => `₪${n.toLocaleString('he-IL')}`;

export function WeeklySummaryCard({ summary }: { summary: WeeklySummary }) {
  const diff = summary.spent - summary.previousSpent;
  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-3 sm:px-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
      <p className="font-black text-slate-900">השבוע שלך</p>
      <p>
        הוצאת {shekels(summary.spent)} ב-7 הימים האחרונים
        {summary.previousSpent > 0 &&
          (diff === 0 ? ', כמו בשבוע הקודם' : `, ${shekels(Math.abs(diff))} ${diff > 0 ? 'יותר' : 'פחות'} מהשבוע הקודם`)}
        .
      </p>
      {summary.topCategory && (
        <p>
          הכי הרבה על {summary.topCategory.category}: {shekels(summary.topCategory.amount)}.
        </p>
      )}
    </div>
  );
}

export function AdvisorActionCard({
  action,
  onApprove,
  onDismiss,
}: {
  action: AdvisorAction;
  onApprove: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="mx-4 my-2 bg-blue-50 border border-blue-200 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs sm:text-sm font-bold text-slate-900">
        {action.type === 'set_budget'
          ? `להגדיר תקרה של ${shekels(action.limit)} ל${action.category}?`
          : `לפתוח יעד חיסכון "${action.title}" בסך ${shekels(action.target)}?`}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onApprove}
          className="c2s-btn-tap min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
        >
          <Check size={14} /> אשר
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="c2s-btn-tap min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
        >
          <X size={14} /> לא עכשיו
        </button>
      </div>
    </div>
  );
}

/** Notes the user asks the advisor to remember. Stored on this device, sent with each message. */
export function AdvisorMemoryPanel({
  notes,
  onChange,
}: {
  notes: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const note = draft.trim().slice(0, 120);
    if (!note || notes.length >= 10) return;
    onChange([...notes, note]);
    setDraft('');
  };

  return (
    <details className="bg-white border border-slate-200/90 rounded-2xl p-3 sm:px-4">
      <summary className="cursor-pointer text-xs sm:text-sm font-black text-slate-900 min-h-[32px] flex items-center">
        מה שאני זוכר עליך ({notes.length})
      </summary>
      <ul className="mt-2 space-y-1">
        {notes.map((note, i) => (
          <li key={`${i}-${note}`} className="flex items-center justify-between gap-2 text-xs text-slate-700">
            <span className="break-words min-w-0">{note}</span>
            <button
              type="button"
              aria-label="מחק"
              onClick={() => onChange(notes.filter((_, j) => j !== i))}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
            >
              <Trash2 size={14} />
            </button>
          </li>
        ))}
      </ul>
      {notes.length < 10 && (
        <form onSubmit={add} className="mt-2 flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={120}
            placeholder="למשל: חוסך לחתונה בקיץ"
            className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
          />
          <button
            type="submit"
            aria-label="הוסף"
            className="min-w-[44px] min-h-[40px] flex items-center justify-center rounded-xl bg-blue-600 text-white cursor-pointer"
          >
            <Plus size={16} />
          </button>
        </form>
      )}
      <p className="mt-2 text-[11px] text-slate-500">נשמר במכשיר הזה ונשלח ליועץ עם כל הודעה.</p>
    </details>
  );
}
