// Static checks for the SQL Connect connector (SEC-SC-001, SEC-SC-003, INT-SC-004). No cloud, no emulator.
// CLI: node tools/dc_lint.mjs [--update-lock]      Library: lintConnector({ gql: {file: text}, sql, lock })
import { parse, Kind, print } from 'graphql';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const UID_LIKE = /^(uid|userId|userUid|user_id|authUid|actor|actorUid)$/i;

/** sc_* signatures from the migration: name -> {min, max} arity (min = args without DEFAULT) */
export function scSignatures(sqlText) {
  const sigs = {}; const re = /CREATE FUNCTION app\.(sc_\w+)\(([\s\S]*?)\)\s*RETURNS/g; let m;
  while ((m = re.exec(sqlText))) {
    const args = m[2].split(',').map(s => s.trim()).filter(Boolean);
    sigs[m[1]] = { min: args.filter(a => !/\bDEFAULT\b/i.test(a)).length, max: args.length };
  }
  return sigs;
}
const argByName = (node, name) => (node.arguments ?? []).find(a => a.name.value === name)?.value;
const isAuthUid = v => v?.kind === Kind.OBJECT && v.fields.length === 1 && v.fields[0].name.value === '_expr' && v.fields[0].value.kind === Kind.STRING && v.fields[0].value.value === 'auth.uid';

/** operations of one document: [{name, kind, vars:[{name,type}], directives, fields}] */
export function operations(text, file = '?') {
  return parse(text).definitions.filter(d => d.kind === Kind.OPERATION_DEFINITION).map(d => ({
    file, name: d.name?.value ?? '(anonymous)', kind: d.operation,
    vars: (d.variableDefinitions ?? []).map(v => ({ name: v.variable.name.value, type: print(v.type) })),
    directives: d.directives ?? [], fields: d.selectionSet.selections,
  }));
}

export function lintConnector({ gql, sql, lock }) {
  const out = []; const bad = (rule, op, msg) => out.push(`${rule} ${op}: ${msg}`);
  const sigs = scSignatures(sql); const all = [];
  for (const [file, text] of Object.entries(gql)) { try { all.push(...operations(text, file)); } catch (e) { out.push(`PARSE ${file}: ${e.message}`); } }
  const seen = new Set();
  for (const op of all) {
    if (seen.has(op.name)) bad('DUP', op.name, 'duplicate operation name'); seen.add(op.name);
    // SEC-SC-001: exactly @auth(level: USER); anything else (PUBLIC, NO_ACCESS, expr:, insecureReason:) is refused
    const auth = op.directives.filter(d => d.name.value === 'auth');
    if (auth.length !== 1) bad('SEC-SC-001', op.name, 'must have exactly one @auth directive');
    else {
      const args = auth[0].arguments ?? [];
      const level = args.find(a => a.name.value === 'level')?.value;
      if (args.length !== 1 || level?.kind !== Kind.ENUM || level.value !== 'USER') bad('SEC-SC-001', op.name, '@auth must be exactly @auth(level: USER) (no other level, no expr, no insecureReason)');
    }
    // SEC-SC-003
    for (const v of op.vars) if (UID_LIKE.test(v.name)) bad('SEC-SC-003', op.name, `variable $${v.name} looks like a caller identity; the uid must only come from auth.uid`);
    if (op.fields.length !== 1) { bad('SEC-SC-003', op.name, `exactly one field per operation (found ${op.fields.length}); a 2nd sc_* call in one transaction is refused by the database`); continue; }
    const f = op.fields[0];
    const nativeOk = op.kind === 'query' ? ['_select', '_selectFirst'] : ['_execute', '_executeReturning', '_executeReturningFirst'];
    if (!nativeOk.includes(f.name.value)) { bad('SEC-SC-003', op.name, `${op.kind} must use native SQL ${nativeOk.join('/')}, found ${f.name.value} (no @table / generated CRUD)`); continue; }
    const sqlArg = argByName(f, 'sql'), params = argByName(f, 'params');
    if (sqlArg?.kind !== Kind.STRING) { bad('SEC-SC-003', op.name, 'sql must be a string literal'); continue; }
    const m = /^\s*SELECT\s+app\.(sc_\w+)\(\s*((?:\$\d+\s*,?\s*)+)\)\s+AS\s+r\s*;?\s*$/i.exec(sqlArg.value);
    if (!m) { bad('SEC-SC-003', op.name, 'sql must be exactly: SELECT app.sc_<name>($1, ..., $n) AS r'); continue; }
    const fn = m[1], refs = m[2].split(',').map(s => s.trim()).filter(Boolean);
    if (!sigs[fn]) bad('SEC-SC-003', op.name, `${fn} does not exist in the *_sql_connect*.sql migrations`);
    refs.forEach((r, i) => { if (r !== `$${i + 1}`) bad('SEC-SC-003', op.name, `placeholders must be $1..$n in order (found ${r} at position ${i + 1})`); });
    const plist = params?.kind === Kind.LIST ? params.values : null;
    if (!plist) { bad('SEC-SC-003', op.name, 'params must be a list'); continue; }
    if (!isAuthUid(plist[0])) bad('SEC-SC-003', op.name, 'first param ($1) must be exactly {_expr: "auth.uid"}');
    if (plist.slice(1).some(isAuthUid)) bad('SEC-SC-003', op.name, 'auth.uid may only be the first param');
    if (plist.length !== refs.length) bad('SEC-SC-003', op.name, `${refs.length} placeholders but ${plist.length} params`);
    if (sigs[fn] && (refs.length < sigs[fn].min || refs.length > sigs[fn].max)) bad('SEC-SC-003', op.name, `${fn} takes ${sigs[fn].min}..${sigs[fn].max} args, operation passes ${refs.length}`);
    for (const p of plist.slice(1)) {
      if (p.kind === Kind.VARIABLE) { if (!op.vars.some(v => v.name === p.name.value)) bad('SEC-SC-003', op.name, `param $${p.name.value} is not a declared variable`); }
      else if (!(p.kind === Kind.OBJECT && p.fields.length === 1 && p.fields[0].name.value === '_expr' && /^auth\.token\.\w+$/.test(p.fields[0].value.value ?? ''))) bad('SEC-SC-003', op.name, 'params after $1 must be operation variables or {_expr: "auth.token.<claim>"}');
    }
  }
  // INT-SC-004: operations in the lock file may never disappear or change variables
  if (lock) for (const [name, spec] of Object.entries(lock.operations)) {
    const op = all.find(o => o.name === name);
    if (!op) { bad('INT-SC-004', name, 'published operation was removed (installed apps still call it)'); continue; }
    if (op.kind !== spec.kind) bad('INT-SC-004', name, `kind changed ${spec.kind} -> ${op.kind}`);
    const cur = Object.fromEntries(op.vars.map(v => [v.name, v.type]));
    for (const [vn, vt] of Object.entries(spec.vars)) if (cur[vn] !== vt) bad('INT-SC-004', name, `variable $${vn} ${cur[vn] === undefined ? 'removed' : `retyped ${vt} -> ${cur[vn]}`}`);
    for (const [vn, vt] of Object.entries(cur)) if (!(vn in spec.vars) && vt.endsWith('!')) bad('INT-SC-004', name, `new REQUIRED variable $${vn} breaks old apps (make it optional, or add a V2 operation)`);
  }
  return out;
}
export function lockOf(gql) {
  const ops = {};
  for (const [file, text] of Object.entries(gql)) for (const o of operations(text, file)) ops[o.name] = { kind: o.kind, vars: Object.fromEntries(o.vars.map(v => [v.name, v.type])) };
  return { note: 'Published operation contract. Additive only. Regenerate with: node tools/dc_lint.mjs --update-lock (reviewed in PR).', operations: Object.fromEntries(Object.entries(ops).sort(([a], [b]) => a.localeCompare(b))) };
}
export function loadProject(root) {
  const dir = path.join(root, 'dataconnect/dataconnect/connector');
  const gql = Object.fromEntries(readdirSync(dir).filter(f => f.endsWith('.gql')).map(f => [f, readFileSync(path.join(dir, f), 'utf8')]));
  const migDir = path.join(root, 'db/migrations');
  const sql = readdirSync(migDir).filter(f => /^\d{4}_sql_connect.*\.sql$/.test(f)).sort().map(f => readFileSync(path.join(migDir, f), 'utf8')).join('\n');   // 0005, 0006, ...
  const lockPath = path.join(root, 'dataconnect/contract.lock.json');
  return { gql, sql, lockPath, lock: existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : null };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const p = loadProject(root);
  if (process.argv.includes('--update-lock')) { writeFileSync(p.lockPath, JSON.stringify(lockOf(p.gql), null, 2) + '\n'); console.log('lock written'); process.exit(0); }
  if (!p.lock) { console.error('contract.lock.json missing: run with --update-lock'); process.exit(1); }
  const v = lintConnector(p);
  if (v.length) { console.error(v.join('\n')); process.exit(1); }
  console.log(`dc_lint OK: ${Object.keys(p.lock.operations).length} operations`);
}
