// Last 7 days against the 7 before them. Plain arithmetic, no AI, nothing leaves the device.
export interface WeeklySummary {
  spent: number;
  previousSpent: number;
  topCategory: { category: string; amount: number } | null;
}

export function buildWeeklySummary(
  transactions: { type?: string; amount?: number; date?: string; category?: string }[],
  now: Date = new Date()
): WeeklySummary | null {
  const day = 24 * 60 * 60 * 1000;
  const end = now.getTime();
  let spent = 0;
  let previousSpent = 0;
  const byCategory = new Map<string, number>();

  for (const t of transactions) {
    if (t.type !== 'expense') continue;
    const age = end - new Date(t.date || '').getTime();
    const amount = Number(t.amount) || 0;
    if (age >= 0 && age < 7 * day) {
      spent += amount;
      const category = t.category || 'אחר';
      byCategory.set(category, (byCategory.get(category) || 0) + amount);
    } else if (age >= 7 * day && age < 14 * day) {
      previousSpent += amount;
    }
  }

  if (spent === 0 && previousSpent === 0) return null;
  const top = [...byCategory].sort((a, b) => b[1] - a[1])[0];
  return {
    spent: Math.round(spent),
    previousSpent: Math.round(previousSpent),
    topCategory: top ? { category: top[0], amount: Math.round(top[1]) } : null,
  };
}
