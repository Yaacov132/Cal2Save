'use client';

import React, { useEffect } from 'react';
import { Trash2, X } from 'lucide-react';
import { useApp } from '@/context/TransactionContext';

export default function GlobalConfirmDeleteModal() {
  const { deleteCandidate, confirmDeleteCandidate, cancelDeleteCandidate } = useApp();

  useEffect(() => {
    if (!deleteCandidate) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelDeleteCandidate();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteCandidate, cancelDeleteCandidate]);

  if (!deleteCandidate) return null;

  const isExpense = deleteCandidate.type !== 'income';
  const amountStr = typeof deleteCandidate.amount === 'number' 
    ? deleteCandidate.amount.toLocaleString() 
    : (parseFloat(deleteCandidate.amount) || 0).toLocaleString();

  const formattedDate = deleteCandidate.date 
    ? new Date(deleteCandidate.date).toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';

  return (
    <div 
      role="dialog"
      aria-modal="true"
      data-modal="true"
      className="c2s-modal-overlay fixed inset-0 z-[99999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={cancelDeleteCandidate}
      dir="rtl"
    >
      <div 
        className="c2s-modal-card bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 relative text-center animate-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={cancelDeleteCandidate}
          className="absolute top-4 left-4 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
          title="סגור"
          aria-label="סגור"
        >
          <X size={18} />
        </button>

        <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-rose-100 shadow-sm">
          <Trash2 size={26} />
        </div>

        <h3 className="text-lg font-black text-slate-900 mb-1">
          מחיקת {isExpense ? 'הוצאה' : 'הכנסה'}
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          האם אתה בטוח שברצונך למחוק תנועה זו לצמיתות?
        </p>

        {/* Transaction snippet box */}
        <div className="bg-slate-50 border border-slate-100 rounded-2xl p-3.5 mb-5 text-right">
          <div className="flex justify-between items-center mb-1">
            <span className="text-xs font-bold text-slate-600 truncate max-w-[170px]">
              {deleteCandidate.category || 'ללא קטגוריה'}
            </span>
            <span dir="ltr" className={`text-sm font-black tabular-nums ${isExpense ? 'text-rose-600' : 'text-emerald-600'}`}>
              {isExpense ? '-' : '+'}₪{amountStr}
            </span>
          </div>
          {(deleteCandidate.note || deleteCandidate.merchant) && (
            <p className="text-xs text-slate-700 font-medium truncate mb-1">
              {deleteCandidate.note || deleteCandidate.merchant}
            </p>
          )}
          {formattedDate && (
            <p className="text-[11px] text-slate-400 tabular-nums">
              תאריך: {formattedDate}
            </p>
          )}
        </div>

        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={confirmDeleteCandidate}
            className="flex-1 min-h-[44px] bg-rose-600 hover:bg-rose-700 text-white font-bold py-3 px-4 rounded-xl shadow-lg shadow-rose-600/25 transition-all text-sm active:scale-[0.98] c2s-btn-tap cursor-pointer"
          >
            כן, מחק
          </button>
          <button
            type="button"
            onClick={cancelDeleteCandidate}
            className="flex-1 min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3 px-4 rounded-xl transition-all text-sm active:scale-[0.98] c2s-btn-tap cursor-pointer"
          >
            ביטול
          </button>
        </div>
      </div>
    </div>
  );
}
