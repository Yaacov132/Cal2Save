import { Transaction, DEFAULT_EXPENSE_CATEGORIES } from '@/context/TransactionContext';

export interface CalendarMonthWindow {
  year: number;
  month: number; // 0-11 (0 = January)
  key: string;   // 'YYYY-MM'
  label: string; // e.g. 'ספטמבר 2026'
  startDate: Date;
  endDate: Date;
  hasFullCoverage: boolean;
  isMissing: boolean;
}

export type TrendStatus =
  | { type: 'percentage'; value: number; text: string; direction: 'up' | 'down' | 'same' }
  | { type: 'new'; diff: number; text: string }
  | { type: 'no_change'; text: string }
  | { type: 'no_data'; text: string };

export interface CategoryBudgetAnalysis {
  categoryId: string;
  categoryName: string;
  icon: string;
  isFixed: boolean;
  
  // Historical stats across included full months
  historicalMonthsCount: number; // N (0, 1, 2, or 3)
  historicalTotal: number;
  historicalMonthlyAverage: number | null; // null if N === 0
  
  // Month-by-month values for included full months
  monthlyBreakdown: { monthKey: string; amount: number }[];

  // Trend between the two most recent full months (if N >= 2)
  recentFullMonthAmount: number;
  prevFullMonthAmount: number;
  trend: TrendStatus;
  
  // Current ongoing month (partial)
  currentMonthSpent: number;
  currentMonthTxCount: number;
  
  // Suggested initial budget target
  aiSuggestedLimit: number;
}

export interface BudgetAnalysisResult {
  fullMonthsCount: number; // N in {0, 1, 2, 3}
  includedMonths: CalendarMonthWindow[];
  historyLabel: string;
  
  // Income
  hasDefinedIncome: boolean;
  expectedMonthlyIncome: number | null; // null if not defined
  
  // Current ongoing month details
  currentMonthLabel: string;
  currentMonthRangeText: string;
  currentMonthTotalSpent: number;
  
  categories: CategoryBudgetAnalysis[];
  insights: { icon: string; text: string; impact: string }[];
}

/**
 * Calculates trend percentage or status between two comparable periods.
 * Strict adherence to:
 * - Missing base -> 'אין נתונים להשוואה'
 * - Base is 0 and Current > 0 -> 'הוצאה חדשה (+₪X)' (no percentage)
 * - Both are 0 -> 'ללא שינוי'
 * - Base > 0 and Current is 0 -> '-100%'
 * - Normal: ((current - base) / base) * 100
 * - Never returns Infinity, NaN or fake denominators.
 */
export function calculateTrend(
  currentAmount: number,
  prevAmount: number,
  hasCurrentCoverage: boolean,
  hasPrevCoverage: boolean
): TrendStatus {
  if (!hasCurrentCoverage || !hasPrevCoverage) {
    return { type: 'no_data', text: 'אין נתונים להשוואה' };
  }

  // Base is 0 and Current > 0 -> New expenditure
  if (prevAmount === 0 && currentAmount > 0) {
    return { 
      type: 'new', 
      diff: currentAmount, 
      text: `הוצאה חדשה (+₪${Math.round(currentAmount).toLocaleString()})` 
    };
  }

  // Both 0 -> No change
  if (prevAmount === 0 && currentAmount === 0) {
    return { type: 'no_change', text: 'ללא שינוי' };
  }

  // Base > 0 and Current is 0 -> -100%
  if (prevAmount > 0 && currentAmount === 0) {
    return { 
      type: 'percentage', 
      value: -100, 
      text: '-100%', 
      direction: 'down' 
    };
  }

  // Standard case with positive base
  if (prevAmount > 0) {
    const rawPct = ((currentAmount - prevAmount) / prevAmount) * 100;
    if (isNaN(rawPct) || !isFinite(rawPct)) {
      return { type: 'no_data', text: 'אין נתונים להשוואה' };
    }
    const rounded = Math.round(rawPct);
    if (rounded === 0) {
      return { type: 'no_change', text: 'ללא שינוי' };
    }
    return {
      type: 'percentage',
      value: rounded,
      text: `${rounded > 0 ? '+' : ''}${rounded}%`,
      direction: rounded > 0 ? 'up' : 'down'
    };
  }

  return { type: 'no_data', text: 'אין נתונים להשוואה' };
}

/**
 * Builds the 3 full calendar months window strictly preceding the current month
 */
export function getBaseCalendarMonths(referenceDate: Date = new Date()): CalendarMonthWindow[] {
  const months: CalendarMonthWindow[] = [];
  const hebrewFormatter = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' });

  // i = 1 (last month), i = 2 (two months ago), i = 3 (three months ago)
  for (let i = 1; i <= 3; i++) {
    const d = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - i, 1);
    const year = d.getFullYear();
    const month = d.getMonth();
    const key = `${year}-${String(month + 1).padStart(2, '0')}`;
    
    // First millisecond of month
    const startDate = new Date(year, month, 1, 0, 0, 0, 0);
    // Last millisecond of month
    const endDate = new Date(year, month + 1, 0, 23, 59, 59, 999);
    const label = hebrewFormatter.format(startDate);

    months.push({
      year,
      month,
      key,
      label,
      startDate,
      endDate,
      hasFullCoverage: false,
      isMissing: true
    });
  }

  // Return in chronological order: [Month - 3, Month - 2, Month - 1]
  return months.reverse();
}

/**
 * Determines data coverage and computes monthly budget analysis
 */
export function analyzeBudgetHistory(
  allTransactions: Transaction[],
  customCategories: { name: string; icon: string; type: string }[] = [],
  referenceDate: Date = new Date()
): BudgetAnalysisResult {
  // 1. Filter valid transactions
  const validTxs = allTransactions.filter(t => {
    if (!t || !t.date) return false;
    const d = new Date(t.date);
    return !isNaN(d.getTime());
  });

  // Current ongoing month definition
  const currentMonthStart = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1, 0, 0, 0, 0);
  const currentMonthKey = `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, '0')}`;
  const hebrewFormatter = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' });
  const currentMonthLabel = hebrewFormatter.format(referenceDate);
  const currentMonthRangeText = `1 עד ${referenceDate.getDate()} ב${new Intl.DateTimeFormat('he-IL', { month: 'long' }).format(referenceDate)}`;

  // Find earliest transaction date to establish data tracking start
  let earliestTxDate: Date | null = null;
  validTxs.forEach(t => {
    const d = new Date(t.date);
    if (!earliestTxDate || d < earliestTxDate) {
      earliestTxDate = d;
    }
  });

  // 2. Discover coverage for the 3 full calendar months
  const baseMonths = getBaseCalendarMonths(referenceDate);

  baseMonths.forEach(m => {
    if (!earliestTxDate) {
      m.hasFullCoverage = false;
      m.isMissing = true;
      return;
    }

    // If tracking started after this month ended, it is missing!
    if (earliestTxDate > m.endDate) {
      m.hasFullCoverage = false;
      m.isMissing = true;
      return;
    }

    // If tracking started during this month after the 4th day, it's a partial month -> not full coverage!
    const midMonthThreshold = new Date(m.year, m.month, 4, 23, 59, 59, 999);
    if (earliestTxDate > midMonthThreshold && earliestTxDate <= m.endDate) {
      m.hasFullCoverage = false;
      m.isMissing = true;
      return;
    }

    // Month has full coverage
    m.hasFullCoverage = true;
    m.isMissing = false;
  });

  // Included months = only those with full coverage
  const includedMonths = baseMonths.filter(m => m.hasFullCoverage);
  const fullMonthsCount = includedMonths.length; // N in {0, 1, 2, 3}

  let historyLabel = 'עדיין אין מספיק נתונים לחודש קלנדרי מלא';
  if (fullMonthsCount === 3) {
    historyLabel = `מבוסס על 3 חודשים מלאים (${includedMonths.map(m => m.label.split(' ')[0]).join(', ')})`;
  } else if (fullMonthsCount === 2) {
    historyLabel = `מבוסס על 2 חודשים מלאים (${includedMonths.map(m => m.label.split(' ')[0]).join(', ')})`;
  } else if (fullMonthsCount === 1) {
    historyLabel = `מבוסס על היסטוריה ראשונית (${includedMonths[0].label})`;
  }

  // 3. Transactions separation
  // Included full months transactions
  const includedMonthsTxs = validTxs.filter(t => {
    const d = new Date(t.date);
    return includedMonths.some(m => d >= m.startDate && d <= m.endDate);
  });

  // Current month transactions (ongoing partial)
  const currentMonthTxs = validTxs.filter(t => {
    const d = new Date(t.date);
    return d >= currentMonthStart && d <= referenceDate;
  });

  // 4. Calculate Income
  // Check income in full months or in current month
  let expectedMonthlyIncome: number | null = null;
  let hasDefinedIncome = false;

  const fullMonthsIncomeTxs = includedMonthsTxs.filter(t => t.type === 'income');
  const currentMonthIncomeTxs = currentMonthTxs.filter(t => t.type === 'income');
  
  if (fullMonthsCount > 0) {
    const totalIncomeInFullMonths = fullMonthsIncomeTxs.reduce((sum, t) => sum + t.amount, 0);
    const avgIncome = Math.round(totalIncomeInFullMonths / fullMonthsCount);
    if (avgIncome > 0) {
      expectedMonthlyIncome = avgIncome;
      hasDefinedIncome = true;
    }
  }

  // If no full months income, check if current month has income logged
  if (!hasDefinedIncome) {
    const currentMonthIncomeTotal = currentMonthIncomeTxs.reduce((sum, t) => sum + t.amount, 0);
    if (currentMonthIncomeTotal > 0) {
      expectedMonthlyIncome = Math.round(currentMonthIncomeTotal);
      hasDefinedIncome = true;
    }
  }

  // Helper: Category Icon & Details
  const getIcon = (catName: string) => {
    const def = DEFAULT_EXPENSE_CATEGORIES.find(c => c.name.trim().toLowerCase() === catName.trim().toLowerCase());
    if (def) return def.icon;
    const cust = customCategories.find(c => c.name.trim().toLowerCase() === catName.trim().toLowerCase());
    if (cust) return cust.icon;
    return '🏷️';
  };

  // 5. Group and aggregate by category
  // Identify all categories that appeared in included full months OR in the current month
  const categoryNamesSet = new Set<string>();

  includedMonthsTxs.filter(t => t.type === 'expense').forEach(t => {
    let name = (t.category || 'אחר').trim();
    if (name === 'ללא קטגוריה') name = 'אחר';
    if (name) categoryNamesSet.add(name);
  });

  currentMonthTxs.filter(t => t.type === 'expense').forEach(t => {
    let name = (t.category || 'אחר').trim();
    if (name === 'ללא קטגוריה') name = 'אחר';
    if (name) categoryNamesSet.add(name);
  });

  const categoryList: CategoryBudgetAnalysis[] = [];

  categoryNamesSet.forEach(catName => {
    const normKey = catName.toLowerCase();

    // Check fixed vs variable tendency
    const catTxs = validTxs.filter(t => (t.category || '').trim().toLowerCase() === normKey && t.type === 'expense');
    const fixedCount = catTxs.filter(t => t.isFixed).length;
    const isFixed = fixedCount >= catTxs.length / 2 && catTxs.length > 0;

    // Monthly breakdown across included full months
    const monthlyBreakdown = includedMonths.map(m => {
      const spentInMonth = includedMonthsTxs
        .filter(t => t.type === 'expense' && (t.category || '').trim().toLowerCase() === normKey)
        .filter(t => {
          const d = new Date(t.date);
          return d >= m.startDate && d <= m.endDate;
        })
        .reduce((sum, t) => sum + t.amount, 0);

      return {
        monthKey: m.key,
        amount: Math.round(spentInMonth * 100) / 100
      };
    });

    const historicalTotal = monthlyBreakdown.reduce((sum, item) => sum + item.amount, 0);

    // Historical Monthly Average: strictly divide by N (fullMonthsCount)
    let historicalMonthlyAverage: number | null = null;
    if (fullMonthsCount > 0) {
      // If category had 0 in an included month, it contributes 0 and still divides by fullMonthsCount
      historicalMonthlyAverage = Math.round(historicalTotal / fullMonthsCount);
    }

    // Trend calculation between the two most recent full months (if N >= 2)
    let recentFullMonthAmount = 0;
    let prevFullMonthAmount = 0;
    let trend: TrendStatus = { type: 'no_data', text: 'אין נתונים להשוואה' };

    if (fullMonthsCount >= 2) {
      // includedMonths is sorted chronologically: last element is most recent full month
      recentFullMonthAmount = monthlyBreakdown[monthlyBreakdown.length - 1].amount;
      prevFullMonthAmount = monthlyBreakdown[monthlyBreakdown.length - 2].amount;
      trend = calculateTrend(recentFullMonthAmount, prevFullMonthAmount, true, true);
    }

    // Current month expenses (so far this month)
    const currentMonthExpenses = currentMonthTxs.filter(t => 
      t.type === 'expense' && (t.category || '').trim().toLowerCase() === normKey
    );
    const currentMonthSpent = Math.round(currentMonthExpenses.reduce((sum, t) => sum + t.amount, 0));
    const currentMonthTxCount = currentMonthExpenses.length;

    // AI Suggested Initial Limit:
    let aiSuggestedLimit = 0;
    if (historicalMonthlyAverage !== null && historicalMonthlyAverage > 0) {
      if (isFixed) {
        // Fixed expenses: match monthly average, rounded to 50
        aiSuggestedLimit = Math.max(50, Math.ceil(historicalMonthlyAverage / 50) * 50);
      } else {
        // Variable expenses:
        if (trend.type === 'percentage' && trend.value > 15) {
          // Spiked in recent month -> recommend bringing closer to average
          aiSuggestedLimit = Math.max(50, Math.round(historicalMonthlyAverage / 50) * 50);
        } else {
          aiSuggestedLimit = Math.max(50, Math.round(historicalMonthlyAverage / 50) * 50);
        }
      }
    } else if (currentMonthSpent > 0) {
      // New user with only current month expenses: suggest current month spend as starting guide
      aiSuggestedLimit = Math.max(50, Math.ceil(currentMonthSpent / 50) * 50);
    }

    categoryList.push({
      categoryId: normKey,
      categoryName: catName,
      icon: getIcon(catName),
      isFixed,
      historicalMonthsCount: fullMonthsCount,
      historicalTotal,
      historicalMonthlyAverage,
      monthlyBreakdown,
      recentFullMonthAmount,
      prevFullMonthAmount,
      trend,
      currentMonthSpent,
      currentMonthTxCount,
      aiSuggestedLimit
    });
  });

  // Sort by highest proposed limit or highest current spent
  categoryList.sort((a, b) => {
    const valA = a.historicalMonthlyAverage ?? a.currentMonthSpent;
    const valB = b.historicalMonthlyAverage ?? b.currentMonthSpent;
    return valB - valA;
  });

  // 6. Actionable Insights Generation (Hebrew)
  const insights: { icon: string; text: string; impact: string }[] = [];

  if (fullMonthsCount >= 2) {
    // 1. Spiking Category
    const spiking = categoryList.find(c => !c.isFixed && c.trend.type === 'percentage' && c.trend.value >= 15 && c.recentFullMonthAmount >= 250);
    if (spiking && spiking.trend.type === 'percentage') {
      const diff = Math.max(0, spiking.recentFullMonthAmount - (spiking.historicalMonthlyAverage || 0));
      insights.push({
        icon: '📈',
        text: `זיהינו עלייה של ${spiking.trend.value}% ב"${spiking.categoryName}" בחודש המלא האחרון (₪${spiking.recentFullMonthAmount.toLocaleString()}).`,
        impact: `יעד תקציב של ₪${spiking.aiSuggestedLimit.toLocaleString()} יסייע לחסוך כ-₪${diff.toLocaleString()} בהשוואה לחודש שחלף.`
      });
    }

    // 2. Reduced Category (Success)
    const reduced = categoryList.find(c => !c.isFixed && c.trend.type === 'percentage' && c.trend.value <= -15 && c.prevFullMonthAmount >= 300);
    if (reduced && reduced.trend.type === 'percentage') {
      insights.push({
        icon: '👏',
        text: `הורדת את ההוצאה ב"${reduced.categoryName}" ב-${Math.abs(reduced.trend.value)}% בחודש המלא האחרון!`,
        impact: `מומלץ לשמר את התקרה הזו (₪${reduced.aiSuggestedLimit.toLocaleString()}) כדי לקבע את החיסכון.`
      });
    }
  }

  // 3. Fixed vs Total Ratio (if income exists)
  if (hasDefinedIncome && expectedMonthlyIncome && expectedMonthlyIncome > 0 && fullMonthsCount > 0) {
    const totalFixed = categoryList.filter(c => c.isFixed).reduce((sum, c) => sum + (c.historicalMonthlyAverage || 0), 0);
    const fixedRatio = Math.round((totalFixed / expectedMonthlyIncome) * 100);
    if (fixedRatio > 55) {
      insights.push({
        icon: '🛡️',
        text: `ההוצאות הקבועות מהוות כ-${fixedRatio}% מסך ההכנסה החודשית (מעל יעד ה-50%).`,
        impact: 'מומלץ לשמור על תקציב משתנה מבוקר כדי להשאיר מרווח חיסכון.'
      });
    } else {
      insights.push({
        icon: '✅',
        text: `ההוצאות הקבועות מבוקרות היטב ומהוות כ-${fixedRatio}% מההכנסה החודשית.`,
        impact: 'חלוקה מאוזנת המאפשרת גמישות וחיסכון חודשי קבוע.'
      });
    }
  }

  const currentMonthTotalSpent = Math.round(
    currentMonthTxs.filter(t => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0)
  );

  return {
    fullMonthsCount,
    includedMonths,
    historyLabel,
    hasDefinedIncome,
    expectedMonthlyIncome,
    currentMonthLabel,
    currentMonthRangeText,
    currentMonthTotalSpent,
    categories: categoryList,
    insights
  };
}
