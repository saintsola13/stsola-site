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

export async function onRequest(context) {
  let path = new URL(context.request.url).pathname;
  try { path = decodeURIComponent(path); } catch {}
  path = path.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
  if (path.length > 1) path = path.replace(/\/+$/, ""); // "/wrangler.toml/" and "/.wrangler/cache/pages.json/" match too
  if (!BLOCKED.some((re) => re.test(path))) return context.next();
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
