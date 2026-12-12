// Behavior check beyond the return value: run every recorded case through db.js and
// through the Rust port, and compare the whole database after each case.
// usage: node effect-check.mjs <crate> <fn> <tempFilePrefix>
import Database from 'better-sqlite3';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const [crate, fn, prefix] = process.argv.slice(2);
if (!crate || !fn || !prefix) {
  console.error('usage: node effect-check.mjs <crate> <fn> <tempFilePrefix>');
  process.exit(2);
}

const root = 'D:/Dev/depot-pos';
const fixture = path.join(root, 'rust', 'fixtures', 'db.sqlite');
const cases = fs
  .readFileSync(path.join(root, 'rust', crate, 'cases.jsonl'), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line));

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'depot-effect-'));
const nodeDir = path.join(work, 'node');
fs.mkdirSync(nodeDir);
fs.copyFileSync(fixture, path.join(nodeDir, 'database.sqlite'));

const rustSource = path.join(work, 'rust-source.sqlite');
fs.copyFileSync(fixture, rustSource);
process.env.DEPOT_DB_PATH = rustSource;
const rustDb = path.join(os.tmpdir(), `${prefix}-${process.pid}.sqlite`);

const dbJs = await import(pathToFileURL(path.join(root, 'electron', 'db', 'db.js')).href);
dbJs.initDb(nodeDir);
const rust = require(path.join(root, 'rust', crate, 'index.cjs'));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const norm = (value) => {
  if (typeof value === 'number' && value > 1_700_000_000 && value < 1_800_000_000) return 'T';
  if (typeof value === 'string' && UUID.test(value)) return 'UUID';
  return value;
};
const stable = (value) => {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, stable(norm(value[k]))]));
  }
  return value;
};

function dump(file) {
  const db = new Database(file, { readonly: true });
  const rows = {};
  for (const table of ['products', 'sales', 'sale_items', 'stock_history']) {
    rows[table] = stable(db.prepare(`select * from ${table}`).all()).sort((a, b) =>
      JSON.stringify(a) < JSON.stringify(b) ? -1 : 1,
    );
  }
  db.close();
  return JSON.stringify(rows);
}

const call = (target, args) => {
  try {
    target(...args);
    return null;
  } catch (error) {
    return error.message;
  }
};

let failed = 0;
for (const [index, testCase] of cases.entries()) {
  const args = JSON.parse(JSON.stringify(testCase.args));
  const nodeError = call(dbJs[fn], args);
  const rustError = call(rust[fn], JSON.parse(JSON.stringify(args)));
  const a = dump(path.join(nodeDir, 'database.sqlite'));
  const b = dump(rustDb);
  if (a === b && nodeError === rustError) continue;
  failed++;
  console.log(`case ${index + 1} ${fn}: MISMATCH`);
  console.log('  node error:', nodeError, '| rust error:', rustError);
  if (a !== b) {
    const pa = JSON.parse(a);
    const pb = JSON.parse(b);
    for (const table of Object.keys(pa)) {
      if (JSON.stringify(pa[table]) === JSON.stringify(pb[table])) continue;
      console.log(`  ${table}: node ${pa[table].length} rows, rust ${pb[table].length} rows`);
      for (let i = 0; i < Math.max(pa[table].length, pb[table].length); i++) {
        const ra = JSON.stringify(pa[table][i]);
        const rb = JSON.stringify(pb[table][i]);
        if (ra !== rb) {
          console.log('   node:', ra?.slice(0, 400));
          console.log('   rust:', rb?.slice(0, 400));
          break;
        }
      }
    }
  }
}
console.log(`${cases.length - failed}/${cases.length} cases match on database state`);
process.exitCode = failed ? 1 : 0;
