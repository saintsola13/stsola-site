// Offline middleware test: AUDIT r2 bypass list + earlier harness cases + engine assets + pages.
// Usage: node tools/test-middleware.mjs [path/to/_middleware.js]   (default: ../functions/_middleware.js)
import { pathToFileURL } from "node:url";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const target = resolve(process.argv[2] || resolve(here, "../functions/_middleware.js"));
const { onRequest } = await import(pathToFileURL(target).href);
const env = { ASSETS: { fetch: async () => new Response("<title>404</title>", { status: 200, headers: { "Content-Type": "text/html" } }) } };

// [path, expectBlocked]
const cases = [
  // AUDIT r2 bypass list
  ["/tools;/build.py", true], ["/tools./build.py", true], ["/tools%20/build.py", true],
  ["/%2574ools/build.py", true], ["/tools%252Fbuild.py", true], ["/reaniv-core/", true],
  // earlier cases (AUDIT harness)
  ["/tools/build.py", true], ["/tools/inventory.json", true], ["/tools", true], ["/tools/", true],
  ["/Tools/build.py", true], ["/TOOLS/inventory.json", true], ["//tools/build.py", true], ["/tools//build.py", true],
  ["/%74ools/build.py", true], ["/t%6Fols/build.py", true], ["/tools%2Fbuild.py", true], ["/tools%2fbuild.py", true],
  ["/tools%5Cbuild.py", true], ["/%2Ftools/build.py", true], ["/tools/%2e%2e/tools/build.py", true],
  ["/./tools/build.py", true], ["/x/../tools/build.py", true],
  ["/reaniv-core/SECURITY.md", true], ["/reaniv-core/README.md", true], ["/REANIV-CORE/security.MD", true],
  ["/reaniv-core/security.md/", true], ["//reaniv-core/SECURITY.md", true], ["/reaniv-core%2FSECURITY.md", true],
  ["/%72eaniv-core/SECURITY.md", true], ["/reaniv-core/SECURITY.md?x=1", true], ["/reaniv-core/sub/x.md", true],
  ["/wrangler.toml", true],
  // extra variants of the new rules
  ["/reaniv-core", true], ["/REANIV-CORE/", true], ["/reaniv-core;", true], ["/reaniv-core.", true],
  ["/reaniv-core/SECURITY.md;", true], ["/reaniv-core/SECURITY.md.", true], ["/reaniv-core/SECURITY%2Emd", true],
  ["/reaniv-core/%2e%2e/reaniv-core/readme.md", true], ["/%25252Ftools/build.py", true], ["/tools%3B/build.py", true],
  ["/tools%2E/build.py", true], ["/TOOLS%2520/inventory.json", true], ["/./tools;/x", true],
  // must still serve
  ["/", false], ["/lab", false], ["/null-society", false], ["/connections", false], ["/support", false],
  ["/services", false], ["/404", false], ["/index.html", false],
  ["/assets/reaniv-core/reaniv-core.js", false], ["/assets/reaniv-core/reaniv-sound.js", false],
  ["/assets/reaniv-core/reaniv-core.js?v=rb2", false], ["/assets/rebirth.js", false], ["/assets/rebirth.css", false],
  ["/assets/thumbs-data.js", false], ["/assets/null-society.mp4", false],
  ["/toolshed", false], ["/reaniv-core/x.txt", false], ["/api/guestbook", false], ["/admin", false],
];

let fail = 0;
console.log("target:", target);
for (const [p, want] of cases) {
  let passed = false;
  const res = await onRequest({ request: new Request("https://rebirth.stsola-site.pages.dev" + p), env, next: async () => { passed = true; return new Response("NEXT", { status: 200 }); } });
  const blocked = !passed && res.status === 404;
  const ok = blocked === want;
  if (!ok) fail++;
  console.log((ok ? "PASS" : "FAIL").padEnd(5), p.padEnd(44), "->", res.status, blocked ? "BLOCKED" : "PASSED", "| expected", want ? "BLOCKED" : "PASSED");
}
console.log(`RESULT: ${cases.length - fail}/${cases.length} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
