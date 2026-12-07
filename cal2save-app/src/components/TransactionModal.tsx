'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronDown, Plus, CreditCard, Camera } from 'lucide-react';
import { useApp } from '@/context/TransactionContext';
import { detectCategoryForMerchant, extractMerchantKeywords } from '@/lib/merchantCategorizer';
import { triggerHaptic } from '@/lib/haptics';
import { TRAVEL_CATEGORIES, resolveTravelCategory } from '@/lib/tripExpenses';
import SaveConfirmOverlay, { SaveConfirmState } from '@/components/SaveConfirmOverlay';
import { useSaveConfirmation } from '@/hooks/useSaveConfirmation';

// Trip shown by default when adding a travel expense: the trip happening now, else the next one, else the latest
function pickDefaultTripId(trips: any[]): number | null {
  const list = (Array.isArray(trips) ? trips : []).filter(Boolean);
  if (list.length === 0) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const t = (s?: string) => (s ? new Date(s).getTime() : NaN);
  const ongoing = list.find(tr => t(tr.startDate) <= now.getTime() && now.getTime() <= t(tr.endDate));
  if (ongoing) return ongoing.id;
  const upcoming = list
    .filter(tr => t(tr.startDate) > now.getTime())
    .sort((a, b) => t(a.startDate) - t(b.startDate))[0];
  if (upcoming) return upcoming.id;
  return list[list.length - 1].id;
}

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingTransaction?: any;
  initialData?: {
    amount?: string;
    note?: string;
    merchant?: string;
    category?: string;
    paymentMethod?: string;
    cardLast4?: string;
    cardLabel?: string;
    cardId?: string;
    currency?: string;
    eventId?: string;
    date?: string;
    occurredAt?: string;
    capturedAt?: string;
    source?: 'wallet' | 'manual' | 'android' | 'bank';
    tripId?: number;
  };
}

export const MODAL_EXPENSE_CATEGORIES = [
  { name: 'סופר או מכולת', icon: '🛒', type: 'variable' },
  { name: 'פארם ותרופות', icon: '💊', type: 'variable' },
  { name: 'דלק / תחבורה', icon: '⛽', type: 'variable' },
  { name: 'מסעדות ובילויים', icon: '🍽️', type: 'variable' },
  { name: 'ביגוד והנעלה', icon: '👕', type: 'variable' },
  { name: 'טיפוח ומספרה', icon: '💅', type: 'variable' },
  { name: 'מתנות ואירועים', icon: '🎁', type: 'variable' },
  { name: 'בעלי חיים', icon: '🐾', type: 'variable' },
  { name: 'תחזוקת הבית', icon: '🛠️', type: 'variable' },
  { name: 'טיפול לרכב / טסט', icon: '🚗', type: 'variable' },
  { name: 'חניה וקנסות', icon: '🅿️', type: 'variable' },
  { name: 'קנסות ודוחות', icon: '👮', type: 'variable' },
  { name: 'תרומות ומעשרות', icon: '🤝', type: 'variable' },
  { name: 'משכנתא / שכירות', icon: '🏠', type: 'fixed' },
  { name: 'חשמל', icon: '⚡', type: 'fixed' },
  { name: 'מים', icon: '💧', type: 'fixed' },
  { name: 'ארנונה', icon: '🏛️', type: 'fixed' },
  { name: 'אינטרנט וסלולר', icon: '🌐', type: 'fixed' },
  { name: 'בתי ספר / גנים', icon: '🎒', type: 'fixed' },
  { name: 'חוגים ופנאי', icon: '🎨', type: 'fixed' },
  { name: 'דמי כיס לילדים', icon: '👦', type: 'variable', childOnly: true },
  { name: 'מוצרים לתינוקות', icon: '🍼', type: 'variable', childOnly: true },
  { name: 'מנויים (נטפליקס וכו׳)', icon: '📱', type: 'fixed' },
  { name: 'ביטוחים', icon: '🛡️', type: 'fixed' },
  { name: 'הלוואות', icon: '💳', type: 'fixed' },
  { name: 'הוצאת חירום (יום שחור)', icon: '🚨', type: 'variable' },
  { name: 'אחר', icon: '📥', type: 'variable' },
];

export const MODAL_INCOME_CATEGORIES = [
  { name: 'משכורת', icon: '💼', type: 'fixed' },
  { name: 'עסק עצמאי', icon: '🏢', type: 'variable' },
  { name: 'קריאת שירות', icon: '🛠️', type: 'variable' },
  { name: 'עבודה שעתית', icon: '⏱️', type: 'variable' },
  { name: 'הכנסה משכירות', icon: '🔑', type: 'fixed' },
  { name: 'משמרת יומית', icon: '🗓️', type: 'variable' },
  { name: 'בונוס / עמלות', icon: '💰', type: 'variable' },
  { name: 'מתנות', icon: '🎁', type: 'variable' },
  { name: 'אחר', icon: '📥', type: 'variable' },
];

export default function TransactionModal({ isOpen, onClose, editingTransaction, initialData }: TransactionModalProps) {
  const { 
    addTransaction, 
    updateTransaction, 
    deleteTransaction, 
    promptDeleteTransaction,
    allTransactions, 
    customCategories, 
    addCustomCategory, 
    deleteCustomCategory,
    paymentCards,
    addPaymentCard,
    currentMonth,
    setCurrentMonth,
    addShift,
    trips,
    addTripExpense,
    updateTripExpense,
    waitForCloudConfirmation
  } = useApp();
  // Confirmation for side edits inside the modal (e.g. deleting a custom category)
  const { confirmSave: confirmSideSave, saveOverlay: sideSaveOverlay } = useSaveConfirmation();

  // Success animation is shown only after the Firestore server acknowledged the write
  const [saveState, setSaveState] = useState<SaveConfirmState>('saving');

  // Travel budget ("תקציב חו״ל") expense mode
  const [isTravel, setIsTravel] = useState(false);
  const [travelTripId, setTravelTripId] = useState<number | null>(null);
  const [travelCategoryId, setTravelCategoryId] = useState<string>('');

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [isFixed, setIsFixed] = useState(false);
  const [amount, setAmount] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [customCategory, setCustomCategory] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [note, setNote] = useState('');
  const [hourlyHours, setHourlyHours] = useState('');
  const [hourlyRate, setHourlyRate] = useState('');
  const [cardLast4, setCardLast4] = useState<string | undefined>(undefined);
  const [cardLabel, setCardLabel] = useState<string | undefined>(undefined);
  const [cardId, setCardId] = useState<string | undefined>(undefined);
  const [eventId, setEventId] = useState<string | undefined>(undefined);
  const [occurredAt, setOccurredAt] = useState<string | undefined>(undefined);
  const [capturedAt, setCapturedAt] = useState<string | undefined>(undefined);
  const [source, setSource] = useState<'wallet' | 'manual' | 'android' | 'bank' | undefined>(undefined);
  const [isSuccess, setIsSuccess] = useState(false);
  const [successSummary, setSuccessSummary] = useState('');
  
  const getDefaultDateForMonth = (monthDate: Date) => {
    const today = new Date();
    const targetYear = monthDate.getFullYear();
    const targetMonth = monthDate.getMonth();
    const pad = (n: number) => String(n).padStart(2, '0');
    
    // If viewing the current calendar month & year, use today's exact date
    if (today.getFullYear() === targetYear && today.getMonth() === targetMonth) {
      return `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    }
    
    // If viewing another month (e.g. November):
    // Use today's day-of-month, clamped to the maximum days in that month
    const daysInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
    const day = Math.min(today.getDate(), daysInMonth);
    return `${targetYear}-${pad(targetMonth + 1)}-${pad(day)}`;
  };

  const defaultPaymentMethod = paymentCards.length > 0 ? `${paymentCards[0].name} *${paymentCards[0].last4}` : 'כרטיס אשראי';
  const [date, setDate] = useState(() => getDefaultDateForMonth(currentMonth || new Date()));
  const [paymentMethod, setPaymentMethod] = useState(defaultPaymentMethod);

  React.useEffect(() => {
    if (isOpen && editingTransaction) {
      setType(editingTransaction.type);
      setIsFixed(editingTransaction.isFixed);
      setAmount(editingTransaction.amount.toString());
      setNote(editingTransaction.note || editingTransaction.merchant || '');
      setDate(editingTransaction.date.split('T')[0]);
      const initialPm = editingTransaction.paymentMethod || defaultPaymentMethod;
      setPaymentMethod(initialPm);
      setCardLast4(editingTransaction.cardLast4 || (initialPm.match(/\*(\d{4})/)?.[1]) || undefined);
      setCardLabel(editingTransaction.cardLabel);
      setCardId(editingTransaction.cardId);
      setEventId(editingTransaction.eventId);
      setOccurredAt(editingTransaction.occurredAt);
      setCapturedAt(editingTransaction.capturedAt);
      setSource(editingTransaction.source);
      setHourlyHours('');
      setHourlyRate('');

      if (editingTransaction.tripId !== undefined && editingTransaction.tripId !== null) {
        setIsTravel(true);
        setTravelTripId(Number(editingTransaction.tripId));
        setTravelCategoryId(resolveTravelCategory(editingTransaction.travelCategoryId || editingTransaction.category).id);
      } else {
        setIsTravel(false);
        setTravelTripId(pickDefaultTripId(trips));
        setTravelCategoryId('');
      }
      
      const allKnownCatNames = [
        ...MODAL_EXPENSE_CATEGORIES, 
        ...MODAL_INCOME_CATEGORIES,
        ...customCategories
      ].map(c => c.name.trim().toLowerCase());

      const editCat = (editingTransaction.category || '').trim();
      if (allKnownCatNames.includes(editCat.toLowerCase()) || editCat === 'ללא קטגוריה') {
        setSelectedCategory(editCat === 'לא מסווג' || editCat === 'ללא קטגוריה' ? 'אחר' : editCat);
        setIsCustomCategory(false);
        setCustomCategory('');
      } else {
        setSelectedCategory('');
        setIsCustomCategory(true);
        setCustomCategory(editCat);
      }
    } else if (isOpen) {
      // Reset when opening for new transaction
      setType('expense');
      setIsFixed(false);
      setAmount(initialData?.amount || '');
      setNote(initialData?.note || initialData?.merchant || '');
      setCardLabel(initialData?.cardLabel);
      setCardId(initialData?.cardId);
      setEventId(initialData?.eventId);
      setOccurredAt(initialData?.occurredAt);
      setCapturedAt(initialData?.capturedAt);
      setSource(initialData?.source);
      setHourlyHours('');
      setHourlyRate('');

      const requestedTrip = initialData?.tripId !== undefined && (trips || []).some((t: any) => t && t.id === initialData.tripId);
      setIsTravel(Boolean(requestedTrip));
      setTravelTripId(requestedTrip ? Number(initialData!.tripId) : pickDefaultTripId(trips));
      setTravelCategoryId('');
      
      if (initialData?.date) {
        setDate(initialData.date.split('T')[0]);
      } else {
        setDate(getDefaultDateForMonth(currentMonth || new Date()));
      }

      if (initialData?.category) {
        setSelectedCategory(initialData.category === 'לא מסווג' || initialData.category === 'ללא קטגוריה' ? 'אחר' : initialData.category);
      } else {
        setSelectedCategory('');
      }
      setIsCustomCategory(false);
      setCustomCategory('');

      // Determine payment method and cardLast4
      let initialPm = defaultPaymentMethod;
      if (initialData?.paymentMethod) {
        initialPm = initialData.paymentMethod;
      } else if (initialData?.source === 'wallet') {
        initialPm = initialData.cardLabel || 'Apple Pay';
      }
      setPaymentMethod(initialPm);
      setCardLast4(initialData?.cardLast4 || (initialPm.match(/\*(\d{4})/)?.[1]) || (paymentCards.length > 0 ? paymentCards[0].last4 : undefined));
    }
  }, [isOpen, editingTransaction, initialData, currentMonth, defaultPaymentMethod, paymentCards]);

  const [renderModal, setRenderModal] = useState(isOpen);
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setRenderModal(true);
      setIsClosing(false);
      setIsSuccess(false);
      setSuccessSummary('');
    } else if (renderModal && !isClosing) {
      setIsClosing(true);
      const timer = setTimeout(() => {
        setRenderModal(false);
        setIsClosing(false);
        setIsSuccess(false);
        setSuccessSummary('');
      }, 220);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen || renderModal) {
      document.body.classList.add('c2s-modal-active');
    } else {
      document.body.classList.remove('c2s-modal-active');
    }
    return () => {
      document.body.classList.remove('c2s-modal-active');
    };
  }, [isOpen, renderModal]);

  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => {
      setRenderModal(false);
      setIsClosing(false);
      setIsSuccess(false);
      setSuccessSummary('');
      onClose();
    }, 220);
  };

  // Build list of payment methods including mapped cards
  const dynamicCardMethods = paymentCards.map(c => `${c.name} *${c.last4}`);
  const basePaymentMethods = ['כרטיס אשראי', 'הוראת קבע', 'העברה בנקאית', 'מזומן', 'Bit / PayBox', 'Apple Pay'];
  const paymentMethods = Array.from(new Set([...dynamicCardMethods, ...basePaymentMethods]));

  const isCardPayment = type === 'expense' && (
    paymentMethod.includes('אשראי') || 
    paymentMethod.includes('Apple Pay') || 
    paymentMethod.includes('Google Pay') || 
    paymentMethod.includes('*') ||
    paymentMethod === 'כרטיס אשראי'
  );
  
  const expenseCategories = MODAL_EXPENSE_CATEGORIES;
  const incomeCategories = MODAL_INCOME_CATEGORIES;

  type CategoryDef = { name: string; icon: string; type: string; childOnly?: boolean };
  const baseCategories: CategoryDef[] = type === 'expense' ? expenseCategories : incomeCategories;

  const filteredCustomCategories = React.useMemo(() => {
    const baseNames = new Set(baseCategories.map(c => c.name.trim().toLowerCase()));
    const seen = new Set<string>();
    return customCategories.filter(c => {
      if (!c || !c.name) return false;
      const key = c.name.trim().toLowerCase();
      // Skip if category already exists in base categories or already seen
      if (baseNames.has(key) || seen.has(key)) return false;
      seen.add(key);
      if (c.transactionType) return c.transactionType === type;
      return type === 'expense';
    });
  }, [customCategories, baseCategories, type]);

  const categories: CategoryDef[] = [...baseCategories, ...filteredCustomCategories];
  
  const filteredCategories = type === 'expense'
    ? categories.filter(c => {
        if (isFixed) return c.type === 'fixed';
        return c.type === 'variable';
      })
    : categories;

  const suggestions = amount.trim() !== '' ? allTransactions
    .filter(t => t.type === type && t.amount.toString().startsWith(amount))
    .reduce((acc, current) => {
      const key = `${current.amount}-${current.category}`;
      if (!acc.find(item => `${item.amount}-${item.category}` === key)) {
        acc.push(current);
      }
      return acc;
    }, [] as typeof allTransactions)
    .slice(0, 3) : [];

  const handleSelectSuggestion = (tx: typeof allTransactions[0]) => {
    setAmount(tx.amount.toString());
    setSelectedCategory(tx.category);
    setIsFixed(tx.isFixed);
    setPaymentMethod(tx.paymentMethod);
    if (tx.note || tx.merchant) setNote(tx.note || tx.merchant || '');
    setIsCustomCategory(false);
    setShowSuggestions(false);
  };

  const currentCategoryName = isCustomCategory ? customCategory : (selectedCategory || '');
  const existingSameMonthFixedTx = React.useMemo(() => {
    // Crucial: ONLY look for existing fixed transactions if the user is explicitly saving a FIXED transaction!
    // A non-fixed (variable) expense must NEVER touch, overwrite, or convert an existing fixed entry!
    if (!isOpen || !currentCategoryName || editingTransaction || !isFixed) return null;
    const targetDate = new Date(date);
    if (isNaN(targetDate.getTime())) return null;
    const catLow = currentCategoryName.trim().toLowerCase();
    return allTransactions.find(t => {
      if (t.type !== type || !t.isFixed) return false;
      const d = new Date(t.date);
      const isSameMonth = d.getFullYear() === targetDate.getFullYear() && d.getMonth() === targetDate.getMonth();
      if (!isSameMonth) return false;
      const existingCat = t.category.trim().toLowerCase();
      const existingNote = t.note?.trim().toLowerCase();
      return (
        existingCat === catLow || 
        existingNote === catLow || 
        (catLow === 'הלוואות' && existingCat.includes('הלוואה')) ||
        (existingCat === 'הלוואות' && catLow.includes('הלוואה'))
      );
    });
  }, [isOpen, currentCategoryName, editingTransaction, date, type, allTransactions, isFixed]);

  const handleSave = () => {
    const finalCategory = isCustomCategory ? customCategory : (selectedCategory || 'אחר');
    if (!amount || !finalCategory) return;
    
    // Safety check: Never save Wallet transactions as cash
    let finalPaymentMethod = paymentMethod;
    if (source === 'wallet' && finalPaymentMethod === 'מזומן') {
      finalPaymentMethod = 'Apple Pay';
    }

    const cleanLast4 = cardLast4 ? cardLast4.replace(/\D/g, '').slice(0, 4) : undefined;
    if (cleanLast4 && cleanLast4.length === 4) {
      if (finalPaymentMethod === 'כרטיס אשראי' || finalPaymentMethod === 'אשראי' || !finalPaymentMethod) {
        finalPaymentMethod = `אשראי *${cleanLast4}`;
      } else if (finalPaymentMethod.includes('*')) {
        finalPaymentMethod = finalPaymentMethod.replace(/\*\d{1,4}/, `*${cleanLast4}`);
      }
      if (!paymentCards.some(c => c.last4 === cleanLast4)) {
        addPaymentCard({
          name: 'אשראי',
          last4: cleanLast4,
        });
      }
    }

    // Travel budget expense: saved as a regular expense tagged with the trip (shows in the trip and in general expenses)
    if (type === 'expense' && isTravel) {
      if (!travelTripId || !travelCategoryId) return;
      const travelInput = {
        amount: parseFloat(amount),
        categoryId: travelCategoryId,
        description: note.trim(),
        date,
        paymentMethod: finalPaymentMethod
      };
      const travelSinceIso = new Date().toISOString();
      let travelTxId = '';
      if (editingTransaction) {
        updateTripExpense(travelTripId, editingTransaction.id, travelInput);
        travelTxId = editingTransaction.id;
      } else {
        const res = addTripExpense(travelTripId, travelInput);
        if (!res.success) return;
        travelTxId = res.id;
      }
      if (setCurrentMonth && date) {
        const parsedTravelDate = new Date(date);
        if (!isNaN(parsedTravelDate.getTime()) && currentMonth &&
          (parsedTravelDate.getMonth() !== currentMonth.getMonth() || parsedTravelDate.getFullYear() !== currentMonth.getFullYear())) {
          setCurrentMonth(parsedTravelDate);
        }
      }
      const tripName = (trips || []).find((t: any) => t && t.id === travelTripId)?.destination || 'טיול';
      const travelAmt = parseFloat(amount);
      finishWithCloudConfirmation(
        travelTxId,
        editingTransaction ? travelSinceIso : undefined,
        `₪${(isNaN(travelAmt) ? 0 : travelAmt).toLocaleString('he-IL')} • ${resolveTravelCategory(travelCategoryId).name} • ${tripName}`,
        () => {
          setIsTravel(false);
          setTravelCategoryId('');
        }
      );
      return;
    }

    const txData = {
      amount: parseFloat(amount),
      type,
      isFixed: Boolean(isFixed),
      category: finalCategory,
      date: new Date(date).toISOString(),
      paymentMethod: finalPaymentMethod,
      merchant: editingTransaction?.merchant || (note.trim() ? note.trim() : undefined),
      note: note.trim() || undefined,
      cardLast4: cleanLast4,
      cardLabel,
      cardId,
      eventId,
      occurredAt,
      capturedAt: capturedAt || new Date().toISOString(),
      source: source || 'manual'
    };

    const saveSinceIso = new Date().toISOString();
    let savedTxId = '';
    if (editingTransaction) {
      savedTxId = editingTransaction.id;
      // A trip expense switched back to a regular expense leaves the trip
      const leavesTrip = editingTransaction.tripId !== undefined && editingTransaction.tripId !== null
        ? { tripId: undefined, travelCategoryId: undefined, tripMeta: undefined }
        : {};
      updateTransaction(editingTransaction.id, { ...txData, ...leavesTrip });

      // Smart merchant cascade: If the category was modified, propagate the new category to all other transactions from the same merchant
      const prevCategory = editingTransaction.category;
      const targetMerchantDesc = (txData.note || editingTransaction.merchant || editingTransaction.note || '').trim();
      
      if (finalCategory && prevCategory && finalCategory !== prevCategory && targetMerchantDesc) {
        const cleanTarget = targetMerchantDesc.toLowerCase().replace(/[\"\'\״\׳\-\_\,\.\:\;\/\\]/g, ' ').replace(/\s+/g, ' ').trim();
        const targetWords = extractMerchantKeywords(cleanTarget);

        const matchingOtherTxs = (allTransactions || []).filter((t: any) => {
          if (t.id === editingTransaction.id) return false;
          if (t.type !== type) return false;
          const candidateDesc = `${t.merchant || ''} ${t.note || ''}`.toLowerCase().replace(/[\"\'\״\׳\-\_\,\.\:\;\/\\]/g, ' ').replace(/\s+/g, ' ').trim();
          if (!candidateDesc) return false;

          // 1. Exact match
          if (candidateDesc === cleanTarget) {
            return true;
          }

          // 2. Keyword overlap excluding generic city/location stopwords
          if (targetWords.length > 0) {
            const candidateWords = extractMerchantKeywords(candidateDesc);
            const overlap = targetWords.filter((w: string) => candidateWords.includes(w));
            if (overlap.length >= 1 && (overlap.length === targetWords.length || candidateWords.length === overlap.length || overlap.length >= 2)) {
              return true;
            }
          }

          return false;
        });

        if (matchingOtherTxs.length > 0) {
          matchingOtherTxs.forEach((matchingTx: any) => {
            updateTransaction(matchingTx.id, { category: finalCategory });
          });
        }
      }
    } else if (existingSameMonthFixedTx && isFixed) {
      // If a matching fixed expense was already defined in the budget page ("הוספת הכנסות והוצאות"),
      // update that existing fixed expense rather than creating a duplicate entry in this month
      savedTxId = existingSameMonthFixedTx.id;
      updateTransaction(existingSameMonthFixedTx.id, {
        ...txData,
        id: existingSameMonthFixedTx.id,
        isFixed: true,
        category: existingSameMonthFixedTx.category
      });
    } else {
      // Smart duplicate check: check if an identical transaction already exists on this exact date
      const inputDateYmd = date.slice(0, 10);
      const isDuplicate = allTransactions.some(t => {
        if (t.type !== type) return false;
        if (Math.abs(Number(t.amount) - Number(txData.amount)) > 0.05) return false;
        const tDateYmd = (t.date || '').slice(0, 10);
        if (tDateYmd !== inputDateYmd) return false;
        
        // Check category or note match
        const catMatch = t.category.trim().toLowerCase() === finalCategory.trim().toLowerCase();
        const noteMatch = note && t.note && t.note.trim().toLowerCase() === note.trim().toLowerCase();
        return catMatch || noteMatch || (!note && !t.note);
      });

      if (isDuplicate) {
        const typeLabel = type === 'expense' ? 'הוצאה' : 'הכנסה';
        const confirmed = window.confirm(
          `שים לב: כבר קיימת במערכת ${typeLabel} על סך ₪${txData.amount} בתאריך זה (${inputDateYmd.split('-').reverse().join('/')}).\nהאם אתה בטוח שברצונך להוסיף אותה פעם נוספת?`
        );
        if (!confirmed) {
          return;
        }
      }

      savedTxId = addTransaction(txData).id;
    }

    // Auto-align currentMonth if transaction was added to a different month
    if (setCurrentMonth && date) {
      const parsedTxDate = new Date(date);
      if (!isNaN(parsedTxDate.getTime()) && currentMonth) {
        if (parsedTxDate.getMonth() !== currentMonth.getMonth() || parsedTxDate.getFullYear() !== currentMonth.getFullYear()) {
          setCurrentMonth(parsedTxDate);
        }
      }
    }

    // Auto-update shifts table if hourly or daily shift category was chosen
    if (type === 'income' && (finalCategory === 'עבודה שעתית' || finalCategory === 'עבודה שעתית / משמרת' || finalCategory === 'משמרת יומית')) {
      const h = parseFloat(hourlyHours);
      const r = parseFloat(hourlyRate);
      if (!isNaN(h) && !isNaN(r) && h > 0 && r > 0) {
        addShift({
          date,
          hours: h,
          rate: r,
          description: note.trim() || (finalCategory === 'משמרת יומית' ? 'משמרת יומית' : 'עבודה שעתית')
        }, { skipTransactionCreation: true });
      } else if (finalCategory === 'משמרת יומית' && parseFloat(amount) > 0) {
        // If logged as a flat daily shift amount without specifying hours
        const amt = parseFloat(amount);
        addShift({
          date,
          hours: !isNaN(h) && h > 0 ? h : 1,
          rate: !isNaN(h) && h > 0 ? Math.round((amt / h) * 100) / 100 : amt,
          description: note.trim() || 'משמרת יומית'
        }, { skipTransactionCreation: true });
      }
    }
    
    // Save custom category if new
    if (isCustomCategory && finalCategory) {
      const trimmedFinal = finalCategory.trim();
      const exists = categories.some(c => c.name.trim().toLowerCase() === trimmedFinal.toLowerCase());
      if (!exists) {
        addCustomCategory({ 
          name: trimmedFinal, 
          icon: '✨', 
          type: isFixed ? 'fixed' : 'variable',
          transactionType: type
        });
      }
    }
    
    // Prepare animation summary and trigger success view
    const numAmt = parseFloat(amount);
    const summaryText = !isNaN(numAmt) ? `₪${numAmt.toLocaleString('he-IL')} • ${finalCategory}` : finalCategory;
    const wasExisting = Boolean(editingTransaction || (existingSameMonthFixedTx && isFixed));
    finishWithCloudConfirmation(savedTxId, wasExisting ? saveSinceIso : undefined, summaryText, () => {
      setSelectedCategory('');
      setCustomCategory('');
      setIsCustomCategory(false);
      setHourlyHours('');
      setHourlyRate('');
    });
  };

  // Shows "saving" until Firestore's server acknowledges the write; the success
  // animation plays only after that acknowledgement (never on a local/cache-only save).
  function finishWithCloudConfirmation(txId: string, sinceIso: string | undefined, summary: string, resetExtra: () => void) {
    setSuccessSummary(summary);
    setSaveState('saving');
    setIsSuccess(true);
    waitForCloudConfirmation(txId, sinceIso).then((confirmed) => {
      setSaveState(confirmed ? 'confirmed' : 'unconfirmed');
      if (confirmed) triggerHaptic('success');
      setTimeout(() => {
        setAmount('');
        setNote('');
        resetExtra();
        setIsSuccess(false);
        setSuccessSummary('');
        setSaveState('saving');
        handleClose();
      }, confirmed ? 2000 : 3500);
    });
  }

  if (!isOpen && !renderModal) return null;
  if (!mounted) return null;

  if (isSuccess) {
    return (
      <SaveConfirmOverlay
        state={saveState}
        title={editingTransaction ? 'התנועה עודכנה!' : 'התנועה נוספה!'}
        summary={successSummary}
        onClose={handleClose}
      />
    );
  }

  return createPortal(
    <div 
      role="dialog"
      aria-modal="true"
      data-modal="true"
      className={`c2s-modal-overlay c2s-modal-sheet fixed inset-0 z-[99999] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4 w-full max-w-full overflow-hidden overscroll-none touch-manipulation ${
        isClosing ? 'c2s-modal-backdrop-out' : 'c2s-modal-backdrop-in'
      }`} 
      dir="rtl"
      onClick={handleClose}
    >
      <div 
        className={`c2s-modal-panel bg-white border-t sm:border border-slate-200 text-slate-900 w-full max-w-lg rounded-t-[2.2rem] sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[88dvh] h-auto overscroll-contain box-border ${
          isClosing ? 'c2s-modal-sheet-out' : 'c2s-modal-sheet-in'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile bottom-sheet grab bar */}
        <div className="w-12 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />
        
        {/* Header */}
        <div className="flex justify-between items-center px-5 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/50 shrink-0 w-full box-border">
          <h2 className="text-xl font-bold text-slate-800">{editingTransaction ? 'עריכת תנועה' : 'הוספת תנועה'}</h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="סגור"
            className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-slate-200 transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
          >
            <X size={20} className="text-slate-500" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-5 overflow-y-auto overflow-x-hidden flex-1 min-h-0 space-y-4 overscroll-contain w-full box-border">
          
          {/* Automatic Wallet Catch Banner */}
          {(source === 'wallet' || initialData?.source === 'wallet' || (initialData?.paymentMethod && initialData.paymentMethod.includes('Apple Pay'))) && (
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200/80 p-3 rounded-2xl flex items-center justify-between text-xs text-blue-900 animate-in fade-in min-w-0 w-full">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-base shrink-0">⚡</span>
                <div className="min-w-0">
                  <span className="font-bold block truncate">עסקה נקלטה מ-Apple Pay / Wallet ({paymentMethod})</span>
                  <p className="text-[11px] text-blue-700/80 truncate tabular-nums">
                    {occurredAt ? `מועד עסקה מקורי: ${new Date(occurredAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}` : `מועד קליטה: ${new Date(capturedAt || Date.now()).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`}
                    {' '}| סווג קטגוריה ואשר
                  </p>
                </div>
              </div>
              <span className="bg-blue-600 text-white font-bold text-[10px] px-2 py-0.5 rounded-full shrink-0 mr-1">אוטומטי</span>
            </div>
          )}

          {/* Quick Bank Screenshot Scanner Banner */}
          <div className="bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-200/80 p-3 rounded-2xl flex items-center justify-between gap-2 shadow-2xs">
            <div className="flex items-center gap-2 text-xs">
              <span className="p-1.5 bg-indigo-600 text-white rounded-lg shrink-0">
                <Camera size={14} />
              </span>
              <div>
                <span className="font-bold text-slate-800 block">רוצה להוסיף תנועות ישירות מהבנק?</span>
                <span className="text-[11px] text-slate-500 block">צלם מסך מעו״ש הבנק וסרוק אוטומטית</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('c2s_open_bank_scanner'));
                }
              }}
              className="min-h-[36px] flex items-center justify-center px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer c2s-btn-tap active:scale-[0.98]"
            >
              סרוק צילום מסך
            </button>
          </div>

          {/* Income / Expense Toggle */}
          <div className="flex p-1 bg-slate-100 rounded-2xl border border-slate-200 w-full">
            <button 
              type="button"
              className={`flex-1 min-h-[42px] py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer c2s-btn-tap active:scale-[0.98] ${type === 'expense' ? 'bg-white text-rose-600 shadow-sm border border-slate-200' : 'text-slate-500 hover:text-slate-700'}`}
              onClick={() => { setType('expense'); setSelectedCategory(''); setIsCustomCategory(false); }}
            >
              הוצאה
            </button>
            <button 
              type="button"
              className={`flex-1 min-h-[42px] py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer c2s-btn-tap active:scale-[0.98] ${type === 'income' ? 'bg-white text-emerald-600 shadow-sm border border-slate-200' : 'text-slate-500 hover:text-slate-700'}`}
              onClick={() => { setType('income'); setSelectedCategory(''); setIsCustomCategory(false); }}
            >
              הכנסה
            </button>
          </div>

          {/* Amount Input */}
          <div className="space-y-3 w-full">
            <label className="text-xs text-slate-500 font-bold">סכום</label>
            <div className="relative w-full">
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-2xl text-slate-400">₪</span>
              <input 
                type="number" 
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                className="w-full bg-slate-50 border border-slate-200 rounded-2xl py-4 pr-12 pl-4 text-3xl font-light text-slate-800 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all relative z-20 box-border max-w-full tabular-nums"
                placeholder="0.00"
                dir="ltr"
                min="0"
              />
              
              {/* Autocomplete Dropdown */}
              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 max-w-full">
                  {suggestions.map(s => (
                    <button
                      key={`${s.amount}-${s.category}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectSuggestion(s)}
                      className="w-full text-right px-4 py-3 hover:bg-slate-50 flex items-center justify-between border-b border-slate-100 last:border-0 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-lg shrink-0">
                          {categories.find(c => c.name === s.category)?.icon || '💸'}
                        </div>
                        <span className="text-sm font-semibold text-slate-700 truncate">{s.category}</span>
                      </div>
                      <span className="text-sm font-bold text-slate-900 shrink-0 tabular-nums" dir="ltr">₪{s.amount.toLocaleString()}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Fixed / Variable Toggle (Expenses only) */}
          {type === 'expense' && (
            <div className="space-y-2 w-full">
              <label className="text-xs text-slate-500 font-bold">סוג הוצאה</label>
              <div className="flex gap-2 w-full">
                <button 
                  type="button"
                  onClick={() => { setIsTravel(false); setIsFixed(false); setSelectedCategory(''); setIsCustomCategory(false); }} 
                  className={`flex-1 min-w-0 min-h-[48px] py-3 rounded-xl border text-sm font-bold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer c2s-btn-tap active:scale-[0.98] ${!isFixed && !isTravel ? 'bg-blue-50 border-blue-500 text-blue-700 shadow-sm ring-1 ring-blue-500' : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'}`}
                >
                  <span>הוצאה משתנה</span>
                  <span className="text-[10px] font-normal opacity-80">חד פעמית</span>
                </button>
                <button 
                  type="button"
                  onClick={() => { setIsTravel(false); setIsFixed(true); setSelectedCategory(''); setIsCustomCategory(false); }} 
                  className={`flex-1 min-w-0 min-h-[48px] py-3 rounded-xl border text-sm font-bold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer c2s-btn-tap active:scale-[0.98] ${isFixed && !isTravel ? 'bg-blue-50 border-blue-500 text-blue-700 shadow-sm ring-1 ring-blue-500' : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'}`}
                >
                  <span>הוצאה קבועה</span>
                  <span className="text-[10px] font-normal opacity-80">חוזרת כל חודש</span>
                </button>
                {((trips || []).length > 0 || isTravel) && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsTravel(true);
                      setIsFixed(false);
                      setIsCustomCategory(false);
                      if (!travelTripId) setTravelTripId(pickDefaultTripId(trips));
                    }}
                    className={`flex-1 min-w-0 min-h-[48px] py-3 rounded-xl border text-sm font-bold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer c2s-btn-tap active:scale-[0.98] ${isTravel ? 'bg-blue-50 border-blue-500 text-blue-700 shadow-sm ring-1 ring-blue-500' : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'}`}
                    aria-pressed={isTravel}
                  >
                    <span>חו״ל ✈️</span>
                    <span className="text-[10px] font-normal opacity-80">תקציב טיול</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Travel budget: trip + travel category */}
          {type === 'expense' && isTravel ? (
            <div className="space-y-3 w-full">
              <label className="text-xs text-slate-500 font-bold" htmlFor="c2s-travel-trip">לאיזה טיול?</label>
              <select
                id="c2s-travel-trip"
                value={travelTripId ?? ''}
                onChange={(e) => setTravelTripId(e.target.value ? Number(e.target.value) : null)}
                className="w-full min-h-[48px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-base sm:text-sm font-bold text-slate-800 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              >
                {(trips || []).filter(Boolean).map((t: any) => (
                  <option key={t.id} value={t.id}>
                    {t.destination}{t.startDate ? ` (${String(t.startDate).slice(5)})` : ''}
                  </option>
                ))}
              </select>

              <label className="text-xs text-slate-500 font-bold block">קטגוריית טיול</label>
              <div className="grid grid-cols-4 gap-2 w-full min-w-0">
                {TRAVEL_CATEGORIES.map((cat) => {
                  const isSelected = travelCategoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setTravelCategoryId(cat.id)}
                      aria-pressed={isSelected}
                      className={`flex flex-col items-center justify-center p-1.5 sm:p-2 rounded-2xl border transition-all min-w-0 w-full h-[76px] sm:h-[80px] cursor-pointer select-none ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50 shadow-sm ring-2 ring-blue-500/20 text-blue-700 font-bold'
                          : 'border-slate-200/90 bg-white hover:border-blue-300 hover:bg-slate-50/50 shadow-2xs'
                      }`}
                    >
                      <span className="text-xl sm:text-2xl mb-1 shrink-0 leading-none">{cat.emoji}</span>
                      <span className={`text-[10px] sm:text-[11px] font-semibold text-center leading-tight w-full break-words line-clamp-2 h-[26px] flex items-center justify-center ${isSelected ? 'text-blue-700 font-bold' : 'text-slate-600'}`}>
                        {cat.name}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500">ההוצאה תרד מתקציב הטיול ותופיע גם בהוצאות הכלליות.</p>
            </div>
          ) : (
          <div className="space-y-3 w-full">
            <label className="text-xs text-slate-500 font-bold">קטגוריה</label>
            
            <div className="grid grid-cols-4 gap-2 w-full min-w-0">
              {filteredCategories.map((cat, idx) => {
                const isSelected = selectedCategory === cat.name;
                const isCustom = !baseCategories.some(bc => bc.name.trim().toLowerCase() === cat.name.trim().toLowerCase());
                return (
                  <div key={cat.name + '-' + idx} className="relative group min-w-0 w-full h-[76px] sm:h-[80px]">
                    <button 
                      type="button"
                      onClick={() => { setSelectedCategory(cat.name); setIsCustomCategory(false); }}
                      className={`flex flex-col items-center justify-center p-1.5 sm:p-2 rounded-2xl border transition-all min-w-0 w-full h-full cursor-pointer select-none ${
                        isSelected 
                          ? 'border-blue-500 bg-blue-50 shadow-sm ring-2 ring-blue-500/20 text-blue-700 font-bold' 
                          : 'border-slate-200/90 bg-white hover:border-blue-300 hover:bg-slate-50/50 shadow-2xs'
                      }`}
                    >
                      <span className="text-xl sm:text-2xl mb-1 shrink-0 leading-none select-none">{cat.icon}</span>
                      <span className={`text-[10px] sm:text-[11px] font-semibold text-center leading-tight w-full break-words line-clamp-2 h-[26px] flex items-center justify-center select-none ${
                        isSelected ? 'text-blue-700 font-bold' : 'text-slate-600'
                      }`}>
                        {cat.name}
                      </span>
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm(`האם למחוק את הקטגוריה האישית "${cat.name}"?`)) {
                            deleteCustomCategory(cat.name);
                            confirmSideSave({ title: 'הקטגוריה נמחקה', summary: cat.name });
                            if (selectedCategory === cat.name) {
                              setSelectedCategory('');
                            }
                          }
                        }}
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-slate-400 hover:bg-rose-500 text-white rounded-full flex items-center justify-center text-[9px] shadow-sm transition-colors z-10"
                        title="מחק קטגוריה אישית"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                );
              })}

              {/* Custom category tile */}
              <div className="relative min-w-0 w-full h-[76px] sm:h-[80px]">
                <button
                  type="button"
                  onClick={() => { setIsCustomCategory(true); setSelectedCategory(''); }}
                  className={`flex flex-col items-center justify-center p-1.5 sm:p-2 rounded-2xl border transition-all min-w-0 w-full h-full cursor-pointer select-none ${
                    isCustomCategory
                      ? 'border-blue-500 bg-blue-50 shadow-sm ring-2 ring-blue-500/20 text-blue-700 font-bold'
                      : 'border-dashed border-slate-300 bg-white hover:border-blue-400 hover:bg-blue-50/50'
                  }`}
                >
                  <span className="text-xl sm:text-2xl mb-1 shrink-0 leading-none select-none text-slate-400">＋</span>
                  <span className={`text-[10px] sm:text-[11px] font-semibold text-center leading-tight w-full break-words line-clamp-2 h-[26px] flex items-center justify-center select-none ${
                    isCustomCategory ? 'text-blue-700 font-bold' : 'text-slate-500'
                  }`}>
                    קטגוריה אישית
                  </span>
                </button>
              </div>
            </div>

            {isCustomCategory && (
              <input 
                type="text" 
                autoFocus
                placeholder="הכנס שם קטגוריה..."
                value={customCategory}
                onChange={e => setCustomCategory(e.target.value)}
                className="w-full bg-white border border-blue-500 ring-1 ring-blue-500 rounded-xl p-3 focus:outline-none mt-2 box-border max-w-full text-base sm:text-sm"
              />
            )}

            {/* Notice if category already has a fixed expense defined in budget page */}
            {existingSameMonthFixedTx && !editingTransaction && (
              <div className="p-3 bg-amber-50/90 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-start gap-2.5 animate-in fade-in slide-in-from-top-1 mt-2">
                <span className="text-base shrink-0 mt-0.5">💡</span>
                <div className="flex-1 min-w-0">
                  <p className="font-bold">מוגדרת כבר הוצאה קבועה בחודש זה ({existingSameMonthFixedTx.category})</p>
                  <p className="text-[11px] text-amber-700 mt-0.5 leading-relaxed">
                    הוגדרה הוצאה קבועה של <span dir="ltr" className="tabular-nums font-bold">₪{existingSameMonthFixedTx.amount.toLocaleString()}</span> בעמוד &apos;הוספת הכנסות והוצאות&apos;. שמירת התנועה תעדכן את פרטי החיוב הנוכחי ותמנע כפילות.
                  </p>
                </div>
              </div>
            )}
          </div>
          )}

          {/* Hourly Work Interactive Calculation Box */}
          {type === 'income' && (selectedCategory === 'עבודה שעתית' || selectedCategory === 'עבודה שעתית / משמרת') && (
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50/70 border border-blue-200 rounded-2xl p-3.5 space-y-2.5 animate-in fade-in slide-in-from-top-1 w-full box-border">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                  <span>⏱️</span> פרטי עבודה שעתית
                </span>
                {hourlyHours && hourlyRate && !isNaN(parseFloat(hourlyHours)) && !isNaN(parseFloat(hourlyRate)) && (
                  <span className="text-xs font-black text-blue-700 bg-blue-100/90 px-2 py-0.5 rounded-full tabular-nums" dir="ltr">
                    ₪{(parseFloat(hourlyHours) * parseFloat(hourlyRate)).toLocaleString()}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5 min-w-0 w-full">
                <div className="space-y-1 min-w-0">
                  <label className="text-[11px] font-bold text-slate-600 block">כמה שעות</label>
                  <input 
                    type="number"
                    step="0.5"
                    min="0"
                    dir="ltr"
                    value={hourlyHours}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHourlyHours(val);
                      const h = parseFloat(val);
                      const r = parseFloat(hourlyRate);
                      if (!isNaN(h) && !isNaN(r) && h > 0 && r > 0) {
                        const total = Math.round(h * r * 100) / 100;
                        setAmount(total.toString());
                      }
                    }}
                    placeholder="לדוגמה: 8"
                    className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl px-3 py-2 text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-blue-500 box-border max-w-full tabular-nums text-left"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-[11px] font-bold text-slate-600 block">כמה לשעה (₪)</label>
                  <input 
                    type="number"
                    step="1"
                    min="0"
                    dir="ltr"
                    value={hourlyRate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHourlyRate(val);
                      const r = parseFloat(val);
                      const h = parseFloat(hourlyHours);
                      if (!isNaN(h) && !isNaN(r) && h > 0 && r > 0) {
                        const total = Math.round(h * r * 100) / 100;
                        setAmount(total.toString());
                      }
                    }}
                    placeholder="לדוגמה: 120"
                    className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl px-3 py-2 text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-blue-500 box-border max-w-full tabular-nums text-left"
                  />
                </div>
              </div>
              <p className="text-[10px] text-blue-700/80">
                הסכום מחושב אוטומטית ומעדכן גם את הטבלה בטאב עבודות שעתיות.
              </p>
            </div>
          )}

          {/* Daily Shift Interactive Box */}
          {type === 'income' && selectedCategory === 'משמרת יומית' && (
            <div className="bg-gradient-to-r from-emerald-50 to-teal-50/70 border border-emerald-200 rounded-2xl p-3.5 space-y-2.5 animate-in fade-in slide-in-from-top-1 w-full box-border">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                  <span>🗓️</span> פרטי משמרת יומית
                </span>
                {amount && !isNaN(parseFloat(amount)) && parseFloat(amount) > 0 && (
                  <span className="text-xs font-black text-emerald-700 bg-emerald-100/90 px-2 py-0.5 rounded-full tabular-nums" dir="ltr">
                    ₪{parseFloat(amount).toLocaleString()} למשמרת
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5 min-w-0 w-full">
                <div className="space-y-1 min-w-0">
                  <label className="text-[11px] font-bold text-slate-600 block">שעות המשמרת (אופציונלי)</label>
                  <input 
                    type="number"
                    step="0.5"
                    min="0"
                    dir="ltr"
                    value={hourlyHours}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHourlyHours(val);
                      const h = parseFloat(val);
                      const r = parseFloat(hourlyRate);
                      if (!isNaN(h) && !isNaN(r) && h > 0 && r > 0) {
                        const total = Math.round(h * r * 100) / 100;
                        setAmount(total.toString());
                      }
                    }}
                    placeholder="לדוגמה: 8"
                    className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl px-3 py-2 text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-emerald-500 box-border max-w-full tabular-nums text-left"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-[11px] font-bold text-slate-600 block">תעריף לשעה (אופציונלי)</label>
                  <input 
                    type="number"
                    step="1"
                    min="0"
                    dir="ltr"
                    value={hourlyRate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHourlyRate(val);
                      const r = parseFloat(val);
                      const h = parseFloat(hourlyHours);
                      if (!isNaN(h) && !isNaN(r) && h > 0 && r > 0) {
                        const total = Math.round(h * r * 100) / 100;
                        setAmount(total.toString());
                      }
                    }}
                    placeholder="לדוגמה: 62.5"
                    className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl px-3 py-2 text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-emerald-500 box-border max-w-full tabular-nums text-left"
                  />
                </div>
              </div>
              <p className="text-[10px] text-emerald-800/80">
                ניתן להקליד ישירות את סכום המשמרת בשדה הסכום למעלה, או לחשב לפי שעות. מתועד בנפרד מעבודה שעתית.
              </p>
            </div>
          )}

          {/* Note field */}
          <div className="space-y-2 w-full">
            <label className="text-xs text-slate-500 font-bold">
              {type === 'income' 
                ? (selectedCategory === 'קריאת שירות' || selectedCategory === 'עסק עצמאי' ? 'פירוט קריאת השירות / שם הלקוח (אופציונלי)' : 'פירוט / מקור הכנסה (אופציונלי)') 
                : 'הערה / בית עסק (אופציונלי)'}
            </label>
            <input
              type="text"
              value={note}
              onChange={e => {
                const val = e.target.value;
                setNote(val);
                // Smart category autofill based on past history or known merchants
                if (val.trim().length >= 2 && (!selectedCategory || selectedCategory === 'אחר' || selectedCategory === 'לא מסווג')) {
                  const detected = detectCategoryForMerchant(val, allTransactions);
                  if (detected && detected !== 'ללא קטגוריה' && detected !== 'אחר') {
                    setSelectedCategory(detected);
                  }
                }
              }}
              placeholder={type === 'income' 
                ? (selectedCategory === 'קריאת שירות' || selectedCategory === 'עסק עצמאי' 
                    ? 'לדוגמה: קריאת שירות ללקוח, תיקון תקלה, התקנה, ייעוץ...' 
                    : 'לדוגמה: משכורת חודשית, לקוח, החזר, העברה...') 
                : 'לדוגמה: שופרסל, כוורת, זארה, קפה לנדוור, ארוחה עם חברים...'}
              className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-base sm:text-sm font-medium text-slate-700 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400 transition-all placeholder:text-slate-400 box-border max-w-full"
            />
          </div>

          {/* Date + Payment Method (Responsive layout: stacked on mobile to prevent iPhone overlap, 2-cols on tablet/desktop) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0 w-full">
            <div className="space-y-1.5 min-w-0 w-full">
              <label className="text-xs text-slate-500 font-bold block">תאריך</label>
              <div className="relative w-full min-w-0">
                <input 
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  dir="ltr"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl h-11 py-2.5 px-3 text-base sm:text-sm font-medium text-slate-700 hover:border-slate-300 focus:outline-none focus:border-blue-500 box-border max-w-full tabular-nums"
                />
              </div>
            </div>
            <div className="space-y-1.5 min-w-0 w-full">
              <label className="text-xs text-slate-500 font-bold block">{type === 'income' ? 'אמצעי קבלה' : 'אמצעי תשלום'}</label>
              <div className="relative w-full min-w-0">
                <CreditCard size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-500 pointer-events-none z-10" />
                <select
                  value={paymentMethod}
                  onChange={e => {
                    const val = e.target.value;
                    setPaymentMethod(val);
                    const match = val.match(/\*(\d{4})/);
                    if (match) {
                      setCardLast4(match[1]);
                    } else if (val === 'כרטיס אשראי') {
                      if (paymentCards.length > 0 && !cardLast4) {
                        setCardLast4(paymentCards[0].last4);
                      }
                    }
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl h-11 py-2.5 pr-10 pl-8 text-base sm:text-sm font-medium text-slate-700 hover:border-slate-300 focus:outline-none focus:border-blue-500 appearance-none box-border truncate max-w-full cursor-pointer"
                >
                  {(type === 'income'
                    ? ['העברה בנקאית', 'מזומן', 'Bit / PayBox']
                    : paymentMethods
                  ).map(m => <option key={m} value={m}>{m}</option>)}
                </select>
                <ChevronDown size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none z-10" />
              </div>
            </div>

            {/* 4 Last Digits of Credit Card */}
            {isCardPayment && (
              <div className="space-y-1.5 min-w-0 w-full sm:col-span-2 animate-in fade-in duration-200">
                <label className="text-xs text-slate-600 font-bold flex items-center justify-between">
                  <span>4 ספרות אחרונות של הכרטיס (למעקב)</span>
                  <span className="text-[11px] text-slate-400 font-normal">לשיוך וזיהוי חיובים</span>
                </label>
                <div className="relative w-full min-w-0">
                  <CreditCard size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-blue-500 pointer-events-none z-10" />
                  <span className="absolute right-9 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-sm pointer-events-none select-none tracking-widest">
                    ••••
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={4}
                    dir="ltr"
                    value={cardLast4 || ''}
                    onChange={e => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 4);
                      setCardLast4(val);
                    }}
                    placeholder="4092"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl h-11 py-2.5 pr-20 pl-3 text-base sm:text-sm font-mono font-bold tracking-widest text-slate-800 hover:border-slate-300 focus:outline-none focus:border-blue-500 focus:bg-white box-border transition-all tabular-nums text-left"
                  />
                  {cardLast4 && cardLast4.length === 4 && (
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 pointer-events-none">
                      ✓ מעקב פעיל
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

        </div>

        {/* Footer */}
        <div className="p-4 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6 border-t border-slate-100 bg-slate-50 flex gap-3 shrink-0 w-full box-border">
          {editingTransaction && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                promptDeleteTransaction(editingTransaction);
                handleClose();
              }}
              className="min-h-[52px] px-4 sm:px-6 py-3.5 sm:py-4 rounded-2xl font-bold text-base sm:text-lg border-2 border-rose-500 text-rose-500 hover:bg-rose-50 transition-all shrink-0 cursor-pointer c2s-btn-tap active:scale-[0.98]"
            >
              מחק
            </button>
          )}
          <button 
            type="button"
            onClick={handleSave}
            disabled={!amount || (type === 'expense' && isTravel
              ? (!travelTripId || !travelCategoryId)
              : ((!selectedCategory && !isCustomCategory) || (isCustomCategory && !customCategory)))}
            className={`flex-1 min-h-[52px] text-white rounded-2xl py-3.5 sm:py-4 font-bold text-base sm:text-lg transition-all shadow-lg disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer c2s-btn-tap active:scale-[0.98] ${
              type === 'expense' ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/20' : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20'
            }`}
          >
            שמור {type === 'expense' ? 'הוצאה' : 'הכנסה'}
          </button>
        </div>
      </div>
      {sideSaveOverlay}
    </div>,
    document.body
  );
}
