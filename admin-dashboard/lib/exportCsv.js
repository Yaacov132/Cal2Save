'use strict';
/** Aggregate-only CSV (admin-dashboard skill: no per-user export). UTF-8 BOM so Excel reads Hebrew. */

function cell(v) {
  if (v == null) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; // block spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(d) {
  const rows = [['Cal2Save · דוח מצרפי', d.generatedFor]];
  const filters = Object.entries(d.filters || {});
  if (filters.length) rows.push(['סינון', filters.map(([k, v]) => `${k}=${v}`).join('; ')]);
  const section = (title, header, body) => { rows.push([], [title], header, ...body); };

  const o = d.overview;
  section('סקירה', ['מדד', 'ערך'], [
    ['משתמשים', o.totalUsers], ['חדשים ב-30 יום', o.newUsers30d], ['פעילים היום', o.active1d], ['פעילים ב-7 ימים', o.active7d],
    ['פעילים ב-30 יום', o.active30d], ['תנועות', o.totalTransactions], ['תנועות ב-30 יום', o.tx30d], ['ממוצע תנועות למשתמש', o.avgTxPerUser],
    ['הוצאה חודשית ממוצעת ₪', d.money.avgMonthlyExpense], ['הכנסה חודשית ממוצעת ₪', d.money.avgMonthlyIncome],
    [`בסיכון נטישה (${d.churn.days}+ ימים)`, d.churn.atRisk],
  ]);
  const s = d.subscriptions;
  section('מנויים', ['מדד', 'ערך'], [['משלמים', s.payingUsers], ['הכנסה חודשית ₪', s.mrrIls], ['ניסיונות שהסתיימו', s.trialsFinished], ['הומרו לתשלום', s.converted], ['אחוז המרה', s.conversionPct]]);
  if (d.ai && d.ai.available) {
    section('יועץ AI (30 יום, הערכה)', ['מדד', 'ערך'], [
      ['קריאות', d.ai.calls], ['שיחות', d.ai.chat], ['סריקות מסמכים', d.ai.document], ['כשלונות', d.ai.failed],
      ['משתמשים פעילים', d.ai.activeUsers], ['עלות ₪', d.ai.costIls], ['עלות לקריאה ₪', d.ai.costPerCallIls], ['קריאות ללא מחיר', d.ai.unpriced],
    ]);
  }
  section('משפך', ['שלב', 'משתמשים', '%'], d.funnel.map((f) => [f.name, f.count, f.pct]));
  section('שימור', ['חודש הרשמה', 'משתמשים', 'אחרי שבוע %', 'אחרי חודש %', 'אחרי 3 חודשים %'], d.retention.map((r) => [r.month, r.users, r.d7, r.d30, r.d90]));
  section("שימוש בפיצ'רים", ["פיצ'ר", 'משתמשים', '%'], d.features.map((f) => [f.name, f.count, f.pct]));
  section('קטגוריות (90 יום)', ['קטגוריה', '% מההוצאות', '% מהמשתמשים', 'תנועות'], d.categories.rows.map((c) => [c.name, c.sharePct, c.usersPct, c.txCount]));
  section('התראות', ['תיאור'], d.alerts.map((a) => [a.text]));
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

module.exports = { toCsv, cell };
