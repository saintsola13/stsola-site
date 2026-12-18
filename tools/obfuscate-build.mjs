// stsola.com build-time frontend JS obfuscation (BUI: local prototype).
// Clean, readable source stays in tools/frontend-src/assets/** (preview branch serves pre-built obfuscated assets/*.js
// because the Pages project has no build command). Middleware returns 404 for /tools/*. This script copies the static site into dist/
// and obfuscates ONLY the copied frontend JS in dist/. functions/ stays at the repo root (Cloudflare Pages
// compiles Pages Functions from the root, independent of the output dir).
// Usage: node tools/obfuscate-build.mjs   ->   dist/
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { resolve, join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'dist');
const SRC = join(ROOT, 'tools', 'frontend-src'); // clean readable source (preview branch keeps obfuscated output in assets/)
// Toolchain may live outside the repo (local prototype) — OBF_TOOLCHAIN points at a dir with node_modules.
const req = createRequire(join(process.env.OBF_TOOLCHAIN || ROOT, 'package.json'));
const JavaScriptObfuscator = req('javascript-obfuscator');
const esbuild = req('esbuild');

// Never published to the static output: server functions (bundled from repo root), dev tooling, VCS/config, docs.
const EXCLUDE_TOP = new Set(['.git', 'node_modules', 'dist', '.wrangler', 'functions', 'tools', 'reaniv-core', 'package.json', 'package-lock.json',
  'wrangler.toml', 'wrangler.json', 'wrangler.jsonc', '.gitignore', 'package.json', 'package-lock.json']);

// Frontend JS to obfuscate (paths relative to dist/).
const TARGETS = [
  'assets/reaniv-core/reaniv-core.js',
  'assets/reaniv-core/reaniv-sound.js',
  'assets/rebirth.js',
  'assets/legacy.js',
  'assets/bind.js',
  'assets/services.js',
  'assets/gtag-init.js',
  'assets/thumbs-data.js',
];
// thumbs-data.js is ~99% WebP data: URIs (already base64); a string array would duplicate ~170 KB for no gain.
const DATA_ONLY = new Set(['assets/thumbs-data.js']);

const BASE = {
  compact: true,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,          // cross-file globals (REANIV_CORE, REANIV_SOUND, RV_THUMBS, gtag, stsola*) untouched
  renameProperties: false,
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayThreshold: 0.75,
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 1,
  stringArrayWrappersChainedCalls: true,
  stringArrayWrappersParametersMaxCount: 2,
  stringArrayWrappersType: 'variable',
  splitStrings: false,
  unicodeEscapeSequence: false,
  sourceMap: false,
  // CSP / performance safety: all off
  selfDefending: false,
  debugProtection: false,
  debugProtectionInterval: 0,
  controlFlowFlattening: false,  // keep REANIV_CORE render loop fast on mobile
  deadCodeInjection: false,
  numbersToExpressions: false,
  simplify: true,
  transformObjectKeys: false,
  disableConsoleOutput: false,
  target: 'browser',
  reservedNames: ['^REANIV_CORE$', '^REANIV_SOUND$', '^RV_THUMBS$', '^gtag$', '^dataLayer$', '^stsola.*$', '^__reaniv.*$', '^__rbSoftNav.*$'],
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const name of readdirSync(ROOT)) {
  if (EXCLUDE_TOP.has(name) || name.startsWith('.env') || name.startsWith('.dev.vars')) continue;
  cpSync(join(ROOT, name), join(OUT, name), { recursive: true });
}

const report = [];
for (const rel of TARGETS) {
  const src = existsSync(join(SRC, rel)) ? join(SRC, rel) : join(ROOT, rel), dst = join(OUT, rel);
  if (!existsSync(src)) throw new Error('missing ' + rel);
  const code = readFileSync(src, 'utf8');
  const opts = { ...BASE };
  if (DATA_ONLY.has(rel)) { opts.stringArray = false; }
  // Syntax check before transform.
  esbuild.transformSync(code, { loader: 'js' });
  const out = JavaScriptObfuscator.obfuscate(code, opts).getObfuscatedCode();
  esbuild.transformSync(out, { loader: 'js' }); // syntax check output
  writeFileSync(dst, out + '\n');
  report.push({ file: rel, before: Buffer.byteLength(code), after: Buffer.byteLength(out) + 1, stringArray: opts.stringArray });
}
console.table(report);
