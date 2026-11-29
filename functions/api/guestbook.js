const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const ALLOWED_FONTS   = ["VT323", "Cinzel", "UnifrakturMaguntia", "Orbitron", "Press Start 2P"];
const ALLOWED_COLORS  = ["#ffd700", "#ff3a00", "#ffffff", "#00e5ff", "#2bff9e", "#c084fc"];
const MAX_NAME        = 40;
const MAX_MESSAGE     = 400;
const ENTRY_PREFIX    = "entry:";
const LIST_LIMIT      = 60;
const RL_PREFIX       = "gbrl:";   // per-IP (hashed) post counter, separate from entry:* keys
const RL_MAX          = 5;         // posts per IP per window
const RL_WINDOW       = 10 * 60;   // seconds
const TG_TOKEN_RE     = /^\d{5,15}:[A-Za-z0-9_-]{30,64}$/;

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

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function ipHash(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("gb|" + ip));
  return [...new Uint8Array(buf).slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Telegram alert is optional: if the bot token is missing or malformed (e.g. revoked/removed) this is a no-op.
async function sendAlert(env, text) {
  const token = (env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!TG_TOKEN_RE.test(token)) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: 8488999370, text, parse_mode: "HTML", disable_web_page_preview: true }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined,
    });
  } catch { /* alert failures never affect the guestbook */ }
}

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

// GET  /api/guestbook  — return recent entries (newest first)
async function handleGet(kv) {
  const list = await kv.list({ prefix: ENTRY_PREFIX, limit: LIST_LIMIT });
  if (!list.keys.length) return jsonResp([]);

  const entries = await Promise.all(
    list.keys.map(({ name }) =>
      kv.get(name, { type: "json" }).catch(() => null)
    )
  );

  const valid = entries
    .filter(Boolean)
    .sort((a, b) => b.ts - a.ts)
    .slice(0, LIST_LIMIT);

  return jsonResp(valid);
}

// POST /api/guestbook  — submit a new entry
async function handlePost(request, kv, env, waitUntil) {
  let body;
  try { body = await request.json(); }
  catch { return jsonResp({ error: "Invalid JSON" }, 400); }
  if (!body || typeof body !== "object") return jsonResp({ error: "Invalid JSON" }, 400);

  // Honeypot: real visitors never see or fill "hp_field_x" (legacy name "website" still honored). Pretend success, store and send nothing.
  const hp = (v) => typeof v === "string" && v.trim();
  if (hp(body.hp_field_x) || hp(body.website)) {
    return jsonResp({ ok: true, entry: null }, 201);
  }

  const name    = String(body.name    || "").trim().slice(0, MAX_NAME);
  const message = String(body.message || "").trim().slice(0, MAX_MESSAGE);
  const font    = ALLOWED_FONTS.includes(body.font)   ? body.font   : "VT323";
  const color   = ALLOWED_COLORS.includes(body.color) ? body.color  : "#ffd700";
  const rating  = Math.min(5, Math.max(1, parseInt(body.rating) || 5));

  if (!name || !message) return jsonResp({ error: "Name and message required" }, 400);

  // Per-IP rate limit (hashed IP, never stored raw). Primary: atomic DO limiter; fallback: KV counter.
  const ih = await ipHash(request);
  const g = await guard(env, "gb", ih, { mode: "fixed", limit: RL_MAX, windowS: RL_WINDOW });
  if (g) {
    if (!g.ok) return jsonResp({ error: "Slow down. Too many posts, try again in a few minutes." }, 429);
  } else {
    const rlKey = RL_PREFIX + ih;
    const used  = parseInt((await kv.get(rlKey)) || "0", 10) || 0;
    if (used >= RL_MAX) return jsonResp({ error: "Slow down. Too many posts, try again in a few minutes." }, 429);
    await kv.put(rlKey, String(used + 1), { expirationTtl: RL_WINDOW });
  }

  const ts  = Date.now();
  const id  = Math.random().toString(36).slice(2, 8);
  const key = `${ENTRY_PREFIX}${ts}:${id}`;

  const entry = { id, name, message, font, color, rating, ts };
  await kv.put(key, JSON.stringify(entry), { expirationTtl: 60 * 60 * 24 * 365 }); // 1 year

  // Telegram alert to Sola (escaped for parse_mode HTML; no-op without a valid token).
  const starStr   = "\u2605".repeat(rating) + "\u2606".repeat(5 - rating);
  const alertText = `\ud83d\udcdd <b>New Guestbook Entry!</b>\n\n${starStr}\n<b>${esc(name)}</b>:\n${esc(message)}`;
  const p = sendAlert(env, alertText);
  if (typeof waitUntil === "function") waitUntil(p); else await p;

  return jsonResp({ ok: true, entry }, 201);
}

export async function onRequest(context) {
  const { request, env, waitUntil } = context;
  const kv = env.GUESTBOOK;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }

  if (!kv) return jsonResp({ error: "Storage unavailable" }, 503);

  if (request.method === "GET")  return handleGet(kv);
  if (request.method === "POST") return handlePost(request, kv, env, waitUntil);

  return jsonResp({ error: "Method not allowed" }, 405);
}
