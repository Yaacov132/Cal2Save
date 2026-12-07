'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, Calendar, Check, Sparkles, X } from 'lucide-react';
import { useApp } from '@/context/TransactionContext';
import { useAuth } from '@/context/AuthContext';
import {
  DEFAULT_PAYDAY_CONFIG,
  PaydayConfig,
  PaydayStatus,
  detectSalaryFromTransactions,
  getNextPaydayStatus,
  loadPaydayConfig,
  savePaydayConfig,
} from '@/lib/paydayUtils';

export interface UsePaydayReminderResult {
  config: PaydayConfig;
  status: PaydayStatus;
  isConfigured: boolean;
  isAutoDetected: boolean;
  saveConfig: (next: Omit<PaydayConfig, 'isConfigured' | 'updatedAt'>) => void;
  isModalOpen: boolean;
  setIsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export function usePaydayReminder(): UsePaydayReminderResult {
  const { user } = useAuth();
  const { allTransactions } = useApp();
  const uid = user?.uid ?? null;

  const [storedConfig, setStoredConfig] = useState<PaydayConfig>(DEFAULT_PAYDAY_CONFIG);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const reload = useCallback(() => {
    setStoredConfig(loadPaydayConfig(uid));
  }, [uid]);

  useEffect(() => {
    reload();
    const onUpdated = () => reload();
    window.addEventListener('c2s_payday_updated', onUpdated);
    return () => window.removeEventListener('c2s_payday_updated', onUpdated);
  }, [reload]);

  const detected = useMemo(
    () => detectSalaryFromTransactions(allTransactions || []),
    [allTransactions]
  );

  const isAutoDetected = !storedConfig.isConfigured && detected !== null;
  const isConfigured = storedConfig.isConfigured || isAutoDetected;

  const effectiveConfig = useMemo<PaydayConfig>(() => {
    if (storedConfig.isConfigured) return storedConfig;
    if (detected) {
      return {
        ...DEFAULT_PAYDAY_CONFIG,
        dayOfMonth: detected.dayOfMonth,
        expectedAmount: detected.amount,
        isConfigured: false,
      };
    }
    return storedConfig;
  }, [storedConfig, detected]);

  const status = useMemo(() => getNextPaydayStatus(effectiveConfig), [effectiveConfig]);

  const saveConfig = useCallback(
    (next: Omit<PaydayConfig, 'isConfigured' | 'updatedAt'>) => {
      const payload: PaydayConfig = {
        ...next,
        isConfigured: true,
        updatedAt: new Date().toISOString(),
      };
      savePaydayConfig(payload, uid);
      setStoredConfig(payload);
    },
    [uid]
  );

  return {
    config: effectiveConfig,
    status,
    isConfigured,
    isAutoDetected,
    saveConfig,
    isModalOpen,
    setIsModalOpen,
  };
}

export function PaydaySetupModal({
  isOpen,
  onClose,
  initialConfig,
  onSave,
}: {
  isOpen: boolean;
  onClose: () => void;
  initialConfig: PaydayConfig;
  onSave: (next: Omit<PaydayConfig, 'isConfigured' | 'updatedAt'>) => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [dayOfMonth, setDayOfMonth] = useState<number>(initialConfig.dayOfMonth);
  const [adjustForWeekend, setAdjustForWeekend] = useState<boolean>(initialConfig.adjustForWeekend);
  const [expectedAmount, setExpectedAmount] = useState<string>(
    initialConfig.expectedAmount ? String(initialConfig.expectedAmount) : ''
  );
  const [reminderDaysBefore, setReminderDaysBefore] = useState<number>(
    initialConfig.reminderDaysBefore
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setDayOfMonth(initialConfig.dayOfMonth);
      setAdjustForWeekend(initialConfig.adjustForWeekend);
      setExpectedAmount(initialConfig.expectedAmount ? String(initialConfig.expectedAmount) : '');
      setReminderDaysBefore(initialConfig.reminderDaysBefore);
    }
  }, [isOpen, initialConfig]);

  const preview = useMemo(
    () =>
      getNextPaydayStatus({
        dayOfMonth,
        adjustForWeekend,
        reminderDaysBefore,
        isConfigured: true,
      }),
    [dayOfMonth, adjustForWeekend, reminderDaysBefore]
  );

  if (!isOpen || !mounted) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmt = parseFloat(expectedAmount);
    onSave({
      dayOfMonth: Math.min(31, Math.max(1, dayOfMonth || 10)),
      adjustForWeekend,
      expectedAmount: !isNaN(parsedAmt) && parsedAmt > 0 ? Math.round(parsedAmt) : undefined,
      reminderDaysBefore,
    });
    onClose();
  };

  const quickDays = [1, 5, 9, 10, 15];

  return createPortal(
    <div
      className="c2s-modal-overlay c2s-modal-sheet fixed inset-0 z-[9999] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/55 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      data-modal="true"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="c2s-modal-panel bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-md flex flex-col overflow-hidden animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200"
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 pb-1 flex justify-center sm:hidden">
          <div className="w-10 h-1 rounded-full bg-slate-300" />
        </div>

        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
              <Calendar size={18} />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">תזכורת יום משכורת</h3>
              <p className="text-xs text-slate-500 font-medium">
                הגדר מתי נכנסת המשכורת לספירה לאחור מדויקת
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 inline-flex items-center justify-center cursor-pointer"
            aria-label="סגור"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Quick day pills + exact day input */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-700 block">
              באיזה יום בחודש נכנסת המשכורת?
            </label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {quickDays.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDayOfMonth(d)}
                  className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer tabular-nums ${
                    dayOfMonth === d
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {d} לחודש
                </button>
              ))}
              <div className="flex items-center gap-1.5 mr-auto">
                <span className="text-[11px] font-bold text-slate-500">אחר:</span>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={dayOfMonth}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    if (!isNaN(val)) setDayOfMonth(Math.min(31, Math.max(1, val)));
                  }}
                  className="w-14 h-9 text-center text-xs font-black bg-slate-50 border border-slate-200 rounded-xl text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
            </div>
          </div>

          {/* Weekend adjustment */}
          <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/80 cursor-pointer">
            <div>
              <span className="text-xs font-bold text-slate-800 block">
                התאמה לסופ״ש (שישי / שבת)
              </span>
              <span className="text-[11px] text-slate-500">
                אם התאריך נופל על סוף שבוע — הקדם ליום חמישי
              </span>
            </div>
            <input
              type="checkbox"
              checked={adjustForWeekend}
              onChange={(e) => setAdjustForWeekend(e.target.checked)}
              className="w-4 h-4 accent-blue-600 rounded cursor-pointer shrink-0"
            />
          </label>

          {/* Optional expected amount */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">
              סכום משכורת צפוי נטו (אופציונלי)
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                ₪
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="לדוגמה: 12000"
                value={expectedAmount}
                onChange={(e) => setExpectedAmount(e.target.value)}
                dir="ltr"
                className="w-full h-10 bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3.5 text-sm font-bold text-slate-900 text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>
          </div>

          {/* Highlight reminder window */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Bell size={13} className="text-blue-600" />
              <span>הדגש תזכורת מיוחדת:</span>
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { val: 0, label: 'ביום עצמו' },
                { val: 1, label: 'יום לפני' },
                { val: 3, label: '3 ימים לפני' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setReminderDaysBefore(opt.val)}
                  className={`min-h-[34px] px-2 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    reminderDaysBefore === opt.val
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Live Preview */}
          <div className="p-3.5 rounded-2xl bg-gradient-to-l from-emerald-50 to-blue-50/70 border border-emerald-200/80 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles size={15} className="text-emerald-600 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-black text-slate-900 truncate">
                  {preview.countdownText}
                </p>
                <p className="text-[11px] text-slate-600 font-medium">
                  תאריך משכורת קרובה: {preview.formattedDate}
                </p>
              </div>
            </div>
            <span className="text-xs font-black text-emerald-700 bg-white px-2.5 py-1 rounded-xl border border-emerald-200/80 tabular-nums shrink-0">
              {preview.daysUntil === 0 ? 'היום!' : `${preview.daysUntil} ימים`}
            </span>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/80 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            ביטול
          </button>
          <button
            type="submit"
            className="min-h-[40px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-all active:scale-[0.98] cursor-pointer"
          >
            <Check size={14} className="stroke-[2.5]" />
            <span>שמור תזכורת</span>
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
