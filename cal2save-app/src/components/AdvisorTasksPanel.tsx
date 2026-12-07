'use client';

/**
 * Advisor side: goals/tasks for one linked client (inside the client dossier).
 * The advisor creates, edits and deletes tasks; the client's status and progress
 * note show up here live. The advisor cannot change the status (rules enforce it).
 */

import React, { useEffect, useState } from 'react';
import { ListChecks, Plus, Pencil, Trash2, Loader2, Check, X, CalendarDays, Target } from 'lucide-react';
import {
  AdvisorTask,
  AdvisorTaskInput,
  ADVISOR_TASK_LIMITS,
  ADVISOR_TASK_STATUS_LABELS,
  subscribeAdvisorTasks,
  createAdvisorTask,
  updateAdvisorTask,
  deleteAdvisorTask,
  describeAdvisorWriteError
} from '@/services/advisorClientsService';

const STATUS_STYLES: Record<AdvisorTask['status'], string> = {
  open: 'bg-slate-100 text-slate-700 border-slate-200',
  in_progress: 'bg-amber-50 text-amber-800 border-amber-200',
  done: 'bg-emerald-50 text-emerald-800 border-emerald-200'
};

const EMPTY_FORM = { title: '', details: '', targetAmount: '', category: '', dueDate: '' };
type TaskForm = typeof EMPTY_FORM;

function formToInput(f: TaskForm): AdvisorTaskInput {
  const amount = f.targetAmount.trim() === '' ? null : Number(f.targetAmount.replace(/,/g, ''));
  return {
    title: f.title,
    details: f.details,
    targetAmount: amount !== null && Number.isFinite(amount) ? amount : null,
    category: f.category,
    dueDate: f.dueDate
  };
}

function formatDate(value?: string): string {
  if (!value) return '';
  const d = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('he-IL');
}

interface Props {
  linkId: string;
  /** false for demo families that only live in local cache */
  isLinkedClient: boolean;
}

export default function AdvisorTasksPanel({ linkId, isLinkedClient }: Props) {
  const [tasks, setTasks] = useState<AdvisorTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TaskForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isLinkedClient || !linkId) { setLoading(false); return; }
    setLoading(true);
    setLoadError(null);
    return subscribeAdvisorTasks(
      linkId,
      list => { setTasks(list); setLoading(false); setLoadError(null); },
      () => { setLoading(false); setLoadError('לא ניתן לטעון את המשימות של הלקוח כרגע. נסה לרענן את הדף.'); }
    );
  }, [linkId, isLinkedClient]);

  const flash = (msg: string) => {
    setSavedMsg(msg);
    setTimeout(() => setSavedMsg(null), 2500);
  };

  const openNew = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (t: AdvisorTask) => {
    setEditingId(t.id);
    setForm({
      title: t.title,
      details: t.details || '',
      targetAmount: typeof t.targetAmount === 'number' ? String(t.targetAmount) : '',
      category: t.category || '',
      dueDate: t.dueDate || ''
    });
    setError(null);
    setFormOpen(true);
  };

  const handleSave = async () => {
    if (saving) return;
    setError(null);
    if (!form.title.trim()) { setError('יש למלא כותרת למשימה.'); return; }
    if (form.targetAmount.trim() && !Number.isFinite(Number(form.targetAmount.replace(/,/g, '')))) {
      setError('סכום היעד חייב להיות מספר.');
      return;
    }
    if (!editingId && tasks.length >= ADVISOR_TASK_LIMITS.maxTasks) {
      setError(`אפשר להגדיר עד ${ADVISOR_TASK_LIMITS.maxTasks} משימות ללקוח. מחק משימות ישנות כדי להוסיף חדשות.`);
      return;
    }
    setSaving(true);
    try {
      if (editingId) await updateAdvisorTask(linkId, editingId, formToInput(form));
      else await createAdvisorTask(linkId, formToInput(form));
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      flash(editingId ? 'המשימה עודכנה' : 'המשימה נשלחה ללקוח');
    } catch (err) {
      console.warn('Save advisor task failed:', err);
      setError(`המשימה לא נשמרה ולכן הלקוח לא יראה אותה. ${describeAdvisorWriteError(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (taskId: string) => {
    if (deletingId) return;
    setError(null);
    setDeletingId(taskId);
    try {
      await deleteAdvisorTask(linkId, taskId);
      setConfirmDeleteId(null);
      flash('המשימה נמחקה');
    } catch (err) {
      console.warn('Delete advisor task failed:', err);
      setError(`המחיקה נכשלה. ${describeAdvisorWriteError(err)}`);
    } finally {
      setDeletingId(null);
    }
  };

  const doneCount = tasks.filter(t => t.status === 'done').length;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-black text-slate-900 text-xs flex items-center gap-1.5">
          <ListChecks size={16} className="text-blue-600 shrink-0" />
          <span>משימות ויעדים ללקוח</span>
          {tasks.length > 0 && (
            <span className="text-[10px] font-bold text-slate-500 tabular-nums">
              (<span dir="ltr">{doneCount}/{tasks.length}</span> הושלמו)
            </span>
          )}
        </h4>
        <div className="flex items-center gap-2">
          {savedMsg && (
            <span className="text-[10px] text-emerald-700 font-bold flex items-center gap-1">
              <Check size={12} /> {savedMsg}
            </span>
          )}
          {isLinkedClient && !formOpen && (
            <button
              type="button"
              onClick={openNew}
              className="c2s-btn-tap active:scale-[0.98] flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] rounded-xl cursor-pointer min-h-[34px]"
            >
              <Plus size={13} />
              <span>משימה חדשה</span>
            </button>
          )}
        </div>
      </div>

      {!isLinkedClient ? (
        <p className="text-[11px] text-slate-500 leading-relaxed">
          משימות זמינות רק ללקוחות אמיתיים שהצטרפו עם קוד היועץ שלך (לא ללקוחות לדוגמה).
        </p>
      ) : (
        <>
          <p className="text-[10.5px] text-slate-500 leading-relaxed">
            הלקוח רואה את המשימות בעמוד &quot;השתייכות ליועץ&quot; ויכול לעדכן רק את הסטטוס והערת התקדמות. העדכונים שלו מופיעים כאן מיד.
          </p>

          {error && (
            <p className="text-[11px] text-rose-700 font-bold bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5" role="alert">
              {error}
            </p>
          )}

          {formOpen && (
            <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3 space-y-2">
              <input
                type="text"
                value={form.title}
                maxLength={ADVISOR_TASK_LIMITS.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                placeholder="כותרת המשימה (לדוגמה: לצמצם הוצאות מסעדות ל-800 ₪)"
                className="w-full bg-white border border-blue-200 rounded-xl px-2.5 py-2 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 min-h-[40px]"
              />
              <textarea
                rows={2}
                value={form.details}
                maxLength={ADVISOR_TASK_LIMITS.details}
                onChange={e => setForm(f => ({ ...f, details: e.target.value }))}
                placeholder="פירוט והנחיות (לא חובה)"
                className="w-full bg-white border border-blue-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="text-[10.5px] font-bold text-slate-600 space-y-1">
                  <span>סכום יעד ₪ (לא חובה)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    dir="ltr"
                    value={form.targetAmount}
                    onChange={e => setForm(f => ({ ...f, targetAmount: e.target.value }))}
                    className="w-full bg-white border border-blue-200 rounded-xl px-2.5 py-2 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 min-h-[38px] text-left tabular-nums"
                  />
                </label>
                <label className="text-[10.5px] font-bold text-slate-600 space-y-1">
                  <span>קטגוריה (לא חובה)</span>
                  <input
                    type="text"
                    value={form.category}
                    maxLength={ADVISOR_TASK_LIMITS.category}
                    onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                    placeholder="לדוגמה: מזון"
                    className="w-full bg-white border border-blue-200 rounded-xl px-2.5 py-2 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 min-h-[38px]"
                  />
                </label>
                <label className="text-[10.5px] font-bold text-slate-600 space-y-1">
                  <span>תאריך יעד (לא חובה)</span>
                  <input
                    type="date"
                    dir="ltr"
                    value={form.dueDate}
                    onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))}
                    className="w-full bg-white border border-blue-200 rounded-xl px-2.5 py-2 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 min-h-[38px]"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => { setFormOpen(false); setEditingId(null); setError(null); }}
                  className="c2s-btn-tap active:scale-[0.98] px-3.5 py-2 bg-white border border-slate-200 text-slate-700 text-xs font-bold rounded-xl min-h-[38px] cursor-pointer"
                >
                  ביטול
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="c2s-btn-tap active:scale-[0.98] px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 min-h-[38px] cursor-pointer"
                >
                  {saving && <Loader2 size={13} className="animate-spin" />}
                  <span>{saving ? 'שומר...' : editingId ? 'שמור שינויים' : 'שלח משימה ללקוח'}</span>
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-4 flex items-center justify-center gap-2 text-slate-400 text-xs">
              <Loader2 size={15} className="animate-spin text-blue-600" />
              <span>טוען משימות...</span>
            </div>
          ) : loadError ? (
            <p className="text-[11px] text-rose-700 font-bold bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5" role="alert">{loadError}</p>
          ) : tasks.length === 0 ? (
            !formOpen && (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                עדיין לא הוגדרו משימות. הוסף יעד או משימה, והלקוח יקבל סימון &quot;חדש&quot; באפליקציה.
              </p>
            )
          ) : (
            <ul className="space-y-2">
              {tasks.map(t => (
                <li key={t.id} className="border border-slate-200 rounded-xl p-3 space-y-1.5 bg-slate-50/50">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <p dir="auto" className={`text-xs font-black break-words ${t.status === 'done' ? 'text-slate-500 line-through' : 'text-slate-900'}`}>{t.title}</p>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-500">
                        {typeof t.targetAmount === 'number' && (
                          <span className="flex items-center gap-1"><Target size={11} /> יעד: <span dir="ltr" className="tabular-nums font-bold">₪{t.targetAmount.toLocaleString('he-IL')}</span></span>
                        )}
                        {t.category && <span>קטגוריה: <strong className="text-slate-700">{t.category}</strong></span>}
                        {t.dueDate && (
                          <span className="flex items-center gap-1"><CalendarDays size={11} /> עד <span dir="ltr" className="tabular-nums">{formatDate(t.dueDate)}</span></span>
                        )}
                      </div>
                    </div>
                    <span className={`shrink-0 text-[10px] font-black px-2 py-0.5 rounded-full border ${STATUS_STYLES[t.status]}`}>
                      {ADVISOR_TASK_STATUS_LABELS[t.status]}
                    </span>
                  </div>

                  {t.details && (
                    <p dir="auto" className="text-[11px] text-slate-600 leading-relaxed whitespace-pre-wrap break-words">{t.details}</p>
                  )}

                  {(t.progressNote || t.statusUpdatedAt) && (
                    <div className="text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700">
                      <span className="font-bold text-slate-500">עדכון מהלקוח{t.statusUpdatedAt ? ` (${formatDate(t.statusUpdatedAt)})` : ''}: </span>
                      <span dir="auto" className="break-words">{t.progressNote || 'עדכן סטטוס'}</span>
                    </div>
                  )}

                  {confirmDeleteId === t.id ? (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <span className="text-[11px] text-rose-700 font-bold ml-auto">למחוק את המשימה? גם הלקוח לא יראה אותה יותר.</span>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="c2s-btn-tap px-3 py-1.5 bg-white border border-slate-200 text-slate-700 text-[11px] font-bold rounded-lg min-h-[34px] cursor-pointer"
                      >
                        ביטול
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === t.id}
                        onClick={() => handleDelete(t.id)}
                        className="c2s-btn-tap px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold rounded-lg flex items-center gap-1 min-h-[34px] cursor-pointer disabled:opacity-60"
                      >
                        {deletingId === t.id ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                        <span>מחק</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-end gap-1 pt-0.5">
                      <button
                        type="button"
                        onClick={() => openEdit(t)}
                        className="c2s-btn-tap flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-blue-700 hover:bg-blue-50 rounded-lg min-h-[34px] cursor-pointer"
                      >
                        <Pencil size={12} /> <span>עריכה</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setConfirmDeleteId(t.id); setError(null); }}
                        className="c2s-btn-tap flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-50 rounded-lg min-h-[34px] cursor-pointer"
                        aria-label="מחק משימה"
                      >
                        <X size={12} /> <span>מחיקה</span>
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
