'use client';

/**
 * Client side: goals/tasks the advisor set ("משימות ויעדים מהיועץ").
 * The client can only change a task's status and write a short progress note.
 */

import React, { useEffect, useState } from 'react';
import { ListChecks, Loader2, Check, CalendarDays, Target } from 'lucide-react';
import {
  AdvisorTask,
  AdvisorTaskStatus,
  ADVISOR_TASK_LIMITS,
  ADVISOR_TASK_STATUS_LABELS,
  subscribeAdvisorTasks,
  updateAdvisorTaskProgress,
  describeAdvisorWriteError
} from '@/services/advisorClientsService';

const STATUS_ORDER: AdvisorTaskStatus[] = ['open', 'in_progress', 'done'];

const STATUS_ACTIVE: Record<AdvisorTaskStatus, string> = {
  open: 'bg-slate-700 text-white border-slate-700',
  in_progress: 'bg-amber-500 text-white border-amber-500',
  done: 'bg-emerald-600 text-white border-emerald-600'
};

function formatDate(value?: string): string {
  if (!value) return '';
  const d = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('he-IL');
}

interface Props {
  linkId: string;
  /** clientSeenAdvisorAt as it was before this visit; tasks the advisor changed after it are marked "חדש" */
  seenBefore: string;
}

export default function ClientAdvisorTasksCard({ linkId, seenBefore }: Props) {
  const [tasks, setTasks] = useState<AdvisorTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savedId, setSavedId] = useState<string | null>(null);

  useEffect(() => {
    if (!linkId) return;
    setLoading(true);
    setLoadError(null);
    return subscribeAdvisorTasks(
      linkId,
      list => { setTasks(list); setLoading(false); setLoadError(null); },
      () => { setLoading(false); setLoadError('לא ניתן לטעון את המשימות מהיועץ כרגע. נסה לרענן את הדף.'); }
    );
  }, [linkId]);

  const save = async (task: AdvisorTask, status: AdvisorTaskStatus, note: string) => {
    if (savingId) return;
    setErrors(e => ({ ...e, [task.id]: '' }));
    setSavingId(task.id);
    try {
      await updateAdvisorTaskProgress(linkId, task.id, status, note);
      setNoteDrafts(d => { const n = { ...d }; delete n[task.id]; return n; });
      setSavedId(task.id);
      setTimeout(() => setSavedId(cur => (cur === task.id ? null : cur)), 2500);
    } catch (err) {
      console.warn('Update task progress failed:', err);
      setErrors(e => ({ ...e, [task.id]: `העדכון לא נשמר והיועץ לא יראה אותו. ${describeAdvisorWriteError(err)}` }));
    } finally {
      setSavingId(null);
    }
  };

  const isNew = (t: AdvisorTask) => Boolean(t.updatedAt) && (!seenBefore || String(t.updatedAt) > seenBefore);
  const newCount = tasks.filter(isNew).length;

  return (
    <div className={`rounded-2xl p-4 space-y-3 border ${newCount > 0 ? 'bg-amber-50/40 border-amber-300 ring-2 ring-amber-200/60' : 'bg-white border-slate-200'}`}>
      <h4 className="font-black text-xs text-slate-900 flex items-center gap-1.5">
        <ListChecks size={16} className="text-blue-600 shrink-0" />
        <span>משימות ויעדים מהיועץ</span>
        {newCount > 0 && (
          <span className="bg-rose-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
            {newCount === 1 ? 'משימה חדשה' : `${newCount} חדשות`}
          </span>
        )}
      </h4>

      {loading ? (
        <div className="py-3 flex items-center gap-2 text-slate-400 text-xs">
          <Loader2 size={15} className="animate-spin text-blue-600" />
          <span>טוען משימות...</span>
        </div>
      ) : loadError ? (
        <p className="text-[11px] text-rose-700 font-bold bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5" role="alert">{loadError}</p>
      ) : tasks.length === 0 ? (
        <p className="text-xs text-slate-500 leading-relaxed">
          עדיין אין משימות. כשהיועץ יגדיר לך יעד או משימה, הם יופיעו כאן ותוכל לעדכן את ההתקדמות.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {tasks.map(t => {
            const draft = noteDrafts[t.id];
            const noteValue = draft !== undefined ? draft : (t.progressNote || '');
            const noteDirty = draft !== undefined && draft.trim() !== (t.progressNote || '').trim();
            const busy = savingId === t.id;
            return (
              <li
                key={t.id}
                className={`rounded-xl p-3 space-y-2 border ${isNew(t) ? 'bg-white border-amber-300' : 'bg-slate-50/60 border-slate-200'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p dir="auto" className={`text-sm font-black break-words ${t.status === 'done' ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
                      {t.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] text-slate-500">
                      {typeof t.targetAmount === 'number' && (
                        <span className="flex items-center gap-1"><Target size={11} /> יעד: <span dir="ltr" className="tabular-nums font-bold text-slate-700">₪{t.targetAmount.toLocaleString('he-IL')}</span></span>
                      )}
                      {t.category && <span>קטגוריה: <strong className="text-slate-700">{t.category}</strong></span>}
                      {t.dueDate && (
                        <span className="flex items-center gap-1"><CalendarDays size={11} /> עד <span dir="ltr" className="tabular-nums">{formatDate(t.dueDate)}</span></span>
                      )}
                    </div>
                  </div>
                  {isNew(t) && (
                    <span className="shrink-0 bg-rose-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">חדש</span>
                  )}
                </div>

                {t.details && (
                  <p dir="auto" className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words">{t.details}</p>
                )}

                {/* Status (the only thing the client can change, plus the note below) */}
                <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="סטטוס המשימה">
                  {STATUS_ORDER.map(s => (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={t.status === s}
                      disabled={busy}
                      onClick={() => { if (t.status !== s) save(t, s, noteValue); }}
                      className={`c2s-btn-tap active:scale-[0.98] text-[11px] font-bold rounded-lg border px-2 py-2 min-h-[38px] cursor-pointer transition-all disabled:opacity-60 ${
                        t.status === s ? STATUS_ACTIVE[s] : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {ADVISOR_TASK_STATUS_LABELS[s]}
                    </button>
                  ))}
                </div>

                <div className="flex items-stretch gap-2">
                  <input
                    type="text"
                    dir="auto"
                    value={noteValue}
                    maxLength={ADVISOR_TASK_LIMITS.progressNote}
                    onChange={e => setNoteDrafts(d => ({ ...d, [t.id]: e.target.value }))}
                    placeholder="הערת התקדמות ליועץ (לא חובה)"
                    className="flex-1 min-w-0 bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 min-h-[38px]"
                  />
                  {noteDirty && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => save(t, t.status, noteValue)}
                      className="c2s-btn-tap active:scale-[0.98] shrink-0 px-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-[11px] font-bold rounded-lg min-h-[38px] cursor-pointer"
                    >
                      שמור
                    </button>
                  )}
                </div>

                {busy && (
                  <p className="text-[10.5px] text-slate-500 flex items-center gap-1"><Loader2 size={11} className="animate-spin" /> שומר...</p>
                )}
                {savedId === t.id && !busy && (
                  <p className="text-[10.5px] text-emerald-700 font-bold flex items-center gap-1"><Check size={12} /> נשמר, היועץ רואה את העדכון</p>
                )}
                {errors[t.id] && (
                  <p className="text-[11px] text-rose-700 font-bold bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5" role="alert">{errors[t.id]}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
