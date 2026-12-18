// Blocks repo/dev config files from being served as static assets (the Pages build output dir is the repo root,
// so wrangler.toml, .gitignore, .wrangler/** would otherwise be public). Returns the site's 404 page with status 404.
// _routes.json runs this for every path except /assets/*; non-blocked paths pass straight through via context.next().
const BLOCKED = [
  /^\/wrangler\.(toml|json|jsonc)$/i,
  /^\/\.wrangler(\/|$)/i,
  /^\/\.git(ignore|attributes|modules)?(\/|$)/i,
  /^\/\.(dev\.vars|env)(\..*)?$/i,
  /^\/(package(-lock)?\.json|node_modules(\/|$))/i,
  /^\/functions(\/|$)/i,
  /^\/tools(\/|$)/i,
  /^\/reaniv-core\/.*\.md$/i,
  /^\/_(headers|redirects|routes\.json)$/i,
];

// Canonical form used for the /tools and /reaniv-core rules: repeatedly percent-decode (bounded), backslashes to
// slashes, lowercase, collapse slashes, strip trailing ";", "." and whitespace from each segment, resolve "." / "..".
function normalizePath(p) {
  for (let i = 0; i < 5; i++) {
    let d;
    try { d = decodeURIComponent(p); } catch { break; }
    if (d === p) break;
    p = d;
  }
  p = p.replace(/%(?:2f|5c)/gi, "/").replace(/\\/g, "/").toLowerCase().replace(/\/{2,}/g, "/");
  const out = [];
  for (let seg of p.split("/")) {
    seg = seg.replace(/[;.\s]+$/, "");
    if (seg === "" || seg === ".") continue;
    if (seg === "..") { out.pop(); continue; }
    out.push(seg);
  }
  return "/" + out.join("/");
}

function isBlockedDocPath(norm) {
  const segs = norm.split("/").filter(Boolean);
  if (!segs.length) return false;
  if (/^tools($|[^a-z0-9])/.test(segs[0])) return true;
  if (segs[0] === "reaniv-core") {
    if (segs.length === 1) return true; // /reaniv-core and /reaniv-core/
    if (segs[segs.length - 1].endsWith(".md")) return true;
  }
  return false;
}

// Baseline security headers for /api/* responses (Pages Functions responses do not get the static _headers rules).
const API_SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  "Strict-Transport-Security": "max-age=15552000",
  "Cross-Origin-Resource-Policy": "same-origin",
};
function withApiSecurityHeaders(res) {
  // 101 Switching Protocols responses cannot be re-wrapped.
  if (res.status === 101) return res;
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(API_SECURITY_HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
  return out;
}

export async function onRequest(context) {
  let path = new URL(context.request.url).pathname;
  try { path = decodeURIComponent(path); } catch {}
  path = path.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
  if (path.length > 1) path = path.replace(/\/+$/, ""); // "/wrangler.toml/" and "/.wrangler/cache/pages.json/" match too
  if (!BLOCKED.some((re) => re.test(path)) && !isBlockedDocPath(normalizePath(new URL(context.request.url).pathname))) {
    const res = await context.next();
    if (!/^\/api(\/|$)/i.test(normalizePath(new URL(context.request.url).pathname))) return res;
    return withApiSecurityHeaders(res);
  }
  let body = "Not found";
  let type = "text/plain; charset=utf-8";
  try {
    const r = await context.env.ASSETS.fetch(new URL("/404", context.request.url));
    if (r.ok) { body = await r.text(); type = r.headers.get("Content-Type") || "text/html; charset=utf-8"; }
  } catch {}
  return new Response(body, {
    status: 404,
    headers: {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  });
}
