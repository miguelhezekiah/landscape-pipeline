/**
 * Shows the landscape phone site at SITE_ADDRESS/landscape, so the address stays in the browser.
 * For the Cloudflare account that has the domain. Route: <domain>/landscape*
 *
 * It only touches /landscape and what is below it. Everything else goes to the existing site, unchanged.
 * It passes on the phone site's own sign-in cookie and no other cookie.
 */
const SITE = 'https://REPORT_HOST', BASE = '/landscape', KEY = 'DOOR_KEY';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === BASE) return Response.redirect(url.origin + BASE + '/', 302);
    if (!url.pathname.startsWith(BASE + '/')) return fetch(request);
    if (!['GET', 'HEAD', 'POST'].includes(request.method)) return new Response(null, { status: 405 });
    if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });

    const headers = new Headers({ 'X-Door': KEY, 'X-Door-From': request.headers.get('CF-Connecting-IP') || 'unknown', Origin: SITE });
    for (const name of ['Accept', 'Content-Type', 'If-None-Match', 'User-Agent']) if (request.headers.has(name)) headers.set(name, request.headers.get(name));
    const who = (request.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith('__Secure-landscape='));
    if (who) headers.set('Cookie', who);
    return fetch(SITE + url.pathname.slice(BASE.length) + url.search, { method: request.method, headers, body: request.method === 'POST' ? await request.arrayBuffer() : undefined, redirect: 'manual' });
  },
};
