// @ts-check
/**
 * @file Anchor Quote rotation — pure selection logic + DOM helper.
 */

/** Default quote pool from PRD / Glossary. */
export const ANCHOR_QUOTES = Object.freeze([
  'Do you hate losing more than you hate the feeling of being uncomfortable?',
  'Kill the Goblin.',
  'Sitting still is the rep.',
]);

/** Rotate every 20 seconds while a Rep is running. */
export const ROTATE_EVERY_MS = 20_000;

/**
 * Pick the quote for the current moment of a running session.
 * @param {number} sessionStartedAt  ms since epoch
 * @param {number} nowMs
 * @param {readonly string[]} [quotes]
 * @returns {string}
 */
export function quoteAt(sessionStartedAt, nowMs, quotes = ANCHOR_QUOTES) {
  if (quotes.length === 0) return '';
  const elapsed = Math.max(0, nowMs - sessionStartedAt);
  const index = Math.floor(elapsed / ROTATE_EVERY_MS) % quotes.length;
  return quotes[index];
}

/**
 * Update a quote element's text.
 * @param {HTMLElement | null} el
 * @param {string} text
 */
export function renderAnchorQuote(el, text) {
  if (!el) return;
  el.textContent = text;
}
