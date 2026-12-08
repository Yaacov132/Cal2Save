// Dashboard insights: plain calculations on the device (source: 'rule'), no AI call and nothing
// leaves the phone. Each one can be handed to the AI advisor as a question.
// The thresholds mirror functions/advisorInsights.js so the advisor tells the same story.

export interface DashboardInsight {
  id: string;
  tone: 'warning' | 'info';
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

const MAX_INSIGHTS = 4;
const NEAR_BUDGET = 0.85;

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

  // End-of-month estimate
  if (dayOfMonth >= 4 && expenses.length > 0) {
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const sum = (list: typeof rows) => list.reduce((s, r) => s + r.amount, 0);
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

  return insights.slice(0, MAX_INSIGHTS);
}
