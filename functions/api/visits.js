// /api/visits — simple visit counter stored in KV
// POST increments (at most once per IP per 60s cooldown) and returns current count
// GET returns current count without incrementing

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
const VISIT_KEY = 'site:visits';
const COOLDOWN_S = 60;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

async function ipHash(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('vis|' + ip));
  return [...new Uint8Array(buf).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Preview isolation (REBIRTH / AUDIT ADDENDUM_004): previews share the production KV + MAILER bindings,
// so write paths only run on the production apex. Everything else gets a refusal and writes nothing.
const PROD_HOST = "stsola.com";
const isProd = (request) => { try { return new URL(request.url).hostname === PROD_HOST; } catch { return false; } };

export async function onRequest(context) {
  const { request, env } = context;
  const kv = env.GUESTBOOK; // reuse same KV binding

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }

  if (!kv) return jsonResp({ count: 0 });

  const raw   = await kv.get(VISIT_KEY);
  let count   = raw ? parseInt(raw) : 0;

  if (request.method === 'POST' && isProd(request)) {
    // Per-IP cooldown: a normal visit still counts once; rapid reloads/scripts within 60s don't inflate it.
    const g = await guard(env, 'vis', await ipHash(request), { mode: 'fixed', limit: 1, windowS: COOLDOWN_S });
    if (!g || g.ok) {
      count++;
      // Write after the response, kept alive with waitUntil (was an un-awaited fire-and-forget put).
      context.waitUntil(kv.put(VISIT_KEY, String(count)).catch(() => {}));
    }
  }

  return jsonResp({ count });
}
