// @ts-check
/**
 * @file Prompt template substitution for Coach Review.
 */

/**
 * @param {string} template
 * @param {Record<string, unknown>} payload
 * @returns {string}
 */
export function substitute(template, payload) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const val = payload[key];
    if (val === undefined || val === null) return '';
    return typeof val === 'string' ? val : JSON.stringify(val, null, 2);
  });
}
