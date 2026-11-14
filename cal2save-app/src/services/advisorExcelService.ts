/**
 * Advisor Excel Synchronization & Custom Template Engine for Cal2Save
 * 
 * Supports financial advisors who require their own tailored Excel template
 * or customized category mapping for their clients.
 */

import JSZip from 'jszip';
import { exportFullWorkbookExcel } from './googleSheetsSyncService';
import { 
  ContractTransaction, 
  transformTransactionToContract,
  EXPENSE_CATEGORIES,
  INCOME_TYPES,
  PAYMENT_METHODS
} from './googleSheetsContract';

export function getAdvisorCategoryLabel(categoryId: string, customCategories: any[] = []): string {
  const exp = EXPENSE_CATEGORIES.find(c => c.id === categoryId);
  if (exp) return exp.label;
  const inc = INCOME_TYPES.find(c => c.id === categoryId);
  if (inc) return inc.label;
  const custom = (customCategories || []).find(c => c.id === categoryId || c.name === categoryId);
  if (custom) return custom.name;
  return categoryId;
}

export function getAdvisorPaymentLabel(paymentMethodId: string): string {
  const pm = PAYMENT_METHODS.find(p => p.id === paymentMethodId);
  return pm ? pm.label : paymentMethodId;
}

export interface AdvisorCategoryMapping {
  [cal2saveCategory: string]: string; // Maps Cal2Save category -> Advisor's custom category
}

export interface AdvisorProfile {
  id: string;
  advisorCode: string;             // Client enters this code (e.g. 'MESILA', 'PAAMONIM', 'COACH101')
  advisorUid?: string;             // Firebase Auth UID of registered advisor
  name: string;                    // Advisor / Organization name
  firmName?: string;               // Company / Firm name
  email?: string;                  // Advisor's email for 1-click sharing
  phone?: string;                  // Advisor's phone / WhatsApp for sharing
  logoUrl?: string;                // Branding
  description: string;             // Description shown to client
  templateType: 'master_openxml' | 'custom_sheetjs' | 'classic_budget';
  templateFileName?: string;       // e.g. 'Paamonim_Style_Template.xlsx'
  templateUrl?: string;            // Path or remote/data URL to custom .xlsx template
  templateBase64?: string;         // Stored base64 template for custom advisor uploads
  dataSheetName?: string;          // Target sheet name for transactions (default: 'תנועות' or 'DATA')
  summarySheetName?: string;       // Target sheet name for monthly summary (default: 'סיכום חודשי')
  categoryMapping?: AdvisorCategoryMapping;
  targetColumns?: string[];        // Expected columns in advisor format
  isCustomUploaded?: boolean;      // True if uploaded by user/advisor in app
  createdAt?: string;
}

export const C2S_ACTIVE_ADVISOR_CODE_KEY = 'c2s_active_advisor_code';
export const C2S_CUSTOM_ADVISOR_PROFILES_KEY = 'c2s_custom_advisor_profiles';

/**
 * Built-in Preset Advisor Profiles
 */
export const PRESET_ADVISOR_PROFILES: AdvisorProfile[] = [
  {
    id: 'default_master',
    advisorCode: 'DEFAULT',
    name: 'תבנית ברירת המחדל - CalToSave V3 Master',
    firmName: 'Cal2Save Master System',
    description: 'דוח פיננסי מלא ומעוצב הכולל דשבורד חזותי, גרפים חודשיים, השוואות תקציב ו-16 עמודות מעקב.',
    templateType: 'master_openxml',
    templateFileName: 'CalToSave_V3_Master_Template.xlsx',
    dataSheetName: 'DATA',
    summarySheetName: '📊 ניתוח קטגוריות ותשלומים'
  },
  {
    id: 'paamonim_style',
    advisorCode: 'PAAMONIM',
    name: 'תבנית ייעוץ קלאסית (מודל פעמונים)',
    firmName: 'כלכלת המשפחה - מודל קלאסי',
    description: 'מותאם למודל המעקב והתקציב של ארגוני ייעוץ משפחתי בישראל. מחולק להכנסות, הוצאות קבועות והוצאות משתנות.',
    templateType: 'classic_budget',
    dataSheetName: 'פירוט תנועות',
    summarySheetName: 'ריכוז תקציב חודשי',
    categoryMapping: {
      'סופר או מכולת': 'מזון וכלכלת בית',
      'פארם ותרופות': 'בריאות ופארם',
      'דלק / תחבורה': 'תחבורה ורכב',
      'מסעדות ובילויים': 'תרבות, בילוי ופנאי',
      'ביגוד והנעלה': 'הלבשה והנעלה',
      'טיפוח ומספרה': 'טיפוח ואישי',
      'מתנות ואירועים': 'שונות ואירועים',
      'בעלי חיים': 'אחזקת חיות מחמד',
      'תחזוקת הבית': 'אחזקת הבית ותיקונים',
      'טיפול לרכב / טסט': 'תחבורה ורכב',
      'חניה וקנסות': 'תחבורה ורכב',
      'קנסות ודוחות': 'שונות והוצאות בלתי צפויות',
      'תרומות ומעשרות': 'תרומות ומעשר',
      'משכנתא / שכירות': 'דיור - שכירות/משכנתא',
      'חשמל': 'דיור - חשבונות שוטפים',
      'מים': 'דיור - חשבונות שוטפים',
      'גז': 'דיור - חשבונות שוטפים',
      'ארנונה': 'דיור - חשבונות שוטפים',
      'ועד בית': 'דיור - חשבונות שוטפים',
      'תקשורת ואינטרנט': 'תקשורת (סלולר, אינטרנט, TV)',
      'ביטוחים': 'ביטוחים',
      'חינוך וחוגים': 'חינוך, חוגים ומסגרות',
      'הלוואות': 'החזרי הלוואות וחובות'
    }
  },
  {
    id: 'mesila_style',
    advisorCode: 'MESILA',
    name: 'תבנית ייעוץ תזרים (מודל מסילה)',
    firmName: 'ייעוץ תזרימי ואיזון כלכלי',
    description: 'דגש על מעקב תזרימי שבועי וחודשי, תאריכי פירעון, התאמת אמצעי תשלום והפרדה בין שוטף להלוואות.',
    templateType: 'classic_budget',
    dataSheetName: 'רישום עסקאות',
    summarySheetName: 'לוח בקרה תזרימי',
    categoryMapping: {
      'סופר או מכולת': 'כלכלה שוטפת',
      'פארם ותרופות': 'רפואה ופארם',
      'דלק / תחבורה': 'רכב וניידות',
      'מסעדות ובילויים': 'אירוח ובילויים',
      'ביגוד והנעלה': 'הלבשה',
      'משכנתא / שכירות': 'דיור',
      'הלוואות': 'חובות והלוואות',
      'ביטוחים': 'ביטוח ופנסיה',
      'חינוך וחוגים': 'חינוך ילדים'
    }
  },
  {
    id: 'private_coach_pro',
    advisorCode: 'COACH',
    name: 'תבנית ליווי פיננסי VIP (יועץ עצמאי)',
    firmName: 'אימון וליווי כלכלי אישי',
    description: 'כולל כרטיס לקוח אישי, סיכומי חיסכון חודשי, יחס הכנסות-הוצאות, פילוח אמצעי תשלום וטבלת פעולות מומלצות.',
    templateType: 'classic_budget',
    dataSheetName: 'יומן עסקאות מלא',
    summarySheetName: 'כרטיס לקוח וסיכום יועץ'
  }
];

/**
 * Retrieves all registered advisor profiles (Preset + Custom ones saved locally/cloud)
 */
export function getAllAdvisorProfiles(): AdvisorProfile[] {
  if (typeof window === 'undefined') {
    return PRESET_ADVISOR_PROFILES;
  }

  try {
    const rawCustom = localStorage.getItem(C2S_CUSTOM_ADVISOR_PROFILES_KEY);
    const customProfiles: AdvisorProfile[] = rawCustom ? JSON.parse(rawCustom) : [];
    
    // Merge: Custom ones with same advisorCode override presets
    const customCodeMap = new Map(customProfiles.map(p => [p.advisorCode.toUpperCase(), p]));
    const list: AdvisorProfile[] = [];

    for (const preset of PRESET_ADVISOR_PROFILES) {
      if (customCodeMap.has(preset.advisorCode.toUpperCase())) {
        list.push(customCodeMap.get(preset.advisorCode.toUpperCase())!);
        customCodeMap.delete(preset.advisorCode.toUpperCase());
      } else {
        list.push(preset);
      }
    }

    // Add remaining custom advisors
    list.push(...Array.from(customCodeMap.values()));
    return list;
  } catch (err) {
    console.warn('Failed to load custom advisor profiles:', err);
    return PRESET_ADVISOR_PROFILES;
  }
}

/**
 * Finds an advisor profile by code (case-insensitive)
 */
export function findAdvisorByCode(code: string): AdvisorProfile | null {
  if (!code) return null;
  const cleanCode = code.trim().toUpperCase();
  const all = getAllAdvisorProfiles();
  return all.find(p => p.advisorCode.toUpperCase() === cleanCode || p.id.toUpperCase() === cleanCode) || null;
}

/**
 * Gets the currently connected advisor code for this user/client
 */
export function getActiveAdvisorCode(): string {
  if (typeof window === 'undefined') return 'DEFAULT';
  return (localStorage.getItem(C2S_ACTIVE_ADVISOR_CODE_KEY) || 'DEFAULT').trim().toUpperCase();
}

/**
 * Sets the active advisor code for this user/client
 */
export function setActiveAdvisorCode(code: string): void {
  if (typeof window === 'undefined') return;
  const clean = (code || 'DEFAULT').trim().toUpperCase();
  localStorage.setItem(C2S_ACTIVE_ADVISOR_CODE_KEY, clean);
}

/**
 * Saves a new or edited custom advisor profile
 */
export function saveCustomAdvisorProfile(profile: AdvisorProfile): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(C2S_CUSTOM_ADVISOR_PROFILES_KEY);
    const list: AdvisorProfile[] = raw ? JSON.parse(raw) : [];
    const cleanCode = profile.advisorCode.trim().toUpperCase();

    const idx = list.findIndex(p => p.advisorCode.toUpperCase() === cleanCode);
    if (idx >= 0) {
      list[idx] = { ...profile, advisorCode: cleanCode };
    } else {
      list.push({ ...profile, advisorCode: cleanCode, isCustomUploaded: true });
    }

    localStorage.setItem(C2S_CUSTOM_ADVISOR_PROFILES_KEY, JSON.stringify(list));
  } catch (err) {
    console.error('Failed to save advisor profile:', err);
  }
}

/**
 * Deletes a custom advisor profile
 */
export function deleteCustomAdvisorProfile(code: string): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(C2S_CUSTOM_ADVISOR_PROFILES_KEY);
    if (!raw) return;
    const list: AdvisorProfile[] = JSON.parse(raw);
    const cleanCode = code.trim().toUpperCase();
    const filtered = list.filter(p => p.advisorCode.toUpperCase() !== cleanCode);
    localStorage.setItem(C2S_CUSTOM_ADVISOR_PROFILES_KEY, JSON.stringify(filtered));

    if (getActiveAdvisorCode() === cleanCode) {
      setActiveAdvisorCode('DEFAULT');
    }
  } catch (err) {
    console.error('Failed to delete advisor profile:', err);
  }
}

/**
 * Reads and strictly validates a template file (.xlsx) uploaded by an advisor,
 * and registers it as a custom profile
 */
export async function registerAdvisorTemplateFile(
  file: File,
  advisorName: string,
  advisorCode: string,
  extraOptions?: {
    email?: string;
    phone?: string;
    description?: string;
    dataSheetName?: string;
    summarySheetName?: string;
    categoryMapping?: AdvisorCategoryMapping;
  }
): Promise<AdvisorProfile> {
  // 1. Validate file extension
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    throw new Error('סוג הקובץ אינו נתמך. נדרש קובץ Excel בפורמט .xlsx בלבד.');
  }

  // 2. Validate file readability & workbook structure
  let wb: any;
  const arrayBuffer = await file.arrayBuffer();
  try {
    const XLSX = await import('xlsx');
    wb = XLSX.read(arrayBuffer, { type: 'array' });
    if (!wb || !wb.SheetNames || wb.SheetNames.length === 0) {
      throw new Error('קובץ ה-Excel ריק או אינו מכיל גיליונות עבודה.');
    }
  } catch (err: any) {
    throw new Error('בדיקת קובץ ה-Excel נכשלה: הקובץ פגום או מוגן בסיסמה. ודא שמדובר בקובץ XLSX תקין.');
  }

  // Convert arrayBuffer to base64
  let binary = '';
  const bytes = new Uint8Array(arrayBuffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);

  const cleanCode = (advisorCode || 'ADV-' + Date.now().toString(36)).trim().toUpperCase();
  const profile: AdvisorProfile = {
    id: 'advisor_' + cleanCode.toLowerCase(),
    advisorCode: cleanCode,
    name: advisorName.trim() || 'יועץ פיננסי',
    firmName: advisorName.trim(),
    email: extraOptions?.email?.trim(),
    phone: extraOptions?.phone?.trim(),
    description: extraOptions?.description?.trim() || `תבנית ייעודית שהועלתה: ${file.name}`,
    templateType: 'custom_sheetjs',
    templateFileName: file.name,
    templateBase64: base64,
    dataSheetName: extraOptions?.dataSheetName?.trim() || 'פירוט תנועות',
    summarySheetName: extraOptions?.summarySheetName?.trim() || 'ריכוז תקציב חודשי',
    categoryMapping: extraOptions?.categoryMapping || {},
    isCustomUploaded: true,
    createdAt: new Date().toISOString()
  };

  saveCustomAdvisorProfile(profile);

  // Sync to Firestore /advisors/{cleanCode}
  try {
    const { doc, setDoc } = await import('firebase/firestore');
    const { db, auth } = await import('@/lib/firebase');
    const currentUid = auth.currentUser?.uid;
    await setDoc(doc(db, 'advisors', cleanCode), {
      advisorCode: cleanCode,
      ...(currentUid ? { advisorUid: currentUid } : {}),
      name: profile.name,
      firmName: profile.firmName,
      email: profile.email || '',
      phone: profile.phone || '',
      templateFileName: profile.templateFileName,
      templateType: profile.templateType,
      dataSheetName: profile.dataSheetName,
      summarySheetName: profile.summarySheetName,
      updatedAt: new Date().toISOString()
    }, { merge: true });
  } catch (cloudErr) {
    console.warn('Notice saving advisor template metadata to cloud:', cloudErr);
  }

  return profile;
}

/**
 * Main Export Dispatcher: Exports client's financial workbook tailored to the active advisor
 */
export async function exportAdvisorExcel(
  transactions: any[],
  budgets: { category: string; limit: number }[] = [],
  goals: any[] = [],
  shifts: any[] = [],
  selectedDate?: Date | string,
  customCategories: any[] = [],
  options?: {
    advisorCode?: string;
    clientName?: string;
    clientEmail?: string;
  }
): Promise<{ success: boolean; fileName: string; advisorName: string }> {
  const code = options?.advisorCode || getActiveAdvisorCode();
  const advisor = findAdvisorByCode(code) || PRESET_ADVISOR_PROFILES[0];

  // 1. If it's the master OpenXML template, use the master OpenXML preservation engine
  if (advisor.templateType === 'master_openxml') {
    await exportFullWorkbookExcel(
      transactions,
      budgets,
      goals,
      shifts,
      selectedDate,
      customCategories
    );
    return {
      success: true,
      fileName: 'CalToSave_V3_Master.xlsx',
      advisorName: advisor.name
    };
  }

  // 2. Otherwise, generate using SheetJS / Custom Advisor Template Builder
  const XLSX = await import('xlsx');

  // Resolve target date and month representation
  let activeDate = new Date();
  if (selectedDate) {
    const parsed = new Date(selectedDate);
    if (!isNaN(parsed.getTime())) activeDate = parsed;
  }
  const curYear = activeDate.getFullYear();
  const curMonth = activeDate.getMonth();
  const monthNamesHe = [
    'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
    'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'
  ];
  const hebrewMonth = monthNamesHe[curMonth] || `${curMonth + 1}`;
  const clientName = (options?.clientName || 'לקוח').trim();

  // Filter transactions for target month & sort
  const monthStart = new Date(curYear, curMonth, 1).getTime();
  const monthEnd = new Date(curYear, curMonth + 1, 0, 23, 59, 59, 999).getTime();

  const contractTxs: ContractTransaction[] = (transactions || []).map(tx => {
    const relatedShift = (shifts || []).find(s => s.date === tx.date && tx.category?.includes('משמרת'));
    return transformTransactionToContract(tx, relatedShift);
  });

  // Sort ascending
  contractTxs.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  // Apply Advisor's Custom Category Mapping if specified
  const mappedTxs = contractTxs.map(t => {
    const rawCat = getAdvisorCategoryLabel(t.category_id, customCategories);
    const advisorCat = advisor.categoryMapping?.[rawCat] || rawCat;
    return {
      ...t,
      original_category: rawCat,
      advisor_category: advisorCat,
      payment_method_label: getAdvisorPaymentLabel(t.payment_method_id)
    };
  });

  const monthTxs = mappedTxs.filter(t => {
    const ts = new Date(t.date).getTime();
    return ts >= monthStart && ts <= monthEnd;
  });

  // If a custom template base64 exists, load it; otherwise create a new rich advisor workbook
  let wb: any;

  if (advisor.templateBase64) {
    try {
      // Decode base64 to binary
      const binaryString = atob(advisor.templateBase64);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      wb = XLSX.read(bytes.buffer, { type: 'array', cellStyles: true });
    } catch (e) {
      console.warn('Could not read custom uploaded template, creating fresh advisor workbook:', e);
      wb = XLSX.utils.book_new();
    }
  } else {
    wb = XLSX.utils.book_new();
  }

  // Calculate totals
  const totalIncome = monthTxs.filter(t => t.type === 'Income').reduce((s, t) => s + t.amount, 0);
  const totalExpenses = monthTxs.filter(t => t.type === 'Expense').reduce((s, t) => s + t.amount, 0);
  const netSavings = totalIncome - totalExpenses;
  const savingsPct = totalIncome > 0 ? (netSavings / totalIncome) * 100 : 0;

  // Group by Advisor Category
  const catSummaryMap = new Map<string, { sum: number; count: number; type: string }>();
  monthTxs.forEach(t => {
    const cat = t.advisor_category || 'שונות';
    const cur = catSummaryMap.get(cat) || { sum: 0, count: 0, type: t.type };
    cur.sum += t.amount;
    cur.count += 1;
    catSummaryMap.set(cat, cur);
  });

  const safeCell = (val: any): string => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    return /^\s*[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  };

  // 1. Prepare Summary Sheet Data
  const summarySheetName = advisor.summarySheetName || 'ריכוז תקציב חודשי';
  const summaryRows: any[][] = [
    ['דוח פיננסי חודשי - ליווי יועץ', '', '', '', ''],
    ['יועץ פיננסי:', safeCell(advisor.name), 'קוד יועץ:', safeCell(advisor.advisorCode), ''],
    ['שם הלקוח:', safeCell(clientName), 'תקופת דוח:', `${hebrewMonth} ${curYear}`, 'תאריך הפקה: ' + new Date().toLocaleDateString('he-IL')],
    [],
    ['מדדים מרכזיים לחודש זה', '', '', '', ''],
    ['סך כל ההכנסות', totalIncome, 'ש"ח', 'יחס חיסכון / גירעון:', savingsPct.toFixed(1) + '%'],
    ['סך כל ההוצאות', totalExpenses, 'ש"ח', 'מאזן חודשי נטו:', netSavings],
    ['סטטוס תקציב', netSavings >= 0 ? 'עודף תקציבי חיובי ✨' : 'גירעון חודשי לבחינה ⚠️', '', '', ''],
    [],
    ['פילוח הוצאות והכנסות לפי קטגוריות היועץ', '', '', '', ''],
    ['קטגוריה', 'סוג', 'סכום (ש"ח)', 'אחוז מהסך הכולל', 'מספר תנועות']
  ];

  const sortedCats = Array.from(catSummaryMap.entries()).sort((a, b) => b[1].sum - a[1].sum);
  sortedCats.forEach(([cat, data]) => {
    const denominator = data.type === 'Income' ? totalIncome : totalExpenses;
    const pctStr = denominator > 0 ? ((data.sum / denominator) * 100).toFixed(1) + '%' : '0%';
    summaryRows.push([
      safeCell(cat),
      data.type === 'Income' ? 'הכנסה' : 'הוצאה',
      data.sum,
      pctStr,
      data.count
    ]);
  });

  // 2. Prepare Transactions Sheet Data
  const dataSheetName = advisor.dataSheetName || 'פירוט תנועות';
  const txHeaders = [
    'תאריך',
    'סוג תנועה',
    'קטגוריה (היועץ)',
    'קטגוריה מקורית',
    'בית עסק / תיאור',
    'סכום (ש"ח)',
    'אמצעי תשלום',
    'כרטיס / זיהוי',
    'קביעות / משתנה',
    'הערות'
  ];

  const txDataRows: any[][] = [
    txHeaders,
    ...monthTxs.map(t => [
      safeCell(t.date),
      t.type === 'Income' ? 'הכנסה' : 'הוצאה',
      safeCell(t.advisor_category),
      safeCell(t.original_category),
      safeCell(t.description || ''),
      t.amount,
      safeCell(t.payment_method_label || ''),
      safeCell(t.external_id || ''),
      t.variability === 'Fixed' ? 'קבועה' : 'משתנה',
      safeCell(t.notes || '')
    ])
  ];

  // 3. Prepare Budgets Sheet Data (if available)
  const budgetRows: any[][] = [
    ['קטגוריה', 'תקציב יעד (ש"ח)', 'ביצוע בפועל (ש"ח)', 'הפרש', 'ניצול %'],
    ...(budgets || []).map(b => {
      const actual = catSummaryMap.get(b.category)?.sum || 0;
      const diff = b.limit - actual;
      const pct = b.limit > 0 ? ((actual / b.limit) * 100).toFixed(1) + '%' : '0%';
      return [safeCell(b.category), b.limit, actual, diff, pct];
    })
  ];

  // Attach sheets to workbook
  const summaryWs = XLSX.utils.aoa_to_sheet(summaryRows);
  const txWs = XLSX.utils.aoa_to_sheet(txDataRows);
  const budgetWs = XLSX.utils.aoa_to_sheet(budgetRows);

  // Set RTL flag on worksheets
  summaryWs['!views'] = [{ rightToLeft: true }];
  txWs['!views'] = [{ rightToLeft: true }];
  budgetWs['!views'] = [{ rightToLeft: true }];

  // Auto-width columns
  summaryWs['!cols'] = [{ wch: 26 }, { wch: 18 }, { wch: 16 }, { wch: 22 }, { wch: 16 }];
  txWs['!cols'] = [{ wch: 12 }, { wch: 10 }, { wch: 22 }, { wch: 20 }, { wch: 24 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 25 }];
  budgetWs['!cols'] = [{ wch: 22 }, { wch: 16 }, { wch: 18 }, { wch: 14 }, { wch: 12 }];

  // In custom template, replace or append
  if (wb.SheetNames.includes(summarySheetName)) {
    wb.Sheets[summarySheetName] = summaryWs;
  } else {
    XLSX.utils.book_append_sheet(wb, summaryWs, summarySheetName);
  }

  if (wb.SheetNames.includes(dataSheetName)) {
    wb.Sheets[dataSheetName] = txWs;
  } else {
    XLSX.utils.book_append_sheet(wb, txWs, dataSheetName);
  }

  if (budgets && budgets.length > 0) {
    const budgetSheetName = 'תקציב מול ביצוע';
    if (wb.SheetNames.includes(budgetSheetName)) {
      wb.Sheets[budgetSheetName] = budgetWs;
    } else {
      XLSX.utils.book_append_sheet(wb, budgetWs, budgetSheetName);
    }
  }

  // 4. Generate final XLSX binary and trigger download
  const safeAdvisorName = advisor.name.replace(/[/\\?%*:|"<>]/g, '_');
  const safeClientName = clientName.replace(/[/\\?%*:|"<>]/g, '_');
  const fileName = `דוח_פיננסי_${safeAdvisorName}_${safeClientName}_${hebrewMonth}_${curYear}.xlsx`;

  XLSX.writeFile(wb, fileName);

  return {
    success: true,
    fileName,
    advisorName: advisor.name
  };
}

/**
 * Creates a pre-filled WhatsApp share link to send the report / status to the advisor
 */
export function buildAdvisorWhatsAppShareLink(
  advisorPhone: string,
  clientName: string,
  monthName: string,
  year: number,
  totalIncome: number,
  totalExpenses: number,
  netSavings: number
): string {
  const cleanPhone = advisorPhone.replace(/[^0-9]/g, '');
  const formattedPhone = cleanPhone.startsWith('0') ? '972' + cleanPhone.slice(1) : cleanPhone;
  
  const text = 
`שלום, כאן ${clientName}!
הפקתי את הדוח הפיננסי החודשי שלי מ-Cal2Save לחודש ${monthName} ${year}:
📈 סך הכנסות: ₪${totalIncome.toLocaleString()}
📉 סך הוצאות: ₪${totalExpenses.toLocaleString()}
⚖️ מאזן חודשי: ₪${netSavings.toLocaleString()}

קובץ האקסל המותאם בפורמט שלך מוכן ונשלח במקביל. אשמח לעבור עליו יחד בפגישה הקרובה!`;

  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(text)}`;
}
