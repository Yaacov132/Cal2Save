'use client';

import React, { useState, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useApp } from '@/context/TransactionContext';
import { 
  Menu, 
  Copy, 
  Save, 
  CheckCircle2, 
  DollarSign, 
  CalendarCheck, 
  ChevronRight, 
  ChevronLeft,
  Plus,
  ArrowRight,
  Sparkles,
  Trash2
} from 'lucide-react';
import { useSidebar } from '@/context/SidebarContext';
import UnifiedHeader from '@/components/UnifiedHeader';

const COMPREHENSIVE_FIXED_EXPENSE_CATEGORIES = [
  {
    title: 'דיור, חשבונות ואחזקת הבית',
    items: [
      'שכר דירה / משכנתא',
      'חשמל',
      'מים וביוב',
      'ארנונה',
      'גז ביתי',
      'ועד בית / דמי ניהול',
      'מסי יישוב / קהילה',
      'עוזרת בית / שירותי ניקיון',
      'בר מים / תמי 4 / מי עדן',
      'אחזקת בית ותיקונים שוטפים',
      'גינון ואחזקת חצר',
      'שמירה ואבטחה בישוב',
      'מערכת אזעקה ומוקד סיור',
      'שכירות מחסן / חניה נוספת'
    ]
  },
  {
    title: 'תקשורת, מדיה ומנויים דיגיטליים',
    items: [
      'טלפון נייד (סלולר)',
      'תשתית וספק אינטרנט / סיבים אופטיים',
      'טלוויזיה וכבלים (HOT / YES / סלקום / פרטנר)',
      'שירותי סטרימינג (Netflix, Spotify, Apple Music)',
      'מנויי AI ותוכנה (ChatGPT, Google One, iCloud, 365)',
      'טלפון קווי',
      'מנוי עיתונים, מגזינים ותוכן',
      'אחסון ענן ודומיינים'
    ]
  },
  {
    title: 'רכב, תחבורה וניידות',
    items: [
      'הלוואת רכב / מימון / ליסינג',
      'ביטוח חובה לרכב',
      'ביטוח מקיף / צד ג׳',
      'אגרת רישוי וטסט שנתי',
      'כבישי אגרה (כביש 6 / מנהרות הכרמל / הנתיב המהיר)',
      'דלק / טעינת רכב חשמלי',
      'מנוי חניה חודשי / פנגו',
      'חניה וקנסות',
      'תחבורה ציבורית / חופשי חודשי (רב קו)',
      'שירותי דרך, גרירה ושטיפה'
    ]
  },
  {
    title: 'ביטוחים, בריאות ופנסיה',
    items: [
      'קופת חולים / ביטוח משלים',
      'ביטוח בריאות פרטי',
      'ביטוח חיים (ריסק)',
      'ביטוח אובדן כושר עבודה',
      'ביטוח מחלות קשות ותאונות',
      'ביטוח סיעודי',
      'ביטוח משכנתא (מבנה וחיים)',
      'ביטוח דירה (מבנה ותכולה)',
      'ביטוח חיות מחמד',
      'הפרשה עצמאית לפנסיה / קופת גמל להשקעה'
    ]
  },
  {
    title: 'חינוך, ילדים ומשפחה',
    items: [
      'גן פרטי / פעוטון / משפחתון',
      'גן עירייה וצהרון',
      'תשלומי הורים ותחילת שנה לבי"ס',
      'שכר לימוד אקדמי / מכללה / לימודים',
      'חוגים ופעילויות ספורט',
      'שיעורים פרטיים והוראה מתקנת',
      'דמי כיס קבועים לילדים',
      'תנועות נוער (צופים, בני עקיבא וכו\')',
      'קייטנות ומחנות קיץ (הפרשה חודשית)',
      'טיפולים התפתחותיים / קלינאית / פסיכולוג',
      'מזונות ילדים / הסדרי שהות'
    ]
  },
  {
    title: 'הלוואות, התחייבויות ופיננסים',
    items: [
      'החזר הלוואה בנקאית',
      'החזר הלוואה חוץ-בנקאית / אשראי',
      'דמי ניהול ועמלות כרטיסי אשראי',
      'הסדרי חוב ותשלומים'
    ]
  },
  {
    title: 'כושר, מנויים אישיים וקהילה',
    items: [
      'מנוי חדר כושר / סטודיו פילאטיס / קאנטרי',
      'מנוי בריכה / מועדון ספורט',
      'תרומות ומעשרות בהוראת קבע',
      'טיפוח ומספרה (קבוע)',
      'מנוי מזון וציוד לחיות מחמד',
      'דמי חבר בעמותה / לשכה מקצועית'
    ]
  }
];

const COMPREHENSIVE_FIXED_INCOME_CATEGORIES = [
  {
    title: 'שכר ועבודה',
    items: [
      'משכורת עיקרית (נטו)',
      'משכורת בן/בת זוג (נטו)',
      'משכורת מעבודה נוספת / משרה שנייה',
      'הכנסה שוטפת מעסק עצמאי (עוסק פטור/מורשה)',
      'משיכת בעלים / שכר דירקטור',
      'בונוס / עמלות מכירה חודשיות',
      'שעות נוספות / כוננויות קבועות',
      'החזרי הוצאות קבועים ממעסיק (רכב / אש״ל / טלפון)'
    ]
  },
  {
    title: 'נדל״ן, נכסים והשקעות',
    items: [
      'שכר דירה מנכס מושכר',
      'השכרת יחידת דיור / מחסן / חניה',
      'דיבידנדים קבועים מהשקעות',
      'ריבית מפיקדונות / קרנות כספיות',
      'תשואה מנכסים והשקעות בחו״ל'
    ]
  },
  {
    title: 'קצבאות וזכאויות (ביטוח לאומי ומדינה)',
    items: [
      'קצבת ילדים (ביטוח לאומי)',
      'קצבת נכות / שירותים מיוחדים',
      'קצבת אזרח ותיק (זקנה)',
      'קצבת שארים / נפגעי עבודה',
      'דמי אבטלה / הבטחת הכנסה',
      'דמי מזונות מתקבלים'
    ]
  },
  {
    title: 'פנסיה, מלגות ותמיכות',
    items: [
      'פנסיה תקציבית / צוברת',
      'מלגת לימודים / מחקר / כולל',
      'תמיכה חודשית מהמשפחה / הורים',
      'הכנסה קבועה מהוראה פרטית / פרילנס',
      'הכנסה קבועה נוספת'
    ]
  }
];

const ALL_STANDARD_BUDGET_ITEMS = new Set<string>();
COMPREHENSIVE_FIXED_EXPENSE_CATEGORIES.forEach(g => g.items.forEach(i => ALL_STANDARD_BUDGET_ITEMS.add(i.trim())));
COMPREHENSIVE_FIXED_INCOME_CATEGORIES.forEach(g => g.items.forEach(i => ALL_STANDARD_BUDGET_ITEMS.add(i.trim())));

export default function AddTransactionsPage() {
  const { 
    transactions, 
    allTransactions, 
    currentMonth, 
    setCurrentMonth, 
    addTransaction, 
    updateTransaction, 
    deleteTransaction 
  } = useApp();
  const { toggle } = useSidebar();
  
  const [showCopyConfirm, setShowCopyConfirm] = useState(false);
  const [copySuccessMessage, setCopySuccessMessage] = useState<string | null>(null);
  
  // Custom category addition
  const [isAddCategoryOpen, setIsAddCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [customExpenseItems, setCustomExpenseItems] = useState<string[]>([]);
  const [customIncomeItems, setCustomIncomeItems] = useState<string[]>([]);

  // Only two tabs now: Fixed Incomes and Fixed Expenses (Variable expenses removed as requested)
  const [activeTab, setActiveTab] = useState<'fixed_incomes' | 'fixed_expenses'>('fixed_incomes');
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Filter current month transactions
  const currentMonthTransactions = transactions.filter(t => {
    const d = new Date(t.date);
    return d.getMonth() === currentMonth.getMonth() && d.getFullYear() === currentMonth.getFullYear();
  });
  
  const fixedExpenses = currentMonthTransactions.filter(t => t.type === 'expense' && t.isFixed);
  const fixedIncomes = currentMonthTransactions.filter(t => t.type === 'income' && t.isFixed);

  // Category mappings: map common dashboard categories to comprehensive budget groups
  const DASHBOARD_TO_BUDGET_GROUP_MAP: Record<string, string> = {
    'הלוואות': 'הלוואות, התחייבויות ופיננסים',
    'דיור': 'דיור, חשבונות ואחזקת הבית',
    'משכנתא / שכירות': 'דיור, חשבונות ואחזקת הבית',
    'חשמל': 'דיור, חשבונות ואחזקת הבית',
    'מים': 'דיור, חשבונות ואחזקת הבית',
    'ארנונה': 'דיור, חשבונות ואחזקת הבית',
    'ועד בית': 'דיור, חשבונות ואחזקת הבית',
    'גז': 'דיור, חשבונות ואחזקת הבית',
    'תחזוקת הבית': 'דיור, חשבונות ואחזקת הבית',
    'רכב': 'רכב, תחבורה וניידות',
    'דלק / תחבורה': 'רכב, תחבורה וניידות',
    'טיפול לרכב / טסט': 'רכב, תחבורה וניידות',
    'חניה וקנסות': 'רכב, תחבורה וניידות',
    'ביטוחים': 'ביטוחים, בריאות ופנסיה',
    'תקשורת ואינטרנט': 'תקשורת, מדיה ומנויים דיגיטליים',
    'מנויים דיגיטליים': 'תקשורת, מדיה ומנויים דיגיטליים',
    'מנויים (נטפליקס וכו׳)': 'תקשורת, מדיה ומנויים דיגיטליים',
    'חינוך וחוגים': 'חינוך, ילדים ומשפחה',
    'משכורת': 'שכר ועבודה',
    'עסק עצמאי': 'שכר ועבודה',
    'קריאת שירות': 'שכר ועבודה',
    'עבודה שעתית': 'שכר ועבודה',
    'משמרת יומית': 'שכר ועבודה',
    'הכנסה משכירות': 'נדל״ן, נכסים והשקעות',
    'החזר מס / ביטוח': 'קצבאות וזכאויות (ביטוח לאומי ומדינה)'
  };

  const activeFixedTxs = activeTab === 'fixed_expenses' ? fixedExpenses : fixedIncomes;

  // Helper: check if a transaction specifically belongs to an itemIdentifier without colliding with sibling items
  const isMatchingItem = (t: any, itemIdentifier: string) => {
    const target = itemIdentifier.trim().toLowerCase();
    const note = (t.note || '').trim().toLowerCase();
    const cat = (t.category || '').trim().toLowerCase();
    const merch = (t.merchant || '').trim().toLowerCase();

    // 1. Exact match on note, category or merchant
    if (note === target || cat === target || merch === target) return true;

    // 2. Strict Salary Isolation (Crucial: never cross-match primary, spouse, and second job!)
    if (target === 'משכורת עיקרית (נטו)') {
      const isSpouse = note.includes('זוג') || cat.includes('זוג') || merch.includes('זוג') || note.includes('אישה') || note.includes('בעל');
      const isSecond = note.includes('נוספ') || cat.includes('נוספ') || note.includes('שניי') || cat.includes('שניי') || note.includes('משנית') || cat.includes('משנית');
      if (isSpouse || isSecond) return false;

      // Matches generic salary or primary salary keywords
      if (cat === 'משכורת' || cat === 'משכורת ראשית' || cat === 'משכורת עיקרית' || cat === 'שכר' || cat === 'שכר עבודה') return true;
      if (note === 'משכורת' || note === 'משכורת ראשית' || note === 'משכורת עיקרית' || note.startsWith('משכורת -') || note.startsWith('משכורת:')) return true;
      if (cat.includes('משכורת עיקרית') || note.includes('משכורת עיקרית') || merch.includes('משכורת עיקרית')) return true;
      if (cat.includes('משכורת') || note.includes('משכורת')) return true;
      return false;
    }

    if (target === 'משכורת בן/בת זוג (נטו)') {
      const isSpouse = note.includes('זוג') || cat.includes('זוג') || merch.includes('זוג') || note.includes('אישה') || note.includes('בעל');
      if (!isSpouse) return false;
      return cat.includes('משכורת') || note.includes('משכורת') || cat.includes('שכר') || note.includes('שכר') || merch.includes('משכורת');
    }

    if (target === 'משכורת מעבודה נוספת / משרה שנייה') {
      const isSecond = note.includes('נוספ') || cat.includes('נוספ') || note.includes('שניי') || cat.includes('שניי') || note.includes('משנית') || cat.includes('משנית');
      if (!isSecond) return false;
      return cat.includes('משכורת') || note.includes('משכורת') || cat.includes('שכר') || note.includes('שכר') || cat.includes('עבודה') || note.includes('עבודה');
    }

    // 3. Other salary/work items in שכר ועבודה
    if (target.includes('עסק עצמאי')) {
      return cat === 'עסק עצמאי' || note.includes('עסק עצמאי') || cat.includes('עצמאי') || note.includes('עצמאי');
    }
    if (target.includes('בונוס')) {
      return cat.includes('בונוס') || note.includes('בונוס') || cat.includes('עמלות') || note.includes('עמלות');
    }
    if (target.includes('שעות נוספות')) {
      return note.includes('שעות נוספות') || cat.includes('שעות נוספות') || note.includes('כוננות') || cat.includes('כוננות');
    }

    // 4. Specific insurance guards (Crucial: never cross-match חובה, מקיף, בריאות, חיים!)
    if (target.includes('ביטוח חובה')) {
      return (note.includes('ביטוח חובה') || cat.includes('ביטוח חובה') || merch.includes('ביטוח חובה') || note.includes('חובה') || cat.includes('חובה')) &&
             !note.includes('מקיף') && !cat.includes('מקיף') && !merch.includes('מקיף');
    }
    if (target.includes('ביטוח מקיף') || target.includes('צד ג')) {
      return (note.includes('ביטוח מקיף') || cat.includes('ביטוח מקיף') || note.includes('צד ג') || cat.includes('צד ג') || merch.includes('מקיף') || note.includes('מקיף')) &&
             !note.includes('חובה') && !cat.includes('חובה') && !merch.includes('חובה');
    }
    if (target.includes('ביטוח בריאות')) {
      return (note.includes('בריאות') || cat.includes('בריאות')) && (cat.includes('ביטוח') || note.includes('ביטוח'));
    }
    if (target.includes('ביטוח חיים')) {
      return (note.includes('חיים') || cat.includes('חיים') || note.includes('ריסק')) && (cat.includes('ביטוח') || note.includes('ביטוח')) && !note.includes('משכנתא');
    }
    if (target.includes('ביטוח משכנתא')) {
      return note.includes('משכנתא') && (cat.includes('ביטוח') || note.includes('ביטוח'));
    }
    if (target.includes('ביטוח דירה')) {
      return (note.includes('דירה') || cat.includes('דירה')) && (cat.includes('ביטוח') || note.includes('ביטוח')) && !note.includes('משכנתא');
    }

    // 5. Utility guards: Electricity vs Water vs Gas vs Arnona vs Vaad
    if (target === 'חשמל' || target.includes('חשמל')) {
      return (cat === 'חשמל' || note === 'חשמל' || (note.includes('חשמל') && !note.includes('מים') && !cat.includes('מים')));
    }
    if (target === 'מים וביוב' || target === 'מים') {
      return (cat === 'מים' || cat === 'מים וביוב' || note.includes('מים וביוב') || note === 'מים' || note.includes('מי אביבים') || note.includes('מי שבע') || note.includes('מי כרמל')) && !cat.includes('חשמל') && !note.includes('חשמל');
    }
    if (target === 'ארנונה') {
      return cat === 'ארנונה' || note.includes('ארנונה');
    }
    if (target.includes('גז ביתי') || target === 'גז') {
      return cat === 'גז' || note.includes('גז') || note.includes('אמישראגז') || note.includes('פזגז') || note.includes('סופרגז');
    }
    if (target.includes('ועד בית')) {
      return cat === 'ועד בית' || note.includes('ועד בית') || note.includes('דמי ניהול');
    }
    if (target.includes('שכר דירה / משכנתא')) {
      return cat === 'משכנתא / שכירות' || cat === 'דיור' || cat === 'שכירות' || cat === 'משכנתא' || note.includes('שכר דירה') || note.includes('משכנתא');
    }

    // 6. Allowances guards (קצבאות)
    if (target.includes('קצבת ילדים')) {
      return (note.includes('ילד') || cat.includes('ילד')) && (cat.includes('קצב') || note.includes('קצב') || cat.includes('ביטוח לאומי') || note.includes('ביטוח לאומי'));
    }
    if (target.includes('קצבת נכות')) {
      return note.includes('נכות') || cat.includes('נכות') || note.includes('שירותים מיוחדים');
    }
    if (target.includes('קצבת אזרח ותיק') || target.includes('זקנה')) {
      return note.includes('זקנה') || cat.includes('זקנה') || note.includes('אזרח ותיק') || cat.includes('אזרח ותיק');
    }
    if (target.includes('קצבת שארים')) {
      return note.includes('שארים') || cat.includes('שארים') || note.includes('נפגעי עבודה');
    }
    if (target.includes('דמי אבטלה')) {
      return note.includes('אבטלה') || cat.includes('אבטלה') || note.includes('הבטחת הכנסה');
    }
    if (target.includes('דמי מזונות')) {
      return note.includes('מזונות') || cat.includes('מזונות');
    }

    // 7. Loans guards (הלוואות)
    if (target === 'החזר הלוואה בנקאית') {
      return (cat === 'הלוואות' || cat === 'הלוואה' || note.includes('הלוואה בנקאית') || note === 'הלוואה') && !note.includes('חוץ-בנקאית') && !cat.includes('חוץ-בנקאית');
    }
    if (target.includes('הלוואה חוץ-בנקאית')) {
      return note.includes('חוץ-בנקאית') || cat.includes('חוץ-בנקאית') || note.includes('מימון ישיר');
    }

    // 8. General specific match: ONLY match if note or category is non-generic and at least 4 characters
    const genericGroups = [
      'רכב, תחבורה וניידות', 'דיור, חשבונות ואחזקת הבית', 'ביטוחים, בריאות ופנסיה', 
      'חינוך, ילדים ומשפחה', 'הלוואות, התחייבויות ופיננסים', 'תקשורת, מדיה ומנויים דיגיטליים',
      'שכר ועבודה', 'נדל״ן, נכסים והשקעות', 'קצבאות וזכאויות (ביטוח לאומי ומדינה)', 'פנסיה, מלגות ותמיכות',
      'משכורת', 'שכר', 'ביטוח', 'הלוואה', 'קצבה', 'מנוי', 'רכב', 'הכנסה', 'הוצאה'
    ];
    if (note && !genericGroups.includes(note) && note.length >= 4) {
      if (target === note || target.includes(note)) return true;
    }
    if (cat && !genericGroups.includes(cat) && cat.length >= 4) {
      if (target === cat || target.includes(cat)) return true;
    }

    return false;
  };

  // 1-to-1 Transaction Resolution Map: guarantees NO transaction is ever assigned to more than ONE input field!
  const { itemToTxMap, claimedTxIds } = useMemo(() => {
    const itemToTx = new Map<string, any>();
    const claimed = new Set<string>();

    // Candidates in current month: ONLY actual fixed transactions! Never claim or touch variable (non-fixed) items!
    const candidates = activeFixedTxs;

    const baseGroups = activeTab === 'fixed_expenses' 
      ? COMPREHENSIVE_FIXED_EXPENSE_CATEGORIES 
      : COMPREHENSIVE_FIXED_INCOME_CATEGORIES;

    const allStandardItems: string[] = [];
    baseGroups.forEach(g => allStandardItems.push(...g.items));
    const manualCustoms = activeTab === 'fixed_expenses' ? customExpenseItems : customIncomeItems;
    const allItemsToMatch = [...allStandardItems, ...manualCustoms];

    // PASS 1: Exact matches first (item === note || item === category || item === merchant)
    for (const item of allItemsToMatch) {
      const exactMatch = candidates.find(t => 
        !claimed.has(t.id) && (
          (t.note && t.note.trim() === item.trim()) ||
          (t.category && t.category.trim() === item.trim()) ||
          (t.merchant && t.merchant.trim() === item.trim())
        )
      );
      if (exactMatch) {
        itemToTx.set(item, exactMatch);
        claimed.add(exactMatch.id);
      }
    }

    // PASS 2: Specific guarded matching rules
    for (const item of allItemsToMatch) {
      if (itemToTx.has(item)) continue; // already claimed in Pass 1

      const specificMatch = candidates.find(t => 
        !claimed.has(t.id) && isMatchingItem(t, item)
      );
      if (specificMatch) {
        itemToTx.set(item, specificMatch);
        claimed.add(specificMatch.id);
      }
    }

    return { itemToTxMap: itemToTx, claimedTxIds: claimed };
  }, [activeFixedTxs, currentMonthTransactions, activeTab, customExpenseItems, customIncomeItems]);

  const findTxForItem = (itemIdentifier: string) => {
    // 1. Check 1-to-1 map first (O(1) resolution)
    const mapped = itemToTxMap.get(itemIdentifier);
    if (mapped) return mapped;

    // 2. Fallback for custom dynamic items not yet in itemToTxMap (STRICTLY fixed transactions only!)
    return activeFixedTxs.find(t => !claimedTxIds.has(t.id) && isMatchingItem(t, itemIdentifier)) || null;
  };

  const getAmount = (itemIdentifier: string) => {
    const tx = findTxForItem(itemIdentifier);
    return tx ? tx.amount.toString() : '';
  };

  const handleBlurOrEnter = (itemIdentifier: string, value: string, defaultCategory?: string) => {
    const amount = parseFloat(value);
    const type = activeTab === 'fixed_incomes' ? 'income' : 'expense';
    const isFixed = true;

    // Direct 1-to-1 resolution
    const existingTx = itemToTxMap.get(itemIdentifier) || findTxForItem(itemIdentifier);

    const isSalaryPrimary = itemIdentifier === 'משכורת עיקרית (נטו)';

    if (isNaN(amount) || amount <= 0) {
      if (existingTx) {
        deleteTransaction(existingTx.id);
      }
      // Also clean up any accidental leftover duplicates for this specific item in this month (fixed only!)
      const duplicateTxs = currentMonthTransactions.filter(t => 
        Boolean(t.isFixed) &&
        t.type === type && 
        t.id !== existingTx?.id && 
        (
          isMatchingItem(t, itemIdentifier) ||
          (isSalaryPrimary && (
            t.category === 'שכר ועבודה' || 
            t.category === 'משכורת' || 
            t.category === 'משכורת עיקרית' ||
            (t.note && (t.note === 'משכורת' || t.note === 'שכר ועבודה'))
          ))
        )
      );
      duplicateTxs.forEach(dup => deleteTransaction(dup.id));
      return;
    }

    // Determine category to use: specific item identifier ensures no collisions across fields
    const categoryToUse = itemIdentifier;

    if (existingTx) {
      // If amount and category haven't changed, no-op to avoid redundant writes
      if (existingTx.amount === amount && (existingTx.category === categoryToUse || existingTx.note === itemIdentifier)) {
        return;
      }

      // Update existing transaction and mark as fixed
      updateTransaction(existingTx.id, { 
        ...existingTx, 
        amount, 
        isFixed: true,
        category: categoryToUse,
        note: itemIdentifier
      });

      // Cleanup any past duplicate transactions for this item (fixed only!)
      const duplicateTxs = currentMonthTransactions.filter(t => 
        Boolean(t.isFixed) &&
        t.type === type && 
        t.id !== existingTx.id && 
        (
          isMatchingItem(t, itemIdentifier) ||
          (isSalaryPrimary && (
            t.category === 'שכר ועבודה' || 
            t.category === 'משכורת' || 
            t.category === 'משכורת עיקרית' ||
            (t.note && (t.note === 'משכורת' || t.note === 'שכר ועבודה'))
          ))
        )
      );
      if (duplicateTxs.length > 0) {
        duplicateTxs.forEach(extraTx => deleteTransaction(extraTx.id));
      }
    } else {
      const newDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1, 12, 0, 0);
      addTransaction({ 
        amount, 
        type, 
        isFixed, 
        category: categoryToUse, 
        note: itemIdentifier,
        date: newDate.toISOString(), 
        paymentMethod: type === 'income' ? 'העברה בנקאית' : 'הוראת קבע/אשראי' 
      });

      // Also clean up any loose unlinked transactions that match this item (fixed only!)
      const duplicateTxs = currentMonthTransactions.filter(t => 
        Boolean(t.isFixed) &&
        t.type === type && 
        (
          isMatchingItem(t, itemIdentifier) ||
          (isSalaryPrimary && (
            t.category === 'שכר ועבודה' || 
            t.category === 'משכורת'
          ))
        )
      );
      duplicateTxs.forEach(extraTx => deleteTransaction(extraTx.id));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const nextInput = inputRefs.current[index + 1];
      if (nextInput) nextInput.focus();
    }
  };

  // Next Month Calculation
  const nextMonthDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1);
  const prevMonthDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);

  const nextMonthName = nextMonthDate.toLocaleString('he-IL', { month: 'long', year: 'numeric' });
  const currentMonthName = currentMonth.toLocaleString('he-IL', { month: 'long', year: 'numeric' });

  // Duplicate current month's fixed expenses and incomes to the NEXT month
  const handleDuplicateToNextMonth = () => {
    const currentFixedTxs = currentMonthTransactions.filter(t => t.isFixed);

    if (currentFixedTxs.length === 0) {
      alert(`אין תנועות קבועות בחודש הנוכחי (${currentMonthName}) להעתקה.`);
      setShowCopyConfirm(false);
      return;
    }

    // Check all transactions in allTransactions for next month
    const nextMonthTxs = allTransactions.filter(t => {
      const d = new Date(t.date);
      return d.getMonth() === nextMonthDate.getMonth() && 
             d.getFullYear() === nextMonthDate.getFullYear() && 
             t.isFixed;
    });

    let copiedCount = 0;
    currentFixedTxs.forEach(currTx => {
      const alreadyExists = nextMonthTxs.some(
        t => t.category === currTx.category && t.type === currTx.type && t.isFixed
      );
      if (!alreadyExists) {
        const targetDate = new Date(nextMonthDate.getFullYear(), nextMonthDate.getMonth(), 1, 12, 0, 0);
        addTransaction({
          amount: currTx.amount,
          type: currTx.type,
          isFixed: true,
          category: currTx.category,
          date: targetDate.toISOString(),
          paymentMethod: currTx.paymentMethod
        });
        copiedCount++;
      }
    });

    setShowCopyConfirm(false);
    setCopySuccessMessage(`שוכפלו ${copiedCount} תנועות קבועות בהצלחה לחודש ${nextMonthName}!`);
    setTimeout(() => setCopySuccessMessage(null), 4000);
  };

  // Duplicate from PREVIOUS month if current month is empty
  const handleCopyFromPreviousMonth = () => {
    const prevMonthTxs = allTransactions.filter(t => {
      const d = new Date(t.date);
      return d.getMonth() === prevMonthDate.getMonth() && 
             d.getFullYear() === prevMonthDate.getFullYear() && 
             t.isFixed;
    });

    if (prevMonthTxs.length === 0) {
      alert('לא נמצאו תנועות קבועות בחודש הקודם.');
      return;
    }

    let copiedCount = 0;
    prevMonthTxs.forEach(prevTx => {
      const exists = currentMonthTransactions.some(
        t => t.category === prevTx.category && t.type === prevTx.type && t.isFixed
      );
      if (!exists) {
        const targetDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1, 12, 0, 0);
        addTransaction({
          amount: prevTx.amount,
          type: prevTx.type,
          isFixed: true,
          category: prevTx.category,
          date: targetDate.toISOString(),
          paymentMethod: prevTx.paymentMethod
        });
        copiedCount++;
      }
    });

    setCopySuccessMessage(`הועתקו ${copiedCount} תנועות קבועות מחודש קודם בהצלחה!`);
    setTimeout(() => setCopySuccessMessage(null), 4000);
  };

  const handleAddCustomCategory = () => {
    if (!newCategoryName.trim()) return;
    if (activeTab === 'fixed_expenses') {
      setCustomExpenseItems(prev => [...prev, newCategoryName.trim()]);
    } else {
      setCustomIncomeItems(prev => [...prev, newCategoryName.trim()]);
    }
    setNewCategoryName('');
    setIsAddCategoryOpen(false);
  };

  let globalInputIndex = 0;
  
  const totalFixedExpenses = fixedExpenses.reduce((sum, tx) => sum + tx.amount, 0);
  const totalFixedIncomes = fixedIncomes.reduce((sum, tx) => sum + tx.amount, 0);

  const getCategories = () => {
    const baseGroups = activeTab === 'fixed_expenses' 
      ? COMPREHENSIVE_FIXED_EXPENSE_CATEGORIES 
      : COMPREHENSIVE_FIXED_INCOME_CATEGORIES;

    // Deep clone base groups so we can dynamically attach items
    const groups: { title: string; items: string[] }[] = baseGroups.map(g => ({
      title: g.title,
      items: [...g.items]
    }));

    // Find all fixed transactions that don't match any standard item in any group
    const allStandardItems = new Set<string>();
    groups.forEach(g => g.items.forEach(item => allStandardItems.add(item)));

    const activeTxs = activeTab === 'fixed_expenses' ? fixedExpenses : fixedIncomes;
    const customItemsByGroup: Record<string, string[]> = {};

    // CRITICAL: Only consider transactions NOT already claimed by any standard category item!
    const unclaimedActiveTxs = activeTxs.filter(tx => !claimedTxIds.has(tx.id));

    // Category names and group headers that must NEVER be treated as dynamic custom row items:
    const forbiddenLabels = new Set<string>([
      ...groups.map(g => g.title.trim()),
      ...Object.keys(DASHBOARD_TO_BUDGET_GROUP_MAP).map(k => k.trim()),
      'שכר ועבודה', 'שכר', 'משכורת', 'משכורות', 'הכנסה', 'הוצאה',
      'הוצאות קבועות מותאמות אישית', 'הכנסות קבועות מותאמות אישית',
      'הלוואות', 'הלוואה', 'דיור', 'ביטוחים', 'ביטוח', 'רכב', 'דלק'
    ]);

    unclaimedActiveTxs.forEach(tx => {
      const label = (tx.note && tx.note.trim()) ? tx.note.trim() : (tx.category || '').trim();
      if (!label) return;
      
      // If the label is forbidden (generic/group title) or already standard, skip
      if (forbiddenLabels.has(label) || (tx.category && forbiddenLabels.has(tx.category.trim()))) return;
      if (allStandardItems.has(label) || (tx.category && allStandardItems.has(tx.category.trim()))) return;

      // Check if tx.category maps to an existing group title
      let targetGroupTitle = DASHBOARD_TO_BUDGET_GROUP_MAP[tx.category];
      if (!targetGroupTitle) {
        // Check if category partially matches group title or category itself is a title
        const directGroup = groups.find(g => g.title === tx.category || g.title.includes(tx.category) || tx.category.includes(g.title));
        if (directGroup) {
          targetGroupTitle = directGroup.title;
        }
      }

      if (targetGroupTitle) {
        if (!customItemsByGroup[targetGroupTitle]) customItemsByGroup[targetGroupTitle] = [];
        if (!customItemsByGroup[targetGroupTitle].includes(label)) {
          customItemsByGroup[targetGroupTitle].push(label);
        }
      } else {
        // Put under category's own name as main category group or unmapped
        const customGroupName = tx.category || (activeTab === 'fixed_expenses' ? 'הוצאות קבועות מותאמות אישית' : 'הכנסות קבועות מותאמות אישית');
        if (!customItemsByGroup[customGroupName]) customItemsByGroup[customGroupName] = [];
        if (!customItemsByGroup[customGroupName].includes(label)) {
          customItemsByGroup[customGroupName].push(label);
        }
      }
    });

    // Attach items to their respective matching group
    groups.forEach(g => {
      if (customItemsByGroup[g.title]) {
        customItemsByGroup[g.title].forEach(item => {
          if (!g.items.includes(item)) g.items.push(item);
        });
        delete customItemsByGroup[g.title];
      }
    });

    // For any remaining custom groups (e.g. new main category chosen from Dashboard), create group with its items
    Object.entries(customItemsByGroup).forEach(([groupTitle, items]) => {
      groups.push({
        title: groupTitle,
        items: items
      });
    });

    // Also include manually added custom items from page input
    const manualCustoms = activeTab === 'fixed_expenses' ? customExpenseItems : customIncomeItems;
    if (manualCustoms.length > 0) {
      groups.push({
        title: 'קטגוריות מותאמות אישית',
        items: manualCustoms
      });
    }

    return groups;
  };

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-4 md:space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-24 md:pb-8 bg-slate-50 tabular-nums">
      
      {/* Unified Header */}
      <UnifiedHeader
        title="הכנסות והוצאות קבועות"
        subtitle="ניהול שוטף ומעקב אחר תנועות קבועות חודשיות"
        icon={<CalendarCheck className="text-blue-600 shrink-0" size={20} />}
        action={
          <button 
            onClick={() => setShowCopyConfirm(true)}
            className="flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] bg-blue-600 hover:bg-blue-700 c2s-btn-tap text-white px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl font-bold text-xs sm:text-sm shadow-sm transition-all cursor-pointer whitespace-nowrap"
            title="שכפול כל הנתונים הקבועים לחודש הבא"
          >
            <Copy size={16} className="shrink-0" />
            <span className="hidden sm:inline">שכפל חודש</span>
          </button>
        }
        controls={
          <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
            <Link
              href="/budget-limits"
              className="flex items-center gap-1.5 min-h-[40px] px-3 py-2 bg-gradient-to-r from-indigo-50 to-blue-50 hover:from-indigo-100 hover:to-blue-100 text-indigo-700 border border-indigo-200/80 rounded-2xl text-xs font-bold transition-all shadow-xs shrink-0 c2s-btn-tap"
              title="עבור למערכת תכנון והגבלות תקציב מבוססת AI"
            >
              <Sparkles size={14} className="text-indigo-600" />
              <span>תקציב AI</span>
            </Link>
            
            {/* Month Navigator below header */}
            <div className="flex items-center bg-white border border-slate-200/90 rounded-2xl p-1 shrink-0 shadow-xs">
              <button 
                onClick={() => setCurrentMonth(prevMonthDate)} 
                className="min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] inline-flex items-center justify-center rounded-xl hover:bg-slate-100 transition-colors text-slate-600 cursor-pointer c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                title="חודש קודם" aria-label="חודש קודם"
              >
                <ChevronRight size={16} />
              </button>
              <div className="flex flex-col items-center min-w-[75px] sm:min-w-[105px] px-2 select-none">
                <span className="text-xs sm:text-sm font-black tracking-wide text-slate-800 whitespace-nowrap tabular-nums">
                  {currentMonthName}
                </span>
              </div>
              <button 
                onClick={() => setCurrentMonth(nextMonthDate)} 
                className="min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] inline-flex items-center justify-center rounded-xl hover:bg-slate-100 transition-colors text-slate-600 cursor-pointer c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                title="חודש הבא" aria-label="חודש הבא"
              >
                <ChevronLeft size={16} />
              </button>
            </div>
          </div>
        }
      />

      {/* Success Notification Banner */}
      {copySuccessMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl flex items-center gap-2 text-xs md:text-sm font-bold animate-in fade-in slide-in-from-top-2">
          <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
          <span>{copySuccessMessage}</span>
        </div>
      )}

      {/* Tabs: ONLY Two Tabs (Incomes & Expenses) - Clean Minimalist (No Dollar signs) */}
      <div className="flex bg-white border border-slate-200 rounded-2xl shrink-0 overflow-hidden w-full shadow-sm">
        <button
          onClick={() => setActiveTab('fixed_incomes')}
          className={`flex items-center gap-2 px-4 py-3.5 min-h-[48px] text-xs md:text-sm font-black transition-all flex-1 justify-center cursor-pointer c2s-btn-tap border-l border-slate-100 ${
            activeTab === 'fixed_incomes' 
              ? 'bg-emerald-600 text-white shadow-inner' 
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <span>הכנסות קבועות</span>
          <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold mr-1 ${
            activeTab === 'fixed_incomes' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
          }`}>
            ₪{totalFixedIncomes.toLocaleString()}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('fixed_expenses')}
          className={`flex items-center gap-2 px-4 py-3.5 min-h-[48px] text-xs md:text-sm font-black transition-all flex-1 justify-center cursor-pointer c2s-btn-tap ${
            activeTab === 'fixed_expenses' 
              ? 'bg-rose-600 text-white shadow-inner' 
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <span>הוצאות קבועות</span>
          <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold mr-1 ${
            activeTab === 'fixed_expenses' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
          }`}>
            ₪{totalFixedExpenses.toLocaleString()}
          </span>
        </button>
      </div>

      {/* REQUEST: Clear Modal for "שכפל לחודש הבא" */}
      {showCopyConfirm && (
        <div className="c2s-modal-overlay fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-3.5 sm:p-4 overflow-y-auto" dir="rtl" role="dialog" aria-modal="true" data-modal="true">
          <div className="c2s-modal-card bg-white rounded-3xl p-6 shadow-2xl max-w-sm w-full overflow-y-auto max-h-[92dvh] my-auto shrink-0 animate-in zoom-in-95 border border-slate-100">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4 font-bold">
              <Copy size={24} />
            </div>

            <h3 className="text-lg font-black text-slate-800 mb-2 text-center">
              שכפול נתונים קבועים לחודש הבא
            </h3>
            
            <p className="text-slate-600 text-sm mb-4 text-center leading-relaxed">
              האם להעתיק את כל ההכנסות וההוצאות הקבועות מחודש <strong className="text-slate-900">{currentMonthName}</strong> ישירות לחודש הבא (<strong className="text-blue-600">{nextMonthName}</strong>)?
            </p>

            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 mb-5 text-xs text-slate-500 space-y-1">
              <p>• {fixedIncomes.length} הכנסות קבועות</p>
              <p>• {fixedExpenses.length} הוצאות קבועות</p>
              <p className="font-semibold text-slate-700">תנועות שכבר קיימות בחודש הבא לא יידרסו.</p>
            </div>

            <div className="space-y-2">
              <button 
                onClick={handleDuplicateToNextMonth}
                className="w-full min-h-[48px] bg-blue-600 text-white rounded-xl py-3 font-bold hover:bg-blue-700 transition-colors shadow-md shadow-blue-500/20 cursor-pointer c2s-btn-tap"
              >
                אישור ושכפול לחודש הבא
              </button>
              
              <button 
                onClick={() => setShowCopyConfirm(false)}
                className="w-full min-h-[44px] bg-slate-100 text-slate-700 rounded-xl py-2.5 font-bold hover:bg-slate-200 transition-colors text-xs cursor-pointer c2s-btn-tap"
              >
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Categories Form */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-4 md:p-6 shadow-[var(--c2s-shadow-sm)] space-y-6">
        
        {/* Banner with helper and Quick Action to import from previous month if blank */}
        {fixedIncomes.length === 0 && fixedExpenses.length === 0 && (
          <div className="p-4 bg-blue-50/70 border border-blue-200/60 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs md:text-sm text-blue-900">
            <div>
              <p className="font-bold">חודש {currentMonthName} ריק כרגע מתנועות קבועות.</p>
              <p className="text-blue-700/80 text-xs">הזן סכומים בתיבות למטה, או העתק בלחיצה אחת מהחודש הקודם:</p>
            </div>
            <button
              onClick={handleCopyFromPreviousMonth}
              className="min-h-[44px] px-4 py-2 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition-colors shrink-0 text-xs shadow-sm cursor-pointer c2s-btn-tap"
            >
              העתק מחודש קודם
            </button>
          </div>
        )}

        {/* Categories Groups List */}
        <div className="space-y-6">
          {getCategories().map((categoryGroup, groupIdx) => {
            const groupTotal = categoryGroup.items.reduce((sum, item) => {
              const amountStr = getAmount(item);
              const amount = parseFloat(amountStr);
              return sum + (isNaN(amount) ? 0 : amount);
            }, 0);

            return (
              <div 
                key={groupIdx} 
                className="bg-slate-50/60 rounded-2xl border border-slate-200 overflow-hidden transition-all hover:border-slate-300"
              >
                {/* Group Header */}
                <div className="bg-slate-100/90 px-4 py-3 flex justify-between items-center border-b border-slate-200">
                  <h3 className="text-xs md:text-sm font-bold text-slate-800">
                    {categoryGroup.title}
                  </h3>
                  <span 
                    className={`text-xs font-black px-2.5 py-0.5 rounded-md border shadow-sm ${
                      activeTab === 'fixed_incomes' 
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`} 
                    dir="ltr"
                  >
                    ₪{groupTotal.toLocaleString()}
                  </span>
                </div>

                {/* Items in Group */}
                <div className="p-2 space-y-1">
                  {categoryGroup.items.map((item) => {
                    const currentIndex = globalInputIndex++;
                    const val = getAmount(item);
                    const hasValue = parseFloat(val) > 0;
                    const isCustomItem = !ALL_STANDARD_BUDGET_ITEMS.has(item.trim());

                    return (
                      <div 
                        key={item} 
                        className={`flex items-center justify-between p-2 rounded-xl transition-all ${
                          hasValue 
                            ? 'bg-white shadow-xs border border-slate-200/70' 
                            : 'hover:bg-white/80 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 flex-1 min-w-0 pl-2">
                          <label className="text-xs md:text-sm font-semibold text-slate-700 truncate cursor-pointer">
                            {item}
                          </label>
                          {isCustomItem && (
                            <button
                              type="button"
                              onClick={() => {
                                const tx = findTxForItem(item);
                                if (tx) deleteTransaction(tx.id);
                                setCustomExpenseItems(prev => prev.filter(i => i !== item));
                                setCustomIncomeItems(prev => prev.filter(i => i !== item));
                              }}
                              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0 cursor-pointer c2s-btn-tap"
                              title="מחק קטגוריה זו" aria-label="מחק קטגוריה זו"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                        <div className="relative w-32 md:w-36 shrink-0">
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-bold">₪</span>
                          <input
                            key={`${item}-${val}`}
                            ref={el => { inputRefs.current[currentIndex] = el; }}
                            type="number"
                            defaultValue={val}
                            onBlur={(e) => handleBlurOrEnter(item, e.target.value, categoryGroup.title)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                handleBlurOrEnter(item, e.currentTarget.value, categoryGroup.title);
                                handleKeyDown(e, currentIndex);
                              }
                            }}
                            className={`w-full min-h-[44px] rounded-xl py-2 pr-7 pl-3 text-sm font-black text-left tabular-nums focus:outline-none focus:ring-2 transition-all shadow-xs ${
                              activeTab === 'fixed_incomes'
                                ? 'bg-white border border-slate-200 text-emerald-700 focus:ring-emerald-500 focus:border-emerald-500'
                                : 'bg-white border border-slate-200 text-rose-700 focus:ring-rose-500 focus:border-rose-500'
                            }`}
                            placeholder="0"
                            dir="ltr"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Add Custom Category Button */}
        <div className="pt-2">
          {isAddCategoryOpen ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
              <label className="text-xs font-bold text-slate-600 block">
                הוספת קטגוריה חדשה ל{activeTab === 'fixed_incomes' ? 'הכנסות קבועות' : 'הוצאות קבועות'}:
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={e => setNewCategoryName(e.target.value)}
                  placeholder="שם הקטגוריה החדשה..."
                  className="flex-1 min-h-[44px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  autoFocus
                />
                <button
                  onClick={handleAddCustomCategory}
                  className="min-h-[44px] px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition-colors cursor-pointer c2s-btn-tap"
                >
                  הוסף
                </button>
                <button
                  onClick={() => setIsAddCategoryOpen(false)}
                  className="min-h-[44px] px-3.5 py-2 bg-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-300 transition-colors cursor-pointer c2s-btn-tap"
                >
                  ביטול
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setIsAddCategoryOpen(true)}
              className="w-full min-h-[48px] py-3 bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 rounded-2xl text-xs font-bold text-slate-600 transition-colors flex items-center justify-center gap-1.5 cursor-pointer c2s-btn-tap"
            >
              <Plus size={16} />
              <span>הוסף קטגוריה נוספת שלא ברשימה</span>
            </button>
          )}
        </div>

      </div>

    </div>
  );
}
