// /api/manage: same admin API as /api/admin, but authenticated by Cloudflare Access (email one-time PIN,
// saintsola13@gmail.com only). The path is gated at the edge by the Access app and the JWT is re-verified in admin.js.
import { handleAdmin } from "./admin.js";

export async function onRequest(context) {
  const r = await handleAdmin(context, "access");
  const h = new Headers(r.headers);
  h.set("Cache-Control", "no-store");
  return new Response(r.body, { status: r.status, headers: h });
}
