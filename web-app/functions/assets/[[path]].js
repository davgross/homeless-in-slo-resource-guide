/**
 * Cloudflare Pages Function guarding /assets/*
 *
 * Problem this solves: the project has no top-level 404.html, so Pages runs
 * in single-page-application mode and answers a request for ANY missing file
 * with index.html and a 200 status. Under /assets/ that is dangerous: the
 * _headers file marks everything there "immutable" for a year, so the HTML
 * fallback gets cached — by the vivaslo.org zone and by browsers — under a
 * script's URL. The page then hangs on "Loading resources..." with a
 * "disallowed MIME type (text/html)" error until the cache is purged, and a
 * browser's own copy cannot be purged at all.
 *
 * This is not hypothetical. On 2026-12-13 two deploys landed three minutes
 * apart; a request for the new main script reached Pages before that script
 * was being served, got the fallback, and the zone cached it.
 *
 * Every filename Vite puts in /assets/ is content-hashed JS or CSS, never
 * HTML. So an HTML response here can only be the fallback, and we turn it
 * into an uncacheable 404. A browser that hits a 404 mid-deploy fails once
 * and succeeds on its next load, instead of being stuck for a year.
 */

export async function onRequest(context) {
  const response = await context.next();

  const contentType = response.headers.get('Content-Type') || '';
  if (contentType.startsWith('text/html')) {
    return new Response('Not found\n', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    });
  }

  // Cloudflare documents that _headers rules are not applied to responses
  // from Functions. Whether that covers a response passed through from
  // next() is not spelled out, so restate the /assets/* rule here. Using
  // set() rather than append() means that if _headers did apply, the value
  // is replaced rather than joined with a comma.
  if (response.status === 200) {
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }

  return response;
}
