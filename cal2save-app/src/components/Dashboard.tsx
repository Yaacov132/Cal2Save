'use client';
import DashboardInsightsCard from '@/components/DashboardInsightsCard';
import HeroBanner from '@/components/HeroBanner';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {   Bot, ArrowRightLeft, ChevronRight, ChevronLeft, Plus, Target, PieChart, Calendar as CalendarIcon, ArrowLeft, ArrowDownRight, ArrowUpRight, Wallet, ShieldCheck, AlertTriangle, ShieldAlert, Menu, Edit2, Trash2, Car, Tv, Home, Camera, Sparkles, Search, X, Eye, EyeOff, Filter } from 'lucide-react';
import ApplePayGuideModal from '@/components/ApplePayGuideModal';
import Logo from '@/components/Logo';
import UnifiedHeader from '@/components/UnifiedHeader';
import TravelBudgetWidget from '@/components/TravelBudgetWidget';
import WeeklyPulseCard from '@/components/WeeklyPulseCard';
import {
  WidgetCatalogModal,
  WidgetItemShell,
  WidgetPresetBar,
  useWidgetLayout,
} from '@/components/WidgetSystem';
import {
  BurnRateWidget,
  HourlyWorkSummaryWidget,
  LoansSummaryWidget,
  NetWorthSummaryWidget,
  PaydayCountdownWidget,
  WishlistCooldownWidget,
} from '@/components/ExtraInfoWidgets';
import { useApp } from '@/context/TransactionContext';
import { useSidebar } from '@/context/SidebarContext';
import { useAuth } from '@/context/AuthContext';
import { detectCategoryForMerchant } from '@/lib/merchantCategorizer';
import { parseNotification } from '@/services/transactionParser';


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

export default function Dashboard() {
  const { user } = useAuth();
  const router = useRouter();

  const navigateTo = (href: string, e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    router.push(href);
  };
  const [isAllTransactionsModalOpen, setIsAllTransactionsModalOpen] = useState(false);
  const [isApplePayGuideOpen, setIsApplePayGuideOpen] = useState(false);
  const { 
    transactions, 
    allTransactions, 
    totalIncome, 
    totalExpenses, 
    netSavings, 
    currentMonth, 
    setCurrentMonth, 
    goals, 
    sharedBudgets, 
    deleteTransaction,
    promptDeleteTransaction,
    paymentCards,
    syncToken,
    openAddModal,
    openBankScanner
  } = useApp();
  const { toggle } = useSidebar();
  const widgetLayout = useWidgetLayout('dashboard');
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);

  const [mounted, setMounted] = useState(false);
  const [hiddenCards, setHiddenCards] = useState<{ car?: boolean; home?: boolean; subs?: boolean }>({});

  // Transactions Search & Filter State
  const [txSearchQuery, setTxSearchQuery] = useState('');
  const [txSearchScope, setTxSearchScope] = useState<'month' | 'all'>('month');
  const [txTypeFilter, setTxTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [txCategoryFilter, setTxCategoryFilter] = useState('all');
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('c2s_hidden_analytics_cards');
        if (saved) setHiddenCards(JSON.parse(saved));
      } catch (e) {
        // ignore
      }
    }
  }, []);

  const toggleHideCard = (cardKey: 'car' | 'home' | 'subs', e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setHiddenCards(prev => {
      const updated = { ...prev, [cardKey]: !prev[cardKey] };
      if (typeof window !== 'undefined') {
        localStorage.setItem('c2s_hidden_analytics_cards', JSON.stringify(updated));
      }
      return updated;
    });
  };

  React.useEffect(() => {
    if (isAllTransactionsModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isAllTransactionsModalOpen]);

  // Transactions Search & Filter Logic
  const rawModalSource = React.useMemo(() => {
    return txSearchScope === 'all' ? (allTransactions || []) : transactions;
  }, [txSearchScope, allTransactions, transactions]);

  // Unique categories in current search scope
  const availableCategories = React.useMemo(() => {
    const cats = new Set<string>();
    rawModalSource.forEach(t => {
      if (t.category && t.category.trim()) cats.add(t.category.trim());
    });
    return Array.from(cats).sort((a, b) => a.localeCompare(b, 'he'));
  }, [rawModalSource]);

  // Filtered transactions for the modal & search
  const filteredModalTransactions = React.useMemo(() => {
    const q = txSearchQuery.trim().toLowerCase();

    return rawModalSource.filter(t => {
      if (txTypeFilter !== 'all' && t.type !== txTypeFilter) return false;
      if (txCategoryFilter !== 'all' && t.category !== txCategoryFilter) return false;
      if (!q) return true;

      const merchant = (t.merchant || '').toLowerCase();
      const note = (t.note || '').toLowerCase();
      const category = (t.category || '').toLowerCase();
      const paymentMethod = (t.paymentMethod || '').toLowerCase();
      const amountStr = t.amount.toString();
      const formattedAmount = t.amount.toLocaleString();
      const dateStr = t.date || '';

      return merchant.includes(q) ||
             note.includes(q) ||
             category.includes(q) ||
             paymentMethod.includes(q) ||
             amountStr.includes(q) ||
             formattedAmount.includes(q) ||
             dateStr.includes(q);
    }).sort((a, b) => {
      const timeA = new Date(a.date).getTime() || 0;
      const timeB = new Date(b.date).getTime() || 0;
      return timeB - timeA;
    });
  }, [rawModalSource, txSearchQuery, txTypeFilter, txCategoryFilter]);

  // Aggregated totals of the filtered search results (to answer "how much did it cost?")
  const searchAggregation = React.useMemo(() => {
    let totalExpenses = 0;
    let totalIncome = 0;
    let expenseCount = 0;
    let incomeCount = 0;

    filteredModalTransactions.forEach(t => {
      if (t.type === 'expense') {
        totalExpenses += t.amount;
        expenseCount++;
      } else if (t.type === 'income') {
        totalIncome += t.amount;
        incomeCount++;
      }
    });

    const avgExpense = expenseCount > 0 ? (totalExpenses / expenseCount) : 0;

    return {
      totalExpenses,
      totalIncome,
      expenseCount,
      incomeCount,
      totalCount: filteredModalTransactions.length,
      avgExpense
    };
  }, [filteredModalTransactions]);

  // Sort transactions by entry time (most recently entered first, regardless of calendar date)
  const sortedRecentTransactions = React.useMemo(() => {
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

    return [...transactions].sort((a, b) => {
      const timeA = getTxEntryTime(a);
      const timeB = getTxEntryTime(b);
      return timeB - timeA;
    });
  }, [transactions]);

  // Analytics Preview Calculations
  const analyticsSummary = React.useMemo(() => {
    const monthlyExpenses = transactions.filter(t => t.type === 'expense');
    const totalExp = monthlyExpenses.reduce((sum, t) => sum + t.amount, 0);

    // 1. Top categories
    const catMap: Record<string, number> = {};
    monthlyExpenses.forEach(t => {
      catMap[t.category] = (catMap[t.category] || 0) + t.amount;
    });
    const topCategories = Object.entries(catMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, amount]) => ({
        name,
        amount,
        pct: totalExp > 0 ? Math.round((amount / totalExp) * 100) : 0
      }));

    // Category exclusion sets to avoid false positives (e.g. water bottle in groceries, hair treatment in beauty)
    
    
    

    // 2. Car Expenses: verifies category is related to vehicle
    const carTxs = monthlyExpenses.filter(t => {
      if (NON_CAR_CATEGORIES.has(t.category)) return false;
      if (CAR_DIRECT_CATEGORIES.has(t.category)) return true;
      const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
      return CAR_KEYWORDS.some(kw => str.includes(kw));
    });
    const carTotal = carTxs.reduce((sum, t) => sum + t.amount, 0);

    // 3. Home Management Expenses: verifies category is related to home
    
    
    
    const homeTxs = monthlyExpenses.filter(t => {
      if (NON_HOME_CATEGORIES.has(t.category)) return false;
      if (HOME_DIRECT_CATEGORIES.has(t.category)) return true;
      const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
      return HOME_KEYWORDS.some(kw => str.includes(kw));
    });
    const homeTotal = homeTxs.reduce((sum, t) => sum + t.amount, 0);

    // 4. Subscriptions
    const subKeywords = ['netflix', 'נטפליקס', 'youtube', 'יוטיוב', 'spotify', 'ספוטיפיי', 'chatgpt', 'openai', 'midjourney', 'claude', 'gemini', 'apple', 'icloud', 'google one', 'סטרימינג', 'מנוי', 'דיגיטליים', 'תוכנה', 'ai'];
    const subTxs = monthlyExpenses.filter(t => {
      const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
      return subKeywords.some(kw => str.includes(kw));
    });
    const subsTotal = subTxs.reduce((sum, t) => sum + t.amount, 0);

    return {
      topCategories,
      carTotal,
      homeTotal,
      subsTotal,
      subsCount: subTxs.length,
      totalExp
    };
  }, [transactions]);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const handleMessage = (event: MessageEvent) => {
        if (event.data && event.data.type === 'WALLET_TRANSACTION') {
          const title = event.data.title || '';
          const text = event.data.text || '';
          
          let parsedAmount = '';
          const amountMatch = text.match(/\d+(\.\d+)?/);
          if (amountMatch) {
            parsedAmount = amountMatch[0];
          }

          openAddModal({
            initialData: {
              amount: parsedAmount,
              merchant: undefined,
              note: title || 'ארנק דיגיטלי',
              category: 'אחר',
              paymentMethod: 'Google Pay',
              source: 'wallet'
            }
          });
        }
      };

      window.addEventListener('message', handleMessage);

      const params = new URLSearchParams(window.location.search);
      const openTxParam = params.get('open_tx');
      if (openTxParam) {
        window.history.replaceState({}, '', window.location.pathname);
        const findAndOpen = () => {
          const target = allTransactions.find(t => t.id === openTxParam || t.eventId === openTxParam);
          if (target) {
            openAddModal({ editingTransaction: target });
            return true;
          }
          return false;
        };

        if (!findAndOpen()) {
          setTimeout(findAndOpen, 500);
          setTimeout(findAndOpen, 1500);
        }
      }

      const action = params.get('action');
      const amount = params.get('amount');
      const merchantParam = params.get('merchant') || params.get('business'); // backwards compatibility
      const cardParam = params.get('card') || params.get('card_label');
      const cardLast4Param = params.get('card_last4');
      const cardIdParam = params.get('card_id');
      const eventIdParam = params.get('event_id');
      const dateParam = params.get('date') || params.get('occurred_at');
      const tokenParam = params.get('token');
      const rawText = params.get('raw_text');
      
      // Support explicit action, amount/merchant (Apple Shortcuts), or raw_text (Android MacroDroid)
      if (action === 'log_expense' || amount || merchantParam || rawText) {
        // Clean URL to prevent re-triggering on refresh
        window.history.replaceState({}, '', window.location.pathname);
        let parsedAmount = amount || '';

        // Validate amount when triggered by Apple Pay action
        if (action === 'log_expense' && (!parsedAmount || isNaN(parseFloat(parsedAmount)) || parseFloat(parsedAmount) <= 0)) {
          setDuplicateNotice('⚠️ לא זוהה סכום עסקה תקין מ-Apple Pay. אנא ודא שבאוטומציית הארנק באייפון מוגדר להעביר את "קלט קיצור דרך".');
          setTimeout(() => setDuplicateNotice(null), 7000);
          return;
        }
        let rawMerchant = merchantParam || '';
        try {
          if (rawMerchant.includes('%')) {
            rawMerchant = decodeURIComponent(rawMerchant);
          }
        } catch {
          // ignore
        }
        let parsedMerchant = rawMerchant.trim();
        let parsedNote = '';
        let paymentMethod = 'Apple Pay';
        let matchedCardId: string | undefined = undefined;
        let source: 'wallet' | 'manual' | 'android' = 'wallet';

        // 1. Ingestion and Transaction Dates
        const capturedAt = new Date().toISOString();
        let transactionDate = capturedAt;
        let occurredAt: string | undefined = undefined;

        if (dateParam) {
          const parsedD = new Date(dateParam);
          if (!isNaN(parsedD.getTime())) {
            transactionDate = parsedD.toISOString();
            occurredAt = transactionDate;
          }
        }

        // 2. Check Token if provided
        if (tokenParam && syncToken && tokenParam !== syncToken) {
          console.warn('Sync token mismatch: transaction will be scoped to this browser profile');
        }

        // 3. Precise Card Mapping (Solves duplicate card brands e.g. two Mastercards)
        if (cardIdParam) {
          const directMatch = paymentCards.find(c => c.id === cardIdParam);
          if (directMatch) {
            paymentMethod = `${directMatch.name} *${directMatch.last4}`;
            matchedCardId = directMatch.id;
          }
        }
        
        if (!matchedCardId && (cardParam || cardLast4Param)) {
          const matchedCard = paymentCards.find(c => 
            (cardLast4Param && c.last4 === cardLast4Param) ||
            (cardParam && c.walletLabel && c.walletLabel.toLowerCase() === cardParam.toLowerCase()) ||
            (cardParam && c.name.toLowerCase().includes(cardParam.toLowerCase()))
          );
          if (matchedCard) {
            paymentMethod = `${matchedCard.name} *${matchedCard.last4}`;
            matchedCardId = matchedCard.id;
          } else if (cardLast4Param) {
            paymentMethod = `Apple Pay (*${cardLast4Param})`;
          } else if (cardParam) {
            paymentMethod = `Apple Pay (${cardParam})`;
          }
        }

        // 4. Android raw text parsing (e.g. MacroDroid / Google Wallet text)
        if (rawText) {
          const parsedRaw = parseNotification({
            packageName: 'com.google.android.apps.walletnfcrel',
            title: '',
            text: rawText,
            bigText: rawText,
            timestamp: Date.now()
          });
          if (parsedRaw) {
            parsedAmount = parsedRaw.amount.toString();
            parsedMerchant = parsedRaw.merchant;
            paymentMethod = parsedRaw.paymentMethod || 'Google Pay';
            if (parsedRaw.occurredAt) {
              transactionDate = parsedRaw.occurredAt;
              occurredAt = parsedRaw.occurredAt;
            }
          } else {
            const amountMatch = rawText.match(/\d+(\.\d+)?/);
            if (amountMatch) {
              parsedAmount = amountMatch[0];
            }
            parsedMerchant = rawText.substring(0, 50);
            paymentMethod = 'Google Pay';
          }
          source = 'wallet';
        }

        // 5. Deterministic Event ID to guarantee idempotency across retries/refreshes
        const timeMinuteSlice = (occurredAt || transactionDate).substring(0, 16);
        const effectiveEventId = eventIdParam || 
          `evt_${parsedAmount}_${parsedMerchant.trim().toLowerCase().replace(/\s+/g, '_')}_${timeMinuteSlice}_${(cardLast4Param || cardParam || 'card').trim().toLowerCase()}`;

        // 6. Idempotency / Duplicate Check
        if (parsedAmount && parsedMerchant) {
          const isDuplicate = allTransactions.some(t => {
            // If explicit eventId is provided (e.g. unique UUID per payment event), strictly match eventId
            if (eventIdParam) {
              return t.eventId === eventIdParam;
            }
            // Fallback: match synthetic deterministic ID or same amount/merchant in short 5-minute window
            if (t.eventId && t.eventId === effectiveEventId) return true;
            if (t.amount === parseFloat(parsedAmount)) {
              const sameM = t.merchant && t.merchant.trim().toLowerCase() === parsedMerchant.trim().toLowerCase();
              if (sameM) {
                const diffMin = Math.abs(new Date(transactionDate).getTime() - new Date(t.date).getTime()) / (1000 * 60);
                if (diffMin < 5) return true;
              }
            }
            return false;
          });

          if (isDuplicate) {
            setDuplicateNotice(`עסקה על סך ₪${parsedAmount} ב-${parsedMerchant || 'בית עסק'} כבר נקלטה במערכת (מניעת כפילות).`);
            setTimeout(() => setDuplicateNotice(null), 5000);
            return;
          }
        }

        const detectedCategory = parsedMerchant ? (detectCategoryForMerchant(parsedMerchant, allTransactions) || 'אחר') : 'אחר';

        openAddModal({
          initialData: {
            amount: parsedAmount,
            merchant: parsedMerchant || undefined,
            note: parsedNote || parsedMerchant,
            category: detectedCategory,
            paymentMethod: paymentMethod,
            cardLast4: cardLast4Param || undefined,
            cardLabel: cardParam || undefined,
            cardId: matchedCardId,
            eventId: effectiveEventId,
            date: transactionDate,
            occurredAt: occurredAt,
            capturedAt: capturedAt,
            source: source
          }
        });
      }

      return () => {
        window.removeEventListener('message', handleMessage);
      };
    }
  }, [allTransactions, paymentCards, syncToken]);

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

  const monthNames = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const monthDisplay = `${monthNames[currentMonth.getMonth()]} ${currentMonth.getFullYear()}`;

  const firstName = React.useMemo(() => {
    if (!mounted || !user) return 'אורח';
    const name = user.displayName?.trim() || user.username?.trim();
    if (!name) return 'אורח';
    const firstWord = name.split(/\s+/)[0];
    return firstWord || 'אורח';
  }, [mounted, user]);

  const currentDateFormatted = React.useMemo(() => {
    if (!mounted) return '';
    const now = new Date();
    return now.toLocaleDateString('he-IL', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }, [mounted]);

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-4 sm:space-y-5 pb-28 md:pb-10 selection:bg-blue-500/30">
      
      {/* Unified Header */}
      <UnifiedHeader
        title={`ברוך הבא, ${firstName}`}
        subtitle={mounted && currentDateFormatted ? currentDateFormatted : undefined}
        inlineControls={true}
        action={
          <button
            type="button"
            onClick={() => widgetLayout.openStudio('catalog')}
            className="c2s-btn-tap min-h-[42px] sm:min-h-[44px] max-w-[92px] sm:max-w-none inline-flex items-center justify-center gap-1 sm:gap-1.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl font-bold shadow-xs transition-all cursor-pointer whitespace-nowrap focus-visible:ring-2 focus-visible:ring-blue-500/40 outline-none"
            title="הוספת ווידג׳ט מידע ופריסטים"
            aria-label="הוספת ווידג׳ט"
          >
            <Plus size={15} className="shrink-0 stroke-[2.75] sm:w-[17px] sm:h-[17px]" />
            <span className="text-[10px] sm:text-xs font-extrabold leading-[1.05] sm:leading-none text-right">
              הוספת
              <br className="sm:hidden" /> ווידג׳ט
            </span>
          </button>
        }
        controls={
          <div className="flex items-center bg-white border border-slate-200/90 rounded-2xl p-0.5 sm:p-1 shrink-0 shadow-[var(--c2s-shadow-xs)]">
            <button 
              onClick={handlePrevMonth} 
              className="min-w-[34px] min-h-[34px] sm:min-w-[40px] sm:min-h-[40px] inline-flex items-center justify-center rounded-xl hover:bg-slate-100 transition-colors text-slate-600 cursor-pointer c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
              title="חודש קודם"
              aria-label="חודש קודם"
            >
              <ChevronRight size={15} />
            </button>
            <div className="flex flex-col items-center min-w-[68px] sm:min-w-[110px] px-1 sm:px-2.5 select-none">
              <span className="text-[11px] sm:text-sm font-black tracking-wide text-slate-800 whitespace-nowrap tabular-nums">
                {monthDisplay}
              </span>
            </div>
            <button 
              onClick={handleNextMonth} 
              className="min-w-[34px] min-h-[34px] sm:min-w-[40px] sm:min-h-[40px] inline-flex items-center justify-center rounded-xl hover:bg-slate-100 transition-colors text-slate-600 cursor-pointer c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
              title="חודש הבא"
              aria-label="חודש הבא"
            >
              <ChevronLeft size={15} />
            </button>
          </div>
        }
      />

      {/* Duplicate notice banner */}
      {duplicateNotice && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-4 rounded-2xl flex items-center justify-between gap-3 text-sm font-medium animate-in fade-in slide-in-from-top-2 shadow-[var(--c2s-shadow-xs)]">
          <div className="flex items-center gap-2.5">
            <span className="text-lg shrink-0">⚠️</span>
            <span>{duplicateNotice}</span>
          </div>
          <button 
            onClick={() => setDuplicateNotice(null)}
            className="min-h-[36px] text-amber-800 hover:text-amber-950 font-bold text-xs bg-amber-100 hover:bg-amber-200/70 px-3 py-1.5 rounded-xl transition-colors shrink-0 c2s-btn-tap cursor-pointer"
          >
            סגור
          </button>
        </div>
      )}

      {/* Widget Layout Preset Bar & Edit Controls */}
      <WidgetPresetBar layout={widgetLayout} />

      {/* Dynamic Reorderable Dashboard Widgets */}
      <div className="grid grid-cols-12 gap-4 sm:gap-6 items-stretch">
        {widgetLayout.visibleWidgets.map((widgetConfig, widgetIndex) => {
          const renderWidgetContent = (): React.ReactNode => {
            switch (widgetConfig.id) {
              case 'hero_banner':
                return <HeroBanner />;
              case 'quick_actions':
                return (
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
        <button 
          onClick={() => openBankScanner()}
          className="flex flex-col items-center justify-center p-4 sm:p-5 min-h-[96px] sm:min-h-[112px] bg-gradient-to-br from-indigo-600 via-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 border border-indigo-500/30 rounded-2xl transition-all group shadow-md shadow-indigo-600/20 cursor-pointer relative overflow-hidden c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50"
          title="ייבוא קובץ דוח תנועות (Excel / CSV) או סריקת צילום מסך"
        >
          <span className="absolute top-2 right-2 bg-amber-400 text-slate-950 text-[10px] font-black px-1.5 py-0.5 rounded-md shadow-xs flex items-center gap-0.5">
            <Sparkles size={10} /> חדש
          </span>
          <div className="bg-white/20 p-2.5 rounded-xl mb-2 group-hover:scale-105 transition-transform">
            <Camera size={20} className="text-white" />
          </div>
          <span className="text-xs sm:text-sm font-bold text-white text-center">ייבוא דוח / סריקת עו״ש</span>
        </button>

        <button 
          onClick={() => openAddModal()}
          className="flex flex-col items-center justify-center p-4 sm:p-5 min-h-[96px] sm:min-h-[112px] bg-blue-600 hover:bg-blue-700 border border-blue-500/30 rounded-2xl transition-all group shadow-md shadow-blue-600/20 cursor-pointer c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
        >
          <div className="bg-white/20 p-2.5 rounded-xl mb-2 group-hover:scale-105 transition-transform">
            <Plus size={20} className="text-white" />
          </div>
          <span className="text-xs sm:text-sm font-bold text-white text-center">הוספת תנועה</span>
        </button>
        
        <Link 
          href="/budget-limits" 
          prefetch={false}
          onClick={(e) => navigateTo('/budget-limits', e)}
          className="flex flex-col items-center justify-center p-4 sm:p-5 min-h-[96px] sm:min-h-[112px] bg-white border border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/60 rounded-2xl transition-all group shadow-[var(--c2s-shadow-xs)] c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
        >
          <div className="bg-emerald-50 p-2.5 rounded-xl mb-2 group-hover:bg-emerald-100 transition-colors">
            <PieChart size={20} className="text-emerald-600" />
          </div>
          <span className="text-xs sm:text-sm font-bold text-slate-800 text-center">ניהול תקציב</span>
        </Link>
        
        <Link 
          href="/savings" 
          prefetch={false}
          onClick={(e) => navigateTo('/savings', e)}
          className="flex flex-col items-center justify-center p-4 sm:p-5 min-h-[96px] sm:min-h-[112px] bg-white border border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/60 rounded-2xl transition-all group shadow-[var(--c2s-shadow-xs)] c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
        >
          <div className="bg-blue-50 p-2.5 rounded-xl mb-2 group-hover:bg-blue-100 transition-colors">
            <Target size={20} className="text-blue-600" />
          </div>
          <span className="text-xs sm:text-sm font-bold text-slate-800 text-center">יעדי חיסכון</span>
        </Link>

        <Link
          href="/ai-advisor"
          prefetch={false}
          onClick={(e) => navigateTo('/ai-advisor', e)}
          className="col-span-2 sm:col-span-4 flex items-center gap-3 min-h-[68px] px-4 sm:px-5 py-3 rounded-2xl bg-gradient-to-l from-violet-600 via-indigo-600 to-blue-600 hover:brightness-110 text-white shadow-md shadow-indigo-600/25 transition-all c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/50"
        >
          <span className="bg-white/20 p-2.5 rounded-xl shrink-0">
            <Bot size={22} className="text-white" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm sm:text-base font-black text-white">שאל את היועץ AI</span>
            <span className="block text-[11px] sm:text-xs text-white/80">תשובות על ההוצאות והתקציב שלך</span>
          </span>
          <ChevronLeft size={20} className="shrink-0 text-white/80" />
        </Link>
      </div>
                );
              case 'apple_pay_banner':
                return (
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 border border-slate-800 rounded-2xl p-4 sm:px-5 text-white shadow-[var(--c2s-shadow-sm)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3.5 shrink-0">
        <div className="flex items-center gap-3.5">
          <div className="bg-white/10 p-2.5 rounded-xl shrink-0 border border-white/10">
            <svg className="w-5 h-5 text-white" viewBox="0 0 384 512" fill="currentColor">
              <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/>
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm tracking-tight">Apple Pay</span>
              <span className="bg-emerald-500/20 text-emerald-300 text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-500/30">חיבור אוטומטי</span>
            </div>
            <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">קליטה אוטומטית מלאה של הוצאות ברקע ללא צורך בפתיחת האפליקציה</p>
          </div>
        </div>
        <button 
          onClick={() => setIsApplePayGuideOpen(true)}
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs px-4 py-2.5 rounded-xl transition-all shrink-0 shadow-xs cursor-pointer c2s-btn-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          הגדר אוטומציה למכשיר
        </button>
      </div>
                );
              case 'analytics_preview':
                return (
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 md:p-5 shadow-[var(--c2s-shadow-sm)] space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl shrink-0">
              <PieChart size={20} />
            </div>
            <h3 className="text-base sm:text-lg font-black text-slate-800 tracking-tight">חלון לניתוח הפיננסי</h3>
          </div>
          <Link 
            href="/analytics" 
            prefetch={false}
            onClick={(e) => navigateTo('/analytics', e)}
            className="min-h-[38px] inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100/80 px-3.5 py-2 rounded-xl transition-colors shrink-0 c2s-btn-tap"
          >
            <span>לניתוח המלא</span>
            <ArrowLeft size={14} />
          </Link>
        </div>

        {/* 4 Cards Grid - Compact Focused Square Tiles (2x2 on mobile, 4 in row on desktop) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          {/* Card 1: Top Expense Categories (Compact) */}
          <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3 flex flex-col self-start shadow-[var(--c2s-shadow-xs)]">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold text-slate-800">הוצאות מובילות</span>
              <span className="text-[10px] text-slate-500 font-bold bg-slate-200/70 px-1.5 py-0.5 rounded-md">טופ 3</span>
            </div>
            {analyticsSummary.topCategories.length === 0 ? (
              <div className="py-1.5 text-center text-[11px] text-slate-400 font-medium">טרם נרשמו החודש</div>
            ) : (
              <div className="space-y-1">
                {analyticsSummary.topCategories.slice(0, 2).map((c, i) => (
                  <div key={i} className="flex justify-between items-center text-[11px] gap-2">
                    <span className="text-slate-600 font-medium truncate">{c.name}</span>
                    <span className="font-bold text-slate-900 tabular-nums shrink-0" dir="ltr">₪{c.amount.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card 2: Car & Mobility */}
          {hiddenCards.car ? (
            <div 
              onClick={(e) => toggleHideCard('car', e)}
              className="bg-amber-50/50 hover:bg-amber-100/60 border border-dashed border-amber-200/90 rounded-2xl p-3 flex items-center justify-between text-amber-800 hover:text-amber-950 transition-all cursor-pointer min-h-[54px] group"
              title="לחץ להצגת כרטיס רכב וניידות"
            >
              <div className="flex items-center gap-2">
                <Car size={16} className="opacity-75 group-hover:opacity-100 shrink-0" />
                <span className="text-xs font-bold">רכב (מוסתר)</span>
              </div>
              <button 
                type="button" 
                onClick={(e) => toggleHideCard('car', e)}
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl hover:bg-amber-200/60 transition-colors cursor-pointer"
                title="הצג כרטיס"
                aria-label="הצג כרטיס רכב"
              >
                <Eye size={15} />
              </button>
            </div>
          ) : (
            <div 
              role="link"
              tabIndex={0}
              onClick={(e) => navigateTo('/analytics', e)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') navigateTo('/analytics'); }}
              className="bg-gradient-to-br from-amber-50/70 to-orange-50/30 hover:from-amber-100/60 hover:to-orange-100/40 border border-amber-200/80 rounded-2xl p-3.5 flex flex-col justify-between transition-all group shadow-[var(--c2s-shadow-xs)] cursor-pointer min-h-[130px] sm:min-h-[144px] relative"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-slate-800 truncate">רכב וניידות</span>
                  <div className="flex items-center gap-1">
                    <button 
                      type="button"
                      onClick={(e) => toggleHideCard('car', e)}
                      className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-amber-200/50 rounded-lg transition-colors cursor-pointer"
                      title="הסתר/מזער כרטיס"
                      aria-label="הסתר כרטיס רכב"
                    >
                      <EyeOff size={14} />
                    </button>
                    <div className="p-1.5 bg-amber-500/15 text-amber-600 rounded-lg shrink-0">
                      <Car size={15} />
                    </div>
                  </div>
                </div>
                <div className="mt-1">
                  <div className="text-lg sm:text-xl font-black text-slate-900 tracking-tight tabular-nums" dir="ltr">
                    ₪{analyticsSummary.carTotal.toLocaleString()}
                  </div>
                </div>
              </div>
              <div className="pt-2.5 border-t border-amber-200/60 text-[11px] text-amber-800 font-bold flex items-center justify-between">
                <span>ניהול רכב</span>
                <ArrowLeft size={12} className="group-hover:-translate-x-0.5 transition-transform" />
              </div>
            </div>
          )}

          {/* Card 3: Home & Living */}
          {hiddenCards.home ? (
            <div 
              onClick={(e) => toggleHideCard('home', e)}
              className="bg-emerald-50/50 hover:bg-emerald-100/60 border border-dashed border-emerald-200/90 rounded-2xl p-3 flex items-center justify-between text-emerald-800 hover:text-emerald-950 transition-all cursor-pointer min-h-[54px] group"
              title="לחץ להצגת כרטיס הוצאות הבית"
            >
              <div className="flex items-center gap-2">
                <Home size={16} className="opacity-75 group-hover:opacity-100 shrink-0" />
                <span className="text-xs font-bold">הבית (מוסתר)</span>
              </div>
              <button 
                type="button" 
                onClick={(e) => toggleHideCard('home', e)}
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl hover:bg-emerald-200/60 transition-colors cursor-pointer"
                title="הצג כרטיס"
                aria-label="הצג כרטיס הבית"
              >
                <Eye size={15} />
              </button>
            </div>
          ) : (
            <div 
              role="link"
              tabIndex={0}
              onClick={(e) => navigateTo('/analytics', e)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') navigateTo('/analytics'); }}
              className="bg-gradient-to-br from-emerald-50/70 to-teal-50/30 hover:from-emerald-100/60 hover:to-teal-100/40 border border-emerald-200/80 rounded-2xl p-3.5 flex flex-col justify-between transition-all group shadow-[var(--c2s-shadow-xs)] cursor-pointer min-h-[130px] sm:min-h-[144px] relative"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-slate-800 truncate">הוצאות הבית</span>
                  <div className="flex items-center gap-1">
                    <button 
                      type="button"
                      onClick={(e) => toggleHideCard('home', e)}
                      className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-emerald-200/50 rounded-lg transition-colors cursor-pointer"
                      title="הסתר/מזער כרטיס"
                      aria-label="הסתר כרטיס הבית"
                    >
                      <EyeOff size={14} />
                    </button>
                    <div className="p-1.5 bg-emerald-500/15 text-emerald-600 rounded-lg shrink-0">
                      <Home size={15} />
                    </div>
                  </div>
                </div>
                <div className="mt-1">
                  <div className="text-lg sm:text-xl font-black text-slate-900 tracking-tight tabular-nums" dir="ltr">
                    ₪{analyticsSummary.homeTotal.toLocaleString()}
                  </div>
                </div>
              </div>
              <div className="pt-2.5 border-t border-emerald-200/60 text-[11px] text-emerald-800 font-bold flex items-center justify-between">
                <span>ניהול הבית</span>
                <ArrowLeft size={12} className="group-hover:-translate-x-0.5 transition-transform" />
              </div>
            </div>
          )}

          {/* Card 4: Subscriptions & Streaming */}
          {hiddenCards.subs ? (
            <div 
              onClick={(e) => toggleHideCard('subs', e)}
              className="bg-purple-50/50 hover:bg-purple-100/60 border border-dashed border-purple-200/90 rounded-2xl p-3 flex items-center justify-between text-purple-800 hover:text-purple-950 transition-all cursor-pointer min-h-[54px] group"
              title="לחץ להצגת כרטיס מנויים דיגיטליים"
            >
              <div className="flex items-center gap-2">
                <Tv size={16} className="opacity-75 group-hover:opacity-100 shrink-0" />
                <span className="text-xs font-bold">מנויים (מוסתר)</span>
              </div>
              <button 
                type="button" 
                onClick={(e) => toggleHideCard('subs', e)}
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl hover:bg-purple-200/60 transition-colors cursor-pointer"
                title="הצג כרטיס"
                aria-label="הצג כרטיס מנויים"
              >
                <Eye size={15} />
              </button>
            </div>
          ) : (
            <div 
              role="link"
              tabIndex={0}
              onClick={(e) => navigateTo('/analytics', e)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') navigateTo('/analytics'); }}
              className="bg-gradient-to-br from-purple-50/70 to-indigo-50/30 hover:from-purple-100/60 hover:to-indigo-100/40 border border-purple-200/80 rounded-2xl p-3.5 flex flex-col justify-between transition-all group shadow-[var(--c2s-shadow-xs)] cursor-pointer min-h-[130px] sm:min-h-[144px] relative"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-slate-800 truncate">מנויים דיגיטליים</span>
                  <div className="flex items-center gap-1">
                    <button 
                      type="button"
                      onClick={(e) => toggleHideCard('subs', e)}
                      className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-purple-200/50 rounded-lg transition-colors cursor-pointer"
                      title="הסתר/מזער כרטיס"
                      aria-label="הסתר כרטיס מנויים"
                    >
                      <EyeOff size={14} />
                    </button>
                    <div className="p-1.5 bg-purple-500/15 text-purple-600 rounded-lg shrink-0">
                      <Tv size={15} />
                    </div>
                  </div>
                </div>
                <div className="mt-1">
                  <div className="text-lg sm:text-xl font-black text-slate-900 tracking-tight tabular-nums" dir="ltr">
                    ₪{analyticsSummary.subsTotal.toLocaleString()}
                  </div>
                </div>
              </div>
              <div className="pt-2.5 border-t border-purple-200/60 text-[11px] text-purple-800 font-bold flex items-center justify-between">
                <span>מעקב מנויים</span>
                <ArrowLeft size={12} className="group-hover:-translate-x-0.5 transition-transform" />
              </div>
            </div>
          )}
        </div>
      </div>
                );
              case 'weekly_pulse':
                return <WeeklyPulseCard allTransactions={allTransactions} onNavigate={navigateTo} />;
              case 'travel_budget':
                return <TravelBudgetWidget />;
              case 'recent_transactions':
                return (
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[var(--c2s-shadow-sm)] overflow-hidden flex flex-col min-h-[260px] h-full">
            <div className="flex justify-between items-center px-4 py-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-slate-800 tracking-tight">תנועות אחרונות</h3>
                <button 
                  onClick={() => {
                    setIsAllTransactionsModalOpen(true);
                    setTimeout(() => searchInputRef.current?.focus(), 150);
                  }}
                  className="min-h-[34px] inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 hover:text-blue-600 bg-slate-100 hover:bg-blue-50 px-2.5 py-1 rounded-xl transition-colors cursor-pointer c2s-btn-tap"
                  title="חיפוש בתנועות ובדיקת עלויות"
                >
                  <Search size={12} />
                  <span>חיפוש</span>
                </button>
              </div>
              <button 
                onClick={() => setIsAllTransactionsModalOpen(true)}
                className="min-h-[34px] text-xs text-blue-600 hover:text-blue-700 inline-flex items-center font-bold px-2.5 py-1 rounded-xl hover:bg-blue-50 transition-colors cursor-pointer tabular-nums c2s-btn-tap"
              >
                לכל התנועות ({transactions.length}) <ArrowLeft size={12} className="mr-1" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 flex-1 overflow-y-auto">
              {transactions.length === 0 ? (
                <div className="p-8 text-center flex flex-col items-center justify-center gap-2">
                  <p className="text-slate-400 text-sm font-medium">אין תנועות החודש.</p>
                  <button
                    onClick={() => openAddModal()}
                    className="text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100/80 px-3 py-1.5 rounded-xl transition-colors cursor-pointer c2s-btn-tap"
                  >
                    + הוסף תנועה ראשונה
                  </button>
                </div>
              ) : (
                sortedRecentTransactions.slice(0, 5).map(t => (
                  <div 
                    key={t.id} 
                    className="w-full text-right flex justify-between items-center px-4 py-3 hover:bg-slate-50/80 transition-colors group"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className={`p-2 rounded-xl shrink-0 ${t.type === 'expense' ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}>
                        {t.type === 'expense' ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}
                      </div>
                      <div className="min-w-0 flex-1 pr-1">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-bold text-slate-800 truncate">
                            {t.note || t.merchant || t.category}
                          </p>
                          {t.source === 'wallet' && (
                            <span className="text-[10px] bg-blue-100 text-blue-700 font-bold px-1.5 py-0.5 rounded-full shrink-0">
                              Wallet
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 truncate flex items-center gap-1.5 mt-0.5">
                          <span className="tabular-nums">{new Date(t.date).toLocaleDateString('he-IL')}</span>
                          {(t.note || t.merchant) && <span className="opacity-70">• {t.category}</span>}
                          {t.paymentMethod && <span className="opacity-70">• {t.paymentMethod}</span>}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 md:gap-2.5 shrink-0 mr-2">
                      <span dir="ltr" className={`text-sm font-black tabular-nums ${t.type === 'expense' ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {t.type === 'expense' ? '-' : '+'}₪{t.amount.toLocaleString()}
                      </span>
                      <div className="flex items-center gap-0.5 border-r border-slate-100 pr-1.5">
                        <button 
                          onClick={(e) => { e.stopPropagation(); openAddModal({ editingTransaction: t }); }}
                          className="min-w-[36px] min-h-[36px] sm:min-w-[38px] sm:min-h-[38px] inline-flex items-center justify-center text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors cursor-pointer c2s-btn-tap"
                          title="ערוך תנועה"
                          aria-label="ערוך תנועה"
                        >
                          <Edit2 size={15} />
                        </button>
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            promptDeleteTransaction(t);
                          }}
                          className="min-w-[36px] min-h-[36px] sm:min-w-[38px] sm:min-h-[38px] inline-flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer c2s-btn-tap"
                          title="מחק תנועה"
                          aria-label="מחק תנועה"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
                );
              case 'savings_goals':
                return (
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[var(--c2s-shadow-sm)] overflow-hidden flex flex-col min-h-[260px] h-full">
            <div className="flex justify-between items-center px-4 py-3 border-b border-slate-100 shrink-0">
              <h3 className="text-sm font-black text-slate-800 tracking-tight">יעדי חיסכון</h3>
              <Link href="/savings" prefetch={false} onClick={(e) => navigateTo('/savings', e)} className="min-h-[34px] text-xs text-blue-600 hover:text-blue-700 inline-flex items-center font-bold px-2.5 py-1 rounded-xl hover:bg-blue-50 transition-colors c2s-btn-tap">
                הכל <ArrowLeft size={12} className="mr-1" />
              </Link>
            </div>
            <div className="flex-1 p-3 space-y-2 overflow-y-auto">
              {(!goals || goals.length === 0) ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-400 text-sm py-8 gap-2">
                  <span>טרם הוגדרו יעדי חיסכון.</span>
                  <Link href="/savings" prefetch={false} onClick={(e) => navigateTo('/savings', e)} className="text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100/80 px-3 py-1.5 rounded-xl transition-colors">
                    + הוסף יעד חיסכון
                  </Link>
                </div>
              ) : (
                goals.slice(0, 4).map((goal: any) => {
                  const pct = Math.min(Math.round((goal.currentAmount / goal.targetAmount) * 100), 100);
                  return (
                    <Link key={goal.id} href="/savings" prefetch={false} onClick={(e) => navigateTo('/savings', e)} className="flex gap-3 items-center p-2.5 rounded-xl hover:bg-slate-50/80 transition-colors">
                      {goal.image ? (
                        <img src={goal.image} alt={goal.title} className="w-10 h-10 rounded-xl object-cover shrink-0 border border-slate-200/60" />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center shrink-0">
                          <Target size={18} className="text-blue-600" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-center mb-1.5">
                          <p className="text-sm font-bold text-slate-800 truncate">{goal.title}</p>
                          <span className="text-xs font-bold text-slate-500 shrink-0 mr-2 tabular-nums" dir="ltr">{pct}%</span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-600 rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </Link>
                  );
                })
              )}
            </div>
          </div>
                );
              case 'budget_status':
                return (
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[var(--c2s-shadow-sm)] overflow-hidden flex flex-col min-h-[260px] h-full">
            <div className="flex justify-between items-center px-4 py-3 border-b border-slate-100 shrink-0">
              <h3 className="text-sm font-black text-slate-800 tracking-tight">סטטוס תקציב</h3>
              <Link href="/budget-limits" prefetch={false} onClick={(e) => navigateTo('/budget-limits', e)} className="min-h-[34px] text-xs text-blue-600 hover:text-blue-700 inline-flex items-center font-bold px-2.5 py-1 rounded-xl hover:bg-blue-50 transition-colors c2s-btn-tap">
                הכל <ArrowLeft size={12} className="mr-1" />
              </Link>
            </div>
            <div className="divide-y divide-slate-100/80 flex-1 overflow-y-auto">
              {(!sharedBudgets || sharedBudgets.length === 0) ? (
                <div className="p-8 text-center text-slate-400 text-sm flex flex-col items-center justify-center gap-2">
                  <span>לא הוגדרו תקרות תקציב לקטגוריות.</span>
                  <Link href="/budget-limits" prefetch={false} onClick={(e) => navigateTo('/budget-limits', e)} className="text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100/80 px-3 py-1.5 rounded-xl transition-colors">
                    הגדר יעדי תקציב
                  </Link>
                </div>
              ) : (
                sharedBudgets.slice(0, 5).map((budget) => {
                  const spend = transactions.filter(t => t.type === 'expense' && t.category === budget.category).reduce((sum, t) => sum + t.amount, 0);
                  const pct = Math.min((spend / budget.limit) * 100, 100);
                  const isOver = spend >= budget.limit;
                  const isWarning = !isOver && pct >= 80;
                  const StatusIcon = isOver ? ShieldAlert : isWarning ? AlertTriangle : ShieldCheck;
                  const color = isOver ? 'text-rose-500' : isWarning ? 'text-amber-500' : 'text-emerald-500';
                  const barColor = isOver ? 'bg-rose-500' : isWarning ? 'bg-amber-400' : 'bg-emerald-500';
                  return (
                    <div key={budget.category} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50/60 transition-colors">
                      <StatusIcon size={16} className={`shrink-0 ${color}`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-800 truncate">{budget.category}</p>
                        <div className="mt-1.5 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full transition-all duration-500 ${barColor}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <div className="text-left shrink-0 tabular-nums" dir="ltr">
                        <p className={`text-xs font-black ${isOver ? 'text-rose-600' : 'text-slate-800'}`}>
                          ₪{Number.isInteger(spend) ? spend.toLocaleString() : spend.toLocaleString('he-IL', { maximumFractionDigits: 1 })} / ₪{budget.limit.toLocaleString()}
                        </p>
                        <p className="text-[10px] text-slate-400 font-bold text-left">{pct.toFixed(0)}%</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
                );
              case 'ai_insights':
                return (
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[var(--c2s-shadow-sm)] overflow-hidden flex flex-col min-h-[260px] h-full">
            <div className="px-4 py-3 border-b border-slate-100 shrink-0 flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-800 tracking-tight">תובנות חכמות</h3>
              <span className="text-[10px] font-bold bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full">ניתוח אוטומטי</span>
            </div>
            <div className="flex-1 p-3.5 space-y-2.5 overflow-y-auto">
              {(() => {
                const groceryKeywords = ['סופר או מכולת', 'סופר ופארם', 'סופר', 'מכולת', 'שופרסל', 'רמי לוי', 'יוחננוף', 'קרפור', 'אושר עד', 'ויקטורי', 'מזון', 'ירקן', 'קצב'];
                const groceries = transactions.filter(t => {
                  if (t.type !== 'expense') return false;
                  const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
                  return t.category === 'סופר או מכולת' || groceryKeywords.some(kw => str.includes(kw));
                }).reduce((sum, t) => sum + t.amount, 0);

                const restaurantKeywords = ['מסעדות ובילויים', 'מסעדות', 'בילויים', 'קפה', 'בית קפה', 'וולט', 'wolt', 'תן ביס', 'משלוח', 'פאב', 'בר', 'פיצה', 'המבורגר'];
                const restaurants = transactions.filter(t => {
                  if (t.type !== 'expense') return false;
                  const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
                  return t.category === 'מסעדות ובילויים' || restaurantKeywords.some(kw => str.includes(kw));
                }).reduce((sum, t) => sum + t.amount, 0);

                const carFuel = transactions.filter(t => {
                  if (t.type !== 'expense') return false;
                  if (NON_CAR_CATEGORIES.has(t.category)) return false;
                  if (CAR_DIRECT_CATEGORIES.has(t.category)) return true;
                  const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
                  return CAR_KEYWORDS.some(kw => str.includes(kw));
                }).reduce((sum, t) => sum + t.amount, 0);

                const subKeywords = ['netflix', 'נטפליקס', 'youtube', 'יוטיוב', 'spotify', 'ספוטיפיי', 'chatgpt', 'openai', 'midjourney', 'claude', 'gemini', 'apple', 'icloud', 'google one', 'סטרימינג', 'מנוי', 'דיגיטליים', 'תוכנה', 'ai'];
                const subs = transactions.filter(t => {
                  if (t.type !== 'expense') return false;
                  const str = `${t.category} ${t.merchant || ''} ${t.note || ''}`.toLowerCase();
                  return t.category === 'מנויים (נטפליקס וכו׳)' || t.category === 'מנויים (נטפליקס וכו\')' || subKeywords.some(kw => str.includes(kw));
                }).reduce((sum, t) => sum + t.amount, 0);

                const formattedGroceries = Number.isInteger(groceries) ? groceries.toLocaleString() : groceries.toLocaleString('he-IL', { maximumFractionDigits: 1 });
                const formattedRestaurants = Number.isInteger(restaurants) ? restaurants.toLocaleString() : restaurants.toLocaleString('he-IL', { maximumFractionDigits: 1 });
                const hasAnyInsight = (restaurants > 0 || groceries > 0) || carFuel > 500 || subs > 0;

                if (!hasAnyInsight) {
                  return (
                    <div className="h-full flex flex-col items-center justify-center text-center py-6 px-4 text-slate-400 text-xs gap-1.5">
                      <Sparkles size={20} className="text-indigo-400 mb-1" />
                      <p className="font-bold text-slate-600">תובנות יופיעו עם הזנת תנועות החודש</p>
                      <p className="text-slate-400">המערכת מנתחת דפוסי קניות בסופר, מסעדות, רכב ומנויים באופן אוטומטי.</p>
                    </div>
                  );
                }

                return (
                  <>
                    {(restaurants > 0 || groceries > 0) && (
                      <div className="bg-gradient-to-l from-indigo-50/80 to-white border border-indigo-100 p-3.5 rounded-xl relative overflow-hidden group hover:border-indigo-200 transition-colors">
                        <div className="absolute top-0 right-0 w-1 h-full bg-indigo-500" />
                        <div className="flex justify-between items-start mb-1.5">
                          <p className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                            <span className="bg-indigo-600 text-white px-1.5 py-0.5 rounded-md flex items-center gap-1 shadow-xs text-[10px]">✨ AI</span>
                            אוכל בחוץ מול בישול ביתי
                          </p>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          הוצאת <strong className="tabular-nums text-slate-800" dir="ltr">₪{formattedRestaurants}</strong> על מסעדות ו-<strong className="tabular-nums text-slate-800" dir="ltr">₪{formattedGroceries}</strong> בסופר.{' '}
                          {restaurants > groceries 
                            ? `המרת 2 ארוחות בחוץ לבישול ביתי תחסוך לך כ-₪${Math.round(restaurants * 0.2).toLocaleString()} החודש.`
                            : restaurants > 0 
                              ? `היחס בין קניות בסופר לאוכל בחוץ מאוזן ומצוין החודש!`
                              : `כל הכבוד! החודש בישלת בבית ולא נרשמו הוצאות על מסעדות.`}
                        </p>
                      </div>
                    )}
                    {carFuel > 500 && (
                      <div className="bg-gradient-to-l from-emerald-50/80 to-white border border-emerald-100 p-3.5 rounded-xl relative overflow-hidden group hover:border-emerald-200 transition-colors">
                        <div className="absolute top-0 right-0 w-1 h-full bg-emerald-500" />
                        <div className="flex justify-between items-start mb-1.5">
                          <p className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                            <span className="bg-emerald-600 text-white px-1.5 py-0.5 rounded-md flex items-center gap-1 shadow-xs text-[10px]">✨ AI</span>
                            ייעול הוצאות רכב ותחבורה
                          </p>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          הוצאות רכב הצטברו ל-<strong className="tabular-nums text-slate-800" dir="ltr">₪{carFuel.toLocaleString()}</strong>. שילוב של יום אחד בשבוע בתחבורה ציבורית או נסיעה משותפת יחסוך עד <strong className="tabular-nums text-slate-800" dir="ltr">₪{Math.round(carFuel * 0.15).toLocaleString()}</strong>.
                        </p>
                      </div>
                    )}
                    {subs > 0 && (
                      <div className="bg-gradient-to-l from-amber-50/80 to-white border border-amber-100 p-3.5 rounded-xl relative overflow-hidden group hover:border-amber-200 transition-colors">
                        <div className="absolute top-0 right-0 w-1 h-full bg-amber-500" />
                        <div className="flex justify-between items-start mb-1.5">
                          <p className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                            <span className="bg-amber-500 text-white px-1.5 py-0.5 rounded-md flex items-center gap-1 shadow-xs text-[10px]">✨ AI</span>
                            בדיקת מנויים תקופתית
                          </p>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          זיהינו חיובים של <strong className="tabular-nums text-slate-800" dir="ltr">₪{subs.toLocaleString()}</strong> למנויים דיגיטליים. האם אתה באמת משתמש בכולם? ביטול של מנוי אחד יכול לחסוך מאות שקלים בשנה.
                        </p>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
                );
              case 'burn_rate_widget':
                return <BurnRateWidget onNavigate={navigateTo} />;
              case 'net_worth_widget':
                return <NetWorthSummaryWidget onNavigate={navigateTo} />;
              case 'loans_widget':
                return <LoansSummaryWidget onNavigate={navigateTo} />;
              case 'hourly_widget':
                return <HourlyWorkSummaryWidget onNavigate={navigateTo} />;
              case 'wishlist_widget':
                return <WishlistCooldownWidget onNavigate={navigateTo} />;
              case 'payday_countdown':
                return <PaydayCountdownWidget />;
              default:
                return null;
            }
          };

          const content = renderWidgetContent();
          if (!content) return null;

          return (
            <WidgetItemShell
              key={widgetConfig.id}
              layout={widgetLayout}
              config={widgetConfig}
              index={widgetIndex}
            >
              {content}
            </WidgetItemShell>
          );
        })}
      </div>

      <DashboardInsightsCard transactions={allTransactions} budgets={sharedBudgets} />

      {/* All Transactions & Search Modal */}
      {isAllTransactionsModalOpen && mounted && createPortal(
        <div 
          className="c2s-modal-overlay fixed inset-0 z-[9999] flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-900/60 backdrop-blur-sm animate-in fade-in"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          <div 
            className="c2s-modal-panel bg-white rounded-3xl shadow-2xl border border-slate-200/80 w-full max-w-3xl flex flex-col max-h-[92vh] sm:max-h-[88vh] overflow-hidden animate-in zoom-in-95 duration-200"
            dir="rtl"
          >
            {/* Modal Header */}
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80 shrink-0">
              <div className="flex items-center gap-3">
                <div className={`p-2.5 rounded-2xl ${txSearchQuery.trim() ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-600'}`}>
                  {txSearchQuery.trim() ? <Search size={20} /> : <ArrowRightLeft size={20} />}
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                    {txSearchQuery.trim() ? 'חיפוש ובדיקת עלויות' : (txSearchScope === 'all' ? 'כל תנועות ההיסטוריה' : 'כל תנועות החודש')}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 font-medium tabular-nums">
                    {txSearchQuery.trim() 
                      ? `נמצאו ${filteredModalTransactions.length} תנועות עבור "${txSearchQuery}"` 
                      : `מציג ${filteredModalTransactions.length} תנועות`}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setIsAllTransactionsModalOpen(false)}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer c2s-btn-tap"
                title="סגור"
                aria-label="סגור"
              >
                <X size={20} />
              </button>
            </div>

            {/* Search Input & Quick Controls */}
            <div className="p-3 sm:p-4 border-b border-slate-100 bg-white flex flex-col gap-3 shrink-0">
              {/* Search input field */}
              <div className="relative w-full">
                <Search size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={txSearchQuery}
                  onChange={(e) => setTxSearchQuery(e.target.value)}
                  placeholder="חפש לפי שם עסק, מוצר, הערה, קטגוריה, סכום..."
                  className="w-full min-h-[46px] pr-10 pl-10 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 focus:ring-3 focus:ring-blue-500/12 rounded-2xl text-xs sm:text-sm font-medium outline-none transition-all placeholder:text-slate-400 text-slate-800"
                />
                {txSearchQuery && (
                  <button
                    onClick={() => setTxSearchQuery('')}
                    className="absolute left-2 top-1/2 -translate-y-1/2 min-w-[34px] min-h-[34px] inline-flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200/60 transition-colors cursor-pointer"
                    title="נקה חיפוש"
                    aria-label="נקה חיפוש"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Scope & Filters Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                {/* Scope switcher (Month vs All History) */}
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                  <button
                    onClick={() => setTxSearchScope('month')}
                    className={`min-h-[34px] px-3 py-1 rounded-lg font-bold text-xs transition-all cursor-pointer tabular-nums ${
                      txSearchScope === 'month'
                        ? 'bg-white text-blue-600 shadow-xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    חודש נוכחי ({transactions.length})
                  </button>
                  <button
                    onClick={() => setTxSearchScope('all')}
                    className={`min-h-[34px] px-3 py-1 rounded-lg font-bold text-xs transition-all cursor-pointer tabular-nums ${
                      txSearchScope === 'all'
                        ? 'bg-white text-blue-600 shadow-xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    כל ההיסטוריה ({(allTransactions || []).length})
                  </button>
                </div>

                {/* Filter Controls */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {/* Type Filter */}
                  <div className="flex items-center gap-0.5 bg-slate-100 p-1 rounded-xl">
                    <button
                      onClick={() => setTxTypeFilter('all')}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                        txTypeFilter === 'all' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      הכל
                    </button>
                    <button
                      onClick={() => setTxTypeFilter('expense')}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                        txTypeFilter === 'expense' ? 'bg-white text-rose-600 shadow-xs' : 'text-slate-500 hover:text-rose-600'
                      }`}
                    >
                      הוצאות
                    </button>
                    <button
                      onClick={() => setTxTypeFilter('income')}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                        txTypeFilter === 'income' ? 'bg-white text-emerald-600 shadow-xs' : 'text-slate-500 hover:text-emerald-600'
                      }`}
                    >
                      הכנסות
                    </button>
                  </div>

                  {/* Category Dropdown Filter */}
                  {availableCategories.length > 0 && (
                    <div className="relative">
                      <select
                        value={txCategoryFilter}
                        onChange={(e) => setTxCategoryFilter(e.target.value)}
                        className="min-h-[36px] bg-slate-100 border-none text-[11px] font-bold text-slate-700 rounded-xl px-3 py-1.5 outline-none cursor-pointer hover:bg-slate-200/70 transition-colors"
                      >
                        <option value="all">כל הקטגוריות ({availableCategories.length})</option>
                        {availableCategories.map(cat => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Reset Filters button if any active */}
                  {(txSearchQuery || txTypeFilter !== 'all' || txCategoryFilter !== 'all') && (
                    <button
                      onClick={() => {
                        setTxSearchQuery('');
                        setTxTypeFilter('all');
                        setTxCategoryFilter('all');
                      }}
                      className="min-h-[36px] px-2.5 py-1 text-[11px] font-bold text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                      title="איפוס כל הסינונים"
                    >
                      נקה הכל
                    </button>
                  )}

                  {/* Add Transaction Button */}
                  <button
                    onClick={() => openAddModal()}
                    className="mr-auto min-h-[36px] px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors shadow-xs shrink-0 cursor-pointer c2s-btn-tap"
                  >
                    <Plus size={13} />
                    <span>הוסף תנועה</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Cost & Search Summary Card (Answers "כמה עלה לי...") */}
            {(txSearchQuery.trim() || txCategoryFilter !== 'all' || txTypeFilter !== 'all') && (
              <div className="px-4 py-3 bg-gradient-to-r from-blue-50/90 to-indigo-50/70 border-b border-blue-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-600 text-white rounded-xl shadow-xs shrink-0">
                    <PieChart size={18} />
                  </div>
                  <div>
                    <div className="text-xs text-blue-900 font-medium">
                      {txSearchQuery.trim() ? (
                        <>סיכום עלות עבור <span className="font-bold underline decoration-blue-400">"{txSearchQuery.trim()}"</span> ({txSearchScope === 'all' ? 'בכל ההיסטוריה' : 'החודש'}):</>
                      ) : (
                        <>סיכום תנועות מסוננות ({txSearchScope === 'all' ? 'בכל ההיסטוריה' : 'החודש'}):</>
                      )}
                    </div>
                    <div className="flex items-baseline gap-2 mt-0.5 flex-wrap tabular-nums">
                      <span className="text-base sm:text-lg font-black text-slate-900" dir="ltr">
                        ₪{searchAggregation.totalExpenses.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500">
                        ({searchAggregation.expenseCount} הוצאות{searchAggregation.expenseCount > 0 ? `, ממוצע ₪${searchAggregation.avgExpense.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} לעסקה` : ''})
                      </span>
                      {searchAggregation.incomeCount > 0 && (
                        <span className="text-[11px] font-bold text-emerald-600 mr-2" dir="ltr">
                          +₪{searchAggregation.totalIncome.toLocaleString()} הכנסות ({searchAggregation.incomeCount})
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick toggle to all history if currently on month */}
                {txSearchScope === 'month' && (
                  <button
                    onClick={() => setTxSearchScope('all')}
                    className="min-h-[34px] text-[11px] font-bold text-blue-700 hover:text-blue-900 bg-white/90 hover:bg-white border border-blue-200 px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1 cursor-pointer shadow-xs self-end sm:self-center shrink-0 c2s-btn-tap"
                  >
                    <span>בדוק כמה עלה בכל ההיסטוריה</span>
                    <ArrowLeft size={11} />
                  </button>
                )}
              </div>
            )}

            {/* Transactions List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 sm:p-3">
              {filteredModalTransactions.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-sm flex flex-col items-center justify-center gap-3">
                  <div className="p-3 bg-slate-100 text-slate-400 rounded-2xl">
                    <Search size={28} />
                  </div>
                  <div>
                    <p className="font-bold text-slate-600">
                      {txSearchQuery.trim() ? `לא נמצאו תנועות התואמות לחיפוש "${txSearchQuery}"` : 'אין תנועות להצגה.'}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      {txSearchScope === 'month' 
                        ? 'האם ייתכן שההוצאה בוצעה בחודש אחר?' 
                        : 'נסה לחפש במילים אחרות או לאפס את הסינונים.'}
                    </p>
                  </div>
                  {txSearchScope === 'month' && (
                    <button
                      onClick={() => setTxSearchScope('all')}
                      className="mt-1 min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer c2s-btn-tap tabular-nums"
                    >
                      <Search size={14} />
                      <span>חפש בכל ההיסטוריה ({(allTransactions || []).length} תנועות)</span>
                    </button>
                  )}
                  {(txSearchQuery || txTypeFilter !== 'all' || txCategoryFilter !== 'all') && (
                    <button
                      onClick={() => {
                        setTxSearchQuery('');
                        setTxTypeFilter('all');
                        setTxCategoryFilter('all');
                      }}
                      className="min-h-[36px] px-3 py-1 text-xs font-bold text-slate-500 hover:text-blue-600 transition-colors cursor-pointer"
                    >
                      נקה חיפוש וסינונים
                    </button>
                  )}
                </div>
              ) : (
                filteredModalTransactions.map(t => (
                  <div 
                    key={t.id}
                    className="flex items-center justify-between p-3 sm:p-3.5 hover:bg-slate-50/80 rounded-2xl transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className={`p-2 rounded-xl shrink-0 ${t.type === 'expense' ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}>
                        {t.type === 'expense' ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}
                      </div>
                      <div className="min-w-0 flex-1 pr-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 break-words line-clamp-1">
                            {t.note || t.merchant || t.category}
                          </p>
                          <span className="text-[10px] sm:text-[11px] font-bold px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full shrink-0">
                            {t.category}
                          </span>
                          {t.source === 'wallet' && (
                            <span className="text-[9px] bg-blue-100 text-blue-700 font-bold px-1.5 py-0.5 rounded-full shrink-0">
                              Wallet
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] sm:text-xs text-slate-400 truncate flex items-center gap-1.5 mt-0.5">
                          <span className="tabular-nums">
                            {new Date(t.date).toLocaleDateString('he-IL', {
                              day: 'numeric',
                              month: 'numeric',
                              year: 'numeric'
                            })}
                          </span>
                          {t.paymentMethod && <span className="opacity-70">• {t.paymentMethod}</span>}
                          {t.merchant && t.note && t.merchant !== t.note && (
                            <span className="opacity-80 font-medium">• {t.merchant}</span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3.5 shrink-0 mr-2">
                      <span dir="ltr" className={`text-sm sm:text-base font-black tabular-nums ${t.type === 'expense' ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {t.type === 'expense' ? '-' : '+'}₪{t.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                      <div className="flex items-center gap-1 border-r border-slate-100 pr-2">
                        <button 
                          onClick={() => openAddModal({ editingTransaction: t })}
                          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors cursor-pointer c2s-btn-tap"
                          title="ערוך תנועה / שנה קטגוריה"
                          aria-label="ערוך תנועה"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            promptDeleteTransaction(t);
                          }}
                          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer c2s-btn-tap"
                          title="מחק תנועה"
                          aria-label="מחק תנועה"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 sm:p-4 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between shrink-0">
              <div className="text-xs text-slate-500 font-medium tabular-nums">
                סה״כ בתוצאות: <span className="font-bold text-slate-800">{filteredModalTransactions.length}</span> תנועות
              </div>
              <button
                onClick={() => setIsAllTransactionsModalOpen(false)}
                className="min-h-[42px] px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer c2s-btn-tap"
              >
                סגור
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Apple Pay Onboarding Guide Modal */}
      <ApplePayGuideModal
        isOpen={isApplePayGuideOpen}
        onClose={() => setIsApplePayGuideOpen(false)}
        syncToken={syncToken}
      />

      {/* Widget Catalog & Layout Presets Studio Modal */}
      <WidgetCatalogModal
        layout={widgetLayout}
        onQuickAddTransaction={() => openAddModal()}
      />
    </div>
  );
}




