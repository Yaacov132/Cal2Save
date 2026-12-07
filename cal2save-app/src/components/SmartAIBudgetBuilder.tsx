'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { 
  Sparkles, 
  Brain, 
  Sliders, 
  Check, 
  RotateCcw, 
  TrendingDown, 
  TrendingUp, 
  Calendar, 
  DollarSign, 
  ShieldCheck, 
  CheckCircle2, 
  Zap, 
  ChevronDown, 
  ChevronUp, 
  Info,
  ArrowRight,
  PieChart,
  AlertCircle
} from 'lucide-react';
import { useApp } from '@/context/TransactionContext';
import { useSaveConfirmation } from '@/hooks/useSaveConfirmation';
import { 
  analyzeBudgetHistory, 
  BudgetAnalysisResult, 
  CategoryBudgetAnalysis 
} from '@/services/budgetAnalysisService';

export default function SmartAIBudgetBuilder() {
  const { 
    allTransactions, 
    sharedBudgets, 
    setSharedBudgets, 
    customCategories 
  } = useApp();
  const { confirmSave, saveOverlay } = useSaveConfirmation();

  const [isOpen, setIsOpen] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState(0);
  const [hasAnalyzed, setHasAnalyzed] = useState(false);
  const [customLimits, setCustomLimits] = useState<Record<string, number>>({});
  const [activeTab, setActiveTab] = useState<'all' | 'variable' | 'fixed'>('all');
  const [appliedSuccess, setAppliedSuccess] = useState(false);

  // Compute analysis using strict multi-month coverage engine
  const analysis: BudgetAnalysisResult = useMemo(() => {
    return analyzeBudgetHistory(allTransactions, customCategories, new Date());
  }, [allTransactions, customCategories]);

  // Synchronize initial sliders: preserve user's existing sharedBudgets, otherwise use AI suggested limit
  useEffect(() => {
    if (analysis.categories.length === 0) return;

    setCustomLimits(prev => {
      const next = { ...prev };
      analysis.categories.forEach(cat => {
        // If already set by user in sliders, keep it
        if (next[cat.categoryName] !== undefined) return;

        // Check if user already has an existing budget limit saved
        const existing = sharedBudgets.find(b => b.category.trim().toLowerCase() === cat.categoryId);
        if (existing && existing.limit > 0) {
          next[cat.categoryName] = existing.limit;
        } else {
          next[cat.categoryName] = cat.aiSuggestedLimit;
        }
      });
      return next;
    });
  }, [analysis.categories, sharedBudgets]);

  // Start analysis simulation animation
  const handleStartAnalysis = () => {
    setIsAnalyzing(true);
    setAnalysisStep(0);

    const steps = [
      'בודק כיסוי חודשים קלנדריים מלאים...',
      'מסווג הוצאות קבועות מול משתנות ומחשב ממוצעים...',
      'בודק מגמות השוואתיות לפי נתוני אמת...',
      'מגבש הצעת תקציב חודשית מאוזנת...'
    ];

    let current = 0;
    const interval = setInterval(() => {
      current++;
      if (current < steps.length) {
        setAnalysisStep(current);
      } else {
        clearInterval(interval);
        setIsAnalyzing(false);
        setHasAnalyzed(true);
      }
    }, 400);
  };

  // Slider change
  const handleSliderChange = (categoryName: string, value: number) => {
    setCustomLimits(prev => ({
      ...prev,
      [categoryName]: Math.max(0, value)
    }));
  };

  // Reset sliders strictly to AI initial suggestions
  const handleResetToAI = () => {
    const reset: Record<string, number> = {};
    analysis.categories.forEach(cat => {
      reset[cat.categoryName] = cat.aiSuggestedLimit;
    });
    setCustomLimits(reset);
  };

  // Total planned budget from sliders
  const totalPlannedBudget = useMemo(() => {
    return Object.values(customLimits).reduce((sum, v) => sum + (v || 0), 0);
  }, [customLimits]);

  // Income comparison
  const expectedIncome = analysis.expectedMonthlyIncome;
  const balance = expectedIncome !== null ? expectedIncome - totalPlannedBudget : null;
  const incomeCoveragePct = (expectedIncome !== null && expectedIncome > 0)
    ? Math.round((totalPlannedBudget / expectedIncome) * 100)
    : null;

  // Apply to DB
  const handleApplyBudget = () => {
    const updatedSharedBudgets = analysis.categories
      .filter(cat => (customLimits[cat.categoryName] || 0) > 0)
      .map(cat => ({
        category: cat.categoryName,
        limit: customLimits[cat.categoryName] || cat.aiSuggestedLimit
      }));

    setSharedBudgets(updatedSharedBudgets);
    // Success only after the server acknowledged the new limits
    confirmSave({
      title: 'התקציב נשמר!',
      summary: `${updatedSharedBudgets.length} קטגוריות`,
      onDone: () => setIsOpen(false)
    });
  };

  const filteredCategories = useMemo(() => {
    if (activeTab === 'fixed') return analysis.categories.filter(c => c.isFixed);
    if (activeTab === 'variable') return analysis.categories.filter(c => !c.isFixed);
    return analysis.categories;
  }, [analysis.categories, activeTab]);

  return (
    <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-blue-950 text-white rounded-3xl p-4 sm:p-7 border border-indigo-500/30 shadow-xl overflow-hidden relative" dir="rtl">
      {/* Decorative Glows */}
      <div className="absolute top-0 right-1/4 w-72 h-72 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-1/4 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shrink-0 shadow-lg shadow-indigo-500/25 border border-indigo-400/30">
            <Sparkles className="text-white animate-pulse" size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                בניית תקציב חכם בעזרת AI
              </h2>
              <span className="text-[11px] font-black uppercase tracking-wider bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 px-2.5 py-0.5 rounded-full">
                {analysis.historyLabel}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 mt-1">
              ניתוח מבוסס חודשים קלנדריים מלאים, אבחנה בין הוצאות קבועות למשתנות ובניית תקרות מותאמות אישית.
            </p>
          </div>
        </div>

        {/* Action Toggle */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {!hasAnalyzed ? (
            <button
              onClick={() => {
                setIsOpen(true);
                handleStartAnalysis();
              }}
              disabled={isAnalyzing}
              className="flex items-center gap-2.5 px-5 py-3 rounded-2xl bg-gradient-to-r from-indigo-500 to-blue-600 hover:from-indigo-400 hover:to-blue-500 text-white font-bold text-sm shadow-lg shadow-indigo-600/30 transition-all hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-60"
            >
              <Brain size={18} />
              <span>{isAnalyzing ? 'מנתח נתונים...' : 'הפעל ניתוח תקציב חכם'}</span>
            </button>
          ) : (
            <button
              onClick={() => setIsOpen(prev => !prev)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition-colors cursor-pointer"
            >
              <span>{isOpen ? 'מזער לוח תקציב' : 'פתח לוח תקציב חכם'}</span>
              {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          )}
        </div>
      </div>

      {/* Analyzing Animation */}
      {isAnalyzing && (
        <div className="mt-6 pt-6 border-t border-indigo-500/20 animate-in fade-in duration-300 relative z-10">
          <div className="bg-slate-900/80 backdrop-blur-md rounded-2xl p-6 border border-indigo-500/30 text-center space-y-4">
            <div className="relative w-14 h-14 mx-auto flex items-center justify-center">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-30" />
              <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white shadow-md">
                <Brain size={24} className="animate-bounce" />
              </div>
            </div>
            <div>
              <h4 className="text-base font-bold text-white">מנוע ה-AI בודק את כיסוי הנתונים וההיסטוריה</h4>
              <p className="text-xs text-indigo-200 mt-1.5 font-medium">
                {analysisStep === 0 && '🔍 בודק כיסוי חודשים קלנדריים מלאים...'}
                {analysisStep === 1 && '📊 מסווג הוצאות קבועות מול משתנות ומחשב ממוצעים...'}
                {analysisStep === 2 && '⚖️ בודק מגמות השוואתיות לפי נתוני אמת...'}
                {analysisStep === 3 && '✨ מגבש הצעת תקציב חודשית מאוזנת...'}
              </p>
            </div>
            <div className="w-full max-w-md mx-auto bg-slate-800 rounded-full h-2 overflow-hidden border border-slate-700">
              <div 
                className="bg-gradient-to-r from-indigo-500 via-blue-500 to-emerald-400 h-full transition-all duration-300"
                style={{ width: `${((analysisStep + 1) / 4) * 100}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Main Results Panel */}
      {hasAnalyzed && isOpen && (
        <div className="mt-6 pt-6 border-t border-indigo-500/20 space-y-6 animate-in fade-in duration-300 relative z-10">

          {/* New User Notice (N = 0) */}
          {analysis.fullMonthsCount === 0 && (
            <div className="bg-amber-500/15 border border-amber-500/30 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5">
              <div className="p-2 bg-amber-500/20 text-amber-300 rounded-xl shrink-0 mt-0.5">
                <AlertCircle size={20} />
              </div>
              <div className="space-y-1 text-right">
                <h4 className="text-sm font-bold text-amber-200">
                  עדיין אין מספיק נתונים להצעת תקציב לפי ההוצאות שלך
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  כדי לחשב ממוצעים חודשיים אמינים נדרש לפחות חודש קלנדרי מלא אחד של מעקב. החודש הנוכחי עדיין בעיצומו ולכן לא נכלל כממוצע.
                </p>
                <p className="text-xs text-amber-300/90 font-medium pt-1">
                  💡 תוכל כבר עכשיו להגדיר תקציב ידנית בסליידרים למטה! ריכזנו עבורך את ההוצאות שנרשמו עד כה החודש כעזר להגדרה.
                </p>
              </div>
            </div>
          )}

          {/* 1. Summary Metrics Bar */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {/* Total Planned */}
            <div className="bg-slate-900/70 border border-white/10 rounded-2xl p-4 flex flex-col justify-between">
              <span className="text-xs text-slate-400 font-semibold flex items-center gap-1.5">
                <Sliders size={14} className="text-indigo-400" />
                סך תקציב מתוכנן
              </span>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-black text-white" dir="ltr">
                  ₪{totalPlannedBudget.toLocaleString()}
                </span>
                <span className="text-[11px] text-slate-400">/ לחודש</span>
              </div>
              <span className="text-[11px] text-indigo-300 mt-1">
                סכום כל התקרות שהוגדרו בסליידרים
              </span>
            </div>

            {/* Income Baseline */}
            <div className="bg-slate-900/70 border border-white/10 rounded-2xl p-4 flex flex-col justify-between">
              <span className="text-xs text-slate-400 font-semibold flex items-center gap-1.5">
                <DollarSign size={14} className="text-emerald-400" />
                הכנסה חודשית צפויה
              </span>
              <div className="mt-2 flex items-baseline gap-2">
                {analysis.hasDefinedIncome && expectedIncome ? (
                  <>
                    <span className="text-2xl sm:text-3xl font-black text-emerald-400" dir="ltr">
                      ₪{expectedIncome.toLocaleString()}
                    </span>
                    <span className="text-[11px] text-slate-400">/ לחודש</span>
                  </>
                ) : (
                  <span className="text-lg font-bold text-slate-400">
                    לא הוגדרה הכנסה
                  </span>
                )}
              </div>
              <span className="text-[11px] text-slate-400 mt-1">
                {analysis.hasDefinedIncome 
                  ? (analysis.fullMonthsCount > 0 ? `ממוצע לפי ${analysis.fullMonthsCount} חודשים` : 'לפי הכנסות החודש הנוכחי')
                  : 'ניתן לעדכן הכנסה ב"הכנסות והוצאות קבועות"'}
              </span>
            </div>

            {/* Expected Balance / Surplus */}
            <div className="bg-slate-900/70 border border-white/10 rounded-2xl p-4 flex flex-col justify-between">
              <span className="text-xs text-slate-400 font-semibold flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-blue-400" />
                יתרה צפויה לחיסכון
              </span>
              <div className="mt-2 flex items-baseline gap-2">
                {balance !== null ? (
                  <>
                    <span className={`text-2xl sm:text-3xl font-black ${balance >= 0 ? 'text-emerald-400' : 'text-rose-400'}`} dir="ltr">
                      ₪{Math.abs(balance).toLocaleString()}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {balance >= 0 ? '(יתרה פנויה)' : '(חריגה מההכנסה)'}
                    </span>
                  </>
                ) : (
                  <span className="text-xs text-slate-400">
                    יוצג לאחר הגדרת הכנסה
                  </span>
                )}
              </div>
              <span className="text-[11px] text-slate-400 mt-1">
                {balance !== null 
                  ? (balance >= 0 ? 'מרווח חודשי לחיסכון והשקעות' : 'סך התקציב עולה על ההכנסה הצפויה')
                  : 'סך התקציב: ₪' + totalPlannedBudget.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Dynamic Budget Health Bar (only if income is defined) */}
          {incomeCoveragePct !== null && (
            <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-300 flex items-center gap-1.5">
                  <PieChart size={14} className="text-indigo-400" />
                  שיעור ניצול הכנסה מתוכנן: {incomeCoveragePct}%
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                  incomeCoveragePct <= 80 
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' 
                    : incomeCoveragePct <= 100 
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' 
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                }`}>
                  {incomeCoveragePct <= 80 ? 'מעולה • מודל 50/30/20' : incomeCoveragePct <= 100 ? 'תקציב מאוזן' : 'חריגה מההכנסה'}
                </span>
              </div>

              <div className="w-full bg-slate-800 rounded-full h-3 overflow-hidden p-0.5 flex">
                <div 
                  className={`h-full rounded-full transition-all duration-300 ${
                    incomeCoveragePct <= 80 
                      ? 'bg-gradient-to-r from-emerald-500 to-teal-400' 
                      : incomeCoveragePct <= 100 
                      ? 'bg-gradient-to-r from-amber-500 to-orange-400' 
                      : 'bg-gradient-to-r from-rose-600 to-rose-400'
                  }`}
                  style={{ width: `${Math.min(100, incomeCoveragePct)}%` }}
                />
              </div>
            </div>
          )}

          {/* Actionable Insights (if available from full months) */}
          {analysis.insights.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold text-indigo-200 uppercase tracking-wider flex items-center gap-1.5">
                <Zap size={14} className="text-amber-400" />
                תובנות פיננסיות מבוססות נתוני אמת
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {analysis.insights.map((ins, idx) => (
                  <div key={idx} className="bg-slate-900/60 border border-indigo-500/20 rounded-2xl p-3.5 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">{ins.icon}</span>
                      <p className="text-xs font-bold text-white leading-snug">{ins.text}</p>
                    </div>
                    <p className="text-[11px] text-emerald-300 font-medium pr-7 leading-relaxed">
                      💡 {ins.impact}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. Category Sliders & Fine Tuning */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Sliders size={16} className="text-indigo-400" />
                  הגדרת תקרות תקציב לפי קטגוריות
                </h4>
                <p className="text-xs text-slate-400">
                  {analysis.fullMonthsCount > 0 
                    ? `ההצעה מבוססת על ${analysis.fullMonthsCount} חודשים מלאים. הזזת הסליידר מעדכנת את התקציב מיד.`
                    : 'קבע את התקציב הרצוי לכל קטגוריה בהתאם להוצאות שנרשמו עד כה.'}
                </p>
              </div>

              {/* Tabs & Reset */}
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex bg-slate-900 border border-white/10 rounded-xl p-1 text-xs font-semibold">
                  <button
                    onClick={() => setActiveTab('all')}
                    className={`px-3 py-1 rounded-lg transition-colors ${activeTab === 'all' ? 'bg-indigo-600 text-white font-bold' : 'text-slate-400 hover:text-white'}`}
                  >
                    הכל ({analysis.categories.length})
                  </button>
                  <button
                    onClick={() => setActiveTab('variable')}
                    className={`px-3 py-1 rounded-lg transition-colors ${activeTab === 'variable' ? 'bg-indigo-600 text-white font-bold' : 'text-slate-400 hover:text-white'}`}
                  >
                    משתנות ({analysis.categories.filter(c => !c.isFixed).length})
                  </button>
                  <button
                    onClick={() => setActiveTab('fixed')}
                    className={`px-3 py-1 rounded-lg transition-colors ${activeTab === 'fixed' ? 'bg-indigo-600 text-white font-bold' : 'text-slate-400 hover:text-white'}`}
                  >
                    קבועות ({analysis.categories.filter(c => c.isFixed).length})
                  </button>
                </div>

                {analysis.fullMonthsCount > 0 && (
                  <button
                    onClick={handleResetToAI}
                    className="flex items-center gap-1 text-xs text-indigo-300 hover:text-white bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 px-2.5 py-1.5 rounded-xl transition-colors font-bold cursor-pointer"
                    title="אפס חזרה להמלצות ה-AI"
                  >
                    <RotateCcw size={13} />
                    <span>איפוס ל-AI</span>
                  </button>
                )}
              </div>
            </div>

            {/* Sliders Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto pr-1">
              {filteredCategories.map((cat) => {
                const currentVal = customLimits[cat.categoryName] ?? cat.aiSuggestedLimit;
                const existingBudget = sharedBudgets.find(b => b.category.trim().toLowerCase() === cat.categoryId);
                const isUserDefined = existingBudget !== undefined && existingBudget.limit === currentVal;
                const isAiRecommended = currentVal === cat.aiSuggestedLimit;

                // Max slider scale
                const baseline = cat.historicalMonthlyAverage ?? cat.currentMonthSpent;
                const maxSlider = Math.max(baseline * 2.5, currentVal * 1.5, 3000);

                return (
                  <div 
                    key={cat.categoryName}
                    className="bg-slate-900/80 border border-white/10 hover:border-indigo-400/30 rounded-2xl p-4 space-y-3 transition-colors"
                  >
                    {/* Header: Icon, Category Name, Badges */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-2xl w-8 text-center shrink-0">{cat.icon}</span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-bold text-white truncate">{cat.categoryName}</span>
                            <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${cat.isFixed ? 'bg-slate-800 text-slate-300 border border-slate-700' : 'bg-blue-950 text-blue-300 border border-blue-800'}`}>
                              {cat.isFixed ? 'הוצאה קבועה' : 'משתנה'}
                            </span>
                            
                            {/* Trend badge with strict rules */}
                            {cat.trend.type === 'percentage' && (
                              <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded border ${cat.trend.direction === 'up' ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'}`}>
                                {cat.trend.direction === 'up' ? '📈 ' : '📉 '}
                                {cat.trend.text}
                              </span>
                            )}
                            {cat.trend.type === 'new' && (
                              <span className="text-[10px] font-bold bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded border border-amber-500/30">
                                ✨ {cat.trend.text}
                              </span>
                            )}
                          </div>

                          {/* Historical Average & Current Month Info */}
                          <div className="text-[11px] text-slate-400 space-y-0.5 mt-0.5">
                            {cat.historicalMonthlyAverage !== null ? (
                              <span>
                                ממוצע {cat.historicalMonthsCount} חודשים: ₪{cat.historicalMonthlyAverage.toLocaleString()}
                              </span>
                            ) : (
                              <span className="text-amber-300/80">
                                הוצאות עד כה החודש ({analysis.currentMonthRangeText}): ₪{cat.currentMonthSpent.toLocaleString()}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: Current Value & Tag */}
                      <div className="text-left shrink-0">
                        <div className="flex items-baseline justify-end gap-1">
                          <span className="text-base sm:text-lg font-black text-white" dir="ltr">
                            ₪{currentVal.toLocaleString()}
                          </span>
                          <span className="text-[10px] text-slate-400">יעד</span>
                        </div>
                        {isUserDefined ? (
                          <span className="text-[10px] font-bold text-blue-300 bg-blue-500/20 border border-blue-400/30 px-1.5 py-0.5 rounded-md inline-block mt-0.5">
                            הוגדר ידנית
                          </span>
                        ) : isAiRecommended && cat.aiSuggestedLimit > 0 ? (
                          <span className="text-[10px] font-black text-indigo-300 bg-indigo-500/20 border border-indigo-400/30 px-1.5 py-0.5 rounded-md inline-flex items-center gap-0.5 mt-0.5">
                            ✨ המלצת AI
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {/* Actual vs Budget Utilization indicator */}
                    <div className="bg-slate-950/60 rounded-xl p-2 flex items-center justify-between text-xs">
                      <span className="text-slate-400">
                        בפועל החודש: <strong className="text-slate-200">₪{cat.currentMonthSpent.toLocaleString()}</strong> ({cat.currentMonthTxCount} עסקאות)
                      </span>
                      <span className="text-xs font-bold">
                        {currentVal > 0 ? (
                          cat.currentMonthSpent > currentVal ? (
                            <span className="text-rose-400">חריגה (₪{(cat.currentMonthSpent - currentVal).toLocaleString()})</span>
                          ) : (
                            <span className="text-emerald-400">נותרו ₪{(currentVal - cat.currentMonthSpent).toLocaleString()}</span>
                          )
                        ) : (
                          cat.currentMonthSpent > 0 ? (
                            <span className="text-amber-400">הוצאה ללא תקציב</span>
                          ) : (
                            <span className="text-slate-500">ללא תקציב</span>
                          )
                        )}
                      </span>
                    </div>

                    {/* Range Slider */}
                    <div className="space-y-1">
                      <input 
                        type="range"
                        min="0"
                        max={Math.ceil(maxSlider / 50) * 50}
                        step="50"
                        value={currentVal}
                        onChange={(e) => handleSliderChange(cat.categoryName, Number(e.target.value))}
                        className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500 focus:outline-none"
                      />
                      <div className="flex justify-between text-[10px] text-slate-500">
                        <span>₪0</span>
                        {cat.aiSuggestedLimit > 0 && (
                          <span>המלצה: ₪{cat.aiSuggestedLimit.toLocaleString()}</span>
                        )}
                        <span>₪{Math.round(maxSlider).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sticky Actions Footer */}
          <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 sticky sm:static bottom-0 bg-slate-950/95 sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none p-3.5 sm:p-0 -mx-4 sm:mx-0 rounded-2xl z-20 shadow-xl sm:shadow-none border sm:border-0 border-white/15">
            <div className="text-xs text-slate-300 text-center sm:text-right">
              בלחיצה על &quot;אשר והחל תקציב&quot;, היעדים שבחרת יישמרו ויחולו על מסך התקציב ודף הבית.
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer w-1/3 sm:w-auto shrink-0"
              >
                סגור
              </button>

              <button
                type="button"
                onClick={handleApplyBudget}
                disabled={appliedSuccess}
                className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-bold text-xs sm:text-sm shadow-lg shadow-emerald-600/30 transition-all hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-75"
              >
                {appliedSuccess ? (
                  <>
                    <CheckCircle2 size={18} className="text-white" />
                    <span>התקציב עודכן בהצלחה!</span>
                  </>
                ) : (
                  <>
                    <Check size={18} />
                    <span>אשר והחל תקציב ({Object.values(customLimits).filter(v => v > 0).length} קטגוריות)</span>
                  </>
                )}
              </button>
            </div>
          </div>

        </div>
      )}
      {saveOverlay}
    </div>
  );
}
