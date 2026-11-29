// POST /api/csp-report — receives Content-Security-Policy-Report-Only violation reports.
// Logs and counts only: effective directive + blocked origin (no paths/queries, no page content, no IPs).
// Per-IP (hashed, never stored) rate limit via stsola-guard; counts kept in one global guard instance.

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
const MAX_BYTES = 16 * 1024;
const RL_MAX = 30;           // reports per IP per window
const RL_WINDOW = 10 * 60;   // seconds
const noContent = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

async function ipHash(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("csp|" + ip));
  return [...new Uint8Array(buf).slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function blockedOrigin(u) {
  const v = String(u || "");
  if (!v) return "none";
  if (/^(inline|eval|wasm-eval|trusted-types-policy|trusted-types-sink|self)$/.test(v)) return v;
  try { const x = new URL(v); return /^(https?|wss?):$/.test(x.protocol) ? x.origin : x.protocol.replace(":", ""); } catch { return "other"; }
}
const clip = (s, n) => String(s || "").replace(/[^a-z0-9-]/gi, "").slice(0, n) || "unknown";

function extract(body) {
  // Legacy report-uri: {"csp-report": {...}}; Reporting API (report-to): [{type:"csp-violation", body:{...}}]
  const out = [];
  if (Array.isArray(body)) {
    for (const r of body.slice(0, 20)) if (r && r.type === "csp-violation" && r.body) out.push({ d: r.body.effectiveDirective, b: r.body.blockedURL });
  } else if (body && body["csp-report"]) {
    const r = body["csp-report"]; out.push({ d: r["effective-directive"] || r["violated-directive"], b: r["blocked-uri"] });
  }
  return out.map((x) => ({ d: clip(String(x.d || "").split(" ")[0], 40), b: blockedOrigin(x.b).slice(0, 120) }));
}

export async function onRequestPost({ request, env, waitUntil }) {
  const len = parseInt(request.headers.get("content-length") || "0", 10);
  if (len > MAX_BYTES) return new Response(null, { status: 413 });
  const g = await guard(env, "csprl", await ipHash(request), { mode: "fixed", limit: RL_MAX, windowS: RL_WINDOW });
  if (g && !g.ok) return new Response(null, { status: 429, headers: { "Retry-After": String(g.retryAfter || 60) } });
  let text = "";
  try { text = (await request.text()).slice(0, MAX_BYTES); } catch { return noContent(); }
  let body; try { body = JSON.parse(text); } catch { return noContent(); }
  const items = extract(body);
  for (const it of items) console.log("csp-report", it.d, it.b);
  if (env.GUARD && items.length) {
    const stub = env.GUARD.get(env.GUARD.idFromName("csp-counts"));
    const p = Promise.all(items.map((it) => stub.fetch("https://guard/", { method: "POST", body: JSON.stringify({ op: "csp", key: it.d + "|" + it.b }) }).catch(() => {})));
    if (typeof waitUntil === "function") waitUntil(p); else await p;
  }
  return noContent();
}

export async function onRequest({ request }) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
