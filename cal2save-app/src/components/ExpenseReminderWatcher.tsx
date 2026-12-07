'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  registerServiceWorker,
  checkAndTriggerPeriodicReminder,
  getReminderStatus,
  TWO_DAYS_MS,
  C2S_LAST_REMINDER_TIMESTAMP_KEY
} from '@/services/expenseReminderService';
import { Bell, CheckCircle2, X, Sparkles, Calendar, ArrowLeft } from 'lucide-react';
import Link from 'next/link';

export default function ExpenseReminderWatcher() {
  const [inAppBanner, setInAppBanner] = useState<{ show: boolean; daysAgo: number } | null>(null);

  const checkReminders = useCallback(async () => {
    try {
      // 1. Try sending system notification if due
      const result = await checkAndTriggerPeriodicReminder();

      // 2. If system notification wasn't sent (e.g. permission not granted or background disabled),
      // check if it's due and show an elegant in-app reminder banner
      if (!result.sent) {
        const status = getReminderStatus();
        if (status.enabled && status.isDue) {
          const now = Date.now();
          const lastTime = status.lastReminderTime || 0;
          const diffDays = lastTime > 0 ? Math.floor((now - lastTime) / (24 * 60 * 60 * 1000)) : 2;

          // Check if dismissed in this session
          const sessionDismissed = sessionStorage.getItem('c2s_dismissed_2day_reminder');
          if (!sessionDismissed) {
            setInAppBanner({ show: true, daysAgo: Math.max(2, diffDays) });
          }
        }
      }
    } catch (e) {
      console.warn('Error checking periodic expense reminder:', e);
    }
  }, []);

  useEffect(() => {
    // Register Service Worker
    registerServiceWorker();

    // Initial check on mount
    const timer = setTimeout(() => {
      checkReminders();
    }, 2500);

    // Periodic check every 30 minutes
    const interval = setInterval(() => {
      checkReminders();
    }, 30 * 60 * 1000);

    // Check on window focus / visibility change
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkReminders();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [checkReminders]);

  const dismissBanner = () => {
    setInAppBanner(null);
    sessionStorage.setItem('c2s_dismissed_2day_reminder', 'true');
    // Update timestamp so banner doesn't nag user repeatedly today
    localStorage.setItem(C2S_LAST_REMINDER_TIMESTAMP_KEY, Date.now().toString());
  };

  if (!inAppBanner || !inAppBanner.show) {
    return null;
  }

  return (
    <div 
      className="fixed c2s-above-nav md:bottom-6 left-1/2 -translate-x-1/2 z-[9990] w-[94%] max-w-lg animate-in fade-in slide-in-from-bottom-5 duration-300 pointer-events-auto"
      dir="rtl"
    >
      <div className="bg-gradient-to-r from-blue-900/95 via-indigo-900/95 to-slate-900/95 text-white p-4 rounded-2xl shadow-2xl border border-blue-500/40 backdrop-blur-md flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 bg-blue-500/20 text-blue-300 rounded-xl shrink-0">
            <Bell size={20} className="animate-bounce" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider bg-blue-500 text-white px-2 py-0.5 rounded-full">
                תזכורת דו-יומית
              </span>
              <span className="text-xs text-blue-200 font-medium">עברו יומיים מבדיקת ההוצאות</span>
            </div>
            <p className="text-xs font-bold text-white mt-1 leading-snug">
              זה הזמן לעבור על ההוצאות האחרונות ולסווג קטגוריות! 📊
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={dismissBanner}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
            title="סגור תזכורת"
          >
            <X size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
