/**
 * CalToSave Firebase <-> Dashboard Integration Specification v1.0
 * Contract, Dictionaries, and Data Transformations for Google Sheets V3
 */

// ============================================================================
// 1. DICTIONARIES & MAPPINGS (Lists Sheet Contract)
// ============================================================================

export interface DictionaryItem {
  id: string;
  label: string;
}

// Income Types Dictionary (Lists!A:B)
export const INCOME_TYPES: DictionaryItem[] = [
  { id: 'salary', label: 'משכורת' },
  { id: 'temporary_shifts', label: 'משמרות ושעות נוספות' },
  { id: 'rental', label: 'שכירות / נדל"ן' },
  { id: 'business', label: 'עסק / עצמאי' },
  { id: 'investments', label: 'השקעות ורווחי הון' },
  { id: 'refund', label: 'החזר כספי / זיכוי' },
  { id: 'sale', label: 'מכירת חפצים' },
  { id: 'gift', label: 'מתנה / קצבה' },
  { id: 'other_income', label: 'הכנסה אחרת' }
];

// Expense Categories Dictionary (Lists!D:E)
export const EXPENSE_CATEGORIES: DictionaryItem[] = [
  { id: 'food', label: 'סופר או מכולת' },
  { id: 'restaurant', label: 'מסעדות ובילויים' },
  { id: 'transport', label: 'תחבורה ציבורית' },
  { id: 'fuel', label: 'דלק / תחבורה' },
  { id: 'vehicle', label: 'טיפול לרכב / טסט' },
  { id: 'shopping', label: 'קניות וביגוד' },
  { id: 'leisure', label: 'בילויים ופנאי' },
  { id: 'health', label: 'פארם ותרופות' },
  { id: 'housing', label: 'משכנתא / שכירות' },
  { id: 'bills', label: 'חשבונות (חשמל/מים/ארנונה/גז)' },
  { id: 'subscriptions', label: 'מנויים ותקשורת' },
  { id: 'education', label: 'חינוך וחוגים' },
  { id: 'gifts', label: 'מתנות ואירועים' },
  { id: 'vacation', label: 'חופשות וטיסות' },
  { id: 'clothing_care', label: 'טיפוח ומספרה' },
  { id: 'work', label: 'הוצאות עבודה / משרד' },
  { id: 'fees_insurance', label: 'ביטוחים ועמלות' },
  { id: 'other_expense', label: 'אחר / ללא קטגוריה' }
];

// Movement Types Dictionary (Lists!G:H)
export const MOVEMENT_TYPES: DictionaryItem[] = [
  { id: 'Fixed', label: 'קבוע' },
  { id: 'Variable', label: 'משתנה' }
];

// Payment & Receipt Methods Dictionary (Lists!J:K & Lists!M:N)
export const PAYMENT_METHODS: DictionaryItem[] = [
  { id: 'credit_card', label: 'כרטיס אשראי' },
  { id: 'cash', label: 'מזומן' },
  { id: 'bit', label: 'ביט' },
  { id: 'paybox', label: 'פייבוקס' },
  { id: 'bank_transfer', label: 'העברה בנקאית' },
  { id: 'standing_order', label: 'הוראת קבע' },
  { id: 'google_pay', label: 'Google Pay' },
  { id: 'apple_pay', label: 'Apple Pay' }
];

// ============================================================================
// 2. HELPER LOOKUPS & MAPS
// ============================================================================

/**
 * Maps any Hebrew or free-text category to a stable Contract category_id
 */
export function mapCategoryToId(categoryName: string, isIncome = false): string {
  if (!categoryName) return isIncome ? 'other_income' : 'other_expense';
  const clean = categoryName.trim().toLowerCase();

  if (isIncome) {
    if (clean.includes('משכורת') || clean.includes('שכר') || clean.includes('salary')) return 'salary';
    if (clean.includes('משמרת') || clean.includes('שעות') || clean.includes('shift')) return 'temporary_shifts';
    if (clean.includes('שכירות') || clean.includes('נדלן') || clean.includes('rent')) return 'rental';
    if (clean.includes('עסק') || clean.includes('עצמאי') || clean.includes('business')) return 'business';
    if (clean.includes('השקע') || clean.includes('דיבידנד') || clean.includes('רווח')) return 'investments';
    if (clean.includes('החזר') || clean.includes('זיכוי') || clean.includes('refund')) return 'refund';
    if (clean.includes('מכיר') || clean.includes('sale')) return 'sale';
    if (clean.includes('מתנ') || clean.includes('קצבה') || clean.includes('gift')) return 'gift';
    return 'other_income';
  }

  // Expense Category Map
  if (clean.includes('סופר') || clean.includes('מכולת') || clean.includes('אוכל') || clean.includes('מזון')) return 'food';
  if (clean.includes('מסעד') || clean.includes('קפה') || clean.includes('פאב') || clean.includes('וולט') || clean.includes('wolt')) return 'restaurant';
  if (clean.includes('דלק') || clean.includes('פז') || clean.includes('סונול') || clean.includes('תן ביס')) return 'fuel';
  if (clean.includes('אוטובוס') || clean.includes('רכבת') || clean.includes('מונית') || clean.includes('רב קו') || clean.includes('תחבורה')) return 'transport';
  if (clean.includes('רכב') || clean.includes('טסט') || clean.includes('מוסך') || clean.includes('חניה') || clean.includes('פנגו')) return 'vehicle';
  if (clean.includes('ביגוד') || clean.includes('בגדים') || clean.includes('הנעלה') || clean.includes('זארה') || clean.includes('קניות')) return 'shopping';
  if (clean.includes('פארם') || clean.includes('תרופות') || clean.includes('סופר-פארם') || clean.includes('בריאות') || clean.includes('רופא')) return 'health';
  if (clean.includes('משכנתא') || clean.includes('שכירות') || clean.includes('ועד בית') || clean.includes('דיור')) return 'housing';
  if (clean.includes('חשמל') || clean.includes('מים') || clean.includes('ארנונה') || clean.includes('גז') || clean.includes('חשבונות')) return 'bills';
  if (clean.includes('מנוי') || clean.includes('סלולר') || clean.includes('אינטרנט') || clean.includes('נטפליקס') || clean.includes('טלפון')) return 'subscriptions';
  if (clean.includes('חינוך') || clean.includes('חוג') || clean.includes('גן') || clean.includes('בית ספר') || clean.includes('לימוד')) return 'education';
  if (clean.includes('מתנ') || clean.includes('אירוע') || clean.includes('חתונה')) return 'gifts';
  if (clean.includes('חופש') || clean.includes('מלון') || clean.includes('טיס') || clean.includes('חו"ל') || clean.includes('נופש')) return 'vacation';
  if (clean.includes('מספרה') || clean.includes('טיפוח') || clean.includes('קוסמטיק')) return 'clothing_care';
  if (clean.includes('ביטוח') || clean.includes('עמלה') || clean.includes('ריבית')) return 'fees_insurance';
  if (clean.includes('פנאי') || clean.includes('קולנוע') || clean.includes('ספר') || clean.includes('הופעה')) return 'leisure';

  // Check custom category hash
  if (clean.startsWith('custom_')) return clean;

  return 'other_expense';
}

/**
 * Maps any payment method string to a stable Contract payment_method_id
 */
export function mapPaymentMethodToId(method: string): string {
  if (!method) return 'credit_card';
  const clean = method.trim().toLowerCase();

  if (clean.includes('אשראי') || clean.includes('credit') || clean.includes('card') || clean.includes('ויזה') || clean.includes('מאסטר')) return 'credit_card';
  if (clean.includes('מזומן') || clean.includes('cash')) return 'cash';
  if (clean.includes('ביט') || clean.includes('bit')) return 'bit';
  if (clean.includes('פייבוקס') || clean.includes('paybox')) return 'paybox';
  if (clean.includes('העברה') || clean.includes('בנק') || clean.includes('transfer')) return 'bank_transfer';
  if (clean.includes('קבע') || clean.includes('standing')) return 'standing_order';
  if (clean.includes('google')) return 'google_pay';
  if (clean.includes('apple') || clean.includes('ארנק')) return 'apple_pay';

  return 'credit_card';
}

// ============================================================================
// 3. CONTRACT DATA STRUCTURES (DATA, Budgets, Goals)
// ============================================================================

/**
 * DATA Sheet Contract — Strictly 16 Columns in Exact Sequence
 */
export interface ContractTransaction {
  transaction_id: string;   // Col 1 (A): Unique, immutable idempotency key
  date: string;             // Col 2 (B): YYYY-MM-DD
  type: 'Income' | 'Expense'; // Col 3 (C): Capitalized
  variability: 'Fixed' | 'Variable'; // Col 4 (D): Capitalized
  category_id: string;      // Col 5 (E): Stable ID from Lists
  payment_method_id: string;// Col 6 (F): Stable ID from Lists
  description: string;      // Col 7 (G): Short description / merchant
  amount: number;           // Col 8 (H): Positive decimal
  currency: 'ILS';          // Col 9 (I): 'ILS' only
  notes: string;            // Col 10 (J): Client note
  hourly_rate: number | null; // Col 11 (K): For temporary_shifts
  hours: number | null;       // Col 12 (L): For temporary_shifts
  source: 'app' | 'manual_sheet' | 'import'; // Col 13 (M)
  external_id: string;      // Col 14 (N): Original system / event ID
  created_at: string;       // Col 15 (O): ISO-8601
  updated_at: string;       // Col 16 (P): ISO-8601
}

/**
 * Budgets Sheet Contract — 6 Columns
 */
export interface ContractBudget {
  budget_id: string;        // Col 1 (A): e.g. "budget-2026-10-food"
  month: string;            // Col 2 (B): YYYY-MM
  category_id: string;      // Col 3 (C): Stable expense category ID
  budget_amount: number;    // Col 4 (D): Positive decimal
  created_at: string;       // Col 5 (E): ISO-8601
  updated_at: string;       // Col 6 (F): ISO-8601
}

/**
 * Goals Sheet Contract — 10 Columns
 */
export interface ContractGoal {
  goal_id: string;          // Col 1 (A): Unique ID
  goal_icon: string;        // Col 2 (B): Emoji / Icon
  goal_name: string;        // Col 3 (C): Name of goal
  target_amount: number;    // Col 4 (D): Positive target amount
  saved_amount: number;     // Col 5 (E): Amount saved so far
  target_date: string;      // Col 6 (F): YYYY-MM-DD
  status: 'Active' | 'Completed' | 'Paused'; // Col 7 (G)
  is_primary: boolean;      // Col 8 (H): At most one primary goal
  created_at: string;       // Col 9 (I): ISO-8601
  updated_at: string;       // Col 10 (J): ISO-8601
}

// ============================================================================
// 4. TRANSFORMERS (App Data -> Contract Data)
// ============================================================================

/**
 * Transforms an App Transaction into a validated 16-Column ContractTransaction
 */
export function transformTransactionToContract(
  appTx: any,
  relatedShift?: any
): ContractTransaction {
  const isIncome = appTx.type === 'income';
  const type: 'Income' | 'Expense' = isIncome ? 'Income' : 'Expense';
  const variability: 'Fixed' | 'Variable' = appTx.isFixed ? 'Fixed' : 'Variable';
  const category_id = mapCategoryToId(appTx.category, isIncome);
  const payment_method_id = mapPaymentMethodToId(appTx.paymentMethod);

  // Normalize date to YYYY-MM-DD
  let dateStr = appTx.date;
  if (!dateStr || isNaN(new Date(dateStr).getTime())) {
    dateStr = new Date().toISOString().split('T')[0];
  } else {
    dateStr = new Date(dateStr).toISOString().split('T')[0];
  }

  // Amount positive decimal with 2 decimal places
  const amount = Math.abs(Number(appTx.amount) || 0);

  // Handle temporary shifts hourly data if applicable
  let hourly_rate: number | null = null;
  let hours: number | null = null;
  if (category_id === 'temporary_shifts' && relatedShift) {
    hourly_rate = Number(relatedShift.rate) || null;
    hours = Number(relatedShift.hours) || null;
  }

  // Timestamps
  const now = new Date().toISOString();
  const created_at = appTx.capturedAt || appTx.occurredAt || now;
  const updated_at = now;

  return {
    transaction_id: String(appTx.id || `tx-${Date.now()}`),
    date: dateStr,
    type,
    variability,
    category_id,
    payment_method_id,
    description: (appTx.merchant || appTx.note || appTx.category || 'עסקה').trim(),
    amount: Math.round(amount * 100) / 100,
    currency: 'ILS',
    notes: (appTx.note || '').trim(),
    hourly_rate,
    hours,
    source: (appTx.source === 'wallet' || appTx.source === 'android') ? 'app' : 'app',
    external_id: appTx.eventId || appTx.cardLast4 ? `card_${appTx.cardLast4 || ''}` : '',
    created_at,
    updated_at
  };
}

/**
 * Converts a ContractTransaction into the exact 16-element array for Google Sheets row
 */
export function contractTransactionToRow(ct: ContractTransaction): (string | number | null)[] {
  return [
    ct.transaction_id,     // 1 (A)
    ct.date,               // 2 (B)
    ct.type,               // 3 (C)
    ct.variability,        // 4 (D)
    ct.category_id,        // 5 (E)
    ct.payment_method_id,  // 6 (F)
    ct.description,        // 7 (G)
    ct.amount,             // 8 (H)
    ct.currency,           // 9 (I)
    ct.notes,              // 10 (J)
    ct.hourly_rate,        // 11 (K)
    ct.hours,              // 12 (L)
    ct.source,             // 13 (M)
    ct.external_id,        // 14 (N)
    ct.created_at,         // 15 (O)
    ct.updated_at          // 16 (P)
  ];
}

/**
 * Transforms an App Budget item into a ContractBudget
 */
export function transformBudgetToContract(
  budget: { category: string; limit: number },
  monthStr: string
): ContractBudget {
  const category_id = mapCategoryToId(budget.category, false);
  const now = new Date().toISOString();
  return {
    budget_id: `budget-${monthStr}-${category_id}`,
    month: monthStr,
    category_id,
    budget_amount: Math.round((Number(budget.limit) || 0) * 100) / 100,
    created_at: now,
    updated_at: now
  };
}

/**
 * Converts a ContractBudget to a 6-element row array
 */
export function contractBudgetToRow(b: ContractBudget): (string | number)[] {
  return [
    b.budget_id,
    b.month,
    b.category_id,
    b.budget_amount,
    b.created_at,
    b.updated_at
  ];
}

/**
 * Transforms an App Goal into a ContractGoal
 */
export function transformGoalToContract(goal: any): ContractGoal {
  const now = new Date().toISOString();
  let deadlineStr = goal.deadline;
  if (deadlineStr && !isNaN(new Date(deadlineStr).getTime())) {
    deadlineStr = new Date(deadlineStr).toISOString().split('T')[0];
  } else {
    deadlineStr = '';
  }

  return {
    goal_id: String(goal.id || `goal-${Date.now()}`),
    goal_icon: goal.icon || '🎯',
    goal_name: goal.name || 'יעד חיסכון',
    target_amount: Math.round((Number(goal.target) || 0) * 100) / 100,
    saved_amount: Math.round((Number(goal.current) || 0) * 100) / 100,
    target_date: deadlineStr,
    status: goal.status || 'Active',
    is_primary: Boolean(goal.isPrimary),
    created_at: now,
    updated_at: now
  };
}

/**
 * Converts a ContractGoal to a 10-element row array
 */
export function contractGoalToRow(g: ContractGoal): (string | number | boolean)[] {
  return [
    g.goal_id,
    g.goal_icon,
    g.goal_name,
    g.target_amount,
    g.saved_amount,
    g.target_date,
    g.status,
    g.is_primary ? 'TRUE' : 'FALSE',
    g.created_at,
    g.updated_at
  ];
}

// Column headers matching CalToSave V3
export const DATA_COLUMNS_HEADER = [
  'transaction_id',
  'date',
  'type',
  'variability',
  'category_id',
  'payment_method_id',
  'description',
  'amount',
  'currency',
  'notes',
  'hourly_rate',
  'hours',
  'source',
  'external_id',
  'created_at',
  'updated_at'
];

export const BUDGETS_COLUMNS_HEADER = [
  'budget_id',
  'month',
  'category_id',
  'budget_amount',
  'created_at',
  'updated_at'
];

export const GOALS_COLUMNS_HEADER = [
  'goal_id',
  'goal_icon',
  'goal_name',
  'target_amount',
  'saved_amount',
  'target_date',
  'status',
  'is_primary',
  'created_at',
  'updated_at'
];
