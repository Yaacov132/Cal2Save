'use strict';
// All data is rendered with textContent (never innerHTML): category names are user-typed text.

const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat('he-IL');
const ils = (n) => (n == null ? null : '₪' + nf.format(n));

const PLAN_LABELS = { free: 'חינמי', trial: 'ניסיון', active: 'מנוי פעיל', canceled: 'בוטל', past_due: 'חוב בתשלום', expired: 'פג תוקף', advisor: 'יועץ' };
const SOURCE_LABELS = { manual: 'ידני', android: 'התראות אנדרואיד', wallet: 'Apple Pay / ארנק', sms: 'SMS', bank: 'בנק', card_app: 'אפליקציית אשראי' };

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'style') Object.assign(n.style, v);
    else n.setAttribute(k, v);
  }
  for (const c of children) if (c != null) n.append(c instanceof Node ? c : String(c));
  return n;
}

function fill(id, ...nodes) { const t = $(id); t.replaceChildren(...nodes); }

function tile(label, value, note) {
  const na = value == null;
  return el('div', { class: 'tile' },
    el('div', { class: 'label' }, label),
    el('div', { class: 'value' + (na ? ' na' : '') }, na ? 'מוסתר (פחות מ-k משתמשים)' : value),
    note ? el('div', { class: 'note' }, note) : null);
}

function hbars(rows, { label, value, display }) {
  if (!rows.length) return [el('p', { class: 'empty' }, 'אין מספיק נתונים להצגה.')];
  const max = Math.max(...rows.map(value), 1);
  return rows.map((r) => el('div', { class: 'hbar' },
    el('span', { class: 'name', title: label(r) }, label(r)),
    el('span', { class: 'track' }, el('span', { class: 'fill', style: { width: (value(r) / max) * 100 + '%' } })),
    el('span', { class: 'v' }, display(r))));
}

let state = { data: null, seg: 'ageRange', sort: 'daysSinceLogin', asc: true, q: '', riskOnly: false };

function render() {
  const d = state.data;
  const o = d.overview;
  const m = d.money;
  $('meta').textContent = `נכון ל-${new Date(d.loadedAt).toLocaleString('he-IL')} · סף פרטיות k=${d.k}`;
  const badge = $('sourceBadge');
  badge.textContent = d.source === 'demo' ? 'נתוני דמו סינתטיים' : 'Firestore (קריאה בלבד)';
  badge.className = 'badge' + (d.source === 'demo' ? ' demo' : '');

  fill('tiles',
    tile('משתמשים רשומים', nf.format(o.totalUsers), `${nf.format(o.newUsers30d)} חדשים ב-30 יום`),
    tile('פעילים היום', nf.format(o.active1d)),
    tile('פעילים ב-7 ימים', nf.format(o.active7d), o.totalUsers ? `${Math.round((o.active7d / o.totalUsers) * 100)}% מהרשומים` : ''),
    tile('פעילים ב-30 יום', nf.format(o.active30d)),
    tile('סה"כ תנועות', nf.format(o.totalTransactions), `${nf.format(o.tx30d)} ב-30 יום`),
    tile('ממוצע תנועות למשתמש', nf.format(o.avgTxPerUser), `חציון ${nf.format(o.medianTxPerUser)} · ${nf.format(o.usersWithoutTx)} בלי תנועות`),
    tile('הוצאה חודשית ממוצעת', ils(m.avgMonthlyExpense), m.medianMonthlyExpense != null ? `חציון ${ils(m.medianMonthlyExpense)} · 90 יום` : null),
    tile('הכנסה חודשית ממוצעת', ils(m.avgMonthlyIncome), 'כפי שהוזנה באפליקציה'),
    tile('שיעור חיסכון (חציון)', m.avgSavingsRatePct == null ? null : `${m.avgSavingsRatePct}%`, 'בקרב משתמשים עם הכנסה'),
    tile('אישרו שימוש לתובנות', nf.format(o.consentInsightsUsers)));

  const maxS = Math.max(...d.signupsByWeek.map((w) => w.count), 1);
  fill('signups', ...d.signupsByWeek.map((w) => el('div', { class: 'col', title: `שבוע מ-${w.weekStart}: ${w.count}` },
    el('span', { class: 'cnt' }, w.count),
    el('div', { class: 'bar', style: { height: (w.count / maxS) * 120 + 'px' } }),
    el('span', { class: 'lbl' }, w.weekStart.slice(5).split('-').reverse().join('/')))));

  fill('recency', ...hbars(d.loginRecency, { label: (r) => r.key, value: (r) => r.count, display: (r) => nf.format(r.count) }));

  fill('categories', ...hbars(d.categories.rows, { label: (r) => r.name, value: (r) => r.sharePct, display: (r) => `${r.sharePct}% · ${r.usersPct}% מש'` }));

  const totalTx = d.sources.reduce((a, s) => a + s.count, 0) || 1;
  fill('sources', ...hbars(d.sources, { label: (r) => SOURCE_LABELS[r.key] || r.key, value: (r) => r.count, display: (r) => `${Math.round((r.count / totalTx) * 100)}%` }));
  fill('plans', ...hbars(d.plans, { label: (r) => PLAN_LABELS[r.key] || r.key, value: (r) => r.count, display: (r) => nf.format(r.count) }));

  renderInsights();
  renderSegments();
  renderUsers();
}

function simpleTable(headers, rows) {
  return el('table', {},
    el('thead', {}, el('tr', {}, ...headers.map((h) => el('th', {}, h)))),
    el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, c))))));
}

function renderFilterOptions() {
  const form = $('filters');
  for (const name of ['plan', 'ageRange', 'region']) {
    const select = form.elements[name];
    const current = select.value;
    select.replaceChildren(el('option', { value: '' }, 'הכל'),
      ...state.data.filterOptions[name].map((v) => el('option', { value: v }, name === 'plan' ? PLAN_LABELS[v] || v : v)));
    select.value = current;
  }
}

function renderInsights() {
  const d = state.data;
  renderFilterOptions();
  $('suppressed').hidden = !d.usersHidden;
  $('suppressed').textContent = d.suppressed
    ? `הקבוצה המסוננת קטנה מ-${d.k} משתמשים, ולכן לא מוצגים נתונים.`
    : 'בסינון לפי גיל או אזור מוצגים רק נתונים מצרפיים של משתמשים שאישרו זאת, בלי טבלת המשתמשים.';

  fill('alerts', ...(d.alerts.length ? d.alerts.map((a) => el('p', { class: 'alert ' + a.level }, a.text)) : [el('p', { class: 'empty' }, 'אין חריגות כרגע.')]));
  const share = (r) => `${nf.format(r.count)} · ${r.pct ?? 0}%`;
  fill('funnel', ...hbars(d.funnel, { label: (r) => r.name, value: (r) => r.count, display: share }));
  fill('features', ...hbars(d.features, { label: (r) => r.name, value: (r) => r.count, display: share }));
  const p = (v) => (v == null ? '—' : v + '%');
  fill('retention', d.retention.length
    ? simpleTable(['חודש', 'נרשמו', 'שבוע', 'חודש', '3 חודשים'], d.retention.map((r) => [r.month.split('-').reverse().join('/'), nf.format(r.users), p(r.d7), p(r.d30), p(r.d90)]))
    : el('p', { class: 'empty' }, 'אין נתוני הרשמה.'));
  const s = d.subscriptions;
  fill('subs',
    tile('הכנסה חודשית (MRR)', ils(s.mrrIls), 'ברוטו, לפני מע"מ ועמלות'),
    tile('משלמים', nf.format(s.payingUsers), s.autoRenewOff ? `${s.autoRenewOff} ביטלו חידוש` : null),
    tile('המרה מניסיון', s.conversionPct == null ? 'אין עדיין' : s.conversionPct + '%', `${s.converted} מתוך ${s.trialsFinished}`),
    tile('בסיכון נטישה', nf.format(d.churn.atRisk), `לא נכנסו ${d.churn.days}+ ימים`));
  const ai = d.ai;
  if (!ai.available) {
    fill('ai', el('p', { class: 'empty' }, 'עדיין לא נאספים נתוני שימוש. ראו "נתונים שעדיין לא נאספים" בתחתית.'));
  } else {
    const money = (v) => (v == null ? '—' : '₪' + v);
    fill('ai', el('div', { class: 'tiles' },
      tile('קריאות AI', nf.format(ai.calls), `${nf.format(ai.chat)} שיחות · ${nf.format(ai.document)} סריקות`),
      tile('משתמשים שהשתמשו', nf.format(ai.activeUsers)),
      tile('עלות משוערת', money(ai.costIls), `$${ai.costUsd} · שער ${ai.usdIls}`),
      tile('עלות ממוצעת לקריאה', money(ai.costPerCallIls)),
      tile('עלות למשתמש AI', money(ai.costPerActiveUserIls), 'להשוות למנוי: ₪19.90 לחודש'),
      tile('קריאות שנכשלו', nf.format(ai.failed), ai.unpriced ? `${ai.unpriced} קריאות במודל בלי מחיר ידוע, לא נכללו בעלות` : null)));
  }
  const om = d.otherMerchants;
  $('otherHint').textContent = om
    ? `90 הימים האחרונים: ${nf.format(om.total)} הוצאות בקטגוריה "אחר", מתוכן ${nf.format(om.unnamed)} בלי שם בית עסק. ${nf.format(om.distinct)} שמות שונים, מוצגים עד 30 הנפוצים.`
    : 'לא מוצג בסינון לפי גיל או אזור.';
  fill('otherMerchants', om && om.rows.length
    ? simpleTable(['בית עסק', 'תנועות', '% מתוך "אחר"', 'משתמשים'], om.rows.map((r) => [r.name, nf.format(r.txCount), r.sharePct + '%', nf.format(r.users)]))
    : el('p', { class: 'empty' }, om ? 'אין שמות להצגה.' : ''));
  fill('unavailable', simpleTable(['מה חסר', 'מה צריך כדי להציג'], d.unavailable.map((u) => [u.area, u.missing])));
}

function renderSegments() {
  const s = state.data.segments[state.seg];
  document.querySelectorAll('#segTabs button').forEach((b) => b.classList.toggle('on', b.dataset.seg === state.seg));
  if (!s.rows.length) { fill('segments', el('p', { class: 'empty' }, 'אין קבוצה עם מספיק משתמשים להצגה.')); return; }
  const table = el('table', {},
    el('thead', {}, el('tr', {}, el('th', {}, 'קבוצה'), el('th', { class: 'num' }, 'משתמשים'), el('th', { class: 'num' }, 'ממוצע תנועות'), el('th', { class: 'num' }, 'הוצאה חודשית ממוצעת'))),
    el('tbody', {}, ...s.rows.map((r) => el('tr', {},
      el('td', {}, r.key), el('td', { class: 'num' }, nf.format(r.users)), el('td', { class: 'num' }, nf.format(r.avgTxPerUser)),
      el('td', { class: 'num' }, ils(r.avgMonthlyExpense) ?? 'מוסתר')))));
  fill('segments', table, s.hiddenGroups ? el('p', { class: 'hint' }, `${s.hiddenGroups} קבוצות קטנות מ-k הוסתרו.`) : null);
}

function renderUsers() {
  const q = state.q.trim();
  const risky = state.data.users.filter((u) => !state.riskOnly || (u.daysSinceLogin != null && u.daysSinceLogin >= state.data.churn.days));
  let rows = risky.filter((u) => !q || (u.email || '').toLowerCase().includes(q.toLowerCase()) || u.pid.includes(q) || u.topCategories.some((c) => c.includes(q)) || (PLAN_LABELS[u.plan] || u.plan).includes(q));
  const key = state.sort;
  rows = [...rows].sort((a, b) => {
    const av = a[key]; const bv = b[key];
    if (av == null) return 1; if (bv == null) return -1;
    const c = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv), 'he');
    return state.asc ? c : -c;
  });
  document.querySelectorAll('th[data-sort]').forEach((th) => {
    th.classList.toggle('sorted', th.dataset.sort === key);
    th.classList.toggle('asc', th.dataset.sort === key && state.asc);
  });
  const fmtDate = (d) => (d ? d.split('-').reverse().join('/') : '—');
  const since = (n) => (n == null ? '—' : n === 0 ? 'היום' : n === 1 ? 'אתמול' : `לפני ${n} ימים`);
  fill('users', ...rows.map((u) => el('tr', {},
    el('td', { class: 'pid', dir: 'ltr', title: 'מזהה ' + u.pid }, u.email || u.pid),
    el('td', {}, PLAN_LABELS[u.plan] || u.plan),
    el('td', {}, fmtDate(u.createdAt)),
    el('td', { title: fmtDate(u.lastLoginAt) }, since(u.daysSinceLogin)),
    el('td', { class: 'num' }, nf.format(u.txTotal)),
    el('td', { class: 'num' }, nf.format(u.tx30d)),
    el('td', { class: 'num' }, u.aiCalls == null ? '—' : nf.format(u.aiCalls)),
    el('td', { class: 'num' }, u.aiCostIls == null ? '—' : '₪' + u.aiCostIls),
    el('td', {}, ...(u.topCategories.length ? u.topCategories.map((c) => el('span', { class: 'chip' }, c)) : ['—'])))));
  $('usersCount').textContent = `${nf.format(rows.length)} מתוך ${nf.format(state.data.users.length)} משתמשים`;
}

function query(refresh) {
  const params = new URLSearchParams([...new FormData($('filters'))].filter(([, v]) => v));
  const qs = params.toString();
  $('export').href = '/api/export.csv' + (qs ? '?' + qs : '');
  if (refresh) params.set('refresh', '1');
  return params.toString() ? '?' + params : '';
}

// Local mode uses the server's session cookie. Anywhere else is the hosted version: Google sign-in.
const LOCAL = ['127.0.0.1', 'localhost'].includes(location.hostname);
let auth = null;
const authHeaders = () => (auth ? auth.authHeaders() : {});

async function load(refresh) {
  $('error').hidden = true;
  $('refresh').disabled = true;
  try {
    const res = await fetch('/api/dashboard' + query(refresh), { credentials: 'same-origin', headers: await authHeaders() });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `שגיאה ${res.status}`);
    state.data = body;
    render();
  } catch (e) {
    $('error').textContent = e.message;
    $('error').hidden = false;
  } finally {
    $('refresh').disabled = false;
  }
}

$('refresh').addEventListener('click', () => load(true));
$('search').addEventListener('input', (e) => { state.q = e.target.value; if (state.data) renderUsers(); });
document.querySelectorAll('#segTabs button').forEach((b) => b.addEventListener('click', () => { state.seg = b.dataset.seg; renderSegments(); }));
document.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => {
  if (state.sort === th.dataset.sort) state.asc = !state.asc; else { state.sort = th.dataset.sort; state.asc = true; }
  renderUsers();
}));
$('filters').addEventListener('change', () => load(false));
$('filters').addEventListener('reset', () => setTimeout(() => load(false)));
$('filters').addEventListener('submit', (e) => e.preventDefault());
$('riskOnly').addEventListener('change', (e) => { state.riskOnly = e.target.checked; if (state.data) renderUsers(); });

// The hosted export needs the sign-in token, so a plain link is not enough there.
$('export').addEventListener('click', async (e) => {
  if (LOCAL) return;
  e.preventDefault();
  const res = await fetch($('export').getAttribute('href'), { headers: await authHeaders() });
  if (!res.ok) { $('error').textContent = 'הייצוא נכשל (' + res.status + ')'; $('error').hidden = false; return; }
  const url = URL.createObjectURL(await res.blob());
  el('a', { href: url, download: 'cal2save-report.csv' }).click();
  URL.revokeObjectURL(url);
});

if (LOCAL) load(false);
else import('/auth.js').then((m) => { auth = m; m.startAuth(() => load(false)); });
