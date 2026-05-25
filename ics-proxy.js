// @ts-check
/**
 * @file iCal CORS proxy. Binds to 127.0.0.1:5174 ONLY (never network-exposed).
 *
 * Security guarantees (do not soften without explicit user request):
 *   1. Listens on 127.0.0.1 only. No LAN exposure.
 *   2. URLs are matched against `ALLOWED_URL_PATTERN`. Anything else → 400.
 *   3. HTTPS only. http:// is rejected.
 *   4. CORS allow-list is exactly `http://localhost:5173` (the Vite dev server).
 *      Any other Origin gets no CORS header → browser blocks the read.
 *   5. We log ONLY status codes and the proxied response status. Never URLs.
 *      Never request bodies. Never response bodies. Never headers.
 *   6. Nothing is written to disk.
 *
 * Usage:
 *   npm run proxy
 *   then from the app: GET http://localhost:5174/fetch?url=<encoded-ics-url>
 */

import http from 'node:http';

const HOST = '127.0.0.1';
const PORT = 5174;
const ALLOWED_ORIGIN = 'http://localhost:5173';

/**
 * The ONLY URL shape we will fetch. Google Calendar private + public iCal URLs.
 * Examples that match:
 *   https://calendar.google.com/calendar/ical/<email>/public/basic.ics
 *   https://calendar.google.com/calendar/ical/<email>/private-<token>/basic.ics
 * Anything else is rejected.
 */
// Forward slashes are escaped because this is a regex literal delimited by `/`.
// SonarQube's "unnecessary escape" rule disagrees but is incorrect for `/`.
const ALLOWED_URL_PATTERN =
  /^https:\/\/calendar\.google\.com\/calendar\/ical\/[^/?#]+\/[^/?#]+\/basic\.ics$/;

const FETCH_TIMEOUT_MS = 10_000;

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    console.log(`[ics-proxy] ${isAbort ? 'timeout' : 'fetch error'}`);
    respond(res, req.headers.origin, isAbort ? 504 : 502, {
      error: isAbort ? 'Upstream timeout' : 'Upstream fetch failed',
    });
  });
});

/**
 * @param {http.IncomingMessage} req
 * @param {http.ServerResponse} res
 */
async function handleRequest(req, res) {
  const origin = req.headers.origin;

  if (req.method === 'OPTIONS') {
    handlePreflight(res, origin);
    return;
  }
  if (req.method !== 'GET') {
    respond(res, origin, 405, { error: 'Method not allowed' });
    return;
  }
  if (!req.url?.startsWith('/fetch')) {
    respond(res, origin, 404, { error: 'Not found' });
    return;
  }

  const target = extractTargetUrl(req.url);
  if (target.error) {
    respond(res, origin, 400, { error: target.error });
    return;
  }

  await proxyFetch(res, origin, target.url);
}

/**
 * @param {http.ServerResponse} res
 * @param {string | undefined} origin
 */
function handlePreflight(res, origin) {
  if (origin === ALLOWED_ORIGIN) {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '600',
    });
  } else {
    res.writeHead(403);
  }
  res.end();
}

/**
 * Extract and validate the target URL from the request URL.
 * @param {string} requestUrl
 * @returns {{ url: string, error?: undefined } | { url: '', error: string }}
 */
function extractTargetUrl(requestUrl) {
  let parsed;
  try {
    parsed = new URL(requestUrl, `http://${HOST}:${PORT}`);
  } catch {
    return { url: '', error: 'Invalid request URL' };
  }
  const target = parsed.searchParams.get('url');
  if (!target) {
    return { url: '', error: 'Missing `url` query parameter' };
  }
  if (!ALLOWED_URL_PATTERN.test(target)) {
    return {
      url: '',
      error:
        'URL not on allow-list. Only Google Calendar iCal URLs of the form ' +
        'https://calendar.google.com/calendar/ical/<id>/<key>/basic.ics are accepted.',
    };
  }
  return { url: target };
}

/**
 * @param {http.ServerResponse} res
 * @param {string | undefined} origin
 * @param {string} target
 */
async function proxyFetch(res, origin, target) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let upstream;
  try {
    upstream = await fetch(target, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  if (!upstream.ok) {
    console.log(`[ics-proxy] upstream ${upstream.status}`);
    respond(res, origin, 502, {
      error: `Upstream returned ${upstream.status}`,
    });
    return;
  }

  const body = await upstream.text();
  /** @type {Record<string, string>} */
  const headers = {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (origin === ALLOWED_ORIGIN) {
    headers['Access-Control-Allow-Origin'] = ALLOWED_ORIGIN;
  }
  res.writeHead(200, headers);
  res.end(body);
  console.log('[ics-proxy] 200');
}

/**
 * @param {http.ServerResponse} res
 * @param {string | undefined} origin
 * @param {number} status
 * @param {Record<string, unknown>} body
 */
function respond(res, origin, status, body) {
  /** @type {Record<string, string>} */
  const headers = { 'Content-Type': 'application/json' };
  if (origin === ALLOWED_ORIGIN) {
    headers['Access-Control-Allow-Origin'] = ALLOWED_ORIGIN;
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
  console.log(`[ics-proxy] ${status}`);
}

server.listen(PORT, HOST, () => {
  console.log(`[ics-proxy] listening on http://${HOST}:${PORT}`);
  console.log('[ics-proxy] allow-list: Google Calendar iCal URLs only.');
  console.log('[ics-proxy] logs only status codes; never URLs or bodies.');
});
