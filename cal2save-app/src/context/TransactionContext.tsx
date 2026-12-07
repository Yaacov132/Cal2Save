'use client';

import React, { createContext, useContext, useState, ReactNode, useEffect, useRef, useMemo } from 'react';
import { doc, getDoc, setDoc, collection, query, where, onSnapshot, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { detectCategoryForMerchant, extractMerchantKeywords } from '@/lib/merchantCategorizer';
import { syncSingleTransaction, getGSheetSettings } from '@/services/googleSheetsSyncService';
import { syncClientSnapshotToAdvisor } from '@/services/advisorClientsService';
import {
  FINANCES_LISTENER_OPTIONS,
  buildTripExpenseFields,
  deriveTripExpenses,
  mergeTripsOnLoad,
  migrateLegacyTripExpenses,
  sanitizeTripsForCloud as sanitizeTripsPayload,
  TripExpenseInput,
  TripExpenseMeta,
  TripExpenseView,
} from '@/lib/tripExpenses';
import {
  SyncListKind,
  capDeletedIds,
  isFinancesSaveAcked,
  listTombstone,
  mergeListById,
  parseListTombstones,
  sameList,
  stampListChanges,
} from '@/lib/mergeLists';

export type CloudSyncStatus = 'idle' | 'pending' | 'synced' | 'error';

// Stable fingerprint of the persisted data. Used to tell real user changes from
// state that was just loaded/merged (so loading never bumps updatedAt or re-uploads).
function dataSignature(d: {
  transactions: any[]; shifts: any[]; goals: any[]; trips: any[]; sharedBudgets: any[];
  customCategories: any[]; paymentCards: any[]; deletedTransactionIds: string[];
}): string {
  try {
    return JSON.stringify([
      d.transactions, d.shifts, d.goals, d.trips, d.sharedBudgets,
      d.customCategories, d.paymentCards, d.deletedTransactionIds
    ]);
  } catch {
    return String(Date.now());
  }
}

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

function safeLocalStorageSet(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore QuotaExceededError so Firestore sync is never blocked
  }
}

function stripUndefined<T>(data: T): T {
  return JSON.parse(JSON.stringify(data));
}

export interface PaymentCard {
  id: string;
  name: string;        // e.g. "ויזה כאל"
  last4: string;       // e.g. "4092"
  walletLabel?: string; // e.g. "Mastercard" as reported by Apple Wallet
  updatedAt?: string;   // last local change (per-item sync merge, see lib/mergeLists)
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
  source?: 'wallet' | 'manual' | 'android' | 'bank' | 'sms' | 'card_app';
  autoChannel?: 'wallet' | 'sms' | 'card_app';
  updatedAt?: string; // Edit or ingestion timestamp
  // Travel budget ("תקציב חו״ל"): an expense that belongs to a trip
  tripId?: number;
  travelCategoryId?: string;
  tripMeta?: TripExpenseMeta;
}

function merchantsOverlap(m1Raw?: string, m2Raw?: string): boolean {
  const m1 = (m1Raw || '').trim().toLowerCase();
  const m2 = (m2Raw || '').trim().toLowerCase();
  if (!m1 || !m2) return false;
  if (m1 === m2 || m1.includes(m2) || m2.includes(m1)) return true;
  const kw1 = extractMerchantKeywords(m1);
  const kw2 = extractMerchantKeywords(m2);
  return kw1.length > 0 && kw2.some(w => kw1.includes(w));
}

function findMatchingAutoTransaction(
  list: Transaction[],
  candidate: Pick<Transaction, 'amount' | 'merchant' | 'category' | 'date' | 'occurredAt' | 'eventId' | 'cardLast4' | 'source' | 'autoChannel'>
): Transaction | undefined {
  const candidateDate = candidate.occurredAt || candidate.date;
  const t2 = new Date(candidateDate).getTime();

  return list.find(existing => {
    if (existing.eventId && candidate.eventId && existing.eventId === candidate.eventId) {
      return true;
    }
    if (Math.abs((existing.amount || 0) - (candidate.amount || 0)) >= 0.01) {
      return false;
    }
    const t1 = new Date(existing.occurredAt || existing.date).getTime();
    if (isNaN(t1) || isNaN(t2)) return false;
    const diffMs = Math.abs(t1 - t2);
    if (diffMs > 5 * 60 * 1000) return false;

    if (candidate.cardLast4 && existing.cardLast4 && candidate.cardLast4 === existing.cardLast4) {
      return true;
    }
    if (merchantsOverlap(existing.merchant, candidate.merchant)) {
      return true;
    }
    if (!candidate.merchant && existing.category === candidate.category) {
      return true;
    }

    // Cross-channel companion notification within 90 seconds (e.g., Wallet "AROMA" + SMS "ארומה")
    const ch1 = existing.autoChannel || (existing.source === 'wallet' ? 'wallet' : '');
    const ch2 = candidate.autoChannel || (candidate.source === 'wallet' ? 'wallet' : '');
    if (ch1 && ch2 && ch1 !== ch2 && diffMs <= 90 * 1000) {
      return true;
    }
    return false;
  });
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
  updatedAt?: string;   // last local change (per-item sync merge, see lib/mergeLists)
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
  addTripExpense: (tripId: number, expense: TripExpenseInput, options?: { draftId?: string }) => { success: boolean; id: string; isDuplicate?: boolean };
  updateTripExpense: (tripId: number, expenseId: string, updatedExpense: TripExpenseInput) => void;
  deleteTripExpense: (tripId: number, expenseId: string) => void;
  getTripExpenses: (tripId: number) => TripExpenseView[];
  cloudSyncStatus: CloudSyncStatus;
  /** Resolves true only once Firestore's server acknowledged a write containing this transaction
   *  (not the local cache). With sinceIso, the confirmed copy must be at least that recent (edits). */
  waitForCloudConfirmation: (txId: string, sinceIso?: string, timeoutMs?: number) => Promise<boolean>;
  /** For any data in the finances document (goals, shifts, cards, budgets, categories, trips...):
   *  resolves true once Firestore's server acknowledged a write containing every change made
   *  since sinceMs (default: now). False on timeout (the change stays on the device and syncs later). */
  waitForFinancesSaved: (sinceMs?: number, timeoutMs?: number) => Promise<boolean>;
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
        transactionType: typeof cat === 'object' && cat.transactionType === 'income' ? 'income' : 'expense',
        ...(typeof cat === 'object' && typeof cat.updatedAt === 'string' ? { updatedAt: cat.updatedAt } : {})
      } as any);
    }
  }
  return result;
};

export function AppProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [isClient, setIsClient] = useState(false);
  const [isCloudSynced, setIsCloudSynced] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('idle');
  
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
  const hasServerSnapshotRef = useRef(false);
  // True once the user's local cache has been read into memory for the active uid.
  // Before that, state may be the empty initial value and must never be persisted.
  const localRestoredRef = useRef(false);
  // Fingerprint of the data that is already persisted / just loaded (see dataSignature).
  const lastPersistedSigRef = useRef<string>('');
  // Transactions the Firestore server has acknowledged: id -> updatedAt/capturedAt of the acknowledged copy
  const cloudConfirmedRef = useRef<Map<string, string>>(new Map());
  const confirmWaitersRef = useRef<Set<() => void>>(new Set());

  const recordCloudConfirmed = (txs: any[] | undefined) => {
    if (!Array.isArray(txs)) return;
    const map = cloudConfirmedRef.current;
    txs.forEach((t: any) => {
      if (t && t.id) map.set(String(t.id), String(t.updatedAt || t.capturedAt || ''));
    });
    Array.from(confirmWaitersRef.current).forEach(fn => fn());
  };

  const waitForCloudConfirmation = (txId: string, sinceIso?: string, timeoutMs = 15000): Promise<boolean> => {
    return new Promise(resolve => {
      const isConfirmed = () => {
        const v = cloudConfirmedRef.current.get(txId);
        if (v === undefined) return false;
        return !sinceIso || v >= sinceIso;
      };
      if (!txId) return resolve(false);
      if (isConfirmed()) return resolve(true);
      let timer: ReturnType<typeof setTimeout> | null = null;
      const waiter = () => {
        if (!isConfirmed()) return;
        if (timer) clearTimeout(timer);
        confirmWaitersRef.current.delete(waiter);
        resolve(true);
      };
      confirmWaitersRef.current.add(waiter);
      timer = setTimeout(() => {
        confirmWaitersRef.current.delete(waiter);
        resolve(false);
      }, timeoutMs);
    });
  };

  // Save confirmation for any data in the finances doc (see isFinancesSaveAcked in lib/mergeLists):
  // time of the latest local change, and the latest change time included in a server-acknowledged write.
  const lastChangeAtRef = useRef(0);
  const ackedChangeAtRef = useRef(0);
  const recordFinancesAck = (changeAt: number) => {
    if (changeAt > ackedChangeAtRef.current) ackedChangeAtRef.current = changeAt;
    Array.from(confirmWaitersRef.current).forEach(fn => fn());
  };

  const waitForFinancesSaved = (sinceMs?: number, timeoutMs = 15000): Promise<boolean> => {
    const since = typeof sinceMs === 'number' ? sinceMs : Date.now();
    return new Promise(resolve => {
      const isConfirmed = () => isFinancesSaveAcked({
        lastChangeAt: lastChangeAtRef.current,
        ackedChangeAt: ackedChangeAtRef.current,
        serverReady: hasServerSnapshotRef.current
      }, since, Date.now());
      let done = false;
      const timers: ReturnType<typeof setTimeout>[] = [];
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        timers.forEach(clearTimeout);
        confirmWaitersRef.current.delete(waiter);
        resolve(ok);
      };
      const waiter = () => { if (isConfirmed()) finish(true); };
      confirmWaitersRef.current.add(waiter);
      // Re-check after the grace period (a save that changed nothing) and then periodically
      timers.push(setTimeout(waiter, 1100));
      timers.push(setTimeout(waiter, 3000));
      timers.push(setTimeout(() => finish(isConfirmed()), timeoutMs));
    });
  };
  const cloudTransactionsRef = useRef<Transaction[]>([]);
  const transactionsRef = useRef<Transaction[]>(transactions);

  useEffect(() => {
    transactionsRef.current = transactions;
  }, [transactions]);
  const shiftsRef = useRef<Shift[]>(shifts);
  shiftsRef.current = shifts;
  const deletedIdsRef = useRef<string[]>(deletedTransactionIds);
  deletedIdsRef.current = deletedTransactionIds;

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

  // Helper to prevent Firestore 1MB document limit breach from base64 files / trip photos
  const sanitizeTripsForCloud = (rawTrips: any[]) => sanitizeTripsPayload(rawTrips);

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

    localRestoredRef.current = false;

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
      hasServerSnapshotRef.current = false;
      return;
    }

    isInitialLoadRef.current = true;
    hasServerSnapshotRef.current = false;
    lastPersistedSigRef.current = '';
    cloudConfirmedRef.current = new Map();
    lastChangeAtRef.current = 0;
    ackedChangeAtRef.current = 0;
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
          // One-time, idempotent move of legacy trip.expenses[] into regular transactions
          const migratedLocal = migrateLegacyTripExpenses(cleaned.trips, cleaned.transactions as any, cachedDeleted, new Date().toISOString());
          const restoredTransactions = migratedLocal.newTransactions.length > 0
            ? [...(migratedLocal.newTransactions as Transaction[]), ...cleaned.transactions]
            : cleaned.transactions;
          setTransactions(restoredTransactions);
          setTrips(migratedLocal.trips);
          setSharedBudgets(cleaned.sharedBudgets);
          setCustomCategories(cleaned.customCategories);
          setPaymentCards(cleaned.paymentCards);
          lastPersistedSigRef.current = dataSignature({
            transactions: restoredTransactions,
            shifts: cleaned.shifts,
            goals: cleaned.goals,
            trips: migratedLocal.trips,
            sharedBudgets: cleaned.sharedBudgets,
            customCategories: cleaned.customCategories,
            paymentCards: cleaned.paymentCards,
            deletedTransactionIds: cachedDeleted
          });
          hasLocalData = (cleaned.transactions.length > 0 || cleaned.goals.length > 0 || cleaned.shifts.length > 0 || cleaned.paymentCards.length > 0 || cleaned.trips.length > 0);
        } catch (e) {
          console.warn('Cache parse error:', e);
        }
      }
    }
    if (!hasLocalData && !lastPersistedSigRef.current) {
      // Nothing cached for this user: treat the empty state as "already persisted" so it is never written over the cloud
      lastPersistedSigRef.current = dataSignature({
        transactions: [], shifts: [], goals: [], trips: [], sharedBudgets: [],
        customCategories: [], paymentCards: [], deletedTransactionIds: []
      });
    }
    localRestoredRef.current = true;

    // Step 2: Fetch and live-sync with Firestore cloud database
    const financeDocRef = doc(db, 'users', activeUid, 'data', 'finances');
    let unsubscribeFinances: (() => void) | null = null;

    try {
      // includeMetadataChanges: with the persistent cache, a returning user's first snapshot comes from cache.
      // If the server copy is identical, the cache -> server switch is metadata-only and was never delivered,
      // so the app never knew the server had answered and never saved anything (vanishing trip expenses).
      unsubscribeFinances = onSnapshot(financeDocRef, FINANCES_LISTENER_OPTIONS, (snap) => {
        const isFromCache = snap.metadata.fromCache;
        // Echo of our own pending write: nothing new to merge
        if (snap.metadata.hasPendingWrites && !isInitialLoadRef.current) return;
        if (!snap.exists()) {
          if (isFromCache) return;
          hasServerSnapshotRef.current = true;
          if (isInitialLoadRef.current) {
            if (hasLocalData && typeof window !== 'undefined') {
              const cached = localStorage.getItem(storageKey);
              if (cached) {
                const parsed = JSON.parse(cached);
                const cleaned = cleanMockData(parsed);
                setDoc(financeDocRef, stripUndefined({
                  ...cleaned,
                  trips: sanitizeTripsForCloud(cleaned.trips),
                  userId: activeUid,
                  updatedAt: new Date().toISOString()
                }), { merge: true }).catch(() => {});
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

        if (!isFromCache) {
          hasServerSnapshotRef.current = true;
        }

        const cloudData = snap.data();
        // A server snapshot without pending local writes is exactly what Firestore has stored
        if (!isFromCache && !snap.metadata.hasPendingWrites) {
          recordCloudConfirmed(cloudData?.transactions);
        }
        let currentLocalParsed: any = null;
        if (typeof window !== 'undefined') {
          try {
            const localRaw = localStorage.getItem(storageKey);
            if (localRaw) currentLocalParsed = JSON.parse(localRaw);
          } catch {}
        }

        const localDeleted: string[] = Array.isArray(currentLocalParsed?.deletedTransactionIds) ? currentLocalParsed.deletedTransactionIds : [];
        const cloudDeleted: string[] = Array.isArray(cloudData?.deletedTransactionIds) ? cloudData.deletedTransactionIds : [];
        // Also carries list tombstones (deleted goals/shifts/cards/budgets/categories), capped separately
        const combinedDeletedIds = capDeletedIds([...deletedTransactionIds, ...localDeleted, ...cloudDeleted]);
        const deletedSet = new Set(combinedDeletedIds);
        const listTombstones = parseListTombstones(combinedDeletedIds);
        setDeletedTransactionIds(combinedDeletedIds);

        const cleanedCloud = cleanMockData(cloudData, combinedDeletedIds);
        const cloudTxs: Transaction[] = (cleanedCloud.transactions || []).filter(t => !deletedSet.has(t.id));
        cloudTransactionsRef.current = cloudTxs;

        if (isInitialLoadRef.current) {
          const cleanedLocal = cleanMockData(currentLocalParsed, combinedDeletedIds);
          const localTxs: Transaction[] = (cleanedLocal.transactions || []).filter(t => !deletedSet.has(t.id));

          const localMap = new Map<string, Transaction>(localTxs.map(t => [t.id, t]));
          const localByEventId = new Map<string, Transaction>();
          localTxs.forEach(t => {
            if (t.eventId) localByEventId.set(t.eventId, t);
          });
          const processedIds = new Set<string>();
          const processedEventIds = new Set<string>();
          const mergedTransactions: Transaction[] = [];
          let localTxIsNewer = false;

          cloudTxs.forEach(cloudTx => {
            if (deletedSet.has(cloudTx.id)) return;
            processedIds.add(cloudTx.id);
            if (cloudTx.eventId) processedEventIds.add(cloudTx.eventId);

            const localTx = localMap.get(cloudTx.id) || (cloudTx.eventId ? localByEventId.get(cloudTx.eventId) : undefined);
            if (!localTx) {
              mergedTransactions.push(cloudTx);
            } else {
              processedIds.add(localTx.id);
              const localTime = localTx.updatedAt ? new Date(localTx.updatedAt).getTime() : 0;
              const cloudTime = cloudTx.updatedAt ? new Date(cloudTx.updatedAt).getTime() : 0;
              if (localTime >= cloudTime) {
                // An edit that never reached the cloud must be pushed, not only kept on this device
                if (localTime > cloudTime) localTxIsNewer = true;
                mergedTransactions.push(localTx);
              } else {
                mergedTransactions.push(cloudTx);
              }
            }
          });

          const localOnlyTxs: Transaction[] = [];
          localTxs.forEach(localTx => {
            if (deletedSet.has(localTx.id)) return;
            const alreadyProcessedByEvent = localTx.eventId && processedEventIds.has(localTx.eventId);
            if (!processedIds.has(localTx.id) && !alreadyProcessedByEvent) {
              mergedTransactions.push(localTx);
              localOnlyTxs.push(localTx);
            }
          });

          // Lists: per-item merge by id + updatedAt + tombstones (was: the LONGER list won, which
          // dropped unsynced edits such as a savings-goal update and resurrected deleted items).
          // Equal item times (legacy data without updatedAt): the newer document copy wins.
          const localDocTime = Date.parse(typeof currentLocalParsed?.updatedAt === 'string' ? currentLocalParsed.updatedAt : '') || 0;
          const cloudDocTime = Date.parse(typeof cloudData?.updatedAt === 'string' ? cloudData.updatedAt : '') || 0;
          const tieWinner: 'local' | 'cloud' = localDocTime >= cloudDocTime ? 'local' : 'cloud';
          const mergeList = (kind: SyncListKind, cloudList: any[], localList: any[]) =>
            mergeListById(cloudList, localList, { kind, tombstones: listTombstones, tieWinner });
          const shiftMerge = mergeList('shift', cleanedCloud.shifts, cleanedLocal.shifts);
          const goalMerge = mergeList('goal', cleanedCloud.goals, cleanedLocal.goals);
          const cardMerge = mergeList('card', cleanedCloud.paymentCards, cleanedLocal.paymentCards);
          const budgetMerge = mergeList('budget', cleanedCloud.sharedBudgets, cleanedLocal.sharedBudgets);
          const categoryMerge = mergeList('category', cleanedCloud.customCategories, cleanedLocal.customCategories);
          const listsNeedPush = [shiftMerge, goalMerge, cardMerge, budgetMerge, categoryMerge].some(r => r.differsFromCloud);
          const mergedShifts = shiftMerge.items;
          const mergedGoals = goalMerge.items;
          const mergedPaymentCards = cardMerge.items;

          // Trips: the newer copy wins (previously the cloud copy always won, silently dropping
          // any trip change that had not reached the cloud yet)
          const tripMerge = mergeTripsOnLoad(
            cleanedCloud.trips,
            typeof cloudData?.updatedAt === 'string' ? cloudData.updatedAt : undefined,
            cleanedLocal.trips,
            typeof currentLocalParsed?.updatedAt === 'string' ? currentLocalParsed.updatedAt : undefined
          );
          const nowIso = new Date().toISOString();
          const migration = migrateLegacyTripExpenses(tripMerge.trips, mergedTransactions as any, combinedDeletedIds, nowIso);
          if (migration.newTransactions.length > 0) {
            mergedTransactions.unshift(...(migration.newTransactions as Transaction[]));
          }

          const mergedPayload = {
            transactions: mergedTransactions,
            shifts: mergedShifts,
            goals: mergedGoals,
            trips: migration.trips,
            sharedBudgets: budgetMerge.items,
            customCategories: deduplicateCategories(categoryMerge.items),
            paymentCards: mergedPaymentCards,
            deletedTransactionIds: combinedDeletedIds,
            // Keep the device's time while it holds changes the cloud lacks, so the server-snapshot
            // merge that follows a cache snapshot still knows the device copy is newer
            updatedAt: (tripMerge.localIsNewer || listsNeedPush)
              ? (currentLocalParsed?.updatedAt || nowIso)
              : (typeof cloudData?.updatedAt === 'string' ? cloudData.updatedAt : nowIso)
          };
          const cloudDeletedSet = new Set(cloudDeleted);
          const needsCloudPush = localOnlyTxs.length > 0 || localTxIsNewer || tripMerge.localIsNewer || migration.changed
            || listsNeedPush || combinedDeletedIds.some(id => !cloudDeletedSet.has(id));

          lastPersistedSigRef.current = dataSignature(mergedPayload);
          setTransactions(mergedTransactions);
          setShifts(mergedShifts);
          setGoals(mergedGoals);
          setTrips(mergedPayload.trips);
          setSharedBudgets(mergedPayload.sharedBudgets);
          setCustomCategories(mergedPayload.customCategories);
          setPaymentCards(mergedPaymentCards);
          setIsCloudSynced(!isFromCache);

          if (typeof window !== 'undefined') {
            safeLocalStorageSet(storageKey, JSON.stringify(mergedPayload));
          }

          if (!isFromCache) {
            if (needsCloudPush) {
              const pushStartedAt = Date.now();
              const pushPayload = { ...mergedPayload, updatedAt: new Date(pushStartedAt).toISOString() };
              setCloudSyncStatus('pending');
              setDoc(financeDocRef, stripUndefined({ ...pushPayload, trips: sanitizeTripsForCloud(pushPayload.trips), userId: activeUid }), { merge: true })
                .then(() => {
                  setCloudSyncStatus('synced');
                  recordCloudConfirmed(pushPayload.transactions);
                  recordFinancesAck(pushStartedAt);
                })
                .catch((err) => {
                  console.warn('Initial merge push failed:', err);
                  setCloudSyncStatus('error');
                });
            } else {
              setCloudSyncStatus('synced');
              // The server copy already holds everything this device had
              recordFinancesAck(Date.now());
            }
            isInitialLoadRef.current = false;
          }
        } else {
          // Live incoming updates while app is open (e.g. server wrote Wallet / Apple Pay expense)
          setTransactions(prevLocal => {
            const localIds = new Set(prevLocal.map(t => t.id));
            const localEventIds = new Set(prevLocal.map(t => t.eventId).filter(Boolean) as string[]);
            const newFromCloud = cloudTxs.filter(ct => {
              if (deletedSet.has(ct.id)) return false;
              if (localIds.has(ct.id)) return false;
              if (ct.eventId && localEventIds.has(ct.eventId)) return false;
              if ((ct.source === 'wallet' || ct.source === 'android') && findMatchingAutoTransaction(prevLocal, ct)) {
                return false;
              }
              return true;
            });
            if (newFromCloud.length === 0) return prevLocal;

            const updated = [...newFromCloud, ...prevLocal];
            transactionsRef.current = updated;
            if (typeof window !== 'undefined') {
              try {
                const raw = localStorage.getItem(storageKey);
                const cur = raw ? JSON.parse(raw) : {};
                safeLocalStorageSet(storageKey, JSON.stringify({
                  ...cur,
                  transactions: updated,
                  updatedAt: new Date().toISOString()
                }));
              } catch {}
            }
            return updated;
          });

          // Lists changed on another device while this one is open: merge per item (newer wins,
          // tombstones respected, ties keep this device's copy). Without this a stale open device
          // later rewrote the whole document with its old goals/shifts/cards and undid the edit.
          if (!isFromCache) {
            const liveMerge = <T,>(kind: SyncListKind, cloudList: T[], setter: React.Dispatch<React.SetStateAction<T[]>>, post?: (items: T[]) => T[]) => {
              setter(prev => {
                const r = mergeListById(cloudList, prev, { kind, tombstones: listTombstones, tieWinner: 'local' });
                const items = post ? post(r.items) : r.items;
                return sameList(items, prev) ? prev : items;
              });
            };
            liveMerge('goal', cleanedCloud.goals, setGoals);
            liveMerge('shift', cleanedCloud.shifts as Shift[], setShifts);
            liveMerge('card', cleanedCloud.paymentCards as PaymentCard[], setPaymentCards);
            liveMerge('budget', cleanedCloud.sharedBudgets as { category: string; limit: number }[], setSharedBudgets);
            liveMerge('category', cleanedCloud.customCategories, setCustomCategories, deduplicateCategories);
          }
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

      safeLocalStorageSet(syncStorageKey, token);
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
      deletedTransactionIds: capDeletedIds(deletedTransactionIds),
      updatedAt: new Date().toISOString()
    };
    const flushStartedAt = Date.now();
    try {
      if (typeof window !== 'undefined') {
        safeLocalStorageSet(storageKey, JSON.stringify(payload));
      }
      const financeDocRef = doc(db, 'users', activeUid, 'data', 'finances');
      await setDoc(financeDocRef, stripUndefined({ ...payload, trips: sanitizeTripsForCloud(payload.trips), userId: activeUid }), { merge: true });
      setIsCloudSynced(true);
      recordCloudConfirmed(payload.transactions);
      recordFinancesAck(flushStartedAt);

    } catch (e) {
      console.warn('Error flushing sync to cloud:', e);
    }
  };

  // Step 3: Fast Auto-Sync to LocalStorage and Firestore whenever data changes
  useEffect(() => {
    // Never persist before this user's local cache was restored (state could still be the empty initial value)
    if (!isClient || !activeUid || !localRestoredRef.current) return;

    // Skip renders that only reflect loaded/merged data (not a user change)
    const sig = dataSignature({
      transactions, shifts, goals, trips, sharedBudgets, customCategories, paymentCards, deletedTransactionIds
    });
    if (sig === lastPersistedSigRef.current) return;
    lastPersistedSigRef.current = sig;
    // A real local change: a save confirmation waits until a write containing it is acknowledged
    const changeAt = Date.now();
    lastChangeAtRef.current = changeAt;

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
      deletedTransactionIds: capDeletedIds(deletedTransactionIds),
      updatedAt: new Date(changeAt).toISOString()
    };

    // 1. Instant local storage write (always, even before the server answered / while offline)
    try {
      safeLocalStorageSet(storageKey, JSON.stringify(payload));
    } catch (e) {
      console.warn('LocalStorage error:', e);
    }

    // 2. Cloud write only after the server copy was merged; until then the change waits on the device
    //    and is pushed by the merge (local copy is newer).
    if (isInitialLoadRef.current || !hasServerSnapshotRef.current) {
      setCloudSyncStatus('pending');
      return;
    }

    // 3. Fast Debounced Firestore sync (350ms instead of 800ms)
    if (activeUid) {
      setCloudSyncStatus('pending');
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = setTimeout(async () => {
        try {
          const financeDocRef = doc(db, 'users', activeUid, 'data', 'finances');
          await setDoc(financeDocRef, stripUndefined({ ...payload, trips: sanitizeTripsForCloud(payload.trips), userId: activeUid }), { merge: true });
          setIsCloudSynced(true);
          setCloudSyncStatus('synced');
          // setDoc resolves only after the Firestore backend acknowledged the write
          recordCloudConfirmed(payload.transactions);
          recordFinancesAck(changeAt);

        } catch (e) {
          console.warn('Firestore sync notice:', e);
          setCloudSyncStatus('error');
        }
      }, 350);
    }
  }, [transactions, shifts, goals, trips, sharedBudgets, customCategories, paymentCards, deletedTransactionIds, activeUid, isClient]);

  // Keep the linked advisor's view in step with what the client sees: runs after local
  // changes, after data merged from the cloud (other devices, auto-captured transactions),
  // on app load and when the app returns to the foreground. Unchanged months are skipped.
  const advisorSyncDataRef = useRef({ transactions, sharedBudgets });
  advisorSyncDataRef.current = { transactions, sharedBudgets };
  useEffect(() => {
    if (!isClient || !activeUid) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = (delay: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!localRestoredRef.current || !hasServerSnapshotRef.current) {
          schedule(3000);
          return;
        }
        const { transactions: txs, sharedBudgets: budgets } = advisorSyncDataRef.current;
        syncClientSnapshotToAdvisor(
          activeUid,
          user?.displayName || user?.username || 'לקוח Cal2Save',
          user?.email || '',
          (user as any)?.phone || '',
          txs,
          budgets
        ).catch(() => {});
      }, delay);
    };
    schedule(1500);
    const onVisible = () => { if (document.visibilityState === 'visible') schedule(500); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [transactions, sharedBudgets, activeUid, isClient]);

  // Transaction Actions
  const addTransaction = (tx: Omit<Transaction, 'id'>): { success: boolean; id: string; isDuplicate?: boolean } => {
    const capturedAt = tx.capturedAt || new Date().toISOString();
    const effectiveDate = tx.occurredAt || tx.date;
    const timeMinuteSlice = effectiveDate ? effectiveDate.substring(0, 16) : capturedAt.substring(0, 16);
    
    const isAutoSource = tx.source === 'wallet' || tx.source === 'android' || tx.source === 'sms' || tx.source === 'card_app';
    const deterministicEventId = tx.eventId || 
      (isAutoSource 
        ? `evt_${Math.round(tx.amount * 100)}_${(tx.merchant || tx.category || 'unknown').trim().toLowerCase().replace(/\s+/g, '_')}_${timeMinuteSlice}_${(tx.cardLast4 || tx.cardLabel || 'card').trim().toLowerCase()}`
        : `manual_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);

    if (isAutoSource) {
      const currentSnapshot = transactionsRef.current;
      const isDup = findMatchingAutoTransaction(currentSnapshot, {
        ...tx,
        eventId: deterministicEventId
      });

      if (isDup) {
        // Enrich existing transaction if companion notification brought missing card/merchant details
        const needsEnrich =
          (!isDup.cardLast4 && tx.cardLast4) ||
          (!isDup.cardId && tx.cardId) ||
          (!isDup.cardLabel && tx.cardLabel) ||
          ((!isDup.merchant || isDup.merchant === 'עסקה כללית') && tx.merchant && tx.merchant !== 'עסקה כללית');

        if (needsEnrich) {
          const enrichedTx: Transaction = {
            ...isDup,
            cardLast4: isDup.cardLast4 || tx.cardLast4,
            cardLabel: isDup.cardLabel || tx.cardLabel,
            cardId: isDup.cardId || tx.cardId,
            paymentMethod: (!isDup.cardId && tx.cardId && tx.paymentMethod) ? tx.paymentMethod : isDup.paymentMethod,
            merchant: (!isDup.merchant || isDup.merchant === 'עסקה כללית') ? (tx.merchant || isDup.merchant) : isDup.merchant,
            note: (!isDup.merchant || isDup.merchant === 'עסקה כללית') ? (tx.merchant || isDup.note) : isDup.note,
            updatedAt: new Date().toISOString()
          };
          const nextList = currentSnapshot.map(t => (t.id === isDup.id ? enrichedTx : t));
          transactionsRef.current = nextList;
          setTransactions(nextList);
        }

        return { success: false, id: isDup.id, isDuplicate: true };
      }
    }

    const newTx: Transaction = { 
      ...tx, 
      id: `tx-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      eventId: deterministicEventId,
      capturedAt
    };

    const nextTransactions = [newTx, ...transactionsRef.current];
    transactionsRef.current = nextTransactions;

    setTransactions(prev => {
      const updated = prev.some(t => t.id === newTx.id || (newTx.eventId && t.eventId === newTx.eventId))
        ? prev
        : [newTx, ...prev];
      if (activeUid && typeof window !== 'undefined') {
        try {
          const storageKey = `c2s_user_${activeUid}_data`;
          const cached = localStorage.getItem(storageKey);
          const current = cached ? JSON.parse(cached) : {};
          safeLocalStorageSet(storageKey, JSON.stringify({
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
          safeLocalStorageSet(storageKey, JSON.stringify({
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

    // Several deletes in one handler (e.g. budget page duplicate cleanup) must all apply:
    // read the latest values from refs and use functional state updates (a captured
    // `transactions` array made every delete but the last one get lost).
    const baseTransactions = transactionsRef.current;
    const baseShifts = shiftsRef.current;

    // 1. Mark as deleted in tombstone list immediately
    const linkedShiftTombs = baseShifts
      .filter(s => s.transactionId === id)
      .map(s => listTombstone('shift', s.id, new Date().toISOString()));
    const updatedDeletedIds = capDeletedIds([...deletedIdsRef.current, id, ...linkedShiftTombs]);
    deletedIdsRef.current = updatedDeletedIds;
    setDeletedTransactionIds(prev => capDeletedIds([...prev, id, ...linkedShiftTombs]));

    // 2. Google sheets sync if enabled
    const existing = baseTransactions.find(t => t.id === id);
    if (existing && typeof window !== 'undefined' && getGSheetSettings().autoSync) {
      syncSingleTransaction(existing, 'delete', shifts).catch(err => {
        console.warn('Google Sheets auto-sync delete failed:', err);
      });
    }

    // 3. Remove transaction from state
    const updatedTransactions = baseTransactions.filter(t => t.id !== id);
    transactionsRef.current = updatedTransactions;
    setTransactions(prev => prev.filter(t => t.id !== id));

    // 4. Also check if an hourly shift was linked to this transaction
    let updatedShifts = baseShifts;
    const linkedShift = baseShifts.find(s => s.transactionId === id);
    if (linkedShift) {
      updatedShifts = baseShifts.filter(s => s.transactionId !== id);
      shiftsRef.current = updatedShifts;
      setShifts(prev => prev.filter(s => s.transactionId !== id));
    }

    // 5. Update local storage IMMEDIATELY
    if (activeUid && typeof window !== 'undefined') {
      try {
        const storageKey = `c2s_user_${activeUid}_data`;
        const cached = localStorage.getItem(storageKey);
        const current = cached ? JSON.parse(cached) : {};
        safeLocalStorageSet(storageKey, JSON.stringify({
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
          safeLocalStorageSet(storageKey, JSON.stringify({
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
                safeLocalStorageSet(storageKey, JSON.stringify({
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

  // Deleted list items are remembered (inside deletedTransactionIds, see lib/mergeLists) so a stale
  // copy on another device or in the cloud can never bring them back.
  const tombstoneListItems = (kind: SyncListKind, keys: (string | number)[]) => {
    if (keys.length === 0) return;
    const nowIso = new Date().toISOString();
    setDeletedTransactionIds(prev => capDeletedIds([...prev, ...keys.map(k => listTombstone(kind, k, nowIso))]));
  };

  const addPaymentCard = (card: Omit<PaymentCard, 'id'>) => {
    const newCard: PaymentCard = { ...card, id: `card-${Date.now()}`, updatedAt: new Date().toISOString() };
    setPaymentCards(prev => [...prev, newCard]);
  };

  const updatePaymentCard = (id: string, card: Partial<PaymentCard>) => {
    const nowIso = new Date().toISOString();
    setPaymentCards(prev => prev.map(c => c.id === id ? { ...c, ...card, updatedAt: nowIso } : c));
  };

  const deletePaymentCard = (id: string) => {
    tombstoneListItems('card', [id]);
    setPaymentCards(prev => prev.filter(c => c.id !== id));
  };

  // Budget limits are set directly by pages: stamp updatedAt on changed items and tombstone removed ones
  const sharedBudgetsRef = useRef(sharedBudgets);
  sharedBudgetsRef.current = sharedBudgets;
  const setSharedBudgetsTracked: React.Dispatch<React.SetStateAction<{ category: string; limit: number }[]>> = (action) => {
    const prev = sharedBudgetsRef.current;
    const next = typeof action === 'function' ? action(prev) : action;
    const r = stampListChanges('budget', prev, Array.isArray(next) ? next : [], new Date().toISOString());
    sharedBudgetsRef.current = r.items;
    if (r.removedKeys.length > 0) tombstoneListItems('budget', r.removedKeys);
    setSharedBudgets(r.items);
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
      safeLocalStorageSet(syncStorageKey, newToken);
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
      transactionId: txId,
      updatedAt: new Date().toISOString()
    };

    setShifts(prev => {
      const updated = [...prev, newShift];
      if (activeUid && typeof window !== 'undefined') {
        try {
          const storageKey = `c2s_user_${activeUid}_data`;
          const cached = localStorage.getItem(storageKey);
          const current = cached ? JSON.parse(cached) : {};
          safeLocalStorageSet(storageKey, JSON.stringify({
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
    tombstoneListItems('shift', [id]);

    setShifts(prev => {
      const updated = prev.filter(s => s.id !== id);
      if (activeUid && typeof window !== 'undefined') {
        try {
          const storageKey = `c2s_user_${activeUid}_data`;
          const cached = localStorage.getItem(storageKey);
          const current = cached ? JSON.parse(cached) : {};
          safeLocalStorageSet(storageKey, JSON.stringify({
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

  // Goals: every change stamps updatedAt (per-item sync merge) and ids are compared as strings
  // (a goal id may come back from JSON/imports as a string).
  const sameId = (a: any, b: any) => String(a) === String(b);

  const addGoal = (goal: any) => {
    const initialAmount = goal.currentAmount || 0;
    const nowIso = new Date().toISOString();
    const newGoal = { 
      ...goal, 
      id: Date.now(),
      deposits: (goal.deposits && goal.deposits.length > 0)
        ? goal.deposits
        : (initialAmount > 0 ? [
            { id: `dep-${Date.now()}`, amount: initialAmount, date: nowIso, note: 'סכום התחלתי' }
          ] : []),
      updatedAt: nowIso
    };
    setGoals(prev => [...prev, newGoal]);
  };

  // Merges the changed fields into the CURRENT goal (not a copy captured when a form opened),
  // so a deposit or another change made meanwhile is never overwritten.
  const updateGoal = (updatedGoal: any) => {
    if (!updatedGoal || updatedGoal.id === undefined) return;
    const nowIso = new Date().toISOString();
    setGoals(prev => prev.map(g => sameId(g.id, updatedGoal.id) ? { ...g, ...updatedGoal, id: g.id, updatedAt: nowIso } : g));
  };

  const deleteGoal = (id: number) => {
    tombstoneListItems('goal', [id]);
    setGoals(prev => prev.filter(g => !sameId(g.id, id)));
  };

  const addGoalDeposit = (goalId: number, deposit: { amount: number; date?: string; note?: string }) => {
    const nowIso = new Date().toISOString();
    setGoals(prev => prev.map(g => {
      if (sameId(g.id, goalId)) {
        const newDep = {
          id: `dep-${Date.now()}`,
          amount: deposit.amount,
          date: deposit.date || nowIso,
          note: deposit.note || 'הפקדה ליעד'
        };
        const curDeposits = Array.isArray(g.deposits) ? g.deposits : [];
        const newTotal = (g.currentAmount || 0) + deposit.amount;
        return {
          ...g,
          currentAmount: newTotal,
          deposits: [newDep, ...curDeposits],
          updatedAt: nowIso
        };
      }
      return g;
    }));
  };

  const deleteGoalDeposit = (goalId: number, depositId: string) => {
    const nowIso = new Date().toISOString();
    setGoals(prev => prev.map(g => {
      if (sameId(g.id, goalId)) {
        const curDeposits = Array.isArray(g.deposits) ? g.deposits : [];
        const target = curDeposits.find((d: any) => d.id === depositId);
        const sub = target ? target.amount : 0;
        return {
          ...g,
          currentAmount: Math.max(0, (g.currentAmount || 0) - sub),
          deposits: curDeposits.filter((d: any) => d.id !== depositId),
          updatedAt: nowIso
        };
      }
      return g;
    }));
  };

  // ---------------------------------------------------------------------------
  // Travel budget. A trip holds metadata + documents only; its expenses are regular
  // transactions tagged with tripId (single source of truth, part of general expenses).
  // ---------------------------------------------------------------------------
  const stripTripDerivedFields = (data: any) => {
    if (!data || typeof data !== 'object') return data;
    const { expenses: _derived, ...rest } = data;
    return rest;
  };

  const addTrip = (trip: any) => {
    const newTrip = { ...stripTripDerivedFields(trip), id: Date.now(), documents: Array.isArray(trip?.documents) ? trip.documents : [] };
    setTrips(prev => [...prev, newTrip]);
  };

  const updateTrip = (tripId: number, updatedData: any) => {
    const clean = stripTripDerivedFields(updatedData);
    setTrips(prev => prev.map(t => t.id === tripId ? { ...t, ...clean } : t));
  };

  const deleteTrip = (tripId: number) => {
    // Remove the trip and its expenses (tombstoned so they do not come back from the cloud)
    const tripTxIds = transactionsRef.current.filter(t => t.tripId === tripId).map(t => t.id);
    if (tripTxIds.length > 0) {
      setDeletedTransactionIds(prev => capDeletedIds([...prev, ...tripTxIds]));
      const idSet = new Set(tripTxIds);
      setTransactions(prev => {
        const next = prev.filter(t => !idSet.has(t.id));
        transactionsRef.current = next;
        return next;
      });
    }
    setTrips(prev => prev.filter(t => t.id !== tripId));
  };

  const addTripExpense = (
    tripId: number,
    expense: TripExpenseInput,
    options?: { draftId?: string }
  ): { success: boolean; id: string; isDuplicate?: boolean } => {
    if (!tripId || !(Number(expense?.amount) > 0)) return { success: false, id: '' };
    // A retry of the same form (same draftId) must never create a second expense
    const eventId = options?.draftId ? `tripexp_${options.draftId}` : undefined;
    if (eventId) {
      const existing = transactionsRef.current.find(t => t.eventId === eventId);
      if (existing) return { success: true, id: existing.id, isDuplicate: true };
    }
    const fields = buildTripExpenseFields(tripId, expense, new Date().toISOString());
    return addTransaction({ ...(fields as Omit<Transaction, 'id'>), eventId });
  };

  const updateTripExpense = (tripId: number, expenseId: string, updatedExpense: TripExpenseInput) => {
    const existing = transactionsRef.current.find(t => t.id === expenseId);
    if (!existing) return;
    const keepDocumentId = 'documentId' in (updatedExpense || {})
      ? updatedExpense.documentId
      : existing.tripMeta?.documentId;
    const fields = buildTripExpenseFields(tripId, {
      paymentMethod: existing.paymentMethod,
      ...updatedExpense,
      documentId: keepDocumentId
    }, new Date().toISOString());
    updateTransaction(expenseId, {
      ...(fields as Partial<Transaction>),
      // explicit so cleared fields are really cleared
      note: fields.note,
      merchant: fields.merchant,
      tripMeta: fields.tripMeta ? { ...fields.tripMeta, legacyExpenseId: existing.tripMeta?.legacyExpenseId } : undefined
    });
  };

  const deleteTripExpense = (_tripId: number, expenseId: string) => {
    deleteTransaction(expenseId);
  };

  const getTripExpenses = (tripId: number): TripExpenseView[] => deriveTripExpenses(transactions as any, tripId);

  // Trips as seen by the UI: each trip carries its derived (not stored) expenses list
  const tripsView = useMemo(
    () => trips.map(t => (t ? { ...t, expenses: deriveTripExpenses(transactions as any, t.id) } : t)),
    [trips, transactions]
  );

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
        transactionType: cat.transactionType === 'income' ? 'income' : 'expense',
        updatedAt: new Date().toISOString()
      } as any];
    });
  };

  const deleteCustomCategory = (name: string) => {
    if (!name) return;
    const target = name.trim().toLowerCase();
    tombstoneListItems('category', [target]);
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
      trips: tripsView,
      addTrip,
      updateTrip,
      deleteTrip,
      addTripExpense,
      updateTripExpense,
      deleteTripExpense,
      getTripExpenses,
      cloudSyncStatus,
      waitForCloudConfirmation,
      waitForFinancesSaved,
      addTripDocument,
      updateTripDocument,
      deleteTripDocument,
      sharedBudgets,
      setSharedBudgets: setSharedBudgetsTracked,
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
