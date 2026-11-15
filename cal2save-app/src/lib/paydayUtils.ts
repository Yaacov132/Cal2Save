import type { Transaction } from '@/context/TransactionContext';

export interface PaydayConfig {
  dayOfMonth: number; // 1..31
  adjustForWeekend: boolean; // Move Fri/Sat to Thursday
  expectedAmount?: number;
  reminderDaysBefore: number; // 0, 1, 3
  isConfigured: boolean;
  updatedAt?: string;
}

export interface PaydayStatus {
  daysUntil: number;
  nextPayday: Date;
  prevPayday: Date;
  totalCycleDays: number;
  elapsedCycleDays: number;
  cycleProgressPct: number;
  countdownText: string;
  formattedDate: string;
  isToday: boolean;
  isReminderActive: boolean;
}

export const DEFAULT_PAYDAY_CONFIG: PaydayConfig = {
  dayOfMonth: 10,
  adjustForWeekend: true,
  reminderDaysBefore: 3,
  isConfigured: false,
};

export function getPaydayStorageKey(uid?: string | null): string {
  return uid ? `c2s_user_${uid}_payday_v1` : 'c2s_guest_payday_v1';
}

export function loadPaydayConfig(uid?: string | null): PaydayConfig {
  if (typeof window === 'undefined') return DEFAULT_PAYDAY_CONFIG;
  try {
    const raw = localStorage.getItem(getPaydayStorageKey(uid));
    if (!raw) return DEFAULT_PAYDAY_CONFIG;
    const parsed = JSON.parse(raw) as Partial<PaydayConfig>;
    return {
      dayOfMonth:
        typeof parsed.dayOfMonth === 'number' && parsed.dayOfMonth >= 1 && parsed.dayOfMonth <= 31
          ? Math.round(parsed.dayOfMonth)
          : 10,
      adjustForWeekend: parsed.adjustForWeekend ?? true,
      expectedAmount:
        typeof parsed.expectedAmount === 'number' && parsed.expectedAmount > 0
          ? parsed.expectedAmount
          : undefined,
      reminderDaysBefore:
        typeof parsed.reminderDaysBefore === 'number' && parsed.reminderDaysBefore >= 0
          ? parsed.reminderDaysBefore
          : 3,
      isConfigured: Boolean(parsed.isConfigured),
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return DEFAULT_PAYDAY_CONFIG;
  }
}

export function savePaydayConfig(config: PaydayConfig, uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PaydayConfig = {
      ...config,
      isConfigured: true,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(getPaydayStorageKey(uid), JSON.stringify(payload));
    window.dispatchEvent(new CustomEvent('c2s_payday_updated', { detail: payload }));
  } catch {
    // ignore storage errors
  }
}

export function detectSalaryFromTransactions(
  allTransactions: Transaction[]
): { dayOfMonth: number; amount: number } | null {
  if (!allTransactions || allTransactions.length === 0) return null;

  const salaryTxs = allTransactions
    .filter((tx) => {
      if (tx.type !== 'income') return false;
      const text = `${tx.category || ''} ${tx.note || ''} ${tx.merchant || ''}`.toLowerCase();
      return text.includes('משכורת') || text.includes('שכר');
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  if (salaryTxs.length === 0) return null;
  const latest = salaryTxs[0];
  const d = new Date(latest.date);
  if (isNaN(d.getTime())) return null;

  return {
    dayOfMonth: d.getDate(),
    amount: latest.amount,
  };
}

function resolvePaydayForMonth(
  year: number,
  month: number,
  dayOfMonth: number,
  adjustForWeekend: boolean
): Date {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const clampedDay = Math.min(Math.max(1, dayOfMonth), daysInMonth);
  const date = new Date(year, month, clampedDay);
  date.setHours(0, 0, 0, 0);

  if (adjustForWeekend) {
    const weekday = date.getDay(); // 5 = Fri, 6 = Sat
    if (weekday === 5) {
      date.setDate(date.getDate() - 1);
    } else if (weekday === 6) {
      date.setDate(date.getDate() - 2);
    }
  }

  return date;
}

export function getNextPaydayStatus(config: PaydayConfig, now: Date = new Date()): PaydayStatus {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  today.setHours(0, 0, 0, 0);

  const thisMonthPayday = resolvePaydayForMonth(
    today.getFullYear(),
    today.getMonth(),
    config.dayOfMonth,
    config.adjustForWeekend
  );

  let nextPayday: Date;
  let prevPayday: Date;

  if (thisMonthPayday.getTime() >= today.getTime()) {
    nextPayday = thisMonthPayday;
    prevPayday = resolvePaydayForMonth(
      today.getFullYear(),
      today.getMonth() - 1,
      config.dayOfMonth,
      config.adjustForWeekend
    );
  } else {
    nextPayday = resolvePaydayForMonth(
      today.getFullYear(),
      today.getMonth() + 1,
      config.dayOfMonth,
      config.adjustForWeekend
    );
    prevPayday = thisMonthPayday;
  }

  const msPerDay = 1000 * 60 * 60 * 24;
  const daysUntil = Math.round((nextPayday.getTime() - today.getTime()) / msPerDay);
  const totalCycleDays = Math.max(1, Math.round((nextPayday.getTime() - prevPayday.getTime()) / msPerDay));
  const elapsedCycleDays = Math.max(0, totalCycleDays - daysUntil);
  const cycleProgressPct = Math.min(100, Math.max(0, Math.round((elapsedCycleDays / totalCycleDays) * 100)));

  let countdownText: string;
  if (daysUntil === 0) {
    countdownText = 'היום המשכורת!';
  } else if (daysUntil === 1) {
    countdownText = 'מחר המשכורת!';
  } else {
    countdownText = `עוד ${daysUntil} ימים המשכורת`;
  }

  const formattedDate = nextPayday.toLocaleDateString('he-IL', {
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
  });

  return {
    daysUntil,
    nextPayday,
    prevPayday,
    totalCycleDays,
    elapsedCycleDays,
    cycleProgressPct,
    countdownText,
    formattedDate,
    isToday: daysUntil === 0,
    isReminderActive: daysUntil <= config.reminderDaysBefore,
  };
}
