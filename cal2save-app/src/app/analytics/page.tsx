'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  Menu, 
  PieChart, 
  List, 
  Filter, 
  Calendar as CalendarIcon, 
  TrendingDown, 
  TrendingUp,
  ChevronRight, 
  ChevronLeft, 
  ChevronDown, 
  ChevronUp, 
  BarChart3, 
  Activity, 
  CreditCard, 
  Lightbulb, 
  Sparkles, 
  AlertTriangle, 
  Repeat, 
  Car, 
  Bus, 
  Utensils, 
  ShoppingCart, 
  Tv, 
  Home, 
  Wrench, 
  ShieldCheck, 
  Clock, 
  CheckCircle2, 
  Flame, 
  Droplet, 
  Building, 
  FileText, 
  Cpu,
  Edit2,
  Trash2,
  Plus,
  Pencil
} from 'lucide-react';
import { useApp } from '@/context/TransactionContext';
import { useSidebar } from '@/context/SidebarContext';
import Logo from '@/components/Logo';
import UnifiedHeader from '@/components/UnifiedHeader';
import TransactionModal from '@/components/TransactionModal';
import WeeklyComparisonView from '@/components/WeeklyComparisonView';
import {
  WidgetCatalogModal,
  WidgetItemShell,
  WidgetPresetBar,
  useWidgetLayout,
} from '@/components/WidgetSystem';
import {
  DailyBurnAnalyticWidget,
  FixedVsVariableAnalyticWidget,
  TopMerchantsAnalyticWidget,
} from '@/components/ExtraInfoWidgets';


// Guard sets and keywords for accurate categorization without cross-domain pollution
const NON_CAR_CATEGORIES = new Set([
  'טיפוח ומספרה', 'בריאות', 'פארם ותרופות', 'סופר או מכולת', 'מסעדות ובילויים',
  'ביגוד והנעלה', 'משכנתא / שכירות', 'חשמל', 'מים', 'ארנונה', 'חינוך וחוגים',
  'בתי ספר / גנים', 'חוגים ופנאי', 'מתנות ואירועים', 'בעלי חיים'
]);
const CAR_DIRECT_CATEGORIES = new Set([
  'דלק / תחבורה', 'טיפול לרכב / טסט', 'חניה וקנסות', 'רכב', 'רכב וניידות', 'רכב, תחבורה וניידות', 'ביטוח רכב', 'ביטוח חובה לרכב', 'ביטוח מקיף'
]);
const CAR_KEYWORDS = ['דלק', 'רכב', 'טסט', 'ביטוח רכב', 'חניה', 'פנגו', 'כביש 6', 'ליסינג', 'מוסך', 'טיפול לרכב', 'צמיגים', 'מצבר'];

const NON_HOME_CATEGORIES = new Set([
  'סופר או מכולת', 'מסעדות ובילויים', 'ביגוד והנעלה', 'טיפוח ומספרה',
  'פארם ותרופות', 'דלק / תחבורה', 'טיפול לרכב / טסט', 'חניה וקנסות',
  'קנסות ודוחות', 'חינוך וחוגים', 'בתי ספר / גנים', 'חוגים ופנאי',
  'מתנות ואירועים', 'בעלי חיים'
]);
const HOME_DIRECT_CATEGORIES = new Set([
  'משכנתא / שכירות', 'שכר דירה / משכנתא', 'חשמל', 'מים', 'מים וביוב',
  'ארנונה', 'ועד בית', 'ועד בית / דמי ניהול', 'גז', 'גז ביתי', 'תחזוקת הבית',
  'אחזקת הבית ותיקונים שוטפים', 'דיור, חשבונות ואחזקת הבית', 'הוצאות בית'
]);
const HOME_KEYWORDS = ['שכר דירה', 'משכנתא', 'שכירות', 'דיור', 'ארנונה', 'ועד בית', 'תחזוקת הבית', 'תאגיד מים', 'מי אביבים', 'חברת חשמל'];

export default function AnalyticsPage() {
  const { transactions, allTransactions, currentMonth, setCurrentMonth, paymentCards, deleteTransaction, promptDeleteTransaction } = useApp();
  const { toggle } = useSidebar();
  const [selectedYear, setSelectedYear] = useState<number>(() => currentMonth.getFullYear());
  const currentYear = selectedYear;
  const [viewMode, setViewMode] = useState<'categories' | 'weekly' | 'yearly'>('categories');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const view = params.get('view');
      if (view === 'weekly' || view === 'yearly' || view === 'categories') {
        setViewMode(view);
      }
    }
  }, []);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [editingTx, setEditingTx] = useState<any>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const chartScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (viewMode === 'yearly' && chartScrollRef.current) {
      const targetMonthIdx = (selectedYear === currentMonth.getFullYear()) ? currentMonth.getMonth() : 0;
      if (targetMonthIdx > 3) {
        const el = chartScrollRef.current;
        const scrollTarget = ((targetMonthIdx - 2) / 12) * el.scrollWidth;
        el.scrollTo({ left: Math.max(0, scrollTarget), behavior: 'smooth' });
      }
    }
  }, [viewMode, selectedYear, currentMonth]);

  // Format amount for bar labels
  const formatBarAmount = (amt: number): string => {
    if (!amt || amt <= 0) return '';
    if (amt >= 1000000) return `₪${(amt / 1000000).toFixed(1).replace('.0', '')}M`;
    if (amt >= 10000) return `₪${(amt / 1000).toFixed(1).replace('.0', '')}k`;
    if (amt >= 1000) return `₪${(amt / 1000).toFixed(1).replace('.0', '')}k`;
    return `₪${Math.round(amt)}`;
  };

  // Vehicle maintenance reminders state with localStorage persistence
  const [testReminderDate, setTestReminderDate] = useState<string>('');
  const [insuranceReminderDate, setInsuranceReminderDate] = useState<string>('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTest = localStorage.getItem('c2s_car_test_date');
      const savedInsurance = localStorage.getItem('c2s_car_insurance_date');
      if (savedTest) setTestReminderDate(savedTest);
      if (savedInsurance) setInsuranceReminderDate(savedInsurance);
      setIsCarMinimized(localStorage.getItem('c2s_analytics_car_minimized') === 'true');
      setIsHomeMinimized(localStorage.getItem('c2s_analytics_home_minimized') === 'true');
      setIsSubsMinimized(localStorage.getItem('c2s_analytics_subs_minimized') === 'true');
    }
  }, []);

  const [isCarMinimized, setIsCarMinimized] = useState(false);
  const [isHomeMinimized, setIsHomeMinimized] = useState(false);
  const [isSubsMinimized, setIsSubsMinimized] = useState(false);

  const toggleCarMinimized = () => {
    setIsCarMinimized(prev => {
      const next = !prev;
      localStorage.setItem('c2s_analytics_car_minimized', String(next));
      return next;
    });
  };

  const toggleHomeMinimized = () => {
    setIsHomeMinimized(prev => {
      const next = !prev;
      localStorage.setItem('c2s_analytics_home_minimized', String(next));
      return next;
    });
  };

  const toggleSubsMinimized = () => {
    setIsSubsMinimized(prev => {
      const next = !prev;
      localStorage.setItem('c2s_analytics_subs_minimized', String(next));
      return next;
    });
  };

  const handleSaveCarTest = (val: string) => {
    setTestReminderDate(val);
    if (typeof window !== 'undefined') {
      localStorage.setItem('c2s_car_test_date', val);
    }
  };

  const handleSaveCarInsurance = (val: string) => {
    setInsuranceReminderDate(val);
    if (typeof window !== 'undefined') {
      localStorage.setItem('c2s_car_insurance_date', val);
    }
  };

  const monthNames = ['ינו', 'פבר', 'מרץ', 'אפר', 'מאי', 'יונ', 'יול', 'אוג', 'ספט', 'אוק', 'נוב', 'דצמ'];
  const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];
  const analyticsLayout = useWidgetLayout('analytics');

  const handlePrevMonth = () => {
    const newDate = new Date(currentMonth);
    newDate.setMonth(newDate.getMonth() - 1);
    setCurrentMonth(newDate);
  };
  const handleNextMonth = () => {
    const newDate = new Date(currentMonth);
    newDate.setMonth(newDate.getMonth() + 1);
    setCurrentMonth(newDate);
  };

  // Monthly Data
  const monthlyTransactions = transactions;
  const sortedMonthlyTransactions = React.useMemo(() => {
    const getTxEntryTime = (t: any): number => {
      if (t.capturedAt) {
        const time = new Date(t.capturedAt).getTime();
        if (!isNaN(time) && time > 0) return time;
      }
      if (typeof t.id === 'string' && t.id.startsWith('tx-')) {
        const parts = t.id.split('-');
        if (parts.length >= 2) {
          const ts = parseInt(parts[1], 10);
          if (!isNaN(ts) && ts > 1000000000000) return ts;
        }
      }
      if (t.date) {
        const dTime = new Date(t.date).getTime();
        if (!isNaN(dTime) && dTime > 0) return dTime;
      }
      return 0;
    };

    return [...monthlyTransactions].sort((a, b) => {
      const timeA = getTxEntryTime(a);
      const timeB = getTxEntryTime(b);
      return timeB - timeA;
    });
  }, [monthlyTransactions]);

  const [chartCategoryType, setChartCategoryType] = useState<'expense' | 'income'>('expense');

  const monthlyExpenses = monthlyTransactions.filter(t => t.type === 'expense');
  const totalMonthlyExpense = monthlyExpenses.reduce((sum, t) => sum + t.amount, 0);
  
  const categoryTotals: Record<string, number> = {};
  monthlyExpenses.forEach(t => {
    categoryTotals[t.category] = (categoryTotals[t.category] || 0) + t.amount;
  });
  
  const sortedCategories = Object.entries(categoryTotals)
    .sort((a, b) => b[1] - a[1])
    .map(([name, amount]) => ({ name, amount, percentage: (amount / (totalMonthlyExpense || 1)) * 100 }));

  const displayedCategories = showAllCategories ? sortedCategories : sortedCategories.slice(0, 5);

  const monthlyIncomes = monthlyTransactions.filter(t => t.type === 'income');
  const totalMonthlyIncome = monthlyIncomes.reduce((sum, t) => sum + t.amount, 0);

  const activeCategoryType = chartCategoryType;
  const activeTransactions = activeCategoryType === 'expense' ? monthlyExpenses : monthlyIncomes;
  const activeTotalAmount = activeCategoryType === 'expense' ? totalMonthlyExpense : totalMonthlyIncome;

  const incomeColors = ['#10b981', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#14b8a6', '#f59e0b', '#84cc16'];
  const activeColors = chartCategoryType === 'expense' ? colors : incomeColors;

  const chartCategoryTotals: Record<string, number> = {};
  activeTransactions.forEach(t => {
    chartCategoryTotals[t.category] = (chartCategoryTotals[t.category] || 0) + t.amount;
  });

  const chartSortedCategories = Object.entries(chartCategoryTotals)
    .sort((a, b) => b[1] - a[1])
    .map(([name, amount]) => ({ name, amount, percentage: (amount / (activeTotalAmount || 1)) * 100 }));

  const chartDisplayedCategories = showAllCategories ? chartSortedCategories : chartSortedCategories.slice(0, 5);

  // SVG Pie Chart Generator
  let cumulativePercent = 0;
  const getCoordinatesForPercent = (percent: number) => {
    const x = Math.cos(2 * Math.PI * percent);
    const y = Math.sin(2 * Math.PI * percent);
    return [x, y];
  };

  const renderPieSlices = () => {
    if (activeTotalAmount === 0) return null;
    return chartSortedCategories.map((cat, idx) => {
      const startPercent = cumulativePercent;
      const slicePercent = cat.amount / activeTotalAmount;
      const endPercent = startPercent + slicePercent;
      cumulativePercent = endPercent;

      if (slicePercent === 1) {
        return <circle key={cat.name} cx="0" cy="0" r="1" fill={activeColors[idx % activeColors.length]} />;
      }

      const [startX, startY] = getCoordinatesForPercent(startPercent);
      const [endX, endY] = getCoordinatesForPercent(endPercent);
      const largeArcFlag = slicePercent > 0.5 ? 1 : 0;

      const pathData = [
        `M ${startX} ${startY}`,
        `A 1 1 0 ${largeArcFlag} 1 ${endX} ${endY}`,
        `L 0 0`,
        `Z`
      ].join(' ');

      return (
        <path
          key={cat.name}
          d={pathData}
          fill={activeColors[idx % activeColors.length]}
          className="transition-all duration-300 cursor-pointer"
          style={{
            opacity: hoveredSlice === null || hoveredSlice === cat.name ? 1 : 0.35,
            transformBox: 'view-box',
            transformOrigin: '0px 0px',
            transform: hoveredSlice === cat.name ? 'scale(1.05)' : 'scale(1)',
            filter: hoveredSlice === cat.name ? 'drop-shadow(0 2px 6px rgba(0,0,0,0.15))' : 'none'
          }}
          onMouseEnter={() => setHoveredSlice(cat.name)}
          onMouseLeave={() => setHoveredSlice(null)}
          onTouchStart={() => setHoveredSlice(cat.name)}
        />
      );
    });
  };

  // ----------------------------------------------------------------------
  // 1. DYNAMIC CATEGORY COMPARISON WIDGET (3 Months vs YTD)
  // ----------------------------------------------------------------------
  // Get all unique categories across all expense transactions, sorted by volatility/variation
  // (Categories with biggest month-to-month changes & interesting trends appear first)
  const allCategoriesList = useMemo(() => {
    const set = new Set<string>();
    (allTransactions || []).forEach(t => {
      if (t.type === 'expense' && t.category) set.add(t.category);
    });
    // Add default fallbacks if none yet
    ['מסעדות ובילויים', 'סופר או מכולת', 'פארם ותרופות', 'דלק / תחבורה', 'קניות וביגוד', 'חשמל', 'שכר דירה / משכנתא'].forEach(c => set.add(c));
    const categories = Array.from(set);

    // Calculate monthly totals per category for the last 6 months to detect changes/variance
    const catVolatilityScores: Record<string, number> = {};
    const recent6Months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(currentMonth);
      d.setMonth(d.getMonth() - i);
      return { m: d.getMonth(), y: d.getFullYear() };
    });

    categories.forEach(cat => {
      const monthlyValues = recent6Months.map(rm => {
        return (allTransactions || [])
          .filter(t => t.type === 'expense' && t.category === cat)
          .filter(t => {
            const td = new Date(t.date);
            return td.getMonth() === rm.m && td.getFullYear() === rm.y;
          })
          .reduce((sum, t) => sum + t.amount, 0);
      });

      const maxVal = Math.max(...monthlyValues, 0);
      const minVal = Math.min(...monthlyValues);
      const range = maxVal - minVal;
      const sum = monthlyValues.reduce((a, b) => a + b, 0);

      // Penalize strict fixed expenses if min and max are almost identical
      const isCompletelyFixed = maxVal > 0 && (range / maxVal) < 0.05;

      // Volatility score: range of change + absolute spending
      catVolatilityScores[cat] = isCompletelyFixed ? 0 : range + (sum * 0.1);
    });

    return categories.sort((a, b) => (catVolatilityScores[b] || 0) - (catVolatilityScores[a] || 0));
  }, [allTransactions, currentMonth]);

  const [selectedWidgetCategory, setSelectedWidgetCategory] = useState<string>('');

  useEffect(() => {
    if (!selectedWidgetCategory && allCategoriesList.length > 0) {
      // Default to the first category with the most interesting dynamic trend
      setSelectedWidgetCategory(allCategoriesList[0]);
    }
  }, [allCategoriesList, selectedWidgetCategory]);

  const [categoryComparisonTimeframe, setCategoryComparisonTimeframe] = useState<'3m' | '1y'>('3m');

  // 3-Months data for selected category
  const comparison3Months = useMemo(() => {
    return Array.from({ length: 3 }, (_, i) => {
      const d = new Date(currentMonth);
      d.setMonth(d.getMonth() - (2 - i));
      const m = d.getMonth();
      const y = d.getFullYear();
      const sum = (allTransactions || [])
        .filter(t => t.type === 'expense' && t.category === selectedWidgetCategory)
        .filter(t => {
          const td = new Date(t.date);
          return td.getMonth() === m && td.getFullYear() === y;
        })
        .reduce((acc, t) => acc + t.amount, 0);

      return {
        month: m,
        year: y,
        label: `${monthNames[m]} '${y.toString().slice(-2)}`,
        amount: sum
      };
    });
  }, [allTransactions, currentMonth, selectedWidgetCategory]);

  // Rolling 1 Year data (from 12 months ago through current month, e.g. Oct 2025 - Oct 2026)
  const comparison1Year = useMemo(() => {
    return Array.from({ length: 13 }, (_, i) => {
      const d = new Date(currentMonth);
      d.setMonth(d.getMonth() - (12 - i));
      const m = d.getMonth();
      const y = d.getFullYear();
      const sum = (allTransactions || [])
        .filter(t => t.type === 'expense' && t.category === selectedWidgetCategory)
        .filter(t => {
          const td = new Date(t.date);
          return td.getMonth() === m && td.getFullYear() === y;
        })
        .reduce((acc, t) => acc + t.amount, 0);

      return {
        month: m,
        year: y,
        label: `${monthNames[m]} '${y.toString().slice(-2)}`,
        shortLabel: monthNames[m],
        amount: sum
      };
    });
  }, [allTransactions, currentMonth, selectedWidgetCategory]);

  // Max and Min for 3-months
  const amounts3M = comparison3Months.map(d => d.amount);
  const max3MVal = Math.max(...amounts3M, 0);
  const min3MVal = Math.min(...amounts3M);
  const hasMultipleDifferent3M = max3MVal !== min3MVal && amounts3M.some(a => a > 0);

  // ----------------------------------------------------------------------
  // 2. INSIGHTS & ANOMALIES & RECURRING
  // ----------------------------------------------------------------------
  const insightsData = useMemo(() => {
    // -- previous month expenses
    const prevMonthDate2 = new Date(currentMonth);
    prevMonthDate2.setMonth(prevMonthDate2.getMonth() - 1);
    const prevMonthExp = (allTransactions || []).filter(t => {
      const d = new Date(t.date);
      return t.type === 'expense' && d.getMonth() === prevMonthDate2.getMonth() && d.getFullYear() === prevMonthDate2.getFullYear();
    });

    // Build prev-month category map
    const prevCatMap: Record<string, number> = {};
    prevMonthExp.forEach(t => {
      prevCatMap[t.category] = (prevCatMap[t.category] || 0) + t.amount;
    });
    const prevTotal = prevMonthExp.reduce((s, t) => s + t.amount, 0);
    const currentTotal = monthlyExpenses.reduce((s, t) => s + t.amount, 0);

    // 1. Most expensive category this month
    const mostExpensiveCategory = sortedCategories.length > 0 ? sortedCategories[0] : null;

    // 2. Category over-spend vs previous month (categories that rose significantly)
    const categoryVsPrev: { category: string; current: number; prev: number; diffAbs: number; diffPct: number }[] = [];
    sortedCategories.forEach(cat => {
      const prev = prevCatMap[cat.name] || 0;
      if (prev > 0 && cat.amount > prev * 1.15 && cat.amount - prev >= 100) {
        const diffAbs = Math.round(cat.amount - prev);
        const diffPct = Math.round(((cat.amount - prev) / prev) * 100);
        categoryVsPrev.push({ category: cat.name, current: cat.amount, prev, diffAbs, diffPct });
      } else if (prev === 0 && cat.amount >= 200) {
        // New category this month
        categoryVsPrev.push({ category: cat.name, current: cat.amount, prev: 0, diffAbs: Math.round(cat.amount), diffPct: 100 });
      }
    });
    categoryVsPrev.sort((a, b) => b.diffAbs - a.diffAbs);

    // 3. Categories where spending DECREASED vs prev month (savings)
    const categorySavings: { category: string; current: number; prev: number; savedAbs: number }[] = [];
    Object.entries(prevCatMap).forEach(([cat, prevAmt]) => {
      const curr = sortedCategories.find(c => c.name === cat)?.amount || 0;
      if (prevAmt > 0 && curr < prevAmt * 0.85 && prevAmt - curr >= 100) {
        categorySavings.push({ category: cat, current: curr, prev: prevAmt, savedAbs: Math.round(prevAmt - curr) });
      }
    });
    categorySavings.sort((a, b) => b.savedAbs - a.savedAbs);

    // 4. Total vs prev month
    const totalDiffAbs = Math.round(currentTotal - prevTotal);
    const totalDiffPct = prevTotal > 0 ? Math.round(((currentTotal - prevTotal) / prevTotal) * 100) : 0;

    // 5. Anomalies / Extraordinary single transactions
    const categoryAvgMap: Record<string, { total: number; count: number }> = {};
    (allTransactions || []).forEach(t => {
      if (t.type !== 'expense') return;
      if (!categoryAvgMap[t.category]) categoryAvgMap[t.category] = { total: 0, count: 0 };
      categoryAvgMap[t.category].total += t.amount;
      categoryAvgMap[t.category].count += 1;
    });

    const anomalies = monthlyExpenses
      .map(t => {
        const avg = categoryAvgMap[t.category] ? categoryAvgMap[t.category].total / categoryAvgMap[t.category].count : 0;
        const ratio = avg > 0 ? t.amount / avg : 1;
        return { ...t, avg, ratio };
      })
      .filter(t => (t.amount >= 1000 && t.ratio >= 1.5) || t.amount >= 2500)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3);

    // 6. Recurring transactions / subscriptions
    // Group transactions by (merchant or category or note) across DISTINCT calendar months.
    // Critical: Transactions within the SAME month (e.g. from fixed budget page + manual add transaction,
    // or multiple purchases within a single month) do NOT count as multiple recurring monthly periods.
    interface RecurringCandidate {
      name: string;
      category: string;
      lastAmount: number;
      distinctMonths: Set<string>;
      totalCount: number;
    }

    const recurringMap: Record<string, RecurringCandidate> = {};

    (allTransactions || []).forEach(t => {
      if (t.type !== 'expense') return;
      const rawName = t.merchant?.trim() || t.note?.trim() || t.category;
      if (!rawName) return;
      const key = rawName.toLowerCase();

      const d = new Date(t.date);
      if (isNaN(d.getTime())) return;
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

      if (!recurringMap[key]) {
        recurringMap[key] = {
          name: rawName,
          category: t.category,
          lastAmount: t.amount,
          distinctMonths: new Set<string>(),
          totalCount: 0
        };
      }

      recurringMap[key].distinctMonths.add(monthKey);
      recurringMap[key].totalCount += 1;
      recurringMap[key].lastAmount = t.amount;
    });

    // Only transactions that appear across at least 2 distinct calendar months are considered recurring monthly transactions
    const recurringList = Object.values(recurringMap)
      .filter(r => r.distinctMonths.size >= 2)
      .map(r => ({
        name: r.name,
        category: r.category,
        lastAmount: r.lastAmount,
        count: r.distinctMonths.size
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);

    return {
      mostExpensiveCategory,
      anomalies,
      recurringList,
      categoryVsPrev,
      categorySavings,
      totalDiffAbs,
      totalDiffPct,
      prevTotal,
      currentTotal,
      // kept for compatibility
      higherThanAverageAlerts: categoryVsPrev
    };
  }, [allTransactions, monthlyExpenses, sortedCategories, currentMonth]);

  // ----------------------------------------------------------------------
  // 3. COMPARISON WIDGET: CAR VS PUBLIC TRANSPORT
  // ----------------------------------------------------------------------
  
  const publicTransportKeywords = ['תחבורה ציבורית', 'רב קו', 'רכבת', 'אוטובוס', 'מונית', 'gettaxi', 'gett', 'קורקינט'];

  const carVsPublicTransport = useMemo(() => {
    let carTotal = 0;
    let ptTotal = 0;

    monthlyExpenses.forEach(t => {
      const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
      if (publicTransportKeywords.some(kw => str.includes(kw))) {
        ptTotal += t.amount;
      } else if (CAR_KEYWORDS.some(kw => str.includes(kw))) {
        carTotal += t.amount;
      }
    });

    const total = carTotal + ptTotal;
    return {
      carTotal,
      ptTotal,
      carPct: total > 0 ? Math.round((carTotal / total) * 100) : 0,
      ptPct: total > 0 ? Math.round((ptTotal / total) * 100) : 0,
      total
    };
  }, [monthlyExpenses]);

  // ----------------------------------------------------------------------
  // 4. COMPARISON WIDGET: RESTAURANTS VS GROCERIES / SUPERMARKET
  // ----------------------------------------------------------------------
  const restaurantKeywords = ['מסעדות', 'בילויים', 'קפה', 'וולט', 'wolt', 'תן ביס', 'משלוח', 'פאב', 'בר'];
  const groceryKeywords = ['סופר', 'מזון', 'שופרסל', 'רמי לוי', 'יוחננוף', 'קרפור', 'מכולת', 'ירקן', 'קצב'];

  const foodComparison = useMemo(() => {
    let restaurantsTotal = 0;
    let groceriesTotal = 0;

    monthlyExpenses.forEach(t => {
      const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
      if (restaurantKeywords.some(kw => str.includes(kw))) {
        restaurantsTotal += t.amount;
      } else if (groceryKeywords.some(kw => str.includes(kw))) {
        groceriesTotal += t.amount;
      }
    });

    const total = restaurantsTotal + groceriesTotal;
    const restPct = total > 0 ? Math.round((restaurantsTotal / total) * 100) : 0;
    const grocPct = total > 0 ? Math.round((groceriesTotal / total) * 100) : 0;

    return {
      restaurantsTotal,
      groceriesTotal,
      restPct,
      grocPct,
      total
    };
  }, [monthlyExpenses]);

  // ----------------------------------------------------------------------
  // 5. SUBSCRIPTIONS WIDGET (Netflix, YouTube, Spotify, AI, etc.)
  // ----------------------------------------------------------------------
  const subscriptionKeywords = ['netflix', 'נטפליקס', 'youtube', 'יוטיוב', 'spotify', 'ספוטיפיי', 'chatgpt', 'openai', 'midjourney', 'claude', 'gemini', 'apple', 'icloud', 'google one', 'סטרימינג', 'מנוי', 'דיגיטליים', 'תוכנה', 'ai'];

  const subscriptionsData = useMemo(() => {
    const list: { name: string; amount: number; date: string; category: string }[] = [];
    let total = 0;

    monthlyExpenses.forEach(t => {
      const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
      if (subscriptionKeywords.some(kw => str.includes(kw))) {
        list.push({
          name: t.merchant || t.note || t.category,
          amount: t.amount,
          date: t.date,
          category: t.category
        });
        total += t.amount;
      }
    });

    return {
      list: list.sort((a, b) => b.amount - a.amount),
      total
    };
  }, [monthlyExpenses]);

  // ----------------------------------------------------------------------
  // 6. HOME MANAGEMENT WIDGET (Electricity, Rent/Mortgage, Water, Arnona, Maintenance)
  // ----------------------------------------------------------------------
  const homeManagementData = useMemo(() => {
    // Categories strictly excluded from home expenses
    

    const isHomeRelatedCategory = (category: string) => {
      const cat = (category || '').trim();
      return !NON_HOME_CATEGORIES.has(cat);
    };

    const items = [
      { 
        key: 'rent', 
        label: 'שכר דירה / משכנתא', 
        icon: Building, 
        color: 'text-indigo-600 bg-indigo-50 border-indigo-100', 
        match: (t: any) => {
          if (!isHomeRelatedCategory(t.category)) return false;
          const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
          return ['שכר דירה', 'משכנתא', 'שכירות', 'דיור'].some(kw => str.includes(kw));
        }, 
        amount: 0 
      },
      { 
        key: 'electricity', 
        label: 'חשמל', 
        icon: Flame, 
        color: 'text-amber-600 bg-amber-50 border-amber-100', 
        match: (t: any) => {
          if (!isHomeRelatedCategory(t.category)) return false;
          const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
          return str.includes('חשמל') || str.includes('חח״י') || str.includes('חברת חשמל');
        }, 
        amount: 0 
      },
      { 
        key: 'water', 
        label: 'מים וביוב', 
        icon: Droplet, 
        color: 'text-cyan-600 bg-cyan-50 border-cyan-100', 
        match: (t: any) => {
          // CRITICAL: Must be a home related category! "סופר או מכולת" with "בקבוק מים" is NOT a home water utility!
          if (!isHomeRelatedCategory(t.category)) return false;
          const cat = (t.category || '').toLowerCase();
          const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
          const isDirectWaterCat = cat === 'מים' || cat === 'מים וביוב' || cat.includes('חשמל ומים');
          const isWaterUtility = ['תאגיד מים', 'מי אביבים', 'הגיחון', 'מי כרמל', 'מי תל אביב', 'עין נטפים', 'ביוב', 'תמי 4', 'מי עדן'].some(kw => str.includes(kw));
          const isHomeWaterNote = (cat.includes('דיור') || cat.includes('חשבונות') || cat.includes('בית') || t.isFixed) && str.includes('מים');
          return isDirectWaterCat || isWaterUtility || isHomeWaterNote;
        }, 
        amount: 0 
      },
      { 
        key: 'arnona', 
        label: 'ארנונה', 
        icon: FileText, 
        color: 'text-purple-600 bg-purple-50 border-purple-100', 
        match: (t: any) => {
          if (!isHomeRelatedCategory(t.category)) return false;
          const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
          return ['ארנונה', 'ועד בית', 'דמי ניהול', 'מסי יישוב'].some(kw => str.includes(kw));
        }, 
        amount: 0 
      },
      { 
        key: 'repairs', 
        label: 'תיקונים ואחזקה', 
        icon: Wrench, 
        color: 'text-rose-600 bg-rose-50 border-rose-100', 
        match: (t: any) => {
          if (!isHomeRelatedCategory(t.category)) return false;
          const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
          return ['תחזוקת הבית', 'אחזקת הבית', 'אינסטלטור', 'חשמלאי', 'טמבור', 'שיפוץ בית', 'עוזרת בית'].some(kw => str.includes(kw));
        }, 
        amount: 0 
      },
    ];

    monthlyExpenses.forEach(t => {
      for (const item of items) {
        if (item.match(t)) {
          item.amount += t.amount;
          break;
        }
      }
    });

    const total = items.reduce((sum, i) => sum + i.amount, 0);
    return { items, total };
  }, [monthlyExpenses]);

  // ----------------------------------------------------------------------
  // 7. CAR MAINTENANCE & ANNUAL COST WIDGET (Fuel, Repairs, Test, Insurance)
  // ----------------------------------------------------------------------
  const carExpensesBreakdown = useMemo(() => {
    const isCarRelatedCategory = (category: string) => {
      const cat = (category || '').trim();
      return !NON_CAR_CATEGORIES.has(cat);
    };

    const fuelKeywords = ['דלק', 'טעינת רכב', 'סונול', 'פז', 'דור אלון', 'ten', 'סד״ש', 'מיקה'];
    const carMaintenanceKeywords = ['מוסך', 'טיפול לרכב', 'טיפול 10000', 'טיפול 15000', 'טיפול תקופתי לרכב', 'צמיגים', 'פנצריה', 'מצבר', 'שטיפת רכב', 'חלקי חילוף לרכב', 'פחחות'];
    const testKeywords = ['טסט', 'אגרת רישוי', 'מבחן רישוי', 'מכון רישוי'];
    const insuranceKeywords = ['ביטוח רכב', 'ביטוח חובה לרכב', 'ביטוח חובה', 'ביטוח מקיף לרכב', 'ביטוח מקיף', 'צד ג לרכב', 'צד ג׳ לרכב'];

    let fuel = 0;
    let maintenance = 0;
    let test = 0;
    let insurance = 0;

    // Monthly breakdown
    monthlyExpenses.forEach(t => {
      // CRITICAL: If category is explicitly non-car (e.g. 'טיפוח ומספרה' with 'טיפול לשיער'), ignore it!
      if (!isCarRelatedCategory(t.category)) return;

      const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
      const isCarCategory = t.category === 'דלק / תחבורה' || t.category === 'טיפול לרכב / טסט' || t.category === 'רכב' || t.category === 'רכב, תחבורה וניידות';

      if (fuelKeywords.some(kw => str.includes(kw))) {
        fuel += t.amount;
      } else if (testKeywords.some(kw => str.includes(kw))) {
        test += t.amount;
      } else if (insuranceKeywords.some(kw => str.includes(kw)) || (isCarCategory && str.includes('ביטוח'))) {
        insurance += t.amount;
      } else if (carMaintenanceKeywords.some(kw => str.includes(kw)) || (isCarCategory && (str.includes('טיפול') || str.includes('מוסך') || str.includes('תיקון')))) {
        maintenance += t.amount;
      } else if (isCarCategory) {
        maintenance += t.amount;
      }
    });

    // Annual (Current Year) car expenses
    let annualCarTotal = 0;
    (allTransactions || []).forEach(t => {
      if (t.type !== 'expense') return;
      const td = new Date(t.date);
      if (td.getFullYear() !== currentYear) return;
      const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
      if (CAR_KEYWORDS.some(kw => str.includes(kw))) {
        annualCarTotal += t.amount;
      }
    });

    return {
      fuel,
      maintenance,
      test,
      insurance,
      monthlyTotal: fuel + maintenance + test + insurance,
      annualCarTotal
    };
  }, [allTransactions, currentYear, monthlyExpenses]);

  // ----------------------------------------------------------------------
  // Yearly Data (Robust Date Parsing supporting ISO, YYYY-MM-DD and DD/MM/YYYY)
  // ----------------------------------------------------------------------
  const parseTxDate = (dateVal: any): { year: number; month: number } | null => {
    if (!dateVal) return null;
    if (typeof dateVal === 'string') {
      const trimmed = dateVal.trim();
      // Case 1: ISO or YYYY-MM-DD format (starts with 4 digits year)
      const matchYmd = trimmed.match(/^(\d{4})[-/.](\d{1,2})/);
      if (matchYmd) {
        const y = parseInt(matchYmd[1], 10);
        const m = parseInt(matchYmd[2], 10) - 1;
        if (!isNaN(y) && !isNaN(m) && m >= 0 && m <= 11) return { year: y, month: m };
      }
      // Case 2: Israeli DD/MM/YYYY format
      const matchDmy = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
      if (matchDmy) {
        const m = parseInt(matchDmy[2], 10) - 1;
        const y = parseInt(matchDmy[3], 10);
        if (!isNaN(y) && !isNaN(m) && m >= 0 && m <= 11) return { year: y, month: m };
      }
    }
    const d = new Date(dateVal);
    if (!isNaN(d.getTime())) {
      return { year: d.getFullYear(), month: d.getMonth() };
    }
    return null;
  };

  // Find all distinct years available in transactions
  const availableYears = useMemo(() => {
    const yearsSet = new Set<number>();
    yearsSet.add(new Date().getFullYear());
    yearsSet.add(currentMonth.getFullYear());
    (allTransactions || []).forEach(t => {
      const parsed = parseTxDate(t.date);
      if (parsed) yearsSet.add(parsed.year);
    });
    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [allTransactions, currentMonth]);

  const yearlyData = useMemo(() => {
    const data = Array.from({ length: 12 }, (_, i) => ({ month: i, income: 0, expense: 0 }));
    (allTransactions || []).forEach(t => {
      const parsed = parseTxDate(t.date);
      if (parsed && parsed.year === currentYear) {
        const amt = Number(t.amount) || 0;
        if (t.type === 'income') data[parsed.month].income += amt;
        if (t.type === 'expense') data[parsed.month].expense += amt;
      }
    });
    return data;
  }, [allTransactions, currentYear]);

  const yearlySummary = useMemo(() => {
    const totalIncome = yearlyData.reduce((s, d) => s + d.income, 0);
    const totalExpense = yearlyData.reduce((s, d) => s + d.expense, 0);
    const incomeMonthsCount = yearlyData.filter(d => d.income > 0).length;
    const expenseMonthsCount = yearlyData.filter(d => d.expense > 0).length;
    const avgIncome = incomeMonthsCount > 0 ? Math.round(totalIncome / incomeMonthsCount) : 0;
    const avgExpense = expenseMonthsCount > 0 ? Math.round(totalExpense / expenseMonthsCount) : 0;
    return {
      totalIncome,
      totalExpense,
      incomeMonthsCount,
      expenseMonthsCount,
      avgIncome,
      avgExpense
    };
  }, [yearlyData]);

  const maxYearlyAmount = Math.max(...yearlyData.map(d => Math.max(d.income, d.expense)), 1);

  // Payment Methods Breakdown (Current month vs Previous month)
  const prevMonthDate = new Date(currentMonth);
  prevMonthDate.setMonth(prevMonthDate.getMonth() - 1);

  const prevMonthTransactions = (allTransactions || []).filter(t => {
    const d = new Date(t.date);
    return d.getMonth() === prevMonthDate.getMonth() && d.getFullYear() === prevMonthDate.getFullYear();
  });

  const paymentMethodsMap: Record<string, {
    key: string;
    displayName: string;
    last4?: string;
    currentAmount: number;
    currentCount: number;
    prevAmount: number;
  }> = {};

  (paymentCards || []).forEach(c => {
    const key = `${c.name} *${c.last4}`;
    paymentMethodsMap[key] = {
      key,
      displayName: c.name,
      last4: c.last4,
      currentAmount: 0,
      currentCount: 0,
      prevAmount: 0
    };
  });

  monthlyExpenses.forEach(t => {
    const method = t.paymentMethod || 'אחר';
    if (!paymentMethodsMap[method]) {
      paymentMethodsMap[method] = {
        key: method,
        displayName: method,
        last4: t.cardLast4,
        currentAmount: 0,
        currentCount: 0,
        prevAmount: 0
      };
    }
    paymentMethodsMap[method].currentAmount += t.amount;
    paymentMethodsMap[method].currentCount += 1;
  });

  prevMonthTransactions.filter(t => t.type === 'expense').forEach(t => {
    const method = t.paymentMethod || 'אחר';
    if (!paymentMethodsMap[method]) {
      paymentMethodsMap[method] = {
        key: method,
        displayName: method,
        last4: t.cardLast4,
        currentAmount: 0,
        currentCount: 0,
        prevAmount: 0
      };
    }
    paymentMethodsMap[method].prevAmount += t.amount;
  });

  const paymentMethodsList = Object.values(paymentMethodsMap)
    .filter(m => m.currentAmount > 0)
    .sort((a, b) => b.currentAmount - a.currentAmount);

  const hoveredCategoryData = chartSortedCategories.find(c => c.name === hoveredSlice);

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-6 pb-24 md:pb-8 animate-in fade-in slide-in-from-bottom-4 duration-500 tabular-nums">
      {/* Unified Header */}
      <UnifiedHeader
        title="דוחות וניתוחים"
        subtitle="ניתוח מעמיק של התפלגות הוצאות והכנסות"
        icon={<PieChart className="text-blue-600 shrink-0" size={20} />}
        action={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setViewMode('categories');
                analyticsLayout.setIsEditMode((v) => !v);
              }}
              className={`c2s-btn-tap hidden sm:inline-flex min-h-[44px] items-center gap-1.5 px-3 py-2 rounded-xl font-bold text-xs transition-all cursor-pointer whitespace-nowrap ${
                analyticsLayout.isEditMode
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200/80 text-slate-800'
              }`}
              title="עריכת מיקום הווידג׳טים בניתוח"
            >
              <Pencil size={15} />
              <span>{analyticsLayout.isEditMode ? 'סיום עריכה' : 'סדר מיקום'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('categories');
                analyticsLayout.setIsAddModalOpen(true);
              }}
              className="c2s-btn-tap min-w-[44px] min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white px-3 sm:px-3.5 py-2 rounded-xl font-bold text-xs sm:text-sm shadow-sm transition-all cursor-pointer whitespace-nowrap focus-visible:ring-2 focus-visible:ring-blue-500/40 outline-none"
              title="הוספת ווידג׳ט או בחירת פריסט"
              aria-label="הוספת ווידג׳ט מידע"
            >
              <Plus size={18} className="shrink-0 stroke-[2.5]" />
              <span className="hidden sm:inline">ווידג׳ט</span>
            </button>
          </div>
        }
        controls={
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
            {/* Month Navigator below header */}
            <div className="flex items-center bg-white border border-slate-200/90 rounded-2xl p-1 shrink-0 shadow-[var(--c2s-shadow-xs)]">
              <button onClick={handlePrevMonth} className="min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] inline-flex items-center justify-center rounded-xl hover:bg-slate-100 transition-colors text-slate-600 cursor-pointer c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40" title="חודש קודם" aria-label="חודש קודם">
                <ChevronRight size={16} />
              </button>
              <div className="flex flex-col items-center min-w-[70px] sm:min-w-[105px] px-1.5 sm:px-2 select-none">
                <span className="text-xs sm:text-sm font-black tracking-wide text-slate-800 whitespace-nowrap tabular-nums">
                  {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}
                </span>
              </div>
              <button onClick={handleNextMonth} className="min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] inline-flex items-center justify-center rounded-xl hover:bg-slate-100 transition-colors text-slate-600 cursor-pointer c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40" title="חודש הבא" aria-label="חודש הבא">
                <ChevronLeft size={16} />
              </button>
            </div>

            {/* View Mode Toggle */}
            <div className="flex bg-white border border-slate-200/90 p-1 rounded-2xl shrink-0 shadow-[var(--c2s-shadow-xs)]">
              <button 
                onClick={() => setViewMode('categories')}
                className={`min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition-all cursor-pointer c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${viewMode === 'categories' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                קטגוריות
              </button>
              <button 
                onClick={() => setViewMode('weekly')}
                className={`min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition-all cursor-pointer c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${viewMode === 'weekly' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                שבועי
              </button>
              <button 
                onClick={() => setViewMode('yearly')}
                className={`min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition-all cursor-pointer c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${viewMode === 'yearly' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                שנתי
              </button>
            </div>
          </div>
        }
      />

      {/* CATEGORIES VIEW */}
      {viewMode === 'categories' && (
        <div className="space-y-6">
          <WidgetPresetBar layout={analyticsLayout} />

          <div className="grid grid-cols-12 gap-6 items-stretch">
            {analyticsLayout.visibleWidgets.map((widgetConfig, widgetIndex) => {
              const renderAnalyticWidget = (): React.ReactNode => {
                switch (widgetConfig.id) {
                  case 'donut_categories':
                    return (
          <div className="bg-white border border-slate-200/80 p-4 sm:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] flex flex-col items-center">
            <div className="flex flex-row items-center justify-between w-full mb-8 gap-3">
              <h2 className="text-base sm:text-xl font-black text-slate-800 tracking-tight flex items-center">
                {chartCategoryType === 'expense' ? (
                  <>
                    <TrendingDown className="ml-2 text-rose-500" /> חלוקת הוצאות חודשית
                  </>
                ) : (
                  <>
                    <TrendingUp className="ml-2 text-emerald-600" /> חלוקת הכנסות חודשית
                  </>
                )}
              </h2>

              <button
                onClick={() => {
                  setChartCategoryType(prev => (prev === 'expense' ? 'income' : 'expense'));
                  setHoveredSlice(null);
                  setExpandedCategory(null);
                }}
                className={`flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-black transition-all shadow-xs cursor-pointer border c2s-btn-tap shrink-0 ${
                  chartCategoryType === 'expense'
                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-200 shadow-emerald-500/10'
                    : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border-rose-200 shadow-rose-500/10'
                }`}
              >
                {chartCategoryType === 'expense' ? (
                  <>
                    <TrendingUp size={16} className="text-emerald-600" />
                    <span>עוגת הכנסות</span>
                  </>
                ) : (
                  <>
                    <TrendingDown size={16} className="text-rose-500" />
                    <span>חזרה להוצאות</span>
                  </>
                )}
              </button>
            </div>
            
            {chartSortedCategories.length > 0 ? (
              <div className="flex flex-col md:flex-row items-center justify-center gap-12 w-full">
                {/* Interactive SVG Pie Chart */}
                <div className="w-56 h-56 sm:w-60 sm:h-60 relative animate-in zoom-in duration-700 group shrink-0">
                  <svg 
                    viewBox="-1.15 -1.15 2.3 2.3" 
                    className="w-full h-full transform -rotate-90 overflow-visible"
                    style={{ overflow: 'visible' }}
                  >
                    {renderPieSlices()}
                  </svg>
                  {/* Donut hole overlay */}
                  <div className="absolute inset-0 m-auto w-32 h-32 bg-white rounded-full flex flex-col items-center justify-center shadow-sm pointer-events-none transition-all">
                    <span className="text-[11px] font-bold text-slate-500 text-center px-2 truncate max-w-[100px]">
                      {hoveredCategoryData ? hoveredCategoryData.name : (chartCategoryType === 'expense' ? 'סה״כ הוצאות' : 'סה״כ הכנסות')}
                    </span>
                    <span className={`text-lg sm:text-xl font-black mt-0.5 tabular-nums ${chartCategoryType === 'expense' ? 'text-slate-800' : 'text-emerald-600'}`} dir="ltr">
                      ₪{(hoveredCategoryData ? hoveredCategoryData.amount : activeTotalAmount).toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Legend with Fill Bars */}
                <div className="flex-1 space-y-4 w-full">
                  {chartDisplayedCategories.map((cat) => (
                    <div 
                      key={cat.name} 
                      className="group"
                      onMouseEnter={() => setHoveredSlice(cat.name)}
                      onMouseLeave={() => setHoveredSlice(null)}
                    >
                      <div 
                        className="flex items-center justify-between mb-1 cursor-pointer hover:bg-slate-50 px-1.5 py-2 min-h-[44px] rounded-xl transition-colors"
                        onClick={() => setExpandedCategory(expandedCategory === cat.name ? null : cat.name)}
                      >
                        <div className="flex items-center">
                          <div className="w-3 h-3 rounded-full ml-2 shrink-0" style={{ backgroundColor: activeColors[chartSortedCategories.indexOf(cat) % activeColors.length] }}></div>
                          <span className={`text-sm font-bold transition-colors flex items-center ${hoveredSlice === cat.name ? 'text-blue-600' : 'text-slate-700'}`}>
                            {cat.name}
                            {expandedCategory === cat.name ? <ChevronUp size={14} className="ml-1 text-slate-400" /> : <ChevronDown size={14} className="ml-1 text-slate-400" />}
                          </span>
                        </div>
                        <div className="text-left shrink-0 tabular-nums" dir="ltr">
                          <span className="text-sm font-bold text-slate-800 ml-1">₪{cat.amount.toLocaleString()}</span>
                          <span className="text-xs font-medium text-slate-400">({cat.percentage.toFixed(0)}%)</span>
                        </div>
                      </div>
                      {/* Fill bar */}
                      <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden mb-2">
                        <div 
                          className="h-full rounded-full transition-all duration-500" 
                          style={{ 
                            width: `${cat.percentage}%`,
                            backgroundColor: activeColors[chartSortedCategories.indexOf(cat) % activeColors.length]
                          }} 
                        />
                      </div>
                      {/* Drill Down */}
                      {expandedCategory === cat.name && (
                        <div className="mt-2 pr-3 border-r-2 border-slate-200 space-y-1.5 mb-4">
                          {activeTransactions.filter(t => t.category === cat.name)
                            .map(t => (
                            <div key={t.id} className="flex justify-between items-center text-xs p-2.5 bg-slate-50 hover:bg-slate-100/80 rounded-xl transition-colors group">
                              <div className="flex-1 min-w-0 pr-1">
                                <p className="font-bold text-slate-800 truncate text-xs">
                                  {t.note || t.merchant || t.category}
                                </p>
                                <p className="text-[10px] text-slate-400 mt-0.5">
                                  {new Date(t.date).toLocaleDateString('he-IL')} {t.paymentMethod ? `• ${t.paymentMethod}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 mr-2">
                                <span className={`font-bold text-xs tabular-nums ${chartCategoryType === 'expense' ? 'text-rose-600' : 'text-emerald-600'}`} dir="ltr">
                                  {chartCategoryType === 'income' ? '+' : ''}₪{t.amount.toLocaleString()}
                                </span>
                                <div className="flex items-center gap-1 border-r border-slate-200 pr-1.5">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingTx(t);
                                      setIsModalOpen(true);
                                    }}
                                    className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors c2s-btn-tap cursor-pointer"
                                    title="ערוך תנועה / שנה קטגוריה"
                                    aria-label="ערוך תנועה"
                                  >
                                    <Edit2 size={13} />
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      promptDeleteTransaction(t);
                                    }}
                                    className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors c2s-btn-tap cursor-pointer"
                                    title="מחק תנועה"
                                    aria-label="מחק תנועה"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  
                  {chartSortedCategories.length > 5 && (
                    <button 
                      onClick={() => setShowAllCategories(!showAllCategories)}
                      className="w-full min-h-[44px] py-2 mt-4 text-sm font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-xl transition-colors flex items-center justify-center c2s-btn-tap cursor-pointer"
                    >
                      {showAllCategories ? 'הצג פחות' : 'הצג את כל הקטגוריות'}
                      {showAllCategories ? <ChevronUp size={16} className="mr-1" /> : <ChevronDown size={16} className="mr-1" />}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="h-48 flex items-center justify-center text-slate-400 font-medium">
                {chartCategoryType === 'expense' ? 'אין הוצאות בחודש זה.' : 'אין הכנסות בחודש זה.'}
              </div>
            )}
          </div>
                    );
                  case 'category_trend_comparison':
                    return (
          <div className="bg-white border border-slate-200 p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                  <BarChart3 className="text-blue-600" size={22} />
                  <span>השוואת הוצאות לפי קטגוריה נבחרת</span>
                </h3>
              </div>

              {/* Timeframe switch */}
              <div className="flex bg-slate-100 p-1 rounded-xl self-start sm:self-auto shrink-0">
                <button
                  onClick={() => setCategoryComparisonTimeframe('3m')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer c2s-btn-tap ${categoryComparisonTimeframe === '3m' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  3 חודשים אחרונים
                </button>
                <button
                  onClick={() => setCategoryComparisonTimeframe('1y')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer c2s-btn-tap ${categoryComparisonTimeframe === '1y' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  שנה אחורה
                </button>
              </div>
            </div>

            {/* Category Selector Pill Row */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2 hide-scrollbar">
              <span className="text-xs font-bold text-slate-400 shrink-0 ml-1">בחר קטגוריה:</span>
              {allCategoriesList.map(cat => {
                const isSelected = selectedWidgetCategory === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setSelectedWidgetCategory(cat)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border shrink-0 cursor-pointer c2s-btn-tap ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/20'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/70'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            {/* CHART DISPLAY AREA */}
            {categoryComparisonTimeframe === '3m' ? (
              /* 3-MONTHS BAR / STICK CHART WITH HIGHEST / LOWEST BADGES */
              <div className="bg-slate-50/70 border border-slate-100 rounded-2xl p-4 md:p-6">
                <div className="flex justify-between items-center mb-6">
                  <div className="text-xs font-bold text-slate-500">
                    קטגוריה: <span className="text-slate-800 font-extrabold">{selectedWidgetCategory}</span>
                  </div>
                  <div className="text-xs font-bold text-slate-400">
                    ממוצע חודשי: <span className="text-blue-600 font-black">₪{Math.round(amounts3M.reduce((a, b) => a + b, 0) / 3).toLocaleString()}</span>
                  </div>
                </div>

                <div className="flex items-end justify-around gap-4 h-48 border-b border-slate-200 pb-3 relative pt-10" dir="ltr">
                  {comparison3Months.map((item, idx) => {
                    const isMax = hasMultipleDifferent3M && item.amount === max3MVal;
                    const isMin = hasMultipleDifferent3M && item.amount === min3MVal;
                    const heightPct = max3MVal > 0 
                      ? Math.max(14, Math.round((item.amount / max3MVal) * 80)) 
                      : 0;

                    return (
                      <div key={idx} className="flex-1 flex flex-col items-center justify-end h-full relative group max-w-[120px]">
                        {/* Highest / Lowest Badge */}
                        {isMax && (
                          <span className="absolute -top-7 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 border border-rose-200 shadow-sm animate-pulse whitespace-nowrap">
                            הכי גבוה 📈
                          </span>
                        )}
                        {isMin && (
                          <span className="absolute -top-7 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700 border border-emerald-200 shadow-sm whitespace-nowrap">
                            הכי נמוך 📉
                          </span>
                        )}

                        {/* Amount */}
                        <span className={`text-xs font-black mb-2 tracking-tight whitespace-nowrap ${isMax ? 'text-rose-600' : isMin ? 'text-emerald-600' : 'text-slate-700'}`} dir="ltr">
                          ₪{item.amount.toLocaleString()}
                        </span>

                        {/* Bar stick */}
                        <div 
                          className={`w-full max-w-[42px] rounded-t-xl transition-all duration-700 shadow-sm ${
                            isMax 
                              ? 'bg-gradient-to-t from-rose-500 to-rose-400 ring-2 ring-rose-200' 
                              : isMin 
                              ? 'bg-gradient-to-t from-emerald-500 to-emerald-400 ring-2 ring-emerald-200' 
                              : 'bg-gradient-to-t from-blue-500 to-blue-400 hover:from-blue-600 hover:to-blue-500'
                          }`}
                          style={{ 
                            height: item.amount > 0 ? `${heightPct}%` : '6px',
                          }}
                        />

                        {/* Month Label */}
                        <span className="text-xs font-bold text-slate-600 mt-2 whitespace-nowrap">
                          {item.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* 1 YEAR (ROLLING 12 MONTHS) LINE + STICK CHART */
              <div className="bg-slate-50/70 border border-slate-100 rounded-2xl p-4 md:p-6 space-y-4">
                <div className="flex justify-between items-center mb-2">
                  <div className="text-xs font-bold text-slate-500">
                    <span className="text-slate-800 font-extrabold">{selectedWidgetCategory}</span> ({comparison1Year[0]?.label} - {comparison1Year[comparison1Year.length - 1]?.label})
                  </div>
                  <div className="text-xs font-bold text-slate-400">
                    סה״כ:{' '}
                    <span className="text-blue-600 font-black">
                      ₪{comparison1Year.reduce((s, i) => s + i.amount, 0).toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Scrollable Container so the graph is spacious and readable on mobile */}
                <div className="overflow-x-auto hide-scrollbar pb-2" dir="ltr">
                  <div className="min-w-[580px] md:min-w-full">
                    {(() => {
                      const maxYtd = Math.max(...comparison1Year.map(d => d.amount), 1);
                      const n = comparison1Year.length;
                      if (n === 0) return null;

                      const svgWidth = Math.max(580, n * 55);
                      const svgHeight = 220;
                      const paddingTop = 35;
                      const paddingBottom = 40;
                      const chartAreaHeight = svgHeight - paddingTop - paddingBottom;

                      // Compute exact slot coordinates for each month
                      const stepX = svgWidth / n;
                      const points = comparison1Year.map((item, idx) => {
                        const cx = idx * stepX + stepX / 2;
                        const barHeight = item.amount > 0 
                          ? Math.max(12, (item.amount / maxYtd) * chartAreaHeight) 
                          : 4;
                        const cy = (svgHeight - paddingBottom) - (item.amount / maxYtd) * chartAreaHeight;
                        const barY = (svgHeight - paddingBottom) - barHeight;
                        return {
                          cx,
                          cy,
                          barY,
                          barHeight,
                          amount: item.amount,
                          label: item.label
                        };
                      });

                      const pathString = points.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${p.cx} ${p.cy}`, '');

                      return (
                        <svg 
                          viewBox={`0 0 ${svgWidth} ${svgHeight}`} 
                          className="w-full h-56 md:h-64 overflow-visible"
                        >
                          <defs>
                            {/* Gradient for prominent columns */}
                            <linearGradient id="ytdBarGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#3b82f6" />
                              <stop offset="100%" stopColor="#1d4ed8" />
                            </linearGradient>
                            {/* Pale gradient under trend line */}
                            <linearGradient id="ytdPaleLineArea" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#93c5fd" stopOpacity="0.25" />
                              <stop offset="100%" stopColor="#93c5fd" stopOpacity="0.0" />
                            </linearGradient>
                          </defs>

                          {/* Subtle grid lines */}
                          <line 
                            x1="0" 
                            y1={svgHeight - paddingBottom} 
                            x2={svgWidth} 
                            y2={svgHeight - paddingBottom} 
                            stroke="#e2e8f0" 
                            strokeWidth="1.5" 
                          />
                          <line 
                            x1="0" 
                            y1={paddingTop + chartAreaHeight * 0.5} 
                            x2={svgWidth} 
                            y2={paddingTop + chartAreaHeight * 0.5} 
                            stroke="#f1f5f9" 
                            strokeWidth="1" 
                            strokeDasharray="4 4" 
                          />

                          {/* 1. PROMINENT COLUMNS (עמודות בולטות ומסונכרנות) */}
                          {points.map((p, idx) => {
                            const barWidth = Math.min(32, stepX * 0.5);
                            return (
                              <g key={`bar-${idx}`} className="group cursor-pointer">
                                <rect
                                  x={p.cx - barWidth / 2}
                                  y={p.barY}
                                  width={barWidth}
                                  height={p.barHeight}
                                  rx={barWidth / 3}
                                  fill="url(#ytdBarGrad)"
                                  className="transition-all duration-300 hover:brightness-110 shadow-sm"
                                  opacity={p.amount > 0 ? "0.9" : "0.2"}
                                />
                                {/* Value label above column */}
                                <text
                                  x={p.cx}
                                  y={p.barY - 7}
                                  textAnchor="middle"
                                  className="text-[11px] font-black fill-slate-700"
                                >
                                  {p.amount > 0 ? `₪${p.amount.toLocaleString()}` : '₪0'}
                                </text>
                                {/* Month label below base line */}
                                <text
                                  x={p.cx}
                                  y={svgHeight - paddingBottom + 18}
                                  textAnchor="middle"
                                  className="text-[11px] font-bold fill-slate-500"
                                >
                                  {p.label}
                                </text>
                              </g>
                            );
                          })}

                          {/* 2. PALE TREND SHADING UNDER LINE */}
                          {n > 1 && (
                            <path
                              d={`${pathString} L ${points[points.length - 1].cx} ${svgHeight - paddingBottom} L ${points[0].cx} ${svgHeight - paddingBottom} Z`}
                              fill="url(#ytdPaleLineArea)"
                              pointerEvents="none"
                            />
                          )}

                          {/* 3. PALE TREND LINE (קו חיוור יותר שמדגיש את המגמה) */}
                          {n > 1 && (
                            <path
                              d={pathString}
                              fill="none"
                              stroke="#60a5fa"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeDasharray="5 3"
                              className="opacity-70"
                              pointerEvents="none"
                            />
                          )}

                          {/* 4. PALE TREND DOTS AT EXACT TOP OF COLUMNS */}
                          {points.map((p, idx) => (
                            <g key={`dot-${idx}`} pointerEvents="none">
                              <circle
                                cx={p.cx}
                                cy={p.cy}
                                r="4"
                                fill="#ffffff"
                                stroke="#3b82f6"
                                strokeWidth="2"
                                className="opacity-80"
                              />
                            </g>
                          ))}
                        </svg>
                      );
                    })()}
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 px-1 pt-1">
                  <span>עמודות מציגות סכום מדויק • קו מקווקו מדגיש מגמת עלייה / ירידה שנתית</span>
                  <span className="md:hidden">← גלול לצפייה בכל החודשים →</span>
                </div>
              </div>
            )}
          </div>
                    );
                  case 'car_management':
                    return (
          <div className="bg-white border border-slate-200 p-4 md:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Car className="text-blue-600" size={20} />
                <h3 className="font-bold text-slate-800 text-base">ניהול והחזקת רכב</h3>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-3 text-xs font-bold">
                  <div>
                    <span className="text-slate-400 block text-[10px]">החודש:</span>
                    <span className="text-blue-600 font-black text-sm" dir="ltr">₪{carExpensesBreakdown.monthlyTotal.toLocaleString()}</span>
                  </div>
                  <div className="border-r border-slate-200 pr-3 hidden sm:block">
                    <span className="text-slate-400 block text-[10px]">שנתי ({currentYear}):</span>
                    <span className="text-slate-800 font-black text-sm" dir="ltr">₪{carExpensesBreakdown.annualCarTotal.toLocaleString()}</span>
                  </div>
                </div>
                <button
                  onClick={toggleCarMinimized}
                  className="min-w-[40px] min-h-[40px] px-2 justify-center hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-700 transition-colors flex items-center gap-1 text-xs font-bold border border-slate-200/60 cursor-pointer c2s-btn-tap"
                  title={isCarMinimized ? "הצג חלונית" : "מזער חלונית"}
                >
                  <span className="hidden sm:inline">{isCarMinimized ? 'הצג' : 'מזער'}</span>
                  {isCarMinimized ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                </button>
              </div>
            </div>

            {!isCarMinimized && (
              <>
                {/* Expenses Cards */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="p-3 bg-slate-50 border border-slate-200/70 rounded-2xl">
                    <span className="text-[11px] font-bold text-slate-500 block mb-1">⛽ דלק וטעינה</span>
                    <span className="text-base font-black text-slate-800" dir="ltr">₪{carExpensesBreakdown.fuel.toLocaleString()}</span>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200/70 rounded-2xl">
                    <span className="text-[11px] font-bold text-slate-500 block mb-1">🔧 מוסך וטיפולים</span>
                    <span className="text-base font-black text-slate-800" dir="ltr">₪{carExpensesBreakdown.maintenance.toLocaleString()}</span>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200/70 rounded-2xl">
                    <span className="text-[11px] font-bold text-slate-500 block mb-1">📋 טסט ואגרת רישוי</span>
                    <span className="text-base font-black text-slate-800" dir="ltr">₪{carExpensesBreakdown.test.toLocaleString()}</span>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200/70 rounded-2xl">
                    <span className="text-[11px] font-bold text-slate-500 block mb-1">🛡️ ביטוח חובה ומקיף</span>
                    <span className="text-base font-black text-slate-800" dir="ltr">₪{carExpensesBreakdown.insurance.toLocaleString()}</span>
                  </div>
                </div>

                {/* Reminders */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  {/* Test Reminder Date */}
                  <div className="p-4 bg-blue-50/60 border border-blue-200/80 rounded-2xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-blue-900 flex items-center gap-1.5">
                        <Clock size={16} className="text-blue-600" />
                        תאריך חידוש טסט שנתי
                      </span>
                      {testReminderDate && (
                        <span className="text-[10px] font-bold bg-blue-200/70 text-blue-800 px-2 py-0.5 rounded-full">
                          רשום במערכת
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        value={testReminderDate}
                        onChange={(e) => handleSaveCarTest(e.target.value)}
                        className="w-full text-xs bg-white border border-blue-200 rounded-xl px-3 py-2 text-slate-700 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  {/* Insurance Reminder Date */}
                  <div className="p-4 bg-indigo-50/60 border border-indigo-200/80 rounded-2xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-indigo-900 flex items-center gap-1.5">
                        <ShieldCheck size={16} className="text-indigo-600" />
                        תאריך חידוש ביטוח רכב
                      </span>
                      {insuranceReminderDate && (
                        <span className="text-[10px] font-bold bg-indigo-200/70 text-indigo-800 px-2 py-0.5 rounded-full">
                          רשום במערכת
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        value={insuranceReminderDate}
                        onChange={(e) => handleSaveCarInsurance(e.target.value)}
                        className="w-full text-xs bg-white border border-indigo-200 rounded-xl px-3 py-2 text-slate-700 font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
                    );
                  case 'home_management':
                    return (
          <div className="bg-white border border-slate-200 p-4 md:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Home className="text-indigo-600" size={20} />
                <h3 className="font-bold text-slate-800 text-base">ניהול הבית והוצאות מגורים</h3>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-left">
                  <span className="text-[10px] text-slate-400 font-bold block">סה״כ דיור</span>
                  <span className="text-sm md:text-base font-black text-indigo-600" dir="ltr">
                    ₪{homeManagementData.total.toLocaleString()}
                  </span>
                </div>
                <button
                  onClick={toggleHomeMinimized}
                  className="min-w-[40px] min-h-[40px] px-2 justify-center hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-700 transition-colors flex items-center gap-1 text-xs font-bold border border-slate-200/60 cursor-pointer c2s-btn-tap"
                  title={isHomeMinimized ? "הצג חלונית" : "מזער חלונית"}
                >
                  <span className="hidden sm:inline">{isHomeMinimized ? 'הצג' : 'מזער'}</span>
                  {isHomeMinimized ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                </button>
              </div>
            </div>

            {!isHomeMinimized && (
              <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {homeManagementData.items.map((item) => {
                  const IconComponent = item.icon;
                  return (
                    <div key={item.key} className={`p-3 rounded-2xl border ${item.color} flex flex-col justify-between`}>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-slate-700 truncate">{item.label}</span>
                        <IconComponent size={16} className="shrink-0" />
                      </div>
                      <div>
                        <p className="text-base font-black text-slate-800" dir="ltr">
                          ₪{item.amount.toLocaleString()}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {homeManagementData.total > 0 ? `${Math.round((item.amount / homeManagementData.total) * 100)}% מסך הדיור` : '0%'}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
                    );
                  case 'digital_subscriptions':
                    return (
          <div className="bg-white border border-slate-200 p-4 md:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Tv className="text-purple-600" size={20} />
                <h3 className="font-bold text-slate-800 text-base">מנויים דיגיטליים וסטרימינג</h3>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-left">
                  <span className="text-[10px] text-slate-400 font-bold block">סה״כ מנויים</span>
                  <span className="text-sm md:text-base font-black text-purple-600" dir="ltr">
                    ₪{subscriptionsData.total.toLocaleString()}
                  </span>
                </div>
                <button
                  onClick={toggleSubsMinimized}
                  className="min-w-[40px] min-h-[40px] px-2 justify-center hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-700 transition-colors flex items-center gap-1 text-xs font-bold border border-slate-200/60 cursor-pointer c2s-btn-tap"
                  title={isSubsMinimized ? "הצג חלונית" : "מזער חלונית"}
                >
                  <span className="hidden sm:inline">{isSubsMinimized ? 'הצג' : 'מזער'}</span>
                  {isSubsMinimized ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                </button>
              </div>
            </div>

            {!isSubsMinimized && (
              <>
                {subscriptionsData.list.length === 0 ? (
                  <div className="text-center py-6 bg-slate-50 rounded-2xl border border-slate-100 text-slate-400 text-xs">
                    לא זוהו מנויי סטרימינג או בינה מלאכותית בחודש זה.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {subscriptionsData.list.map((sub, idx) => (
                      <div key={idx} className="p-3 bg-purple-50/40 hover:bg-purple-50 border border-purple-100 rounded-2xl flex items-center justify-between transition-colors">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center shrink-0">
                            <Cpu size={16} />
                          </div>
                          <div className="truncate">
                            <p className="font-bold text-xs text-slate-800 truncate">{sub.name}</p>
                            <p className="text-[10px] text-slate-400">{new Date(sub.date).toLocaleDateString('he-IL')}</p>
                          </div>
                        </div>
                        <span className="font-black text-purple-700 text-sm whitespace-nowrap" dir="ltr">
                          ₪{sub.amount.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
                    );
                  case 'smart_insights_trio':
                    return (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Box A: Month-over-Month Insights */}
            <div className="bg-gradient-to-br from-amber-50/60 to-white border border-amber-200/80 p-5 rounded-3xl shadow-[var(--c2s-shadow-sm)] flex flex-col gap-3">
              <div className="flex items-center gap-2 text-amber-700">
                <Lightbulb size={20} className="text-amber-500" />
                <h4 className="font-bold text-sm">השוואה לחודש קודם</h4>
              </div>

              {/* Total vs prev month */}
              {insightsData.prevTotal > 0 && (
                <div className={`p-3 rounded-2xl border text-xs space-y-0.5 ${insightsData.totalDiffAbs > 0 ? 'bg-rose-50/80 border-rose-200' : 'bg-emerald-50/80 border-emerald-200'}`}>
                  <div className="flex items-center justify-between font-bold">
                    <span className="text-slate-700">סה״כ הוצאות חודש זה</span>
                    <span className={insightsData.totalDiffAbs > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                      {insightsData.totalDiffAbs > 0 ? '+' : ''}₪{insightsData.totalDiffAbs.toLocaleString()} ({insightsData.totalDiffPct > 0 ? '+' : ''}{insightsData.totalDiffPct}%)
                    </span>
                  </div>
                  <p className="text-slate-500">
                    החודש <strong className="text-slate-800">₪{insightsData.currentTotal.toLocaleString()}</strong> לעומת ₪{insightsData.prevTotal.toLocaleString()} בחודש הקודם
                  </p>
                </div>
              )}

              {/* Categories with overspend vs prev month */}
              {insightsData.categoryVsPrev.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">קטגוריות שעלו מחודש קודם</p>
                  {insightsData.categoryVsPrev.slice(0, 3).map((item, idx) => (
                    <div key={idx} className="p-2.5 bg-white border border-amber-100 rounded-xl text-xs flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 truncate">{item.category}</p>
                        {item.prev > 0 ? (
                          <p className="text-slate-400">לפני: ₪{item.prev.toLocaleString()} → עכשיו: ₪{item.current.toLocaleString()}</p>
                        ) : (
                          <p className="text-slate-400">קטגוריה חדשה החודש</p>
                        )}
                      </div>
                      <span className="shrink-0 bg-rose-50 text-rose-600 font-black px-2 py-0.5 rounded-lg whitespace-nowrap">
                        +₪{item.diffAbs.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Categories with savings vs prev month */}
              {insightsData.categorySavings.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">חיסכון לעומת חודש קודם</p>
                  {insightsData.categorySavings.slice(0, 2).map((item, idx) => (
                    <div key={idx} className="p-2.5 bg-white border border-emerald-100 rounded-xl text-xs flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 truncate">{item.category}</p>
                        <p className="text-slate-400">לפני: ₪{item.prev.toLocaleString()} → עכשיו: ₪{item.current.toLocaleString()}</p>
                      </div>
                      <span className="shrink-0 bg-emerald-50 text-emerald-600 font-black px-2 py-0.5 rounded-lg whitespace-nowrap">
                        -₪{item.savedAbs.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* No prev month data */}
              {insightsData.prevTotal === 0 && insightsData.categoryVsPrev.length === 0 && (
                <div className="p-3 bg-slate-50 border border-slate-100 rounded-2xl text-xs text-slate-500 text-center">
                  אין נתוני חודש קודם להשוואה.
                </div>
              )}

              {insightsData.mostExpensiveCategory && (
                <div className="pt-2 border-t border-amber-200/60 flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-bold">הקטגוריה היקרה ביותר:</span>
                  <span className="font-extrabold text-slate-800 bg-amber-100/70 px-2 py-0.5 rounded-lg">
                    {insightsData.mostExpensiveCategory.name} (₪{insightsData.mostExpensiveCategory.amount.toLocaleString()})
                  </span>
                </div>
              )}
            </div>

            {/* Box B: Unusual / Outlier Expenses */}
            <div className="bg-gradient-to-br from-rose-50/50 to-white border border-rose-200/80 p-5 rounded-3xl shadow-[var(--c2s-shadow-sm)] flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-3 text-rose-700">
                  <AlertTriangle size={20} className="text-rose-500" />
                  <h4 className="font-bold text-sm">הוצאות חריגות וגבוהות החודש</h4>
                </div>

                {insightsData.anomalies.length > 0 ? (
                  <div className="space-y-2">
                    {insightsData.anomalies.map((tx, idx) => (
                      <div key={idx} className="p-2.5 bg-white border border-rose-100 rounded-xl flex items-center justify-between text-xs">
                        <div className="min-w-0 pr-1">
                          <p className="font-bold text-slate-800 truncate">{tx.merchant || tx.note || tx.category}</p>
                          <p className="text-[10px] text-slate-400">{new Date(tx.date).toLocaleDateString('he-IL')} • {tx.category}</p>
                        </div>
                        <span className="font-black text-rose-600 shrink-0 text-sm" dir="ltr">
                          -₪{tx.amount.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 bg-white/80 border border-slate-100 rounded-xl text-xs text-slate-500 text-center py-6">
                    לא זוהו הוצאות חריגות או קפיצות קיצוניות בחודש זה.
                  </div>
                )}
              </div>

              <p className="text-[10px] text-slate-400 mt-3 pt-2 border-t border-rose-100">
                הוצאות החורגות משמעותית מסכום העסקה הממוצע באותה קטגוריה
              </p>
            </div>

            {/* Box C: Recurring Transactions & Subscriptions */}
            <div className="bg-gradient-to-br from-blue-50/50 to-white border border-blue-200/80 p-5 rounded-3xl shadow-[var(--c2s-shadow-sm)] flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-3 text-blue-700">
                  <Repeat size={20} className="text-blue-500" />
                  <h4 className="font-bold text-sm">עסקאות ותשלומים חוזרים</h4>
                </div>

                {insightsData.recurringList.length > 0 ? (
                  <div className="space-y-2">
                    {insightsData.recurringList.map((rec, idx) => (
                      <div key={idx} className="p-2.5 bg-white border border-blue-100 rounded-xl flex items-center justify-between text-xs">
                        <div className="min-w-0 pr-1">
                          <p className="font-bold text-slate-800 truncate">{rec.name}</p>
                          <p className="text-[10px] text-slate-400">זוהה ב-{rec.count} חודשים שונים • {rec.category}</p>
                        </div>
                        <span className="font-black text-blue-600 shrink-0 text-xs" dir="ltr">
                          ≈ ₪{rec.lastAmount.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 bg-white/80 border border-slate-100 rounded-xl text-xs text-slate-500 text-center py-6">
                    טרם זוהו תבניות עסקאות חוזרות
                  </div>
                )}
              </div>

              <p className="text-[10px] text-slate-400 mt-3 pt-2 border-t border-blue-100">
                עסקאות החוזרות על עצמן באופן חודשי או מחזורי
              </p>
            </div>
          </div>
                    );
                  case 'lifestyle_comparisons':
                    return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* CAR VS PUBLIC TRANSPORT */}
            <div className="bg-white border border-slate-200 p-5 md:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h4 className="font-bold text-slate-800 text-sm md:text-base flex items-center gap-2">
                  <Car className="text-blue-600" size={20} />
                  <span>הוצאות רכב לעומת תחבורה ציבורית</span>
                </h4>
                <span className="text-xs font-bold text-slate-400">
                  סה״כ ניידות: ₪{carVsPublicTransport.total.toLocaleString()}
                </span>
              </div>

              {/* Progress split bar */}
              <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden flex">
                <div 
                  className="bg-blue-500 h-full transition-all duration-700" 
                  style={{ width: `${carVsPublicTransport.carPct}%` }}
                  title={`רכב: ${carVsPublicTransport.carPct}%`}
                />
                <div 
                  className="bg-emerald-500 h-full transition-all duration-700" 
                  style={{ width: `${carVsPublicTransport.ptPct}%` }}
                  title={`תחבורה ציבורית: ${carVsPublicTransport.ptPct}%`}
                />
              </div>

              {/* 2 columns stat */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-100">
                  <div className="flex items-center gap-1.5 text-blue-700 text-xs font-bold mb-1">
                    <Car size={15} /> החזקת רכב פרטי
                  </div>
                  <p className="text-lg font-black text-slate-800" dir="ltr">
                    ₪{carVsPublicTransport.carTotal.toLocaleString()}
                  </p>
                  <p className="text-[10px] text-blue-600 font-bold mt-0.5">
                    {carVsPublicTransport.carPct}% מסך עלויות הנסיעה
                  </p>
                </div>

                <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-100">
                  <div className="flex items-center gap-1.5 text-emerald-700 text-xs font-bold mb-1">
                    <Bus size={15} /> תחבורה ציבורית (רב קו)
                  </div>
                  <p className="text-lg font-black text-slate-800" dir="ltr">
                    ₪{carVsPublicTransport.ptTotal.toLocaleString()}
                  </p>
                  <p className="text-[10px] text-emerald-600 font-bold mt-0.5">
                    {carVsPublicTransport.ptPct}% מסך עלויות הנסיעה
                  </p>
                </div>
              </div>
            </div>

            {/* RESTAURANTS VS GROCERIES / SUPERMARKET */}
            <div className="bg-white border border-slate-200 p-5 md:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h4 className="font-bold text-slate-800 text-sm md:text-base flex items-center gap-2">
                  <Utensils className="text-amber-500" size={20} />
                  <span>מסעדות ובילויים לעומת סופרמרקט</span>
                </h4>
                <span className="text-xs font-bold text-slate-400">
                  סה״כ מזון: ₪{foodComparison.total.toLocaleString()}
                </span>
              </div>

              {/* Progress split bar */}
              <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden flex">
                <div 
                  className="bg-amber-500 h-full transition-all duration-700" 
                  style={{ width: `${foodComparison.restPct}%` }}
                  title={`מסעדות: ${foodComparison.restPct}%`}
                />
                <div 
                  className="bg-indigo-500 h-full transition-all duration-700" 
                  style={{ width: `${foodComparison.grocPct}%` }}
                  title={`סופרמרקט: ${foodComparison.grocPct}%`}
                />
              </div>

              {/* 2 columns stat */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-100">
                  <div className="flex items-center gap-1.5 text-amber-700 text-xs font-bold mb-1">
                    <Utensils size={15} /> מסעדות ומשלוחים
                  </div>
                  <p className="text-lg font-black text-slate-800" dir="ltr">
                    ₪{foodComparison.restaurantsTotal.toLocaleString()}
                  </p>
                  <p className="text-[10px] text-amber-600 font-bold mt-0.5">
                    {foodComparison.restPct}% מתקציב המזון
                  </p>
                </div>

                <div className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-100">
                  <div className="flex items-center gap-1.5 text-indigo-700 text-xs font-bold mb-1">
                    <ShoppingCart size={15} /> סופרמרקט ומצרכים לבית
                  </div>
                  <p className="text-lg font-black text-slate-800" dir="ltr">
                    ₪{foodComparison.groceriesTotal.toLocaleString()}
                  </p>
                  <p className="text-[10px] text-indigo-600 font-bold mt-0.5">
                    {foodComparison.grocPct}% מתקציב המזון
                  </p>
                </div>
              </div>

              {/* Food insight callout */}
              <div className="p-2.5 bg-gradient-to-r from-amber-50 to-emerald-50 rounded-xl border border-amber-200/60 flex items-center gap-2 text-xs text-slate-700 font-medium">
                <Sparkles size={16} className="text-amber-600 shrink-0" />
                <span>
                  💡 <strong>תובנה צרכנית:</strong> אוכל ביתי והכנה מראש זולים בכ-<strong>65%</strong> בממוצע מהזמנת משלוחים ומסעדות. מעבר של 2 ארוחות חוץ לאוכל ביתי יחסוך לך כ-₪400-₪800 בחודש!
                </span>
              </div>
            </div>
          </div>
                    );
                  case 'payment_methods_table':
                    return (
          <div className="bg-white border border-slate-200 p-4 md:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <CreditCard className="text-blue-600" size={20} />
                <span>ניתוח לפי אמצעי תשלום וכרטיסי אשראי</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">מעקב חיובים חודשיים לפי אמצעי תשלום וכרטיסים פעילים</p>
            </div>

            {paymentMethodsList.length === 0 ? (
              <div className="text-center py-8 text-slate-400 text-xs">
                אין עדיין הוצאות משויכות לכרטיסים או אמצעי תשלום בחודש זה.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-400 font-bold">
                      <th className="pb-3 pr-2 text-right">אמצעי תשלום / כרטיס</th>
                      <th className="pb-3 text-center">מספר עסקאות</th>
                      <th className="pb-3 text-left pl-2">הוצאות החודש</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {paymentMethodsList.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 pr-2 font-bold text-slate-800">
                          <div className="flex items-center gap-2">
                            <span className="p-1.5 rounded-lg bg-slate-100 text-slate-600 shrink-0">
                              <CreditCard size={15} />
                            </span>
                            <span className="truncate">{item.displayName}</span>
                            {item.last4 && (
                              <span className="font-mono text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded shrink-0">
                                *{item.last4}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 text-center text-slate-600 font-medium">
                          {item.currentCount}
                        </td>
                        <td className="py-3.5 text-left pl-2 font-black text-rose-600 text-sm whitespace-nowrap" dir="ltr">
                          ₪{item.currentAmount.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
                    );
                  case 'monthly_transactions_list':
                    return (
          <div className="bg-white border border-slate-200 p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] flex flex-col max-h-[500px]">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-slate-800 flex items-center">
                <List className="ml-2 text-blue-500" />
                פירוט החודש
              </h2>
              <span className="text-xs font-bold text-slate-400">
                {monthlyTransactions.length} עסקאות
              </span>
            </div>
            
            <div className="flex-1 overflow-y-auto pr-2 space-y-3">
              {sortedMonthlyTransactions.map(tx => (
                <div key={tx.id} className="flex justify-between items-center p-3 hover:bg-slate-50 rounded-xl transition-colors border border-transparent hover:border-slate-100 group">
                  <div className="flex-1 min-w-0 pr-1">
                    <p className="font-bold text-sm text-slate-800 truncate">{tx.note || tx.merchant || tx.category}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{new Date(tx.date).toLocaleDateString('he-IL')} • {tx.category} {tx.paymentMethod ? `• ${tx.paymentMethod}` : ''}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 mr-2">
                    <span className={`font-black text-sm ${tx.type === 'expense' ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {tx.type === 'expense' ? '-' : '+'}₪{tx.amount.toLocaleString()}
                    </span>
                    <div className="flex items-center gap-1 border-r border-slate-200 pr-1.5">
                      <button 
                        onClick={() => {
                          setEditingTx(tx);
                          setIsModalOpen(true);
                        }}
                        className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors cursor-pointer c2s-btn-tap"
                        title="ערוך תנועה / שנה קטגוריה"
                        aria-label="ערוך תנועה"
                      >
                        <Edit2 size={14} />
                      </button>
                      <button 
                        onClick={() => {
                          promptDeleteTransaction(tx);
                        }}
                        className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer c2s-btn-tap"
                        title="מחק תנועה"
                        aria-label="מחק תנועה"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {monthlyTransactions.length === 0 && <p className="text-center text-slate-400 text-sm py-8">אין נתונים לחודש זה</p>}
            </div>
          </div>
                    );
                  case 'daily_burn_analytic':
                    return (
                      <DailyBurnAnalyticWidget
                        monthlyExpenses={monthlyExpenses}
                        currentMonth={currentMonth}
                      />
                    );
                  case 'top_merchants_analytic':
                    return <TopMerchantsAnalyticWidget monthlyExpenses={monthlyExpenses} />;
                  case 'fixed_vs_variable_analytic':
                    return <FixedVsVariableAnalyticWidget monthlyExpenses={monthlyExpenses} />;
                  default:
                    return null;
                }
              };

              const content = renderAnalyticWidget();
              if (!content) return null;

              return (
                <WidgetItemShell
                  key={widgetConfig.id}
                  layout={analyticsLayout}
                  config={widgetConfig}
                  index={widgetIndex}
                >
                  {content}
                </WidgetItemShell>
              );
            })}
          </div>
        </div>
      )}

      {/* WEEKLY VIEW */}
      {viewMode === 'weekly' && (
        <WeeklyComparisonView
          allTransactions={allTransactions || []}
          onEditTx={(t) => {
            setEditingTx(t);
            setIsModalOpen(true);
          }}
          onDeleteTx={promptDeleteTransaction}
        />
      )}

      {/* YEARLY VIEW */}
      {viewMode === 'yearly' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-8 gap-4">
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-bold text-slate-800 flex items-center">
                  <CalendarIcon className="ml-2 text-blue-500" size={24} />
                  השוואה שנתית
                </h2>

                {/* Year Selector Dropdown */}
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="bg-slate-50 border border-slate-200 text-slate-800 font-black text-sm px-3 py-1.5 rounded-xl focus:outline-none focus:border-blue-500 cursor-pointer shadow-2xs"
                >
                  {availableYears.map(year => (
                    <option key={year} value={year}>{year}</option>
                  ))}
                </select>
              </div>

              <div className="flex gap-4">
                <div className="flex items-center text-sm font-bold text-slate-600"><div className="w-3 h-3 rounded-full bg-emerald-400 ml-2"></div>הכנסות</div>
                <div className="flex items-center text-sm font-bold text-slate-600"><div className="w-3 h-3 rounded-full bg-rose-400 ml-2"></div>הוצאות</div>
              </div>
            </div>

            {/* Scrollable Bar Chart Container - LTR chronological layout */}
            <div ref={chartScrollRef} className="overflow-x-auto hide-scrollbar pb-4 pt-14" dir="ltr">
              <div className="h-72 flex items-end justify-between gap-3 border-b border-slate-200 pb-2 relative min-w-[700px] md:min-w-full">
                <div className="absolute inset-0 flex flex-col justify-between pointer-events-none pb-8 opacity-20">
                  <div className="border-t border-slate-400 w-full"></div>
                  <div className="border-t border-slate-400 w-full"></div>
                  <div className="border-t border-slate-400 w-full"></div>
                  <div className="border-t border-slate-400 w-full"></div>
                </div>
                
                {yearlyData.map((data, idx) => {
                  const incomeHeight = maxYearlyAmount > 0 ? (data.income / maxYearlyAmount) * 100 : 0;
                  const expenseHeight = maxYearlyAmount > 0 ? (data.expense / maxYearlyAmount) * 100 : 0;

                  return (
                    <div key={idx} className="flex-1 flex flex-col items-center justify-end h-full relative z-10 group min-w-[48px]">
                      {/* Hover Tooltip */}
                      <div className="absolute -top-16 bg-slate-900 text-white text-xs p-2.5 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50 shadow-xl border border-slate-700" dir="rtl">
                        <p className="font-black mb-1 text-center">{monthNames[data.month]} {currentYear}</p>
                        <p className="text-emerald-400 font-bold">הכנסות: ₪{data.income.toLocaleString()}</p>
                        <p className="text-rose-400 font-bold">הוצאות: ₪{data.expense.toLocaleString()}</p>
                      </div>

                      {/* Bar Pair with Amounts on top */}
                      <div className="flex items-end justify-center w-full h-[75%] gap-1.5 px-0.5">
                        {/* Income Bar (Green) */}
                        <div 
                          className="w-1/2 max-w-[20px] bg-emerald-400 hover:bg-emerald-500 rounded-t-md transition-all duration-500 relative flex justify-center cursor-pointer"
                          style={{ 
                            height: data.income > 0 ? `${Math.max(incomeHeight, 4)}%` : '0%', 
                            minHeight: data.income > 0 ? '6px' : '0' 
                          }}
                        >
                          {data.income > 0 && (
                            <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[9px] sm:text-[10px] font-black text-emerald-600 whitespace-nowrap select-none pointer-events-none drop-shadow-2xs">
                              {formatBarAmount(data.income)}
                            </span>
                          )}
                        </div>

                        {/* Expense Bar (Rose) */}
                        <div 
                          className="w-1/2 max-w-[20px] bg-rose-400 hover:bg-rose-500 rounded-t-md transition-all duration-500 relative flex justify-center cursor-pointer"
                          style={{ 
                            height: data.expense > 0 ? `${Math.max(expenseHeight, 4)}%` : '0%', 
                            minHeight: data.expense > 0 ? '6px' : '0' 
                          }}
                        >
                          {data.expense > 0 && (
                            <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[9px] sm:text-[10px] font-black text-rose-600 whitespace-nowrap select-none pointer-events-none drop-shadow-2xs">
                              {formatBarAmount(data.expense)}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className={`text-xs font-bold mt-2.5 ${data.month === currentMonth.getMonth() && currentYear === currentMonth.getFullYear() ? 'text-blue-600 font-black' : 'text-slate-500'}`}>
                        {monthNames[data.month]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Empty Year Notice */}
            {yearlyData.every(d => d.income === 0 && d.expense === 0) && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-center my-4">
                <p className="text-xs sm:text-sm font-bold text-amber-800">
                  לא נמצאו תנועות לשנת {currentYear}. 
                  {availableYears.length > 1 && (
                    <span> באפשרותך לבחור שנה אחרת מהרשימה בראש העמוד: {availableYears.filter(y => y !== currentYear).join(', ')}.</span>
                  )}
                </p>
              </div>
            )}
            
            {/* Summary Boxes */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-6 border-t border-slate-100">
              <div className="bg-slate-50 p-4 rounded-2xl">
                <p className="text-xs font-bold text-slate-500 mb-1">סה״כ הכנסות {currentYear}</p>
                <p className="text-lg font-black text-emerald-600">₪{yearlySummary.totalIncome.toLocaleString()}</p>
              </div>
              <div className="bg-slate-50 p-4 rounded-2xl">
                <p className="text-xs font-bold text-slate-500 mb-1">סה״כ הוצאות {currentYear}</p>
                <p className="text-lg font-black text-rose-600">₪{yearlySummary.totalExpense.toLocaleString()}</p>
              </div>
              <div className="bg-slate-50 p-4 rounded-2xl">
                <p className="text-xs font-bold text-slate-500 mb-1">ממוצע הכנסות לחודש</p>
                <p className="text-lg font-bold text-slate-700">₪{yearlySummary.avgIncome.toLocaleString()}</p>
                {yearlySummary.incomeMonthsCount > 0 && (
                  <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                    לפי {yearlySummary.incomeMonthsCount} {yearlySummary.incomeMonthsCount === 1 ? 'חודש' : 'חודשים'} עם הכנסות
                  </p>
                )}
              </div>
              <div className="bg-slate-50 p-4 rounded-2xl">
                <p className="text-xs font-bold text-slate-500 mb-1">ממוצע הוצאות לחודש</p>
                <p className="text-lg font-bold text-slate-700">₪{yearlySummary.avgExpense.toLocaleString()}</p>
                {yearlySummary.expenseMonthsCount > 0 && (
                  <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                    לפי {yearlySummary.expenseMonthsCount} {yearlySummary.expenseMonthsCount === 1 ? 'חודש' : 'חודשים'} עם הוצאות
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Transaction Modal for Editing & Re-categorizing */}
      <TransactionModal 
        isOpen={isModalOpen} 
        onClose={() => { setIsModalOpen(false); setEditingTx(null); }} 
        editingTransaction={editingTx} 
      />

      {/* Analytics Widget Studio & Layout Presets Modal */}
      <WidgetCatalogModal layout={analyticsLayout} />
    </div>
  );
}
