'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Flame,
  TrendingUp,
  Building,
  Clock,
  ShoppingBag,
  Store,
  Scale,
  ArrowLeft,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Briefcase,
  Sparkles,
  Bell,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp, Transaction } from '@/context/TransactionContext';
import { useAuth } from '@/context/AuthContext';
import { usePaydayReminder, PaydaySetupModal } from '@/components/PaydayReminder';

interface StoredPortfolio {
  snapshots?: { date: string; valueUSD?: number; valueILS?: number }[];
  positions?: {
    shares?: number;
    currentPrice?: number;
    assetType?: 'stock' | 'cash';
    currency?: 'USD' | 'ILS';
  }[];
}

interface StoredMortgage {
  loanTitle?: string;
  lender?: string;
  totalRemainingBalance?: number;
  monthlyPayment?: number;
  yearsLeft?: number;
  paymentsLeft?: number;
  weightedInterestRate?: string;
  isDemo?: boolean;
}

interface StoredWishlist {
  items?: { id: string; name: string; price: number; addedAt: number }[];
  hourlyWage?: string | number;
}

const FIXED_CATEGORY_KEYWORDS = [
  'דיור',
  'שכר דירה',
  'שכירות',
  'משכנתא',
  'ארנונה',
  'חשמל',
  'מים',
  'גז',
  'ועד בית',
  'ביטוח',
  'תקשורת',
  'אינטרנט',
  'סלולר',
  'מנוי',
  'מנויים',
  'הלוואה',
  'הלוואות',
  'חינוך',
  'גנים',
  'בתי ספר',
];

function formatShekel(val: number): string {
  const abs = Math.abs(val);
  const rounded = Number.isInteger(abs) ? abs : Math.round(abs);
  return `${val < 0 ? '-' : ''}₪${rounded.toLocaleString('he-IL')}`;
}

function readUserJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/* ============================================================================
 * 1. DASHBOARD: Burn Rate & Monthly Forecast
 * ============================================================================ */
export function BurnRateWidget({ onNavigate }: { onNavigate?: (href: string, e?: React.MouseEvent) => void }) {
  const { totalExpenses, totalIncome, currentMonth } = useApp();

  const metrics = useMemo(() => {
    const now = new Date();
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const isCurrentMonth = now.getFullYear() === year && now.getMonth() === month;
    const isPastMonth =
      year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth());

    const daysElapsed = isPastMonth ? daysInMonth : isCurrentMonth ? Math.max(1, now.getDate()) : 1;
    const daysRemaining = isPastMonth ? 0 : Math.max(0, daysInMonth - daysElapsed);

    const dailyAvg = totalExpenses / daysElapsed;
    const projectedTotal = isPastMonth ? totalExpenses : dailyAvg * daysInMonth;
    const remainingBudget = totalIncome > 0 ? totalIncome - totalExpenses : 0;
    const safeDailyRemaining =
      totalIncome > 0 && daysRemaining > 0 ? Math.max(0, remainingBudget / daysRemaining) : 0;

    return {
      daysInMonth,
      daysElapsed,
      daysRemaining,
      dailyAvg,
      projectedTotal,
      safeDailyRemaining,
      isPastMonth,
      isOverIncome: totalIncome > 0 && projectedTotal > totalIncome,
    };
  }, [totalExpenses, totalIncome, currentMonth]);

  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-[var(--c2s-shadow-sm)] flex flex-col justify-between h-full gap-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-orange-50 text-orange-600 shrink-0">
            <Flame size={18} />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-800 tracking-tight">קצב הוצאה יומי ותחזית</h3>
            <p className="text-[11px] text-slate-400 font-medium">
              יום {metrics.daysElapsed} מתוך {metrics.daysInMonth} בחודש
            </p>
          </div>
        </div>
        <Link
          href="/analytics"
          prefetch={false}
          onClick={(e) => onNavigate?.('/analytics', e)}
          className="min-h-[34px] text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100/80 px-2.5 py-1 rounded-xl inline-flex items-center gap-1 transition-colors shrink-0"
        >
          <span>לניתוח</span>
          <ArrowLeft size={12} />
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
          <span className="text-[10px] font-bold text-slate-500 block mb-1">ממוצע ליום</span>
          <span className="text-base sm:text-lg font-black text-slate-900 tabular-nums" dir="ltr">
            {formatShekel(metrics.dailyAvg)}
          </span>
        </div>

        <div
          className={`p-3 rounded-xl border ${
            metrics.isOverIncome
              ? 'bg-rose-50/70 border-rose-200/80'
              : 'bg-blue-50/60 border-blue-200/70'
          }`}
        >
          <span className="text-[10px] font-bold text-slate-600 block mb-1">
            {metrics.isPastMonth ? 'סה״כ החודש' : 'צפי סוף חודש'}
          </span>
          <span
            className={`text-base sm:text-lg font-black tabular-nums ${
              metrics.isOverIncome ? 'text-rose-600' : 'text-blue-700'
            }`}
            dir="ltr"
          >
            {formatShekel(metrics.projectedTotal)}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/70">
          <span className="text-[10px] font-bold text-emerald-700 block mb-1">
            {metrics.daysRemaining > 0 ? 'תקציב יומי פנוי' : 'יתרת חודש'}
          </span>
          <span className="text-base sm:text-lg font-black text-emerald-700 tabular-nums" dir="ltr">
            {totalIncome > 0
              ? formatShekel(metrics.daysRemaining > 0 ? metrics.safeDailyRemaining : Math.max(0, totalIncome - totalExpenses))
              : '—'}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] bg-slate-50/80 px-3 py-2 rounded-xl border border-slate-100 text-slate-600 font-medium">
        <span>
          {metrics.daysRemaining > 0
            ? `נותרו ${metrics.daysRemaining} ימים עד סוף החודש`
            : 'החודש הסתיים'}
        </span>
        {totalIncome > 0 && (
          <span className={`font-bold ${metrics.isOverIncome ? 'text-rose-600' : 'text-emerald-600'}`}>
            {metrics.isOverIncome ? 'חריגה צפויה מההכנסה' : 'בקצב מאוזן'}
          </span>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. DASHBOARD: Net Worth Summary Widget
 * ============================================================================ */
export function NetWorthSummaryWidget({ onNavigate }: { onNavigate?: (href: string, e?: React.MouseEvent) => void }) {
  const { goals } = useApp();
  const { user } = useAuth();
  const activeUid = user?.uid;

  const [portfolioValueILS, setPortfolioValueILS] = useState(0);
  const [mortgageRemaining, setMortgageRemaining] = useState(0);

  useEffect(() => {
    const portKey = activeUid ? `c2s_user_${activeUid}_portfolio` : 'cal2save_guest_portfolio';
    const mortKey = activeUid ? `c2s_user_${activeUid}_mortgage` : 'c2s_guest_mortgage';

    const port = readUserJson<StoredPortfolio>(portKey, {});
    const snapshots = port.snapshots || [];
    let portTotal = 0;
    if (snapshots.length > 0) {
      const sorted = [...snapshots].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      );
      const latest = sorted[sorted.length - 1];
      portTotal = latest.valueILS || (latest.valueUSD ? Math.round(latest.valueUSD * 3.7) : 0);
    } else if (port.positions && port.positions.length > 0) {
      portTotal = port.positions.reduce((sum, p) => {
        const shares = p.shares || 1;
        const rawVal = p.assetType === 'cash' ? shares : shares * (p.currentPrice || 0);
        const inIls = p.currency === 'ILS' ? rawVal : rawVal * 3.7;
        return sum + inIls;
      }, 0);
    }
    setPortfolioValueILS(Math.round(portTotal));

    const mort = readUserJson<StoredMortgage | null>(mortKey, null);
    if (mort && !mort.isDemo && mort.totalRemainingBalance) {
      setMortgageRemaining(Math.round(mort.totalRemainingBalance));
    } else {
      setMortgageRemaining(0);
    }
  }, [activeUid]);

  const savingsTotal = useMemo(
    () => (goals || []).reduce((sum: number, g: { currentAmount?: number }) => sum + (g.currentAmount || 0), 0),
    [goals]
  );

  const totalAssets = portfolioValueILS + savingsTotal;
  const netWorth = totalAssets - mortgageRemaining;

  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-[var(--c2s-shadow-sm)] flex flex-col justify-between h-full gap-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 shrink-0">
            <TrendingUp size={18} />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-800 tracking-tight">תמונת שווי נקי ונכסים</h3>
            <p className="text-[11px] text-slate-400 font-medium">תיק השקעות + חסכונות בניכוי התחייבויות</p>
          </div>
        </div>
        <Link
          href="/net-worth"
          prefetch={false}
          onClick={(e) => onNavigate?.('/net-worth', e)}
          className="min-h-[34px] text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100/80 px-2.5 py-1 rounded-xl inline-flex items-center gap-1 transition-colors shrink-0"
        >
          <span>תיק שווי נקי</span>
          <ArrowLeft size={12} />
        </Link>
      </div>

      <div className="flex items-baseline justify-between bg-gradient-to-l from-emerald-50/70 to-slate-50 border border-emerald-200/60 rounded-2xl p-3.5">
        <span className="text-xs font-bold text-slate-600">שווי נקי משוער</span>
        <span
          className={`text-xl sm:text-2xl font-black tabular-nums ${
            netWorth >= 0 ? 'text-emerald-700' : 'text-rose-600'
          }`}
          dir="ltr"
        >
          {formatShekel(netWorth)}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
          <span className="text-[10px] font-bold text-slate-400 block">תיק מסחר / השקעות</span>
          <span className="text-sm font-black text-slate-800 tabular-nums" dir="ltr">
            {formatShekel(portfolioValueILS)}
          </span>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
          <span className="text-[10px] font-bold text-slate-400 block">יעדי חיסכון</span>
          <span className="text-sm font-black text-blue-700 tabular-nums" dir="ltr">
            {formatShekel(savingsTotal)}
          </span>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
          <span className="text-[10px] font-bold text-slate-400 block">יתרת הלוואות</span>
          <span className="text-sm font-black text-rose-600 tabular-nums" dir="ltr">
            {formatShekel(mortgageRemaining)}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. DASHBOARD: Loans & Mortgage Summary Widget
 * ============================================================================ */
export function LoansSummaryWidget({ onNavigate }: { onNavigate?: (href: string, e?: React.MouseEvent) => void }) {
  const { user } = useAuth();
  const activeUid = user?.uid;
  const [loan, setLoan] = useState<StoredMortgage | null>(null);

  useEffect(() => {
    const mortKey = activeUid ? `c2s_user_${activeUid}_mortgage` : 'c2s_guest_mortgage';
    const data = readUserJson<StoredMortgage | null>(mortKey, null);
    if (data && !data.isDemo && data.totalRemainingBalance) {
      setLoan(data);
    } else {
      setLoan(null);
    }
  }, [activeUid]);

  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-[var(--c2s-shadow-sm)] flex flex-col justify-between h-full gap-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 shrink-0">
            <Building size={18} />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-800 tracking-tight">מעקב הלוואות ומשכנתא</h3>
            <p className="text-[11px] text-slate-400 font-medium">
              {loan ? `${loan.loanTitle || 'משכנתא'} • ${loan.lender || 'בנק'}` : 'יתרות, החזרים וריבית ממוצעת'}
            </p>
          </div>
        </div>
        <Link
          href="/loans"
          prefetch={false}
          onClick={(e) => onNavigate?.('/loans', e)}
          className="min-h-[34px] text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100/80 px-2.5 py-1 rounded-xl inline-flex items-center gap-1 transition-colors shrink-0"
        >
          <span>לניהול הלוואות</span>
          <ArrowLeft size={12} />
        </Link>
      </div>

      {!loan ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-4 gap-2 text-slate-400 text-xs">
          <span>טרם הוזנו נתוני משכנתא או הלוואות בחשבון.</span>
          <Link
            href="/loans"
            prefetch={false}
            onClick={(e) => onNavigate?.('/loans', e)}
            className="text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-xl transition-colors"
          >
            + הזן דוח יתרות או הלוואה
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2.5">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
            <span className="text-[10px] font-bold text-slate-500 block mb-1">יתרה לסילוק</span>
            <span className="text-sm sm:text-base font-black text-slate-900 tabular-nums" dir="ltr">
              {formatShekel(loan.totalRemainingBalance || 0)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/70">
            <span className="text-[10px] font-bold text-indigo-700 block mb-1">החזר חודשי</span>
            <span className="text-sm sm:text-base font-black text-indigo-700 tabular-nums" dir="ltr">
              {formatShekel(loan.monthlyPayment || 0)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
            <span className="text-[10px] font-bold text-slate-500 block mb-1">ריבית משוקללת</span>
            <span className="text-sm sm:text-base font-black text-slate-800 tabular-nums" dir="ltr">
              {loan.weightedInterestRate || '—'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 4. DASHBOARD: Hourly Work Summary Widget
 * ============================================================================ */
export function HourlyWorkSummaryWidget({ onNavigate }: { onNavigate?: (href: string, e?: React.MouseEvent) => void }) {
  const { shifts, currentMonth } = useApp();

  const summary = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const monthShifts = (shifts || []).filter((s) => {
      const d = new Date(s.date);
      return d.getFullYear() === year && d.getMonth() === month;
    });
    const hours = monthShifts.reduce((sum, s) => sum + (s.hours || 0), 0);
    const earned = monthShifts.reduce((sum, s) => sum + (s.total || 0), 0);
    const totalAllHours = (shifts || []).reduce((sum, s) => sum + (s.hours || 0), 0);
    return {
      count: monthShifts.length,
      hours: Math.round(hours * 10) / 10,
      earned: Math.round(earned),
      totalAllShifts: (shifts || []).length,
      totalAllHours: Math.round(totalAllHours * 10) / 10,
    };
  }, [shifts, currentMonth]);

  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-[var(--c2s-shadow-sm)] flex flex-col justify-between h-full gap-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-blue-50 text-blue-600 shrink-0">
            <Clock size={18} />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-800 tracking-tight">שעות עבודה ושכר שעתי</h3>
            <p className="text-[11px] text-slate-400 font-medium">מעקב משמרות והכנסה צפויה החודש</p>
          </div>
        </div>
        <Link
          href="/hourly"
          prefetch={false}
          onClick={(e) => onNavigate?.('/hourly', e)}
          className="min-h-[34px] text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100/80 px-2.5 py-1 rounded-xl inline-flex items-center gap-1 transition-colors shrink-0"
        >
          <span>מחשבון שעות</span>
          <ArrowLeft size={12} />
        </Link>
      </div>

      {summary.count === 0 && summary.totalAllShifts === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-4 gap-2 text-slate-400 text-xs">
          <span>לא דווחו משמרות עבודה שעתית עדיין.</span>
          <Link
            href="/hourly"
            prefetch={false}
            onClick={(e) => onNavigate?.('/hourly', e)}
            className="text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl transition-colors"
          >
            + הזן משמרת משעה עד שעה
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2.5">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
            <span className="text-[10px] font-bold text-slate-500 block mb-1">משמרות החודש</span>
            <span className="text-base font-black text-slate-800 tabular-nums" dir="ltr">
              {summary.count}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200/70">
            <span className="text-[10px] font-bold text-blue-700 block mb-1">שעות החודש</span>
            <span className="text-base font-black text-blue-700 tabular-nums" dir="ltr">
              {summary.hours}h
            </span>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
            <span className="text-[10px] font-bold text-emerald-700 block mb-1">שכר משוער</span>
            <span className="text-base font-black text-emerald-700 tabular-nums" dir="ltr">
              {formatShekel(summary.earned)}
            </span>
          </div>
        </div>
      )}

      {summary.totalAllShifts > 0 && (
        <div className="flex items-center justify-between text-[11px] bg-slate-50/80 px-3 py-2 rounded-xl border border-slate-100 text-slate-500 font-medium">
          <span className="flex items-center gap-1.5">
            <Briefcase size={13} className="text-blue-500" />
            סה״כ מצטבר: {summary.totalAllShifts} משמרות
          </span>
          <span className="font-bold text-slate-700 tabular-nums" dir="ltr">
            {summary.totalAllHours}h
          </span>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 5. DASHBOARD: 72-Hour Wishlist Cooldown Widget
 * ============================================================================ */
export function WishlistCooldownWidget({ onNavigate }: { onNavigate?: (href: string, e?: React.MouseEvent) => void }) {
  const { user } = useAuth();
  const activeUid = user?.uid;
  const [items, setItems] = useState<{ id: string; name: string; price: number; addedAt: number }[]>([]);

  useEffect(() => {
    const wishKey = activeUid ? `c2s_user_${activeUid}_wishlist` : 'c2s_guest_wishlist';
    const data = readUserJson<StoredWishlist>(wishKey, {});
    setItems(data.items || []);
  }, [activeUid]);

  const stats = useMemo(() => {
    const now = Date.now();
    const hours72Ms = 72 * 60 * 60 * 1000;
    const cooling = items.filter((i) => now - i.addedAt < hours72Ms);
    const unlocked = items.filter((i) => now - i.addedAt >= hours72Ms);
    const totalHeld = items.reduce((sum, i) => sum + (i.price || 0), 0);
    return { cooling, unlocked, totalHeld };
  }, [items]);

  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-[var(--c2s-shadow-sm)] flex flex-col justify-between h-full gap-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-purple-50 text-purple-600 shrink-0">
            <ShoppingBag size={18} />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-800 tracking-tight">חוק 72 השעות ורשימת המתנה</h3>
            <p className="text-[11px] text-slate-400 font-medium">עצירת קניות אימפולסיביות לפני רכישה</p>
          </div>
        </div>
        <Link
          href="/wishlist"
          prefetch={false}
          onClick={(e) => onNavigate?.('/wishlist', e)}
          className="min-h-[34px] text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100/80 px-2.5 py-1 rounded-xl inline-flex items-center gap-1 transition-colors shrink-0"
        >
          <span>לרשימה</span>
          <ArrowLeft size={12} />
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-4 gap-2 text-slate-400 text-xs">
          <span>אין פריטים בהמתנה כרגע — מעולה!</span>
          <Link
            href="/wishlist"
            prefetch={false}
            onClick={(e) => onNavigate?.('/wishlist', e)}
            className="text-xs font-bold text-purple-600 bg-purple-50 hover:bg-purple-100 px-3 py-1.5 rounded-xl transition-colors"
          >
            + הוסף רצון לרשימת ההמתנה
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70">
              <span className="text-[10px] font-bold text-amber-800 block mb-1">בהמתנת 72ש׳</span>
              <span className="text-base font-black text-amber-800 tabular-nums" dir="ltr">
                {stats.cooling.length}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
              <span className="text-[10px] font-bold text-emerald-700 block mb-1">בשלים להחלטה</span>
              <span className="text-base font-black text-emerald-700 tabular-nums" dir="ltr">
                {stats.unlocked.length}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200/70">
              <span className="text-[10px] font-bold text-purple-700 block mb-1">סכום בהמתנה</span>
              <span className="text-base font-black text-purple-700 tabular-nums" dir="ltr">
                {formatShekel(stats.totalHeld)}
              </span>
            </div>
          </div>
          <div className="space-y-1.5">
            {items.slice(0, 2).map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-xl border border-slate-100"
              >
                <span className="font-bold text-slate-700 truncate">{item.name}</span>
                <span className="font-black text-slate-900 tabular-nums shrink-0" dir="ltr">
                  {formatShekel(item.price)}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ============================================================================
 * 6. ANALYTICS: Daily Burn Rate & Activity Metrics
 * ============================================================================ */
export function DailyBurnAnalyticWidget({
  monthlyExpenses,
  currentMonth,
}: {
  monthlyExpenses: Transaction[];
  currentMonth: Date;
}) {
  const stats = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const now = new Date();
    const isCurrentMonth = now.getFullYear() === year && now.getMonth() === month;
    const isPastMonth =
      year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth());
    const observedDays = isPastMonth ? daysInMonth : isCurrentMonth ? Math.max(1, now.getDate()) : 1;

    const byDay = new Map<string, number>();
    monthlyExpenses.forEach((tx) => {
      const key = tx.date.split('T')[0];
      byDay.set(key, (byDay.get(key) || 0) + tx.amount);
    });

    const total = monthlyExpenses.reduce((s, t) => s + t.amount, 0);
    const activeSpendDays = byDay.size;
    const zeroSpendDays = Math.max(0, observedDays - activeSpendDays);
    const avgPerTx = monthlyExpenses.length > 0 ? total / monthlyExpenses.length : 0;

    let peakDay: { date: string; amount: number } | null = null;
    byDay.forEach((amount, date) => {
      if (!peakDay || amount > peakDay.amount) {
        peakDay = { date, amount };
      }
    });

    return {
      dailyAvg: total / observedDays,
      avgPerTx,
      activeSpendDays,
      zeroSpendDays,
      observedDays,
      peakDay: peakDay as { date: string; amount: number } | null,
    };
  }, [monthlyExpenses, currentMonth]);

  return (
    <div className="bg-white border border-slate-200 p-4 md:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] space-y-4 h-full">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Flame className="text-orange-500" size={20} />
          <h3 className="font-bold text-slate-800 text-base">קצב הוצאה יומי ומדדי פעילות</h3>
        </div>
        <span className="text-xs font-bold text-slate-400">
          {stats.observedDays} ימים במעקב
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="p-3 bg-orange-50/60 border border-orange-200/70 rounded-2xl">
          <span className="text-[11px] font-bold text-orange-800 block mb-1">ממוצע הוצאה יומי</span>
          <span className="text-lg font-black text-slate-900 tabular-nums" dir="ltr">
            {formatShekel(stats.dailyAvg)}
          </span>
        </div>
        <div className="p-3 bg-slate-50 border border-slate-200/70 rounded-2xl">
          <span className="text-[11px] font-bold text-slate-500 block mb-1">ממוצע לעסקה</span>
          <span className="text-lg font-black text-slate-900 tabular-nums" dir="ltr">
            {formatShekel(stats.avgPerTx)}
          </span>
        </div>
        <div className="p-3 bg-emerald-50/60 border border-emerald-200/70 rounded-2xl">
          <span className="text-[11px] font-bold text-emerald-700 block mb-1">ימים ללא הוצאה</span>
          <span className="text-lg font-black text-emerald-700 tabular-nums">
            {stats.zeroSpendDays} ימים
          </span>
        </div>
        <div className="p-3 bg-rose-50/60 border border-rose-200/70 rounded-2xl">
          <span className="text-[11px] font-bold text-rose-700 block mb-1">יום השיא החודש</span>
          {stats.peakDay ? (
            <div>
              <span className="text-base font-black text-rose-600 tabular-nums block" dir="ltr">
                {formatShekel(stats.peakDay.amount)}
              </span>
              <span className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                <Calendar size={10} />
                {new Date(stats.peakDay.date).toLocaleDateString('he-IL')}
              </span>
            </div>
          ) : (
            <span className="text-sm font-bold text-slate-400">אין נתונים</span>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 7. ANALYTICS: Top Merchants Widget
 * ============================================================================ */
export function TopMerchantsAnalyticWidget({ monthlyExpenses }: { monthlyExpenses: Transaction[] }) {
  const topMerchants = useMemo(() => {
    const map = new Map<string, { name: string; amount: number; count: number; category: string }>();
    monthlyExpenses.forEach((tx) => {
      const label = (tx.merchant || tx.note || tx.category || 'אחר').trim();
      const existing = map.get(label);
      if (existing) {
        existing.amount += tx.amount;
        existing.count += 1;
      } else {
        map.set(label, { name: label, amount: tx.amount, count: 1, category: tx.category });
      }
    });
    const list = Array.from(map.values()).sort((a, b) => b.amount - a.amount).slice(0, 5);
    const maxAmount = list[0]?.amount || 1;
    return { list, maxAmount };
  }, [monthlyExpenses]);

  return (
    <div className="bg-white border border-slate-200 p-4 md:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] space-y-4 h-full">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Store className="text-indigo-600" size={20} />
          <h3 className="font-bold text-slate-800 text-base">בתי העסק המובילים החודש</h3>
        </div>
        <span className="text-xs font-bold text-slate-400">טופ 5</span>
      </div>

      {topMerchants.list.length === 0 ? (
        <div className="text-center py-8 text-slate-400 text-xs">
          אין הוצאות בחודש הנבחר להצגת דירוג בתי עסק.
        </div>
      ) : (
        <div className="space-y-3">
          {topMerchants.list.map((m, idx) => {
            const pct = Math.max(8, Math.round((m.amount / topMerchants.maxAmount) * 100));
            return (
              <div key={m.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-full bg-indigo-50 text-indigo-700 font-black text-[10px] flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="font-bold text-slate-800 truncate">{m.name}</span>
                    <span className="text-[10px] text-slate-400 shrink-0">({m.count}×)</span>
                  </div>
                  <span className="font-black text-slate-900 tabular-nums shrink-0" dir="ltr">
                    {formatShekel(m.amount)}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-l from-indigo-600 to-blue-500 rounded-full transition-all duration-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 8. ANALYTICS: Fixed vs Variable Expenses Breakdown
 * ============================================================================ */
export function FixedVsVariableAnalyticWidget({ monthlyExpenses }: { monthlyExpenses: Transaction[] }) {
  const ratio = useMemo(() => {
    let fixedTotal = 0;
    let variableTotal = 0;

    monthlyExpenses.forEach((tx) => {
      const cat = (tx.category || '').toLowerCase();
      const isFixedByCat = tx.isFixed || FIXED_CATEGORY_KEYWORDS.some((kw) => cat.includes(kw));
      if (isFixedByCat) {
        fixedTotal += tx.amount;
      } else {
        variableTotal += tx.amount;
      }
    });

    const total = fixedTotal + variableTotal;
    const fixedPct = total > 0 ? Math.round((fixedTotal / total) * 100) : 0;
    const variablePct = total > 0 ? 100 - fixedPct : 0;

    return { fixedTotal, variableTotal, total, fixedPct, variablePct };
  }, [monthlyExpenses]);

  return (
    <div className="bg-white border border-slate-200 p-4 md:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Scale className="text-indigo-600" size={20} />
          <h3 className="font-bold text-slate-800 text-base">הוצאות קבועות מול משתנות</h3>
        </div>
        <span className="text-xs font-bold text-slate-400 tabular-nums" dir="ltr">
          סה״כ: {formatShekel(ratio.total)}
        </span>
      </div>

      {/* Dual split bar */}
      <div className="w-full bg-slate-100 h-3.5 rounded-full overflow-hidden flex">
        <div
          className="bg-indigo-600 h-full transition-all duration-700"
          style={{ width: `${ratio.fixedPct}%` }}
          title={`קבועות: ${ratio.fixedPct}%`}
        />
        <div
          className="bg-emerald-500 h-full transition-all duration-700"
          style={{ width: `${ratio.variablePct}%` }}
          title={`משתנות: ${ratio.variablePct}%`}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-200/70 flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-indigo-800 block">הוצאות קבועות והתחייבויות</span>
            <span className="text-[11px] text-indigo-600 font-bold">{ratio.fixedPct}% מסך ההוצאות</span>
          </div>
          <span className="text-lg font-black text-slate-900 tabular-nums" dir="ltr">
            {formatShekel(ratio.fixedTotal)}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200/70 flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-emerald-800 block">הוצאות משתנות וגמישות</span>
            <span className="text-[11px] text-emerald-600 font-bold">{ratio.variablePct}% מסך ההוצאות</span>
          </div>
          <span className="text-lg font-black text-slate-900 tabular-nums" dir="ltr">
            {formatShekel(ratio.variableTotal)}
          </span>
        </div>
      </div>

      <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/70 flex items-center gap-2 text-xs text-slate-600">
        {ratio.fixedPct > 65 ? (
          <>
            <AlertCircle size={15} className="text-amber-500 shrink-0" />
            <span>שיעור ההוצאות הקבועות גבוה מ-65%. שקול בדיקת מנויים, ביטוחים והתחייבויות לצמצום קשיחות התקציב.</span>
          </>
        ) : (
          <>
            {ratio.total > 0 ? (
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            ) : (
              <Sparkles size={15} className="text-blue-500 shrink-0" />
            )}
            <span>
              {ratio.total > 0
                ? 'יחס בריא ומאוזן בין הוצאות קבועות להוצאות צריכה גמישות החודש.'
                : 'היחס יתעדכן אוטומטית עם הזנת הוצאות לחודש זה.'}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 9. DASHBOARD: Payday Countdown & Reminder Widget
 * ============================================================================ */
export function PaydayCountdownWidget() {
  const {
    config,
    status,
    isConfigured,
    isAutoDetected,
    saveConfig,
    isModalOpen,
    setIsModalOpen,
  } = usePaydayReminder();

  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[var(--c2s-shadow-sm)] space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              status.isToday
                ? 'bg-emerald-100 text-emerald-700'
                : status.isReminderActive
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-blue-50 text-blue-600'
            }`}
          >
            {status.isReminderActive ? <Bell size={17} /> : <Calendar size={17} />}
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-slate-800 text-base truncate">ספירה לאחור למשכורת</h3>
            {isConfigured && isAutoDetected && (
              <span className="text-[10px] font-bold text-blue-600">זוהה אוטומטית מהכנסות עבר</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="text-xs font-bold text-blue-600 hover:underline flex items-center gap-1 shrink-0"
        >
          <SlidersHorizontal size={13} />
          <span>{isConfigured ? 'ערוך' : 'הגדר'}</span>
        </button>
      </div>

      {isConfigured ? (
        <>
          <div
            className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
              status.isToday
                ? 'bg-emerald-50/80 border-emerald-200'
                : status.isReminderActive
                  ? 'bg-amber-50/80 border-amber-200'
                  : 'bg-slate-50 border-slate-200/70'
            }`}
          >
            <div>
              <span className="text-xs font-bold text-slate-500 block mb-1">
                {status.isToday ? 'יום המשכורת הגיע' : 'זמן שנותר'}
              </span>
              <div className="text-2xl font-black text-slate-900 tracking-tight">
                {status.countdownText}
              </div>
              <span className="text-[11px] font-bold text-slate-500 mt-1 block">
                תאריך יעד: {status.formattedDate}
              </span>
            </div>

            {config.expectedAmount ? (
              <div className="text-left shrink-0">
                <span className="text-[10px] font-bold text-slate-500 block mb-0.5">צפי נטו</span>
                <span dir="ltr" className="text-lg font-black text-emerald-700 tabular-nums">
                  ₪{config.expectedAmount.toLocaleString()}
                </span>
              </div>
            ) : (
              <div className="text-center px-3 py-2 rounded-xl bg-white border border-slate-200/80 shrink-0">
                <span dir="ltr" className="text-xl font-black text-blue-600 tabular-nums block leading-none">
                  {status.daysUntil}
                </span>
                <span className="text-[10px] font-bold text-slate-500">ימים</span>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>התקדמות במחזור החודשי</span>
              <span dir="ltr" className="tabular-nums">{status.cycleProgressPct}%</span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  status.isToday ? 'bg-emerald-500' : status.isReminderActive ? 'bg-amber-500' : 'bg-blue-600'
                }`}
                style={{ width: `${status.cycleProgressPct}%` }}
              />
            </div>
          </div>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="w-full p-4 rounded-2xl bg-slate-50 border border-dashed border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-all text-center space-y-1.5"
        >
          <p className="text-sm font-black text-slate-800">עוד לא הוגדר יום משכורת</p>
          <p className="text-xs text-slate-500">לחץ כדי לבחור באיזה יום בחודש נכנסת המשכורת שלך</p>
        </button>
      )}

      <PaydaySetupModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        initialConfig={config}
        onSave={saveConfig}
      />
    </div>
  );
}
