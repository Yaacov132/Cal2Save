// Minimal psql stand-in (only the flags tests/helpers.ts uses) for machines without a psql binary, e.g. Windows dev boxes.
// Usage identical to: psql -h H -p P -U U -v ON_ERROR_STOP=1 -q -d DB (-f FILE | -c SQL)...
const { Client } = require('pg');
const fs = require('fs');
const a = process.argv.slice(2);
const o = { h: '127.0.0.1', p: '5432', U: 'postgres', d: 'postgres', steps: [] };
for (let i = 0; i < a.length; i++) {
  const k = a[i];
  if (k === '-h') o.h = a[++i]; else if (k === '-p') o.p = a[++i]; else if (k === '-U') o.U = a[++i]; else if (k === '-d') o.d = a[++i];
  else if (k === '-v') i++; else if (k === '-q') continue;
  else if (k === '-c') o.steps.push(a[++i]);
  else if (k === '-f') { let f = a[++i]; if (/^\/[A-Za-z]:/.test(f)) f = f.slice(1); o.steps.push(fs.readFileSync(decodeURIComponent(f), 'utf8')); }
  else { console.error('psql_shim: unsupported arg ' + k); process.exit(2); }
}
(async () => {
  const c = new Client({ host: o.h, port: Number(o.p), user: o.U, database: o.d, password: o.U === 'postgres' ? process.env.PGADMINPW_TEST : undefined, ssl: process.env.PGSSL_TEST ? { rejectUnauthorized: false } : undefined });
  await c.connect();
  try { for (const s of o.steps) await c.query(s); } catch (e) { console.error('ERROR: ' + e.message); process.exitCode = 3; } finally { await c.end(); }
})();
