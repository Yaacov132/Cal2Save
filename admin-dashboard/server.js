'use strict';
/**
 * Cal2Save admin dashboard: local-only server.
 *
 * Access model (only the owner, on his own computer):
 *  1. Listens on 127.0.0.1 only, never on a network interface.
 *  2. Rejects any Host header other than 127.0.0.1/localhost (blocks DNS-rebinding from web pages).
 *  3. A fresh random access key is printed to the console at every start. Opening the printed
 *     link swaps it for an HttpOnly, SameSite=Strict session cookie. No key = 401.
 *  4. The browser only ever receives aggregates and pseudonymous per-user rows (lib/metrics.js).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { buildDashboard, parseFilters } = require('./lib/insights');
const { toCsv } = require('./lib/exportCsv');

const PORT = Number(process.env.PORT || 4317);
const HOST = '127.0.0.1';
const SOURCE = (process.env.DATA_SOURCE || 'demo').toLowerCase();
const K = Math.max(2, Number(process.env.K_ANONYMITY || 3));
const CACHE_MS = 5 * 60 * 1000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const LOCAL_DIR = path.join(__dirname, '.local');

function getSalt() {
  fs.mkdirSync(LOCAL_DIR, { recursive: true });
  const file = path.join(LOCAL_DIR, 'pseudonym-salt');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

const accessKey = crypto.randomBytes(24).toString('base64url');
const sessions = new Set();
const USD_ILS = Number(process.env.USD_ILS) || 3.7;
let cache = { at: 0, data: null, aiAvailable: false };

async function loadUsers(force) {
  if (!force && cache.data && Date.now() - cache.at < CACHE_MS) return cache;
  let users;
  const aiAvailable = true;
  if (SOURCE === 'firestore') {
    users = await require('./lib/firestoreSource').loadUsers({ salt: getSalt() });
  } else {
    users = require('./lib/demoSource').loadDemoUsers();
  }
  cache = { at: Date.now(), data: users, aiAvailable };
  return cache;
}

async function dashboard(params) {
  const { data: users, at, aiAvailable } = await loadUsers(params.get('refresh') === '1');
  const data = buildDashboard(users, { k: K, filters: parseFilters(params), aiAvailable, usdIls: USD_ILS });
  data.source = SOURCE === 'firestore' ? 'firestore' : 'demo';
  data.loadedAt = new Date(at).toISOString();
  return data;
}

function securityHeaders(res) {
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
}

function parseCookies(header) {
  const out = {};
  (header || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = p.slice(i + 1).trim();
  });
  return out;
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

const server = http.createServer(async (req, res) => {
  securityHeaders(res);
  const allowedHosts = new Set([`${HOST}:${PORT}`, `localhost:${PORT}`]);
  if (!allowedHosts.has(req.headers.host || '')) { res.writeHead(421); return res.end('Misdirected request'); }
  if (req.method !== 'GET') { res.writeHead(405); return res.end(); }

  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === '/login') {
    if (!safeEqual(url.searchParams.get('key') || '', accessKey)) { res.writeHead(401); return res.end('Invalid key'); }
    const sid = crypto.randomBytes(32).toString('base64url');
    sessions.add(sid);
    res.setHeader('Set-Cookie', `c2s_admin=${sid}; HttpOnly; SameSite=Strict; Path=/`);
    res.writeHead(302, { Location: '/' });
    return res.end();
  }

  const sid = parseCookies(req.headers.cookie).c2s_admin;
  if (!sid || !sessions.has(sid)) {
    res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<p dir="rtl">אין גישה. פתח את הקישור שהודפס בחלון הטרמינל שבו הפעלת את הדשבורד.</p>');
  }

  if (url.pathname === '/api/dashboard' || url.pathname === '/api/export.csv') {
    try {
      const data = await dashboard(url.searchParams);
      if (url.pathname === '/api/export.csv') {
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="cal2save-report-${data.generatedFor}.csv"` });
        return res.end(toCsv(data));
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(data));
    } catch (e) {
      console.error('[admin-dashboard] load failed:', e.code || '', e.message);
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ error: 'טעינת הנתונים נכשלה. פרטים בחלון הטרמינל.' }));
    }
  }

  const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`\nCal2Save admin dashboard (source: ${SOURCE}, k=${K})`);
  console.log('Open this link (valid until the server stops):');
  console.log(`  http://${HOST}:${PORT}/login?key=${accessKey}\n`);
});
