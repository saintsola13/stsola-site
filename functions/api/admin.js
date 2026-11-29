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

// Atomic limiter: stsola-guard Durable Object (one instance per scope + hashed IP, requests serialized).
// Returns null if the binding is missing/unreachable/non-OK; admin auth then fails closed (503, no KV fallback).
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

function tooMany(until) {
  const secs = Math.max(1, Math.ceil((until - Date.now()) / 1000));
  return new Response(JSON.stringify({ error: "Too many attempts. Try again later." }), {
    status: 429,
    headers: { ...CORS, "Content-Type": "application/json", "Retry-After": String(secs) },
  });
}

const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;   // base58, 32-44 chars
const ETH_RE = /^0x[0-9a-fA-F]{40}$/;             // 0x + 40 hex

// ── Cloudflare Access (email one-time PIN) admin auth ──
// /api/manage is behind the Access app "stsola.com admin (email code)" (stsola.com/admin + stsola.com/api/manage).
// Access adds a signed JWT (Cf-Access-Jwt-Assertion header / CF_Authorization cookie); we verify it here as well:
// RS256 signature against the team's public certs, issuer, this app's AUD, expiry, and the single allowed email.
const ACCESS_TEAM   = "https://stsola.cloudflareaccess.com";
const ACCESS_AUD    = "989a0d55b7c2c72c09f366f06f6c039279cbcd966b3e35e115eaa4d5116c23ff";
const ACCESS_EMAILS = ["saintsola13@gmail.com"];
const ACCESS_SKEW_S = 60;
let accessCerts = { at: 0, keys: null };

async function accessKeys(force) {
  if (!force && accessCerts.keys && Date.now() - accessCerts.at < 10 * 60 * 1000) return accessCerts.keys;
  const r = await fetch(ACCESS_TEAM + "/cdn-cgi/access/certs", { cf: { cacheTtl: 300 } });
  if (!r.ok) throw new Error("certs " + r.status);
  const j = await r.json();
  accessCerts = { at: Date.now(), keys: Array.isArray(j.keys) ? j.keys : [] };
  return accessCerts.keys;
}

function b64urlBytes(s) {
  const b = atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(s).length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
const b64urlJson = (s) => JSON.parse(new TextDecoder().decode(b64urlBytes(s)));

function accessToken(request) {
  const h = request.headers.get("Cf-Access-Jwt-Assertion");
  if (h) return h.trim();
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
  return m ? m[1].trim() : "";
}

// Returns the verified email, or "" (never throws).
async function verifyAccess(request) {
  try {
    const tok = accessToken(request);
    const parts = tok.split(".");
    if (parts.length !== 3 || tok.length > 8192) return "";
    const header = b64urlJson(parts[0]);
    if (header.alg !== "RS256" || !header.kid) return "";
    let jwk = (await accessKeys(false)).find((k) => k.kid === header.kid);
    if (!jwk) jwk = (await accessKeys(true)).find((k) => k.kid === header.kid);
    if (!jwk || jwk.kty !== "RSA") return "";
    const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1]));
    if (!ok) return "";
    const c = b64urlJson(parts[1]);
    const now = Math.floor(Date.now() / 1000);
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    if (c.iss !== ACCESS_TEAM || !aud.includes(ACCESS_AUD)) return "";
    if (typeof c.exp !== "number" || c.exp + ACCESS_SKEW_S < now) return "";
    if (typeof c.nbf === "number" && c.nbf - ACCESS_SKEW_S > now) return "";
    const email = typeof c.email === "string" ? c.email.toLowerCase() : "";
    return ACCESS_EMAILS.includes(email) ? email : "";
  } catch { return ""; }
}

// /api/admin: public profile/tips reads + ADMIN_TOKEN bearer auth (temporary fallback until the Access login is confirmed).
export async function onRequest(context) {
  return handleAdmin(context, "token");
}

// mode "token" (/api/admin) or "access" (/api/manage, Cloudflare Access email code).
export async function handleAdmin(context, mode) {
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
  if (mode !== "access" && !getToken(env)) return jsonResp({ error: "Admin not configured" }, 503);
  const rlKey = await ipKey(request);
  // Primary: atomic DO limiter. Every credential check reserves a slot BEFORE the compare, so concurrent
  // guesses cannot race past it: 5 per IP, then 30s, 60s, 120s ... capped 15 min; resets after 15 min idle.
  const g = await guard(env, "adm", rlKey, { mode: "backoff", limit: RL_FREE, windowS: RL_WINDOW_S, baseS: RL_BASE_S, capS: RL_CAP_S });
  // Fail closed: if the limiter is unavailable (missing binding, error, non-OK, malformed reply) no credential is checked.
  if (!g || typeof g.ok !== "boolean") {
    return new Response(JSON.stringify({ error: "Admin temporarily unavailable" }), {
      status: 503,
      headers: { ...CORS, "Content-Type": "application/json", "Retry-After": "60", "Cache-Control": "no-store" },
    });
  }
  if (!g.ok) return tooMany(Date.now() + (g.retryAfter || 1) * 1000);
  if (mode === "access") {
    if (!(await verifyAccess(request))) return jsonResp({ error: "Forbidden" }, 403);
  } else if (!(await checkAuth(request, env))) return jsonResp({ error: "Unauthorized" }, 401);
  await guardReset(env, "adm", rlKey);

  // GET /api/admin?action=csp  — CSP report-only counts (directive|blocked origin per day), read-only, admin only
  if (request.method === "GET" && action === "csp") {
    try {
      const r = await env.GUARD.get(env.GUARD.idFromName("csp-counts")).fetch("https://guard/", { method: "POST", body: JSON.stringify({ op: "cspSummary" }) });
      return jsonResp(r.ok ? await r.json() : {}, r.ok ? 200 : 502);
    } catch { return jsonResp({ error: "unavailable" }, 502); }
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
