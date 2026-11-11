/**
 * Advisor Clients Management Service for Cal2Save Pro
 */

import { doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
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
  advisorNotes?: string;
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

/**
 * Searches for an advisor by code in Firestore / custom / preset profiles
 */
export async function lookupAdvisorByCode(code: string): Promise<AdvisorProfile | null> {
  const cleanCode = (code || '').trim().toUpperCase();
  if (!cleanCode) return null;

  // 1. Try Firestore /advisors/{advisorCode}
  try {
    const snap = await getDoc(doc(db, 'advisors', cleanCode));
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: snap.id,
        advisorCode: cleanCode,
        advisorUid: data.advisorUid,
        name: data.name || cleanCode,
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
      };
    }
  } catch (err) {
    console.warn('Firestore advisor lookup notice:', err);
  }

  // 2. Fallback: query /advisors collection by advisorCode field (in case doc ID differs)
  try {
    const q = query(
      collection(db, 'advisors'),
      where('advisorCode', '==', cleanCode)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const advDoc = snap.docs[0];
      const data = advDoc.data();
      return {
        id: advDoc.id,
        advisorCode: cleanCode,
        advisorUid: data.advisorUid,
        name: data.name || cleanCode,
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
      } as AdvisorProfile & { advisorUid?: string };
    }
  } catch (err) {
    console.warn('[advisorClientsService] Advisors query lookup notice:', err);
  }

  // 3. Try local & preset profiles
  return findAdvisorByCode(cleanCode);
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
  shareHistory: 'current_year' | 'full_history' = 'current_year'
): Promise<{ success: boolean; advisor?: AdvisorProfile; error?: string; alreadyLinked?: boolean }> {
  const cleanCode = (advisorCode || '').trim().toUpperCase();
  if (!cleanCode) {
    return { success: false, error: 'נא להזין קוד יועץ אישי.' };
  }

  const advisor = await lookupAdvisorByCode(cleanCode);
  if (!advisor) {
    return { 
      success: false, 
      error: `קוד היועץ "${cleanCode}" אינו קיים במערכת. אנא ודא את הקוד מול היועץ שלך.` 
    };
  }

  if (!isAdvisorNameMatch(advisorNameInput, advisor)) {
    return {
      success: false,
      error: `שם היועץ שהזנת ("${advisorNameInput}") אינו תואם לקוד "${cleanCode}". בדוק את האיות או פנה ליועץ.`
    };
  }

  const advisorTargetUid = (advisor as any).advisorUid || advisor.id;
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
    advisorName: advisor.name,
    advisorFirm: advisor.firmName || advisor.name,
    advisorEmail: advisor.email || '',
    advisorPhone: advisor.phone || '',
    clientName: clientData.name || 'לקוח מחובר',
    clientEmail: clientData.email || '',
    clientPhone: clientData.phone || '',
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

  try {
    await setDoc(doc(db, 'advisor_links', linkId), linkPayload, { merge: true });
    // Also save in user root doc
    await setDoc(doc(db, 'users', clientUid), {
      advisorLink: {
        advisorUid: advisorTargetUid,
        advisorCode: advisor.advisorCode,
        advisorName: advisor.name,
        advisorFirm: advisor.firmName || advisor.name,
        advisorEmail: advisor.email || '',
        advisorPhone: advisor.phone || '',
        linkedAt: new Date().toISOString(),
        active: true,
        shareHistory
      }
    }, { merge: true });
  } catch (err) {
    console.warn('Firestore advisor link notice:', err);
  }

  if (typeof window !== 'undefined') {
    localStorage.setItem(C2S_CLIENT_ADVISOR_LINK_KEY, JSON.stringify(linkPayload));
  }

  return { success: true, advisor };
}

/**
 * Unlinks a client from their active advisor
 */
export async function unlinkClientFromAdvisor(
  clientUid: string,
  advisorUid?: string
): Promise<{ success: boolean }> {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(C2S_CLIENT_ADVISOR_LINK_KEY);
  }

  try {
    await setDoc(doc(db, 'users', clientUid), {
      advisorLink: {
        active: false,
        unlinkedAt: new Date().toISOString()
      }
    }, { merge: true });

    if (advisorUid) {
      const linkId = `${advisorUid}_${clientUid}`;
      await updateDoc(doc(db, 'advisor_links', linkId), {
        active: false,
        unlinkedAt: new Date().toISOString()
      }).catch(() => {});
    }
  } catch (err) {
    console.warn('Unlink advisor notice:', err);
  }

  return { success: true };
}

/**
 * Gets the active advisor link for a client
 */
export async function getActiveClientAdvisorLink(clientUid: string): Promise<any | null> {
  if (typeof window === 'undefined') return null;

  try {
    const cached = localStorage.getItem(C2S_CLIENT_ADVISOR_LINK_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.active) return parsed;
    }

    if (clientUid) {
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
    }
  } catch (err) {
    console.warn('Get active link notice:', err);
  }

  return null;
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
            const data = docSnap.data();
            const income = Number(data.totalIncome) || 0;
            const expenses = Number(data.totalExpenses) || 0;
            const limit = Number(data.budgetLimit) || 0;
            const metrics = resolveClientFinancialMetrics(income, expenses, limit);

            cloudClients.push({
              id: docSnap.id,
              clientUid: data.clientUid,
              advisorUid: data.advisorUid,
              name: data.clientName || 'לקוח מחובר',
              email: data.clientEmail || '',
              phone: data.clientPhone || '',
              status: metrics.displayStatus,
              activeMonth: data.activeMonth || '2026-11',
              totalIncome: income,
              totalExpenses: expenses,
              netSavings: metrics.netSavings,
              savingsRate: metrics.savingsRate,
              budgetLimit: limit,
              budgetStatus: metrics.budgetStatus,
              overBudgetAmount: metrics.overBudgetAmount,
              lastSyncAt: data.lastSyncAt || new Date().toISOString(),
              transactionsCount: Number(data.transactionsCount) || 0,
              recentTransactions: data.recentTransactions || [],
              categoryBreakdown: data.categoryBreakdown || [],
              advisorNotes: data.advisorNotes || '',
              active: true,
              shareHistory: data.shareHistory || 'current_year'
            });
          });
          if (cloudClients.length > 0) {
            // Merge cloud clients with sample clients if sample IDs don't collide
            const cloudUids = new Set(cloudClients.map(c => c.clientUid || c.id));
            const uniqueSamples = INITIAL_SAMPLE_CLIENTS.filter(s => !cloudUids.has(s.id));
            clients = [...cloudClients, ...uniqueSamples];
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
 * Updates an existing client note or status
 */
export async function updateAdvisorClientNote(clientId: string, note: string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const cached = localStorage.getItem(C2S_ADVISOR_CLIENTS_CACHE_KEY);
    const list: AdvisorClientSummary[] = cached ? JSON.parse(cached) : INITIAL_SAMPLE_CLIENTS;
    const idx = list.findIndex(c => c.id === clientId);
    if (idx >= 0) {
      list[idx].advisorNotes = note;
      localStorage.setItem(C2S_ADVISOR_CLIENTS_CACHE_KEY, JSON.stringify(list));
    }

    // Try updating in Firestore
    try {
      await updateDoc(doc(db, 'advisor_links', clientId), {
        advisorNotes: note,
        updatedAt: new Date().toISOString()
      });
    } catch {}
  } catch (e) {
    console.warn('Update client note error:', e);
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

/**
 * Automatically syncs the client's up-to-date monthly finances to their active advisor link
 */
export async function syncClientSnapshotToAdvisor(
  clientUid: string,
  clientName: string,
  clientEmail: string,
  clientPhone: string,
  allTransactions: any[],
  budgets: any[]
): Promise<void> {
  if (typeof window === 'undefined' || !clientUid) return;

  try {
    const activeLink = await getActiveClientAdvisorLink(clientUid);
    if (!activeLink || !activeLink.active || !activeLink.advisorUid) return;

    const now = new Date();
    const curYear = now.getFullYear();
    const curMonthIdx = now.getMonth();
    const activeMonth = `${curYear}-${String(curMonthIdx + 1).padStart(2, '0')}`;

    const monthTxs = (allTransactions || []).filter(tx => {
      if (!tx || !tx.date) return false;
      const d = new Date(tx.date);
      return !isNaN(d.getTime()) && d.getFullYear() === curYear && d.getMonth() === curMonthIdx;
    });

    const income = monthTxs
      .filter(tx => tx.type === 'Income' || tx.type === 'income')
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

    const expenses = monthTxs
      .filter(tx => tx.type === 'Expense' || tx.type === 'expense' || !tx.type)
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

    const totalBudgetLimit = (budgets || []).reduce((sum, b) => sum + (Number(b.limit) || 0), 0);

    const metrics = resolveClientFinancialMetrics(
      income,
      expenses,
      totalBudgetLimit > 0 ? totalBudgetLimit : undefined
    );

    // Group top categories
    const catMap = new Map<string, number>();
    monthTxs
      .filter(tx => tx.type === 'Expense' || tx.type === 'expense')
      .forEach(tx => {
        const cat = tx.category || 'שונות';
        catMap.set(cat, (catMap.get(cat) || 0) + (Number(tx.amount) || 0));
      });

    const categoryBreakdown = Array.from(catMap.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        pct: expenses > 0 ? Math.round((amount / expenses) * 100) : 0
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 7);

    const recentFormatted = monthTxs.slice(0, 10).map(tx => ({
      date: tx.date,
      description: tx.merchant || tx.description || 'תנועה',
      amount: Number(tx.amount) || 0,
      category: tx.category || 'שונות',
      type: (tx.type === 'Income' || tx.type === 'income') ? ('income' as const) : ('expense' as const)
    }));

    const linkId = `${activeLink.advisorUid}_${clientUid}`;
    await updateDoc(doc(db, 'advisor_links', linkId), {
      totalIncome: income,
      totalExpenses: expenses,
      netSavings: metrics.netSavings,
      savingsRate: metrics.savingsRate,
      budgetLimit: totalBudgetLimit > 0 ? totalBudgetLimit : 0,
      budgetStatus: metrics.budgetStatus,
      overBudgetAmount: metrics.overBudgetAmount,
      status: metrics.displayStatus,
      transactionsCount: monthTxs.length,
      recentTransactions: recentFormatted,
      categoryBreakdown,
      lastSyncAt: new Date().toISOString()
    }).catch(() => {});
  } catch (err) {
    console.warn('Advisor auto-sync notice:', err);
  }
}

