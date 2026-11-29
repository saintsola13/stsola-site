// stsola.com/admin (gated by Cloudflare Access email code). After the code login, open the admin panel on the homepage.
export function onRequest() {
  return new Response(null, { status: 302, headers: { Location: "/?admin=1", "Cache-Control": "no-store" } });
}
