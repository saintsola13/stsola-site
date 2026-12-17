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
// Read at most max bytes from the body stream; returns null if the body is larger (stops reading, cancels the rest).
async function readCapped(request, max) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = []; let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) { try { await reader.cancel(); } catch {} return null; }
      chunks.push(value);
    }
  } catch { return ""; }
  const buf = new Uint8Array(total); let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.byteLength; }
  return new TextDecoder().decode(buf);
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

// Preview isolation (REBIRTH / AUDIT ADDENDUM_004): previews share the production KV + MAILER bindings,
// so write paths only run on the production apex. Everything else gets a refusal and writes nothing.
const PROD_HOST = "stsola.com";
const isProd = (request) => { try { return new URL(request.url).hostname === PROD_HOST; } catch { return false; } };

export async function onRequestPost({ request, env, waitUntil }) {
  if (!isProd(request)) return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  const len = parseInt(request.headers.get("content-length") || "0", 10);
  if (len > MAX_BYTES) return new Response(null, { status: 413 });
  const g = await guard(env, "csprl", await ipHash(request), { mode: "fixed", limit: RL_MAX, windowS: RL_WINDOW });
  if (g && !g.ok) {
    const n = Number(g.retryAfter);
    const secs = Number.isFinite(n) && n >= 1 ? Math.min(RL_WINDOW, Math.ceil(n)) : 60;
    return new Response(null, { status: 429, headers: { "Retry-After": String(secs), "Cache-Control": "no-store" } });
  }
  // Stream-read with a hard cap: chunked/unknown-length bodies are never buffered past MAX_BYTES.
  const text = await readCapped(request, MAX_BYTES);
  if (text === null) return new Response(null, { status: 413 });
  let body; try { body = JSON.parse(text); } catch { return noContent(); }
  const items = extract(body);
  for (const it of items) console.log("csp-report", it.d, it.b);
  if (env.GUARD && items.length) {
    try {
      const stub = env.GUARD.get(env.GUARD.idFromName("csp-counts"));
      const p = Promise.all(items.map((it) => stub.fetch("https://guard/", { method: "POST", body: JSON.stringify({ op: "csp", key: it.d + "|" + it.b }) }).catch(() => {})));
      if (typeof waitUntil === "function") waitUntil(p); else await p;
    } catch { /* counting is best-effort; never fail the report */ }
  }
  return noContent();
}

export async function onRequest({ request }) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
