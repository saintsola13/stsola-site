// Admin CORS is locked to the real site. Same-origin calls (stsola.com, stsola-site.pages.dev) don't need CORS at all.
const ADMIN_ORIGIN = "https://stsola.com";
const CORS = {
  "Access-Control-Allow-Origin": ADMIN_ORIGIN,
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Vary": "Origin",
};

// Per-IP throttle on failed admin auth (IP stored only as a hash). 5 free misses per 15 min,
// then exponential backoff 30s, 60s, 120s ... capped at 15 min. Lockout is per-IP and always expires.
const RL_PREFIX   = "admrl:";
const RL_FREE     = 5;
const RL_WINDOW_S = 15 * 60;
const RL_BASE_S   = 30;
const RL_CAP_S    = 15 * 60;
const memRL = new Map(); // per-isolate cache for the KV fallback limiter

// Atomic limiter: stsola-guard Durable Object (one instance per scope + hashed IP, requests serialized).
// Returns null if the binding is missing/unreachable, so callers fall back to the KV limiter.
async function guard(env, scope, key, opts) {
  if (!env.GUARD) return null;
  try {
    const stub = env.GUARD.get(env.GUARD.idFromName(scope + ":" + key));
    const r = await stub.fetch("https://guard/", { method: "POST", body: JSON.stringify({ op: "acquire", ...opts }) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
async function guardReset(env, scope, key) {
  if (!env.GUARD) return;
  try { await env.GUARD.get(env.GUARD.idFromName(scope + ":" + key)).fetch("https://guard/", { method: "POST", body: JSON.stringify({ op: "reset" }) }); } catch {}
}

const ENTRY_PREFIX = "entry:";
// Admin auth requires the ADMIN_TOKEN secret (Cloudflare Pages env var, secret_text). No fallback: fail closed if unset.

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

const MIN_TOKEN_LEN = 24;
function getToken(env) {
  const t = typeof env.ADMIN_TOKEN === "string" ? env.ADMIN_TOKEN.trim() : "";
  return t.length >= MIN_TOKEN_LEN ? t : "";
}

async function digest(str) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str)));
}

// Constant-time compare: hash both sides to fixed 32 bytes, then XOR-accumulate (no early exit).
async function safeEqual(a, b) {
  const [x, y] = await Promise.all([digest("adm|" + a), digest("adm|" + b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function checkAuth(request, env) {
  const token = getToken(env);
  if (!token) return false; // fail closed: never compare against an empty/missing secret
  const auth = request.headers.get("Authorization") || "";
  return safeEqual(auth, `Bearer ${token}`);
}

async function ipKey(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const h = await digest("admrl|" + ip);
  return RL_PREFIX + [...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function readRL(kv, key) {
  const now = Date.now();
  let st = memRL.get(key);
  const fromKV = await kv.get(key, { type: "json" }).catch(() => null);
  if (fromKV && (!st || (fromKV.n || 0) > (st.n || 0))) st = fromKV;
  if (!st || now - (st.first || 0) > RL_WINDOW_S * 1000 && now >= (st.until || 0)) return { n: 0, first: now, until: 0 };
  return st;
}

async function noteFailure(kv, key, st) {
  const now = Date.now();
  const n = (st.n || 0) + 1;
  let until = 0;
  if (n >= RL_FREE) until = now + Math.min(RL_CAP_S, RL_BASE_S * 2 ** (n - RL_FREE)) * 1000;
  const next = { n, first: st.first || now, until };
  memRL.set(key, next);
  const ttl = Math.max(60, Math.ceil(Math.max(until - now, RL_WINDOW_S * 1000) / 1000) + 60);
  await kv.put(key, JSON.stringify(next), { expirationTtl: ttl }).catch(() => {});
  return next;
}

function tooMany(until) {
  const secs = Math.max(1, Math.ceil((until - Date.now()) / 1000));
  return new Response(JSON.stringify({ error: "Too many attempts. Try again later." }), {
    status: 429,
    headers: { ...CORS, "Content-Type": "application/json", "Retry-After": String(secs) },
  });
}

const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;   // base58, 32-44 chars
const ETH_RE = /^0x[0-9a-fA-F]{40}$/;             // 0x + 40 hex

export async function onRequest(context) {
  const { request, env } = context;
  const kv  = env.GUESTBOOK;
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || "";

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }

  if (!kv) return jsonResp({ error: "Storage unavailable" }, 503);

  // ── PUBLIC: GET admin profile (no auth needed — it's shown on the page) ──
  if (request.method === "GET" && action === "profile") {
    const profile = await kv.get("admin:profile", { type: "json" }).catch(() => null);
    return jsonResp(profile || { name: "", bio: "", pinned: "" });
  }

  // ── PUBLIC: GET tip addresses (no auth — needed to render tip modal) ──
  if (request.method === "GET" && action === "tips") {
    const tips = await kv.get("admin:tips", { type: "json" }).catch(() => null);
    return jsonResp(tips || { sol: "", eth: "" });
  }

  // ── ALL OTHER ROUTES: require auth ──
  // Fail closed when the ADMIN_TOKEN secret is missing (e.g. preview deployments): no compare, no fallback.
  if (!getToken(env)) return jsonResp({ error: "Admin not configured" }, 503);
  const rlKey = await ipKey(request);
  // Primary: atomic DO limiter. Every credential check reserves a slot BEFORE the compare, so concurrent
  // guesses cannot race past it: 5 per IP, then 30s, 60s, 120s ... capped 15 min; resets after 15 min idle.
  const g = await guard(env, "adm", rlKey, { mode: "backoff", limit: RL_FREE, windowS: RL_WINDOW_S, baseS: RL_BASE_S, capS: RL_CAP_S });
  if (g) {
    if (!g.ok) return tooMany(Date.now() + (g.retryAfter || 1) * 1000);
    if (!(await checkAuth(request, env))) return jsonResp({ error: "Unauthorized" }, 401);
    await guardReset(env, "adm", rlKey);
  } else {
    // Fallback (guard unavailable): previous KV limiter.
    const rl = await readRL(kv, rlKey);
    if (rl.until && Date.now() < rl.until) return tooMany(rl.until);
    if (!(await checkAuth(request, env))) {
      const st = await noteFailure(kv, rlKey, rl);
      if (st.until) return tooMany(st.until);
      return jsonResp({ error: "Unauthorized" }, 401);
    }
    if (rl.n) { memRL.delete(rlKey); context.waitUntil?.(kv.delete(rlKey).catch(() => {})); }
  }

  // GET /api/admin  — list all entries (admin view, includes _key for delete)
  if (request.method === "GET" && !action) {
    const list = await kv.list({ prefix: ENTRY_PREFIX, limit: 200 });
    if (!list.keys.length) return jsonResp([]);
    const entries = await Promise.all(
      list.keys.map(async ({ name }) => {
        const e = await kv.get(name, { type: "json" }).catch(() => null);
        return e ? { ...e, _key: name } : null;
      })
    );
    return jsonResp(entries.filter(Boolean).sort((a, b) => b.ts - a.ts));
  }

  // DELETE /api/admin?key=entry:xxx:yyy  — delete one comment
  if (request.method === "DELETE") {
    const key = url.searchParams.get("key");
    if (!key || !key.startsWith(ENTRY_PREFIX)) {
      return jsonResp({ error: "Invalid key" }, 400);
    }
    await kv.delete(key);
    return jsonResp({ ok: true });
  }

  // POST /api/admin?action=profile  — save admin profile
  if (request.method === "POST" && action === "profile") {
    let body;
    try { body = await request.json(); }
    catch { return jsonResp({ error: "Invalid JSON" }, 400); }
    const profile = {
      name:   (body.name   || "").slice(0, 50).trim(),
      bio:    (body.bio    || "").slice(0, 300).trim(),
      pinned: (body.pinned || "").slice(0, 300).trim(),
    };
    await kv.put("admin:profile", JSON.stringify(profile));
    return jsonResp({ ok: true, profile });
  }

  // POST /api/admin?action=tips  — save tip addresses
  if (request.method === "POST" && action === "tips") {
    let body;
    try { body = await request.json(); }
    catch { return jsonResp({ error: "Invalid JSON" }, 400); }
    const sol = typeof body.sol === "string" ? body.sol.trim() : "";
    const eth = typeof body.eth === "string" ? body.eth.trim() : "";
    if (sol && !SOL_RE.test(sol)) return jsonResp({ error: "Invalid SOL address (base58, 32-44 chars)" }, 400);
    if (eth && !ETH_RE.test(eth)) return jsonResp({ error: "Invalid ETH address (0x + 40 hex)" }, 400);
    const tips = { sol, eth };
    await kv.put("admin:tips", JSON.stringify(tips));
    return jsonResp({ ok: true, tips });
  }

  return jsonResp({ error: "Method not allowed" }, 405);
}
