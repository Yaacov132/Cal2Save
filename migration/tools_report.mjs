import { readFileSync, writeFileSync } from 'node:fs';
const j = JSON.parse(readFileSync('reports/vitest-db.json', 'utf8'));
const rows = []; for (const f of j.testResults) for (const a of f.assertionResults) rows.push({ id: (a.title.match(/^[A-Z]+-[A-Z]+-\d+/) || [''])[0], title: a.title, status: a.status === 'passed' ? 'VERIFIED' : a.status === 'failed' ? 'FAILED' : 'NOT RUN', ms: a.duration, file: f.name.split('/').pop(), message: (a.failureMessages || []).join(' ').slice(0, 400) });
const out = { generated: new Date().toISOString(), environment: 'PostgreSQL 16 (local, real engine), vitest 5.1.2; NOT Cloud SQL, NOT staging', total: rows.length, passed: rows.filter(r => r.status === 'VERIFIED').length, failed: rows.filter(r => r.status === 'FAILED').length, tests: rows };
writeFileSync('reports/test_report.json', JSON.stringify(out, null, 2));
const md = ['# Test report – DB layer (local PostgreSQL 16)', '', `Generated: ${out.generated}`, `Environment: ${out.environment}`, `Total ${out.total} | passed ${out.passed} | failed ${out.failed}`, '', '| Test ID | Description | Status |', '|---|---|---|', ...rows.map(r => `| ${r.id} | ${r.title.replace(/^[A-Z]+-[A-Z]+-\d+ /, '').replace(/\|/g, '/')} | ${r.status} |`)].join('\n');
writeFileSync('reports/test_report.md', md + '\n');
console.log(out.total, out.passed, out.failed);
