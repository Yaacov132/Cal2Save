'use strict';
/**
 * Request handling for the hosted version. Everything is denied unless the caller presents a
 * Firebase ID token that is (a) valid and not revoked, (b) from Google sign-in, (c) for the
 * verified e-mail address in ADMIN_EMAIL. No ADMIN_EMAIL configured = nobody gets in.
 * Dependencies are injected so this can be tested without Firebase.
 */
const { buildDashboard, parseFilters } = require('./insights');
const { toCsv } = require('./exportCsv');

const CACHE_MS = 5 * 60 * 1000;

/** `adminEmail` may be one address or a comma-separated allowlist. Exact match only. */
function isOwner(token, adminEmail) {
  const allowed = String(adminEmail || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return Boolean(
    allowed.length
    && token
    && token.email_verified === true
    && typeof token.email === 'string'
    && allowed.includes(token.email.toLowerCase())
    && token.firebase && token.firebase.sign_in_provider === 'google.com'
  );
}

function createHandler({ verifyIdToken, loadData, adminEmail, k = 3, usdIls = 3.7, log = console }) {
  let cache = null;

  return async function handle(req, res) {
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    if (req.method !== 'GET') return res.status(405).end();

    const header = req.get('Authorization') || '';
    let token = null;
    if (header.startsWith('Bearer ')) {
      try { token = await verifyIdToken(header.slice(7)); } catch { token = null; }
    }
    if (!token) return res.status(401).json({ error: 'צריך להתחבר.' });
    if (!isOwner(token, adminEmail())) return res.status(403).json({ error: 'לחשבון הזה אין גישה.' });

    const url = new URL(req.originalUrl || req.url, 'https://local.invalid');
    const csv = url.pathname.endsWith('/export.csv');
    if (!csv && !url.pathname.endsWith('/dashboard')) return res.status(404).end();

    try {
      if (!cache || url.searchParams.get('refresh') === '1' || Date.now() - cache.at > CACHE_MS) {
        cache = { at: Date.now(), ...(await loadData()) };
      }
      const data = buildDashboard(cache.users, { k, usdIls, aiAvailable: cache.aiAvailable, filters: parseFilters(url.searchParams) });
      data.source = 'firestore';
      data.loadedAt = new Date(cache.at).toISOString();
      if (!csv) return res.status(200).json(data);
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', `attachment; filename="cal2save-report-${data.generatedFor}.csv"`);
      return res.status(200).send(toCsv(data));
    } catch (e) {
      log.error('admin load failed', e.code || '', e.message);
      return res.status(500).json({ error: 'טעינת הנתונים נכשלה.' });
    }
  };
}

module.exports = { createHandler, isOwner };
