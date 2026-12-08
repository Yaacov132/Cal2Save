// Dashboard insights: plain calculations on the device (source: 'rule'), no AI call and nothing
// leaves the phone. Each one can be handed to the AI advisor as a question.
// The thresholds mirror functions/advisorInsights.js so the advisor tells the same story.

export interface DashboardInsight {
  id: string;
  tone: 'warning' | 'info' | 'positive';
  text: string;
  basis: string;
  question: string;
  source: 'rule';
}

interface Tx {
  type?: string;
  amount?: number;
  date?: string;
  category?: string;
  merchant?: string;
  note?: string;
  isFixed?: boolean;
}

const MAX_INSIGHTS = 10;
const NEAR_BUDGET = 0.85;
// Minimum data before saying anything, so one or two rows never look like a pattern
const COMPARE_MIN_ROWS = 3;
const SMALL_PURCHASE = 40;
const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

const shekels = (n: number) => `₪${(Math.round(n * 100) / 100).toLocaleString('en-US')}`;
const dayOf = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

export function buildDashboardInsights(
  transactions: Tx[],
  budgets: { category: string; limit: number }[],
  now: Date = new Date()
): DashboardInsight[] {
  const today = dayOf(now);
  const [year, month, dayOfMonth] = today.split('-').map(Number);
  const thisMonth = today.slice(0, 7);
  const lastMonth = new Date(Date.UTC(year, month - 2, 15)).toISOString().slice(0, 7);

  const rows = transactions
    .filter((t) => (t.type === 'expense' || t.type === 'income') && t.date && !isNaN(new Date(t.date).getTime()))
    .map((t) => ({
      type: t.type as 'expense' | 'income',
      amount: Number(t.amount) || 0,
      day: dayOf(new Date(t.date as string)),
      category: t.category || 'אחר',
      merchant: (t.merchant || t.note || '').trim(),
      isFixed: Boolean(t.isFixed),
    }));
  const current = rows.filter((r) => r.day.startsWith(thisMonth));
  const expenses = current.filter((r) => r.type === 'expense');
  const insights: DashboardInsight[] = [];
  const add = (i: Omit<DashboardInsight, 'source'>) => insights.push({ ...i, source: 'rule' });

  // Budgets: over the limit first, then close to it
  const spentByCategory = new Map<string, number>();
  for (const r of expenses) spentByCategory.set(r.category, (spentByCategory.get(r.category) || 0) + r.amount);
  const used = budgets
    .filter((b) => b.limit > 0)
    .map((b) => ({ ...b, spent: spentByCategory.get(b.category) || 0 }))
    .filter((b) => b.spent >= b.limit * NEAR_BUDGET)
    .sort((a, b) => b.spent / b.limit - a.spent / a.limit);
  for (const b of used.slice(0, 2)) {
    const over = b.spent > b.limit;
    add({
      id: `budget:${b.category}`,
      tone: 'warning',
      text: over
        ? `חריגה בתקציב ${b.category}: ${shekels(b.spent - b.limit)} מעל התקרה`
        : `${b.category}: ניצלת ${Math.round((b.spent / b.limit) * 100)}% מהתקרה`,
      basis: `לפי התקרה של ${shekels(b.limit)}`,
      question: `איך לצמצם את ההוצאה על ${b.category} עד סוף החודש?`,
    });
  }

  // Same day, merchant and amount more than once
  const seen = new Map<string, number>();
  for (const r of expenses) {
    if (!r.merchant) continue;
    const key = `${r.day}|${r.merchant}|${r.amount}`;
    seen.set(key, (seen.get(key) || 0) + 1);
  }
  for (const [key, count] of seen) {
    if (count < 2) continue;
    const [day, merchant, amount] = key.split('|');
    add({
      id: `duplicate:${key}`,
      tone: 'warning',
      text: `ייתכן חיוב כפול: ${merchant}, ${shekels(Number(amount))}`,
      basis: `${count} תנועות זהות ב-${day.split('-').reverse().join('.')}`,
      question: `יש לי חיוב כפול ב${merchant}?`,
    });
  }

  // A once-a-month charge that went up (by up to 30%, so ordinary shopping is not counted)
  const monthly = new Map<string, number[]>();
  for (const r of rows) {
    if (r.type !== 'expense' || !r.merchant) continue;
    const m = r.day.slice(0, 7);
    if (m !== thisMonth && m !== lastMonth) continue;
    const pair = monthly.get(r.merchant) || [0, 0, 0, 0]; // prevCount, prevAmount, nowCount, nowAmount
    const at = m === lastMonth ? 0 : 2;
    pair[at] += 1;
    pair[at + 1] = r.amount;
    monthly.set(r.merchant, pair);
  }
  for (const [merchant, [prevCount, prev, nowCount, amount]] of monthly) {
    if (prevCount !== 1 || nowCount !== 1 || amount <= prev || amount > prev * 1.3) continue;
    add({
      id: `price:${merchant}`,
      tone: 'warning',
      text: `${merchant} התייקר: מ-${shekels(prev)} ל-${shekels(amount)}`,
      basis: 'לעומת החודש הקודם',
      question: 'יש לי מנויים או חיובים שהתייקרו?',
    });
  }

  const sum = (list: typeof rows) => list.reduce((s, r) => s + r.amount, 0);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const soFar = expenses.filter((r) => r.day <= today);
  const variableRows = soFar.filter((r) => !r.isFixed);
  const dm = (day: string) => day.split('-').reverse().slice(0, 2).join('.');

  // The same days of last month, so a half month is not compared with a full one
  const before = rows.filter(
    (r) => r.type === 'expense' && r.day.startsWith(lastMonth) && Number(r.day.slice(8)) <= dayOfMonth
  );
  if (before.length >= COMPARE_MIN_ROWS && soFar.length > 0) {
    const basis = `לעומת 1 עד ${dayOfMonth} בחודש הקודם`;
    const totals = (list: typeof rows) => {
      const map = new Map<string, number>();
      for (const r of list) map.set(r.category, (map.get(r.category) || 0) + r.amount);
      return map;
    };
    const prev = totals(before);
    const jump = [...totals(soFar)]
      .map(([category, amount]) => ({ category, amount, was: prev.get(category) || 0 }))
      .filter((c) => c.was > 0 && c.amount >= c.was * 1.3 && c.amount - c.was >= 100)
      .sort((a, b) => b.amount - b.was - (a.amount - a.was))[0];
    if (jump) {
      add({
        id: `category-up:${jump.category}`,
        tone: 'warning',
        text: `${jump.category} עלה: ${shekels(jump.amount)} לעומת ${shekels(jump.was)}`,
        basis,
        question: `למה ההוצאה על ${jump.category} עלתה החודש?`,
      });
    }
    const saved = sum(before) - sum(soFar);
    if (saved >= 100 && saved >= sum(before) * 0.1) {
      add({
        id: 'spent-less',
        tone: 'positive',
        text: `כל הכבוד: הוצאת ${shekels(saved)} פחות מבחודש הקודם`,
        basis,
        question: 'איפה חסכתי החודש ואיך להמשיך כך?',
      });
    }
  }

  // What is left per day inside the budgets the user set
  const budgeted = budgets.filter((b) => b.limit > 0);
  const left = budgeted.reduce((s, b) => s + b.limit - (spentByCategory.get(b.category) || 0), 0);
  if (expenses.length > 0 && budgeted.length > 0 && left > 0) {
    add({
      id: 'daily',
      tone: 'info',
      text: `נשארו לך כ-${shekels(Math.floor(left / (days - dayOfMonth + 1)))} ליום בתוך התקציב`,
      basis: `${shekels(left)} שנותרו בקטגוריות עם תקרה, ${days - dayOfMonth + 1} ימים`,
      question: 'איך להסתדר עם מה שנשאר בתקציב עד סוף החודש?',
    });
  }

  // The merchant visited most
  const visits = new Map<string, { count: number; total: number }>();
  for (const r of variableRows) {
    if (!r.merchant) continue;
    const v = visits.get(r.merchant) || { count: 0, total: 0 };
    visits.set(r.merchant, { count: v.count + 1, total: v.total + r.amount });
  }
  const top = [...visits].sort((a, b) => b[1].count - a[1].count || b[1].total - a[1].total)[0];
  if (top && top[1].count >= 3) {
    add({
      id: `frequent:${top[0]}`,
      tone: 'info',
      text: `${top[0]}: ${top[1].count} קניות, ${shekels(top[1].total)} יחד`,
      basis: `בממוצע ${shekels(Math.round(top[1].total / top[1].count))} לקנייה החודש`,
      question: `כמה אני מוציא ב${top[0]} ואיך לצמצם?`,
    });
  }

  // Small purchases that add up
  const small = variableRows.filter((r) => r.amount > 0 && r.amount <= SMALL_PURCHASE);
  if (small.length >= 8) {
    add({
      id: 'small',
      tone: 'info',
      text: `${small.length} קניות קטנות הצטברו ל-${shekels(sum(small))}`,
      basis: `קניות עד ${shekels(SMALL_PURCHASE)} החודש`,
      question: 'על מה הקניות הקטנות שלי החודש?',
    });
  }

  // One purchase that is a large part of the variable spending
  const biggest = [...variableRows].sort((a, b) => b.amount - a.amount)[0];
  if (variableRows.length >= 5 && biggest.amount >= sum(variableRows) * 0.25) {
    add({
      id: 'biggest',
      tone: 'info',
      text: `ההוצאה הגדולה החודש: ${biggest.merchant || biggest.category}, ${shekels(biggest.amount)}`,
      basis: `${Math.round((biggest.amount / sum(variableRows)) * 100)}% מההוצאות המשתנות, ב-${dm(biggest.day)}`,
      question: 'איך ההוצאה הגדולה החודש משפיעה על התקציב שלי?',
    });
  }

  // The weekday that costs the most
  if (dayOfMonth >= 14 && variableRows.length >= 10) {
    const week = [0, 0, 0, 0, 0, 0, 0];
    for (const r of variableRows) week[new Date(`${r.day}T00:00:00Z`).getUTCDay()] += r.amount;
    const max = Math.max(...week);
    if (max >= sum(variableRows) * 0.3) {
      add({
        id: 'weekday',
        tone: 'info',
        text: `יום ${WEEKDAYS[week.indexOf(max)]} הוא היום היקר שלך החודש`,
        basis: `${shekels(max)}, שהם ${Math.round((max / sum(variableRows)) * 100)}% מההוצאות המשתנות`,
        question: `למה אני מוציא הכי הרבה ביום ${WEEKDAYS[week.indexOf(max)]}?`,
      });
    }
  }

  // Fixed charges, with what they cost over a year
  const fixedRows = expenses.filter((r) => r.isFixed);
  if (fixedRows.length >= 2) {
    add({
      id: 'fixed',
      tone: 'info',
      text: `חיובים קבועים: ${shekels(sum(fixedRows))} ב-${fixedRows.length} תשלומים`,
      basis: `בקצב הזה כ-${shekels(Math.round(sum(fixedRows) * 12))} בשנה`,
      question: 'על אילו חיובים קבועים אפשר לוותר?',
    });
  }

  // End-of-month estimate
  if (dayOfMonth >= 4 && expenses.length > 0) {
    const variable = sum(expenses.filter((r) => !r.isFixed && r.day <= today));
    const fixed = sum(expenses.filter((r) => r.isFixed));
    const paid = new Set(expenses.map((r) => r.merchant));
    const expected = sum(
      rows.filter((r) => r.type === 'expense' && r.isFixed && r.day.startsWith(lastMonth) && !paid.has(r.merchant))
    );
    add({
      id: 'forecast',
      tone: 'info',
      text: `בקצב הזה ההוצאות החודש יגיעו לכ-${shekels(Math.round((variable / dayOfMonth) * days + fixed + expected))}`,
      basis: `הערכה לפי ${dayOfMonth} הימים הראשונים`,
      question: 'איך אסיים את החודש בקצב הזה?',
    });
  }

  // Warnings first: the card shows only the first few until the user opens the rest
  const rank = { warning: 0, positive: 1, info: 2 };
  return insights.sort((a, b) => rank[a.tone] - rank[b.tone]).slice(0, MAX_INSIGHTS);
}
