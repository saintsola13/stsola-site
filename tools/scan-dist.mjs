// Strict static safety scan of the built dist/: every .js file.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
const DIST = join(process.cwd(), process.argv[2] || 'dist');
const files = [];
(function walk(d) { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : files.push(p); } })(DIST);
const CHECKS = {
  eval: /\beval\s*\(/g,
  new_Function: /\bnew\s+Function\b/g,
  Function_call: /(^|[^\w$.])Function\s*\(/g,
  sourceMappingURL: /sourceMappingURL/g,
  setTimeout_string: /set(Timeout|Interval)\s*\(\s*['"]/g,
  debugger_stmt: /\bdebugger\b/g,
  importScripts: /\bimportScripts\s*\(/g,
};
const SECRETS = {
  private_key: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
  github_token: /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g,
  cf_token_like: /\b(CLOUDFLARE_API_TOKEN|ADMIN_TOKEN|api[_-]?token|secret[_-]?key)\b/gi,
  aws_key: /\bAKIA[0-9A-Z]{16}\b/g,
  jwt: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
};
let bad = 0;
const maps = files.filter(f => f.endsWith('.map'));
console.log('files in dist:', files.length, '| .map files:', maps.length);
if (maps.length) bad++;
for (const f of files.filter(f => f.endsWith('.js'))) {
  const s = readFileSync(f, 'utf8');
  const row = {};
  for (const [k, re] of Object.entries(CHECKS)) { const n = (s.match(re) || []).length; row[k] = n; if (n) bad++; }
  for (const [k, re] of Object.entries(SECRETS)) { const n = (s.match(re) || []).length; row[k] = n; if (n) bad++; }
  console.log(relative(DIST, f).padEnd(36), JSON.stringify(row));
}
// Whole-output secret sweep (all file types)
for (const f of files) { const s = readFileSync(f).toString('latin1'); for (const [k, re] of Object.entries(SECRETS)) { const m = s.match(re); if (m) { console.log('SECRET?', k, relative(DIST, f), m.slice(0, 3)); } } }
console.log(bad ? `SCAN: FAIL (${bad})` : 'SCAN: PASS');
process.exit(bad ? 1 : 0);
