/**
 * Google Sheets Synchronization Service for Cal2Save
 * Implements CalToSave V3 Dashboard Integration Specification v1.0
 */

import JSZip from 'jszip';
import {
  transformTransactionToContract,
  contractTransactionToRow,
  transformBudgetToContract,
  contractBudgetToRow,
  transformGoalToContract,
  contractGoalToRow,
  DATA_COLUMNS_HEADER,
  BUDGETS_COLUMNS_HEADER,
  GOALS_COLUMNS_HEADER,
  INCOME_TYPES,
  EXPENSE_CATEGORIES,
  MOVEMENT_TYPES,
  PAYMENT_METHODS,
  ContractTransaction,
  ContractBudget,
  ContractGoal
} from './googleSheetsContract';

export const C2S_GSHEET_WEBHOOK_URL_KEY = 'c2s_gsheet_webhook_url';
export const C2S_GSHEET_AUTO_SYNC_KEY = 'c2s_gsheet_auto_sync';
export const C2S_GSHEET_LAST_SYNC_KEY = 'c2s_gsheet_last_sync';
export const C2S_GSHEET_LAST_STATUS_KEY = 'c2s_gsheet_last_status';

export interface GSheetSettings {
  webhookUrl: string;
  autoSync: boolean;
  lastSyncTime: string | null;
  lastStatus: string | null;
  isConnected: boolean;
}

export const DEFAULT_GSHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbzWCqJrCcvqwFbqs27flByJ0yH6eY1GW0sARAxaqOdWMT57b5FSbLKIeuF_KXDb3EYE/exec';

export function getGSheetSettings(): GSheetSettings {
  if (typeof window === 'undefined') {
    return {
      webhookUrl: DEFAULT_GSHEET_WEBHOOK_URL,
      autoSync: true,
      lastSyncTime: null,
      lastStatus: null,
      isConnected: true
    };
  }

  const storedUrl = localStorage.getItem(C2S_GSHEET_WEBHOOK_URL_KEY);
  const webhookUrl = (storedUrl !== null ? storedUrl : DEFAULT_GSHEET_WEBHOOK_URL).trim();
  
  const storedAutoSync = localStorage.getItem(C2S_GSHEET_AUTO_SYNC_KEY);
  // Default to true if not explicitly set to false
  const autoSync = storedAutoSync !== null ? storedAutoSync === 'true' : true;

  const lastSyncTime = localStorage.getItem(C2S_GSHEET_LAST_SYNC_KEY) || null;
  const lastStatus = localStorage.getItem(C2S_GSHEET_LAST_STATUS_KEY) || null;

  return {
    webhookUrl,
    autoSync,
    lastSyncTime,
    lastStatus,
    isConnected: Boolean(webhookUrl && webhookUrl.startsWith('https://script.google.com'))
  };
}

export function saveGSheetSettings(settings: Partial<GSheetSettings>): void {
  if (typeof window === 'undefined') return;

  if (settings.webhookUrl !== undefined) {
    localStorage.setItem(C2S_GSHEET_WEBHOOK_URL_KEY, settings.webhookUrl.trim());
  }
  if (settings.autoSync !== undefined) {
    localStorage.setItem(C2S_GSHEET_AUTO_SYNC_KEY, settings.autoSync ? 'true' : 'false');
  }
  if (settings.lastSyncTime !== undefined) {
    if (settings.lastSyncTime) {
      localStorage.setItem(C2S_GSHEET_LAST_SYNC_KEY, settings.lastSyncTime);
    } else {
      localStorage.removeItem(C2S_GSHEET_LAST_SYNC_KEY);
    }
  }
  if (settings.lastStatus !== undefined) {
    if (settings.lastStatus) {
      localStorage.setItem(C2S_GSHEET_LAST_STATUS_KEY, settings.lastStatus);
    } else {
      localStorage.removeItem(C2S_GSHEET_LAST_STATUS_KEY);
    }
  }
}

/**
 * Tests connection to the Google Apps Script Webhook
 */
export async function testWebhookConnection(url: string): Promise<{ success: boolean; message: string }> {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl) {
    return { success: false, message: 'נא להזין כתובת Web App של Google Apps Script' };
  }
  if (!cleanUrl.startsWith('https://script.google.com')) {
    return { success: false, message: 'כתובת ה-URL חייבת להתחיל ב-https://script.google.com' };
  }

  try {
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'test_connection' })
    });

    const data = await res.json();
    if (data && data.success) {
      saveGSheetSettings({ lastStatus: 'מחובר ותקין', isConnected: true });
      return { success: true, message: data.message || 'החיבור ל-Google Sheets אומת בהצלחה!' };
    } else {
      return { success: false, message: data?.message || 'התקבלה תשובת שגיאה מ-Google Sheets' };
    }
  } catch (err: any) {
    // Note: Google Apps Script Web Apps often redirect; browser fetch might encounter CORS if not text/plain
    console.warn('Test connection error:', err);
    return {
      success: false,
      message: 'לא ניתן לתקשר עם הקישור. ודא שפרסת את ה-Apps Script כ-"Web App" עם גישה ל-"Anyone" (כל אחד).'
    };
  }
}

/**
 * Performs full idempotent sync of all transactions, budgets, and goals to Google Sheets V3
 */
export async function syncAllToGoogleSheets(
  transactions: any[],
  budgets: { category: string; limit: number }[],
  goals: any[],
  shifts: any[] = [],
  customUrl?: string
): Promise<{ success: boolean; message: string; details?: any }> {
  const settings = getGSheetSettings();
  const url = (customUrl || settings.webhookUrl || '').trim();

  if (!url) {
    return { success: false, message: 'לא הוגדר קישור Webhook ל-Google Sheets. נא לחבר גיליון בהגדרות.' };
  }

  // 1. Prepare Contract Transactions
  const contractTxs: ContractTransaction[] = (transactions || []).map(tx => {
    const relatedShift = shifts.find(s => s.date === tx.date && tx.category?.includes('משמרת'));
    return transformTransactionToContract(tx, relatedShift);
  });

  // 2. Prepare Contract Budgets for current & upcoming months
  const now = new Date();
  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const contractBudgets: ContractBudget[] = (budgets || []).map(b =>
    transformBudgetToContract(b, currentMonthStr)
  );

  // 3. Prepare Contract Goals
  const contractGoals: ContractGoal[] = (goals || []).map(g =>
    transformGoalToContract(g)
  );

  // Build rows payloads
  const txRows = contractTxs.map(ct => contractTransactionToRow(ct));
  const budgetRows = contractBudgets.map(cb => contractBudgetToRow(cb));
  const goalRows = contractGoals.map(cg => contractGoalToRow(cg));

  const payload = {
    action: 'sync_all',
    transactions: txRows,
    budgets: budgetRows,
    goals: goalRows,
    clientTime: new Date().toISOString()
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (data && data.success) {
      const timestamp = new Date().toLocaleString('he-IL');
      saveGSheetSettings({
        lastSyncTime: timestamp,
        lastStatus: `סונכרנו בהצלחה ${contractTxs.length} עסקאות`
      });
      return {
        success: true,
        message: `הסנכרון ל-Google Sheets הושלם בהצלחה! (${contractTxs.length} עסקאות, ${contractBudgets.length} תקציבים, ${contractGoals.length} יעדים)`,
        details: data
      };
    } else {
      return {
        success: false,
        message: data?.message || 'שגיאה בסנכרון ל-Google Sheets'
      };
    }
  } catch (err: any) {
    console.error('Error in syncAllToGoogleSheets:', err);
    return {
      success: false,
      message: 'שגיאת תקשורת מול ה-Webhook של Google Sheets. ודא שהסקריפט מוגדר כ-Web App נגיש.'
    };
  }
}

/**
 * Triggers creation/refresh of the Analytics Dashboard in Google Sheets
 */
export async function requestBuildAnalyticsDashboard(url?: string): Promise<{ success: boolean; message: string }> {
  const targetUrl = (url || getGSheetSettings().webhookUrl || '').trim();
  if (!targetUrl) {
    return { success: false, message: 'נא להזין כתובת Webhook של Google Sheets' };
  }

  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'build_dashboard' })
    });
    const data = await res.json();
    return {
      success: Boolean(data?.success),
      message: data?.message || (data?.success ? 'לוח הניתוח נוצר בהצלחה ב-Google Sheets!' : 'שגיאה ביצירת לוח הניתוח')
    };
  } catch (err: any) {
    console.error('requestBuildAnalyticsDashboard error:', err);
    return {
      success: false,
      message: 'שגיאת תקשורת מול ה-Webhook. ודא שהעדכנת את הסקריפט לגרסה החדשה ב-Google Sheets.'
    };
  }
}

/**
 * Syncs a single transaction in real-time (for Auto-Sync mode)
 */
export async function syncSingleTransaction(
  appTx: any,
  action: 'upsert' | 'delete',
  shifts: any[] = []
): Promise<boolean> {
  const settings = getGSheetSettings();
  if (!settings.isConnected || !settings.autoSync || !settings.webhookUrl) {
    return false;
  }

  try {
    let payload: any;
    if (action === 'upsert') {
      const relatedShift = shifts.find(s => s.date === appTx.date);
      const contractTx = transformTransactionToContract(appTx, relatedShift);
      payload = {
        action: 'upsert_transaction',
        transaction: contractTransactionToRow(contractTx)
      };
    } else {
      payload = {
        action: 'delete_transaction',
        transaction_id: String(appTx.id)
      };
    }

    await fetch(settings.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });

    saveGSheetSettings({ lastSyncTime: new Date().toLocaleString('he-IL') });
    return true;
  } catch (err) {
    console.warn('Real-time single transaction sync error:', err);
    return false;
  }
}

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel Injection) on untrusted text cells
 */
function sanitizeSpreadsheetCell(val: any): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '';
  let str = String(val);
  // Neutralize values beginning with formula/macro trigger characters (=, +, -, @, tab, CR)
  if (/^\s*[=+\-@\t\r]/.test(str) && !/^-?\d+(\.\d+)?$/.test(str.trim())) {
    str = `'${str}`;
  }
  return str;
}

/**
 * Generates and downloads a clean UTF-8 CSV strictly matching the 16-column DATA sheet
 */
export function exportToGoogleSheetsCSV(transactions: any[], shifts: any[] = []): void {
  const contractTxs = (transactions || []).map(tx => {
    const relatedShift = shifts.find(s => s.date === tx.date);
    return transformTransactionToContract(tx, relatedShift);
  });

  const rows = contractTxs.map(ct => contractTransactionToRow(ct));

  // Build CSV content with BOM for Hebrew Excel support
  let csvContent = '\uFEFF';
  csvContent += DATA_COLUMNS_HEADER.join(',') + '\r\n';

  rows.forEach(row => {
    const escapedRow = row.map(val => {
      const str = sanitizeSpreadsheetCell(val);
      if (!str) return '';
      if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    });
    csvContent += escapedRow.join(',') + '\r\n';
  });

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `CalToSave_V3_DATA_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Converts a JS Date, timestamp, or date string to an Excel serial number.
 * Excel day 1 is 1900-01-01, with base date 1899-12-30 UTC.
 */
function dateToExcelSerial(d: string | Date | number | null | undefined): number | null {
  if (!d) return null;
  const dt = typeof d === 'string' || typeof d === 'number' ? new Date(d) : d;
  if (isNaN(dt.getTime())) return null;
  const excelEpoch = Date.UTC(1899, 11, 30);
  const dtUtc = Date.UTC(
    dt.getFullYear(),
    dt.getMonth(),
    dt.getDate(),
    dt.getHours(),
    dt.getMinutes(),
    dt.getSeconds()
  );
  return (dtUtc - excelEpoch) / 86400000;
}

/**
 * Escapes characters for safe inclusion in OpenXML strings
 */
function escapeXml(unsafe: string | null | undefined): string {
  if (!unsafe) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Replaces rows 2+ inside a worksheet's <sheetData> while preserving row 1 (headers)
 */
function replaceSheetRows(sheetXml: string, newRowsXml: string): string {
  const sheetDataMatch = sheetXml.match(/(<sheetData[^>]*>)([\s\S]*?)(<\/sheetData>)/);
  if (!sheetDataMatch) return sheetXml;
  const startTag = sheetDataMatch[1];
  const innerContent = sheetDataMatch[2];
  const endTag = sheetDataMatch[3];

  // Extract row 1 (headers)
  const r1Match = innerContent.match(/(<row r="1"[\s\S]*?<\/row>)/);
  const row1Xml = r1Match ? r1Match[1] : '';

  return sheetXml.replace(
    sheetDataMatch[0],
    `${startTag}${row1Xml}${newRowsXml}${endTag}`
  );
}

/**
 * Updates or clears a cell value in an OpenXML worksheet XML string.
 * Supports numbers, date serials, and inlineStr text.
 */
function updateCellInXml(
  xml: string,
  cellRef: string,
  val: string | number | null | undefined,
  isInlineStr = false
): string {
  const pattern = new RegExp(`(<c r="${cellRef}"[^>]*>)(?:<v>[^<]*<\\/v>|<is><t>[^<]*<\\/t><\\/is>)?(<\\/c>)`);
  if (!pattern.test(xml)) {
    return xml;
  }
  if (val === null || val === undefined || val === '') {
    // Clear cell content
    return xml.replace(pattern, (match, tag, close) => {
      let cleanTag = tag.replace(/\s*t="[^"]*"/, '');
      return `${cleanTag}${close}`;
    });
  }
  if (isInlineStr) {
    return xml.replace(pattern, (match, tag, close) => {
      let newTag = tag;
      if (newTag.includes('t=')) {
        newTag = newTag.replace(/t="[^"]*"/, 't="inlineStr"');
      } else {
        newTag = newTag.slice(0, -1) + ' t="inlineStr">';
      }
      return `${newTag}<is><t>${escapeXml(String(val))}</t></is>${close}`;
    });
  } else {
    return xml.replace(pattern, (match, tag, close) => {
      let newTag = tag.replace(/\s*t="[^"]*"/, '');
      return `${newTag}<v>${Number(val) || 0}</v>${close}`;
    });
  }
}

/**
 * Formats a number with thousands separators for Hebrew display
 */
function formatIls(num: number): string {
  return Math.round(num).toLocaleString('he-IL');
}

/**
 * Resolves category display label in Hebrew
 */
function getCategoryDisplayLabel(categoryId: string, customCategories: any[] = []): string {
  const exp = EXPENSE_CATEGORIES.find(c => c.id === categoryId);
  if (exp) return exp.label;
  const inc = INCOME_TYPES.find(c => c.id === categoryId);
  if (inc) return inc.label;
  const custom = (customCategories || []).find(c => c.id === categoryId || c.name === categoryId);
  if (custom) return custom.name;
  return categoryId;
}

/**
 * Resolves payment method display label in Hebrew
 */
function getPaymentDisplayLabel(paymentMethodId: string): string {
  const pm = PAYMENT_METHODS.find(p => p.id === paymentMethodId);
  return pm ? pm.label : paymentMethodId;
}

/**
 * Generates and downloads the complete CalToSave V3 Master Excel Workbook (.xlsx)
 * Preserves 100% of formatting, formulas, charts, RTL, and dashboard visuals
 * by updating the OpenXML layers in-place inside CalToSave_V3_Master_Template.xlsx.
 * 
 * Synchronizes:
 * - DATA (16 columns with all user transactions)
 * - Budgets (6 columns with all budgets)
 * - Goals (10 columns with all goals)
 * - Lists (Standard and custom categories)
 * - Monthly View (Full dashboard calculations, totals, category table, highlights, budgets vs actual, and transactions)
 * - Dashboard Data (Summary metrics, category sums for pie chart, and 3-month bar chart comparison)
 */
export async function exportFullWorkbookExcel(
  transactions: any[],
  budgets: { category: string; limit: number }[] = [],
  goals: any[] = [],
  shifts: any[] = [],
  selectedDate?: Date | string,
  customCategories: any[] = []
): Promise<void> {
  // 1. Load the Master Template as ArrayBuffer
  let arrayBuffer: ArrayBuffer;
  if (typeof window === 'undefined') {
    const fs = await import('fs');
    const path = await import('path');
    const filePath = path.join(process.cwd(), 'public', 'templates', 'CalToSave_V3_Master_Template.xlsx');
    const buffer = fs.readFileSync(filePath);
    arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  } else {
    const response = await fetch('/templates/CalToSave_V3_Master_Template.xlsx');
    if (!response.ok) {
      throw new Error('לא ניתן היה לטעון את תבנית המאסטר (CalToSave_V3_Master_Template.xlsx)');
    }
    arrayBuffer = await response.arrayBuffer();
  }

  // 2. Load zip archive
  const zip = await JSZip.loadAsync(arrayBuffer);

  // 3. Resolve active month and comparison months
  let activeDate = new Date();
  if (selectedDate) {
    const parsed = new Date(selectedDate);
    if (!isNaN(parsed.getTime())) {
      activeDate = parsed;
    }
  }

  const curYear = activeDate.getFullYear();
  const curMonth = activeDate.getMonth();

  // Active month serial at noon UTC for cell A3
  const activeMonthUtc = new Date(Date.UTC(curYear, curMonth, 1, 12, 0, 0));
  const activeMonthSerial = dateToExcelSerial(activeMonthUtc) || 46296.5;
  const currentMonthStr = `${curYear}-${String(curMonth + 1).padStart(2, '0')}`;

  const monthNamesHe = [
    'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
    'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'
  ];
  const hebrewMonth = monthNamesHe[curMonth] || `${curMonth + 1}`;
  const prevMonthName = monthNamesHe[(curMonth + 11) % 12];

  // Boundaries
  const monthStartUtc = new Date(Date.UTC(curYear, curMonth, 1, 0, 0, 0));
  const monthEndUtc = new Date(Date.UTC(curYear, curMonth + 1, 0, 23, 59, 59, 999));
  const prevMonthStartUtc = new Date(Date.UTC(curYear, curMonth - 1, 1, 0, 0, 0));
  const prevMonthEndUtc = new Date(Date.UTC(curYear, curMonth, 0, 23, 59, 59, 999));
  const twoMonthsAgoStartUtc = new Date(Date.UTC(curYear, curMonth - 2, 1, 0, 0, 0));
  const twoMonthsAgoEndUtc = new Date(Date.UTC(curYear, curMonth - 1, 0, 23, 59, 59, 999));

  // 4. Transform and Deduplicate Transactions
  const txMap = new Map<string, ContractTransaction>();
  (transactions || []).forEach(tx => {
    const relatedShift = (shifts || []).find(s => s.date === tx.date && tx.category?.includes('משמרת'));
    const ct = transformTransactionToContract(tx, relatedShift);
    if (ct.transaction_id) {
      txMap.set(ct.transaction_id, ct);
    }
  });

  const allContractTxs = Array.from(txMap.values());
  // Sort chronologically ascending
  allContractTxs.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  // Filter by months
  const isDateInSpan = (dateStr: string, start: Date, end: Date) => {
    const t = new Date(dateStr).getTime();
    return t >= start.getTime() && t <= end.getTime();
  };

  const monthTxs = allContractTxs.filter(t => isDateInSpan(t.date, monthStartUtc, monthEndUtc));
  const prevMonthTxs = allContractTxs.filter(t => isDateInSpan(t.date, prevMonthStartUtc, prevMonthEndUtc));
  const twoMonthsAgoTxs = allContractTxs.filter(t => isDateInSpan(t.date, twoMonthsAgoStartUtc, twoMonthsAgoEndUtc));

  // Calculate totals for active month
  const totalIncome = monthTxs.filter(t => t.type === 'Income').reduce((s, t) => s + t.amount, 0);
  const totalExpenses = monthTxs.filter(t => t.type === 'Expense').reduce((s, t) => s + t.amount, 0);
  const netSavings = totalIncome - totalExpenses;
  const savingsRate = totalIncome > 0 ? Math.max(0, netSavings / totalIncome) : 0;

  // Fixed vs Variable
  const fixedIncomes = monthTxs.filter(t => t.type === 'Income' && t.variability === 'Fixed');
  const varIncomes = monthTxs.filter(t => t.type === 'Income' && t.variability === 'Variable');
  const fixedExpenses = monthTxs.filter(t => t.type === 'Expense' && t.variability === 'Fixed');
  const varExpenses = monthTxs.filter(t => t.type === 'Expense' && t.variability === 'Variable');

  const totalFixedIncome = fixedIncomes.reduce((s, t) => s + t.amount, 0);
  const totalVarIncome = varIncomes.reduce((s, t) => s + t.amount, 0);
  const totalFixedExpenses = fixedExpenses.reduce((s, t) => s + t.amount, 0);
  const totalVarExpenses = varExpenses.reduce((s, t) => s + t.amount, 0);

  // Group Expenses by Category
  const categoryIds = new Set<string>();
  monthTxs.forEach(t => { if (t.type === 'Expense') categoryIds.add(t.category_id); });
  prevMonthTxs.forEach(t => { if (t.type === 'Expense') categoryIds.add(t.category_id); });
  twoMonthsAgoTxs.forEach(t => { if (t.type === 'Expense') categoryIds.add(t.category_id); });

  interface CategoryStats {
    id: string;
    label: string;
    thisMonthSum: number;
    prevMonthSum: number;
    twoMonthsAgoSum: number;
    txCount: number;
    pct: number;
    changeStr: string;
  }

  const categoryStatsList: CategoryStats[] = Array.from(categoryIds).map(catId => {
    const thisMonthSum = monthTxs.filter(t => t.type === 'Expense' && t.category_id === catId).reduce((s, t) => s + t.amount, 0);
    const prevMonthSum = prevMonthTxs.filter(t => t.type === 'Expense' && t.category_id === catId).reduce((s, t) => s + t.amount, 0);
    const twoMonthsAgoSum = twoMonthsAgoTxs.filter(t => t.type === 'Expense' && t.category_id === catId).reduce((s, t) => s + t.amount, 0);
    const txCount = monthTxs.filter(t => t.type === 'Expense' && t.category_id === catId).length;
    const pct = totalExpenses > 0 ? thisMonthSum / totalExpenses : 0;

    let changeStr = '—';
    if (prevMonthSum === 0 && thisMonthSum > 0) {
      changeStr = 'חדש';
    } else if (thisMonthSum > prevMonthSum) {
      changeStr = `▲ ₪${formatIls(thisMonthSum - prevMonthSum)}`;
    } else if (thisMonthSum < prevMonthSum) {
      changeStr = `▼ ₪${formatIls(prevMonthSum - thisMonthSum)}`;
    }

    return {
      id: catId,
      label: getCategoryDisplayLabel(catId, customCategories),
      thisMonthSum,
      prevMonthSum,
      twoMonthsAgoSum,
      txCount,
      pct,
      changeStr
    };
  });

  // Sort categories by thisMonthSum descending
  categoryStatsList.sort((a, b) => b.thisMonthSum - a.thisMonthSum);

  // Highlights ("מה השתנה החודש?")
  const activeExpenseCategories = categoryStatsList.filter(c => c.thisMonthSum > 0);
  const topCategory = activeExpenseCategories[0];
  const topIncrease = categoryStatsList
    .filter(c => c.thisMonthSum > c.prevMonthSum && c.prevMonthSum > 0)
    .sort((a, b) => (b.thisMonthSum - b.prevMonthSum) - (a.thisMonthSum - a.prevMonthSum))[0];
  const topDecrease = categoryStatsList
    .filter(c => c.thisMonthSum < c.prevMonthSum)
    .sort((a, b) => (b.prevMonthSum - b.thisMonthSum) - (a.prevMonthSum - a.thisMonthSum))[0];

  const highestExpenseTx = monthTxs
    .filter(t => t.type === 'Expense')
    .sort((a, b) => b.amount - a.amount)[0];

  // 5. Populate DATA Sheet (xl/worksheets/sheet3.xml)
  let txRowsXml = '';
  allContractTxs.forEach((ct, index) => {
    const r = index + 2;
    const dateSerial = dateToExcelSerial(ct.date) || 46000;
    const createdSerial = dateToExcelSerial(ct.created_at);
    const updatedSerial = dateToExcelSerial(ct.updated_at);

    let row = `<row r="${r}">`;
    row += `<c r="A${r}" s="4" t="inlineStr"><is><t>${escapeXml(ct.transaction_id)}</t></is></c>`;
    row += `<c r="B${r}" s="5"><v>${dateSerial}</v></c>`;
    row += `<c r="C${r}" s="4" t="inlineStr"><is><t>${escapeXml(ct.type)}</t></is></c>`;
    row += `<c r="D${r}" s="4" t="inlineStr"><is><t>${escapeXml(ct.variability)}</t></is></c>`;
    row += `<c r="E${r}" s="4" t="inlineStr"><is><t>${escapeXml(ct.category_id)}</t></is></c>`;
    row += `<c r="F${r}" s="4" t="inlineStr"><is><t>${escapeXml(ct.payment_method_id)}</t></is></c>`;
    row += `<c r="G${r}" s="8" t="inlineStr"><is><t>${escapeXml(ct.description)}</t></is></c>`;
    row += `<c r="H${r}" s="9"><v>${ct.amount}</v></c>`;
    row += `<c r="I${r}" s="4" t="inlineStr"><is><t>${escapeXml(ct.currency || 'ILS')}</t></is></c>`;
    row += `<c r="J${r}" s="8" t="inlineStr"><is><t>${escapeXml(ct.notes)}</t></is></c>`;
    row += ct.hourly_rate !== null ? `<c r="K${r}" s="10"><v>${ct.hourly_rate}</v></c>` : `<c r="K${r}" s="10"/>`;
    row += ct.hours !== null ? `<c r="L${r}" s="10"><v>${ct.hours}</v></c>` : `<c r="L${r}" s="10"/>`;
    row += `<c r="M${r}" s="4" t="inlineStr"><is><t>${escapeXml(ct.source || 'app')}</t></is></c>`;
    row += ct.external_id ? `<c r="N${r}" s="10" t="inlineStr"><is><t>${escapeXml(ct.external_id)}</t></is></c>` : `<c r="N${r}" s="10"/>`;
    row += createdSerial ? `<c r="O${r}" s="11"><v>${createdSerial}</v></c>` : `<c r="O${r}" s="11"/>`;
    row += updatedSerial ? `<c r="P${r}" s="11"><v>${updatedSerial}</v></c>` : `<c r="P${r}" s="11"/>`;
    row += `</row>`;
    txRowsXml += row;
  });

  const sheet3File = zip.file('xl/worksheets/sheet3.xml');
  if (sheet3File) {
    const sheet3Old = await sheet3File.async('text');
    zip.file('xl/worksheets/sheet3.xml', replaceSheetRows(sheet3Old, txRowsXml));
  }

  // 6. Populate Budgets Sheet (xl/worksheets/sheet7.xml)
  const monthStartSerial = dateToExcelSerial(new Date(Date.UTC(curYear, curMonth, 1))) || 46266;
  const budgetMap = new Map<string, ContractBudget>();
  (budgets || []).forEach(b => {
    const cb = transformBudgetToContract(b, currentMonthStr);
    if (cb.budget_id) budgetMap.set(cb.budget_id, cb);
  });
  const uniqueBudgets = Array.from(budgetMap.values());

  let budgetRowsXml = '';
  uniqueBudgets.forEach((b, index) => {
    const r = index + 2;
    const createdSerial = dateToExcelSerial(b.created_at);
    const updatedSerial = dateToExcelSerial(b.updated_at);

    let row = `<row r="${r}">`;
    row += `<c r="A${r}" s="39" t="inlineStr"><is><t>${escapeXml(b.budget_id)}</t></is></c>`;
    row += `<c r="B${r}" s="186"><v>${monthStartSerial}</v></c>`;
    row += `<c r="C${r}" s="39" t="inlineStr"><is><t>${escapeXml(b.category_id)}</t></is></c>`;
    row += `<c r="D${r}" s="44"><v>${b.budget_amount}</v></c>`;
    row += createdSerial ? `<c r="E${r}" s="187"><v>${createdSerial}</v></c>` : `<c r="E${r}" s="187"/>`;
    row += updatedSerial ? `<c r="F${r}" s="48"><v>${updatedSerial}</v></c>` : `<c r="F${r}" s="48"/>`;
    row += `</row>`;
    budgetRowsXml += row;
  });

  const sheet7File = zip.file('xl/worksheets/sheet7.xml');
  if (sheet7File) {
    const sheet7Old = await sheet7File.async('text');
    zip.file('xl/worksheets/sheet7.xml', replaceSheetRows(sheet7Old, budgetRowsXml));
  }

  // 7. Populate Goals Sheet (xl/worksheets/sheet6.xml)
  const goalMap = new Map<string, ContractGoal>();
  (goals || []).forEach(g => {
    const cg = transformGoalToContract(g);
    if (cg.goal_id) goalMap.set(cg.goal_id, cg);
  });
  const uniqueGoals = Array.from(goalMap.values());

  let goalRowsXml = '';
  uniqueGoals.forEach((g, index) => {
    const r = index + 2;
    const targetSerial = g.target_date ? dateToExcelSerial(g.target_date) : null;
    const createdSerial = dateToExcelSerial(g.created_at);
    const updatedSerial = dateToExcelSerial(g.updated_at);

    let row = `<row r="${r}">`;
    row += `<c r="A${r}" s="39" t="inlineStr"><is><t>${escapeXml(g.goal_id)}</t></is></c>`;
    row += `<c r="B${r}" s="40" t="inlineStr"><is><t>${escapeXml(g.goal_icon)}</t></is></c>`;
    row += `<c r="C${r}" s="42" t="inlineStr"><is><t>${escapeXml(g.goal_name)}</t></is></c>`;
    row += `<c r="D${r}" s="44"><v>${g.target_amount}</v></c>`;
    row += `<c r="E${r}" s="44"><v>${g.saved_amount}</v></c>`;
    row += targetSerial ? `<c r="F${r}" s="45"><v>${targetSerial}</v></c>` : `<c r="F${r}" s="45"/>`;
    row += `<c r="G${r}" s="40" t="inlineStr"><is><t>${escapeXml(g.status)}</t></is></c>`;
    row += `<c r="H${r}" s="39" t="b"><v>${g.is_primary ? 1 : 0}</v></c>`;
    row += createdSerial ? `<c r="I${r}" s="47"><v>${createdSerial}</v></c>` : `<c r="I${r}" s="47"/>`;
    row += updatedSerial ? `<c r="J${r}" s="48"><v>${updatedSerial}</v></c>` : `<c r="J${r}" s="48"/>`;
    row += `</row>`;
    goalRowsXml += row;
  });

  const sheet6File = zip.file('xl/worksheets/sheet6.xml');
  if (sheet6File) {
    const sheet6Old = await sheet6File.async('text');
    zip.file('xl/worksheets/sheet6.xml', replaceSheetRows(sheet6Old, goalRowsXml));
  }

  // 8. Populate Monthly View (xl/worksheets/sheet1.xml)
  const sheet1File = zip.file('xl/worksheets/sheet1.xml');
  if (sheet1File) {
    let sheet1Xml = await sheet1File.async('text');

    // A3: Active Month Date
    sheet1Xml = sheet1Xml.replace(/(<c r="A3"[^>]*>)(?:<v>[^<]*<\/v>)?(<\/c>)/, `$1<v>${activeMonthSerial}</v>$2`);

    // Row 7: Summary Metrics
    sheet1Xml = updateCellInXml(sheet1Xml, 'A7', totalIncome);
    sheet1Xml = updateCellInXml(sheet1Xml, 'G7', totalExpenses);
    sheet1Xml = updateCellInXml(sheet1Xml, 'M7', netSavings);
    sheet1Xml = updateCellInXml(sheet1Xml, 'S7', savingsRate);

    // Incomes (Rows 16-19)
    if (fixedIncomes.length === 0) {
      sheet1Xml = updateCellInXml(sheet1Xml, 'A16', 'אין הכנסות קבועות החודש', true);
      sheet1Xml = updateCellInXml(sheet1Xml, 'H16', '');
      sheet1Xml = updateCellInXml(sheet1Xml, 'A17', '');
      sheet1Xml = updateCellInXml(sheet1Xml, 'H17', '');
      sheet1Xml = updateCellInXml(sheet1Xml, 'A18', '');
      sheet1Xml = updateCellInXml(sheet1Xml, 'H18', '');
    } else {
      for (let i = 0; i < 3; i++) {
        const item = fixedIncomes[i];
        sheet1Xml = updateCellInXml(sheet1Xml, `A${16 + i}`, item ? (item.description || getCategoryDisplayLabel(item.category_id, customCategories)) : '', true);
        sheet1Xml = updateCellInXml(sheet1Xml, `H${16 + i}`, item ? item.amount : '');
      }
    }
    sheet1Xml = updateCellInXml(sheet1Xml, 'H19', totalFixedIncome);

    if (varIncomes.length === 0) {
      sheet1Xml = updateCellInXml(sheet1Xml, 'M16', 'אין הכנסות משתנות החודש', true);
      sheet1Xml = updateCellInXml(sheet1Xml, 'S16', '');
      sheet1Xml = updateCellInXml(sheet1Xml, 'M17', '');
      sheet1Xml = updateCellInXml(sheet1Xml, 'S17', '');
      sheet1Xml = updateCellInXml(sheet1Xml, 'M18', '');
      sheet1Xml = updateCellInXml(sheet1Xml, 'S18', '');
    } else {
      for (let i = 0; i < 3; i++) {
        const item = varIncomes[i];
        sheet1Xml = updateCellInXml(sheet1Xml, `M${16 + i}`, item ? (item.description || getCategoryDisplayLabel(item.category_id, customCategories)) : '', true);
        sheet1Xml = updateCellInXml(sheet1Xml, `S${16 + i}`, item ? item.amount : '');
      }
    }
    sheet1Xml = updateCellInXml(sheet1Xml, 'S19', totalVarIncome);

    // Expenses Breakdown (Rows 21-24)
    const fixedExpGroups = fixedExpenses.reduce((acc, t) => {
      acc[t.category_id] = (acc[t.category_id] || 0) + t.amount;
      return acc;
    }, {} as Record<string, number>);
    const fixedExpList = Object.entries(fixedExpGroups).sort((a, b) => b[1] - a[1]);

    for (let i = 0; i < 3; i++) {
      const item = fixedExpList[i];
      sheet1Xml = updateCellInXml(sheet1Xml, `A${21 + i}`, item ? getCategoryDisplayLabel(item[0], customCategories) : '', true);
      sheet1Xml = updateCellInXml(sheet1Xml, `H${21 + i}`, item ? item[1] : '');
    }
    sheet1Xml = updateCellInXml(sheet1Xml, 'H24', totalFixedExpenses);

    const varExpGroups = varExpenses.reduce((acc, t) => {
      acc[t.category_id] = (acc[t.category_id] || 0) + t.amount;
      return acc;
    }, {} as Record<string, number>);
    const varExpList = Object.entries(varExpGroups).sort((a, b) => b[1] - a[1]);

    for (let i = 0; i < 3; i++) {
      const item = varExpList[i];
      sheet1Xml = updateCellInXml(sheet1Xml, `M${21 + i}`, item ? getCategoryDisplayLabel(item[0], customCategories) : '', true);
      sheet1Xml = updateCellInXml(sheet1Xml, `S${21 + i}`, item ? item[1] : '');
    }
    sheet1Xml = updateCellInXml(sheet1Xml, 'S24', totalVarExpenses);

    // Category Breakdown Table (Rows 28-48)
    for (let i = 0; i < 21; i++) {
      const r = 28 + i;
      const cat = categoryStatsList[i];
      sheet1Xml = updateCellInXml(sheet1Xml, `A${r}`, cat ? cat.label : '', true);
      sheet1Xml = updateCellInXml(sheet1Xml, `E${r}`, cat ? cat.txCount : '');
      sheet1Xml = updateCellInXml(sheet1Xml, `H${r}`, cat ? cat.thisMonthSum : '');
      sheet1Xml = updateCellInXml(sheet1Xml, `L${r}`, cat ? cat.pct : '');
      sheet1Xml = updateCellInXml(sheet1Xml, `O${r}`, cat ? cat.prevMonthSum : '');
      sheet1Xml = updateCellInXml(sheet1Xml, `S${r}`, cat ? cat.changeStr : '', true);
      sheet1Xml = updateCellInXml(sheet1Xml, `Z${r}`, cat ? cat.id : '', true);
    }

    // Highlights (Rows 72, 74, 76, 78)
    const topCatText = topCategory
      ? `הקטגוריה הגדולה ביותר · ${topCategory.label} · ₪${formatIls(topCategory.thisMonthSum)}`
      : 'הקטגוריה הגדולה ביותר · אין הוצאות החודש';
    sheet1Xml = updateCellInXml(sheet1Xml, 'A72', topCatText, true);

    const topIncText = topIncrease
      ? `העלייה הגדולה ביותר · ${topIncrease.label} · +₪${formatIls(topIncrease.thisMonthSum - topIncrease.prevMonthSum)} לעומת ${prevMonthName}`
      : 'העלייה הגדולה ביותר · —';
    sheet1Xml = updateCellInXml(sheet1Xml, 'A74', topIncText, true);

    const topDecText = topDecrease
      ? `הירידה הגדולה ביותר · ${topDecrease.label} · -₪${formatIls(topDecrease.prevMonthSum - topDecrease.thisMonthSum)} לעומת ${prevMonthName}`
      : 'הירידה הגדולה ביותר · —';
    sheet1Xml = updateCellInXml(sheet1Xml, 'A76', topDecText, true);

    const topDayText = highestExpenseTx
      ? `יום ההוצאה הגבוה ביותר · ${new Date(highestExpenseTx.date).getDate()}/${new Date(highestExpenseTx.date).getMonth() + 1} · ₪${formatIls(highestExpenseTx.amount)}`
      : 'יום ההוצאה הגבוה ביותר · —';
    sheet1Xml = updateCellInXml(sheet1Xml, 'A78', topDayText, true);

    // Budgets vs Actual (Rows 85-95)
    for (let i = 0; i < 10; i++) {
      const r = 85 + i;
      const b = uniqueBudgets[i];
      if (b) {
        const spent = categoryStatsList.find(c => c.id === b.category_id)?.thisMonthSum || 0;
        const limit = b.budget_amount;
        const pct = limit > 0 ? Math.min(1, spent / limit) : 0;
        const rem = limit - spent;
        const remStr = rem >= 0 ? `נותרו ₪${formatIls(rem)}` : `חריגה של ₪${formatIls(Math.abs(rem))}`;

        sheet1Xml = updateCellInXml(sheet1Xml, `A${r}`, getCategoryDisplayLabel(b.category_id, customCategories), true);
        sheet1Xml = updateCellInXml(sheet1Xml, `F${r}`, `₪${formatIls(spent)} / ₪${formatIls(limit)}`, true);
        sheet1Xml = updateCellInXml(sheet1Xml, `O${r}`, pct);
        sheet1Xml = updateCellInXml(sheet1Xml, `R${r}`, remStr, true);
      } else {
        sheet1Xml = updateCellInXml(sheet1Xml, `A${r}`, '');
        sheet1Xml = updateCellInXml(sheet1Xml, `F${r}`, '');
        sheet1Xml = updateCellInXml(sheet1Xml, `O${r}`, '');
        sheet1Xml = updateCellInXml(sheet1Xml, `R${r}`, '');
      }
    }

    // Goals (Rows 99, 101, 103, 105)
    const primaryGoal = uniqueGoals.find(g => g.is_primary) || uniqueGoals[0];
    if (primaryGoal) {
      const pct = primaryGoal.target_amount > 0 ? Math.round((primaryGoal.saved_amount / primaryGoal.target_amount) * 100) : 0;
      const remaining = Math.max(0, primaryGoal.target_amount - primaryGoal.saved_amount);
      sheet1Xml = updateCellInXml(sheet1Xml, 'I99', `${primaryGoal.goal_icon || '🎯'} ${primaryGoal.goal_name}`, true);
      sheet1Xml = updateCellInXml(sheet1Xml, 'I101', `${pct}% · ₪${formatIls(primaryGoal.saved_amount)} מתוך ₪${formatIls(primaryGoal.target_amount)}`, true);
      sheet1Xml = updateCellInXml(sheet1Xml, 'I103', `נותרו ₪${formatIls(remaining)}${primaryGoal.target_date ? ` · יעד ${primaryGoal.target_date}` : ''}`, true);
      sheet1Xml = updateCellInXml(sheet1Xml, 'I105', `סטטוס: ${primaryGoal.status}`, true);
    } else {
      sheet1Xml = updateCellInXml(sheet1Xml, 'I99', 'אין יעדים פעילים', true);
      sheet1Xml = updateCellInXml(sheet1Xml, 'I101', '');
      sheet1Xml = updateCellInXml(sheet1Xml, 'I103', '');
      sheet1Xml = updateCellInXml(sheet1Xml, 'I105', '');
    }

    // Detailed Transactions for the Month (Rows 111+)
    const monthTxsSorted = monthTxs.slice().sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    sheet1Xml = updateCellInXml(sheet1Xml, 'A111', `כל העסקאות · ${hebrewMonth} ${curYear} · ${monthTxsSorted.length} עסקאות`, true);

    for (let i = 0; i < 50; i++) {
      const r = 113 + i;
      const tx = monthTxsSorted[i];
      if (tx) {
        const txDateSerial = dateToExcelSerial(tx.date) || 46000;
        sheet1Xml = updateCellInXml(sheet1Xml, `A${r}`, txDateSerial);
        sheet1Xml = updateCellInXml(sheet1Xml, `D${r}`, getCategoryDisplayLabel(tx.category_id, customCategories), true);
        sheet1Xml = updateCellInXml(sheet1Xml, `I${r}`, tx.description || tx.notes || '', true);
        sheet1Xml = updateCellInXml(sheet1Xml, `N${r}`, getPaymentDisplayLabel(tx.payment_method_id), true);
        sheet1Xml = updateCellInXml(sheet1Xml, `S${r}`, tx.amount);
      } else {
        sheet1Xml = updateCellInXml(sheet1Xml, `A${r}`, '');
        sheet1Xml = updateCellInXml(sheet1Xml, `D${r}`, '');
        sheet1Xml = updateCellInXml(sheet1Xml, `I${r}`, '');
        sheet1Xml = updateCellInXml(sheet1Xml, `N${r}`, '');
        sheet1Xml = updateCellInXml(sheet1Xml, `S${r}`, '');
      }
    }

    zip.file('xl/worksheets/sheet1.xml', sheet1Xml);
  }

  // 9. Populate Dashboard Data (xl/worksheets/sheet5.xml)
  const sheet5File = zip.file('xl/worksheets/sheet5.xml');
  if (sheet5File) {
    let sheet5Xml = await sheet5File.async('text');
    const floorMonthSerial = Math.floor(activeMonthSerial);

    // AI2 date
    sheet5Xml = sheet5Xml.replace(/(<c r="AI2"[^>]*><f>[^<]*<\/f>)(?:<v>[^<]*<\/v>)?(<\/c>)/, `$1<v>${floorMonthSerial}</v>$2`);

    // Top Summary
    sheet5Xml = updateCellInXml(sheet5Xml, 'B2', totalIncome);
    sheet5Xml = updateCellInXml(sheet5Xml, 'B3', totalExpenses);
    sheet5Xml = updateCellInXml(sheet5Xml, 'B4', netSavings);
    sheet5Xml = updateCellInXml(sheet5Xml, 'B5', savingsRate);

    // Pie Chart Data (Rows 9-27 in cols A, B, C)
    for (let i = 0; i < 19; i++) {
      const r = 9 + i;
      const cat = categoryStatsList[i];
      sheet5Xml = updateCellInXml(sheet5Xml, `A${r}`, cat ? cat.label : '', true);
      sheet5Xml = updateCellInXml(sheet5Xml, `B${r}`, cat ? cat.thisMonthSum : '');
      sheet5Xml = updateCellInXml(sheet5Xml, `C${r}`, cat ? cat.pct : '');
    }

    // Fixed / Variable totals (G9, H9, G10, H10)
    sheet5Xml = updateCellInXml(sheet5Xml, 'H9', totalFixedExpenses);
    sheet5Xml = updateCellInXml(sheet5Xml, 'H10', totalVarExpenses);

    // 3-Month Bar Chart Data (Columns BA, BB, BC, BD)
    const twoMonthsAgoSerial = dateToExcelSerial(twoMonthsAgoStartUtc) || 46235;
    const prevMonthSerial = dateToExcelSerial(prevMonthStartUtc) || 46266;

    sheet5Xml = updateCellInXml(sheet5Xml, 'BB1', twoMonthsAgoSerial);
    sheet5Xml = updateCellInXml(sheet5Xml, 'BC1', prevMonthSerial);
    sheet5Xml = updateCellInXml(sheet5Xml, 'BD1', monthStartSerial);

    for (let i = 0; i < 12; i++) {
      const r = 2 + i;
      const cat = categoryStatsList[i];
      sheet5Xml = updateCellInXml(sheet5Xml, `BA${r}`, cat ? cat.label : '', true);
      sheet5Xml = updateCellInXml(sheet5Xml, `BB${r}`, cat ? cat.twoMonthsAgoSum : 0);
      sheet5Xml = updateCellInXml(sheet5Xml, `BC${r}`, cat ? cat.prevMonthSum : 0);
      sheet5Xml = updateCellInXml(sheet5Xml, `BD${r}`, cat ? cat.thisMonthSum : 0);
    }

    zip.file('xl/worksheets/sheet5.xml', sheet5Xml);
  }

  // 10. Build dedicated visible Analytics Sheet ("📊 ניתוח קטגוריות ותשלומים") with Real OpenXML Pie Charts
  const s2Template = zip.file('xl/worksheets/sheet2.xml');
  if (s2Template) {
    const s2Content = await s2Template.async('text');

    // Helper functions for OpenXML XML escaping and progress bar
    const escapeXml = (str: string | number | null | undefined): string => {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
    };

    const createProgressBar = (pct: number): string => {
      const total = 10;
      const clamped = Math.max(0, Math.min(1, pct || 0));
      const filled = Math.round(clamped * total);
      const empty = total - filled;
      return '█'.repeat(filled) + '░'.repeat(empty) + ` ${(clamped * 100).toFixed(0)}%`;
    };

    const CATEGORY_CHART_COLORS: Record<string, string> = {
      'סופר או מכולת': '3B82F6',
      'מסעדות ובילויים': 'F59E0B',
      'משכנתא / שכירות': '10B981',
      'דלק / תחבורה': 'EF4444',
      'קניות וביגוד': '8B5CF6',
      'בריאות ופארם': '06B6D4',
      'חינוך וחוגים': 'EC4899',
      'חשמל': 'EAB308',
      'מים': '0284C7',
      'ארנונה': '64748B',
      'תחזוקת הבית': '78716C',
      'טיפול לרכב / טסט': 'DC2626',
      'ביטוחים': '6366F1',
      'מנויים וסטרימינג': 'A855F7',
      'מתנות ואירועים': 'F43F5E',
      'בעלי חיים': 'D97706',
      'שונות': '94A3B8'
    };

    const CATEGORY_DOTS: Record<string, string> = {
      'סופר או מכולת': '🔵',
      'מסעדות ובילויים': '🟠',
      'משכנתא / שכירות': '🟢',
      'דלק / תחבורה': '🔴',
      'קניות וביגוד': '🟣',
      'בריאות ופארם': '🩵',
      'חינוך וחוגים': '🌸',
      'חשמל': '⚡',
      'מים': '💧',
      'ארנונה': '🏛️',
      'תחזוקת הבית': '🛠️',
      'טיפול לרכב / טסט': '🚗',
      'ביטוחים': '🛡️',
      'מנויים וסטרימינג': '📺',
      'מתנות ואירועים': '🎁',
      'בעלי חיים': '🐾',
      'שונות': '⚙️'
    };

    const DEFAULT_PALETTE = ['3B82F6', 'F59E0B', '10B981', 'EF4444', '8B5CF6', '06B6D4', 'EC4899', 'F97316', '14B8A6', '6366F1', '84CC16', '64748B'];

    // Build rowsXml for dedicated analytics tab
    let rowsXml = '';

    // Row 1: Header Banner (Cal2Save Modern App Dashboard)
    rowsXml += `<row r="1" ht="34" customHeight="1"><c r="A1" s="15" t="inlineStr"><is><t>📊 Cal2Save — לוח ניתוח קטגוריות, תרשימים ואמצעי תשלום</t></is></c></row>`;

    // Row 3: Month Selector & KPI Summary Cards
    rowsXml += `<row r="3" ht="28" customHeight="1">` +
      `<c r="A3" s="19" t="inlineStr"><is><t>חודש פעיל: ${hebrewMonth} ${curYear}</t></is></c>` +
      `<c r="B3" s="19" t="inlineStr"><is><t>💰 סה״כ הכנסות:</t></is></c>` +
      `<c r="C3" s="24"><v>${totalIncome}</v></c>` +
      `<c r="D3" s="19" t="inlineStr"><is><t>💸 סה״כ הוצאות:</t></is></c>` +
      `<c r="E3" s="24"><v>${totalExpenses}</v></c>` +
      `<c r="F3" s="19" t="inlineStr"><is><t>🏦 חיסכון נטו:</t></is></c>` +
      `<c r="G3" s="24"><v>${netSavings}</v></c>` +
      `<c r="H3" s="19" t="inlineStr"><is><t>📈 שיעור חיסכון:</t></is></c>` +
      `<c r="I3" s="11"><v>${savingsRate}</v></c>` +
      `</row>`;

    // Row 5: Category Breakdown Section Title
    rowsXml += `<row r="5" ht="26" customHeight="1"><c r="A5" s="15" t="inlineStr"><is><t>🥧 פילוח הוצאות לפי קטגוריה (תרשים עוגה לצד הטבלה)</t></is></c></row>`;
    // Row 6: Category Breakdown Headers
    rowsXml += `<row r="6" ht="24" customHeight="1">` +
      `<c r="A6" s="19" t="inlineStr"><is><t>קטגוריה</t></is></c>` +
      `<c r="B6" s="19" t="inlineStr"><is><t>סה״כ החודש (₪)</t></is></c>` +
      `<c r="C6" s="19" t="inlineStr"><is><t>% מההוצאות</t></is></c>` +
      `<c r="D6" s="19" t="inlineStr"><is><t>התפלגות חזותית</t></is></c>` +
      `<c r="E6" s="19" t="inlineStr"><is><t>עסקאות</t></is></c>` +
      `<c r="F6" s="19" t="inlineStr"><is><t>חודש קודם (₪)</t></is></c>` +
      `<c r="G6" s="19" t="inlineStr"><is><t>שינוי מול קודם</t></is></c>` +
      `</row>`;

    // Prepare chart data items for Categories
    const categoryChartItems: { name: string; amount: number; color: string }[] = [];

    // Rows 7+: Category rows
    for (let cIdx = 0; cIdx < categoryStatsList.length; cIdx++) {
      const cat = categoryStatsList[cIdx];
      const r = 7 + cIdx;
      const diff = cat.thisMonthSum - cat.prevMonthSum;
      const dot = CATEGORY_DOTS[cat.label] || '🔹';
      const colorHex = CATEGORY_CHART_COLORS[cat.label] || DEFAULT_PALETTE[cIdx % DEFAULT_PALETTE.length];
      const progressBar = createProgressBar(cat.pct);
      const diffFormatted = diff > 0 ? `+₪${diff.toLocaleString()} ▲` : diff < 0 ? `-₪${Math.abs(diff).toLocaleString()} ▼` : '➖ ₪0';

      if (cat.thisMonthSum > 0) {
        categoryChartItems.push({
          name: cat.label,
          amount: cat.thisMonthSum,
          color: colorHex
        });
      }

      rowsXml += `<row r="${r}" ht="22" customHeight="1">` +
        `<c r="A${r}" s="23" t="inlineStr"><is><t>${dot} ${cat.label}</t></is></c>` +
        `<c r="B${r}" s="24"><v>${cat.thisMonthSum}</v></c>` +
        `<c r="C${r}" s="11"><v>${cat.pct}</v></c>` +
        `<c r="D${r}" s="23" t="inlineStr"><is><t>${progressBar}</t></is></c>` +
        `<c r="E${r}" s="27"><v>${cat.txCount}</v></c>` +
        `<c r="F${r}" s="24"><v>${cat.prevMonthSum}</v></c>` +
        `<c r="G${r}" s="23" t="inlineStr"><is><t>${diffFormatted}</t></is></c>` +
        `</row>`;
    }

    const catTotalR = 7 + categoryStatsList.length;
    rowsXml += `<row r="${catTotalR}" ht="24" customHeight="1">` +
      `<c r="A${catTotalR}" s="33" t="inlineStr"><is><t>סה״כ כל הקטגוריות</t></is></c>` +
      `<c r="B${catTotalR}" s="24"><v>${totalExpenses}</v></c>` +
      `<c r="C${catTotalR}" s="11"><v>1.0</v></c>` +
      `<c r="D${catTotalR}" s="33" t="inlineStr"><is><t>██████████ 100%</t></is></c>` +
      `<c r="E${catTotalR}" s="27"><v>${monthTxs.filter(t => t.type === 'Expense').length}</v></c>` +
      `</row>`;

    // Payment Methods Breakdown (Starting 3 rows below categories)
    const payStartR = catTotalR + 3;
    rowsXml += `<row r="${payStartR}" ht="26" customHeight="1"><c r="A${payStartR}" s="15" t="inlineStr"><is><t>💳 ניתוח הוצאות לפי אמצעי תשלום (תרשים עוגה לצד הטבלה)</t></is></c></row>`;
    const payHeadR = payStartR + 1;
    rowsXml += `<row r="${payHeadR}" ht="24" customHeight="1">` +
      `<c r="A${payHeadR}" s="19" t="inlineStr"><is><t>אמצעי תשלום</t></is></c>` +
      `<c r="B${payHeadR}" s="19" t="inlineStr"><is><t>סה״כ ש״ח</t></is></c>` +
      `<c r="C${payHeadR}" s="19" t="inlineStr"><is><t>% מההוצאות</t></is></c>` +
      `<c r="D${payHeadR}" s="19" t="inlineStr"><is><t>התפלגות חזותית</t></is></c>` +
      `<c r="E${payHeadR}" s="19" t="inlineStr"><is><t>עסקאות</t></is></c>` +
      `</row>`;

    // Compute payment method statistics
    const payMap: Record<string, { label: string; sum: number; count: number; color: string; icon: string }> = {
      credit_card: { label: 'כרטיס אשראי', sum: 0, count: 0, color: '3B82F6', icon: '💳' },
      google_pay: { label: 'Google Pay', sum: 0, count: 0, color: '4285F4', icon: '📱' },
      apple_pay: { label: 'Apple Pay', sum: 0, count: 0, color: '111827', icon: '🍏' },
      bit: { label: 'ביט (Bit)', sum: 0, count: 0, color: '00B4D8', icon: '🔷' },
      paybox: { label: 'פייבוקס (Paybox)', sum: 0, count: 0, color: '0077B6', icon: '📦' },
      cash: { label: 'מזומן', sum: 0, count: 0, color: '10B981', icon: '💵' },
      bank_transfer: { label: 'העברה בנקאית', sum: 0, count: 0, color: '8B5CF6', icon: '🏦' },
      standing_order: { label: 'הוראת קבע', sum: 0, count: 0, color: 'F59E0B', icon: '🔁' },
      other: { label: 'אחר', sum: 0, count: 0, color: '94A3B8', icon: '🔹' }
    };

    monthTxs.forEach(t => {
      if (t.type === 'Expense') {
        const pmId = t.payment_method_id || 'credit_card';
        if (!payMap[pmId]) {
          payMap[pmId] = { label: getPaymentDisplayLabel(pmId), sum: 0, count: 0, color: '64748B', icon: '💳' };
        }
        payMap[pmId].sum += t.amount || 0;
        payMap[pmId].count += 1;
      }
    });

    const paymentChartItems: { name: string; amount: number; color: string }[] = [];
    let pIdx = 0;
    Object.values(payMap).forEach(pm => {
      if (pm.sum > 0 || pm.count > 0 || pIdx < 5) {
        const pr = payHeadR + 1 + pIdx;
        const pct = totalExpenses > 0 ? pm.sum / totalExpenses : 0;
        const progressBar = createProgressBar(pct);

        if (pm.sum > 0) {
          paymentChartItems.push({
            name: pm.label,
            amount: pm.sum,
            color: pm.color
          });
        }

        rowsXml += `<row r="${pr}" ht="22" customHeight="1">` +
          `<c r="A${pr}" s="23" t="inlineStr"><is><t>${pm.icon} ${pm.label}</t></is></c>` +
          `<c r="B${pr}" s="24"><v>${pm.sum}</v></c>` +
          `<c r="C${pr}" s="11"><v>${pct}</v></c>` +
          `<c r="D${pr}" s="23" t="inlineStr"><is><t>${progressBar}</t></is></c>` +
          `<c r="E${pr}" s="27"><v>${pm.count}</v></c>` +
          `</row>`;
        pIdx++;
      }
    });

    // 3-Month Category Comparison Table
    const compStartR = payHeadR + 1 + pIdx + 3;
    rowsXml += `<row r="${compStartR}" ht="26" customHeight="1"><c r="A${compStartR}" s="15" t="inlineStr"><is><t>📈 השוואת הוצאות לפי קטגוריה (3 חודשים אחרונים ומגמה)</t></is></c></row>`;
    const compHeadR = compStartR + 1;
    const twoMonthsAgoLabel = new Date(twoMonthsAgoStartUtc).toLocaleDateString('he-IL', { month: 'short' });
    const prevMonthLabel = new Date(prevMonthStartUtc).toLocaleDateString('he-IL', { month: 'short' });
    const curMonthLabel = activeDate.toLocaleDateString('he-IL', { month: 'short' });

    rowsXml += `<row r="${compHeadR}" ht="24" customHeight="1">` +
      `<c r="A${compHeadR}" s="19" t="inlineStr"><is><t>קטגוריה</t></is></c>` +
      `<c r="B${compHeadR}" s="19" t="inlineStr"><is><t>${twoMonthsAgoLabel}</t></is></c>` +
      `<c r="C${compHeadR}" s="19" t="inlineStr"><is><t>${prevMonthLabel}</t></is></c>` +
      `<c r="D${compHeadR}" s="19" t="inlineStr"><is><t>${curMonthLabel}</t></is></c>` +
      `<c r="E${compHeadR}" s="19" t="inlineStr"><is><t>שינוי מול חודש קודם</t></is></c>` +
      `<c r="F${compHeadR}" s="19" t="inlineStr"><is><t>מגמה חזותית</t></is></c>` +
      `</row>`;

    for (let cIdx = 0; cIdx < categoryStatsList.length; cIdx++) {
      const cat = categoryStatsList[cIdx];
      const cr = compHeadR + 1 + cIdx;
      const chg = cat.thisMonthSum - cat.prevMonthSum;
      const dot = CATEGORY_DOTS[cat.label] || '🔹';
      const trendText = chg > 0 ? `▲ עלייה (₪${chg.toLocaleString()})` : chg < 0 ? `▼ חיסכון (₪${Math.abs(chg).toLocaleString()})` : '➖ ללא שינוי';

      rowsXml += `<row r="${cr}" ht="22" customHeight="1">` +
        `<c r="A${cr}" s="23" t="inlineStr"><is><t>${dot} ${cat.label}</t></is></c>` +
        `<c r="B${cr}" s="24"><v>${cat.twoMonthsAgoSum}</v></c>` +
        `<c r="C${cr}" s="24"><v>${cat.prevMonthSum}</v></c>` +
        `<c r="D${cr}" s="24"><v>${cat.thisMonthSum}</v></c>` +
        `<c r="E${cr}" s="24"><v>${chg}</v></c>` +
        `<c r="F${cr}" s="23" t="inlineStr"><is><t>${trendText}</t></is></c>` +
        `</row>`;
    }

    // Detailed Month Transactions Table
    const txStartR = compHeadR + 1 + categoryStatsList.length + 3;
    const sortedMonthTxs = monthTxs.slice().sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    rowsXml += `<row r="${txStartR}" ht="26" customHeight="1"><c r="A${txStartR}" s="15" t="inlineStr"><is><t>📋 פירוט מלא של כל תנועות החודש (${sortedMonthTxs.length} תנועות)</t></is></c></row>`;
    const txHeadR = txStartR + 1;
    rowsXml += `<row r="${txHeadR}" ht="24" customHeight="1">` +
      `<c r="A${txHeadR}" s="19" t="inlineStr"><is><t>תאריך</t></is></c>` +
      `<c r="B${txHeadR}" s="19" t="inlineStr"><is><t>סוג</t></is></c>` +
      `<c r="C${txHeadR}" s="19" t="inlineStr"><is><t>קטגוריה</t></is></c>` +
      `<c r="D${txHeadR}" s="19" t="inlineStr"><is><t>בית עסק / תיאור</t></is></c>` +
      `<c r="E${txHeadR}" s="19" t="inlineStr"><is><t>אמצעי תשלום</t></is></c>` +
      `<c r="F${txHeadR}" s="19" t="inlineStr"><is><t>סכום (₪)</t></is></c>` +
      `<c r="G${txHeadR}" s="19" t="inlineStr"><is><t>הערות</t></is></c>` +
      `</row>`;

    sortedMonthTxs.forEach((tx, idx) => {
      const tr = txHeadR + 1 + idx;
      const typeLabel = tx.type === 'Income' ? 'הכנסה' : 'הוצאה';
      rowsXml += `<row r="${tr}" ht="22" customHeight="1">` +
        `<c r="A${tr}" s="23" t="inlineStr"><is><t>${tx.date || ''}</t></is></c>` +
        `<c r="B${tr}" s="23" t="inlineStr"><is><t>${typeLabel}</t></is></c>` +
        `<c r="C${tr}" s="23" t="inlineStr"><is><t>${getCategoryDisplayLabel(tx.category_id, customCategories)}</t></is></c>` +
        `<c r="D${tr}" s="23" t="inlineStr"><is><t>${tx.description || ''}</t></is></c>` +
        `<c r="E${tr}" s="23" t="inlineStr"><is><t>${getPaymentDisplayLabel(tx.payment_method_id)}</t></is></c>` +
        `<c r="F${tr}" s="24"><v>${tx.amount || 0}</v></c>` +
        `<c r="G${tr}" s="23" t="inlineStr"><is><t>${tx.notes || ''}</t></is></c>` +
        `</row>`;
    });

    // Clean sheet2 template base and wire drawing
    let cleanS11 = s2Content
      .replace(/<drawing[^>]*\/>/g, '')
      .replace(/<tableParts[^>]*>[\s\S]*?<\/tableParts>/g, '')
      .replace(/<mergeCells[^>]*>[\s\S]*?<\/mergeCells>/g, '')
      .replace(/<dataValidations[^>]*>[\s\S]*?<\/dataValidations>/g, '');

    // Insert sheet drawing link before closing tag
    cleanS11 = cleanS11.replace('</worksheet>', '<drawing r:id="rId1"/></worksheet>');
    cleanS11 = cleanS11.replace(/<sheetData>[\s\S]*?<\/sheetData>/, `<sheetData>${rowsXml}</sheetData>`);
    zip.file('xl/worksheets/sheet11.xml', cleanS11);

    // Build Native OpenXML Charts (Pie / Doughnut Chart XML Builder)
    const buildOpenXmlPieChart = (
      chartTitle: string,
      items: { name: string; amount: number; color: string }[],
      isDoughnut: boolean = true
    ): string => {
      const activeItems = items.filter(c => c.amount > 0);
      const data = activeItems.length > 0 ? activeItems : [{ name: 'אין נתונים לחודש זה', amount: 1, color: '94A3B8' }];

      let dPtXml = '';
      let strCatXml = '';
      let numValXml = '';

      data.forEach((item, idx) => {
        dPtXml += `<c:dPt><c:idx val="${idx}"/><c:spPr><a:solidFill><a:srgbClr val="${item.color}"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`;
        strCatXml += `<c:pt idx="${idx}"><c:v>${escapeXml(item.name)}</c:v></c:pt>`;
        numValXml += `<c:pt idx="${idx}"><c:v>${item.amount}</c:v></c:pt>`;
      });

      const chartTag = isDoughnut ? 'doughnutChart' : 'pieChart';
      const extraHole = isDoughnut ? '<c:holeSize val="55"/>' : '';

      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:chart>
    <c:title>
      <c:tx>
        <c:rich>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p>
            <a:pPr lvl="0"><a:defRPr b="1" sz="1300"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Segoe UI"/></a:defRPr></a:pPr>
            <a:r><a:rPr b="1" sz="1300"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Segoe UI"/></a:rPr><a:t>${escapeXml(chartTitle)}</a:t></a:r>
          </a:p>
        </c:rich>
      </c:tx>
      <c:overlay val="0"/>
    </c:title>
    <c:plotArea>
      <c:layout/>
      <c:${chartTag}>
        <c:varyColors val="1"/>
        <c:ser>
          <c:idx val="0"/>
          <c:order val="0"/>
          <c:tx>
            <c:strRef>
              <c:f></c:f>
              <c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${escapeXml(chartTitle)}</c:v></c:pt></c:strCache>
            </c:strRef>
          </c:tx>
          ${dPtXml}
          <c:cat>
            <c:strRef>
              <c:f></c:f>
              <c:strCache>
                <c:ptCount val="${data.length}"/>
                ${strCatXml}
              </c:strCache>
            </c:strRef>
          </c:cat>
          <c:val>
            <c:numRef>
              <c:f></c:f>
              <c:numCache>
                <c:formatCode>₪#,##0</c:formatCode>
                <c:ptCount val="${data.length}"/>
                ${numValXml}
              </c:numCache>
            </c:numRef>
          </c:val>
        </c:ser>
        <c:dataLabels>
          <c:showLegendKey val="0"/>
          <c:showVal val="0"/>
          <c:showCatName val="0"/>
          <c:showSerName val="0"/>
          <c:showPercent val="1"/>
          <c:showBubbleSize val="0"/>
        </c:dataLabels>
        <c:firstSliceAng val="0"/>
        ${extraHole}
      </c:${chartTag}>
    </c:plotArea>
    <c:legend>
      <c:legendPos val="r"/>
      <c:overlay val="0"/>
      <c:txPr>
        <a:bodyPr/>
        <a:lstStyle/>
        <a:p>
          <a:pPr lvl="0"><a:defRPr sz="900"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Segoe UI"/></a:defRPr></a:pPr>
        </a:p>
      </c:txPr>
    </c:legend>
    <c:plotVisOnly val="1"/>
    <c:dispBlanksAs val="gap"/>
    <c:showDLblsOverMax val="0"/>
  </c:chart>
  <c:spPr>
    <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
    <a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln>
    <a:effectLst/>
  </c:spPr>
</c:chartSpace>`;
    };

    // Chart 2: Category Donut Chart
    const chart2Xml = buildOpenXmlPieChart('🥧 פילוח הוצאות לפי קטגוריה', categoryChartItems, true);
    zip.file('xl/charts/chart2.xml', chart2Xml);

    // Chart 3: Payment Methods Pie Chart
    const chart3Xml = buildOpenXmlPieChart('💳 פילוח לפי אמצעי תשלום', paymentChartItems, false);
    zip.file('xl/charts/chart3.xml', chart3Xml);

    // Drawing 11: Places charts in columns H-N alongside tables
    const drawing11Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart">
  <xdr:oneCellAnchor>
    <xdr:from><xdr:col>7</xdr:col><xdr:colOff>50000</xdr:colOff><xdr:row>4</xdr:row><xdr:rowOff>50000</xdr:rowOff></xdr:from>
    <xdr:ext cx="6200000" cy="4600000"/>
    <xdr:graphicFrame>
      <xdr:nvGraphicFramePr><xdr:cNvPr id="201" name="Pie Category Chart"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
      <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
      <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId1"/></a:graphicData></a:graphic>
    </xdr:graphicFrame>
    <xdr:clientData fLocksWithSheet="0"/>
  </xdr:oneCellAnchor>
  <xdr:oneCellAnchor>
    <xdr:from><xdr:col>7</xdr:col><xdr:colOff>50000</xdr:colOff><xdr:row>${payStartR - 1}</xdr:row><xdr:rowOff>50000</xdr:rowOff></xdr:from>
    <xdr:ext cx="6200000" cy="3800000"/>
    <xdr:graphicFrame>
      <xdr:nvGraphicFramePr><xdr:cNvPr id="202" name="Pie Payment Chart"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
      <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
      <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId2"/></a:graphicData></a:graphic>
    </xdr:graphicFrame>
    <xdr:clientData fLocksWithSheet="0"/>
  </xdr:oneCellAnchor>
</xdr:wsDr>`;
    zip.file('xl/drawings/drawing11.xml', drawing11Xml);

    // Relationships for drawing11 -> chart2 & chart3
    const drawing11Rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart2.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart3.xml"/>
</Relationships>`;
    zip.file('xl/drawings/_rels/drawing11.xml.rels', drawing11Rels);

    // Relationship for sheet11 -> drawing11
    const sheet11Rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing11.xml"/>
</Relationships>`;
    zip.file('xl/worksheets/_rels/sheet11.xml.rels', sheet11Rels);

    // Update [Content_Types].xml
    const ctFile = zip.file('[Content_Types].xml');
    if (ctFile) {
      let ctXml = await ctFile.async('text');
      if (!ctXml.includes('/xl/worksheets/sheet11.xml')) {
        ctXml = ctXml.replace('</Types>', '<Override PartName="/xl/worksheets/sheet11.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
      }
      if (!ctXml.includes('/xl/drawings/drawing11.xml')) {
        ctXml = ctXml.replace('</Types>', '<Override PartName="/xl/drawings/drawing11.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>');
      }
      if (!ctXml.includes('/xl/charts/chart2.xml')) {
        ctXml = ctXml.replace('</Types>', '<Override PartName="/xl/charts/chart2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>');
      }
      if (!ctXml.includes('/xl/charts/chart3.xml')) {
        ctXml = ctXml.replace('</Types>', '<Override PartName="/xl/charts/chart3.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>');
      }
      zip.file('[Content_Types].xml', ctXml);
    }

    // Update xl/_rels/workbook.xml.rels
    const wbRelsFile = zip.file('xl/_rels/workbook.xml.rels');
    if (wbRelsFile) {
      let wbRelsXml = await wbRelsFile.async('text');
      if (!wbRelsXml.includes('rId15')) {
        wbRelsXml = wbRelsXml.replace('</Relationships>', '<Relationship Id="rId15" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet11.xml"/></Relationships>');
        zip.file('xl/_rels/workbook.xml.rels', wbRelsXml);
      }
    }
  }

  // 11. Update Sheet Visibility and Tab Names in workbook.xml
  const wbFile = zip.file('xl/workbook.xml');
  if (wbFile) {
    let wbXml = await wbFile.async('text');
    // Insert new dedicated Analytics Sheet as the FIRST visible sheet
    if (!wbXml.includes('rId15')) {
      const newSheetTag = '<sheet state="visible" name="📊 ניתוח קטגוריות ותשלומים" sheetId="11" r:id="rId15"/>';
      wbXml = wbXml.replace('<sheets>', `<sheets>${newSheetTag}`);
    }
    // Make DATA visible alongside it
    wbXml = wbXml.replace('<sheet state="hidden" name="DATA"', '<sheet state="visible" name="DATA"');
    zip.file('xl/workbook.xml', wbXml);
  }

  // 12. Generate final package Blob and trigger browser download
  const outputBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });

  const year = activeDate.getFullYear();
  const fileName = `CalToSave_V3_Master_${hebrewMonth}_${year}.xlsx`;

  if (typeof window !== 'undefined') {
    const url = URL.createObjectURL(outputBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}
