// /api/guestbook: RETIRED (REBIRTH, ROOT-approved removal of the guestbook feature).
// Every method returns 410 Gone. The historical entries stay untouched in the GUESTBOOK KV namespace (entry:* keys);
// this endpoint no longer reads, writes or sends anything. Admin moderation of old entries remains behind /api/manage (Access).
export async function onRequest() {
  return new Response(JSON.stringify({ error: "Gone: the guestbook was retired." }), {
    status: 410,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
