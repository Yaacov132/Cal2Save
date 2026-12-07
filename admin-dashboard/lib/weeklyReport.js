'use strict';
/**
 * Weekly e-mail to the owner only. Aggregates and alerts; no user e-mails, merchants or per-user rows.
 * The mail transport is injected so tests never send anything.
 */
const { buildDashboard } = require('./insights');
const { toCsv } = require('./exportCsv');

const DASHBOARD_URL = 'https://c2s-admin-cedde6.web.app';

function summaryText(d) {
  const o = d.overview;
  const s = d.subscriptions;
  const orDash = (v) => (v == null ? '—' : v);
  const lines = [
    `Cal2Save · דוח שבועי · ${d.generatedFor}`,
    '',
    `משתמשים: ${o.totalUsers} (חדשים ב-30 יום: ${o.newUsers30d})`,
    `פעילים ב-7 ימים: ${o.active7d} · ב-30 יום: ${o.active30d}`,
    `תנועות ב-30 יום: ${o.tx30d}`,
    `בסיכון נטישה (${d.churn.days}+ ימים): ${d.churn.atRisk}`,
    `מנויים משלמים: ${s.payingUsers} · הכנסה חודשית: ₪${s.mrrIls} · המרה מניסיון: ${s.conversionPct == null ? '—' : s.conversionPct + '%'}`,
  ];
  if (d.ai && d.ai.available) lines.push(`AI ב-30 יום: ${d.ai.calls} קריאות · עלות משוערת ₪${d.ai.costIls} · לקריאה ₪${orDash(d.ai.costPerCallIls)}`);
  lines.push('', 'התראות:', ...(d.alerts.length ? d.alerts.map((a) => `• ${a.text}`) : ['אין חריגות.']));
  lines.push('', `לדשבורד: ${DASHBOARD_URL}`);
  return lines.join('\n');
}

function buildMessage(users, { to, today, k = 3, usdIls = 3.7, aiAvailable = true }) {
  const data = buildDashboard(users, { today, k, usdIls, aiAvailable });
  return {
    from: to,
    to,
    subject: `Cal2Save · דוח שבועי ${data.generatedFor}`,
    text: summaryText(data),
    attachments: [{ filename: `cal2save-report-${data.generatedFor}.csv`, content: toCsv(data), contentType: 'text/csv; charset=utf-8' }],
  };
}

/** Sends nothing unless a single, well-formed owner address and a password are configured. */
async function sendWeeklyReport({ adminEmail, password, loadUsers, createTransport, k, usdIls }) {
  const to = String(adminEmail || '').trim();
  if (!/^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(to)) throw new Error('ADMIN_EMAIL is not a single valid address');
  // Google shows app passwords with spaces; they are not part of the password.
  const pass = String(password || '').replace(/\s+/g, '');
  if (!pass) throw new Error('ADMIN_SMTP_PASSWORD is not set');
  const message = buildMessage(await loadUsers(), { to, k, usdIls });
  await createTransport({ service: 'gmail', auth: { user: to, pass } }).sendMail(message);
}

module.exports = { sendWeeklyReport, buildMessage, summaryText };
