/**
 * Advisor Clients Management Service for Cal2Save Pro
 */

import { doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs, onSnapshot, writeBatch, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { normalizeAdvisorCode, generateAdvisorCode, isUsableAdvisorCode } from '@/lib/advisorCode';
import { 
  findAdvisorByCode, 
  getAllAdvisorProfiles, 
  AdvisorProfile,
  PRESET_ADVISOR_PROFILES 
} from './advisorExcelService';

export interface AdvisorClientSummary {
  id: string;
  clientUid?: string;
  advisorUid?: string;
  name: string;
  email: string;
  phone?: string;
  status: 'balanced' | 'over_budget' | 'pending_sync' | 'no_budget';
  activeMonth: string;            // e.g. "2026-11"
  totalIncome: number;
  totalExpenses: number;
  netSavings: number;
  savingsRate?: number | null;    // null when totalIncome <= 0 (displays '-')
  budgetLimit?: number;
  budgetStatus: 'within_budget' | 'over_budget' | 'no_budget';
  overBudgetAmount?: number;
  fixedExpensesRatio?: number;
  lastSyncAt: string;             // ISO-8601 or relative
  transactionsCount: number;
  recentTransactions?: {
    date: string;
    description: string;
    amount: number;
    category: string;
    type: 'income' | 'expense';
  }[];
  categoryBreakdown?: {
    category: string;
    amount: number;
    pct: number;
  }[];
  budgets?: AdvisorBudgetLine[];   // the client's budget categories with this month's spend
  advisorNotes?: string;
  advisorNotesUpdatedAt?: string;
  clientSeenAdvisorAt?: string;
  active?: boolean;
  shareHistory?: 'current_year' | 'full_history';
}

export const C2S_ADVISOR_CLIENTS_CACHE_KEY = 'c2s_advisor_clients_cache';
export const C2S_CLIENT_ADVISOR_LINK_KEY = 'c2s_client_advisor_link';

/**
 * Calculates distinct balance and budget status metrics
 * - Balance: Compares income to expenses (netSavings = income - expenses)
 * - Budget Status: Compares expenses to defined budget limit
 */
export function resolveClientFinancialMetrics(
  income: number, 
  expenses: number, 
  budgetLimit?: number
): {
  netSavings: number;
  savingsRate: number | null;
  budgetStatus: 'within_budget' | 'over_budget' | 'no_budget';
  overBudgetAmount: number;
  displayStatus: 'balanced' | 'over_budget' | 'no_budget';
} {
  const netSavings = income - expenses;
  const savingsRate = income > 0 ? (netSavings / income) * 100 : null;

  let budgetStatus: 'within_budget' | 'over_budget' | 'no_budget' = 'no_budget';
  let overBudgetAmount = 0;

  if (budgetLimit && budgetLimit > 0) {
    if (expenses > budgetLimit) {
      budgetStatus = 'over_budget';
      overBudgetAmount = expenses - budgetLimit;
    } else {
      budgetStatus = 'within_budget';
    }
  }

  // Display status for tagging
  const displayStatus: 'balanced' | 'over_budget' | 'no_budget' = 
    budgetStatus === 'over_budget' ? 'over_budget' :
    budgetStatus === 'within_budget' ? 'balanced' :
    'no_budget';

  return {
    netSavings,
    savingsRate,
    budgetStatus,
    overBudgetAmount,
    displayStatus
  };
}

/**
 * High-fidelity initial sample clients shown to advisors upon first opening
 */
export const INITIAL_SAMPLE_CLIENTS: AdvisorClientSummary[] = [
  {
    id: 'client-israeli',
    name: 'משפחת ישראלי (יוסי ומיכל)',
    email: 'israeli.family@gmail.com',
    phone: '054-1234567',
    status: 'over_budget',
    activeMonth: '2026-11',
    totalIncome: 24500,
    totalExpenses: 26350,
    netSavings: -1850,
    savingsRate: -7.55,
    budgetLimit: 24000,
    budgetStatus: 'over_budget',
    overBudgetAmount: 2350,
    fixedExpensesRatio: 0.62,
    lastSyncAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    transactionsCount: 42,
    advisorNotes: 'חריגה בסעיף מסעדות ובילויים (₪3,400 במקום ₪1,800). להמליץ על הגבלה שבועית.',
    categoryBreakdown: [
      { category: 'משכנתא / שכירות', amount: 8200, pct: 31 },
      { category: 'סופר או מכולת', amount: 5600, pct: 21 },
      { category: 'מסעדות ובילויים', amount: 3400, pct: 13 },
      { category: 'דלק / תחבורה', amount: 2100, pct: 8 },
      { category: 'חינוך וחוגים', amount: 2800, pct: 11 },
      { category: 'חשבונות שוטפים', amount: 2450, pct: 9 },
      { category: 'שונות', amount: 1800, pct: 7 }
    ],
    recentTransactions: [
      { date: '2026-11-08', description: 'שופרסל דיל', amount: 840, category: 'סופר או מכולת', type: 'expense' },
      { date: '2026-11-07', description: 'דלק פז', amount: 350, category: 'דלק / תחבורה', type: 'expense' },
      { date: '2026-11-06', description: 'קפה לנדוור', amount: 210, category: 'מסעדות ובילויים', type: 'expense' },
      { date: '2026-11-01', description: 'משכורת חודשית', amount: 14500, category: 'משכורת', type: 'income' },
      { date: '2026-11-01', description: 'משכורת חודשית', amount: 10000, category: 'משכורת', type: 'income' }
    ]
  },
  {
    id: 'client-cohen',
    name: 'משפחת כהן (דן ורונית)',
    email: 'cohen.family@gmail.com',
    phone: '052-9876543',
    status: 'balanced',
    activeMonth: '2026-11',
    totalIncome: 28000,
    totalExpenses: 22400,
    netSavings: 5600,
    savingsRate: 20.0,
    budgetLimit: 23500,
    budgetStatus: 'within_budget',
    overBudgetAmount: 0,
    fixedExpensesRatio: 0.55,
    lastSyncAt: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
    transactionsCount: 38,
    advisorNotes: 'מגמת שיפור יפה מאוד! עמדו ביעד החיסכון החודשי של ₪5,000.',
    categoryBreakdown: [
      { category: 'משכנתא / שכירות', amount: 7500, pct: 33 },
      { category: 'סופר או מכולת', amount: 4800, pct: 21 },
      { category: 'רכב ודלק', amount: 2200, pct: 10 },
      { category: 'חינוך', amount: 3500, pct: 16 },
      { category: 'בילויים', amount: 1900, pct: 9 },
      { category: 'חשמל ומים', amount: 1500, pct: 7 },
      { category: 'שונות', amount: 1000, pct: 4 }
    ],
    recentTransactions: [
      { date: '2026-11-07', description: 'רמי לוי', amount: 650, category: 'סופר או מכולת', type: 'expense' },
      { date: '2026-11-05', description: 'הפקדה לחיסכון', amount: 3000, category: 'חיסכון', type: 'expense' },
      { date: '2026-11-01', description: 'שכר עבודה', amount: 18000, category: 'משכורת', type: 'income' },
      { date: '2026-11-01', description: 'שכר עבודה', amount: 10000, category: 'משכורת', type: 'income' }
    ]
  },
  {
    id: 'client-levy',
    name: 'אביב לוי (רווק / עצמאי)',
    email: 'aviv.levy@techmail.com',
    phone: '050-5551234',
    status: 'balanced',
    activeMonth: '2026-11',
    totalIncome: 16500,
    totalExpenses: 12800,
    netSavings: 3700,
    savingsRate: 22.4,
    budgetLimit: 13500,
    budgetStatus: 'within_budget',
    overBudgetAmount: 0,
    fixedExpensesRatio: 0.48,
    lastSyncAt: new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString(),
    transactionsCount: 29,
    advisorNotes: 'עסקאות עצמאי מסודרות. לבדוק מועד הפרשה לפנסיה וקרן השתלמות.',
    categoryBreakdown: [
      { category: 'שכירות דירה', amount: 4800, pct: 37 },
      { category: 'אוכל ומסעדות', amount: 3100, pct: 24 },
      { category: 'תחבורה', amount: 1400, pct: 11 },
      { category: 'חשבונות ומנויים', amount: 1100, pct: 9 },
      { category: 'קניות ופנאי', amount: 1600, pct: 13 },
      { category: 'שונות', amount: 800, pct: 6 }
    ],
    recentTransactions: [
      { date: '2026-11-08', description: 'וולט - משלוח', amount: 120, category: 'מסעדות ובילויים', type: 'expense' },
      { date: '2026-11-03', description: 'תשלום מלקוח עסקי', amount: 8500, category: 'עסק עצמאי', type: 'income' },
      { date: '2026-11-01', description: 'שכר דירה', amount: 4800, category: 'משכנתא / שכירות', type: 'expense' }
    ]
  },
  {
    id: 'client-mizrahi',
    name: 'משפחת מזרחי (שמעון ותהילה)',
    email: 'mizrahi.family@walla.com',
    phone: '053-4447788',
    status: 'pending_sync',
    activeMonth: '2026-11',
    totalIncome: 19000,
    totalExpenses: 11200,
    netSavings: 7800,
    savingsRate: 41.05,
    budgetLimit: 18500,
    budgetStatus: 'within_budget',
    lastSyncAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 6).toISOString(),
    transactionsCount: 14,
    advisorNotes: 'לא עדכנו תנועות כבר 6 ימים. לשלוח תזכורת בוואטסאפ לסנכרון שבועי.'
  }
];

export { normalizeAdvisorCode, generateAdvisorCode, isUsableAdvisorCode };

function describeFirestoreError(err: any): string {
  const code = err?.code || '';
  if (code === 'permission-denied') {
    return 'השרת סירב לשמור את השיוך (הרשאות). ודא שאתה מחובר לחשבון ושהקוד שייך ליועץ רשום.';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'אין חיבור לשרת כרגע. בדוק את החיבור לאינטרנט ונסה שוב.';
  }
  if (code === 'unauthenticated') {
    return 'יש להתחבר לחשבון כדי להצטרף ליועץ.';
  }
  return 'השיוך ליועץ לא נשמר בשרת. נסה שוב בעוד רגע.';
}

function describeUnlinkError(err: any): string {
  const code = err?.code || '';
  if (code === 'permission-denied') return 'השרת סירב להסיר את השיוך (הרשאות). רענן את הדף ונסה שוב.';
  if (code === 'unavailable' || code === 'deadline-exceeded' || /timeout/i.test(String(err?.message || ''))) {
    return 'אין חיבור לשרת כרגע. בדוק את החיבור לאינטרנט ונסה שוב.';
  }
  return 'הסרת השיוך לא נשמרה בשרת. נסה שוב בעוד רגע.';
}

const mapAdvisorSnap = (id: string, code: string, data: Record<string, any>): AdvisorProfile => ({
  id,
  advisorCode: code,
  advisorUid: data.advisorUid,
  name: data.name || code,
  firmName: data.firmName || data.name,
  email: data.email,
  phone: data.phone,
  description: data.description || 'יועץ פיננסי מורשה ב-Cal2Save',
  templateType: data.templateType || 'master_openxml',
  templateFileName: data.templateFileName,
  templateBase64: data.templateBase64,
  dataSheetName: data.dataSheetName,
  summarySheetName: data.summarySheetName,
  categoryMapping: data.categoryMapping
});

/**
 * Searches for an advisor by code in Firestore / custom / preset profiles
 */
export async function lookupAdvisorByCode(code: string): Promise<AdvisorProfile | null> {
  const cleanCode = normalizeAdvisorCode(code);
  if (!cleanCode || !isUsableAdvisorCode(cleanCode)) return null;

  const PRESETS = new Set(['DEFAULT', 'PAAMONIM', 'MESILA', 'COACH']);
  const candidateCodes = [cleanCode];
  if (!cleanCode.startsWith('ADV-') && !PRESETS.has(cleanCode)) {
    candidateCodes.push(`ADV-${cleanCode}`);
  }

  // 1. Try Firestore /advisors/{advisorCode} for each candidate
  for (const candidate of candidateCodes) {
    try {
      const snap = await getDoc(doc(db, 'advisors', candidate));
      if (snap.exists()) {
        return mapAdvisorSnap(snap.id, candidate, snap.data());
      }
    } catch (err: any) {
      if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') {
        throw new Error('יש להתחבר לחשבון כדי לבדוק קוד יועץ.');
      }
      if (err?.code === 'unavailable') {
        throw new Error('אין חיבור לשרת כרגע. בדוק את החיבור לאינטרנט ונסה שוב.');
      }
      console.warn('Firestore advisor lookup notice:', err);
    }
  }

  // 2. Built-in preset templates only. A locally saved profile has no advisorUid,
  //    so a link to it can never be stored in Firestore (and the advisor would never see the client).
  if (PRESETS.has(cleanCode)) {
    return findAdvisorByCode(cleanCode);
  }
  return null;
}

/**
 * Verifies if entered advisor name matches registered advisor profile or firm
 */
export function isAdvisorNameMatch(inputName: string, advisor: AdvisorProfile): boolean {
  if (!inputName || !advisor) return false;
  const cleanInput = inputName.trim().toLowerCase().replace(/[-_,.]/g, ' ');
  const cleanAdvisor = (advisor.name || '').trim().toLowerCase().replace(/[-_,.]/g, ' ');
  const cleanFirm = (advisor.firmName || '').trim().toLowerCase().replace(/[-_,.]/g, ' ');

  if (cleanAdvisor.includes(cleanInput) || cleanInput.includes(cleanAdvisor)) return true;
  if (cleanFirm && (cleanFirm.includes(cleanInput) || cleanInput.includes(cleanFirm))) return true;

  const inputWords = cleanInput.split(/\s+/).filter(w => w.length > 1);
  const advisorWords = (cleanAdvisor + ' ' + cleanFirm).split(/\s+/);
  const matches = inputWords.filter(w => advisorWords.some(aw => aw.includes(w) || w.includes(aw)));
  return matches.length > 0;
}

/**
 * Links a client to an advisor with validation of code and name matching
 */
export async function linkClientToAdvisor(
  clientUid: string,
  clientData: {
    name: string;
    email: string;
    phone?: string;
    activeMonth?: string;
    totalIncome?: number;
    totalExpenses?: number;
    netSavings?: number;
    budgetLimit?: number;
    transactionsCount?: number;
    recentTransactions?: any[];
    categoryBreakdown?: any[];
  },
  advisorCode: string,
  advisorNameInput: string,
  shareHistory: 'current_year' | 'full_history' = 'current_year',
  preVerifiedAdvisor?: AdvisorProfile
): Promise<{ success: boolean; advisor?: AdvisorProfile; error?: string; alreadyLinked?: boolean }> {
  const cleanCode = normalizeAdvisorCode(advisorCode);
  if (!cleanCode && !preVerifiedAdvisor) {
    return { success: false, error: 'נא להזין קוד יועץ אישי.' };
  }

  let advisor = preVerifiedAdvisor || null;
  if (!advisor) {
    advisor = await lookupAdvisorByCode(cleanCode);
    if (!advisor) {
      return { 
        success: false, 
        error: `קוד היועץ "${cleanCode}" אינו קיים במערכת. אנא ודא את הקוד מול היועץ שלך.` 
      };
    }

    // The code identifies the advisor; the name is an optional extra check
    if (advisorNameInput.trim() && !isAdvisorNameMatch(advisorNameInput, advisor)) {
      return {
        success: false,
        error: `שם היועץ שהזנת ("${advisorNameInput}") אינו תואם לקוד "${cleanCode}". בדוק את האיות או פנה ליועץ.`
      };
    }
  }

  const advisorTargetUid = advisor.advisorUid || advisor.id;
  if (!advisorTargetUid) {
    return { success: false, error: 'קוד היועץ אינו משויך לחשבון יועץ פעיל. בקש מהיועץ להיכנס ללוח היועץ ולשלוח קוד מעודכן.' };
  }
  if (advisorTargetUid === clientUid) {
    return { success: false, error: 'זה קוד היועץ שלך. לא ניתן לשייך את החשבון לעצמו.' };
  }
  const linkId = `${advisorTargetUid}_${clientUid}`;

  const metrics = resolveClientFinancialMetrics(
    clientData.totalIncome || 0,
    clientData.totalExpenses || 0,
    clientData.budgetLimit
  );

  const linkPayload = {
    advisorUid: advisorTargetUid,
    clientUid: clientUid,
    advisorCode: advisor.advisorCode,
    advisorName: (advisor.name || '').slice(0, 150),
    advisorFirm: (advisor.firmName || advisor.name || '').slice(0, 150),
    advisorEmail: advisor.email || '',
    advisorPhone: (advisor.phone || '').slice(0, 50),
    clientName: (clientData.name || 'לקוח מחובר').slice(0, 150),
    clientEmail: clientData.email || '',
    clientPhone: (clientData.phone || '').slice(0, 50),
    active: true,
    linkedAt: new Date().toISOString(),
    shareHistory,
    activeMonth: clientData.activeMonth || '2026-11',
    totalIncome: clientData.totalIncome || 0,
    totalExpenses: clientData.totalExpenses || 0,
    netSavings: metrics.netSavings,
    savingsRate: metrics.savingsRate,
    budgetLimit: clientData.budgetLimit || 0,
    budgetStatus: metrics.budgetStatus,
    overBudgetAmount: metrics.overBudgetAmount,
    status: metrics.displayStatus,
    transactionsCount: clientData.transactionsCount || 0,
    recentTransactions: clientData.recentTransactions || [],
    categoryBreakdown: clientData.categoryBreakdown || [],
    advisorNotes: '',
    lastSyncAt: new Date().toISOString()
  };

  // 1. The advisor_links doc is what the advisor reads. If it fails, the link failed:
  //    report it instead of showing a false "linked" state (the old code swallowed this error).
  // Linking again while the link is still active must not try to reset the advisor's notes:
  // the rules let the client clear advisorNotes only when re-activating an inactive link.
  const writePayload: Record<string, any> = { ...linkPayload };
  try {
    const existing = await getDoc(doc(db, 'advisor_links', linkId));
    if (existing.exists() && existing.data()?.active === true) delete writePayload.advisorNotes;
  } catch {}

  try {
    await setDoc(doc(db, 'advisor_links', linkId), writePayload, { merge: true });
  } catch (err) {
    console.error('Firestore advisor link write failed:', err);
    return { success: false, error: describeFirestoreError(err) };
  }

  // 2. Summary on the client's own profile (nice to have; never blocks the link)
  try {
    await setDoc(doc(db, 'users', clientUid), {
      advisorLink: {
        advisorUid: advisorTargetUid,
        advisorCode: advisor.advisorCode,
        advisorName: (advisor.name || '').slice(0, 150),
        advisorFirm: (advisor.firmName || advisor.name || '').slice(0, 150),
        advisorEmail: advisor.email || '',
        advisorPhone: advisor.phone || '',
        linkedAt: new Date().toISOString(),
        active: true,
        shareHistory
      }
    }, { merge: true });
  } catch (err) {
    console.warn('Client profile advisorLink summary notice:', err);
  }

  if (typeof window !== 'undefined') {
    localStorage.setItem(C2S_CLIENT_ADVISOR_LINK_KEY, JSON.stringify(linkPayload));
  }

  return { success: true, advisor };
}

/**
 * Unlinks a client from their advisor (client side).
 * Every active link of the client is set to active=false, so the advisor loses access at once.
 * Only the link is changed: the client's own financial data is never touched.
 * Throws when the link could not be updated (the old code swallowed the error and reported success
 * while the link stayed active, so the advisor kept seeing the client).
 */
export async function unlinkClientFromAdvisor(
  clientUid: string,
  advisorUid?: string
): Promise<{ success: boolean }> {
  const unlinkedAt = new Date().toISOString();

  // 1. The advisor_links docs are what grant the advisor access: they must succeed.
  const linkIds = new Set<string>();
  if (advisorUid) linkIds.add(`${advisorUid}_${clientUid}`);
  try {
    const snap = await getDocs(query(
      collection(db, 'advisor_links'),
      where('clientUid', '==', clientUid),
      where('active', '==', true)
    ));
    snap.forEach(d => linkIds.add(d.id));
  } catch (err) {
    console.warn('Unlink: active links query notice:', err);
  }
  if (linkIds.size === 0) {
    throw new Error('לא נמצא שיוך פעיל להסרה. רענן את הדף ונסה שוב.');
  }
  for (const linkId of Array.from(linkIds)) {
    try {
      await withWriteTimeout(updateDoc(doc(db, 'advisor_links', linkId), { active: false, unlinkedAt }));
    } catch (err: any) {
      // A doc that does not exist (e.g. a stale cached advisorUid) is not an error
      if (err?.code === 'not-found') continue;
      console.error('Unlink advisor_links write failed:', err);
      throw new Error(describeUnlinkError(err));
    }
  }

  // 2. Local cache and the summary on the client's own profile (nice to have)
  if (typeof window !== 'undefined') {
    localStorage.removeItem(C2S_CLIENT_ADVISOR_LINK_KEY);
  }
  try {
    await setDoc(doc(db, 'users', clientUid), {
      advisorLink: { active: false, unlinkedAt }
    }, { merge: true });
  } catch (err) {
    console.warn('Unlink: profile advisorLink summary notice:', err);
  }

  return { success: true };
}

/**
 * Removes a client from the advisor's space (advisor side).
 * This only ends the link (active=false): the client's account and financial data are not deleted,
 * and the client can link again later with the advisor code.
 */
export async function removeClientFromAdvisor(linkId: string): Promise<void> {
  const now = new Date().toISOString();
  await withWriteTimeout(updateDoc(doc(db, 'advisor_links', linkId), {
    active: false,
    unlinkedAt: now,
    updatedAt: now
  }));
  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(C2S_ADVISOR_CLIENTS_CACHE_KEY);
      if (cached) {
        const list: AdvisorClientSummary[] = JSON.parse(cached);
        localStorage.setItem(C2S_ADVISOR_CLIENTS_CACHE_KEY, JSON.stringify(list.filter(c => c.id !== linkId)));
      }
    } catch {}
  }
}

/**
 * Gets the active advisor link for a client
 */
export async function getActiveClientAdvisorLink(clientUid: string): Promise<any | null> {
  if (typeof window === 'undefined') return null;

  // Server first, so a link that never reached Firestore (or was removed) is not shown as active
  if (clientUid) {
    try {
      const q = query(
        collection(db, 'advisor_links'),
        where('clientUid', '==', clientUid),
        where('active', '==', true)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const linkData = snap.docs[0].data();
        localStorage.setItem(C2S_CLIENT_ADVISOR_LINK_KEY, JSON.stringify(linkData));
        return linkData;
      }
      localStorage.removeItem(C2S_CLIENT_ADVISOR_LINK_KEY);
      return null;
    } catch (err) {
      console.warn('Get active link notice (falling back to local cache):', err);
    }
  }

  try {
    const cached = localStorage.getItem(C2S_CLIENT_ADVISOR_LINK_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.active && (!clientUid || parsed.clientUid === clientUid)) return parsed;
    }
  } catch {}

  return null;
}

function mapAdvisorLinkToClient(id: string, data: any): AdvisorClientSummary {
  const income = Number(data.totalIncome) || 0;
  const expenses = Number(data.totalExpenses) || 0;
  const limit = Number(data.budgetLimit) || 0;
  const metrics = resolveClientFinancialMetrics(income, expenses, limit);
  return {
    id,
    clientUid: data.clientUid,
    advisorUid: data.advisorUid,
    name: data.clientName || 'לקוח מחובר',
    email: data.clientEmail || '',
    phone: data.clientPhone || '',
    status: metrics.displayStatus,
    activeMonth: data.activeMonth || currentMonthKey(),
    totalIncome: income,
    totalExpenses: expenses,
    netSavings: metrics.netSavings,
    savingsRate: metrics.savingsRate,
    budgetLimit: limit,
    budgetStatus: metrics.budgetStatus,
    overBudgetAmount: metrics.overBudgetAmount,
    lastSyncAt: data.lastSyncAt || data.linkedAt || '',
    transactionsCount: Number(data.transactionsCount) || 0,
    recentTransactions: data.recentTransactions || [],
    categoryBreakdown: data.categoryBreakdown || [],
    budgets: Array.isArray(data.budgets) ? data.budgets : undefined,
    advisorNotes: data.advisorNotes || '',
    advisorNotesUpdatedAt: data.advisorNotesUpdatedAt || '',
    clientSeenAdvisorAt: data.clientSeenAdvisorAt || '',
    active: true,
    shareHistory: data.shareHistory || 'current_year'
  };
}

/**
 * Loads all advisor clients (from local cache and Firestore advisor_links)
 */
export async function getAdvisorClients(advisorUid?: string): Promise<AdvisorClientSummary[]> {
  if (typeof window === 'undefined') return INITIAL_SAMPLE_CLIENTS;

  try {
    const cached = localStorage.getItem(C2S_ADVISOR_CLIENTS_CACHE_KEY);
    let clients: AdvisorClientSummary[] = cached ? JSON.parse(cached) : INITIAL_SAMPLE_CLIENTS;

    if (advisorUid) {
      try {
        const q = query(
          collection(db, 'advisor_links'), 
          where('advisorUid', '==', advisorUid),
          where('active', '==', true)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          const cloudClients: AdvisorClientSummary[] = [];
          snap.forEach(docSnap => {
            cloudClients.push(mapAdvisorLinkToClient(docSnap.id, docSnap.data()));
          });
          if (cloudClients.length > 0) {
            // Real linked clients replace the demo families
            clients = cloudClients;
          }
        }
      } catch (cloudErr) {
        console.warn('Firestore advisor clients query notice:', cloudErr);
      }
    }

    return clients;
  } catch (err) {
    console.error('Failed to get advisor clients:', err);
    return INITIAL_SAMPLE_CLIENTS;
  }
}

/**
 * Adds a new client to the advisor's portfolio
 */
export function addAdvisorClient(client: Omit<AdvisorClientSummary, 'id'>): AdvisorClientSummary {
  const metrics = resolveClientFinancialMetrics(
    client.totalIncome || 0,
    client.totalExpenses || 0,
    client.budgetLimit
  );

  const newClient: AdvisorClientSummary = {
    ...client,
    id: 'client-' + Date.now().toString(36),
    status: metrics.displayStatus,
    budgetStatus: metrics.budgetStatus,
    savingsRate: metrics.savingsRate,
    overBudgetAmount: metrics.overBudgetAmount
  };

  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(C2S_ADVISOR_CLIENTS_CACHE_KEY);
      const list: AdvisorClientSummary[] = cached ? JSON.parse(cached) : INITIAL_SAMPLE_CLIENTS;
      list.unshift(newClient);
      localStorage.setItem(C2S_ADVISOR_CLIENTS_CACHE_KEY, JSON.stringify(list));
    } catch (e) {
      console.warn('Save client cache error:', e);
    }
  }

  return newClient;
}

/**
 * Updates the advisor's note for a client.
 * For a real linked client (`syncToCloud`), the note is written to the shared
 * advisor_links doc, where the client reads it in their advisory space. A failed
 * write throws, so the advisor is not told "saved" when the client can't see it.
 */
export async function updateAdvisorClientNote(clientId: string, note: string, syncToCloud = false): Promise<void> {
  if (typeof window === 'undefined') return;
  const cleanNote = (note || '').slice(0, 5000);

  if (syncToCloud) {
    const now = new Date().toISOString();
    await withWriteTimeout(updateDoc(doc(db, 'advisor_links', clientId), {
      advisorNotes: cleanNote,
      advisorNotesUpdatedAt: now,
      advisorActivityAt: now,
      updatedAt: now
    }));
  }

  try {
    const cached = localStorage.getItem(C2S_ADVISOR_CLIENTS_CACHE_KEY);
    const list: AdvisorClientSummary[] = cached ? JSON.parse(cached) : INITIAL_SAMPLE_CLIENTS;
    const idx = list.findIndex(c => c.id === clientId);
    if (idx >= 0) {
      list[idx].advisorNotes = cleanNote;
      localStorage.setItem(C2S_ADVISOR_CLIENTS_CACHE_KEY, JSON.stringify(list));
    }
  } catch (e) {
    console.warn('Update client note cache notice:', e);
  }
}

/**
 * Generates an automated WhatsApp check-in message for an advisor to send to a client
 */
export function buildClientCheckInWhatsApp(client: AdvisorClientSummary, advisorName: string): string {
  const phone = (client.phone || '').replace(/[^0-9]/g, '');
  const cleanPhone = phone.startsWith('0') ? '972' + phone.slice(1) : phone;

  let msg = `שלום ${client.name}, כאן ${advisorName}.\n`;
  if (client.budgetStatus === 'over_budget') {
    msg += `עברתי על הנתונים של חודש ${client.activeMonth} ב-Cal2Save. שימו לב שישנה חריגה מצטברת של כ-₪${Math.abs(client.overBudgetAmount || 0).toLocaleString()} ממסגרת התקציב. מציע שנעבור על הסעיפים יחד לקראת השבוע הבא כדי לאזן.`;
  } else if (client.budgetStatus === 'within_budget') {
    msg += `כל הכבוד! עברתי על הנתונים שלכם לחודש ${client.activeMonth} ב-Cal2Save, ואתם עומדים ביעדי התקציב עם מאזן חודשי חיובי של ₪${client.netSavings.toLocaleString()}! המשיכו ככה.`;
  } else {
    msg += `עברתי על נתוני Cal2Save לחודש ${client.activeMonth}. המאזן החודשי עומד על ₪${client.netSavings.toLocaleString()}. כדאי להגדיר מסגרת תקציב חודשית להמשך מעקב מדויק.`;
  }

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;
}

// ---------------------------------------------------------------------------
// Client -> advisor sync (summary + per-month history)
// ---------------------------------------------------------------------------

/** One month of a client's data as the advisor sees it: advisor_links/{linkId}/months/{YYYY-MM} */
/** One budget category of the client (as set on the budget-limits page) and what was spent in it this month */
export interface AdvisorBudgetLine {
  category: string;
  limit: number;
  spent: number;
}

/** Budget lines in the app's model: spent = this month's expenses whose category equals the budget's category */
export function buildBudgetLines(budgets: any[], spentByCategory: Map<string, number>): AdvisorBudgetLine[] {
  return (Array.isArray(budgets) ? budgets : [])
    .filter(b => b && b.category)
    .slice(0, MAX_BUDGET_LINES)
    .map(b => ({
      category: String(b.category).slice(0, 100),
      limit: Number(b.limit) || 0,
      spent: spentByCategory.get(b.category) || 0
    }));
}

export interface AdvisorClientMonth {
  month: string;                 // "YYYY-MM"
  totalIncome: number;
  totalExpenses: number;
  netSavings: number;
  savingsRate: number | null;
  budgetLimit: number;
  budgetStatus: 'within_budget' | 'over_budget' | 'no_budget';
  overBudgetAmount: number;
  transactionsCount: number;
  categoryBreakdown: { category: string; amount: number; pct: number }[];
  budgets?: AdvisorBudgetLine[];
  transactions: {
    date: string;
    description: string;
    amount: number;
    category: string;
    type: 'income' | 'expense';
    isFixed?: boolean;
    paymentMethod?: string;
  }[];
  truncated?: boolean;
  sig?: string;
  updatedAt?: string;
}

const MAX_MONTH_TXS = 1000;          // keeps each month doc far below Firestore's 1MB limit
const MAX_BUDGET_LINES = 40;
const MAX_SHARED_MONTHS = 60;        // full_history cap (5 years)
const SUMMARY_HEARTBEAT_MS = 10 * 60 * 1000;

export function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function currentMonthKey(): string {
  return monthKeyOf(new Date());
}

function txMonthKey(tx: any): string | null {
  if (!tx || !tx.date) return null;
  const d = new Date(tx.date);
  return isNaN(d.getTime()) ? null : monthKeyOf(d);
}

function txKind(tx: any): 'income' | 'expense' | null {
  const t = String(tx?.type || '').toLowerCase();
  if (t === 'income') return 'income';
  if (t === 'expense') return 'expense';
  return null;
}

function txSortTime(tx: any): number {
  const d = new Date(tx?.occurredAt || tx?.date || 0).getTime();
  return isNaN(d) ? 0 : d;
}

function hashString(input: string): string {
  // FNV-1a, enough to detect changes between syncs
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36) + ':' + input.length.toString(36);
}

/** Same math as the client's own app (TransactionContext totals), per month */
export function buildClientMonthData(month: string, monthTxs: any[], budgetLimit: number, budgets: any[] = []): AdvisorClientMonth {
  let income = 0;
  let expenses = 0;
  const catMap = new Map<string, number>();
  for (const tx of monthTxs) {
    const kind = txKind(tx);
    const amount = Number(tx.amount) || 0;
    if (kind === 'income') income += amount;
    else if (kind === 'expense') {
      expenses += amount;
      const cat = tx.category || 'שונות';
      catMap.set(cat, (catMap.get(cat) || 0) + amount);
    }
  }
  const metrics = resolveClientFinancialMetrics(income, expenses, budgetLimit > 0 ? budgetLimit : undefined);

  const categoryBreakdown = Array.from(catMap.entries())
    .map(([category, amount]) => ({
      category: String(category).slice(0, 100),
      amount,
      pct: expenses > 0 ? Math.round((amount / expenses) * 100) : 0
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 25);

  const sorted = monthTxs
    .filter(tx => txKind(tx))
    .slice()
    .sort((a, b) => txSortTime(b) - txSortTime(a));

  const transactions = sorted.slice(0, MAX_MONTH_TXS).map(tx => ({
    date: String(tx.date || '').slice(0, 30),
    description: String(tx.merchant || tx.description || tx.note || (txKind(tx) === 'income' ? 'הכנסה' : 'הוצאה')).slice(0, 120),
    amount: Number(tx.amount) || 0,
    category: String(tx.category || 'שונות').slice(0, 100),
    type: txKind(tx) as 'income' | 'expense',
    isFixed: Boolean(tx.isFixed),
    paymentMethod: String(tx.paymentMethod || '').slice(0, 60)
  }));

  return {
    month,
    totalIncome: income,
    totalExpenses: expenses,
    netSavings: metrics.netSavings,
    savingsRate: metrics.savingsRate,
    budgetLimit: budgetLimit > 0 ? budgetLimit : 0,
    budgetStatus: metrics.budgetStatus,
    overBudgetAmount: metrics.overBudgetAmount,
    transactionsCount: sorted.length,
    categoryBreakdown,
    transactions,
    truncated: sorted.length > MAX_MONTH_TXS,
    budgets: buildBudgetLines(budgets, catMap)
  };
}

// Per link: month -> signature already stored in Firestore (loaded once per session)
const syncedMonthSigs = new Map<string, Map<string, string>>();
const lastSummarySync = new Map<string, { sig: string; at: number }>();
let syncChain: Promise<void> = Promise.resolve();

/**
 * Syncs the client's finances to their active advisor link:
 *  - the link doc gets the current month summary (shown in the advisor's client list)
 *  - advisor_links/{linkId}/months/{YYYY-MM} gets every shared month (the advisor's month picker)
 * Only months that changed are written. Months outside the client's consent
 * (shareHistory) or with no transactions left are removed.
 */
export function syncClientSnapshotToAdvisor(
  clientUid: string,
  clientName: string,
  clientEmail: string,
  clientPhone: string,
  allTransactions: any[],
  budgets: any[]
): Promise<void> {
  const run = () => doSyncClientSnapshotToAdvisor(clientUid, allTransactions, budgets);
  syncChain = syncChain.then(run, run);
  return syncChain;
}

async function doSyncClientSnapshotToAdvisor(
  clientUid: string,
  allTransactions: any[],
  budgets: any[]
): Promise<void> {
  if (typeof window === 'undefined' || !clientUid) return;

  try {
    const activeLink = await getActiveClientAdvisorLink(clientUid);
    if (!activeLink || !activeLink.active || !activeLink.advisorUid) return;

    const linkId = `${activeLink.advisorUid}_${clientUid}`;
    const totalBudgetLimit = (budgets || []).reduce((sum, b) => sum + (Number(b.limit) || 0), 0);
    const nowMonth = currentMonthKey();
    const curYear = nowMonth.slice(0, 4);
    const fullHistory = activeLink.shareHistory === 'full_history';

    // Group transactions by month
    const byMonth = new Map<string, any[]>();
    for (const tx of allTransactions || []) {
      const key = txMonthKey(tx);
      if (!key) continue;
      if (!fullHistory && key.slice(0, 4) !== curYear) continue;
      if (!byMonth.has(key)) byMonth.set(key, []);
      byMonth.get(key)!.push(tx);
    }
    const sharedMonths = Array.from(byMonth.keys()).sort().reverse().slice(0, MAX_SHARED_MONTHS);
    const sharedSet = new Set(sharedMonths);

    // 1. Current month summary on the link doc
    const current = buildClientMonthData(nowMonth, byMonth.get(nowMonth) || [], totalBudgetLimit, budgets);
    const summary = {
      activeMonth: nowMonth,
      totalIncome: current.totalIncome,
      totalExpenses: current.totalExpenses,
      netSavings: current.netSavings,
      savingsRate: current.savingsRate,
      budgetLimit: current.budgetLimit,
      budgetStatus: current.budgetStatus,
      overBudgetAmount: current.overBudgetAmount,
      status: resolveClientFinancialMetrics(current.totalIncome, current.totalExpenses, current.budgetLimit > 0 ? current.budgetLimit : undefined).displayStatus,
      transactionsCount: current.transactionsCount,
      recentTransactions: current.transactions.slice(0, 10).map(({ date, description, amount, category, type }) => ({ date, description, amount, category, type })),
      categoryBreakdown: current.categoryBreakdown.slice(0, 7),
      budgets: current.budgets || []
    };
    const summarySig = hashString(JSON.stringify(summary));
    const prevSummary = lastSummarySync.get(linkId);
    if (!prevSummary || prevSummary.sig !== summarySig || Date.now() - prevSummary.at > SUMMARY_HEARTBEAT_MS) {
      await updateDoc(doc(db, 'advisor_links', linkId), {
        ...summary,
        lastSyncAt: new Date().toISOString()
      });
      lastSummarySync.set(linkId, { sig: summarySig, at: Date.now() });
    }

    // 2. Month history
    let known = syncedMonthSigs.get(linkId);
    if (!known) {
      known = new Map<string, string>();
      const existing = await getDocs(collection(db, 'advisor_links', linkId, 'months'));
      existing.forEach(d => known!.set(d.id, String(d.data().sig || '')));
      syncedMonthSigs.set(linkId, known);
    }

    const batch = writeBatch(db);
    let ops = 0;
    const written: [string, string][] = [];
    const removed: string[] = [];

    for (const month of sharedMonths) {
      const data = buildClientMonthData(month, byMonth.get(month) || [], totalBudgetLimit, budgets);
      const sig = hashString(JSON.stringify(data));
      if (known.get(month) === sig) continue;
      batch.set(doc(db, 'advisor_links', linkId, 'months', month), {
        ...data,
        sig,
        updatedAt: new Date().toISOString()
      });
      written.push([month, sig]);
      ops++;
    }
    for (const month of Array.from(known.keys())) {
      if (!sharedSet.has(month)) {
        batch.delete(doc(db, 'advisor_links', linkId, 'months', month));
        removed.push(month);
        ops++;
      }
    }

    if (ops > 0) {
      await batch.commit();
      written.forEach(([m, s]) => known!.set(m, s));
      removed.forEach(m => known!.delete(m));
    }
  } catch (err) {
    console.warn('Advisor auto-sync notice:', err);
  }
}

/** Live list of the advisor's linked clients (falls back to demo families when there are none) */
export function subscribeAdvisorClients(
  advisorUid: string,
  onChange: (clients: AdvisorClientSummary[]) => void
): () => void {
  const q = query(
    collection(db, 'advisor_links'),
    where('advisorUid', '==', advisorUid),
    where('active', '==', true)
  );
  return onSnapshot(q, snap => {
    if (snap.empty) {
      getAdvisorClients().then(onChange);
      return;
    }
    const list: AdvisorClientSummary[] = [];
    snap.forEach(docSnap => list.push(mapAdvisorLinkToClient(docSnap.id, docSnap.data())));
    onChange(list);
  }, err => {
    console.warn('Advisor clients listener notice:', err);
    getAdvisorClients(advisorUid).then(onChange);
  });
}

/** Live month history of one linked client (advisor side) */
export function subscribeClientMonths(
  linkId: string,
  onChange: (months: Record<string, AdvisorClientMonth>) => void
): () => void {
  return onSnapshot(collection(db, 'advisor_links', linkId, 'months'), snap => {
    const months: Record<string, AdvisorClientMonth> = {};
    snap.forEach(d => { months[d.id] = { ...(d.data() as AdvisorClientMonth), month: d.id }; });
    onChange(months);
  }, err => {
    console.warn('Client months listener notice:', err);
    onChange({});
  });
}

// ---------------------------------------------------------------------------
// Advisor goals / tasks: advisor_links/{linkId}/tasks/{taskId}
// Advisor writes the content; the client writes only status + progress note.
// ---------------------------------------------------------------------------

export type AdvisorTaskStatus = 'open' | 'in_progress' | 'done';

export interface AdvisorTask {
  id: string;
  title: string;
  details?: string;
  targetAmount?: number | null;
  category?: string;
  dueDate?: string;              // "YYYY-MM-DD" or ''
  status: AdvisorTaskStatus;
  progressNote?: string;
  createdAt?: string;
  updatedAt?: string;            // last advisor change
  statusUpdatedAt?: string;      // last client change
}

export interface AdvisorTaskInput {
  title: string;
  details?: string;
  targetAmount?: number | null;
  category?: string;
  dueDate?: string;
}

export const ADVISOR_TASK_LIMITS = { title: 120, details: 1000, category: 60, progressNote: 300, maxTasks: 50 };

export const ADVISOR_TASK_STATUS_LABELS: Record<AdvisorTaskStatus, string> = {
  open: 'פתוחה',
  in_progress: 'בתהליך',
  done: 'הושלמה'
};

const WRITE_TIMEOUT_MS = 15000;

/** Rejects when the server has not confirmed the write in time (e.g. offline), so the UI never shows a false "saved". */
function withWriteTimeout<T>(p: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('write-timeout')), WRITE_TIMEOUT_MS);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

/** Hebrew error text for a failed advisor-space write */
export function describeAdvisorWriteError(err: any): string {
  const code = String(err?.code || err?.message || '');
  if (code.includes('missing-title')) return 'יש למלא כותרת למשימה.';
  if (code.includes('permission-denied')) return 'אין הרשאה לשמור. ייתכן שהשיוך בין היועץ ללקוח הוסר.';
  if (code.includes('not-found')) return 'השיוך עם הלקוח לא נמצא בשרת. ייתכן שהלקוח ניתק את השיוך.';
  if (code.includes('unauthenticated')) return 'פג תוקף ההתחברות. התחבר מחדש ונסה שוב.';
  if (code.includes('write-timeout') || code.includes('unavailable')) return 'לא התקבל אישור מהשרת. בדוק את החיבור לאינטרנט ונסה שוב.';
  return 'השמירה נכשלה. נסה שוב בעוד רגע.';
}

function cleanTaskInput(input: AdvisorTaskInput) {
  const title = (input.title || '').trim().slice(0, ADVISOR_TASK_LIMITS.title);
  if (!title) throw new Error('missing-title');
  const amount = input.targetAmount;
  const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate || '') ? (input.dueDate as string) : '';
  return {
    title,
    details: (input.details || '').trim().slice(0, ADVISOR_TASK_LIMITS.details),
    targetAmount: typeof amount === 'number' && Number.isFinite(amount) && amount >= 0
      ? Math.min(Math.round(amount * 100) / 100, 1000000000)
      : null,
    category: (input.category || '').trim().slice(0, ADVISOR_TASK_LIMITS.category),
    dueDate
  };
}

function mapTask(id: string, data: any): AdvisorTask {
  return {
    id,
    title: data.title || '',
    details: data.details || '',
    targetAmount: typeof data.targetAmount === 'number' ? data.targetAmount : null,
    category: data.category || '',
    dueDate: data.dueDate || '',
    status: (['open', 'in_progress', 'done'].includes(data.status) ? data.status : 'open') as AdvisorTaskStatus,
    progressNote: data.progressNote || '',
    createdAt: data.createdAt || '',
    updatedAt: data.updatedAt || '',
    statusUpdatedAt: data.statusUpdatedAt || ''
  };
}

/** Live task list of one link (both sides). In progress first, then open, then done; by due date / newest. */
export function subscribeAdvisorTasks(
  linkId: string,
  onChange: (tasks: AdvisorTask[]) => void,
  onError?: (err: any) => void
): () => void {
  return onSnapshot(collection(db, 'advisor_links', linkId, 'tasks'), snap => {
    const list: AdvisorTask[] = [];
    snap.forEach(d => list.push(mapTask(d.id, d.data())));
    const rank: Record<AdvisorTaskStatus, number> = { in_progress: 0, open: 1, done: 2 };
    list.sort((a, b) =>
      rank[a.status] - rank[b.status]
      || (a.dueDate || '9999').localeCompare(b.dueDate || '9999')
      || (b.createdAt || '').localeCompare(a.createdAt || ''));
    onChange(list);
  }, err => {
    console.warn('Advisor tasks listener notice:', err);
    onError?.(err);
  });
}

/** Advisor: create a task and mark new advisor activity on the link (one atomic write) */
export async function createAdvisorTask(linkId: string, input: AdvisorTaskInput): Promise<void> {
  const clean = cleanTaskInput(input);
  const now = new Date().toISOString();
  const batch = writeBatch(db);
  const ref = doc(collection(db, 'advisor_links', linkId, 'tasks'));
  batch.set(ref, { ...clean, status: 'open', progressNote: '', createdAt: now, updatedAt: now });
  batch.update(doc(db, 'advisor_links', linkId), { advisorActivityAt: now });
  await withWriteTimeout(batch.commit());
}

/** Advisor: edit a task's content (never its status/progress) */
export async function updateAdvisorTask(linkId: string, taskId: string, input: AdvisorTaskInput): Promise<void> {
  const clean = cleanTaskInput(input);
  const now = new Date().toISOString();
  const batch = writeBatch(db);
  batch.update(doc(db, 'advisor_links', linkId, 'tasks', taskId), { ...clean, updatedAt: now });
  batch.update(doc(db, 'advisor_links', linkId), { advisorActivityAt: now });
  await withWriteTimeout(batch.commit());
}

/** Advisor: delete a task */
export async function deleteAdvisorTask(linkId: string, taskId: string): Promise<void> {
  await withWriteTimeout(deleteDoc(doc(db, 'advisor_links', linkId, 'tasks', taskId)));
}

/** Client: update progress on a task (status + optional short note) */
export async function updateAdvisorTaskProgress(
  linkId: string,
  taskId: string,
  status: AdvisorTaskStatus,
  progressNote: string
): Promise<void> {
  await withWriteTimeout(updateDoc(doc(db, 'advisor_links', linkId, 'tasks', taskId), {
    status,
    progressNote: (progressNote || '').trim().slice(0, ADVISOR_TASK_LIMITS.progressNote),
    statusUpdatedAt: new Date().toISOString()
  }));
}

// ---------------------------------------------------------------------------
// Client unread tracking for advisor notes/tasks. Stored on the link doc so it
// follows the client across devices: advisorActivityAt vs clientSeenAdvisorAt.
// ---------------------------------------------------------------------------

/** Live active advisor link of a client (null when not linked) */
export function subscribeClientActiveLink(
  clientUid: string,
  onChange: (link: (Record<string, any> & { linkId: string }) | null) => void,
  onError?: (err: any) => void
): () => void {
  const q = query(
    collection(db, 'advisor_links'),
    where('clientUid', '==', clientUid),
    where('active', '==', true)
  );
  return onSnapshot(q, snap => {
    if (snap.empty) { onChange(null); return; }
    const d = snap.docs[0];
    onChange({ ...d.data(), linkId: d.id });
  }, err => {
    console.warn('Client advisor link listener notice:', err);
    onError?.(err);
  });
}

/** True when the advisor changed notes/tasks after the client last opened the advisory page */
export function hasUnreadAdvisorActivity(link: Record<string, any> | null | undefined): boolean {
  if (!link || !link.active) return false;
  const activity = String(link.advisorActivityAt || '');
  if (!activity) return false;
  return activity > String(link.clientSeenAdvisorAt || '');
}

/**
 * Client: mark advisor notes/tasks as seen. Uses the later of "now" and the
 * advisor's own timestamp, so a client clock that runs behind cannot leave the
 * badge stuck on.
 */
export async function markAdvisorActivitySeen(linkId: string, advisorActivityAt?: string): Promise<void> {
  const now = new Date().toISOString();
  const seen = advisorActivityAt && advisorActivityAt > now ? advisorActivityAt : now;
  await withWriteTimeout(updateDoc(doc(db, 'advisor_links', linkId), { clientSeenAdvisorAt: seen }));
}
