'use client';

import React, { createContext, useContext, useState, ReactNode, useEffect, useRef, useMemo } from 'react';
import { doc, getDoc, setDoc, collection, query, where, onSnapshot, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { detectCategoryForMerchant } from '@/lib/merchantCategorizer';
import { syncSingleTransaction, getGSheetSettings } from '@/services/googleSheetsSyncService';
import { syncClientSnapshotToAdvisor } from '@/services/advisorClientsService';

function generateSecureSyncToken(): string {
  const bytes = new Uint8Array(24);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Cryptographic RNG unavailable');
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `c2s_tok_${hex}`;
}

export interface PaymentCard {
  id: string;
  name: string;        // e.g. "ויזה כאל"
  last4: string;       // e.g. "4092"
  walletLabel?: string; // e.g. "Mastercard" as reported by Apple Wallet
}

export interface Transaction {
  id: string;
  amount: number;
  type: 'income' | 'expense';
  isFixed: boolean;
  category: string;
  date: string;
  paymentMethod: string;
  merchant?: string;
  note?: string;
  cardLast4?: string;
  cardLabel?: string;
  cardId?: string;
  currency?: string;
  eventId?: string;
  occurredAt?: string; // Original transaction timestamp from Wallet
  capturedAt?: string; // Ingestion timestamp when received by Cal2Save
  source?: 'wallet' | 'manual' | 'android' | 'bank';
  updatedAt?: string; // Edit or ingestion timestamp
}

export interface Shift {
  id: string;
  date: string;
  hours: number;
  rate: number;
  total: number;
  description: string;
  transactionId?: string;
  startTime?: string;
  endTime?: string;
  breakMinutes?: number;
}

interface AppContextType {
  transactions: Transaction[];
  allTransactions: Transaction[];
  addTransaction: (tx: Omit<Transaction, 'id'>) => { success: boolean; id: string; isDuplicate?: boolean };
  addTransactions: (txs: Omit<Transaction, 'id'>[]) => { successCount: number };
  deleteTransaction: (id: string) => void;
  updateTransaction: (id: string, tx: Partial<Transaction>) => void;
  
  shifts: Shift[];
  addShift: (shift: Omit<Shift, 'id' | 'total'>, options?: { skipTransactionCreation?: boolean }) => void;
  deleteShift: (id: string) => void;

  goals: any[];
  addGoal: (goal: any) => void;
  updateGoal: (goal: any) => void;
  deleteGoal: (id: number) => void;
  addGoalDeposit: (goalId: number, deposit: { amount: number; date?: string; note?: string }) => void;
  deleteGoalDeposit: (goalId: number, depositId: string) => void;

  trips: any[];
  addTrip: (trip: any) => void;
  updateTrip: (tripId: number, updatedData: any) => void;
  deleteTrip: (tripId: number) => void;
  addTripExpense: (tripId: number, expense: any) => void;
  updateTripExpense: (tripId: number, expenseId: number, updatedExpense: any) => void;
  deleteTripExpense: (tripId: number, expenseId: number) => void;
  addTripDocument: (tripId: number, document: any) => void;
  updateTripDocument: (tripId: number, docId: string, updatedDoc: any) => void;
  deleteTripDocument: (tripId: number, docId: string) => void;

  sharedBudgets: { category: string; limit: number }[];
  setSharedBudgets: React.Dispatch<React.SetStateAction<{ category: string; limit: number }[]>>;

  currentMonth: Date;
  setCurrentMonth: (date: Date) => void;
  
  totalIncome: number;
  totalExpenses: number;
  netSavings: number;
  customCategories: { name: string; icon: string; type: string; transactionType?: 'expense' | 'income' }[];
  addCustomCategory: (cat: { name: string; icon: string; type: string; transactionType?: 'expense' | 'income' }) => void;
  deleteCustomCategory: (name: string) => void;

  // Payment Cards Mapping & Sync Token
  paymentCards: PaymentCard[];
  addPaymentCard: (card: Omit<PaymentCard, 'id'>) => void;
  updatePaymentCard: (id: string, card: Partial<PaymentCard>) => void;
  deletePaymentCard: (id: string) => void;
  syncToken: string;
  regenerateSyncToken: () => string;
  isCloudSynced: boolean;
  flushSyncToCloud: () => Promise<void>;
  clearAllUserData: () => Promise<void>;

  // Global Add/Edit Transaction Modal state
  isAddModalOpen: boolean;
  openAddModal: (options?: { editingTransaction?: any; initialData?: any }) => void;
  closeAddModal: () => void;
  modalEditingTransaction: any;
  modalInitialData: any;
  isBankScannerOpen: boolean;
  openBankScanner: () => void;
  closeBankScanner: () => void;

  // In-app Delete Confirmation state
  deleteCandidate: any;
  promptDeleteTransaction: (tx: any) => void;
  confirmDeleteCandidate: () => void;
  cancelDeleteCandidate: () => void;
}

export const DEFAULT_EXPENSE_CATEGORIES = [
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
  { name: 'גז', icon: '🔥', type: 'fixed' },
  { name: 'ארנונה', icon: '🏢', type: 'fixed' },
  { name: 'ועד בית', icon: '🧹', type: 'fixed' },
  { name: 'תקשורת ואינטרנט', icon: '📱', type: 'fixed' },
  { name: 'ביטוחים', icon: '🛡️', type: 'fixed' },
  { name: 'חינוך וחוגים', icon: '📚', type: 'fixed' },
  { name: 'הלוואות', icon: '💳', type: 'fixed' }
];

export const DEFAULT_INCOME_CATEGORIES = [
  { name: 'משכורת', icon: '💼', type: 'fixed' },
  { name: 'עסק עצמאי', icon: '🏢', type: 'variable' },
  { name: 'קריאת שירות', icon: '🛠️', type: 'variable' },
  { name: 'עבודה שעתית', icon: '⏱️', type: 'variable' },
  { name: 'הכנסה משכירות', icon: '🔑', type: 'fixed' },
  { name: 'משמרת יומית', icon: '🗓️', type: 'variable' },
  { name: 'בונוס / עמלות', icon: '💰', type: 'variable' },
  { name: 'מתנות', icon: '🎁', type: 'variable' },
  { name: 'אחר', icon: '📥', type: 'variable' }
];

const AppContext = createContext<AppContextType | undefined>(undefined);

// Helper to synchronously read active user's cached data on browser load
const getInitialUserData = () => {
  if (typeof window === 'undefined') return null;
  try {
    const sessionStr = localStorage.getItem('c2s_active_user_session');
    if (!sessionStr) return null;
    const session = JSON.parse(sessionStr);
    if (!session?.uid) return null;
    const cached = localStorage.getItem(`c2s_user_${session.uid}_data`);
    if (!cached) return null;
    return JSON.parse(cached);
  } catch {
    return null;
  }
};

// Deduplicate and sanitize custom categories array
export const deduplicateCategories = (cats: any[]): { name: string; icon: string; type: string; transactionType?: 'expense' | 'income' }[] => {
  if (!Array.isArray(cats)) return [];
  const seen = new Set<string>();
  const result: { name: string; icon: string; type: string; transactionType?: 'expense' | 'income' }[] = [];
  for (const cat of cats) {
    if (!cat) continue;
    const rawName = typeof cat === 'string' ? cat : (typeof cat.name === 'string' ? cat.name : '');
    const trimmed = rawName.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push({
        name: trimmed,
        icon: typeof cat === 'object' && typeof cat.icon === 'string' && cat.icon.trim() ? cat.icon.trim() : '✨',
        type: typeof cat === 'object' && cat.type === 'fixed' ? 'fixed' : 'variable',
        transactionType: typeof cat === 'object' && cat.transactionType === 'income' ? 'income' : 'expense'
      });
    }
  }
  return result;
};

export function AppProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [isClient, setIsClient] = useState(false);
  const [isCloudSynced, setIsCloudSynced] = useState(false);
  
  // Synchronously initialize state so upon page refresh there is ZERO momentary empty wipe
  const initialData = getInitialUserData();

  const [transactions, setTransactions] = useState<Transaction[]>(() => {
    return Array.isArray(initialData?.transactions) ? initialData.transactions : [];
  });
  const [shifts, setShifts] = useState<Shift[]>(() => {
    return Array.isArray(initialData?.shifts) ? initialData.shifts : [];
  });
  const [goals, setGoals] = useState<any[]>(() => {
    return Array.isArray(initialData?.goals) ? initialData.goals : [];
  });
  const [trips, setTrips] = useState<any[]>(() => {
    return Array.isArray(initialData?.trips) ? initialData.trips : [];
  });
  const [sharedBudgets, setSharedBudgets] = useState<{category: string, limit: number}[]>(() => {
    return Array.isArray(initialData?.sharedBudgets) ? initialData.sharedBudgets : [];
  });
  const [customCategories, setCustomCategories] = useState<{name: string, icon: string, type: string, transactionType?: 'expense' | 'income'}[]>(() => {
    return deduplicateCategories(initialData?.customCategories);
  });
  const [paymentCards, setPaymentCards] = useState<PaymentCard[]>(() => {
    return Array.isArray(initialData?.paymentCards) ? initialData.paymentCards : [];
  });
  const [deletedTransactionIds, setDeletedTransactionIds] = useState<string[]>(() => {
    if (typeof window !== 'undefined' && user?.uid) {
      try {
        const cached = localStorage.getItem(`c2s_user_${user.uid}_data`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed?.deletedTransactionIds)) return parsed.deletedTransactionIds;
        }
      } catch {}
    }
    return [];
  });
  const [deleteCandidate, setDeleteCandidate] = useState<any>(null);
  const [syncToken, setSyncToken] = useState<string>('');
  const [currentMonth, setCurrentMonth] = useState<Date>(new Date());

  const activeUid = user?.uid || null;
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isInitialLoadRef = useRef(true);
  const cloudTransactionsRef = useRef<Transaction[]>([]);

  // Helper to ensure mock data does not leak into any account
  const cleanMockData = (data: any, explicitDeletedIds?: string[]) => {
    const rawTxs = Array.isArray(data?.transactions) ? data.transactions : [];
    const deletedIds: string[] = Array.isArray(explicitDeletedIds) 
      ? explicitDeletedIds 
      : (Array.isArray(data?.deletedTransactionIds) ? data.deletedTransactionIds : []);
    const deletedSet = new Set(deletedIds);

    const realTransactions = rawTxs.filter((t: any) => t && t.id && !t.id.toString().startsWith('tx-init-') && !deletedSet.has(t.id));

    const rawGoals = Array.isArray(data?.goals) ? data.goals : [];
    const realGoals = rawGoals.filter((g: any) => g && g.id !== 1 && g.id !== 2);

    const rawCards = Array.isArray(data?.paymentCards) ? data.paymentCards : [];
    const realCards = rawCards.filter((c: any) => c && c.id !== 'card-1' && c.id !== 'card-2');

    const rawShifts = Array.isArray(data?.shifts) ? data.shifts : [];
    const realShifts = rawShifts.filter((s: any) => s && s.id !== 's-1');

    const rawBudgets = Array.isArray(data?.sharedBudgets) ? data.sharedBudgets : [];
    let realBudgets = rawBudgets;
    if (realTransactions.length === 0 && realBudgets.length === 3 && realBudgets.some((b: any) => b.category === 'מסעדות ובילויים')) {
      realBudgets = [];
    }

    // Deduplicate accidental cross-page duplicates:
    // If in the same calendar month, an isFixed: true transaction (from "הוספת הכנסות והוצאות")
    // and an isFixed: false transaction (from "הוספת תנועה") exist with the same category and amount,
    // merge them so the user is not double-charged.
    const deduplicatedTransactions: Transaction[] = [];
    realTransactions.forEach((t: any) => {
      const td = new Date(t.date);
      if (isNaN(td.getTime())) {
        deduplicatedTransactions.push(t);
        return;
      }
      const dupIdx = deduplicatedTransactions.findIndex((existing: any) => {
        const ed = new Date(existing.date);
        const isSameMonth = ed.getFullYear() === td.getFullYear() && ed.getMonth() === td.getMonth();
        if (!isSameMonth) return false;
        if (existing.type !== t.type || Math.abs(existing.amount - t.amount) > 0.01) return false;

        const cat1 = (existing.category || '').trim().toLowerCase();
        const cat2 = (t.category || '').trim().toLowerCase();
        const note1 = (existing.note || '').trim().toLowerCase();
        const note2 = (t.note || '').trim().toLowerCase();

        const isSalary1 = cat1.includes('משכורת') || cat1 === 'שכר ועבודה' || cat1 === 'שכר' || note1.includes('משכורת');
        const isSalary2 = cat2.includes('משכורת') || cat2 === 'שכר ועבודה' || cat2 === 'שכר' || note2.includes('משכורת');
        const sameSalary = existing.type === 'income' && t.type === 'income' && isSalary1 && isSalary2;

        const sameCat = (cat1 && cat2 && cat1 === cat2) ||
                        (note1 && note2 && note1 === note2) ||
                        (cat1.includes('הלוואה') && cat2.includes('הלוואה')) ||
                        (cat1.includes('משכנתא') && cat2.includes('משכנתא')) ||
                        sameSalary;

        // ONLY deduplicate if both are fixed transactions (e.g. duplicate fixed budget entries),
        // or both are primary salary. Never merge a variable transaction with a fixed transaction!
        const bothFixed = Boolean(existing.isFixed) && Boolean(t.isFixed);
        return sameCat && (bothFixed || sameSalary);
      });

      if (dupIdx !== -1) {
        // Upgrade existing transaction with any metadata
        const existing = deduplicatedTransactions[dupIdx];
        if (t.isFixed) existing.isFixed = true;
        if (t.category && t.category.includes('משכורת עיקרית') && !existing.category.includes('משכורת עיקרית')) {
          existing.category = t.category;
          existing.note = t.note || t.category;
        }
        if (t.paymentMethod && (!existing.paymentMethod || existing.paymentMethod === 'הוראת קבע/אשראי')) {
          existing.paymentMethod = t.paymentMethod;
        }
        if (t.cardLast4) existing.cardLast4 = t.cardLast4;
        if (t.cardLabel) existing.cardLabel = t.cardLabel;
        if (t.source && t.source !== 'manual') existing.source = t.source;
      } else {
        deduplicatedTransactions.push(t);
      }
    });

    return {
      transactions: deduplicatedTransactions,
      shifts: realShifts,
      goals: realGoals,
      trips: Array.isArray(data?.trips) ? data.trips : [],
      sharedBudgets: realBudgets,
      customCategories: deduplicateCategories(data?.customCategories),
      paymentCards: realCards,
      deletedTransactionIds: deletedIds
    };
  };

  // Helper to prevent Firestore 1MB document limit breach from base64 files
  const sanitizeTripsForCloud = (rawTrips: any[]) => {
    if (!Array.isArray(rawTrips)) return [];
    return rawTrips.map(trip => {
      if (!trip || !Array.isArray(trip.documents)) return trip;
      const sanitizedDocs = trip.documents.map((d: any) => {
        if (d && d.dataUrl && typeof d.dataUrl === 'string' && d.dataUrl.startsWith('data:') && d.dataUrl.length > 20000) {
          return {
            ...d,
            dataUrl: '', // stripped from monolithic cloud document to protect against 1MB limit
            isStoredLocally: true
          };
        }
        return d;
      });
      return {
        ...trip,
        documents: sanitizedDocs
      };
    });
  };

  // Clear all data for current user (fresh slate)
  const clearAllUserData = async () => {
    setTransactions([]);
    setShifts([]);
    setGoals([]);
    setTrips([]);
    setSharedBudgets([]);
    setCustomCategories([]);
    setPaymentCards([]);

    if (typeof window !== 'undefined') {
      if (activeUid) {
        localStorage.removeItem(`c2s_user_${activeUid}_data`);
        localStorage.removeItem(`c2s_user_${activeUid}_portfolio`);
      }
      localStorage.removeItem('cal2save_txs');
      localStorage.removeItem('cal2save_goals');
      localStorage.removeItem('cal2save_payment_cards');
      localStorage.removeItem('cal2save_budgets');
      localStorage.removeItem('cal2save_guest_data');
      localStorage.removeItem('cal2save_portfolio_snapshots');
      localStorage.removeItem('cal2save_portfolio_deposits');
      localStorage.removeItem('cal2save_portfolio_positions');
    }

    if (activeUid) {
      try {
        const financeDocRef = doc(db, 'users', activeUid, 'data', 'finances');
        await setDoc(financeDocRef, {
          transactions: [],
          shifts: [],
          goals: [],
          trips: [],
          sharedBudgets: [],
          customCategories: [],
          paymentCards: [],
          userId: activeUid,
          updatedAt: new Date().toISOString()
        });
      } catch (e) {
        console.warn('Error clearing user data in Firestore:', e);
      }
    }
  };

  // Load User Data whenever activeUid changes (Isolated Per-User Database)
  useEffect(() => {
    setIsClient(true);
    isInitialLoadRef.current = true;

    // Cancel any pending write from previous session
    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = null;
    }

    if (authLoading) {
      // Auth status is still being determined from Firebase/localStorage.
      // DO NOT clear memory state or reset data while auth is resolving!
      return;
    }

    if (!activeUid) {
      // User is definitively logged out: clear memory state but DO NOT delete any user cache!
      setTransactions([]);
      setShifts([]);
      setGoals([]);
      setTrips([]);
      setSharedBudgets([]);
      setCustomCategories([]);
      setPaymentCards([]);
      setIsCloudSynced(false);
      isInitialLoadRef.current = false;
      return;
    }

    const storageKey = `c2s_user_${activeUid}_data`;

    // Step 1: Immediately restore from user's isolated local cache so UI is instantaneous
    let hasLocalData = false;
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem(storageKey);
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          const cachedDeleted: string[] = Array.isArray(parsed?.deletedTransactionIds) ? parsed.deletedTransactionIds : [];
          setDeletedTransactionIds(cachedDeleted);
          const cleaned = cleanMockData(parsed, cachedDeleted);
          setTransactions(cleaned.transactions);
          setShifts(cleaned.shifts);
          setGoals(cleaned.goals);
          setTrips(cleaned.trips);
          setSharedBudgets(cleaned.sharedBudgets);
          setCustomCategories(cleaned.customCategories);
          setPaymentCards(cleaned.paymentCards);
          hasLocalData = (cleaned.transactions.length > 0 || cleaned.goals.length > 0 || cleaned.shifts.length > 0 || cleaned.paymentCards.length > 0);
        } catch (e) {
          console.warn('Cache parse error:', e);
        }
      }
    }

    // Step 2: Fetch and live-sync with Firestore cloud database
    const financeDocRef = doc(db, 'users', activeUid, 'data', 'finances');
    let unsubscribeFinances: (() => void) | null = null;

    try {
      unsubscribeFinances = onSnapshot(financeDocRef, (snap) => {
        if (!snap.exists()) {
          if (isInitialLoadRef.current) {
            if (hasLocalData && typeof window !== 'undefined') {
              const cached = localStorage.getItem(storageKey);
              if (cached) {
                const parsed = JSON.parse(cached);
                const cleaned = cleanMockData(parsed);
                setDoc(financeDocRef, {
                  ...cleaned,
                  userId: activeUid,
                  updatedAt: new Date().toISOString()
                }, { merge: true }).catch(() => {});
                setIsCloudSynced(true);
              }
            } else {
              const emptyState = {
                transactions: [],
                shifts: [],
                goals: [],
                trips: [],
                sharedBudgets: [],
                customCategories: [],
                paymentCards: []
              };
              setDoc(financeDocRef, {
                ...emptyState,
                userId: activeUid,
                updatedAt: new Date().toISOString()
              }, { merge: true }).catch(() => {});
              setIsCloudSynced(true);
            }
            isInitialLoadRef.current = false;
          }
          return;
        }

        const cloudData = snap.data();
        let currentLocalParsed: any = null;
        if (typeof window !== 'undefined') {
          try {
            const localRaw = localStorage.getItem(storageKey);
            if (localRaw) currentLocalParsed = JSON.parse(localRaw);
          } catch {}
        }

        const localDeleted: string[] = Array.isArray(currentLocalParsed?.deletedTransactionIds) ? currentLocalParsed.deletedTransactionIds : [];
        const cloudDeleted: string[] = Array.isArray(cloudData?.deletedTransactionIds) ? cloudData.deletedTransactionIds : [];
        const combinedDeletedIds = Array.from(new Set([...deletedTransactionIds, ...localDeleted, ...cloudDeleted])).slice(-200);
        const deletedSet = new Set(combinedDeletedIds);
        setDeletedTransactionIds(combinedDeletedIds);

        const cleanedCloud = cleanMockData(cloudData, combinedDeletedIds);
        const cloudTxs: Transaction[] = (cleanedCloud.transactions || []).filter(t => !deletedSet.has(t.id));
        cloudTransactionsRef.current = cloudTxs;

        if (isInitialLoadRef.current) {
          const cleanedLocal = cleanMockData(currentLocalParsed, combinedDeletedIds);
          const localTxs: Transaction[] = (cleanedLocal.transactions || []).filter(t => !deletedSet.has(t.id));

          const localMap = new Map<string, Transaction>(localTxs.map(t => [t.id, t]));
          const processedIds = new Set<string>();
          const mergedTransactions: Transaction[] = [];

          cloudTxs.forEach(cloudTx => {
            if (deletedSet.has(cloudTx.id)) return;
            processedIds.add(cloudTx.id);
            const localTx = localMap.get(cloudTx.id);
            if (!localTx) {
              mergedTransactions.push(cloudTx);
            } else {
              const localTime = localTx.updatedAt ? new Date(localTx.updatedAt).getTime() : 0;
              const cloudTime = cloudTx.updatedAt ? new Date(cloudTx.updatedAt).getTime() : 0;
              if (localTime >= cloudTime) {
                mergedTransactions.push(localTx);
              } else {
                mergedTransactions.push(cloudTx);
              }
            }
          });

          const localOnlyTxs: Transaction[] = [];
          localTxs.forEach(localTx => {
            if (deletedSet.has(localTx.id)) return;
            if (!processedIds.has(localTx.id)) {
              mergedTransactions.push(localTx);
              localOnlyTxs.push(localTx);
            }
          });

          const mergedShifts = cleanedCloud.shifts.length >= (cleanedLocal.shifts?.length || 0) 
            ? cleanedCloud.shifts 
            : (cleanedLocal.shifts || cleanedCloud.shifts);

          const mergedGoals = cleanedCloud.goals.length >= (cleanedLocal.goals?.length || 0)
            ? cleanedCloud.goals 
            : (cleanedLocal.goals || cleanedCloud.goals);

          const mergedPaymentCards = cleanedCloud.paymentCards.length >= (cleanedLocal.paymentCards?.length || 0)
            ? cleanedCloud.paymentCards 
            : (cleanedLocal.paymentCards || cleanedCloud.paymentCards);

          const mergedPayload = {
            transactions: mergedTransactions,
            shifts: mergedShifts,
            goals: mergedGoals,
            trips: cleanedCloud.trips.length > 0 ? cleanedCloud.trips : (cleanedLocal.trips || []),
            sharedBudgets: cleanedCloud.sharedBudgets.length > 0 ? cleanedCloud.sharedBudgets : (cleanedLocal.sharedBudgets || []),
            customCategories: deduplicateCategories([
              ...(cleanedCloud.customCategories || []),
              ...(cleanedLocal.customCategories || [])
            ]),
            paymentCards: mergedPaymentCards,
            deletedTransactionIds: combinedDeletedIds,
            updatedAt: new Date().toISOString()
          };

          setTransactions(mergedTransactions);
          setShifts(mergedShifts);
          setGoals(mergedGoals);
          setTrips(mergedPayload.trips);
          setSharedBudgets(mergedPayload.sharedBudgets);
          setCustomCategories(mergedPayload.customCategories);
          setPaymentCards(mergedPaymentCards);
          setIsCloudSynced(true);

          if (typeof window !== 'undefined') {
            localStorage.setItem(storageKey, JSON.stringify(mergedPayload));
          }

          if (localOnlyTxs.length > 0) {
            setDoc(financeDocRef, { ...mergedPayload, userId: activeUid }, { merge: true }).catch(() => {});
          }
          isInitialLoadRef.current = false;
        } else {
          // Live incoming updates while app is open (e.g. server wrote Apple Pay expense)
          setTransactions(prevLocal => {
            const localIds = new Set(prevLocal.map(t => t.id));
            const newFromCloud = cloudTxs.filter(ct => !localIds.has(ct.id) && !deletedSet.has(ct.id));
            if (newFromCloud.length === 0) return prevLocal;

            const updated = [...newFromCloud, ...prevLocal];
            if (typeof window !== 'undefined') {
              try {
                const raw = localStorage.getItem(storageKey);
                const cur = raw ? JSON.parse(raw) : {};
                localStorage.setItem(storageKey, JSON.stringify({
                  ...cur,
                  transactions: updated,
                  updatedAt: new Date().toISOString()
                }));
              } catch {}
            }
            return updated;
          });
        }
      }, (err) => {
        console.warn('Firestore live finances listener notice:', err);
        isInitialLoadRef.current = false;
      });
    } catch (e) {
      console.warn('Could not establish live finances listener:', e);
      isInitialLoadRef.current = false;
    }

    // Sync token setup: load from user profile in Firestore if present, else scoped localStorage, else create CSPRNG token
    const setupSyncToken = async () => {
      const syncStorageKey = activeUid ? `c2s_sync_token_${activeUid}` : 'c2s_guest_sync_token';
      let token = localStorage.getItem(syncStorageKey);
      // Remove legacy unscoped shared key to prevent cross-account token collision
      localStorage.removeItem('cal2save_sync_token');

      if (activeUid) {
        try {
          const userDoc = await getDoc(doc(db, 'users', activeUid));
          const serverToken = userDoc.exists() ? userDoc.data()?.syncToken : null;
          if (typeof serverToken === 'string' && serverToken.length >= 16) {
            token = serverToken;
          }
        } catch {}
      }

      if (!token || token.length < 16) {
        try {
          token = generateSecureSyncToken();
        } catch {
          return;
        }
      }

      localStorage.setItem(syncStorageKey, token);
      setSyncToken(token);

      // Register/ensure active in api_tokens collection for background ingestion
      if (activeUid && token && token.length >= 16) {
        setDoc(doc(db, 'api_tokens', token), {
          uid: activeUid,
          active: true,
          createdAt: new Date().toISOString()
        }, { merge: true }).catch(() => {});
        setDoc(doc(db, 'users', activeUid), { syncToken: token }, { merge: true }).catch(() => {});
      }
    };

    setupSyncToken();

    return () => {
      if (unsubscribeFinances) unsubscribeFinances();
    };
  }, [activeUid, authLoading]);

  // Flush sync immediately (used before logout or important actions)
  const flushSyncToCloud = async () => {
    if (!activeUid) return;
    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = null;
    }
    const storageKey = `c2s_user_${activeUid}_data`;
    const deletedSet = new Set(deletedTransactionIds);
    const localIds = new Set(transactions.map(t => t.id));
    const serverAdditions = (cloudTransactionsRef.current || []).filter(
      ct => ct && ct.id && !localIds.has(ct.id) && !deletedSet.has(ct.id)
    );
    const safeTransactions = serverAdditions.length > 0 ? [...serverAdditions, ...transactions] : transactions;

    const payload = {
      transactions: safeTransactions,
      shifts,
      goals,
      trips,
      sharedBudgets,
      customCategories,
      paymentCards,
      deletedTransactionIds: deletedTransactionIds.slice(-200),
      updatedAt: new Date().toISOString()
    };
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(storageKey, JSON.stringify(payload));
      }
      const financeDocRef = doc(db, 'users', activeUid, 'data', 'finances');
      await setDoc(financeDocRef, { ...payload, trips: sanitizeTripsForCloud(payload.trips), userId: activeUid }, { merge: true });
      setIsCloudSynced(true);

      // Sync active finances snapshot to linked advisor in background
      syncClientSnapshotToAdvisor(
        activeUid,
        user?.displayName || user?.username || 'לקוח Cal2Save',
        user?.email || '',
        (user as any)?.phone || '',
        safeTransactions,
        sharedBudgets
      ).catch(() => {});
    } catch (e) {
      console.warn('Error flushing sync to cloud:', e);
    }
  };

  // Step 3: Fast Auto-Sync to LocalStorage and Firestore whenever data changes
  useEffect(() => {
    // Only save if client mounted, load has finished, and there is an active logged-in user
    if (!isClient || isInitialLoadRef.current || !activeUid) return;

    const storageKey = `c2s_user_${activeUid}_data`;
    const deletedSet = new Set(deletedTransactionIds);
    const localIds = new Set(transactions.map(t => t.id));
    const serverAdditions = (cloudTransactionsRef.current || []).filter(
      (ct: any) => ct && ct.id && !localIds.has(ct.id) && !deletedSet.has(ct.id)
    );
    const safeTransactions = serverAdditions.length > 0 ? [...serverAdditions, ...transactions] : transactions;

    const payload = {
      transactions: safeTransactions,
      shifts,
      goals,
      trips,
      sharedBudgets,
      customCategories,
      paymentCards,
      deletedTransactionIds: deletedTransactionIds.slice(-200),
      updatedAt: new Date().toISOString()
    };

    // 1. Instant local storage write
    try {
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch (e) {
      console.warn('LocalStorage error:', e);
    }

    // 2. Fast Debounced Firestore sync (350ms instead of 800ms)
    if (activeUid) {
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = setTimeout(async () => {
        try {
          const financeDocRef = doc(db, 'users', activeUid, 'data', 'finances');
          await setDoc(financeDocRef, { ...payload, trips: sanitizeTripsForCloud(payload.trips), userId: activeUid }, { merge: true });
          setIsCloudSynced(true);

          // Fast background sync to linked advisor
          syncClientSnapshotToAdvisor(
            activeUid,
            user?.displayName || user?.username || 'לקוח Cal2Save',
            user?.email || '',
            (user as any)?.phone || '',
            safeTransactions,
            sharedBudgets
          ).catch(() => {});
        } catch (e) {
          console.warn('Firestore sync notice:', e);
        }
      }, 350);
    }
  }, [transactions, shifts, goals, trips, sharedBudgets, customCategories, paymentCards, deletedTransactionIds, activeUid, isClient]);

  // Transaction Actions
  const addTransaction = (tx: Omit<Transaction, 'id'>): { success: boolean; id: string; isDuplicate?: boolean } => {
    const capturedAt = tx.capturedAt || new Date().toISOString();
    const effectiveDate = tx.occurredAt || tx.date;
    const timeMinuteSlice = effectiveDate ? effectiveDate.substring(0, 16) : capturedAt.substring(0, 16);
    
    const isAutoSource = tx.source === 'wallet' || tx.source === 'android';
    const deterministicEventId = tx.eventId || 
      (isAutoSource 
        ? `evt_${tx.amount}_${(tx.merchant || tx.category || 'unknown').trim().toLowerCase().replace(/\s+/g, '_')}_${timeMinuteSlice}_${(tx.cardLast4 || tx.cardLabel || 'card').trim().toLowerCase()}`
        : `manual_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);

    if (isAutoSource) {
      const isDup = transactions.find(existing => {
        if (existing.eventId && existing.eventId === deterministicEventId) return true;
        if (existing.amount === tx.amount) {
          const sameMerchant = (tx.merchant && existing.merchant && tx.merchant.trim().toLowerCase() === existing.merchant.trim().toLowerCase()) ||
                               (existing.category === tx.category && !tx.merchant);
          if (sameMerchant) {
            const t1 = new Date(existing.occurredAt || existing.date).getTime();
            const t2 = new Date(effectiveDate).getTime();
            if (Math.abs(t1 - t2) < 3 * 60 * 1000) return true;
          }
        }
        return false;
      });

      if (isDup) {
        return { success: false, id: isDup.id, isDuplicate: true };
      }
    }

    const newTx: Transaction = { 
      ...tx, 
      id: `tx-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      eventId: deterministicEventId,
      capturedAt
    };

    setTransactions(prev => {
      const updated = [newTx, ...prev];
      if (activeUid && typeof window !== 'undefined') {
        try {
          const storageKey = `c2s_user_${activeUid}_data`;
          const cached = localStorage.getItem(storageKey);
          const current = cached ? JSON.parse(cached) : {};
          localStorage.setItem(storageKey, JSON.stringify({
            ...current,
            transactions: updated,
            updatedAt: new Date().toISOString()
          }));
        } catch (e) {
          console.warn('Immediate local write error:', e);
        }
      }
      return updated;
    });

    // Background Google Sheets auto-sync
    if (typeof window !== 'undefined' && getGSheetSettings().autoSync) {
      syncSingleTransaction(newTx, 'upsert', shifts).catch(err => {
        console.warn('Google Sheets auto-sync failed:', err);
      });
    }

    return { success: true, id: newTx.id, isDuplicate: false };
  };

  const addTransactions = (txs: Omit<Transaction, 'id'>[]): { successCount: number } => {
    if (!txs || txs.length === 0) return { successCount: 0 };
    const now = Date.now();
    const created: Transaction[] = txs.map((tx, idx) => {
      const capturedAt = tx.capturedAt || new Date().toISOString();
      return {
        ...tx,
        id: `tx-${now}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
        eventId: tx.eventId || `batch_${now}_${idx}`,
        capturedAt
      };
    });

    setTransactions(prev => {
      const updated = [...created, ...prev];
      if (activeUid && typeof window !== 'undefined') {
        try {
          const storageKey = `c2s_user_${activeUid}_data`;
          const cached = localStorage.getItem(storageKey);
          const current = cached ? JSON.parse(cached) : {};
          localStorage.setItem(storageKey, JSON.stringify({
            ...current,
            transactions: updated,
            updatedAt: new Date().toISOString()
          }));
        } catch (e) {
          console.warn('Immediate local write error:', e);
        }
      }
      return updated;
    });

    // Background Google Sheets auto-sync
    if (typeof window !== 'undefined' && getGSheetSettings().autoSync) {
      created.forEach(tx => {
        syncSingleTransaction(tx, 'upsert', shifts).catch(err => {
          console.warn('Google Sheets auto-sync failed:', err);
        });
      });
    }

    return { successCount: created.length };
  };

  const deleteTransaction = (id: string) => {
    if (!id) return;

    // 1. Mark as deleted in tombstone list immediately
    const updatedDeletedIds = Array.from(new Set([...deletedTransactionIds, id])).slice(-200);
    setDeletedTransactionIds(updatedDeletedIds);

    // 2. Google sheets sync if enabled
    const existing = transactions.find(t => t.id === id);
    if (existing && typeof window !== 'undefined' && getGSheetSettings().autoSync) {
      syncSingleTransaction(existing, 'delete', shifts).catch(err => {
        console.warn('Google Sheets auto-sync delete failed:', err);
      });
    }

    // 3. Remove transaction from state
    const updatedTransactions = transactions.filter(t => t.id !== id);
    setTransactions(updatedTransactions);

    // 4. Also check if an hourly shift was linked to this transaction
    let updatedShifts = shifts;
    const linkedShift = shifts.find(s => s.transactionId === id);
    if (linkedShift) {
      updatedShifts = shifts.filter(s => s.transactionId !== id);
      setShifts(updatedShifts);
    }

    // 5. Update local storage IMMEDIATELY
    if (activeUid && typeof window !== 'undefined') {
      try {
        const storageKey = `c2s_user_${activeUid}_data`;
        const cached = localStorage.getItem(storageKey);
        const current = cached ? JSON.parse(cached) : {};
        localStorage.setItem(storageKey, JSON.stringify({
          ...current,
          transactions: updatedTransactions,
          shifts: updatedShifts,
          deletedTransactionIds: updatedDeletedIds,
          updatedAt: new Date().toISOString()
        }));
      } catch (e) {
        console.warn('Immediate local write error:', e);
      }
    }

    // 6. IMMEDIATE FIRESTORE SYNC: Do not debounce! Clear any pending timeout and write now!
    if (activeUid) {
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
      const financeDocRef = doc(db, 'users', activeUid, 'data', 'finances');
      setDoc(financeDocRef, {
        transactions: updatedTransactions,
        shifts: updatedShifts,
        goals,
        trips: sanitizeTripsForCloud(trips),
        sharedBudgets,
        customCategories,
        paymentCards,
        deletedTransactionIds: updatedDeletedIds,
        userId: activeUid,
        updatedAt: new Date().toISOString()
      }, { merge: true }).then(() => {
        setIsCloudSynced(true);
      }).catch(e => {
        console.warn('Immediate Firestore delete sync notice:', e);
      });
    }
  };

  const updateTransaction = (id: string, tx: Partial<Transaction>) => {
    const nowIso = new Date().toISOString();
    const updatedWithTimestamp: Partial<Transaction> = { ...tx, updatedAt: nowIso };

    const existing = transactions.find(t => t.id === id);
    if (existing && typeof window !== 'undefined' && getGSheetSettings().autoSync) {
      const merged: Transaction = { ...existing, ...updatedWithTimestamp };
      syncSingleTransaction(merged, 'upsert', shifts).catch(err => {
        console.warn('Google Sheets auto-sync update failed:', err);
      });
    }

    setTransactions(prev => {
      const updated = prev.map(t => t.id === id ? { ...t, ...updatedWithTimestamp } : t);
      if (activeUid && typeof window !== 'undefined') {
        try {
          const storageKey = `c2s_user_${activeUid}_data`;
          const cached = localStorage.getItem(storageKey);
          const current = cached ? JSON.parse(cached) : {};
          localStorage.setItem(storageKey, JSON.stringify({
            ...current,
            transactions: updated,
            updatedAt: nowIso
          }));
        } catch (e) {
          console.warn('Immediate local write error:', e);
        }
      }
      return updated;
    });
  };

  // Step 4: Background Apple Pay Ingestion Listener from Firestore /apple_pay_inbox
  useEffect(() => {
    if (!isClient || !activeUid || !syncToken) return;

    const inboxQuery = query(
      collection(db, 'apple_pay_inbox'),
      where('token', '==', syncToken)
    );

    const unsubscribe = onSnapshot(inboxQuery, async (snapshot) => {
      if (snapshot.empty) return;

      for (const change of snapshot.docChanges()) {
        if (change.type === 'added') {
          const docData = change.doc.data();
          const docId = change.doc.id;

          const rawAmount = typeof docData.amount === 'number' ? docData.amount : parseFloat(docData.amount);
          if (isNaN(rawAmount) || rawAmount <= 0) {
            try { await deleteDoc(doc(db, 'apple_pay_inbox', docId)); } catch {}
            continue;
          }

          const merchantName = (docData.merchant || '').trim();
          const eventId = docData.eventId || docId;
          const currency = docData.currency || 'ILS';
          const cardParam = docData.card || docData.cardLabel;
          const cardLast4Param = docData.cardLast4 || docData.card_last4;
          const txDate = docData.date || docData.occurredAt || new Date().toISOString();

          // Idempotency check: prevent duplicate if already in transactions
          setTransactions(currentTxs => {
            const alreadyExists = currentTxs.some(t => t.eventId === eventId || (
              t.amount === rawAmount &&
              t.merchant && t.merchant.trim().toLowerCase() === merchantName.toLowerCase() &&
              Math.abs(new Date(t.date).getTime() - new Date(txDate).getTime()) < 3 * 60 * 1000
            ));

            if (alreadyExists) return currentTxs;

            const matchedCategory = detectCategoryForMerchant(merchantName, currentTxs);

            let paymentMethod = 'Apple Pay';
            let matchedCardId: string | undefined = undefined;
            if (cardLast4Param || cardParam) {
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

            const newTx: Transaction = {
              id: `tx-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
              amount: rawAmount,
              type: 'expense',
              isFixed: false,
              category: matchedCategory,
              date: txDate,
              paymentMethod: paymentMethod,
              merchant: merchantName || undefined,
              note: merchantName || 'Apple Pay',
              cardLast4: cardLast4Param || undefined,
              cardLabel: cardParam || undefined,
              cardId: matchedCardId,
              currency: currency,
              eventId: eventId,
              source: 'wallet',
              capturedAt: new Date().toISOString(),
              occurredAt: txDate
            };

            const updated = [newTx, ...currentTxs];
            if (activeUid && typeof window !== 'undefined') {
              try {
                const storageKey = `c2s_user_${activeUid}_data`;
                const cached = localStorage.getItem(storageKey);
                const current = cached ? JSON.parse(cached) : {};
                localStorage.setItem(storageKey, JSON.stringify({
                  ...current,
                  transactions: updated,
                  updatedAt: new Date().toISOString()
                }));
              } catch (e) {
                console.warn('Local cache write notice:', e);
              }
            }
            return updated;
          });

          // Drain / clean up processed item from inbox so it is only ingested once
          try {
            await deleteDoc(doc(db, 'apple_pay_inbox', docId));
          } catch (e) {
            console.warn('Could not drain apple_pay_inbox item:', e);
          }
        }
      }
    }, (err) => {
      console.warn('apple_pay_inbox listener notice:', err);
    });

    return () => unsubscribe();
  }, [isClient, activeUid, syncToken, paymentCards]);

  const addPaymentCard = (card: Omit<PaymentCard, 'id'>) => {
    const newCard: PaymentCard = { ...card, id: `card-${Date.now()}` };
    setPaymentCards(prev => [...prev, newCard]);
  };

  const updatePaymentCard = (id: string, card: Partial<PaymentCard>) => {
    setPaymentCards(prev => prev.map(c => c.id === id ? { ...c, ...card } : c));
  };

  const deletePaymentCard = (id: string) => {
    setPaymentCards(prev => prev.filter(c => c.id !== id));
  };

  // Global Add/Edit Transaction Modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [modalEditingTransaction, setModalEditingTransaction] = useState<any>(null);
  const [modalInitialData, setModalInitialData] = useState<any>(null);
  const [isBankScannerOpen, setIsBankScannerOpen] = useState(false);

  const openAddModal = (options?: { editingTransaction?: any; initialData?: any }) => {
    setModalEditingTransaction(options?.editingTransaction || null);
    setModalInitialData(options?.initialData || null);
    setIsAddModalOpen(true);
  };

  const closeAddModal = () => {
    setIsAddModalOpen(false);
    setModalEditingTransaction(null);
    setModalInitialData(null);
  };

  const openBankScanner = () => {
    setIsBankScannerOpen(true);
  };

  const closeBankScanner = () => {
    setIsBankScannerOpen(false);
  };

  const regenerateSyncToken = () => {
    const oldToken = syncToken;
    const newToken = generateSecureSyncToken();
    const syncStorageKey = activeUid ? `c2s_sync_token_${activeUid}` : 'c2s_guest_sync_token';
    setSyncToken(newToken);
    if (isClient) {
      localStorage.removeItem('cal2save_sync_token');
      localStorage.setItem(syncStorageKey, newToken);
    }

    if (activeUid) {
      if (oldToken && oldToken.length >= 16) {
        setDoc(doc(db, 'api_tokens', oldToken), { uid: activeUid, active: false, revokedAt: new Date().toISOString() }, { merge: true }).catch(() => {});
      }
      setDoc(doc(db, 'api_tokens', newToken), { uid: activeUid, active: true, createdAt: new Date().toISOString() }, { merge: true }).catch(() => {});
      setDoc(doc(db, 'users', activeUid), { syncToken: newToken }, { merge: true }).catch(() => {});
    }
    return newToken;
  };

  const addShift = (shift: Omit<Shift, 'id' | 'total'>, options?: { skipTransactionCreation?: boolean }) => {
    const shiftTotal = Math.round(shift.hours * shift.rate * 100) / 100;
    const shiftId = `shift-${Date.now()}`;
    let txId = shift.transactionId;

    // Automatically synchronize shift addition to income transactions if not opted out
    if (!options?.skipTransactionCreation && shiftTotal > 0) {
      const res = addTransaction({
        amount: shiftTotal,
        type: 'income',
        isFixed: false,
        category: 'עבודה שעתית',
        date: shift.date.includes('T') ? shift.date : `${shift.date}T12:00:00.000Z`,
        paymentMethod: 'העברה בנקאית',
        note: shift.description ? `${shift.description} (${shift.hours} שעות)` : `עבודה שעתית (${shift.hours} שעות)`,
        source: 'manual'
      });
      if (res && res.id) {
        txId = res.id;
      }
    }

    const newShift: Shift = {
      ...shift,
      id: shiftId,
      total: shiftTotal,
      transactionId: txId
    };

    setShifts(prev => {
      const updated = [...prev, newShift];
      if (activeUid && typeof window !== 'undefined') {
        try {
          const storageKey = `c2s_user_${activeUid}_data`;
          const cached = localStorage.getItem(storageKey);
          const current = cached ? JSON.parse(cached) : {};
          localStorage.setItem(storageKey, JSON.stringify({
            ...current,
            shifts: updated,
            updatedAt: new Date().toISOString()
          }));
        } catch (e) {
          console.warn('Immediate local write error:', e);
        }
      }
      return updated;
    });
  };

  const deleteShift = (id: string) => {
    // Check if there is an associated transaction to delete
    const shiftToDelete = shifts.find(s => s.id === id);
    if (shiftToDelete && shiftToDelete.transactionId) {
      deleteTransaction(shiftToDelete.transactionId);
    }

    setShifts(prev => {
      const updated = prev.filter(s => s.id !== id);
      if (activeUid && typeof window !== 'undefined') {
        try {
          const storageKey = `c2s_user_${activeUid}_data`;
          const cached = localStorage.getItem(storageKey);
          const current = cached ? JSON.parse(cached) : {};
          localStorage.setItem(storageKey, JSON.stringify({
            ...current,
            shifts: updated,
            updatedAt: new Date().toISOString()
          }));
        } catch (e) {
          console.warn('Immediate local write error:', e);
        }
      }
      return updated;
    });
  };

  const addGoal = (goal: any) => {
    const initialAmount = goal.currentAmount || 0;
    const newGoal = { 
      ...goal, 
      id: Date.now(),
      deposits: (goal.deposits && goal.deposits.length > 0)
        ? goal.deposits
        : (initialAmount > 0 ? [
            { id: `dep-${Date.now()}`, amount: initialAmount, date: new Date().toISOString(), note: 'סכום התחלתי' }
          ] : [])
    };
    setGoals(prev => [...prev, newGoal]);
  };

  const updateGoal = (updatedGoal: any) => {
    setGoals(prev => prev.map(g => g.id === updatedGoal.id ? updatedGoal : g));
  };

  const deleteGoal = (id: number) => {
    setGoals(prev => prev.filter(g => g.id !== id));
  };

  const addGoalDeposit = (goalId: number, deposit: { amount: number; date?: string; note?: string }) => {
    setGoals(prev => prev.map(g => {
      if (g.id === goalId) {
        const newDep = {
          id: `dep-${Date.now()}`,
          amount: deposit.amount,
          date: deposit.date || new Date().toISOString(),
          note: deposit.note || 'הפקדה ליעד'
        };
        const curDeposits = Array.isArray(g.deposits) ? g.deposits : [];
        const newTotal = (g.currentAmount || 0) + deposit.amount;
        return {
          ...g,
          currentAmount: newTotal,
          deposits: [newDep, ...curDeposits]
        };
      }
      return g;
    }));
  };

  const deleteGoalDeposit = (goalId: number, depositId: string) => {
    setGoals(prev => prev.map(g => {
      if (g.id === goalId) {
        const curDeposits = Array.isArray(g.deposits) ? g.deposits : [];
        const target = curDeposits.find((d: any) => d.id === depositId);
        const sub = target ? target.amount : 0;
        return {
          ...g,
          currentAmount: Math.max(0, (g.currentAmount || 0) - sub),
          deposits: curDeposits.filter((d: any) => d.id !== depositId)
        };
      }
      return g;
    }));
  };

  const addTrip = (trip: any) => {
    const newTrip = { ...trip, id: Date.now(), expenses: [], documents: [] };
    setTrips(prev => [...prev, newTrip]);
  };

  const updateTrip = (tripId: number, updatedData: any) => {
    setTrips(prev => prev.map(t => t.id === tripId ? { ...t, ...updatedData } : t));
  };

  const deleteTrip = (tripId: number) => {
    setTrips(prev => prev.filter(t => t.id !== tripId));
  };

  const addTripExpense = (tripId: number, expense: any) => {
    setTrips(prev => prev.map(t => {
      if (t.id === tripId) {
        const curExpenses = Array.isArray(t.expenses) ? t.expenses : [];
        return { ...t, expenses: [...curExpenses, { ...expense, id: Date.now() }] };
      }
      return t;
    }));
  };

  const updateTripExpense = (tripId: number, expenseId: number, updatedExpense: any) => {
    setTrips(prev => prev.map(t => {
      if (t.id === tripId) {
        const curExpenses = Array.isArray(t.expenses) ? t.expenses : [];
        return {
          ...t,
          expenses: curExpenses.map((e: any) => e.id === expenseId ? { ...e, ...updatedExpense } : e)
        };
      }
      return t;
    }));
  };

  const deleteTripExpense = (tripId: number, expenseId: number) => {
    setTrips(prev => prev.map(t => {
      if (t.id === tripId) {
        const curExpenses = Array.isArray(t.expenses) ? t.expenses : [];
        return {
          ...t,
          expenses: curExpenses.filter((e: any) => e.id !== expenseId)
        };
      }
      return t;
    }));
  };

  const addTripDocument = (tripId: number, document: any) => {
    setTrips(prev => prev.map(t => {
      if (t.id === tripId) {
        const curDocs = Array.isArray(t.documents) ? t.documents : [];
        const newDoc = {
          ...document,
          id: document.id || `doc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          uploadedAt: document.uploadedAt || new Date().toISOString()
        };
        return { ...t, documents: [newDoc, ...curDocs] };
      }
      return t;
    }));
  };

  const updateTripDocument = (tripId: number, docId: string, updatedDoc: any) => {
    setTrips(prev => prev.map(t => {
      if (t.id === tripId) {
        const curDocs = Array.isArray(t.documents) ? t.documents : [];
        return {
          ...t,
          documents: curDocs.map((d: any) => d.id === docId ? { ...d, ...updatedDoc } : d)
        };
      }
      return t;
    }));
  };

  const deleteTripDocument = (tripId: number, docId: string) => {
    setTrips(prev => prev.map(t => {
      if (t.id === tripId) {
        const curDocs = Array.isArray(t.documents) ? t.documents : [];
        return {
          ...t,
          documents: curDocs.filter((d: any) => d.id !== docId)
        };
      }
      return t;
    }));
  };

  const currentMonthTransactions = useMemo(() => {
    const curYear = currentMonth.getFullYear();
    const curMonth = currentMonth.getMonth();
    return transactions.filter(t => {
      const d = new Date(t.date);
      return d.getMonth() === curMonth && d.getFullYear() === curYear;
    });
  }, [transactions, currentMonth]);

  const { totalIncome, totalExpenses, netSavings } = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (let i = 0; i < currentMonthTransactions.length; i++) {
      const t = currentMonthTransactions[i];
      if (t.type === 'income') inc += t.amount;
      else if (t.type === 'expense') exp += t.amount;
    }
    return {
      totalIncome: inc,
      totalExpenses: exp,
      netSavings: inc - exp
    };
  }, [currentMonthTransactions]);

  const addCustomCategory = (cat: { name: string; icon: string; type: string; transactionType?: 'expense' | 'income' }) => {
    if (!cat || !cat.name) return;
    const trimmed = cat.name.trim();
    if (!trimmed) return;
    setCustomCategories(prev => {
      const exists = prev.some(c => c.name.trim().toLowerCase() === trimmed.toLowerCase());
      if (exists) return prev;
      return [...prev, {
        name: trimmed,
        icon: cat.icon || '✨',
        type: cat.type === 'fixed' ? 'fixed' : 'variable',
        transactionType: cat.transactionType === 'income' ? 'income' : 'expense'
      }];
    });
  };

  const deleteCustomCategory = (name: string) => {
    if (!name) return;
    const target = name.trim().toLowerCase();
    setCustomCategories(prev => prev.filter(c => c.name.trim().toLowerCase() !== target));
  };

  const promptDeleteTransaction = (tx: any) => {
    if (!tx || !tx.id) return;
    setDeleteCandidate(tx);
  };

  const confirmDeleteCandidate = () => {
    if (!deleteCandidate || !deleteCandidate.id) return;
    deleteTransaction(deleteCandidate.id);
    setDeleteCandidate(null);
  };

  const cancelDeleteCandidate = () => {
    setDeleteCandidate(null);
  };

  return (
    <AppContext.Provider value={{ 
      transactions: currentMonthTransactions, 
      allTransactions: transactions,
      addTransaction,
      addTransactions,
      deleteTransaction,
      updateTransaction, 
      shifts, 
      addShift,
      deleteShift,
      goals,
      addGoal,
      updateGoal,
      deleteGoal,
      addGoalDeposit,
      deleteGoalDeposit,
      trips,
      addTrip,
      updateTrip,
      deleteTrip,
      addTripExpense,
      updateTripExpense,
      deleteTripExpense,
      addTripDocument,
      updateTripDocument,
      deleteTripDocument,
      sharedBudgets,
      setSharedBudgets,
      customCategories,
      addCustomCategory,
      deleteCustomCategory,
      currentMonth, 
      setCurrentMonth,
      totalIncome, 
      totalExpenses, 
      netSavings,
      paymentCards,
      addPaymentCard,
      updatePaymentCard,
      deletePaymentCard,
      syncToken,
      regenerateSyncToken,
      isCloudSynced,
      flushSyncToCloud,
      clearAllUserData,
      isAddModalOpen,
      openAddModal,
      closeAddModal,
      modalEditingTransaction,
      modalInitialData,
      isBankScannerOpen,
      openBankScanner,
      closeBankScanner,
      deleteCandidate,
      promptDeleteTransaction,
      confirmDeleteCandidate,
      cancelDeleteCandidate
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
}
