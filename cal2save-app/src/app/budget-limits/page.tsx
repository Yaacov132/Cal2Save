'use client';

import React, { useState, useRef, useEffect } from 'react';
import UnifiedHeader from '@/components/UnifiedHeader';
import SmartAIBudgetBuilder from '@/components/SmartAIBudgetBuilder';
import { useApp, DEFAULT_EXPENSE_CATEGORIES } from '@/context/TransactionContext';
import { triggerHaptic } from '@/lib/haptics';
import { useSaveConfirmation } from '@/hooks/useSaveConfirmation';
import { 
  AlertTriangle, 
  ShieldCheck, 
  ShieldAlert, 
  Plus, 
  Trash2, 
  Edit2, 
  Check, 
  X, 
  ChevronDown, 
  LayoutGrid,
  Target,
  ChevronRight,
  ChevronLeft
} from 'lucide-react';

export default function BudgetLimitsPage() {
  const { 
    transactions, 
    sharedBudgets, 
    setSharedBudgets, 
    customCategories, 
    addCustomCategory,
    currentMonth,
    setCurrentMonth 
  } = useApp();
  const { confirmSave, saveOverlay } = useSaveConfirmation();
  const [isAdding, setIsAdding] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [newLimit, setNewLimit] = useState('');
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editLimit, setEditLimit] = useState('');
  const [editingBudget, setEditingBudget] = useState<{ category: string; limit: number } | null>(null);
  const [editLimitValue, setEditLimitValue] = useState('');
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);

  const categoryMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (categoryMenuRef.current && !categoryMenuRef.current.contains(e.target as Node)) {
        setIsCategoryMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handlePrevMonth = () => {
    const prev = new Date(currentMonth);
    prev.setMonth(prev.getMonth() - 1);
    setCurrentMonth(prev);
  };

  const handleNextMonth = () => {
    const next = new Date(currentMonth);
    next.setMonth(next.getMonth() + 1);
    setCurrentMonth(next);
  };

  const isCurrentMonthNow = 
    currentMonth.getMonth() === new Date().getMonth() && 
    currentMonth.getFullYear() === new Date().getFullYear();

  const monthDisplay = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' }).format(currentMonth);

  // Overall calculations for 'סך הכל התקציב שלי'
  const totalBudgetLimit = sharedBudgets.reduce((sum, b) => sum + (Number(b.limit) || 0), 0);
  const formattedTotalLimit = totalBudgetLimit.toLocaleString();

  // Spending for the selected month (transactions from context are already filtered to currentMonth)
  const budgetedCategories = new Set(sharedBudgets.map(b => b.category));
  const monthExpenses = transactions.filter(t => t.type === 'expense');
  const totalBudgetSpent = monthExpenses
    .filter(t => budgetedCategories.has(t.category))
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const unbudgetedSpent = monthExpenses
    .filter(t => !budgetedCategories.has(t.category))
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const totalBudgetRemaining = totalBudgetLimit - totalBudgetSpent;
  const isTotalOver = totalBudgetLimit > 0 && totalBudgetRemaining < 0;
  const totalSpentPct = totalBudgetLimit > 0 ? Math.min((totalBudgetSpent / totalBudgetLimit) * 100, 100) : 0;
  const isTotalWarning = !isTotalOver && totalSpentPct >= 80;
  const fmtILS = (n: number) => Math.round(n).toLocaleString('he-IL');

  const allKnownCategories = Array.from(new Set([
    ...DEFAULT_EXPENSE_CATEGORIES.map(c => c.name),
    ...customCategories.map(c => c.name),
    ...transactions.filter(t => t.type === 'expense').map(t => t.category)
  ]));

  const availableCategories = allKnownCategories.filter(c => !sharedBudgets.some(b => b.category === c));

  const getCategoryIcon = (catName: string) => {
    const foundDef = DEFAULT_EXPENSE_CATEGORIES.find(c => c.name === catName);
    if (foundDef) return foundDef.icon;
    const foundCustom = customCategories.find(c => c.name === catName);
    if (foundCustom) return foundCustom.icon;
    return '🏷️';
  };

  const filteredAvailableCategories = availableCategories.filter(c => {
    if (!newCategory.trim() || c === newCategory.trim()) return true;
    return c.toLowerCase().includes(newCategory.trim().toLowerCase());
  });

  const handleAdd = () => {
    if (newCategory && newLimit && !isNaN(Number(newLimit))) {
      if (!allKnownCategories.includes(newCategory)) {
        addCustomCategory({ name: newCategory, icon: '✨', type: 'variable' });
      }

      const cat = newCategory;
      const lim = Number(newLimit);
      // Same category again updates its limit instead of creating a duplicate entry
      setSharedBudgets(prev => prev.some(b => b.category === cat)
        ? prev.map(b => b.category === cat ? { ...b, limit: lim } : b)
        : [...prev, { category: cat, limit: lim }]);
      confirmSave({ title: 'מגבלת התקציב נשמרה!', summary: `${cat} • ₪${lim.toLocaleString('he-IL')}` });
      setIsAdding(false);
      setNewCategory('');
      setNewLimit('');
    }
  };

  const handleSaveEdit = (category: string) => {
    if (editLimit && !isNaN(Number(editLimit))) {
      triggerHaptic('medium');
      const lim = Number(editLimit);
      setSharedBudgets(prev => prev.map(b => b.category === category ? { ...b, limit: lim } : b));
      confirmSave({ title: 'מגבלת התקציב עודכנה!', summary: `${category} • ₪${lim.toLocaleString('he-IL')}` });
      setEditingCategory(null);
    }
  };

  const handleSaveModalEdit = () => {
    if (editingBudget && editLimitValue && !isNaN(Number(editLimitValue))) {
      triggerHaptic('medium');
      const newLimitNum = Math.max(0, Number(editLimitValue));
      setSharedBudgets(prev =>
        prev.map(b => b.category === editingBudget.category ? { ...b, limit: newLimitNum } : b)
      );
      confirmSave({ title: 'מגבלת התקציב עודכנה!', summary: `${editingBudget.category} • ₪${newLimitNum.toLocaleString('he-IL')}` });
      setEditingBudget(null);
    }
  };

  const handleDelete = (category: string) => {
    if (window.confirm(`האם אתה בטוח שברצונך למחוק את מגבלת התקציב עבור ${category}?`)) {
      setSharedBudgets(prev => prev.filter(b => b.category !== category));
      confirmSave({ title: 'מגבלת התקציב נמחקה', summary: category });
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-4 md:space-y-6 pb-36 md:pb-16 animate-in fade-in slide-in-from-bottom-4 duration-500 tabular-nums">
      <UnifiedHeader
        title="ניהול והגבלות תקציב"
        subtitle="הגדרת תקרות תקציב חודשיות ובקרה מבוססת בינה מלאכותית"
        icon={<ShieldCheck className="text-blue-600 shrink-0" size={20} />}
      />
      
      {/* Smart AI Budgeting System */}
      <SmartAIBudgetBuilder />

      {/* Hero Card: סך הכל התקציב שלי */}
      <div className="bg-white border border-slate-200/80 p-5 sm:p-7 rounded-3xl shadow-[var(--c2s-shadow-sm)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0 shadow-xs">
              <Target size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
                  סך הכל התקציב שלי
                </h2>
                <span className="bg-blue-50 text-blue-700 border border-blue-200/60 text-xs font-bold px-2.5 py-0.5 rounded-full tabular-nums">
                  {sharedBudgets.length} קטגוריות מוגדרות
                </span>
              </div>
            </div>
          </div>

          {/* Simple Total Sum Box */}
          <div className="flex items-baseline gap-2 bg-slate-50 border border-slate-200/80 px-5 py-3 rounded-2xl self-start sm:self-center">
            <span className="text-xs font-bold text-slate-500">סך הכל:</span>
            <span className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight tabular-nums" dir="ltr">
              ₪{formattedTotalLimit}
            </span>
            <span className="text-xs font-medium text-slate-400">/ לחודש</span>
          </div>
        </div>

        {/* Spent / remaining for the selected month */}
        {sharedBudgets.length > 0 && (
          <div className="mt-5 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500">
              <span>{monthDisplay}</span>
              <span className="tabular-nums">{Math.round(totalBudgetLimit > 0 ? (totalBudgetSpent / totalBudgetLimit) * 100 : 0)}% נוצל</span>
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${isTotalOver ? 'bg-rose-500' : isTotalWarning ? 'bg-amber-400' : 'bg-emerald-500'}`}
                style={{ width: `${totalSpentPct}%` }}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl px-4 py-3">
                <div className="text-xs font-bold text-slate-500">יצא מהתקציב</div>
                <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-0.5" dir="ltr">₪{fmtILS(totalBudgetSpent)}</div>
              </div>
              <div className={`rounded-2xl px-4 py-3 border ${isTotalOver ? 'bg-rose-50 border-rose-200/80' : 'bg-emerald-50 border-emerald-200/80'}`}>
                <div className={`text-xs font-bold ${isTotalOver ? 'text-rose-600' : 'text-emerald-700'}`}>{isTotalOver ? 'חריגה מהתקציב' : 'נשאר בתקציב'}</div>
                <div className={`text-xl sm:text-2xl font-black tabular-nums mt-0.5 ${isTotalOver ? 'text-rose-600' : 'text-emerald-700'}`} dir="ltr">₪{fmtILS(Math.abs(totalBudgetRemaining))}</div>
              </div>
            </div>
          </div>
        )}
        <div className={`${sharedBudgets.length > 0 ? 'mt-3' : 'mt-5'} flex items-center justify-between bg-amber-50/60 border border-amber-200/70 rounded-2xl px-4 py-3`}>
          <span className="text-sm font-bold text-slate-700">הוצאות שלא מהתקציב:</span>
          <span className="text-lg font-black text-amber-700 tabular-nums" dir="ltr">₪{fmtILS(unbudgetedSpent)}</span>
        </div>
      </div>

      {/* Category Limits Header & Add Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-[var(--c2s-shadow-sm)]">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-slate-800 tracking-tight">מגבלות תקציב לפי קטגוריות</h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            מעקב וניהול תקרות ההוצאה עבור כל קטגוריה בנפרד
          </p>
        </div>
        
        <div className="flex items-center gap-2.5 self-start sm:self-auto flex-wrap">
          {/* Month Navigator */}
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200/90 p-1 rounded-2xl shadow-2xs">
            <button
              onClick={handleNextMonth}
              className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-white rounded-xl transition-colors cursor-pointer c2s-btn-tap"
              title="חודש הבא"
              aria-label="חודש הבא"
            >
              <ChevronRight size={16} />
            </button>
            <span className="text-xs sm:text-sm font-black text-slate-800 px-2 whitespace-nowrap tabular-nums">
              {monthDisplay}
            </span>
            <button
              onClick={handlePrevMonth}
              className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-white rounded-xl transition-colors cursor-pointer c2s-btn-tap"
              title="חודש קודם"
              aria-label="חודש קודם"
            >
              <ChevronLeft size={16} />
            </button>
            {!isCurrentMonthNow && (
              <button
                onClick={() => setCurrentMonth(new Date())}
                className="min-h-[32px] text-[11px] font-bold text-blue-600 hover:text-blue-700 mr-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 rounded-xl border border-blue-200 transition-colors cursor-pointer c2s-btn-tap"
              >
                היום
              </button>
            )}
          </div>

          {sharedBudgets.length > 0 && (
            <button 
              onClick={() => {
                const first = sharedBudgets[0];
                setEditingBudget(first);
                setEditLimitValue(first.limit.toString());
              }}
              className="min-h-[42px] flex items-center gap-1.5 px-3.5 sm:px-4 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/90 rounded-xl font-bold text-xs sm:text-sm transition-all shadow-2xs cursor-pointer c2s-btn-tap"
              title="עריכת יעד תקציב"
            >
              <Edit2 size={16} className="text-blue-600 shrink-0" />
              <span>עריכת יעד תקציב</span>
            </button>
          )}

          {!isAdding && (
            <button 
              onClick={() => setIsAdding(true)}
              className="min-h-[42px] flex items-center gap-1.5 px-3.5 sm:px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs sm:text-sm transition-all shadow-xs cursor-pointer c2s-btn-tap"
            >
              <Plus size={18} className="shrink-0" />
              <span className="hidden sm:inline">הוסף מגבלה</span>
            </button>
          )}
        </div>
      </div>

      {isAdding && (
        <div className="bg-white p-4 md:p-6 rounded-2xl border border-blue-200/80 shadow-[var(--c2s-shadow-sm)] space-y-4">
          <h3 className="font-black text-slate-800 tracking-tight">הוספת מגבלת תקציב חדשה</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="relative" ref={categoryMenuRef}>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-slate-600">קטגוריה</label>
                <button
                  type="button"
                  onClick={() => setIsCategoryMenuOpen(prev => !prev)}
                  className="min-h-[28px] px-2 py-0.5 rounded-lg text-xs text-blue-600 hover:text-blue-700 hover:bg-blue-50 font-bold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <LayoutGrid size={13} />
                  <span>{isCategoryMenuOpen ? 'סגור תפריט' : 'פתח תפריט קטגוריות'}</span>
                </button>
              </div>

              <div className="relative flex items-center">
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => {
                    setNewCategory(e.target.value);
                    if (!isCategoryMenuOpen) setIsCategoryMenuOpen(true);
                  }}
                  onFocus={() => setIsCategoryMenuOpen(true)}
                  className="w-full min-h-[46px] p-2.5 pl-11 bg-slate-50 border border-slate-200 focus:bg-white rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-medium"
                  placeholder="בחר מהתפריט או הקלד קטגוריה חדשה..."
                />
                <button
                  type="button"
                  onClick={() => setIsCategoryMenuOpen(prev => !prev)}
                  className="absolute left-1.5 min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-200/70 transition-colors cursor-pointer"
                  title="תפריט קטגוריות"
                  aria-label="תפריט קטגוריות"
                >
                  <ChevronDown size={18} className={`transition-transform duration-200 ${isCategoryMenuOpen ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {isCategoryMenuOpen && (
                <div className="absolute z-50 right-0 left-0 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                  <div className="p-2.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500 font-bold">
                    <span>רשימת קטגוריות לבחירה ({filteredAvailableCategories.length})</span>
                    <button
                      type="button"
                      onClick={() => setIsCategoryMenuOpen(false)}
                      className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center hover:bg-slate-200 rounded-xl text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                      aria-label="סגור תפריט קטגוריות"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  <div className="max-h-60 overflow-y-auto p-1.5 space-y-1">
                    {filteredAvailableCategories.map((c) => {
                      const icon = getCategoryIcon(c);
                      const isSelected = newCategory === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            setNewCategory(c);
                            setIsCategoryMenuOpen(false);
                          }}
                          className={`w-full min-h-[42px] flex items-center justify-between px-3 py-2 rounded-xl text-right text-sm transition-colors cursor-pointer ${
                            isSelected ? 'bg-blue-50 text-blue-700 font-bold' : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="text-lg w-6 text-center">{icon}</span>
                            <span>{c}</span>
                          </div>
                          {isSelected && <Check size={16} className="text-blue-600 shrink-0" />}
                        </button>
                      );
                    })}

                    {filteredAvailableCategories.length === 0 && (
                      <div className="p-4 text-center text-xs text-slate-400 font-medium">
                        לא נמצאו קטגוריות מתאימות
                      </div>
                    )}

                    {newCategory.trim() && !allKnownCategories.includes(newCategory.trim()) && (
                      <button
                        type="button"
                        onClick={() => setIsCategoryMenuOpen(false)}
                        className="w-full min-h-[44px] flex items-center gap-2 p-2.5 rounded-xl text-right text-sm bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold border border-blue-200 mt-1 transition-colors cursor-pointer"
                      >
                        <span className="text-lg">✨</span>
                        <span>צור קטגוריה חדשה: &quot;{newCategory.trim()}&quot;</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">תקרת תקציב (₪)</label>
              <input
                type="number"
                value={newLimit}
                onChange={(e) => setNewLimit(e.target.value)}
                className="w-full min-h-[46px] p-2.5 bg-slate-50 border border-slate-200 focus:bg-white rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-bold tabular-nums text-left"
                placeholder="לדוגמה: 1500"
                dir="ltr"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                onClick={handleAdd}
                disabled={!newCategory || !newLimit}
                className="flex-1 min-h-[46px] py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-xl font-bold text-sm transition-colors cursor-pointer c2s-btn-tap"
              >
                שמור
              </button>
              <button
                onClick={() => setIsAdding(false)}
                className="min-h-[46px] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-sm transition-colors cursor-pointer c2s-btn-tap"
              >
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {sharedBudgets.length === 0 ? (
          <div className="col-span-full bg-white p-8 rounded-2xl border border-slate-200/80 shadow-[var(--c2s-shadow-xs)] text-center text-slate-500 font-medium">
            לא הוגדרו עדיין מגבלות תקציב. לחץ על הכפתור למעלה כדי להתחיל.
          </div>
        ) : (
          sharedBudgets.map(budget => {
            const spend = transactions.filter(t => t.type === 'expense' && t.category === budget.category).reduce((sum, t) => sum + t.amount, 0);
            const hasLimit = Number(budget.limit) > 0;
            const pct = hasLimit ? Math.min((spend / budget.limit) * 100, 100) : (spend > 0 ? 100 : 0);
            const isOver = hasLimit ? spend >= budget.limit : spend > 0;
            const isWarning = hasLimit && !isOver && pct >= 80;
            const StatusIcon = isOver ? ShieldAlert : isWarning ? AlertTriangle : ShieldCheck;
            const color = isOver ? 'text-rose-500' : isWarning ? 'text-amber-500' : 'text-emerald-500';
            const barColor = isOver ? 'bg-rose-500' : isWarning ? 'bg-amber-400' : 'bg-emerald-500';
            const bgColor = isOver ? 'bg-rose-50/70 border-rose-200/80' : isWarning ? 'bg-amber-50/70 border-amber-200/80' : 'bg-white border-slate-200/80';

            const formattedSpend = Number.isInteger(spend) 
              ? spend.toLocaleString() 
              : spend.toLocaleString('he-IL', { maximumFractionDigits: 1 });
            const formattedLimit = budget.limit.toLocaleString();
            const isEditing = editingCategory === budget.category;

            return (
              <div key={budget.category} className={`p-5 rounded-2xl border ${bgColor} shadow-[var(--c2s-shadow-sm)] transition-colors relative group`}>
                {/* Actions: Always visible on mobile and desktop */}
                <div className="absolute top-4 left-4 flex items-center gap-1.5 z-10">
                  <button 
                    type="button"
                    onClick={() => {
                      setEditingBudget(budget);
                      setEditLimitValue(budget.limit.toString());
                    }}
                    className="min-h-[36px] flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-blue-700 bg-blue-50/95 hover:bg-blue-100 border border-blue-200/80 rounded-xl transition-all cursor-pointer c2s-btn-tap shadow-2xs"
                    title="עריכת יעד תקציב"
                  >
                    <Edit2 size={12} className="text-blue-600" />
                    <span>עריכת יעד</span>
                  </button>
                  <button 
                    type="button"
                    onClick={() => handleDelete(budget.category)} 
                    className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200/70 rounded-xl transition-all cursor-pointer c2s-btn-tap"
                    title="מחיקת יעד"
                    aria-label="מחיקת יעד"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <div className="flex items-center gap-3 mb-4">
                  <div className={`p-2 rounded-xl ${isOver ? 'bg-rose-100' : isWarning ? 'bg-amber-100' : 'bg-emerald-100'}`}>
                    <StatusIcon size={24} className={color} />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-800 text-base">{budget.category}</h3>
                    <p className="text-xs text-slate-500 font-medium">
                      {isOver ? 'חריגה מהתקציב' : isWarning ? 'מתקרב למגבלה' : 'במסגרת התקציב'}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between items-baseline text-sm">
                    <span className="text-slate-600 font-medium tabular-nums">נוצל: ₪{formattedSpend}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBudget(budget);
                        setEditLimitValue(budget.limit.toString());
                      }}
                      className="min-h-[32px] flex items-center gap-1.5 font-bold text-slate-800 hover:text-blue-600 transition-colors cursor-pointer group/edit py-1 px-2 rounded-lg hover:bg-blue-50 tabular-nums"
                      title="לחץ לעריכת יעד תקציב"
                    >
                      <span>יעד: ₪{formattedLimit}</span>
                      <Edit2 size={12} className="text-blue-500 opacity-60 group-hover/edit:opacity-100 transition-opacity" />
                    </button>
                  </div>
                  
                  <div className="h-3 bg-slate-200/60 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full transition-all duration-500 ${barColor}`} style={{ width: `${pct}%` }} />
                  </div>
                  
                  <div className="flex justify-between items-center text-xs text-slate-400 font-bold tabular-nums">
                    <span className="text-[11px] text-slate-400 font-medium">
                      {!hasLimit && spend > 0 
                        ? `הוצאה ללא תקציב (₪${formattedSpend})` 
                        : isOver 
                        ? 'נוצל במלואו מעל התקציב' 
                        : `נוצלו ${pct.toFixed(0)}% מהתקרה`}
                    </span>
                    <span dir="ltr">{hasLimit ? `${pct.toFixed(0)}%` : (spend > 0 ? 'ללא תקציב' : '0%')}</span>
                  </div>
                </div>

              </div>
            );
          })
        )}
      </div>

      {/* Dedicated Edit Budget Target Modal */}
      {editingBudget && (
        <div 
          role="dialog"
          aria-modal="true"
          data-modal="true"
          className="c2s-modal-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
          dir="rtl"
          onClick={() => setEditingBudget(null)}
        >
          <div 
            className="c2s-modal-card bg-white rounded-3xl p-6 sm:p-7 shadow-2xl border border-slate-200/80 max-w-md w-full space-y-5 animate-in zoom-in-95 duration-200 tabular-nums"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0">
                  <Edit2 size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-800 tracking-tight">עריכת יעד תקציב</h3>
                  <p className="text-xs text-slate-400 font-medium">קביעת תקרת הוצאה חודשית מעודכנת</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingBudget(null)}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer c2s-btn-tap"
                aria-label="סגור"
              >
                <X size={18} />
              </button>
            </div>

            {/* Category Selector / Display */}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">קטגוריה</label>
              <div className="relative">
                <select
                  value={editingBudget.category}
                  onChange={(e) => {
                    const chosen = sharedBudgets.find(b => b.category === e.target.value);
                    if (chosen) {
                      setEditingBudget(chosen);
                      setEditLimitValue(chosen.limit.toString());
                    }
                  }}
                  className="w-full min-h-[48px] p-3 pl-10 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none text-sm cursor-pointer"
                >
                  {sharedBudgets.map(b => (
                    <option key={b.category} value={b.category}>
                      {getCategoryIcon(b.category)} {b.category} (יעד נוכחי: ₪{b.limit.toLocaleString()})
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {/* Current Spend Snapshot */}
            {(() => {
              const spend = transactions
                .filter(t => t.type === 'expense' && t.category === editingBudget.category)
                .reduce((sum, t) => sum + t.amount, 0);
              const fmtSpend = Number.isInteger(spend) ? spend.toLocaleString() : spend.toLocaleString('he-IL', { maximumFractionDigits: 1 });
              return (
                <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-2xl flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">הוצאות החודש ({monthDisplay}):</span>
                  <span className="font-black text-slate-800 text-sm tabular-nums" dir="ltr">₪{fmtSpend}</span>
                </div>
              );
            })()}

            {/* Budget Limit Input */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                תקרת יעד חודשית חדשה (₪)
              </label>
              <div className="relative flex items-center">
                <span className="absolute right-3.5 text-base font-black text-slate-400 pointer-events-none">
                  ₪
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  value={editLimitValue}
                  onChange={(e) => setEditLimitValue(e.target.value)}
                  placeholder="לדוגמה: 2000"
                  className="w-full min-h-[52px] pr-9 pl-4 py-3 bg-white border-2 border-blue-500 rounded-2xl text-xl font-black text-slate-900 focus:outline-none focus:ring-3 focus:ring-blue-500/20 transition-all text-left tabular-nums"
                  dir="ltr"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleSaveModalEdit();
                    }
                  }}
                />
              </div>

              {/* Quick Increment Shortcuts */}
              <div className="flex gap-1.5 pt-1 overflow-x-auto hide-scrollbar">
                {[100, 200, 500, 1000].map(delta => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() => {
                      const cur = Number(editLimitValue) || 0;
                      setEditLimitValue((cur + delta).toString());
                    }}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 rounded-xl border border-slate-200 transition-colors shrink-0 cursor-pointer c2s-btn-tap tabular-nums"
                  >
                    +{delta.toLocaleString()} ₪
                  </button>
                ))}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleSaveModalEdit}
                disabled={!editLimitValue || isNaN(Number(editLimitValue))}
                className="flex-1 min-h-[48px] py-3 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 transition-all cursor-pointer c2s-btn-tap"
              >
                <Check size={18} />
                <span>שמור יעד מעודכן</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingBudget(null)}
                className="min-h-[48px] py-3 px-5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl font-bold text-sm transition-colors cursor-pointer c2s-btn-tap"
              >
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}
      {saveOverlay}
    </div>
  );
}
