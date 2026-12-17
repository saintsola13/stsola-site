// rb10: root probe -> new REBIRTH icon (served as image/png)
import { pngResponse } from './brand/_data.js';
export function onRequest({ request }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  return pngResponse('icon-180-v10.png', request.method);
}
