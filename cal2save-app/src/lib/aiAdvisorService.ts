import { auth, functions } from '@/lib/firebase';
import { httpsCallable } from 'firebase/functions';
import type { Transaction } from '@/context/TransactionContext';

export type AdvisorPersonaId = 'warm' | 'direct' | 'humor' | 'tough';

export interface AdvisorPersonaConfig {
  id: AdvisorPersonaId;
  title: string;
  subtitle: string;
  description: string;
  sampleQuote: string;
  badgeText: string;
  accentColor: 'emerald' | 'indigo' | 'amber' | 'rose';
  systemPromptDirective: string;
}

/** A change the advisor proposes. Applied only after the user approves it. */
export type AdvisorAction =
  | { type: 'set_budget'; category: string; limit: number }
  | { type: 'add_goal'; title: string; target: number };

export interface AdvisorProfileConfig {
  agentName: string;
  personaId: AdvisorPersonaId;
  consentAccepted: boolean;
  consentVersion?: number;
  consentAcceptedAt: string | null;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  personaId?: AdvisorPersonaId;
  source?: 'cloud_ai' | 'local_engine';
}

export interface SanitizedFinancialSnapshot {
  monthLabel: string;
  totalIncome: number;
  totalExpenses: number;
  netSavings: number;
  savingsRatePct: number;
  fixedExpensesTotal: number;
  variableExpensesTotal: number;
  topCategories: { category: string; amount: number; pctOfExpenses: number }[];
  budgetStatuses: {
    category: string;
    limit: number;
    spent: number;
    remaining: number;
    isOver: boolean;
  }[];
  goalsSummary: { title: string; target: number; current: number; pct: number }[];
  recentTransactionsCount: number;
}

export interface SendAdvisorChatResult {
  action?: AdvisorAction | null;
  reply: string;
  source: 'cloud_ai' | 'local_engine';
}

export const SUGGESTED_ADVISOR_NAMES: string[] = [
  'נועם',
  'מאיה',
  'גיא',
  'תמר',
  'אורי',
  'אלון',
];

export const ADVISOR_PERSONAS: Record<AdvisorPersonaId, AdvisorPersonaConfig> = {
  warm: {
    id: 'warm',
    title: 'יועץ חם ותומך',
    subtitle: 'מעודד, סבלני, ללא שיפוטיות',
    description:
      'מלווה רגוע ואמפתי שמעניק תחושת ביטחון, חוגג איתך כל התקדמות קטנה ועוזר לבנות הרגלים בקצב שלך בלי אשמה.',
    sampleQuote:
      'אני כאן איתך בכל צעד. גם אם החודש הייתה חריגה קטנה, נסתכל על זה יחד ברוגע ונמצא פתרון שמתאים לקצב שלך.',
    badgeText: 'תומך וסבלני',
    accentColor: 'emerald',
    systemPromptDirective:
      'אופי וסגנון דיבור: אתה יועץ חם, אמפתי, מעודד, סבלני וללא שמץ של שיפוטיות. תמיד תכיר במאמצים של המשתמש, תרגיע כשיש לחץ או חריגה, תחגוג הצלחות קטנות ותציע צעד אחד פשוט ואפשרי להתקדמות. השתמש בשפה מכילה, חמה ואנושית.',
  },
  direct: {
    id: 'direct',
    title: 'ישיר ותכליתי',
    subtitle: 'קצר וישיר, בלי לייפות, עם עובדות ומספרים',
    description:
      'ממוקד שורה תחתונה, מציג תמונת מצב מספרית חדה, אחוזים ויחסים פיננסיים בלי הקדמות מיותרות או סיפורים מסביב.',
    sampleQuote:
      'הנתונים ברורים: ההוצאות שלך עומדות על 82% מההכנסה. כדי לחסוך ₪2,000 החודש, צריך לקצץ ₪450 בסעיף המסעדות.',
    badgeText: 'חד ומספרי',
    accentColor: 'indigo',
    systemPromptDirective:
      'אופי וסגנון דיבור: אתה יועץ ישיר, תכליתי, קצר וממוקד עובדות ומספרים. בלי לייפות, בלי הקדמות מיותרות ובלי סיסמאות רגשיות. פתח בשורה התחתונה, צטט סכומים מדויקים (₪) ואחוזים מתוך הנתונים, ותן 2-3 פעולות מעשיות מדודות.',
  },
  humor: {
    id: 'humor',
    title: 'קליל עם הומור',
    subtitle: 'כמו חבר שמבין בכסף',
    description:
      'שיחה בגובה העיניים עם חיוך, מטאפורות שנונות ותובנות חכמות שהופכות ניהול תקציב למשהו שקל להתחבר אליו.',
    sampleQuote:
      'שמע, כרטיס האשראי שלך עבד החודש שעות נוספות בוולט! בוא נעשה לו דיאטה קלה לפני שהעו"ש יבקש חופשת מחלה 😄',
    badgeText: 'חבר שמבין בכסף',
    accentColor: 'amber',
    systemPromptDirective:
      'אופי וסגנון דיבור: אתה חבר טוב שמבין מצוין בכסף — קליל, שנון, עם הומור חכם בגובה העיניים (אפשר לשלב מדי פעם אימוג׳י אחד מתאים, לא להגזים). זרוק הערה משעשעת וקלילה על המצב, אבל תמיד תן עצה פיננסית חכמה ומדויקת שמבוססת על המספרים האמיתיים.',
  },
  tough: {
    id: 'tough',
    title: 'מאמן קשוח',
    subtitle: 'דוחף קדימה, מציב יעדים, לא מוותר',
    description:
      'מנטור ממושמע שלא קונה תירוצים, מאתגר הוצאות מיותרות, מציב יעדים מדידים לשבוע הקרוב ודוחף אותך לשיאים חדשים.',
    sampleQuote:
      'נגמרו התירוצים! הצבת יעד חיסכון ואנחנו הולכים להשיג אותו. השבוע עוצרים קניות אימפולסיביות ומתמקדים במטרה.',
    badgeText: 'יעדים ומשמעת',
    accentColor: 'rose',
    systemPromptDirective:
      'אופי וסגנון דיבור: אתה מאמן פיננסי קשוח, חדור מטרה ודוחף קדימה — בלי הנחות ובלי תירוצים, אבל מכבד ומקצועי (לעולם לא פוגעני או מעליב). אתגר את המשתמש, הצב לו יעד מספרי חד לשבוע/חודש הקרוב, קרא לסדר איפה שיש בזבוז, וסיים בקריאה ברורה לפעולה.',
  },
};

export const ADVISOR_PERSONA_LIST: AdvisorPersonaConfig[] = [
  ADVISOR_PERSONAS.warm,
  ADVISOR_PERSONAS.direct,
  ADVISOR_PERSONAS.humor,
  ADVISOR_PERSONAS.tough,
];

const HEBREW_MONTHS = [
  'ינואר',
  'פברואר',
  'מרץ',
  'אפריל',
  'מאי',
  'יוני',
  'יולי',
  'אוגוסט',
  'ספטמבר',
  'אוקטובר',
  'נובמבר',
  'דצמבר',
];

function formatShekels(val: number): string {
  const rounded = Math.round(Number.isFinite(val) ? val : 0);
  const absFormatted = Math.abs(rounded).toLocaleString('he-IL');
  return rounded < 0 ? `-₪${absFormatted}` : `₪${absFormatted}`;
}

export function sanitizeAgentName(rawName: string): string {
  return rawName
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, 30);
}

/**
 * Produces an anonymized, strictly PII-free financial summary for AI chat context.
 * Never includes emails, UIDs, phone numbers, card digits, or sync tokens.
 */
export interface AdvisorGoalInput {
  title?: string;
  name?: string;
  targetAmount?: number | string;
  target?: number | string;
  currentAmount?: number | string;
  saved?: number | string;
}

export function buildSanitizedFinancialSnapshot(params: {
  transactions: Transaction[];
  totalIncome: number;
  totalExpenses: number;
  netSavings: number;
  sharedBudgets: { category: string; limit: number }[];
  goals: AdvisorGoalInput[];
  currentMonth: Date;
}): SanitizedFinancialSnapshot {
  const {
    transactions,
    totalIncome,
    totalExpenses,
    netSavings,
    sharedBudgets,
    goals,
    currentMonth,
  } = params;

  const safeIncome = Math.max(0, Math.round(Number(totalIncome) || 0));
  const safeExpenses = Math.max(0, Math.round(Number(totalExpenses) || 0));
  const safeNet = Math.round(Number(netSavings) || 0);
  const savingsRatePct =
    safeIncome > 0 ? Math.round((safeNet / safeIncome) * 100) : 0;

  const monthIdx = currentMonth instanceof Date ? currentMonth.getMonth() : new Date().getMonth();
  const year = currentMonth instanceof Date ? currentMonth.getFullYear() : new Date().getFullYear();
  const monthLabel = `${HEBREW_MONTHS[monthIdx] || ''} ${year}`.trim();

  let fixedExpensesTotal = 0;
  let variableExpensesTotal = 0;
  const categoryTotals: Record<string, number> = {};

  (Array.isArray(transactions) ? transactions : []).forEach((tx) => {
    if (!tx || tx.type !== 'expense') return;
    const amt = Math.max(0, Number(tx.amount) || 0);
    if (tx.isFixed) {
      fixedExpensesTotal += amt;
    } else {
      variableExpensesTotal += amt;
    }
    const catName = (tx.category || 'אחר').trim().slice(0, 60) || 'אחר';
    categoryTotals[catName] = (categoryTotals[catName] || 0) + amt;
  });

  const topCategories = Object.entries(categoryTotals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([category, amount]) => ({
      category,
      amount: Math.round(amount),
      pctOfExpenses:
        safeExpenses > 0 ? Math.round((amount / safeExpenses) * 100) : 0,
    }));

  const budgetStatuses = (Array.isArray(sharedBudgets) ? sharedBudgets : [])
    .filter((b) => b && typeof b.category === 'string' && Number(b.limit) > 0)
    .slice(0, 15)
    .map((b) => {
      const catKey = b.category.trim();
      const matchedKey = Object.keys(categoryTotals).find(
        (k) => k.toLowerCase() === catKey.toLowerCase()
      );
      const spent = Math.round(matchedKey ? categoryTotals[matchedKey] : 0);
      const limit = Math.round(Number(b.limit) || 0);
      const remaining = limit - spent;
      return {
        category: catKey.slice(0, 60),
        limit,
        spent,
        remaining,
        isOver: spent > limit,
      };
    });

  const goalsSummary = (Array.isArray(goals) ? goals : [])
    .filter((g) => g && (g.title || g.name))
    .slice(0, 8)
    .map((g) => {
      const target = Math.max(0, Math.round(Number(g.targetAmount ?? g.target ?? 0)));
      const current = Math.max(0, Math.round(Number(g.currentAmount ?? g.saved ?? 0)));
      const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
      return {
        title: String(g.title || g.name).trim().slice(0, 60),
        target,
        current,
        pct,
      };
    });

  return {
    monthLabel,
    totalIncome: safeIncome,
    totalExpenses: safeExpenses,
    netSavings: safeNet,
    savingsRatePct,
    fixedExpensesTotal: Math.round(fixedExpensesTotal),
    variableExpensesTotal: Math.round(variableExpensesTotal),
    topCategories,
    budgetStatuses,
    goalsSummary,
    recentTransactionsCount: Array.isArray(transactions) ? transactions.length : 0,
  };
}

export function buildInitialWelcomeMessage(
  agentName: string,
  personaId: AdvisorPersonaId,
  snapshot: SanitizedFinancialSnapshot,
  userName = ''
): string {
  const text = welcomeFor(agentName, personaId, snapshot);
  if (!userName) return text;
  if (text.startsWith('כאן ')) return `${userName}, ${text}`;
  return text.replace(/^(שלום|אהלן|היי)/, `$1 ${userName}`);
}

function welcomeFor(
  agentName: string,
  personaId: AdvisorPersonaId,
  snapshot: SanitizedFinancialSnapshot
): string {
  const name = sanitizeAgentName(agentName) || 'היועץ שלך';
  const hasActivity = snapshot.totalIncome > 0 || snapshot.totalExpenses > 0;
  const topCat = snapshot.topCategories[0];

  switch (personaId) {
    case 'warm':
      if (!hasActivity) {
        return `שלום, איזה כיף שהתחברנו! קוראים לי ${name}, ואני כאן כדי ללוות אותך ברוגע ובלי שום לחץ או שיפוטיות.\nראיתי שבחודש ${snapshot.monthLabel} עדיין לא הוזנו תנועות — וזה בסדר גמור. אפשר להתחיל בקטן, לשאול כל שאלה או לתכנן יחד צעד ראשון.`;
      }
      return `שלום, אני ${name}, ואיזה משמח לפתוח איתך שיחה! ראיתי שבחודש ${snapshot.monthLabel} רשמת הכנסות של ${formatShekels(snapshot.totalIncome)} והוצאות של ${formatShekels(snapshot.totalExpenses)} (יתרה נוכחית: ${formatShekels(snapshot.netSavings)}).\n${
        snapshot.netSavings >= 0
          ? 'כל הכבוד על המעקב — עצם זה שאתה בודק את המספרים זה כבר ניצחון.'
          : 'אל תדאג מהמינוס הזמני, נסתכל על זה יחד בנחת ונמצא איך להקל על התזרים.'
      } על מה נרצה לדבר היום?`;

    case 'direct':
      if (!hasActivity) {
        return `שלום, כאן ${name}. תמונת מצב ל-${snapshot.monthLabel}: אין עדיין תנועות רשומות (₪0 הכנסות, ₪0 הוצאות).\nתעדכן הכנסות והוצאות באפליקציה או שאל שאלה ממוקדת ונעבוד עם מספרים מדויקים.`;
      }
      return `שלום, כאן ${name}. סיכום נתונים ל-${snapshot.monthLabel}:\n• הכנסות: ${formatShekels(snapshot.totalIncome)}\n• הוצאות: ${formatShekels(snapshot.totalExpenses)} (קבועות: ${formatShekels(snapshot.fixedExpensesTotal)}, משתנות: ${formatShekels(snapshot.variableExpensesTotal)})\n• מאזן נטו: ${formatShekels(snapshot.netSavings)} (שיעור חיסכון: ${snapshot.savingsRatePct}%)${
        topCat ? `\n• סעיף ההוצאה הגדול ביותר: ${topCat.category} (${formatShekels(topCat.amount)}, ${topCat.pctOfExpenses}%)` : ''
      }\nאיזה סעיף נבדוק עכשיו?`;

    case 'humor':
      if (!hasActivity) {
        return `אהלן! אני ${name}, החבר שלך לענייני כסף (רק בלי החליפה והעניבה של הבנקאים 😄).\nבחודש ${snapshot.monthLabel} הארנק שלך עדיין במצב זן מוחלט — אפס הכנסות ואפס הוצאות רשומות. זרוק לי שאלה או ספר לי מה היעד שלך ונצא לדרך!`;
      }
      return `היי! כאן ${name}, רשמית היועץ והחבר שלך לכסף 😎\nהצצתי במספרים של ${snapshot.monthLabel}: נכנסו ${formatShekels(snapshot.totalIncome)}, יצאו ${formatShekels(snapshot.totalExpenses)}, ונשארו ${formatShekels(snapshot.netSavings)} בעו"ש${
        topCat ? ` — כשברור ש"${topCat.category}" לקחו ביס רציני של ${formatShekels(topCat.amount)}` : ''
      }.\nיאללה, מה בא לך שנפצח היום? איפה לקצץ בלי לוותר על הקפה?`;

    case 'tough':
      if (!hasActivity) {
        return `כאן ${name}, המאמן הפיננסי שלך. נגמרו הדיבורים — בחודש ${snapshot.monthLabel} עדיין אין לך נתונים רשומים.\nהצעד הראשון למשמעת כלכלית הוא מדידה מלאה. תגיד לי מה יעד החיסכון שלך החודש ונצמיד לך תוכנית עבודה שלא משאירה מקום לתירוצים.`;
      }
      return `כאן ${name}. בוא ניגש ישר לעניין — ב-${snapshot.monthLabel} הכנסת ${formatShekels(snapshot.totalIncome)} והוצאת ${formatShekels(snapshot.totalExpenses)}, כלומר נטו ${formatShekels(snapshot.netSavings)} (${snapshot.savingsRatePct}% חיסכון).\n${
        snapshot.savingsRatePct < 15
          ? 'זה רחוק מהפוטנציאל שלך. אנחנו הולכים להדק חגורה ולשפר את המספר הזה השבוע.'
          : 'בסיס טוב, אבל אנחנו לא מסתפקים בבינוניות — אפשר לדחוף עוד קדימה.'
      } מה המטרה הראשונה שנסמן עכשיו?`;
  }
}

function buildAdvisorSystemPrompt(
  agentName: string,
  persona: AdvisorPersonaConfig,
  snapshot: SanitizedFinancialSnapshot
): string {
  const categoriesText =
    snapshot.topCategories.length > 0
      ? snapshot.topCategories
          .map((c) => `  - ${c.category}: ₪${c.amount} (${c.pctOfExpenses}% מההוצאות)`)
          .join('\n')
      : '  - אין עדיין הוצאות מסווגות החודש.';

  const budgetsText =
    snapshot.budgetStatuses.length > 0
      ? snapshot.budgetStatuses
          .map(
            (b) =>
              `  - ${b.category}: תקרה ₪${b.limit}, בפועל ₪${b.spent} (${
                b.isOver ? `חריגה של ₪${Math.abs(b.remaining)}` : `נותר ₪${b.remaining}`
              })`
          )
          .join('\n')
      : '  - לא הוגדרו תקרות תקציב.';

  const goalsText =
    snapshot.goalsSummary.length > 0
      ? snapshot.goalsSummary
          .map((g) => `  - ${g.title}: ₪${g.current} מתוך ₪${g.target} (${g.pct}%)`)
          .join('\n')
      : '  - לא הוגדרו יעדי חיסכון.';

  return `אתה סוכן בינה מלאכותית אישי ויועץ פיננסי חכם בתוך אפליקציית ניהול התקציב הישראלית Cal2Save.
המשתמש בחר לקרוא לך בשם: "${agentName}" ובחר עבורך את האישיות: "${persona.title}" (${persona.subtitle}).

${persona.systemPromptDirective}

תמונת המצב הפיננסית המסוכמת והמאובטחת של המשתמש לחודש ${snapshot.monthLabel} (בשקלים חדשים ₪):
- סה"כ הכנסות החודש: ₪${snapshot.totalIncome}
- סה"כ הוצאות החודש: ₪${snapshot.totalExpenses} (קבועות: ₪${snapshot.fixedExpensesTotal}, משתנות: ₪${snapshot.variableExpensesTotal})
- חיסכון/יתרה נטו החודש: ₪${snapshot.netSavings} (שיעור חיסכון: ${snapshot.savingsRatePct}%)
- מספר תנועות החודש: ${snapshot.recentTransactionsCount}
- קטגוריות ההוצאה המובילות:
${categoriesText}
- מצב תקרות תקציב:
${budgetsText}
- יעדי חיסכון:
${goalsText}

חוקי התנהגות מחייבים:
1. השב תמיד בעברית טבעית, ברורה, שלמה ותכליתית, תוך שמירה עקבית על השם שלך ("${agentName}") ועל האופי "${persona.title}".
2. בסס את התשובות שלך אך ורק על הנתונים שלמעלה ועל דברי המשתמש — לעולם אל תמציא עסקאות או סכומים שלא קיימים בנתונים.
3. הצג סכומים עם הסימן ₪ (למשל ₪1,250) ותן צעדים פרקטיים ומדידים שאפשר ליישם מיד.
4. הקפד לסיים כל משפט וכל רשימה בצורה מלאה וברורה, מותאמת לתצוגת מובייל.
5. אם המשתמש מבקש המלצת השקעה ספציפית בניירות ערך/מניות, הזכר בקצרה שהמידע הוא כללי ולימודי בלבד ואינו מהווה ייעוץ השקעות או תחליף ליועץ מוסמך.`;
}

/**
 * Local context-aware intelligence engine used when external AI endpoints
 * are unconfigured or unreachable, ensuring uninterrupted persona-faithful coaching.
 */
function generateSmartLocalAdvisorReply(
  agentName: string,
  personaId: AdvisorPersonaId,
  userMessage: string,
  snapshot: SanitizedFinancialSnapshot
): string {
  const q = userMessage.trim().toLowerCase();
  const topCat = snapshot.topCategories[0];
  const secondCat = snapshot.topCategories[1];
  const overBudgets = snapshot.budgetStatuses.filter((b) => b.isOver);
  const topGoal = snapshot.goalsSummary[0];

  const isAskingAboutOverrun =
    q.includes('חרג') || q.includes('תקציב') || q.includes('תקרה') || q.includes('מגבל');
  const isAskingAboutTopExpenses =
    q.includes('הוצא') || q.includes('הכי הרבה') || q.includes('קטגור') || q.includes('לאן') || q.includes('מבזבז');
  const isAskingAboutSaving =
    q.includes('לחסוך') || q.includes('חיסכון') || q.includes('תוכנית') || q.includes('קצץ') || q.includes('1,000') || q.includes('1000');
  const isAskingAboutGoals =
    q.includes('יעד') || q.includes('מטר') || q.includes('חלום');
  const isAskingSummary =
    q.includes('מצב') || q.includes('סיכום') || q.includes('איך אני') || q.includes('דוח') || q.includes('תמונת');

  // Helper values
  const suggestedCutAmount = topCat ? Math.max(150, Math.round((topCat.amount * 0.15) / 50) * 50) : 400;
  const fixedRatio = snapshot.totalIncome > 0
    ? Math.round((snapshot.fixedExpensesTotal / snapshot.totalIncome) * 100)
    : 0;

  if (isAskingAboutOverrun) {
    if (snapshot.budgetStatuses.length === 0) {
      switch (personaId) {
        case 'warm':
          return `בדקתי יחד איתך — עדיין לא הגדרת תקרות תקציב לקטגוריות, וזה לגמרי בסדר! אפשר להתחיל מלהגדיר תקרה רק ל-2 הקטגוריות הכי מרכזיות שלך החודש (למשל ${topCat ? topCat.category : 'סופר ומסעדות'}), בלי להעמיס.`;
        case 'direct':
          return `אין תקרות תקציב מוגדרות במערכת לחודש ${snapshot.monthLabel}.\nהוצאות בפועל עד כה: ${formatShekels(snapshot.totalExpenses)}${topCat ? `, כשהקטגוריה הגדולה ביותר היא ${topCat.category} (${formatShekels(topCat.amount)})` : ''}.\nהמלצה: הגדר תקרה מידית במסך "תכנון והגבלות תקציב".`;
        case 'humor':
          return `חדשות טובות וחדשות פחות טובות: אי אפשר לחרוג מתקציב אם בכלל לא הגדרת אחד 😉\nנכון לעכשיו אין תקרות מוגדרות, אבל אם נציץ בנתונים שלך — כדאי לשים גדר קטנה סביב ${topCat ? `"${topCat.category}" (${formatShekels(topCat.amount)})` : 'ההוצאות המשתנות'} לפני שזה הופך להרגל.`;
        case 'tough':
          return `תקשיב לי טוב — אין לך כרגע תקרות תקציב מוגדרות, וזה אומר שאין לך בלמים!\nבלי גבולות ברורים הכסף נוזל. היום אתה נכנס ל"ניהול תקציב" ומגדיר תקרה קשיחה לפחות ל-${topCat ? topCat.category : '3 הקטגוריות המובילות שלך'}. בלי תירוצים.`;
      }
    }

    if (overBudgets.length > 0) {
      const overList = overBudgets
        .slice(0, 3)
        .map((b) => `${b.category} (חריגה של ${formatShekels(Math.abs(b.remaining))} מעל ${formatShekels(b.limit)})`)
        .join(', ');
      switch (personaId) {
        case 'warm':
          return `ראיתי שיש חריגה קטנה ב-${overList}, וזה קורה לכולם — אין צורך להרגיש אשמה. העיקר ששמנו לב בזמן.\nבוא ננסה להאט מעט בקטגוריות האלה בימים שנותרו עד סוף ${snapshot.monthLabel}, ונראה איך זה מאזן את התמונה.`;
        case 'direct':
          return `זוהו ${overBudgets.length} חריגות תקציב ב-${snapshot.monthLabel}:\n${overList}.\nיתרה כוללת החודש: ${formatShekels(snapshot.netSavings)}. פעולה נדרשת: הקפאת הוצאות לא חיוניות בסעיפים אלו עד סוף החודש.`;
        case 'humor':
          return `אופס, מישהו פרץ את הגדר! 😅 יש חריגה ב-${overList}.\nלא סוף העולם — פשוט נשים על הסעיפים האלה שלט "סגור לשיפוצים" לשבוע הקרוב ונשמור על שאר הכסף רגוע.`;
        case 'tough':
          return `חריגה! ${overList}.\nכשאנחנו קובעים תקרה — היא קדושה. מהרגע הזה יש לך עצירה מוחלטת בסעיפים שחרגו עד סוף ${snapshot.monthLabel}. קח פיקוד על הארנק ותחזיר את השליטה לידיים שלך.`;
      }
    }

    switch (personaId) {
      case 'warm':
        return `איזה יופי — בדקתי את כל תקרות התקציב שלך ל-${snapshot.monthLabel}, ואתה עומד בכולן בלי אף חריגה! זה מראה על מודעות ושליטה נהדרת.`;
      case 'direct':
        return `סטטוס תקציב ${snapshot.monthLabel}: 0 חריגות מתוך ${snapshot.budgetStatuses.length} תקרות מוגדרות. ההוצאות במסגרת המתוכננת.`;
      case 'humor':
        return `כבוד! בדקתי את כל ${snapshot.budgetStatuses.length} התקרות שלך ואפס חריגות — אפילו רואה החשבון שלי היה מזיל דמעה של אושר 😎`;
      case 'tough':
        return `עבודה יפה — אפס חריגות מתוך ${snapshot.budgetStatuses.length} תקרות. אל תירדם בשמירה: אם נשאר מרווח, תעביר אותו ישר לחיסכון במקום לבזבז אותו עד סוף החודש!`;
    }
  }

  if (isAskingAboutTopExpenses) {
    if (!topCat) {
      return `${agentName} כאן: עדיין אין הוצאות רשומות לחודש ${snapshot.monthLabel}, ולכן אין קטגוריה מובילה. ברגע שתזין הוצאות או תסרוק דוח עו"ש, אנתח עבורך בדיוק לאן הולך הכסף.`;
    }
    const breakdown = snapshot.topCategories
      .slice(0, 3)
      .map((c, idx) => `${idx + 1}. ${c.category}: ${formatShekels(c.amount)} (${c.pctOfExpenses}%)`)
      .join('\n');

    switch (personaId) {
      case 'warm':
        return `הנה ההתפלגות המרכזית שלך ב-${snapshot.monthLabel}, בלי שיפוטיות אלא רק כדי שנראה יחד לאן הכסף זורם:\n${breakdown}\nהסעיף הבולט ביותר הוא ${topCat.category}. מה לדעתך מתוך ההוצאות שם היה הכי משמעותי עבורך, ואיפה מרגיש לך נוח לרווח מעט?`;
      case 'direct':
        return `3 ההוצאות הגדולות ב-${snapshot.monthLabel} מתוך סך של ${formatShekels(snapshot.totalExpenses)}:\n${breakdown}\nשלושת הסעיפים יחד מהווים את עיקר היציאה התזרימית. צמצום של 15% ב-${topCat.category} יחסוך כ-${formatShekels(suggestedCutAmount)} בחודש.`;
      case 'humor':
        return `השטיח האדום של ההוצאות ב-${snapshot.monthLabel} הולך ל:\n${breakdown}\n"${topCat.category}" לקח את המקום הראשון בפודיום! 🏆 בוא נבדוק אם אפשר להוריד אותו קצת בדרגה ולפנק את שורת החיסכון במקום.`;
      case 'tough':
        return `המספרים לא משקרים — הנה הדליפה המרכזית שלך ב-${snapshot.monthLabel}:\n${breakdown}\n${topCat.category} שואב לך ${topCat.pctOfExpenses}% מההוצאות! המשימה שלך: לקצץ מהסעיף הזה ${formatShekels(suggestedCutAmount)} החודש. בלי הנחות.`;
    }
  }

  if (isAskingAboutSaving) {
    const realisticTarget = snapshot.totalIncome > 0
      ? Math.max(300, Math.round((snapshot.totalIncome * 0.15) / 50) * 50)
      : 1000;

    switch (personaId) {
      case 'warm':
        return `איזו החלטה נפלאה לחשוב על חיסכון! ב-${snapshot.monthLabel} היתרה שלך היא ${formatShekels(snapshot.netSavings)}.\nכדי לבנות חיסכון יציב בלי להרגיש מחנק, אני מציע שנתחיל מהפרשה אוטומטית בתחילת החודש של סכום שנעים לך איתו${
          topCat ? `, ובמקביל ננסה לייעל ב-${formatShekels(suggestedCutAmount)} את סעיף "${topCat.category}"` : ''
        }. צעד קטן וקבוע מנצח כל דיאטה קיצונית.`;
      case 'direct':
        return `תוכנית חיסכון אופרטיבית ל-${snapshot.monthLabel}:\n1. יעד ריאלי לפי הכנסתך (${formatShekels(snapshot.totalIncome)}): ${formatShekels(realisticTarget)}/חודש (15%).\n2. פוטנציאל צמצום מיידי: ${topCat ? `קיצוץ 15% ב-${topCat.category} = ${formatShekels(suggestedCutAmount)}` : 'הגדרת תקרה להוצאות משתנות'}.\n3. הוצאות קבועות מהוות ${fixedRatio}% מההכנסה — בדוק מחזור ביטוחים/תקשורת.\nהפרד את סכום החיסכון ביום קבלת המשכורת.`;
      case 'humor':
        return `בוא נארגן לך תוכנית חיסכון שתשאיר לך כסף גם לפיצה של שישי 🍕\nהטריק הכי טוב? "שלם לעצמך ראשון": ביום שנכנסת המשכורת, שולחים ${formatShekels(realisticTarget)} לחיסכון עוד לפני שהאפליקציות משלוחים יודעות שיש משכורת!${
          topCat ? ` ואם נצמצם רק ${formatShekels(suggestedCutAmount)} מ"${topCat.category}", זה כבר סגור.` : ''
        }`;
      case 'tough':
        return `רוצה לחסוך? אז קודם משלמים לחיסכון ואז חיים ממה שנשאר — לא הפוך!\nהיעד שלך לחודש הקרוב: להעביר ${formatShekels(realisticTarget)} ביום המשכורת ליעד סגור, ולחתוך ${formatShekels(suggestedCutAmount)} מהסעיף הכי בזבזני שלך${
          topCat ? ` (${topCat.category})` : ''
        }. קבע תזכורת ודווח לי בסוף השבוע!`;
    }
  }

  if (isAskingAboutGoals) {
    if (snapshot.goalsSummary.length === 0) {
      switch (personaId) {
        case 'warm':
          return `עדיין לא הוגדר יעד חיסכון באפליקציה, וזה הזמן הכי טוב לבחור משהו שבאמת מרגש אותך — חופשה, קרן ביטחון או רכישה גדולה. גם יעד קטן נותן מוטיבציה נפלאה.`;
        case 'direct':
          return `אין יעדי חיסכון מוגדרים במערכת. גש למסך "יעדי חיסכון", קבע סכום יעד ותאריך יעד, ונוכל לחשב את ההפקדה החודשית הנדרשת.`;
        case 'humor':
          return `הרשימה של יעדי החיסכון ריקה כרגע — הכסף שלך מחפש מטרה בחיים! 😄 כנס למסך "יעדי חיסכון" ותן לו משימה (חופשה, קרן חירום או גאדג׳ט חדש).`;
        case 'tough':
          return `חיסכון בלי יעד זה כמו לרוץ בלי קו סיום! תיכנס עכשיו למסך "יעדי חיסכון", תציב מספר ברור ותאריך, ואני אדאג שתעמוד בו.`;
      }
    }

    const goalLine = `${topGoal.title}: ${formatShekels(topGoal.current)} מתוך ${formatShekels(topGoal.target)} (${topGoal.pct}%)`;
    switch (personaId) {
      case 'warm':
        return `כל הכבוד על ההשקעה ביעד שלך — ${goalLine}. כל הפקדה, גם צנועה, מקרבת אותך למטרה. עם היתרה החודשית של ${formatShekels(snapshot.netSavings)}, נוכל לחשוב יחד כמה נעים לך להפריש השבוע.`;
      case 'direct':
        return `מצב היעד המוביל: ${goalLine}. חסרים עוד ${formatShekels(Math.max(0, topGoal.target - topGoal.current))}. מאזן נטו החודש עומד על ${formatShekels(snapshot.netSavings)}.`;
      case 'humor':
        return `היעד "${topGoal.title}" כבר ב-${topGoal.pct}% מהדרך! (${formatShekels(topGoal.current)} מתוך ${formatShekels(topGoal.target)}). עוד כמה קיצוצים חכמים ואנחנו חוגגים קו סיום 🎉`;
      case 'tough':
        return `היעד "${topGoal.title}" נמצא ב-${topGoal.pct}% — חסרים עוד ${formatShekels(Math.max(0, topGoal.target - topGoal.current))}. אל תסתכל על המרחק, תסתכל על ההפקדה הבאה! תן בוסט השבוע ותסגור עוד 5% מהיעד.`;
    }
  }

  // Default / general summary reply
  if (isAskingSummary || q.length > 0) {
    switch (personaId) {
      case 'warm':
        return `תמיד שמח לשוחח איתך! ב-${snapshot.monthLabel} ההכנסות שלך הן ${formatShekels(snapshot.totalIncome)}, ההוצאות הן ${formatShekels(snapshot.totalExpenses)}, והמאזן הוא ${formatShekels(snapshot.netSavings)}.${
          topCat ? ` ההוצאה המרכזית החודש היא ב"${topCat.category}" (${formatShekels(topCat.amount)}).` : ''
        }\nספר לי מה הכי מעסיק אותך כרגע — לצמצם סעיף מסוים, לתכנן חיסכון או פשוט לעשות סדר? אני כאן בקצב שלך.`;
      case 'direct':
        return `תמונת מצב ${snapshot.monthLabel}:\n• הכנסות: ${formatShekels(snapshot.totalIncome)}\n• הוצאות: ${formatShekels(snapshot.totalExpenses)} (קבועות ${formatShekels(snapshot.fixedExpensesTotal)} / משתנות ${formatShekels(snapshot.variableExpensesTotal)})\n• מאזן נטו: ${formatShekels(snapshot.netSavings)} (${snapshot.savingsRatePct}% חיסכון)${
          topCat && secondCat
            ? `\n• הוצאות מובילות: ${topCat.category} (${formatShekels(topCat.amount)}), ${secondCat.category} (${formatShekels(secondCat.amount)})`
            : topCat
            ? `\n• הוצאה מובילה: ${topCat.category} (${formatShekels(topCat.amount)})`
            : ''
        }\nשאל שאלה ממוקדת על תקציב, חיסכון או קטגוריה וננתח את הפתרון.`;
      case 'humor':
        return `טוב שבאת לדבר איתי! הנה תקציר הפרק הקודם של ${snapshot.monthLabel}: הכנסות ${formatShekels(snapshot.totalIncome)}, הוצאות ${formatShekels(snapshot.totalExpenses)}, ובינתיים ${formatShekels(snapshot.netSavings)} יושבים על הספסל.\n${
          topCat ? `כוכב ההוצאות החודש הוא "${topCat.category}" עם ${formatShekels(topCat.amount)}. ` : ''
        }זרוק לי מה על הלב — איך לקצץ, איפה לחסוך, או סתם לבדוק אם מגיע לך פינוק החודש 😄`;
      case 'tough':
        return `${agentName} על הקו. תמונת המצב של ${snapshot.monthLabel}: הכנסות ${formatShekels(snapshot.totalIncome)}, הוצאות ${formatShekels(snapshot.totalExpenses)}, נטו ${formatShekels(snapshot.netSavings)} (${snapshot.savingsRatePct}%).\n${
          topCat ? `האויב המרכזי שלך החודש הוא סעיף "${topCat.category}" (${formatShekels(topCat.amount)}). ` : ''
        }תגיד לי מה היעד שלך לשבוע הקרוב — חותכים הוצאות או מעלים חיסכון? בוא נעשה עבודה.`;
    }
  }

  return buildInitialWelcomeMessage(agentName, personaId, snapshot);
}

/**
 * Sends a multi-turn user message to the AI advisor after verifying explicit
 * external-AI consent. Uses:
 * 1. External Cloudflare/Vercel Proxy (when NEXT_PUBLIC_AI_PROXY_URL is configured)
 * 2. Firebase AI Logic SDK (GoogleAIBackend)
 * 3. Firebase Cloud Function callable (`chatWithFinancialAdvisor`)
 * 4. Context-aware local persona intelligence fallback
 */
export async function sendAdvisorChatMessage(params: {
  agentName: string;
  personaId: AdvisorPersonaId;
  consentAccepted: boolean;
  consentVersion?: number;
  userMessage: string;
  history: ChatMessage[];
  snapshot: SanitizedFinancialSnapshot;
  memory?: string[];
  /** First name only (src/lib/firstName.ts), so the advisor can address the user by it. */
  userName?: string;
  /** Called with the whole reply so far while it is being written. */
  onText?: (text: string) => void;
}): Promise<SendAdvisorChatResult> {
  if (!params.consentAccepted) {
    throw new Error('נדרש לאשר את אזהרת האבטחה והעברת הנתונים לכלי AI חיצוני לפני שליחת הודעה.');
  }

  const cleanName = sanitizeAgentName(params.agentName) || 'היועץ שלך';
  const persona = ADVISOR_PERSONAS[params.personaId] || ADVISOR_PERSONAS.warm;
  const cleanMessage = params.userMessage
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 2000);

  if (!cleanMessage) {
    throw new Error('אנא כתוב הודעה או שאלה ליועץ.');
  }

  const systemPrompt = buildAdvisorSystemPrompt(cleanName, persona, params.snapshot);

  // Build valid strictly alternating conversation history starting from a user turn and ending on model
  const recentRaw = (Array.isArray(params.history) ? params.history : []).slice(-12);
  const sanitizedHistoryPayload: { role: 'user' | 'model'; text: string }[] = [];

  for (const m of recentRaw) {
    if (!m || typeof m.content !== 'string' || !m.content.trim()) continue;
    const role: 'user' | 'model' = m.role === 'assistant' ? 'model' : 'user';
    const text = m.content.trim().slice(0, 2000);
    if (sanitizedHistoryPayload.length === 0) {
      if (role !== 'user') continue;
      sanitizedHistoryPayload.push({ role, text });
    } else {
      const prev = sanitizedHistoryPayload[sanitizedHistoryPayload.length - 1];
      if (prev.role === role) {
        prev.text = `${prev.text}\n${text}`.slice(0, 2000);
      } else {
        sanitizedHistoryPayload.push({ role, text });
      }
    }
  }

  if (
    sanitizedHistoryPayload.length > 0 &&
    sanitizedHistoryPayload[sanitizedHistoryPayload.length - 1].role === 'user'
  ) {
    sanitizedHistoryPayload.pop();
  }

  const currentUser = auth.currentUser;

  // Strategy 1: External AI Proxy (authenticated via Firebase ID Token)
  const proxyUrl = (process.env.NEXT_PUBLIC_AI_PROXY_URL || '').trim();
  if (proxyUrl && currentUser) {
    try {
      const idToken = await currentUser.getIdToken();
      const res = await fetch(proxyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          mode: 'advisor_chat',
          systemPrompt,
          userMessage: cleanMessage,
          history: sanitizedHistoryPayload,
        }),
      });

      if (res.ok) {
        const json = await res.json();
        if (json?.success && typeof json.reply === 'string' && json.reply.trim()) {
          return { reply: json.reply.trim(), source: 'cloud_ai' };
        }
      }
    } catch (proxyErr) {
      console.warn('Advisor external AI proxy notice:', proxyErr);
    }
  }

  // Strategy 2: Firebase Cloud Function (Blaze server-side GEMINI_API_KEY)
  if (currentUser) {
    try {
      // The server builds the advisor instructions from the snapshot (functions/advisorPrompt.js),
      // so they can be improved without a new app release.
      const chatFn = httpsCallable<
        {
          snapshot: SanitizedFinancialSnapshot;
          agentName: string;
          personaId: AdvisorPersonaId;
          userMessage: string;
          history: { role: 'user' | 'model'; text: string }[];
          includeTransactions: boolean;
          supportsActions: boolean;
          memory: string[];
          userName: string;
        },
        { success?: boolean; reply?: string; action?: AdvisorAction | null },
        { text?: string }
      >(functions, 'chatWithFinancialAdvisor', { timeout: 45000 });
      const payload = {
        snapshot: params.snapshot,
        agentName: cleanName,
        personaId: persona.id,
        userMessage: cleanMessage,
        history: sanitizedHistoryPayload,
        // The server reads the user's own recent transactions (functions/advisorTransactions.js).
        includeTransactions: true,
        supportsActions: true,
        memory: params.memory || [],
        userName: params.userName || '',
      };

      let data: { success?: boolean; reply?: string; action?: AdvisorAction | null };
      if (params.onText && typeof ReadableStream !== 'undefined') {
        const result = await chatFn.stream(payload);
        for await (const chunk of result.stream) {
          if (chunk?.text) params.onText(chunk.text);
        }
        data = await result.data;
      } else {
        data = (await chatFn(payload)).data;
      }

      if (data?.success && typeof data.reply === 'string' && data.reply.trim()) {
        return { reply: data.reply.trim(), source: 'cloud_ai', action: data.action || null };
      }
    } catch (fnErr) {
      console.warn('Advisor Cloud Function notice:', fnErr);
    }
  }

  // No direct client-to-Gemini path here on purpose: it would bypass the server's per-user limits.

  // Strategy 3: Context-Aware Local Financial Advisor Fallback
  const localReply = generateSmartLocalAdvisorReply(
    cleanName,
    persona.id,
    cleanMessage,
    params.snapshot
  );
  return { reply: localReply, source: 'local_engine' };
}
