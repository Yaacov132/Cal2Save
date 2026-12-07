'use client';

import React, { useState, useEffect } from 'react';
import { useSaveConfirmation } from '@/hooks/useSaveConfirmation';
import { 
  Menu, 
  Target, 
  TrendingUp, 
  Info, 
  Plus, 
  Edit2, 
  X, 
  PlusCircle, 
  ChevronDown, 
  ChevronUp, 
  Calendar, 
  Trash2, 
  Coins, 
  Sparkles,
  Layers,
  ArrowLeftRight,
  Settings2,
  DollarSign,
  Check,
  Upload,
  Image as ImageIcon
} from 'lucide-react';
import { useApp } from '@/context/TransactionContext';
import { useSidebar } from '@/context/SidebarContext';
import Logo from '@/components/Logo';
import UnifiedHeader from '@/components/UnifiedHeader';
import SplashScreen from '@/components/SplashScreen';
import { 
  CurrencyCode, 
  SUPPORTED_CURRENCIES, 
  DEFAULT_RATES, 
  getCurrencySymbol, 
  convertToILS,
  fetchLiveExchangeRates 
} from '@/lib/currencies';

// Format YYYY-MM into Hebrew month and year e.g. "אוקטובר 2028"
function formatTargetDateDisplay(targetDate?: string, monthsLeft?: number): string {
  if (targetDate) {
    const parts = targetDate.split('-');
    if (parts.length >= 2) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10);
      if (!isNaN(year) && !isNaN(month)) {
        const d = new Date(year, month - 1, 1);
        return d.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
      }
    }
  }
  if (monthsLeft && monthsLeft > 0) {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth() + monthsLeft, 1);
    return d.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
  }
  return 'ללא תאריך יעד';
}

function calculateMonthsLeftFromDate(targetDate?: string, fallbackMonths?: number): number {
  if (targetDate) {
    const parts = targetDate.split('-');
    if (parts.length >= 2) {
      const targetYear = parseInt(parts[0], 10);
      const targetMonth = parseInt(parts[1], 10);
      if (!isNaN(targetYear) && !isNaN(targetMonth)) {
        const now = new Date();
        const curYear = now.getFullYear();
        const curMonth = now.getMonth() + 1;
        const diff = (targetYear - curYear) * 12 + (targetMonth - curMonth);
        return Math.max(1, diff);
      }
    }
  }
  return Math.max(1, fallbackMonths || 12);
}

function getInitialTargetDate(monthsAhead: number = 12): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() + monthsAhead, 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

const PRESET_GOAL_IMAGES = [
  {
    id: 'beach',
    label: 'חוף ודקלים',
    icon: '🌴',
    url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: 'plane',
    label: 'טיסה לחו״ל',
    icon: '✈️',
    url: 'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: 'car',
    label: 'מכונית',
    icon: '🚗',
    url: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: 'house',
    label: 'בית / דירה',
    icon: '🏡',
    url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: 'investments',
    label: 'תיק השקעות',
    icon: '📈',
    url: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: 'savings',
    label: 'קופת חיסכון',
    icon: '🐷',
    url: 'https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: 'wedding',
    label: 'חתונה ואירוע',
    icon: '💍',
    url: 'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: 'education',
    label: 'לימודים ותואר',
    icon: '🎓',
    url: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: 'renovation',
    label: 'שיפוץ הבית',
    icon: '🛋️',
    url: 'https://images.unsplash.com/photo-1581858726788-75bc0f6a952d?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: 'tech',
    label: 'מחשב וטכנולוגיה',
    icon: '💻',
    url: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=600&q=80'
  }
];

export default function SavingsPage() {
  const { goals, addGoal, updateGoal, deleteGoal, addGoalDeposit, deleteGoalDeposit } = useApp();
  // Success animation only after Firestore's server acknowledged the change (same as transactions)
  const { confirmSave, saveOverlay } = useSaveConfirmation();
  const { toggle } = useSidebar();
  
  // Modals state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<any>(null);
  const [isRatesModalOpen, setIsRatesModalOpen] = useState(false);
  
  // Form fields
  const [title, setTitle] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('ILS');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('');
  const [targetDate, setTargetDate] = useState('2028-10');
  const [monthsLeft, setMonthsLeft] = useState('12');
  const [image, setImage] = useState('');

  // Exchange Rates state
  const [exchangeRates, setExchangeRates] = useState<Record<string, number>>(DEFAULT_RATES);
  const [customUsdRate, setCustomUsdRate] = useState('3.70');
  const [customEurRate, setCustomEurRate] = useState('4.05');

  // Quick deposit state
  const [depositGoalId, setDepositGoalId] = useState<number | null>(null);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositNote, setDepositNote] = useState('');

  // Expanded goal for viewing all deposits drill-down
  const [expandedGoalId, setExpandedGoalId] = useState<number | null>(null);

  // Toggle display currency mode per goal: 'original' vs 'ils'
  const [goalCurrencyMode, setGoalCurrencyMode] = useState<Record<number, 'original' | 'ils'>>({});

  // Goal celebration splash animation state
  const [celebrationGoal, setCelebrationGoal] = useState<{
    title: string;
    amount: number;
    currency: string;
  } | null>(null);

  // Animation state so progress bars smoothly fill up when entering the page
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setAnimated(true);
    }, 150);
    return () => clearTimeout(timer);
  }, []);

  // Fetch or load saved exchange rates on mount
  useEffect(() => {
    // 1. Initial fast display from cache if present
    const savedRates = localStorage.getItem('cal2save_exchange_rates');
    if (savedRates) {
      try {
        const parsed = JSON.parse(savedRates);
        setExchangeRates(parsed);
        if (parsed.USD) setCustomUsdRate(Number(parsed.USD).toFixed(2));
        if (parsed.EUR) setCustomEurRate(Number(parsed.EUR).toFixed(2));
      } catch {}
    }

    // 2. Fetch fresh live exchange rates in the background
    fetchLiveExchangeRates().then(data => {
      if (data?.rates) {
        setExchangeRates(data.rates);
        if (data.rates.USD) setCustomUsdRate(Number(data.rates.USD).toFixed(2));
        if (data.rates.EUR) setCustomEurRate(Number(data.rates.EUR).toFixed(2));
      }
    });

    const handleRatesUpdated = (e: any) => {
      if (e?.detail?.rates) {
        setExchangeRates(e.detail.rates);
        if (e.detail.rates.USD) setCustomUsdRate(Number(e.detail.rates.USD).toFixed(2));
        if (e.detail.rates.EUR) setCustomEurRate(Number(e.detail.rates.EUR).toFixed(2));
      }
    };

    window.addEventListener('cal2save_rates_updated', handleRatesUpdated);
    return () => window.removeEventListener('cal2save_rates_updated', handleRatesUpdated);
  }, []);

  const handleSaveRates = () => {
    const usd = parseFloat(customUsdRate) || 3.70;
    const eur = parseFloat(customEurRate) || 4.05;
    const updated = { ILS: 1, USD: usd, EUR: eur };
    setExchangeRates(updated);
    localStorage.setItem('cal2save_exchange_rates', JSON.stringify(updated));
    setIsRatesModalOpen(false);
  };

  const handleToggleGoalCurrencyMode = (goalId: number, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setGoalCurrencyMode(prev => ({
      ...prev,
      [goalId]: prev[goalId] === 'ils' ? 'original' : 'ils'
    }));
  };

  const handleQuickDeposit = (goal: any) => {
    setDepositGoalId(goal.id);
    setDepositAmount('');
    setDepositNote('');
  };

  const handleSaveDeposit = (goal: any) => {
    const add = parseFloat(depositAmount);
    if (!add || add <= 0) { 
      setDepositGoalId(null); 
      return; 
    }
    
    const goalCurr = goal.currency || 'ILS';
    const noteText = depositNote.trim() || `הפקדה (${getCurrencySymbol(goalCurr)})`;

    const previousAmount = goal.currentAmount || 0;
    const newAmount = previousAmount + add;
    const target = goal.targetAmount || 0;

    if (addGoalDeposit) {
      addGoalDeposit(goal.id, {
        amount: add,
        date: new Date().toISOString(),
        note: noteText
      });
    } else {
      // Fallback
      const newDep = {
        id: `dep-${Date.now()}`,
        amount: add,
        date: new Date().toISOString(),
        note: noteText
      };
      const curDeposits = Array.isArray(goal.deposits) ? goal.deposits : [];
      updateGoal({
        ...goal,
        currentAmount: newAmount,
        deposits: [newDep, ...curDeposits]
      });
    }

    // Celebrate reaching the goal only after the deposit is really stored
    const reached = previousAmount < target && newAmount >= target;
    confirmSave({
      title: 'ההפקדה נשמרה!',
      summary: `${getCurrencySymbol(goalCurr)}${add.toLocaleString()} • ${goal.title || ''}`,
      onDone: () => {
        if (reached) setCelebrationGoal({ title: goal.title, amount: newAmount, currency: goalCurr });
      }
    });

    // Auto expand this goal to show the new deposit in history
    setExpandedGoalId(goal.id);
    setDepositGoalId(null);
    setDepositAmount('');
    setDepositNote('');
  };

  const handleOpenNew = () => {
    setEditingGoal(null);
    setTitle('');
    setCurrency('ILS');
    setTargetAmount('');
    setCurrentAmount('');
    const defaultDate = getInitialTargetDate(12);
    setTargetDate(defaultDate);
    setMonthsLeft('12');
    setImage(PRESET_GOAL_IMAGES[0].url); // default beach & palm tree
    setIsModalOpen(true);
  };

  const handleOpenEdit = (goal: any) => {
    setEditingGoal(goal);
    setTitle(goal.title);
    setCurrency(goal.currency || 'ILS');
    setTargetAmount(String(goal.targetAmount ?? ''));
    setCurrentAmount(String(goal.currentAmount ?? 0));
    const initialDate = goal.targetDate || (goal.monthsLeft ? getInitialTargetDate(goal.monthsLeft) : getInitialTargetDate(12));
    setTargetDate(initialDate);
    const m = goal.monthsLeft || calculateMonthsLeftFromDate(initialDate, 12);
    setMonthsLeft(m.toString());
    setImage(goal.image);
    setIsModalOpen(true);
  };

  const handleDeleteGoal = (goalId: number) => {
    if (confirm('האם אתה בטוח שברצונך למחוק יעד זה?')) {
      if (deleteGoal) {
        deleteGoal(goalId);
        confirmSave({ title: 'היעד נמחק' });
      }
      setIsModalOpen(false);
    }
  };

  const handleSave = () => {
    if (!title || !targetAmount) return;
    
    const calculatedMonths = calculateMonthsLeftFromDate(targetDate, parseInt(monthsLeft || '12', 10));
    const goalData = {
      title,
      currency,
      targetAmount: parseFloat(targetAmount),
      currentAmount: parseFloat(currentAmount || '0'),
      targetDate,
      monthsLeft: calculatedMonths,
      image
    };

    const prevCurrent = editingGoal ? (editingGoal.currentAmount || 0) : 0;
    const target = parseFloat(targetAmount);
    const newCurrent = parseFloat(currentAmount || '0');

    if (editingGoal) {
      // Only the edited fields + id: the context merges them into the CURRENT goal, so the
      // form's copy (taken when it opened, incl. display-only fields) never overwrites newer data
      updateGoal({ id: editingGoal.id, ...goalData });
    } else {
      addGoal(goalData);
    }

    const reached = prevCurrent < target && newCurrent >= target;
    confirmSave({
      title: editingGoal ? 'היעד עודכן!' : 'היעד נוסף!',
      summary: title,
      onDone: () => {
        if (reached) setCelebrationGoal({ title, amount: newCurrent, currency });
      }
    });
    
    setIsModalOpen(false);
  };

  // Calculations for Total Summary (Requirement 1 & Requirement 4)
  // All totals converted into ILS (₪) for accurate grand total aggregation
  const goalsWithMonthly = (goals || []).map((goal: any) => {
    const goalCurr: CurrencyCode = goal.currency || 'ILS';
    const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
    const months = calculateMonthsLeftFromDate(goal.targetDate, goal.monthsLeft);
    const targetDateDisplay = formatTargetDateDisplay(goal.targetDate, goal.monthsLeft);
    const monthlyRequiredOriginal = remaining > 0 ? remaining / months : 0;
    const monthlyRoundedOriginal = Math.max(0, Math.round(monthlyRequiredOriginal));
    
    // Converted to ILS
    const monthlyRequiredILS = Math.round(convertToILS(monthlyRoundedOriginal, goalCurr, exchangeRates));
    const targetILS = Math.round(convertToILS(goal.targetAmount || 0, goalCurr, exchangeRates));
    const currentILS = Math.round(convertToILS(goal.currentAmount || 0, goalCurr, exchangeRates));

    return {
      ...goal,
      currency: goalCurr,
      symbol: getCurrencySymbol(goalCurr),
      remaining,
      monthsLeft: months,
      targetDateDisplay,
      monthlyRequired: monthlyRoundedOriginal,
      monthlyRequiredILS,
      targetILS,
      currentILS
    };
  });

  const totalMonthlyRequiredInILS = goalsWithMonthly.reduce((sum: number, g: any) => sum + g.monthlyRequiredILS, 0);
  const totalTargetILS = goalsWithMonthly.reduce((sum: number, g: any) => sum + g.targetILS, 0);
  const totalCurrentILS = goalsWithMonthly.reduce((sum: number, g: any) => sum + g.currentILS, 0);
  const totalOverallPercentage = totalTargetILS > 0 ? Math.min(100, (totalCurrentILS / totalTargetILS) * 100) : 0;

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-6 pb-24 md:pb-8 animate-in fade-in slide-in-from-bottom-4 duration-500" dir="rtl">
      {/* Unified Header */}
      <UnifiedHeader
        title="יעדי חיסכון"
        subtitle="הגדרת מטרות, חישוב הפקדות חודשיות ומעקב צמיחה"
        icon={<Target className="text-blue-600 shrink-0" size={20} />}
        onAdd={handleOpenNew}
        addLabel="יעד חדש"
        addTitle="הוספת יעד חיסכון חדש"
      />

      {/* Crisp, Sharp Monthly Savings Deposit Summary */}
      <div className="bg-white border border-slate-200/90 rounded-3xl p-4 sm:p-5 md:p-6 shadow-[var(--c2s-shadow-sm)] flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-blue-50/90 text-blue-600 flex items-center justify-center shrink-0 border border-blue-100 shadow-2xs">
              <Coins size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-500">
                  סה״כ נדרש להפקיד החודש
                </span>
                <span className="text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200/70 px-2 py-0.5 rounded-full tabular-nums">
                  {goalsWithMonthly.length} יעדים
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight tabular-nums" dir="ltr">
                  ₪{totalMonthlyRequiredInILS.toLocaleString()}
                </span>
                <span className="text-xs font-bold text-slate-400">
                  /חודש
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100">
            {totalTargetILS > 0 && (
              <div className="flex items-center gap-3 bg-slate-50/90 border border-slate-200/70 rounded-2xl px-3.5 py-2">
                <div className="text-right">
                  <span className="text-[10px] font-bold text-slate-400 block">סה״כ נחסך ביעדים</span>
                  <div className="flex items-baseline gap-1 text-xs font-black text-slate-800 tabular-nums" dir="ltr">
                    <span>₪{totalCurrentILS.toLocaleString()}</span>
                    <span className="text-slate-400 font-semibold">/ ₪{totalTargetILS.toLocaleString()}</span>
                  </div>
                </div>
                <div className="h-7 w-px bg-slate-200/80" />
                <span className="text-xs font-black text-blue-600 bg-blue-50 border border-blue-200/60 px-2 py-1 rounded-lg tabular-nums" dir="ltr">
                  {totalOverallPercentage.toFixed(0)}%
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsRatesModalOpen(true)}
              className="c2s-btn-tap min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              title="הגדרת שערי חליפין לדולר ואירו"
            >
              <Settings2 size={14} className="text-blue-600 shrink-0" />
              <span>שערי מט״ח</span>
              <span className="text-[10px] font-semibold text-slate-400 tabular-nums hidden sm:inline" dir="ltr">
                ($={Number(exchangeRates.USD || 3.7).toFixed(2)} | €={Number(exchangeRates.EUR || 4.05).toFixed(2)})
              </span>
            </button>
          </div>
        </div>

        {/* Crisp Goal Chips */}
        {goalsWithMonthly.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
            {goalsWithMonthly.map((g: any) => {
              const isComplete = g.currentAmount >= g.targetAmount;
              const isForeign = g.currency !== 'ILS';
              const isExpanded = expandedGoalId === g.id;

              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setExpandedGoalId(isExpanded ? null : g.id)}
                  className={`c2s-btn-tap min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 border text-right cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    isExpanded 
                      ? 'bg-blue-50 text-blue-700 border-blue-300 shadow-xs' 
                      : 'bg-slate-50 hover:bg-slate-100/80 text-slate-700 border-slate-200/80'
                  }`}
                  title="לחץ לצפייה ביעד והפקדות"
                >
                  <span className="font-bold text-slate-800 truncate max-w-[130px]">{g.title}:</span>
                  <span 
                    onClick={(e) => {
                      if (isComplete) {
                        e.stopPropagation();
                        setCelebrationGoal({
                          title: g.title,
                          amount: g.currentAmount,
                          currency: g.currency || 'ILS'
                        });
                      }
                    }}
                    className={`font-black tabular-nums ${isComplete ? 'text-emerald-600 hover:scale-105 active:scale-95 transition-transform cursor-pointer' : 'text-blue-600'}`}
                    title={isComplete ? 'כל הכבוד! לחץ לצפייה בחגיגת היעד' : undefined}
                  >
                    {isComplete 
                      ? 'הושלם ✓ 🏆' 
                      : isForeign 
                        ? `${g.symbol}${g.monthlyRequired.toLocaleString()} (₪${g.monthlyRequiredILS.toLocaleString()})`
                        : `₪${g.monthlyRequired.toLocaleString()}`
                    }
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Empty State when no goals exist */}
      {goalsWithMonthly.length === 0 && (
        <div className="bg-white border border-dashed border-slate-300 rounded-3xl p-8 md:p-12 text-center flex flex-col items-center justify-center gap-4 shadow-[var(--c2s-shadow-sm)]">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shadow-xs">
            <Target size={30} />
          </div>
          <div className="max-w-md space-y-1.5">
            <h2 className="text-lg md:text-xl font-black text-slate-900">
              עדיין לא הגדרת יעדי חיסכון
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 font-medium leading-relaxed">
              הגדר מטרה חדשה (חופשה, רכב, דירה או תיק השקעות בשקלים, דולר או אירו), והמערכת תחשב עבורך את ההפקדה החודשית הנדרשת ותעקוב אחר ההתקדמות.
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenNew}
            className="c2s-btn-tap min-h-[44px] px-6 py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-black text-sm shadow-md shadow-blue-500/20 flex items-center gap-2 transition-all cursor-pointer"
          >
            <Plus size={18} />
            <span>הוסף יעד חיסכון ראשון</span>
          </button>
        </div>
      )}

      {/* Goals List */}
      <div className="space-y-6">
        {goalsWithMonthly.map((goal: any) => {
          const percentage = Math.min((goal.currentAmount / goal.targetAmount) * 100, 100);
          const isExpanded = expandedGoalId === goal.id;
          const goalCurr: CurrencyCode = goal.currency || 'ILS';
          const symbol = goal.symbol || getCurrencySymbol(goalCurr);
          const isForeign = goalCurr !== 'ILS';

          // Display mode: either original currency or converted to ILS
          const isDisplayingILS = isForeign && goalCurrencyMode[goal.id] === 'ils';

          // Monthly required amounts
          const monthlyOriginal = goal.monthlyRequired;
          const monthlyInILS = goal.monthlyRequiredILS;

          // Target & Current conversions for display
          const targetInILS = goal.targetILS;
          const currentInILS = goal.currentILS;
          
          // Get deposits or synthesize from currentAmount if none exist
          const depositsList = Array.isArray(goal.deposits) && goal.deposits.length > 0 
            ? goal.deposits 
            : (goal.currentAmount > 0 
                ? [{ id: `dep-init-${goal.id}`, amount: goal.currentAmount, date: new Date().toISOString(), note: 'יתרה קיימת' }] 
                : []);

          return (
            <div 
              key={goal.id} 
              className={`bg-white border rounded-3xl overflow-hidden shadow-[var(--c2s-shadow-sm)] flex flex-col transition-all duration-300 ${
                isExpanded ? 'border-blue-400 ring-2 ring-blue-100 shadow-md' : 'border-slate-200/90 hover:border-slate-300'
              }`}
            >
              <div className="flex flex-col md:flex-row relative">
                {/* Goal Cover Image */}
                <div 
                  className="md:w-1/3 h-48 md:h-auto bg-cover bg-center relative cursor-pointer group"
                  style={{ backgroundImage: `url(${goal.image})` }}
                  onClick={() => setExpandedGoalId(isExpanded ? null : goal.id)}
                >
                  {/* Action Buttons (Edit & Delete) situated neatly on the photo */}
                  <div className="absolute top-3 left-3 flex items-center gap-2 z-10">
                    <button 
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEdit(goal);
                      }}
                      className="c2s-btn-tap min-h-[38px] bg-white/95 hover:bg-white text-slate-800 backdrop-blur-md px-3.5 py-1.5 rounded-full shadow-md transition-all flex items-center gap-1.5 text-xs font-bold border border-slate-200/70 hover:scale-105 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      title="עריכת יעד"
                    >
                      <Edit2 size={13} className="text-blue-600 shrink-0" />
                      <span>עריכה</span>
                    </button>

                    <button 
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteGoal(goal.id);
                      }}
                      className="c2s-btn-tap min-h-[38px] bg-white/95 hover:bg-rose-50 text-rose-600 backdrop-blur-md px-3.5 py-1.5 rounded-full shadow-md transition-all flex items-center gap-1.5 text-xs font-bold border border-rose-200/70 hover:scale-105 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      title="מחיקת יעד"
                    >
                      <Trash2 size={13} className="text-rose-600 shrink-0" />
                      <span>מחיקה</span>
                    </button>
                  </div>

                  {/* ONLY the goal title on the photo */}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/30 to-transparent flex flex-col justify-end p-5 md:p-6 text-white">
                    <h2 className="text-white font-black text-xl md:text-2xl drop-shadow-md leading-tight">
                      {goal.title}
                    </h2>
                  </div>
                </div>
                
                {/* Goal Details & Progress */}
                <div className="p-5 md:p-6 md:w-2/3 flex flex-col justify-center space-y-4">
                  {/* Goal Meta Row: Target Date & Currency Badge */}
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                      <Calendar size={14} className="text-blue-600 shrink-0" />
                      <span>תאריך ליעד: <strong className="text-slate-800 font-bold">{goal.targetDateDisplay}</strong></span>
                      <span className="text-slate-400 text-[11px] tabular-nums">({goal.monthsLeft} חודשים)</span>
                    </div>
                    {isForeign && (
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                        goalCurr === 'USD' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' :
                        'bg-indigo-100 text-indigo-800 border border-indigo-200'
                      }`}>
                        {goalCurr === 'USD' ? '$ דולר' : '€ יורו'}
                      </span>
                    )}
                  </div>

                  <div 
                    className="cursor-pointer" 
                    onClick={() => setExpandedGoalId(isExpanded ? null : goal.id)}
                  >
                    <div className="flex justify-between items-end mb-2">
                      <div>
                        <span className="text-xs text-slate-400 block font-semibold">נחסך עד כה:</span>
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-3xl font-black text-slate-900 tabular-nums" dir="ltr">
                            {symbol}{goal.currentAmount.toLocaleString()}
                          </span>
                          {isForeign && (
                            <span className="text-xs font-bold text-slate-400 tabular-nums" dir="ltr">
                              (≈ ₪{currentInILS.toLocaleString()})
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-left">
                        <span className="text-xs text-slate-400 block font-semibold">סכום היעד:</span>
                        <div className="text-left">
                          <span className="text-sm font-black text-slate-700 tabular-nums" dir="ltr">
                            {symbol}{goal.targetAmount.toLocaleString()}
                          </span>
                          {isForeign && (
                            <span className="text-[11px] font-medium text-slate-400 block tabular-nums" dir="ltr">
                              ≈ ₪{targetInILS.toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    
                    {/* Beautifully Rounded Animated Progress Bar */}
                    <div className="h-3.5 w-full bg-slate-100 rounded-full p-0.5 overflow-hidden relative border border-slate-200">
                      <div 
                        className={`h-full rounded-full transition-all duration-1000 ease-out ${
                          percentage >= 100 
                            ? 'bg-gradient-to-l from-emerald-500 to-teal-400 shadow-[0_0_12px_rgba(16,185,129,0.35)]' 
                            : 'bg-gradient-to-l from-blue-600 to-indigo-500 shadow-[0_0_12px_rgba(37,99,235,0.3)]'
                        }`}
                        style={{ width: animated ? `${percentage}%` : '0%' }}
                      />
                    </div>
                    <div className="flex justify-between items-center mt-2 gap-2">
                      <span className="text-xs font-semibold text-slate-500 tabular-nums">
                        נותרו לחסוך: <span dir="ltr" className="font-bold text-slate-700">{symbol}{goal.remaining.toLocaleString()}</span>
                        {isForeign && <span dir="ltr" className="text-slate-400">{` (≈ ₪${Math.round(convertToILS(goal.remaining, goalCurr, exchangeRates)).toLocaleString()})`}</span>}
                      </span>
                      {percentage >= 100 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCelebrationGoal({
                              title: goal.title,
                              amount: goal.currentAmount,
                              currency: goalCurr
                            });
                          }}
                          className="c2s-btn-tap flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-black shadow-2xs hover:scale-105 active:scale-95 transition-all cursor-pointer"
                          title="כל הכבוד! לחץ לצפייה בחגיגת היעד"
                        >
                          <span>🏆</span>
                          <span>היעד הושלם! (100%)</span>
                        </button>
                      ) : (
                        <p className="text-left text-xs font-black text-blue-600 tabular-nums">
                          {percentage.toFixed(1)}% הושלמו!
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Actions Grid: side-by-side on all screens */}
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                    {/* Interactive Monthly Required Deposit with Currency Toggle */}
                    <div 
                      onClick={(e) => isForeign && handleToggleGoalCurrencyMode(goal.id, e)}
                      className={`p-3 sm:p-3.5 rounded-2xl text-center flex flex-col justify-center transition-all ${
                        isForeign 
                          ? 'cursor-pointer bg-blue-50/80 hover:bg-blue-100/80 border border-blue-200 group/rate relative c2s-btn-tap' 
                          : 'bg-blue-50/70 border border-blue-100'
                      }`}
                      title={isForeign ? 'לחץ כדי להחליף תצוגה בין מטבע זר לשקל' : undefined}
                    >
                      <div className="flex items-center justify-center gap-1.5 mb-0.5 flex-wrap">
                        <p className="text-xs sm:text-sm font-bold text-blue-600">הפקדה חודשית</p>
                        {isForeign && (
                          <span className="inline-flex items-center gap-1 text-[10px] bg-blue-200/80 text-blue-800 px-1.5 py-0.5 rounded-full font-bold group-hover/rate:bg-blue-600 group-hover/rate:text-white transition-colors">
                            <ArrowLeftRight size={10} />
                            {isDisplayingILS ? `החלף ל-${symbol}` : 'החלף ל-₪'}
                          </span>
                        )}
                      </div>

                      {/* Amount: Toggles between foreign currency and Shekels on click! */}
                      {isDisplayingILS ? (
                        <div>
                          <p className="text-lg sm:text-xl font-black text-slate-900 tabular-nums" dir="ltr">
                            ₪{monthlyInILS.toLocaleString()}
                          </p>
                          <span className="text-[10px] sm:text-[11px] font-bold text-blue-700 block mt-0.5 tabular-nums">
                            ≈ {symbol}{monthlyOriginal.toLocaleString()} {goalCurr} (לחץ להחלפה)
                          </span>
                        </div>
                      ) : (
                        <div>
                          <p className="text-lg sm:text-xl font-black text-slate-900 tabular-nums" dir="ltr">
                            {symbol}{monthlyOriginal.toLocaleString()}
                          </p>
                          {isForeign && (
                            <span className="text-[10px] sm:text-[11px] font-bold text-blue-700 block mt-0.5 tabular-nums">
                              ≈ ₪{monthlyInILS.toLocaleString()} ש״ח (לחץ להחלפה)
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Quick Deposit Form */}
                    <div className="bg-slate-50 border border-slate-200/70 p-3 sm:p-3.5 rounded-2xl flex flex-col justify-center items-center">
                      {depositGoalId === goal.id ? (
                        <div className="w-full flex flex-col gap-2">
                          <div className="relative">
                            <input
                              type="number"
                              value={depositAmount}
                              onChange={e => setDepositAmount(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveDeposit(goal);
                                if (e.key === 'Escape') setDepositGoalId(null);
                              }}
                              placeholder={`סכום להפקדה (${symbol})...`}
                              className="w-full text-center p-2 rounded-xl border border-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm font-bold bg-white tabular-nums"
                              autoFocus
                            />
                            {/* Live preview in Shekels if typing foreign currency */}
                            {isForeign && parseFloat(depositAmount) > 0 && (
                              <p className="text-[10px] font-bold text-emerald-600 text-center mt-1 tabular-nums">
                                שווה ערך לכ-₪{Math.round(convertToILS(parseFloat(depositAmount), goalCurr, exchangeRates)).toLocaleString()} ש״ח
                              </p>
                            )}
                          </div>

                          <div className="flex gap-1.5 sm:gap-2 pt-0.5">
                            <button 
                              type="button"
                              onClick={() => setDepositGoalId(null)} 
                              className="c2s-btn-tap flex-1 min-h-[38px] py-2 text-xs sm:text-sm font-bold text-slate-700 bg-slate-200/90 hover:bg-slate-300 rounded-xl transition-colors active:scale-95 shadow-2xs cursor-pointer"
                            >
                              ביטול
                            </button>
                            <button 
                              type="button"
                              onClick={() => handleSaveDeposit(goal)} 
                              className="c2s-btn-tap flex-1 min-h-[38px] py-2 text-xs sm:text-sm font-black text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors active:scale-95 shadow-md shadow-blue-500/20 cursor-pointer"
                            >
                              הפקד
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button 
                          type="button"
                          onClick={() => handleQuickDeposit(goal)}
                          className="c2s-btn-tap w-full min-h-[52px] h-full flex flex-col items-center justify-center text-blue-600 hover:text-blue-700 hover:bg-blue-50/50 rounded-xl transition-all gap-1.5 py-1.5 cursor-pointer"
                        >
                          <PlusCircle size={22} />
                          <span className="text-xs sm:text-sm font-bold">הפקד סכום</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* REQUIREMENT 2: Clickable toggle for viewing all deposits */}
                  <div>
                    <button 
                      type="button"
                      onClick={() => setExpandedGoalId(isExpanded ? null : goal.id)}
                      className={`c2s-btn-tap w-full min-h-[42px] flex items-center justify-between py-2.5 px-3.5 rounded-xl transition-all border text-xs font-bold cursor-pointer ${
                        isExpanded 
                          ? 'bg-blue-50 text-blue-700 border-blue-200 shadow-inner' 
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/70'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <Calendar size={14} className="text-blue-600 shrink-0" />
                        <span>היסטוריית כל ההפקדות (<span className="tabular-nums">{depositsList.length}</span>)</span>
                      </span>
                      <span className="flex items-center gap-1 text-blue-600 font-extrabold">
                        {isExpanded ? 'הסתר' : 'צפה'}
                        {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </span>
                    </button>

                    {/* Drill-down Deposits List - small list matching the button */}
                    {isExpanded && (
                      <div className="mt-2.5 pr-3 border-r-2 border-blue-200 space-y-1.5 animate-in fade-in slide-in-from-top-2 duration-200 max-h-56 overflow-y-auto pl-1">
                        {depositsList.length === 0 ? (
                          <div className="text-center py-3 bg-slate-50 rounded-xl text-slate-400 text-xs border border-slate-100 font-medium">
                            אין עדיין הפקדות מתועדות ליעד זה.
                          </div>
                        ) : (
                          depositsList.map((dep: any, idx: number) => {
                            const dateFormatted = dep.date ? new Date(dep.date).toLocaleDateString('he-IL', {
                              day: 'numeric',
                              month: 'numeric',
                              year: '2-digit'
                            }) : 'ללא תאריך';

                            const depILS = isForeign ? Math.round(convertToILS(dep.amount || 0, goalCurr, exchangeRates)) : null;

                            return (
                              <div 
                                key={dep.id || idx} 
                                className="flex justify-between items-center text-xs p-2.5 bg-slate-50 hover:bg-slate-100/80 rounded-xl border border-slate-200/60 transition-colors gap-2"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-slate-500 font-semibold shrink-0 text-[11px] tabular-nums" dir="ltr">{dateFormatted}</span>
                                  {dep.note && (
                                    <span className="text-slate-700 font-medium truncate text-xs">{dep.note}</span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <div className="text-left">
                                    <span className="font-black text-emerald-600 block tabular-nums" dir="ltr">
                                      +{symbol}{(dep.amount || 0).toLocaleString()}
                                    </span>
                                    {depILS !== null && (
                                      <span className="text-[10px] text-slate-400 block tabular-nums" dir="ltr">
                                        ≈ ₪{depILS.toLocaleString()}
                                      </span>
                                    )}
                                  </div>
                                  {deleteGoalDeposit && dep.id && (
                                    <button 
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (confirm(`האם למחוק הפקדה זו על סך ${symbol}${(dep.amount || 0).toLocaleString()}?`)) {
                                          deleteGoalDeposit(goal.id, dep.id);
                                          confirmSave({ title: 'ההפקדה נמחקה' });
                                        }
                                      }}
                                      className="c2s-btn-tap min-w-[32px] min-h-[32px] flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                      title="מחק הפקדה"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Info Card */}
      <div className="bg-indigo-50/90 border border-indigo-100 p-5 md:p-6 rounded-3xl flex items-start gap-4 shadow-2xs">
        <div className="bg-indigo-100 p-3 rounded-2xl shrink-0 border border-indigo-200/60">
          <TrendingUp className="text-indigo-600" size={24} />
        </div>
        <div>
          <h3 className="text-base md:text-lg font-black text-indigo-950 flex items-center gap-1.5">
            <span>כסף שעובד בשבילך</span>
            <Info size={14} className="text-indigo-500 shrink-0" />
          </h3>
          <p className="text-xs sm:text-sm text-indigo-800/90 mt-1 font-medium leading-relaxed">
            חוסך במטבע חוץ (דולר או יורו)? השקעה בקרנות מחקות S&amp;P 500 או קרנות כספיות דולריות יכולה להעניק תשואה דולרית יפה לצד הגנה מפיחות השקל.
          </p>
        </div>
      </div>

      {/* REQUIREMENT 3: Add/Edit Goal Modal with Currency Selector */}
      {isModalOpen && (
        <div className="c2s-modal-overlay fixed inset-0 z-[9999] bg-slate-950/60 backdrop-blur-sm" dir="rtl" role="dialog" aria-modal="true" data-modal="true">
          <div className="c2s-modal-card bg-white rounded-3xl w-full max-w-md sm:max-w-lg shadow-2xl border border-slate-200/90 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center px-5 py-4 border-b border-slate-100 bg-slate-50 sticky top-0 z-20 rounded-t-3xl">
              <h2 className="font-black text-slate-900 text-base sm:text-lg">{editingGoal ? 'עריכת יעד חיסכון' : 'יעד חיסכון חדש'}</h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="c2s-btn-tap min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors cursor-pointer"
                aria-label="סגור חלון"
              >
                <X size={20}/>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">שם היעד</label>
                <input 
                  type="text" 
                  value={title} 
                  onChange={e=>setTitle(e.target.value)} 
                  placeholder="לדוגמה: תיק השקעות / חופשה בחו״ל" 
                  className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-sm font-medium text-slate-900" 
                />
              </div>

              {/* Currency Selector (Requirement 3) */}
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1.5">מטבע היעד</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['ILS', 'USD', 'EUR'] as CurrencyCode[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCurrency(c)}
                      className={`c2s-btn-tap min-h-[42px] py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 border cursor-pointer ${
                        currency === c
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span>{getCurrencySymbol(c)}</span>
                      <span>{c === 'ILS' ? 'שקל' : c === 'USD' ? 'דולר' : 'יורו'}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">
                    סכום יעד ({getCurrencySymbol(currency)})
                  </label>
                  <input 
                    type="number" 
                    value={targetAmount} 
                    onChange={e=>setTargetAmount(e.target.value)} 
                    placeholder="0"
                    className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-sm font-bold text-slate-900 tabular-nums" 
                  />
                  {currency !== 'ILS' && parseFloat(targetAmount) > 0 && (
                    <span className="text-[10px] text-slate-400 font-semibold block mt-1 tabular-nums" dir="ltr">
                      ≈ ₪{Math.round(convertToILS(parseFloat(targetAmount), currency, exchangeRates)).toLocaleString()}
                    </span>
                  )}
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">
                    נחסך עד כה ({getCurrencySymbol(currency)})
                  </label>
                  <input 
                    type="number" 
                    value={currentAmount} 
                    onChange={e=>setCurrentAmount(e.target.value)} 
                    placeholder="0"
                    className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-sm font-bold text-slate-900 tabular-nums" 
                  />
                  {currency !== 'ILS' && parseFloat(currentAmount) > 0 && (
                    <span className="text-[10px] text-slate-400 font-semibold block mt-1 tabular-nums" dir="ltr">
                      ≈ ₪{Math.round(convertToILS(parseFloat(currentAmount), currency, exchangeRates)).toLocaleString()}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 flex items-center gap-1 mb-1">
                  <Calendar size={13} className="text-blue-600" />
                  <span>תאריך ליעד (חודש ושנה)</span>
                </label>
                <input 
                  type="month" 
                  value={targetDate} 
                  onChange={e => {
                    const newDate = e.target.value;
                    setTargetDate(newDate);
                    const calcMonths = calculateMonthsLeftFromDate(newDate, 12);
                    setMonthsLeft(calcMonths.toString());
                  }} 
                  className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-sm font-bold text-slate-800 tabular-nums" 
                />
                <div className="flex justify-between items-center mt-1.5 px-1 text-[11px] font-bold text-blue-600">
                  <span>תאריך יעד: {formatTargetDateDisplay(targetDate, parseInt(monthsLeft || '12', 10))}</span>
                  <span className="text-slate-400 font-semibold tabular-nums">({calculateMonthsLeftFromDate(targetDate, parseInt(monthsLeft || '12', 10))} חודשים)</span>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <ImageIcon size={14} className="text-blue-600" />
                    <span>תמונת היעד</span>
                  </span>
                  <span className="text-[11px] text-slate-400 font-normal">בחר מהמאגר או העלה תמונה</span>
                </label>

                {/* Preset Goals Images Grid */}
                <div className="space-y-3 mb-3">
                  <div>
                    <span className="text-[11px] font-bold text-slate-500 block mb-1.5">תמונות פופולריות לבחירה מהירה:</span>
                    <div className="grid grid-cols-5 gap-2">
                      {PRESET_GOAL_IMAGES.map((preset) => {
                        const isSelected = image === preset.url;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setImage(preset.url)}
                            className={`c2s-btn-tap group relative rounded-xl overflow-hidden aspect-square border-2 transition-all cursor-pointer ${
                              isSelected
                                ? 'border-blue-600 ring-2 ring-blue-500/40 scale-[1.04] shadow-md z-10'
                                : 'border-slate-200 hover:border-slate-300 opacity-75 hover:opacity-100 hover:scale-[1.02]'
                            }`}
                            title={preset.label}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={preset.url}
                              alt={preset.label}
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent flex flex-col justify-end p-1 text-center">
                              <span className="text-[9px] font-black text-white truncate leading-tight">
                                {preset.icon} {preset.label.split(' ')[0]}
                              </span>
                            </div>
                            {isSelected && (
                              <div className="absolute top-1 right-1 bg-blue-600 text-white rounded-full p-0.5 shadow-sm">
                                <Check size={10} strokeWidth={3} />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-slate-500 block mb-1">או העלאת תמונה אישית מהמכשיר:</span>
                </div>
                <div className="flex items-center gap-4">
                  <label className="c2s-btn-tap flex-1 min-h-[48px] bg-slate-50 border-2 border-dashed border-slate-300 rounded-xl py-3 px-4 text-center cursor-pointer hover:border-blue-500 hover:bg-blue-50/60 transition-all flex items-center justify-center gap-2">
                    <Upload size={16} className="text-blue-600 shrink-0" />
                    <span className="text-xs sm:text-sm font-bold text-blue-600">בחר קובץ תמונה מהמכשיר...</span>
                    <input 
                      type="file" 
                      accept="image/*"
                      className="hidden" 
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = (event) => {
                            const img = new Image();
                            img.onload = () => {
                              const canvas = document.createElement('canvas');
                              const MAX_WIDTH = 800;
                              const MAX_HEIGHT = 800;
                              let width = img.width;
                              let height = img.height;

                              if (width > height) {
                                if (width > MAX_WIDTH) {
                                  height *= MAX_WIDTH / width;
                                  width = MAX_WIDTH;
                                }
                              } else {
                                if (height > MAX_HEIGHT) {
                                  width *= MAX_HEIGHT / height;
                                  height = MAX_HEIGHT;
                                }
                              }
                              canvas.width = width;
                              canvas.height = height;
                              const ctx = canvas.getContext('2d');
                              ctx?.drawImage(img, 0, 0, width, height);
                              const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
                              setImage(dataUrl);
                            };
                            img.src = event.target?.result as string;
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                    />
                  </label>
                  {image && (
                    <div className="w-16 h-16 rounded-xl overflow-hidden shadow-sm shrink-0 bg-slate-100 border border-slate-200">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={image} alt="Preview" className="w-full h-full object-cover" />
                    </div>
                  )}
                </div>
              </div>
              
              <div className="space-y-2 pt-2">
                <button 
                  type="button"
                  onClick={handleSave} 
                  className="c2s-btn-tap w-full min-h-[46px] bg-blue-600 text-white rounded-xl py-3 font-black hover:bg-blue-700 transition-colors shadow-md shadow-blue-500/20 cursor-pointer"
                >
                  שמור יעד
                </button>
                {editingGoal && (
                  <button 
                    type="button"
                    onClick={() => handleDeleteGoal(editingGoal.id)} 
                    className="c2s-btn-tap w-full min-h-[42px] bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-xl py-2.5 text-xs font-bold transition-colors cursor-pointer"
                  >
                    מחק יעד זה
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Exchange Rates Settings Modal */}
      {isRatesModalOpen && (
        <div className="c2s-modal-overlay fixed inset-0 z-[9999] bg-slate-950/60 backdrop-blur-sm" dir="rtl" role="dialog" aria-modal="true" data-modal="true">
          <div className="c2s-modal-card bg-white rounded-3xl w-full max-w-sm shadow-2xl border border-slate-200/90 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center px-5 py-4 border-b border-slate-100 bg-slate-50/80">
              <h2 className="font-black text-slate-900 flex items-center gap-2 text-base">
                <DollarSign size={18} className="text-emerald-600 shrink-0" />
                <span>שערי חליפין ותרגום לשקלים</span>
              </h2>
              <button
                type="button"
                onClick={() => setIsRatesModalOpen(false)}
                className="c2s-btn-tap min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors cursor-pointer"
                aria-label="סגור חלון"
              >
                <X size={20}/>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-500 font-medium leading-relaxed">
                שערים אלו משמשים לתרגום יתרות והפקדות חודשיות מדולר ואירו לשקלים:
              </p>
              
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1.5">
                  דולר ארה״ב ($ USD) בשקלים:
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-400 tabular-nums" dir="ltr">1$ =</span>
                  <input 
                    type="number"
                    step="0.01"
                    value={customUsdRate}
                    onChange={e => setCustomUsdRate(e.target.value)}
                    className="flex-1 min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-sm tabular-nums"
                  />
                  <span className="text-sm font-bold text-slate-500">₪</span>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1.5">
                  אירו (€ EUR) בשקלים:
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-400 tabular-nums" dir="ltr">1€ =</span>
                  <input 
                    type="number"
                    step="0.01"
                    value={customEurRate}
                    onChange={e => setCustomEurRate(e.target.value)}
                    className="flex-1 min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-sm tabular-nums"
                  />
                  <span className="text-sm font-bold text-slate-500">₪</span>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleSaveRates}
                  className="c2s-btn-tap w-full min-h-[44px] bg-blue-600 text-white rounded-xl py-2.5 font-black hover:bg-blue-700 transition-colors shadow-md shadow-blue-500/20 cursor-pointer"
                >
                  שמור שערים
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Goal Celebration Splash Animation */}
      {celebrationGoal && (
        <SplashScreen
          celebrationTitle="כל הכבוד, הגעת ליעד!"
          celebrationGoalName={celebrationGoal.title}
          celebrationSubtitle={`נחסכו בהצלחה ${getCurrencySymbol(celebrationGoal.currency as CurrencyCode)}${celebrationGoal.amount.toLocaleString()} מתוך סכום היעד!`}
          onDismiss={() => setCelebrationGoal(null)}
        />
      )}

      {saveOverlay}

    </div>
  );
}
