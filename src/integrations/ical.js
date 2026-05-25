// @ts-check
/**
 * @file iCal integration — the ONLY module in the front-end that talks to
 * the local proxy. Single public function.
 */

const PROXY_BASE = 'http://localhost:5174';

/**
 * Fetch the raw .ics text for a Google Calendar URL via the local proxy.
 * Throws a human-readable error on any failure. Never logs the URL itself.
 *
 * @param {string} icsUrl
 * @returns {Promise<string>}
 */
export async function fetchIcs(icsUrl) {
  if (!icsUrl || typeof icsUrl !== 'string') {
    throw new Error('No calendar URL configured.');
  }

  let resp;
  try {
    resp = await fetch(
      `${PROXY_BASE}/fetch?url=${encodeURIComponent(icsUrl)}`,
      { method: 'GET' }
    );
  } catch {
    throw new Error(
      'Cannot reach the iCal proxy. Start it with `npm run proxy`.'
    );
  }

  if (!resp.ok) {
    let detail = `Proxy returned ${resp.status}`;
    try {
      const body = await resp.json();
      if (body && typeof body.error === 'string') detail = body.error;
    } catch {
      // Non-JSON body — keep the status-based message.
    }
    throw new Error(detail);
  }

  return await resp.text();
}
