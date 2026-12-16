// Cloudflare Pages Function for /assets/*.
//
// Pages answers a request for a file it does not have with the app's index.html (status 200), because public/_redirects
// sends every path there so links like /start open directly. For a hashed build file that is wrong twice over: the
// browser receives HTML where it expected a script or stylesheet, and public/_headers marks it immutable for a year, so
// the broken copy stays even after the file exists. This turns that case into a real 404 that is never cached.
//
// Only /assets/* runs here (wrangler builds _routes.json from this folder), so pages and images stay free static
// requests. _headers does not apply to a Function's response, so the year-long cache header is set here instead.
const IMMUTABLE = 'public, max-age=31536000, immutable';

export async function onRequest({ next }) {
  const response = await next();
  if ((response.headers.get('Content-Type') || '').includes('text/html')) {
    return new Response('Not found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', IMMUTABLE);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
