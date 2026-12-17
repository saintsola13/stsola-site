import { pngResponse } from './_data.js';
export function onRequest({ params, request }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  const f = Array.isArray(params.file) ? params.file[0] : params.file;
  return pngResponse(f, request.method);
}
