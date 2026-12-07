/**
 * Server-side advisor snapshot sync.
 *
 * The advisor space reads a copy of the client's numbers from
 *   advisor_links/{advisorUid_clientUid}            (current month summary, client list card)
 *   advisor_links/{linkId}/months/{YYYY-MM}         (month picker / dossier)
 * Until now only the client's own app wrote that copy, and only when it ran a build that
 * has the sync code. Transactions that reach users/{uid}/data/finances any other way
 * (Apple Pay / wallet ingest function, the phone apps' older bundled builds, another device
 * that is not open) never reached the advisor, so the advisor saw stale numbers.
 *
 * This trigger rebuilds the copy from the stored finances doc on every write, with the
 * same math as the client app (TransactionContext totals + cleanMockData dedupe) and the
 * same document shape and signature as src/services/advisorClientsService.ts, so the
 * client-side sync and this one agree and skip each other's unchanged months.
 */
const { onDocumentWritten, onDocumentUpdated } = require('firebase-functions/v2/firestore');
const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

const TIME_ZONE = 'Asia/Jerusalem';
const MAX_MONTH_TXS = 1000;
const MAX_SHARED_MONTHS = 60;
const MAX_BUDGET_LINES = 40;

/** Mirrors buildBudgetLines in src/services/advisorClientsService.ts */
function buildBudgetLines(budgets, spentByCategory) {
  return (Array.isArray(budgets) ? budgets : [])
    .filter(b => b && b.category)
    .slice(0, MAX_BUDGET_LINES)
    .map(b => ({
      category: String(b.category).slice(0, 100),
      limit: Number(b.limit) || 0,
      spent: spentByCategory.get(b.category) || 0
    }));
}

const monthFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit' });

function monthKeyOf(date) {
  const parts = monthFormatter.formatToParts(date);
  const y = parts.find(p => p.type === 'year').value;
  const m = parts.find(p => p.type === 'month').value;
  return `${y}-${m}`;
}

function txMonthKey(tx) {
  if (!tx || !tx.date) return null;
  const d = new Date(tx.date);
  return isNaN(d.getTime()) ? null : monthKeyOf(d);
}

function txKind(tx) {
  const t = String((tx && tx.type) || '').toLowerCase();
  if (t === 'income') return 'income';
  if (t === 'expense') return 'expense';
  return null;
}

function txSortTime(tx) {
  const d = new Date((tx && (tx.occurredAt || tx.date)) || 0).getTime();
  return isNaN(d) ? 0 : d;
}

function hashString(input) {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36) + ':' + input.length.toString(36);
}

function resolveClientFinancialMetrics(income, expenses, budgetLimit) {
  const netSavings = income - expenses;
  const savingsRate = income > 0 ? (netSavings / income) * 100 : null;
  let budgetStatus = 'no_budget';
  let overBudgetAmount = 0;
  if (budgetLimit && budgetLimit > 0) {
    if (expenses > budgetLimit) {
      budgetStatus = 'over_budget';
      overBudgetAmount = expenses - budgetLimit;
    } else {
      budgetStatus = 'within_budget';
    }
  }
  const displayStatus = budgetStatus === 'over_budget' ? 'over_budget'
    : budgetStatus === 'within_budget' ? 'balanced' : 'no_budget';
  return { netSavings, savingsRate, budgetStatus, overBudgetAmount, displayStatus };
}

/** Same filtering + dedupe the client app applies when it loads the finances doc (cleanMockData) */
function cleanTransactions(data) {
  const rawTxs = Array.isArray(data && data.transactions) ? data.transactions : [];
  const deletedSet = new Set(Array.isArray(data && data.deletedTransactionIds) ? data.deletedTransactionIds : []);
  const real = rawTxs.filter(t => t && t.id && !String(t.id).startsWith('tx-init-') && !deletedSet.has(t.id));

  const out = [];
  real.forEach(raw => {
    const t = { ...raw };
    const td = new Date(t.date);
    if (isNaN(td.getTime())) { out.push(t); return; }
    const dupIdx = out.findIndex(existing => {
      const ed = new Date(existing.date);
      if (isNaN(ed.getTime()) || monthKeyOf(ed) !== monthKeyOf(td)) return false;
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
      const bothFixed = Boolean(existing.isFixed) && Boolean(t.isFixed);
      return sameCat && (bothFixed || sameSalary);
    });
    if (dupIdx !== -1) {
      const existing = out[dupIdx];
      if (t.isFixed) existing.isFixed = true;
      if (t.category && t.category.includes('משכורת עיקרית') && !(existing.category || '').includes('משכורת עיקרית')) {
        existing.category = t.category;
        existing.note = t.note || t.category;
      }
      if (t.paymentMethod && (!existing.paymentMethod || existing.paymentMethod === 'הוראת קבע/אשראי')) {
        existing.paymentMethod = t.paymentMethod;
      }
    } else {
      out.push(t);
    }
  });
  return out;
}

/** Mirrors buildClientMonthData in src/services/advisorClientsService.ts (keep the key order: it feeds the signature) */
function buildClientMonthData(month, monthTxs, budgetLimit, budgets = []) {
  let income = 0;
  let expenses = 0;
  const catMap = new Map();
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
    type: txKind(tx),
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

/** Rebuilds one active link's summary + month docs from the client's stored finances */
async function syncLink(linkRef, link, financesData, now = new Date()) {
  const transactions = cleanTransactions(financesData);
  const budgets = Array.isArray(financesData && financesData.sharedBudgets) ? financesData.sharedBudgets : [];
  const totalBudgetLimit = budgets.reduce((sum, b) => sum + (Number(b && b.limit) || 0), 0);
  const nowMonth = monthKeyOf(now);
  const curYear = nowMonth.slice(0, 4);
  const fullHistory = link.shareHistory === 'full_history';

  const byMonth = new Map();
  for (const tx of transactions) {
    const key = txMonthKey(tx);
    if (!key) continue;
    if (!fullHistory && key.slice(0, 4) !== curYear) continue;
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key).push(tx);
  }
  const sharedMonths = Array.from(byMonth.keys()).sort().reverse().slice(0, MAX_SHARED_MONTHS);
  const sharedSet = new Set(sharedMonths);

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
    budgets: current.budgets,
    lastSyncAt: now.toISOString()
  };

  const monthsCol = linkRef.collection('months');
  const existing = await monthsCol.get();
  const known = new Map();
  existing.forEach(d => known.set(d.id, String(d.data().sig || '')));

  const writer = db.bulkWriter();
  writer.update(linkRef, summary);
  let written = 0;
  let removed = 0;
  for (const month of sharedMonths) {
    const data = buildClientMonthData(month, byMonth.get(month) || [], totalBudgetLimit, budgets);
    const sig = hashString(JSON.stringify(data));
    if (known.get(month) === sig) continue;
    writer.set(monthsCol.doc(month), { ...data, sig, updatedAt: now.toISOString() });
    written++;
  }
  for (const month of known.keys()) {
    if (!sharedSet.has(month)) {
      writer.delete(monthsCol.doc(month));
      removed++;
    }
  }
  await writer.close();
  return { written, removed, months: sharedMonths.length };
}

exports.syncAdvisorSnapshotOnFinancesWrite = onDocumentWritten(
  {
    document: 'users/{uid}/data/finances',
    region: 'europe-west1',
    memory: '512MiB',
    timeoutSeconds: 120
  },
  async (event) => {
    const uid = event.params.uid;
    const after = event.data && event.data.after;
    if (!after || !after.exists) return;

    const links = await db.collection('advisor_links').where('clientUid', '==', uid).get();
    const active = links.docs.filter(d => {
      const l = d.data();
      return l.active === true && l.advisorUid && d.id === `${l.advisorUid}_${uid}`;
    });
    if (active.length === 0) return;

    const financesData = after.data() || {};
    for (const linkDoc of active) {
      try {
        const res = await syncLink(linkDoc.ref, linkDoc.data(), financesData);
        console.log(`advisor sync ${linkDoc.id}: wrote ${res.written}, removed ${res.removed}, shared ${res.months}`);
      } catch (err) {
        console.error(`advisor sync failed for ${linkDoc.id}:`, err);
      }
    }
  }
);

/**
 * Refresh on advisor action: when the advisor saves a note (advisorNotes / updatedAt change on the
 * link), rebuild the snapshot from the client's stored finances. This backfills data that existed
 * before the finances trigger was deployed and refreshes it any time the advisor acts.
 * The sync itself only writes summary fields + months (never advisorNotes/updatedAt), so it
 * cannot re-trigger itself.
 */
exports.refreshAdvisorSnapshotOnLinkUpdate = onDocumentUpdated(
  {
    document: 'advisor_links/{linkId}',
    region: 'europe-west1',
    memory: '512MiB',
    timeoutSeconds: 120
  },
  async (event) => {
    const before = event.data && event.data.before && event.data.before.data();
    const afterSnap = event.data && event.data.after;
    const after = afterSnap && afterSnap.exists ? afterSnap.data() : null;
    if (!before || !after) return;
    if (after.active !== true || !after.advisorUid || !after.clientUid) return;
    if (event.params.linkId !== `${after.advisorUid}_${after.clientUid}`) return;
    const advisorActed = before.advisorNotes !== after.advisorNotes || before.updatedAt !== after.updatedAt;
    if (!advisorActed) return;

    const fin = await db.doc(`users/${after.clientUid}/data/finances`).get();
    if (!fin.exists) return;
    const res = await syncLink(afterSnap.ref, after, fin.data());
    console.log(`advisor refresh ${event.params.linkId}: wrote ${res.written}, removed ${res.removed}, shared ${res.months}`);
  }
);

// Exported for tests
exports._internal = { monthKeyOf, txMonthKey, cleanTransactions, buildClientMonthData, hashString, syncLink };
